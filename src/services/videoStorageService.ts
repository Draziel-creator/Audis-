/**
 * AUDIS Video Storage Service
 * Centralized through the official AUDIS Media Worker (https://audisfile2.jokajoko141.workers.dev)
 *
 * Rules:
 * - All videos and thumbnails are uploaded via the official Worker -> R2.
 * - Firestore only holds metadata, R2 keys, mediaId, ownerId, and Worker URLs.
 * - No hardcoded R2 public bucket URLs or mock sample videos.
 */

import { VideoItem } from '../types';
import { uploadMediaToWorker, getWorkerMediaUrl, MediaKind } from './r2StorageService';

export interface VideoUploadOptions {
  userId?: string;
  toUserId?: string;
  kind?: MediaKind | string;
  caption?: string;
  title?: string;
  price?: number | string;
  region?: string;
  country?: string;
  watermark?: boolean | string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  ownerAvatarKey?: string;
  hashtags?: string | string[];
  attachedProductId?: string;
  attachedProductTitle?: string;
  attachedProductPrice?: number | string;
  attachedProductImageKey?: string;
  visibility?: 'public' | 'followers';
}

/**
 * Uploads the real video file through the official Worker (NEVER sends feed-thumbnail for publishing).
 */
export const uploadVideoToR2 = async (
  file: File | Blob,
  folderOrOptions: string | VideoUploadOptions = 'videos',
  extraOptions?: VideoUploadOptions
): Promise<{
  mediaId: string;
  r2Key: string;
  videoUrl: string;
  videoKey: string;
  thumbnailUrl: string;
  thumbnailKey: string;
  size: number;
}> => {
  const options: VideoUploadOptions =
    typeof folderOrOptions === 'string' ? extraOptions || {} : folderOrOptions;
  const folder = typeof folderOrOptions === 'string' ? folderOrOptions : 'videos';

  const userId = options.userId || '';
  const videoKind =
    options.kind ||
    (folder === 'lives'
      ? 'live-replay'
      : folder === 'products'
        ? 'product-video'
        : folder === 'status'
          ? 'status-video'
          : 'feed-video');

  // Upload ONLY the real video binary through Worker -> Cloudflare R2
  const customName =
    file instanceof File ? file.name : `vid_${Date.now()}.${file.type?.includes('webm') ? 'webm' : 'mp4'}`;
  const videoRes = await uploadMediaToWorker({
    file,
    userId,
    toUserId: options.toUserId,
    kind: videoKind,
    caption: options.caption || '',
    title: options.title,
    price: options.price,
    region: options.region,
    country: options.country,
    watermark: options.watermark,
    ownerUsername: options.ownerUsername,
    ownerDisplayName: options.ownerDisplayName,
    ownerAvatarKey: options.ownerAvatarKey,
    hashtags: options.hashtags,
    attachedProductId: options.attachedProductId,
    attachedProductTitle: options.attachedProductTitle,
    attachedProductPrice: options.attachedProductPrice,
    attachedProductImageKey: options.attachedProductImageKey,
    visibility: options.visibility,
    fileName: customName
  });

  return {
    mediaId: videoRes.mediaId,
    r2Key: videoRes.r2Key,
    videoUrl: videoRes.fileUrl,
    videoKey: videoRes.r2Key,
    thumbnailUrl: '',
    thumbnailKey: '',
    size: videoRes.size
  };
};

/**
 * Resolve display/playback URL from Worker key or full HTTPS URL
 */
export const getVideoUrl = (key: string, userId?: string): string => {
  return getWorkerMediaUrl(key, userId);
};

/**
 * Generates video thumbnail Blob using HTML5 Video + Canvas
 */
export const generateThumbnailBlob = (videoFile: File | Blob): Promise<Blob | null> => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(null);

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const fileUrl = URL.createObjectURL(videoFile);
    video.src = fileUrl;

    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(fileUrl);
      resolve(blob);
    };

    const timeout = setTimeout(() => finish(null), 5000);

    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.5, video.duration ? video.duration / 3 : 0.2);
      } catch {
        clearTimeout(timeout);
        finish(null);
      }
    };

    video.onseeked = () => {
      clearTimeout(timeout);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 1138;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => finish(blob),
            'image/jpeg',
            0.85
          );
          return;
        }
      } catch (e) {
        console.warn('Canvas thumbnail note:', e);
      }
      finish(null);
    };

    video.onerror = () => {
      clearTimeout(timeout);
      finish(null);
    };
  });
};

/**
 * Generate thumbnail URL for local preview
 */
export const generateThumbnail = async (videoFile: File | Blob): Promise<string> => {
  const blob = await generateThumbnailBlob(videoFile);
  if (blob) {
    return URL.createObjectURL(blob);
  }
  return '';
};

export const SAMPLE_AUDIS_VIDEOS: VideoItem[] = [];
