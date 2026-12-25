import { CheckCircle2, Download, HelpCircle, Play, ShieldCheck, X } from 'lucide-react';

interface SupportModalProps {
  open: boolean;
  onClose: () => void;
}

export function SupportModal({ open, onClose }: SupportModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/82 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Star Movies Support and Help"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/75 p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          aria-label="Close help dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#2563EB]/15 border border-[#2563EB]/30 flex items-center justify-center">
            <HelpCircle className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white">Support / Help</h2>
            <p className="text-xs text-slate-400">Star Movies Viewer Guide</p>
          </div>
        </div>

        <div className="mt-5 space-y-3.5 text-sm text-slate-300">
          <div className="flex items-start gap-3">
            <Play className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Watch any <strong>15-second preview</strong> free in Hindi or Kannada before buying.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Complete UPI payment via PhonePe, GPay, Paytm, or QR code, enter your UTR reference,
              and tap <strong>I Have Paid / Verify Payment</strong>.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Your movie unlocks automatically in just <strong>2 seconds</strong> and stays saved in{' '}
              <strong>My Library</strong>.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <Download className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Stream in <strong>720p / 1080p HD</strong> anytime or tap{' '}
              <strong>Download Movie</strong> to save it straight to your phone&apos;s Downloads
              folder.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
