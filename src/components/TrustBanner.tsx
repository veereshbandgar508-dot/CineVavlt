import { ShieldCheck } from 'lucide-react';
import { TRUST_BANNER_TEXT } from '../types';

interface TrustBannerProps {
  compact?: boolean;
}

export function TrustBanner({ compact = false }: TrustBannerProps) {
  return (
    <div
      className={
        compact
          ? 'rounded-xl bg-emerald-500/10 border border-emerald-400/30 px-4 py-3 flex items-start gap-3'
          : 'max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 pt-6'
      }
    >
      {compact ? (
        <>
          <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed text-emerald-100/95 font-medium">
            {TRUST_BANNER_TEXT}
          </p>
        </>
      ) : (
        <div className="rounded-xl bg-gradient-to-r from-emerald-500/12 via-[#0F1117] to-[#FF9933]/10 border border-emerald-400/30 px-4 sm:px-6 py-4 flex items-start sm:items-center gap-3.5 shadow-lg shadow-black/25">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <p className="text-xs sm:text-sm leading-relaxed text-slate-100 font-medium">
            {TRUST_BANNER_TEXT}
          </p>
        </div>
      )}
    </div>
  );
}
