import { useRef, useState } from 'react';
import { AlertCircle, Lock, RotateCcw } from 'lucide-react';
import {
  formatCurrencyINR,
  parseGoogleDriveEmbedUrl,
  parseYouTubeEmbedUrl,
} from '../lib/validation';
import { VideoAspectRatio } from '../types';

interface VideoPlayerProps {
  src: string;
  poster?: string;
  title: string;
  autoPlay?: boolean;
  aspectRatio?: VideoAspectRatio;
  previewLimitSeconds?: number;
  price?: number;
  onBuyNow?: () => void;
}

export function VideoPlayer({
  src,
  poster,
  title,
  autoPlay = false,
  aspectRatio = '16:9',
  previewLimitSeconds,
  price,
  onBuyNow,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(
    previewLimitSeconds ?? null,
  );
  const youtubeEmbed = parseYouTubeEmbedUrl(src);
  const driveEmbed = parseGoogleDriveEmbedUrl(src);
  const isDataVideo = src.startsWith('data:video/');

  const frameClass =
    aspectRatio === '9:16'
      ? 'relative w-full max-w-[330px] sm:max-w-[360px] mx-auto aspect-[9/16] bg-black rounded-xl overflow-hidden border border-white/10'
      : 'relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/10';

  function handleTimeUpdate() {
    if (!previewLimitSeconds || !videoRef.current) return;
    const current = videoRef.current.currentTime;
    const remaining = Math.max(0, Math.ceil(previewLimitSeconds - current));
    setSecondsLeft(remaining);
    if (current >= previewLimitSeconds) {
      videoRef.current.pause();
      setPreviewEnded(true);
    }
  }

  function handleReplayPreview() {
    if (!videoRef.current) return;
    videoRef.current.currentTime = 0;
    setPreviewEnded(false);
    setSecondsLeft(previewLimitSeconds ?? null);
    void videoRef.current.play();
  }

  if (driveEmbed) {
    return (
      <div className={frameClass}>
        <iframe
          src={driveEmbed}
          title={title}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  if (youtubeEmbed) {
    const ytSrc = previewLimitSeconds
      ? `${youtubeEmbed}${youtubeEmbed.includes('?') ? '&' : '?'}end=${previewLimitSeconds}`
      : youtubeEmbed;
    return (
      <div className={frameClass}>
        <iframe
          src={ytSrc}
          title={title}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  if (failed) {
    return (
      <div
        className={`${frameClass} flex flex-col items-center justify-center p-6 text-center bg-[#0C0E14]`}
      >
        <AlertCircle className="w-7 h-7 text-amber-400 mb-3" />
        <p className="text-sm font-medium text-white">Video stream unavailable</p>
        <p className="text-xs text-slate-400 mt-1 max-w-xs">
          Verify the video link is a direct MP4/WebM stream or a YouTube URL.
        </p>
      </div>
    );
  }

  return (
    <div className={frameClass}>
      <video
        ref={videoRef}
        key={src}
        src={src}
        poster={poster}
        controls={!previewEnded}
        autoPlay={autoPlay}
        playsInline
        preload={isDataVideo ? 'auto' : 'metadata'}
        controlsList="nodownload"
        onTimeUpdate={handleTimeUpdate}
        onEnded={() => {
          if (previewLimitSeconds) setPreviewEnded(true);
        }}
        onError={() => setFailed(true)}
        className="w-full h-full object-contain bg-black"
      >
        Your browser does not support HTML5 video playback.
      </video>

      {previewLimitSeconds && !previewEnded && secondsLeft !== null && (
        <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-black/75 text-xs font-mono tabular-nums text-white">
          Preview · {secondsLeft}s left
        </div>
      )}

      {previewLimitSeconds && previewEnded && (
        <div className="absolute inset-0 bg-[#07080B]/92 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <Lock className="w-8 h-8 text-blue-400 mb-3" />
          <h3 className="font-display text-lg font-bold text-white">
            15-Second Preview Ended
          </h3>
          <p className="text-xs text-slate-300 mt-1.5 max-w-xs leading-relaxed">
            Unlock the full movie in 720p HD with instant one-click device download.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {onBuyNow && (
              <button
                type="button"
                onClick={onBuyNow}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer tabular-nums"
              >
                <Lock className="w-3.5 h-3.5" />
                Buy Now{price ? ` - ${formatCurrencyINR(price)}` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={handleReplayPreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Replay
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
