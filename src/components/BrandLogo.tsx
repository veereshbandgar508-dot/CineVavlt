interface BrandLogoProps {
  logoUrl?: string;
  compact?: boolean;
}

export function BrandLogo({ logoUrl, compact = false }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {/* Sleek cinema play-button icon badge OR custom uploaded admin logo */}
      {logoUrl ? (
        <img
          src={logoUrl}
          alt="Star Movies logo"
          className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0 bg-[#0F1117]"
        />
      ) : (
        <span
          aria-hidden="true"
          className="relative w-8 h-8 rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] flex items-center justify-center shadow-md shadow-blue-950/60 border border-blue-300/30 shrink-0"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path
              d="M7 5.5L19 12L7 18.5V5.5Z"
              fill="#FFFFFF"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          <svg
            width="8"
            height="8"
            viewBox="0 0 16 16"
            className="absolute -top-0.5 -right-0.5 text-amber-300 drop-shadow"
            fill="currentColor"
          >
            <path d="M8 0l2.1 5.9L16 8l-5.9 2.1L8 16l-2.1-5.9L0 8l5.9-2.1L8 0z" />
          </svg>
        </span>
      )}

      <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
        Star Movies
      </span>

      {!compact && (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10px] sm:text-[11px] font-medium text-slate-200 leading-none">
          <svg
            width="16"
            height="11"
            viewBox="0 0 18 12"
            aria-hidden="true"
            className="rounded-[1.5px] shrink-0"
          >
            <rect width="18" height="4" y="0" fill="#FF9933" />
            <rect width="18" height="4" y="4" fill="#FFFFFF" />
            <rect width="18" height="4" y="8" fill="#138808" />
            <circle cx="9" cy="6" r="1.45" fill="none" stroke="#000080" strokeWidth="0.4" />
            <circle cx="9" cy="6" r="0.3" fill="#000080" />
          </svg>
          <span className="hidden sm:inline">Made in India</span>
        </span>
      )}
    </span>
  );
}
