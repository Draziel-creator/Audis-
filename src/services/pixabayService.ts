import {
  PIXABAY_API_BASE,
  PIXABAY_VIDEO_API_BASE,
  PIXABAY_API_KEY
} from '../config/mediaApis';

export interface PixabayImageItem {
  id: number;
  previewURL: string;
  webformatURL: string;
  largeImageURL: string;
  tags: string;
  user: string;
}

export interface PixabayVideoItem {
  id: number;
  tags: string;
  duration: number;
  user: string;
  previewImage: string;
  videoUrl: string;
}

export interface PixabaySearchResult {
  images: PixabayImageItem[];
  hasMore: boolean;
  totalHits: number;
}

export const PIXABAY_CATEGORIES = [
  { id: 'all', label: 'Tendance', query: 'studio neon business fashion' },
  { id: 'backgrounds', label: 'Fonds Studio', query: 'abstract gradient background' },
  { id: 'fashion', label: 'Mode & Boutique', query: 'fashion shop luxury boutique' },
  { id: 'music', label: 'Musique & DJ', query: 'music microphone concert' },
  { id: 'nature', label: 'Afrique & Nature', query: 'africa landscape sunset' },
  { id: 'technology', label: 'Tech', query: 'smartphone technology modern' }
] as const;

/**
 * Live Pixabay API search for video covers, thumbnails, and backgrounds (no hardcoded lists)
 */
export async function searchPixabayImages(params: {
  query?: string;
  category?: string;
  page?: number;
  perPage?: number;
}): Promise<PixabaySearchResult> {
  const { query = 'studio neon', category = 'all', page = 1, perPage = 20 } = params;

  const endpoint = new URL(PIXABAY_API_BASE);
  endpoint.searchParams.set('key', PIXABAY_API_KEY);
  endpoint.searchParams.set('q', query.trim() || 'studio neon');
  endpoint.searchParams.set('image_type', 'photo');
  endpoint.searchParams.set('safesearch', 'true');
  endpoint.searchParams.set('lang', 'fr');
  endpoint.searchParams.set('page', String(page));
  endpoint.searchParams.set('per_page', String(perPage));
  if (category && category !== 'all') {
    endpoint.searchParams.set('category', category);
  }

  const res = await fetch(endpoint.toString(), { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Bibliothèque AUDIS indisponible (HTTP ${res.status})`);
  }

  const data = await res.json();
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const totalHits = Number(data?.totalHits || 0);

  const images: PixabayImageItem[] = hits.map((h: any) => ({
    id: Number(h.id),
    previewURL: String(h.previewURL || h.webformatURL || ''),
    webformatURL: String(h.webformatURL || ''),
    largeImageURL: String(h.largeImageURL || h.webformatURL || ''),
    tags: String(h.tags || ''),
    user: String(h.user || 'AUDIS')
  }));

  return {
    images,
    hasMore: page * perPage < totalHits && images.length > 0,
    totalHits
  };
}

/**
 * Live Pixabay Video API search for B-roll / background video clips
 */
export async function searchPixabayVideos(params: {
  query?: string;
  page?: number;
  perPage?: number;
}): Promise<{ videos: PixabayVideoItem[]; hasMore: boolean }> {
  const { query = 'music studio', page = 1, perPage = 12 } = params;
  const endpoint = new URL(PIXABAY_VIDEO_API_BASE);
  endpoint.searchParams.set('key', PIXABAY_API_KEY);
  endpoint.searchParams.set('q', query.trim() || 'music studio');
  endpoint.searchParams.set('safesearch', 'true');
  endpoint.searchParams.set('page', String(page));
  endpoint.searchParams.set('per_page', String(perPage));

  const res = await fetch(endpoint.toString(), { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Bibliothèque vidéos AUDIS indisponible (HTTP ${res.status})`);
  }
  const data = await res.json();
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const totalHits = Number(data?.totalHits || 0);

  const videos: PixabayVideoItem[] = hits
    .map((h: any) => {
      const vidUrl = h?.videos?.medium?.url || h?.videos?.small?.url || h?.videos?.tiny?.url || '';
      const thumb = h?.videos?.medium?.thumbnail || h?.videos?.small?.thumbnail || '';
      return {
        id: Number(h.id),
        tags: String(h.tags || ''),
        duration: Number(h.duration || 0),
        user: String(h.user || 'AUDIS'),
        previewImage: String(thumb),
        videoUrl: String(vidUrl)
      };
    })
    .filter((v: PixabayVideoItem) => Boolean(v.videoUrl));

  return {
    videos,
    hasMore: page * perPage < totalHits && videos.length > 0
  };
}
