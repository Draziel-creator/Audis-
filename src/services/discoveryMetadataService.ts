import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';

export interface HashtagDocItem {
  id: string;
  tag: string;
  count: number;
}

export interface RegionStatItem {
  id: string;
  countryCode?: string;
  countryName?: string;
  regionName: string;
  count: number;
}

function normalizeDocId(prefix: string, raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const combined = `${prefix}_${cleaned || 'item'}`.slice(0, 120);
  return combined.length >= 2 ? combined : `${prefix}_id`;
}

export async function fetchPopularHashtags(maxItems = 35): Promise<HashtagDocItem[]> {
  try {
    const q = query(collection(db, 'hashtags'), orderBy('count', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          tag: String(data.tag || d.id.replace(/^tag_/, '')).trim(),
          count: Number(data.count || 0),
        };
      })
      .filter((item) => item.tag.length > 0);
  } catch (err) {
    console.warn('fetchPopularHashtags failed:', err);
    return [];
  }
}

export async function incrementHashtagCounts(tags: string[]): Promise<void> {
  const uniqueTags = Array.from(
    new Set(
      tags
        .map((t) => t.replace(/^#+/, '').trim())
        .filter((t) => t.length >= 1 && t.length <= 75)
    )
  ).slice(0, 15);

  if (uniqueTags.length === 0) return;

  await Promise.all(
    uniqueTags.map(async (cleanTag) => {
      const tagId = normalizeDocId('tag', cleanTag);
      const ref = doc(db, 'hashtags', tagId);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (snap.exists()) {
            const currentCount = Number(snap.data()?.count || 0);
            tx.update(ref, {
              tag: cleanTag,
              count: currentCount + 1,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(ref, {
              tag: cleanTag,
              count: 1,
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (err) {
        console.warn('incrementHashtagCounts failed for', cleanTag, err);
      }
    })
  );
}

export async function fetchPopularRegions(maxItems = 40): Promise<RegionStatItem[]> {
  try {
    const q = query(collection(db, 'regions'), orderBy('count', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          countryCode: data.countryCode ? String(data.countryCode) : undefined,
          countryName: data.countryName ? String(data.countryName) : undefined,
          regionName: String(data.regionName || '').trim(),
          count: Number(data.count || 0),
        };
      })
      .filter((item) => item.regionName.length > 0);
  } catch (err) {
    console.warn('fetchPopularRegions failed:', err);
    return [];
  }
}

export async function incrementRegionCount(params: {
  countryCode?: string;
  countryName?: string;
  regionName: string;
}): Promise<void> {
  const regionName = params.regionName.trim().slice(0, 120);
  if (!regionName) return;
  const countryCode = (params.countryCode || '').trim().toUpperCase().slice(0, 10);
  const countryName = (params.countryName || '').trim().slice(0, 120);
  const regionId = normalizeDocId('reg', `${countryCode}_${regionName}`);
  const ref = doc(db, 'regions', regionId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        const currentCount = Number(snap.data()?.count || 0);
        const payload: Record<string, any> = {
          regionName,
          count: currentCount + 1,
          updatedAt: serverTimestamp(),
        };
        if (countryCode) payload.countryCode = countryCode;
        if (countryName) payload.countryName = countryName;
        tx.update(ref, payload);
      } else {
        const payload: Record<string, any> = {
          regionName,
          count: 1,
          updatedAt: serverTimestamp(),
        };
        if (countryCode) payload.countryCode = countryCode;
        if (countryName) payload.countryName = countryName;
        tx.set(ref, payload);
      }
    });
  } catch (err) {
    console.warn('incrementRegionCount failed:', err);
  }
}
