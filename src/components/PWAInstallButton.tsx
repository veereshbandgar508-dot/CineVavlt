import { useState } from 'react';
import { Check, Download, Share2, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'solid' | 'subtle' | 'header';
  label?: string;
}

export function PWAInstallButton({
  variant = 'subtle',
  label = 'Download App',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Automatically hide once installed or running in standalone mode
  if (isInstalled) {
    return null;
  }

  const buttonClass =
    variant === 'solid' || variant === 'header'
      ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F1117] hover:bg-[#1A1F2E] border border-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Install Star Movies App"
        >
          <div className="relative w-full max-w-sm rounded-2xl bg-[#0F1117] border border-white/10 p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close install instructions"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-lg font-semibold text-white">
              Install Star Movies App
            </h3>
            {isIOS ? (
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Tap <strong>Add</strong> to launch Star Movies like a native app.
              </p>
            ) : (
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                1. Open your browser menu (<strong>⋮</strong> in Chrome or Edge).
                <br />
                2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                <br />
                3. Launch Star Movies full-screen directly from your home screen.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

interface ShareAppButtonProps {
  className?: string;
  onShared?: (message: string) => void;
}

export function ShareAppButton({ className, onShared }: ShareAppButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const shareUrl = window.location.origin;
    const shareData = {
      title: 'Star Movies — HD Streaming & Downloads',
      text: 'Watch 15-second Hindi & Kannada movie previews and unlock instant HD downloads on Star Movies.',
      url: shareUrl,
    };

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(shareData);
        onShared?.('Share sheet opened.');
        return;
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onShared?.('App link copied to clipboard. Share it with friends.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onShared?.('Copy the link from your browser address bar to share.');
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      className={
        className ||
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F1117] hover:bg-[#1A1F2E] border border-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      }
      aria-label="Share Star Movies app link"
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>Share App</span>
        </>
      )}
    </button>
  );
}
