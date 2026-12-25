# CineVault Security Specification

## 1. Data Invariants
1. **Admin Authority**: Only verified `veereshbandgar508@gmail.com` (`request.auth.token.email == 'veereshbandgar508@gmail.com' && request.auth.token.email_verified == true`) can create/edit/delete movies, protected `movieStreams`, payment `settings`, grant `unlockedMovies`, or approve/reject `paymentRequests`.
2. **Paywall Isolation**: Full HD streaming and download URLs live exclusively in `/movieStreams/{movieId}`. A non-admin user can read `/movieStreams/{movieId}` only if `/users/{uid}/unlockedMovies/{movieId}` exists.
3. **Price & Target Integrity**: Every `paymentRequests` create must reference an existing `/movies/{movieId}` document, match its exact `price`, set `status == 'pending'`, match `request.auth.uid` and `request.auth.token.email`, provide an exact 12-digit numeric `utrNumber`, and use `request.time` for timestamps.
4. **Atomic Unlock**: An admin transitioning a payment request to `approved` must atomically create `/users/{userId}/unlockedMovies/{movieId}` inside the same batch (`existsAfter`).
5. **PII Isolation**: User profiles (`/users/{userId}`) and payment requests (`/paymentRequests/{requestId}`) are strictly readable only by the owning user or verified admin. No blanket signed-in list queries are allowed.
6. **Terminal State Locking**: Once a payment request is `approved` or `rejected`, non-admin users can never mutate it. Admin retains override authority with strict schema validation.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Spoof**: `email: "veereshbandgar508@gmail.com", email_verified: false` writing to `/movies/clip1` -> `PERMISSION_DENIED`.
2. **Self-Approved Payment**: Authenticated user creating `/paymentRequests/req1` with `status: "approved"` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Payment**: User A creating `/paymentRequests/req2` with `userId: "userB"` -> `PERMISSION_DENIED`.
4. **Price Tampering**: User creating `/paymentRequests/req3` with `amount: 1` when movie price is `399` -> `PERMISSION_DENIED`.
5. **Invalid UTR Format**: User submitting `utrNumber: "12345abc"` (not 12 digits) -> `PERMISSION_DENIED`.
6. **Orphan Movie Payment**: User creating payment request for non-existent `movieId: "fake-movie"` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection (User Profile)**: User writing `{ uid, email, displayName, role: "admin" }` to `/users/{uid}` -> `PERMISSION_DENIED`.
8. **Paywall Scrape**: Unpaying user calling `get` on `/movieStreams/monsoon-drift` -> `PERMISSION_DENIED`.
9. **Self-Unlock Entitlement**: User creating `/users/{uid}/unlockedMovies/monsoon-drift` directly -> `PERMISSION_DENIED`.
10. **Non-Atomic Approval**: Admin updating payment `status: "approved"` without creating `unlockedMovies/{movieId}` in the same batch -> `PERMISSION_DENIED`.
11. **PII Blanket List**: Non-admin running `getDocs(collection(db, 'paymentRequests'))` without `where('userId', '==', uid)` -> `PERMISSION_DENIED`.
12. **Client Timestamp Spoof / ID Poisoning**: Creating doc with 1,500-char ID or forged past `createdAt` -> `PERMISSION_DENIED`.
