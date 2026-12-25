import { Movie, MovieStream } from '../types';

export interface StarterMovieBundle {
  movie: Omit<Movie, 'createdBy' | 'createdAt' | 'updatedAt' | 'isPreviewOnly'>;
  stream: Omit<MovieStream, 'updatedAt'>;
}

export const STARTER_CATALOG: StarterMovieBundle[] = [
  {
    movie: {
      id: 'monsoon-drift',
      title: 'Monsoon Drift',
      synopsis:
        'An underground courier navigates a flooded coastal expressway through midnight storm warnings to deliver a reel that could rewrite a decades-old trial.',
      genre: 'Thriller',
      language: 'Hindi',
      duration: '2h 15m',
      releaseYear: 2026,
      thumbnailUrl: '/src/assets/images/poster_monsoon_drift_1798210578891.jpg',
      backdropUrl: '/src/assets/images/hero_monsoon_drift_1798210576395.jpg',
      trailerUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      price: 239,
      aspectRatio: '16:9',
      soldCount: 0,
      featured: true,
    },
    stream: {
      movieId: 'monsoon-drift',
      fullVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
      downloadUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
      resolution: '1080p Full HD',
      fileSize: '640 MB',
    },
  },
  {
    movie: {
      id: 'deccan-horizon',
      title: 'Deccan Horizon',
      synopsis:
        'Across mist-locked basalt ridges, a cartographer uncovers an abandoned citadel guarding acoustic watchtowers engineered to outlast empires.',
      genre: 'Historical',
      language: 'Kannada',
      duration: '2h 08m',
      releaseYear: 2026,
      thumbnailUrl: '/src/assets/images/poster_deccan_horizon_1798210579387.jpg',
      trailerUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      price: 299,
      aspectRatio: '16:9',
      soldCount: 0,
      featured: false,
    },
    stream: {
      movieId: 'deccan-horizon',
      fullVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
      downloadUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
      resolution: '720p HD',
      fileSize: '820 MB',
    },
  },
  {
    movie: {
      id: 'midnight-frequency',
      title: 'Midnight Frequency',
      synopsis:
        'Alone inside a high-altitude radio observatory, a night engineer logs a repeating telemetry burst arriving twenty minutes ahead of every orbital pass.',
      genre: 'Sci-Fi',
      language: 'Hindi',
      duration: '1h 52m',
      releaseYear: 2026,
      thumbnailUrl: '/src/assets/images/poster_midnight_frequency_1798210578605.jpg',
      trailerUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
      price: 239,
      aspectRatio: '9:16',
      soldCount: 0,
      featured: false,
    },
    stream: {
      movieId: 'midnight-frequency',
      fullVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
      downloadUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
      resolution: '720p HD',
      fileSize: '540 MB',
    },
  },
  {
    movie: {
      id: 'the-last-raaga',
      title: 'The Last Raaga',
      synopsis:
        'Before a century-old heritage auditorium closes its doors for good, a maestro returns to record an improvised night recital in one unbroken take.',
      genre: 'Drama',
      language: 'Kannada',
      duration: '1h 46m',
      releaseYear: 2025,
      thumbnailUrl: '/src/assets/images/poster_the_last_raaga_1798210578542.jpg',
      trailerUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
      price: 199,
      aspectRatio: '16:9',
      soldCount: 0,
      featured: false,
    },
    stream: {
      movieId: 'the-last-raaga',
      fullVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      downloadUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      resolution: '720p HD',
      fileSize: '490 MB',
    },
  },
  {
    movie: {
      id: 'crimson-freight',
      title: 'Crimson Freight',
      synopsis:
        'Two rival inspectors board the final mountain express through dense alpine fog when a sealed diplomat carriage goes missing between tunnels.',
      genre: 'Action',
      language: 'Hindi',
      duration: '2h 04m',
      releaseYear: 2026,
      thumbnailUrl: '/src/assets/images/poster_crimson_freight_1798210578138.jpg',
      trailerUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WeAreGoingOnBullrun.mp4',
      price: 399,
      aspectRatio: '9:16',
      soldCount: 0,
      featured: false,
    },
    stream: {
      movieId: 'crimson-freight',
      fullVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackSeeTheWorld.mp4',
      downloadUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackSeeTheWorld.mp4',
      resolution: '1080p Full HD',
      fileSize: '580 MB',
    },
  },
];

export const PREVIEW_MOVIES: Movie[] = STARTER_CATALOG.map((item) => ({
  ...item.movie,
  createdBy: 'starter',
  isPreviewOnly: true,
}));
