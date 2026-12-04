/**
 * Local Offline Cache & Persistent Media Outbox Queue for AUDIS Messaging
 * - Immediate render of cached chats, messages, and user profiles even with 0 network
 * - IndexedDB blob storage for offline images, videos, and audio notes
 * - Automatic retry & ordered delivery on reconnect
 */

import { ChatItem, MessageContentType, MessageItem, UserProfile } from '../types';

const CHATS_CACHE_PREFIX = 'audis_chats_cache_v1_';
const MSGS_CACHE_PREFIX = 'audis_msgs_cache_v1_';
const USERS_CACHE_KEY = 'audis_users_cache_v1';
const OUTBOX_META_PREFIX = 'audis_outbox_v1_';

const IDB_NAME = 'audis_messaging_blobs';
const IDB_STORE = 'blobs';
const IDB_VERSION = 1;

const objectUrlMemoryMap = new Map<string, string>();

export interface OutboxQueuedItem {
  localId: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  type: MessageContentType;
  text: string;
  replyTo?: {
    id: string;
    senderName: string;
    text: string;
    type?: MessageContentType;
  };
  targets: {
    toUserId?: string;
    groupId?: string;
    channelId?: string;
  };
  hasBlob?: boolean;
  fileName?: string;
  fileSize?: number;
  fileMime?: string;
  isGif?: boolean;
  videoShape?: string;
  viewOnce?: boolean;
  mediaKind?: string;
  audioDuration?: number;
  ephemeralDuration?: number;
  status: 'pending' | 'uploading' | 'failed';
  error?: string;
  createdAtMs: number;
}

function serializeTimestampValue(val: any): any {
  if (!val) return null;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  return val;
}

function reviveTimestampObj(ms: any) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ms;
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: 0,
    toMillis: () => ms,
    toDate: () => new Date(ms)
  };
}

export function saveChatsCache(uid: string, chats: ChatItem[]): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    const compact = chats.slice(0, 80).map((c) => ({
      ...c,
      updatedAt: serializeTimestampValue(c.updatedAt),
      otherUser: c.otherUser
        ? {
            id: c.otherUser.id,
            uid: (c.otherUser as any).uid || c.otherUser.id,
            displayName: c.otherUser.displayName,
            photoURL: c.otherUser.photoURL,
            photoKey: (c.otherUser as any).photoKey,
            profileImageKey: (c.otherUser as any).profileImageKey,
            photoBase64: c.otherUser.photoBase64,
            isPro: c.otherUser.isPro,
            isOnline: c.otherUser.isOnline,
            lastSeen: serializeTimestampValue(c.otherUser.lastSeen),
            email: c.otherUser.email
          }
        : undefined
    }));
    localStorage.setItem(`${CHATS_CACHE_PREFIX}${uid}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadChatsCache(uid: string): ChatItem[] {
  if (!uid || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${CHATS_CACHE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((c: any) => ({
      ...c,
      updatedAt: reviveTimestampObj(c.updatedAt),
      otherUser: c.otherUser
        ? {
            ...c.otherUser,
            lastSeen: reviveTimestampObj(c.otherUser.lastSeen)
          }
        : undefined
    }));
  } catch {
    return [];
  }
}

export function saveMessagesCache(chatId: string, messages: MessageItem[]): void {
  if (!chatId || typeof localStorage === 'undefined') return;
  try {
    const cleanMsgs = messages
      .filter((m) => !m.localPending)
      .slice(-100)
      .map((m) => ({
        ...m,
        createdAt: serializeTimestampValue(m.createdAt),
        ephemeralExpiresAt: serializeTimestampValue(m.ephemeralExpiresAt)
      }));
    localStorage.setItem(`${MSGS_CACHE_PREFIX}${chatId}`, JSON.stringify(cleanMsgs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMessagesCache(chatId: string): MessageItem[] {
  if (!chatId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${MSGS_CACHE_PREFIX}${chatId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m: any) => ({
      ...m,
      createdAt: reviveTimestampObj(m.createdAt)
    }));
  } catch {
    return [];
  }
}

export function saveUsersCache(users: Record<string, Partial<UserProfile>>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const existing = loadUsersCache();
    const merged: Record<string, any> = { ...existing };
    for (const [uid, u] of Object.entries(users)) {
      merged[uid] = {
        id: uid,
        uid,
        displayName: u.displayName || 'Membre AUDIS',
        photoURL: u.photoURL || u.photoBase64 || '',
        photoKey: (u as any).photoKey || '',
        profileImageKey: (u as any).profileImageKey || '',
        isPro: Boolean(u.isPro),
        isOnline: Boolean(u.isOnline),
        lastSeen: serializeTimestampValue(u.lastSeen),
        email: u.email || ''
      };
    }
    const keys = Object.keys(merged);
    if (keys.length > 200) {
      for (const k of keys.slice(0, keys.length - 200)) {
        delete merged[k];
      }
    }
    localStorage.setItem(USERS_CACHE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore quota error
  }
}

export function loadUsersCache(): Record<string, UserProfile> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(USERS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, UserProfile> = {};
    for (const [uid, u] of Object.entries<any>(parsed)) {
      out[uid] = {
        ...u,
        lastSeen: reviveTimestampObj(u.lastSeen)
      } as UserProfile;
    }
    return out;
  } catch {
    return {};
  }
}

// ---------------- IndexedDB Blob Storage for Offline Media ----------------

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
  });
}

export async function putOutboxBlob(localId: string, blob: Blob): Promise<void> {
  try {
    const url = URL.createObjectURL(blob);
    objectUrlMemoryMap.set(localId, url);
  } catch {}
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Best-effort blob persistence
  }
}

export async function getOutboxBlob(localId: string): Promise<Blob | null> {
  try {
    const db = await openBlobDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(localId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteOutboxBlob(localId: string): Promise<void> {
  const cachedUrl = objectUrlMemoryMap.get(localId);
  if (cachedUrl) {
    try { URL.revokeObjectURL(cachedUrl); } catch {}
    objectUrlMemoryMap.delete(localId);
  }
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

export async function getOutboxObjectUrl(localId: string): Promise<string | undefined> {
  if (objectUrlMemoryMap.has(localId)) {
    return objectUrlMemoryMap.get(localId);
  }
  const blob = await getOutboxBlob(localId);
  if (!blob) return undefined;
  try {
    const url = URL.createObjectURL(blob);
    objectUrlMemoryMap.set(localId, url);
    return url;
  } catch {
    return undefined;
  }
}

export function loadOutboxQueue(uid: string): OutboxQueuedItem[] {
  if (!uid || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${OUTBOX_META_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOutboxQueue(uid: string, list: OutboxQueuedItem[]): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${OUTBOX_META_PREFIX}${uid}`, JSON.stringify(list));
  } catch {}
}

export function enqueueOutboxItem(uid: string, item: OutboxQueuedItem): OutboxQueuedItem[] {
  const current = loadOutboxQueue(uid).filter((i) => i.localId !== item.localId);
  const next = [...current, item];
  saveOutboxQueue(uid, next);
  return next;
}

export function updateOutboxItem(
  uid: string,
  localId: string,
  patch: Partial<OutboxQueuedItem>
): OutboxQueuedItem[] {
  const current = loadOutboxQueue(uid);
  const next = current.map((i) => (i.localId === localId ? { ...i, ...patch } : i));
  saveOutboxQueue(uid, next);
  return next;
}

export async function removeOutboxItem(uid: string, localId: string): Promise<OutboxQueuedItem[]> {
  const next = loadOutboxQueue(uid).filter((i) => i.localId !== localId);
  saveOutboxQueue(uid, next);
  await deleteOutboxBlob(localId);
  return next;
}

export function outboxItemToMessage(item: OutboxQueuedItem, previewUrl?: string): MessageItem {
  return {
    id: item.localId,
    chatId: item.chatId,
    senderId: item.senderId,
    senderName: item.senderName,
    senderPhoto: item.senderPhoto,
    text: item.text,
    type: item.type,
    fileUrl: previewUrl || objectUrlMemoryMap.get(item.localId) || undefined,
    localObjectUrl: previewUrl || objectUrlMemoryMap.get(item.localId) || undefined,
    fileName: item.fileName,
    fileSize: item.fileSize,
    fileMime: item.fileMime,
    isGif: item.isGif,
    videoShape: item.videoShape,
    viewOnce: item.viewOnce,
    audioDuration: item.audioDuration,
    replyTo: item.replyTo,
    read: false,
    isRead: false,
    delivered: false,
    localPending: true,
    localStatus: item.status,
    localError: item.error,
    createdAt: reviveTimestampObj(item.createdAtMs)
  };
}

// ---------------- Local-Cache-Only Chat Wallpaper Storage ----------------
const WALLPAPER_BLOB_KEY = 'audis_local_chat_wallpaper_blob';
const WALLPAPER_DATA_URL_FALLBACK_KEY = 'audis_local_chat_wallpaper_dataurl';
export const LOCAL_WALLPAPER_SENTINEL = 'local-cache://chat-wallpaper';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export async function saveLocalChatWallpaper(file: File): Promise<string> {
  // 1. Store raw image binary directly in IndexedDB so deleting from device gallery never breaks it
  await putOutboxBlob(WALLPAPER_BLOB_KEY, file);

  // 2. Also store a compressed or direct fallback in localStorage if small enough (< 2.2 MB)
  try {
    if (file.size <= 2_200_000) {
      const dataUrl = await blobToDataUrl(file);
      localStorage.setItem(WALLPAPER_DATA_URL_FALLBACK_KEY, dataUrl);
    } else {
      localStorage.removeItem(WALLPAPER_DATA_URL_FALLBACK_KEY);
    }
  } catch {
    // IndexedDB remains authoritative even when localStorage is tight
  }

  return LOCAL_WALLPAPER_SENTINEL;
}

export async function getLocalChatWallpaperUrl(): Promise<string | null> {
  try {
    const url = await getOutboxObjectUrl(WALLPAPER_BLOB_KEY);
    if (url) return url;
  } catch {}
  try {
    const fallback = localStorage.getItem(WALLPAPER_DATA_URL_FALLBACK_KEY);
    if (fallback) return fallback;
  } catch {}
  return null;
}

export async function clearLocalChatWallpaper(): Promise<void> {
  await deleteOutboxBlob(WALLPAPER_BLOB_KEY);
  try {
    localStorage.removeItem(WALLPAPER_DATA_URL_FALLBACK_KEY);
  } catch {}
}

// ---------------- Offline Avatar & Media Cache Storage Helper ----------------
const OFFLINE_MEDIA_CACHE_NAME = 'audis-offline-media-v1';
const cachedMediaObjectUrls = new Map<string, string>();

export async function cacheRemoteMediaForOffline(url?: string): Promise<void> {
  if (!url || !url.startsWith('http') || typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
    const existing = await cache.match(url);
    if (!existing) {
      const resp = await fetch(url, { mode: 'cors' }).catch(() => null);
      if (resp && resp.ok) {
        await cache.put(url, resp.clone());
      }
    }
  } catch {}
}

export async function getOfflineCachedMediaUrl(url?: string): Promise<string | null> {
  if (!url || !url.startsWith('http')) return url || null;
  if (cachedMediaObjectUrls.has(url)) {
    return cachedMediaObjectUrls.get(url) || url;
  }
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
    const match = await cache.match(url);
    if (!match) return null;
    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    const objUrl = URL.createObjectURL(blob);
    cachedMediaObjectUrls.set(url, objUrl);
    return objUrl;
  } catch {
    return null;
  }
}


