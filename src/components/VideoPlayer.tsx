import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { parseYouTubeEmbedUrl } from '../lib/validation';

interface VideoPlayerProps {
  src: string;
  poster?: string;
  title: string;
  autoPlay?: boolean;
}

export function VideoPlayer({ src, poster, title, autoPlay = false }: VideoPlayerProps) {
  const [failed, setFailed] = useState(false);
  const youtubeEmbed = parseYouTubeEmbedUrl(src);

  if (youtubeEmbed) {
    return (
      <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/10">
        <iframe
          src={youtubeEmbed}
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
      <div className="w-full aspect-video bg-[#0C0E14] rounded-xl border border-white/10 flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="w-7 h-7 text-amber-400 mb-3" />
        <p className="text-sm font-medium text-white">Video stream unavailable</p>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          The media source could not be loaded in this player. Verify the URL is a direct MP4/WebM
          stream or a YouTube link.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/10">
      <video
        key={src}
        src={src}
        poster={poster}
        controls
        autoPlay={autoPlay}
        playsInline
        preload="metadata"
        controlsList="nodownload"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain bg-black"
      >
        Your browser does not support HTML5 video playback.
      </video>
    </div>
  );
}
