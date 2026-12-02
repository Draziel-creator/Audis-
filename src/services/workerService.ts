/**
 * AUDIS Cloudflare Media Worker Service (The Brain)
 * Official Worker: https://audisfile2.jokajoko141.workers.dev
 *
 * The Worker is authoritative for:
 * - Feed ranking & 2x2 grids (/api/feed, /api/grid)
 * - Trending hashtags (/api/hashtags/trending — videos/reels only)
 * - Owner media management (/api/my-media)
 * - Status listing (/api/status/list)
 * - Interactions (/api/interact) & Reports (/api/report)
 * - PRO Boost (/api/boost, /api/boost/status)
 */

import { VideoItem, LiveStreamItem, StatusItem, LinkedProductInfo } from '../types';
import { MEDIA_WORKER_URL, getWorkerMediaUrl, parseWatermarkFlag } from './r2StorageService';

export const WORKER_URL = `${MEDIA_WORKER_URL}/`;

export interface WorkerFeedResponse {
  feed: VideoItem[];
  total: number;
  hasMore?: boolean;
  seed?: string;
}

export interface WorkerGridItem extends VideoItem {
  kind?: string;
  price?: number;
  currency?: string;
  imageUrl?: string;
}

export interface WorkerGridResponse {
  feed: WorkerGridItem[];
  hasMore?: boolean;
  seed?: string;
}

export interface TrendingHashtagItem {
  hashtag: string;
  count: number;
}

export interface WorkerMyMediaItem {
  id: string;
  mediaId: string;
  r2Key: string;
  url: string;
  kind: string;
  caption?: string;
  title?: string;
  price?: number;
  ownerId: string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  hashtags?: string[];
  watermark?: boolean;
  likeCount: number;
  viewCount: number;
  commentCount: number;
  shareCount: number;
  isBoosted?: boolean;
  isProBoosted?: boolean;
  reportCount?: number;
  boostedUntil?: any;
  status?: string;
  createdAt?: any;
}

export interface BoostStatusResponse {
  boosted: boolean;
  single: boolean;
  all: boolean;
  boosts: any[];
}

export interface WorkerLiveResponse {
  lives: LiveStreamItem[];
}

function normalizeHashtagsArray(rawTags: any): string[] {
  if (Array.isArray(rawTags)) {
    return rawTags
      .map((t) => String(t).trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`));
  }
  if (typeof rawTags === 'string' && rawTags.trim()) {
    return rawTags
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`));
  }
  return [];
}

function normalizeWorkerFeedItem(raw: any, viewerUserId: string = ''): VideoItem {
  const r2Key = raw?.r2Key || raw?.videoKey || raw?.key || '';
  const resolvedMediaUrl = raw?.url
    ? String(raw.url)
    : (r2Key || raw?.videoUrl || raw?.mediaUrl)
      ? getWorkerMediaUrl(r2Key || raw?.videoUrl || raw?.mediaUrl, viewerUserId)
      : '';

  const rawThumb = raw?.thumbnailKey || raw?.thumbnailUrl || '';
  const resolvedThumb = rawThumb ? getWorkerMediaUrl(rawThumb, viewerUserId) : '';

  const ownerUsername = (raw?.ownerUsername || raw?.username || '').replace(/^@+/, '').trim();
  const ownerDisplayName = (raw?.ownerDisplayName || raw?.ownerName || raw?.sellerName || '').trim();
  const displayHandle = ownerUsername || ownerDisplayName || raw?.sellerBusinessName || '';
  const ownerAvatarKey = raw?.ownerAvatarKey || '';
  const resolvedSellerPhoto = ownerAvatarKey
    ? getWorkerMediaUrl(ownerAvatarKey, viewerUserId)
    : raw?.sellerPhoto
      ? getWorkerMediaUrl(raw.sellerPhoto, viewerUserId)
      : '';

  const attachedProductId = raw?.attachedProductId || raw?.linkedProduct?.id || '';
  const attachedProductTitle = raw?.attachedProductTitle || raw?.linkedProduct?.title || '';
  const attachedProductPriceRaw = raw?.attachedProductPrice ?? raw?.linkedProduct?.price;
  const attachedProductPrice =
    attachedProductPriceRaw !== undefined && attachedProductPriceRaw !== null && attachedProductPriceRaw !== ''
      ? Number(attachedProductPriceRaw)
      : 0;
  const attachedProductImageKey = raw?.attachedProductImageKey || raw?.linkedProduct?.imageKey || '';
  const attachedProductImageUrl = attachedProductImageKey
    ? getWorkerMediaUrl(attachedProductImageKey, viewerUserId)
    : raw?.linkedProduct?.imageUrl
      ? getWorkerMediaUrl(raw.linkedProduct.imageUrl, viewerUserId)
      : '';

  const synthesizedLinkedProduct: LinkedProductInfo | undefined =
    raw?.linkedProduct || attachedProductId || attachedProductTitle
      ? {
          id: attachedProductId || raw?.linkedProduct?.id || `prod_${raw?.id || raw?.mediaId || Date.now()}`,
          title: attachedProductTitle || raw?.linkedProduct?.title || 'Produit',
          price: Number.isFinite(attachedProductPrice) ? attachedProductPrice : 0,
          currency: raw?.linkedProduct?.currency || raw?.currency || 'USD',
          imageUrl: attachedProductImageUrl || undefined,
          imageKey: attachedProductImageKey || undefined,
          type: raw?.linkedProduct?.type || 'Produit',
          category: raw?.linkedProduct?.category
        }
      : undefined;

  const likeCount = typeof raw?.likeCount === 'number' ? raw.likeCount : (typeof raw?.likes === 'number' ? raw.likes : 0);
  const commentCount = typeof raw?.commentCount === 'number' ? raw.commentCount : (typeof raw?.commentsCount === 'number' ? raw.commentsCount : 0);
  const shareCount = typeof raw?.shareCount === 'number' ? raw.shareCount : (typeof raw?.sharesCount === 'number' ? raw.sharesCount : 0);
  const viewCount = typeof raw?.viewCount === 'number' ? raw.viewCount : (typeof raw?.views === 'number' ? raw.views : 0);
  const reportCount = typeof raw?.reportCount === 'number' ? raw.reportCount : (typeof raw?.reports === 'number' ? raw.reports : 0);
  const isProBoosted = Boolean(raw?.isProBoosted || raw?.isBoosted || raw?.boosted);
  const normalizedStatus = String(raw?.status || 'approved').toLowerCase();

  return {
    ...raw,
    id: raw?.id || raw?.mediaId || raw?.videoId || r2Key || `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    mediaId: raw?.mediaId || raw?.id || r2Key,
    r2Key,
    url: resolvedMediaUrl,
    kind: raw?.kind || '',
    fileType: raw?.fileType || '',
    fileSize: typeof raw?.fileSize === 'number' ? raw.fileSize : undefined,
    ownerId: raw?.ownerId || raw?.sellerId || raw?.userId || '',
    ownerUsername,
    ownerDisplayName,
    ownerAvatarKey,
    sellerId: raw?.sellerId || raw?.ownerId || raw?.userId || '',
    sellerName: ownerDisplayName || ownerUsername || displayHandle,
    sellerPhoto: resolvedSellerPhoto,
    sellerBusinessName: raw?.sellerBusinessName || ownerUsername || ownerDisplayName || undefined,
    title: raw?.title || raw?.caption || '',
    description: raw?.description || raw?.caption || '',
    caption: raw?.caption || raw?.title || '',
    videoUrl: resolvedMediaUrl,
    videoKey: r2Key || raw?.videoKey,
    thumbnailUrl: resolvedThumb,
    aspectRatio: raw?.aspectRatio || '9:16',
    likeCount,
    commentCount,
    shareCount,
    viewCount,
    reportCount,
    likes: likeCount,
    commentsCount: commentCount,
    favoritesCount: typeof raw?.favoritesCount === 'number' ? raw.favoritesCount : 0,
    sharesCount: shareCount,
    views: viewCount,
    reports: reportCount,
    hashtags: normalizeHashtagsArray(raw?.hashtags),
    watermark: parseWatermarkFlag(raw?.watermark),
    linkedProduct: synthesizedLinkedProduct,
    ...(attachedProductId ? { attachedProductId } : {}),
    ...(attachedProductTitle ? { attachedProductTitle } : {}),
    ...(attachedProductTitle || attachedProductId ? { attachedProductPrice } : {}),
    ...(attachedProductImageKey ? { attachedProductImageKey } : {}),
    isProBoosted,
    isBoosted: isProBoosted,
    visibility: raw?.visibility || 'public',
    status: normalizedStatus,
    createdAt: raw?.createdAt || new Date().toISOString()
  };
}

/**
 * Check Worker health / root endpoint
 */
export async function checkWorkerHealth(): Promise<string> {
  const res = await fetch(WORKER_URL);
  if (!res.ok) {
    throw new Error(`Worker indisponible: HTTP ${res.status} ${res.statusText}`);
  }
  return res.text();
}

/**
 * Fetch ranked feed computed by the Official AUDIS Media Worker (audisfile2)
 * GET /api/feed?userId=...&seed=...&region=...&country=...&hashtag=...&limit=...
 */
export async function getFeed(
  userIdOrOptions:
    | string
    | {
        userId?: string;
        seed?: string;
        region?: string;
        country?: string;
        hashtag?: string;
        limit?: number;
      } = '',
  limitCount: number = 20
): Promise<WorkerFeedResponse> {
  const opts =
    typeof userIdOrOptions === 'string'
      ? { userId: userIdOrOptions, limit: limitCount }
      : userIdOrOptions;

  const userId = opts.userId || '';
  const seed = opts.seed || String(Date.now());
  const url = new URL('api/feed', WORKER_URL);
  if (userId) url.searchParams.set('userId', userId);
  url.searchParams.set('seed', seed);
  if (opts.region) url.searchParams.set('region', opts.region);
  if (opts.country) url.searchParams.set('country', opts.country);
  if (opts.hashtag) url.searchParams.set('hashtag', opts.hashtag.replace(/^#/, ''));
  url.searchParams.set('limit', String(opts.limit ?? limitCount));

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  if (!res.ok) {
    const errorBody = await res.text().catch(() => '');
    throw new Error(`Erreur Worker Feed (HTTP ${res.status}): ${errorBody || res.statusText}`);
  }

  const data = await res.json();
  const rawFeed = Array.isArray(data.feed) ? data.feed : [];
  const normalizedFeed = rawFeed
    .map((item: any) => normalizeWorkerFeedItem(item, userId))
    .filter((v: VideoItem) => {
      const k = String(v.kind || '').toLowerCase();
      const s = String(v.status || 'approved').toLowerCase();
      const validKind = !k || k === 'feed-video' || k === 'reel';
      return Boolean(v.url || v.videoUrl) && validKind && s === 'approved';
    });

  return {
    feed: normalizedFeed,
    total: typeof data.total === 'number' ? data.total : normalizedFeed.length,
    hasMore: Boolean(data.hasMore),
    seed: data.seed || seed
  };
}

/**
 * Fetch a single video/media item by ID for deep linking (/video/:id)
 */
export async function getMediaById(mediaId: string, viewerUserId: string = ''): Promise<VideoItem | null> {
  if (!mediaId) return null;
  try {
    const directUrl = new URL(`api/media/${encodeURIComponent(mediaId)}`, WORKER_URL);
    if (viewerUserId) directUrl.searchParams.set('userId', viewerUserId);
    const res = await fetch(directUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (res.ok) {
      const raw = await res.json();
      const candidate = raw?.media || raw?.item || raw;
      if (candidate && (candidate.url || candidate.r2Key || candidate.videoUrl || candidate.id || candidate.mediaId)) {
        return normalizeWorkerFeedItem(candidate, viewerUserId);
      }
    }
  } catch {}
  try {
    const wide = await getFeed({ userId: viewerUserId, limit: 60 });
    return wide.feed.find((v) => v.id === mediaId || v.mediaId === mediaId) || null;
  } catch {
    return null;
  }
}

/**
 * Fetch 2x2 grid items computed by the Worker Brain
 * GET /api/grid?userId=...&type=reel|service|live&seed=...&region=...&country=...
 */
export async function getGrid(params: {
  userId?: string;
  type: 'reel' | 'service' | 'live';
  seed?: string;
  region?: string;
  country?: string;
  limit?: number;
}): Promise<WorkerGridResponse> {
  const userId = params.userId || '';
  const seed = params.seed || String(Date.now());
  const url = new URL('api/grid', WORKER_URL);
  if (userId) url.searchParams.set('userId', userId);
  url.searchParams.set('type', params.type);
  url.searchParams.set('seed', seed);
  if (params.region) url.searchParams.set('region', params.region);
  if (params.country) url.searchParams.set('country', params.country);
  if (params.limit) url.searchParams.set('limit', String(params.limit));

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  if (!res.ok) {
    const errorBody = await res.text().catch(() => '');
    throw new Error(`Erreur Worker Grid (HTTP ${res.status}): ${errorBody || res.statusText}`);
  }

  const data = await res.json();
  const rawFeed = Array.isArray(data.feed) ? data.feed : [];
  const normalizedFeed: WorkerGridItem[] = rawFeed
    .map((item: any) => {
      const base = normalizeWorkerFeedItem(item, userId);
      const imageUrl =
        base.thumbnailUrl ||
        (item?.fileType?.startsWith?.('image/') || item?.kind === 'product-image' ? (base.url || base.videoUrl) : '');
      return {
        ...base,
        kind: item?.kind,
        price: typeof item?.price === 'number' ? item.price : (item?.price ? Number(item.price) : undefined),
        currency: item?.currency || 'USD',
        imageUrl
      };
    })
    .filter((v: WorkerGridItem) => {
      const s = String(v.status || 'approved').toLowerCase();
      if (s === 'rejected' || s === 'banned' || s === 'blocked') return false;
      if (params.type === 'reel' && String(v.kind || '').toLowerCase() === 'feed-thumbnail') return false;
      return true;
    });

  return {
    feed: normalizedFeed,
    hasMore: Boolean(data.hasMore),
    seed: data.seed || seed
  };
}

/**
 * Fetch trending hashtags (for videos/reels only)
 * GET /api/hashtags/trending
 */
export async function getTrendingHashtags(): Promise<TrendingHashtagItem[]> {
  try {
    const url = new URL('api/hashtags/trending', WORKER_URL);
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data.trending) ? data.trending : [];
    return list
      .map((item: any) => {
        if (typeof item === 'string') {
          const clean = item.trim();
          return { hashtag: clean.startsWith('#') ? clean : `#${clean}`, count: 0 };
        }
        const rawTag = String(item?.hashtag || item?.tag || '').trim();
        if (!rawTag) return null;
        return {
          hashtag: rawTag.startsWith('#') ? rawTag : `#${rawTag}`,
          count: Number(item?.score ?? item?.count ?? 0)
        };
      })
      .filter(Boolean) as TrendingHashtagItem[];
  } catch {
    return [];
  }
}

/**
 * Fetch media published by a specific owner from Worker Brain
 * GET /api/my-media?userId=...&kind=...
 */
export async function getMyMedia(userId: string, kind?: string): Promise<WorkerMyMediaItem[]> {
  if (!userId) return [];
  const url = new URL('api/my-media', WORKER_URL);
  url.searchParams.set('userId', userId);
  if (kind) url.searchParams.set('kind', kind);

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });
  if (!res.ok) return [];
  const data = await res.json();
  const list = Array.isArray(data.media) ? data.media : [];
  return list.map((raw: any) => {
    const r2Key = raw?.r2Key || raw?.key || '';
    const resolvedUrl = raw?.url ? String(raw.url) : getWorkerMediaUrl(r2Key, userId);
    const isProBoosted = Boolean(raw?.isProBoosted || raw?.isBoosted || raw?.boosted);
    return {
      id: raw?.id || raw?.mediaId || r2Key,
      mediaId: raw?.mediaId || raw?.id || r2Key,
      r2Key,
      url: resolvedUrl,
      kind: raw?.kind || kind || '',
      caption: raw?.caption || '',
      title: raw?.title || raw?.caption || '',
      price: typeof raw?.price === 'number' ? raw.price : (raw?.price ? Number(raw.price) : undefined),
      ownerId: raw?.ownerId || userId,
      ownerUsername: raw?.ownerUsername || '',
      ownerDisplayName: raw?.ownerDisplayName || '',
      hashtags: normalizeHashtagsArray(raw?.hashtags),
      watermark: parseWatermarkFlag(raw?.watermark),
      likeCount: Number(raw?.likeCount ?? raw?.likes ?? 0),
      viewCount: Number(raw?.viewCount ?? raw?.views ?? 0),
      commentCount: Number(raw?.commentCount ?? raw?.commentsCount ?? 0),
      shareCount: Number(raw?.shareCount ?? raw?.sharesCount ?? 0),
      reportCount: Number(raw?.reportCount ?? raw?.reports ?? 0),
      isProBoosted,
      isBoosted: isProBoosted,
      boostedUntil: raw?.boostedUntil,
      status: String(raw?.status || 'approved').toLowerCase(),
      createdAt: raw?.createdAt
    };
  });
}

/**
 * Delete an owner's media from Worker/R2
 */
export async function deleteWorkerMedia(mediaId: string, userId: string): Promise<boolean> {
  if (!mediaId || !userId) return false;
  try {
    const delUrl = new URL(`api/media/${encodeURIComponent(mediaId)}`, WORKER_URL);
    delUrl.searchParams.set('userId', userId);
    const res = await fetch(delUrl.toString(), {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, mediaId })
    });
    if (res.ok) return true;

    // Fallback DELETE /api/my-media
    const fallbackUrl = new URL('api/my-media', WORKER_URL);
    fallbackUrl.searchParams.set('mediaId', mediaId);
    fallbackUrl.searchParams.set('userId', userId);
    const res2 = await fetch(fallbackUrl.toString(), { method: 'DELETE' });
    return res2.ok;
  } catch {
    return false;
  }
}

/**
 * Fetch status items from Worker
 * GET /api/status/list?userId=...&owners=ID1,ID2
 */
export async function getStatusList(userId: string, ownerIds: string[]): Promise<StatusItem[]> {
  if (!userId) return [];
  try {
    const url = new URL('api/status/list', WORKER_URL);
    url.searchParams.set('userId', userId);
    const cleanOwners = Array.from(new Set(ownerIds.filter(Boolean)));
    if (cleanOwners.length > 0) {
      url.searchParams.set('owners', cleanOwners.join(','));
    }
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data.statuses) ? data.statuses : [];
    return list.map((raw: any) => {
      const r2Key = raw?.r2Key || raw?.mediaKey || raw?.key || '';
      const mediaUrl = raw?.url ? String(raw.url) : getWorkerMediaUrl(r2Key || raw?.mediaUrl || '', userId);
      const inferredType =
        raw?.kind === 'status-video' || raw?.fileType?.startsWith?.('video/')
          ? 'video'
          : raw?.kind === 'status-audio' || raw?.fileType?.startsWith?.('audio/')
            ? 'audio'
            : (raw?.type || 'image');
      return {
        id: raw?.id || raw?.mediaId || r2Key,
        mediaId: raw?.mediaId || raw?.id,
        ownerId: raw?.ownerId || raw?.userId,
        userId: raw?.userId || raw?.ownerId || '',
        userName: raw?.ownerDisplayName || raw?.ownerUsername || raw?.userName || '',
        userPhoto: raw?.ownerAvatarKey ? getWorkerMediaUrl(raw.ownerAvatarKey, userId) : (raw?.userPhoto || ''),
        type: inferredType,
        url: mediaUrl,
        mediaUrl,
        mediaKey: r2Key,
        r2Key,
        caption: raw?.caption || '',
        likeCount: Number(raw?.likeCount ?? 0),
        viewCount: Number(raw?.viewCount ?? 0),
        commentCount: Number(raw?.commentCount ?? 0),
        likes: Array.isArray(raw?.likes) ? raw.likes : [],
        comments: Array.isArray(raw?.comments) ? raw.comments : [],
        views: Array.isArray(raw?.views) ? raw.views : [],
        createdAt: raw?.createdAt || new Date().toISOString(),
        expiresAt: raw?.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      } as StatusItem;
    });
  } catch {
    return [];
  }
}

/**
 * Send interaction to Worker Brain
 * POST /api/interact { userId, mediaId, action: "like" | "unlike" | "view" | "share" | "comment" }
 */
export async function interactMedia(params: {
  userId: string;
  mediaId: string;
  action: 'like' | 'unlike' | 'view' | 'share' | 'comment';
}): Promise<boolean> {
  if (!params.mediaId) return false;
  try {
    const url = new URL('api/interact', WORKER_URL);
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId || 'anonymous',
        mediaId: params.mediaId,
        action: params.action
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendView(mediaId: string, userId: string): Promise<boolean> {
  return interactMedia({ mediaId, userId, action: 'view' });
}

export async function sendLike(mediaId: string, userId: string): Promise<boolean> {
  return interactMedia({ mediaId, userId, action: 'like' });
}

export async function sendUnlike(mediaId: string, userId: string): Promise<boolean> {
  return interactMedia({ mediaId, userId, action: 'unlike' });
}

export async function sendShare(mediaId: string, userId: string): Promise<boolean> {
  return interactMedia({ mediaId, userId, action: 'share' });
}

export async function sendCommentInteract(mediaId: string, userId: string): Promise<boolean> {
  return interactMedia({ mediaId, userId, action: 'comment' });
}

/**
 * Report media to Worker Brain
 * POST /api/report { userId, mediaId, reason }
 */
export async function sendReport(mediaId: string, userId: string, reason?: string): Promise<boolean> {
  if (!mediaId) return false;
  try {
    const url = new URL('api/report', WORKER_URL);
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: userId || 'anonymous',
        mediaId,
        reason: reason || 'Inapproprié'
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * PRO Boost: Boost one video (+120 score) or all owner videos (+70 score)
 * POST /api/boost { userId, mediaId, mode: "single" | "all", days }
 */
export async function boostMedia(params: {
  userId: string;
  mediaId?: string;
  mode: 'single' | 'all';
  days: number;
}): Promise<{ ok: boolean; message?: string; data?: any }> {
  if (!params.userId) return { ok: false, message: 'Utilisateur requis' };
  try {
    const url = new URL('api/boost', WORKER_URL);
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId,
        ...(params.mediaId ? { mediaId: params.mediaId } : {}),
        mode: params.mode,
        days: params.days
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data?.error || data?.message || `Erreur HTTP ${res.status}`, data };
    }
    return { ok: true, message: data?.message || 'Boost activé', data };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Erreur réseau boost' };
  }
}

/**
 * Check PRO Boost status
 * GET /api/boost/status?userId=...&mediaId=...
 */
export async function getBoostStatus(userId: string, mediaId?: string): Promise<BoostStatusResponse> {
  const empty: BoostStatusResponse = { boosted: false, single: false, all: false, boosts: [] };
  if (!userId) return empty;
  try {
    const url = new URL('api/boost/status', WORKER_URL);
    url.searchParams.set('userId', userId);
    if (mediaId) url.searchParams.set('mediaId', mediaId);
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return empty;
    const data = await res.json();
    return {
      boosted: Boolean(data?.boosted),
      single: Boolean(data?.single),
      all: Boolean(data?.all),
      boosts: Array.isArray(data?.boosts) ? data.boosts : []
    };
  } catch {
    return empty;
  }
}

export async function scanImage(imageUrl: string): Promise<{ status: string; reason?: string }> {
  try {
    const url = new URL('api/scan-image', WORKER_URL);
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl })
    });
    if (!res.ok) return { status: 'approved' };
    return res.json();
  } catch {
    return { status: 'approved' };
  }
}
