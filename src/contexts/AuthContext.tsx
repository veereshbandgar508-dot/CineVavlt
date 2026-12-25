import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import { isValidMediaUrl } from '../lib/validation';
import { ADMIN_EMAIL, SCHEMA_LIMITS } from '../types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isAdminEmail: boolean;
  emailVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function syncUserProfile(user: User) {
  if (!user.email) return;
  const userRef = doc(db, 'users', user.uid);
  const safeDisplayName = (user.displayName || user.email.split('@')[0] || 'Viewer')
    .trim()
    .slice(0, SCHEMA_LIMITS.displayName.max);
  const validPhoto =
    user.photoURL && isValidMediaUrl(user.photoURL) ? user.photoURL.trim() : undefined;

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const statsRef = doc(db, 'stats', 'public');
      let statsExists = false;
      try {
        const statsSnap = await getDoc(statsRef);
        statsExists = statsSnap.exists();
      } catch {
        statsExists = false;
      }

      const batch = writeBatch(db);
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: user.email,
        displayName: safeDisplayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (validPhoto) payload.photoURL = validPhoto;
      batch.set(userRef, payload);

      if (statsExists) {
        batch.update(statsRef, {
          totalUsers: increment(1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(statsRef, {
          totalUsers: 1,
          totalSold: 0,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } else {
      const existing = snap.data();
      const updates: Record<string, unknown> = {};
      if (existing.displayName !== safeDisplayName) {
        updates.displayName = safeDisplayName;
      }
      if (validPhoto && existing.photoURL !== validPhoto) {
        updates.photoURL = validPhoto;
      }
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = serverTimestamp();
        await updateDoc(userRef, updates);
      }
    }
  } catch (err) {
    console.error('Profile sync skipped:', err);
  }
}

export function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Please use Google Sign-in or enable Email/Password under Authentication → Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Please allow popups for this site and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        await syncUserProfile(nextUser);
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    setUser(cred.user);
    await syncUserProfile(cred.user);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    setUser(cred.user);
    await syncUserProfile(cred.user);
  }, []);

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const trimmedName = name.trim().slice(0, SCHEMA_LIMITS.displayName.max);
    if (trimmedName) {
      await updateProfile(cred.user, { displayName: trimmedName });
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // ignore mail throttle
    }
    setUser(cred.user);
    await syncUserProfile(cred.user);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    setUser({ ...auth.currentUser } as User);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
  }, []);

  const emailVerified = Boolean(user?.emailVerified);
  const isAdminEmail = Boolean(user && user.email?.toLowerCase() === ADMIN_EMAIL);
  const isAdmin = Boolean(isAdminEmail && emailVerified);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        isAdminEmail,
        emailVerified,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        refreshUser,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
