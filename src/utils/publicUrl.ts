export const CANONICAL_PUBLIC_ORIGIN = 'https://audis-vert.vercel.app';

export const CANONICAL_APK_DOWNLOAD_URL = 'https://audisapk.vercel.app/app-debug.apk';
export const CANONICAL_APK_FILENAME = 'app-debug.apk';

/**
 * Retourne toujours l'origine publique canonique (https://audis-vert.vercel.app)
 * afin d'éviter de générer des liens localhost/capacitor:// dans l'APK ou des anciens domaines.
 */
export function getCanonicalPublicOrigin(): string {
  return CANONICAL_PUBLIC_ORIGIN;
}

export function buildCanonicalProductUrl(productId: string): string {
  return `${CANONICAL_PUBLIC_ORIGIN}/produit/${encodeURIComponent(String(productId || '').trim())}`;
}

export function buildCanonicalVideoUrl(videoId: string): string {
  return `${CANONICAL_PUBLIC_ORIGIN}/video/${encodeURIComponent(String(videoId || '').trim())}`;
}

export function buildCanonicalOrderUrl(orderId: string): string {
  return `${CANONICAL_PUBLIC_ORIGIN}/commande/${encodeURIComponent(String(orderId || '').trim())}`;
}

export function buildCanonicalAmbassadorUrl(code: string): string {
  return `${CANONICAL_PUBLIC_ORIGIN}/ambassadeur/${encodeURIComponent(String(code || '').trim().toUpperCase())}`;
}

export function buildCanonicalJoinGroupUrl(chatId: string, inviteToken?: string): string {
  const base = `${CANONICAL_PUBLIC_ORIGIN}/join-group/${encodeURIComponent(String(chatId || '').trim())}`;
  return inviteToken ? `${base}?token=${encodeURIComponent(inviteToken)}` : base;
}

export type ParsedAudisDeepLink =
  | { type: 'referral'; code: string; role?: 'client' | 'vendeur' }
  | { type: 'product'; id: string }
  | { type: 'video'; id: string }
  | { type: 'order'; id: string }
  | { type: 'join_group'; chatId: string; token?: string }
  | { type: 'home' }
  | null;

/**
 * Parse un URL complet ou un chemin relatif AUDIS (/r/CODE, /ambassadeur/CODE, /produit/ID, /video/ID, /commande/ID, /join-group/ID?token=...)
 */
export function parseAudisDeepLinkUrl(rawUrl: string): ParsedAudisDeepLink {
  const value = String(rawUrl || '').trim();
  if (!value) return null;

  let pathname = value;
  let searchParams = new URLSearchParams();

  try {
    if (/^https?:\/\//i.test(value) || value.includes('://')) {
      const parsed = new URL(value);
      pathname = parsed.pathname || '/';
      searchParams = parsed.searchParams;
    } else {
      const qIdx = value.indexOf('?');
      if (qIdx >= 0) {
        pathname = value.slice(0, qIdx) || '/';
        searchParams = new URLSearchParams(value.slice(qIdx + 1));
      }
    }
  } catch {
    // Fallback to raw string parsing
  }

  const refParam = searchParams.get('ref') || searchParams.get('r') || '';
  const roleParam = searchParams.get('role');
  const parsedRole = roleParam === 'vendeur' || roleParam === 'client' ? roleParam : undefined;

  if (/^\/(r|invite|ambassadeur)\/([^/?#]+)/i.test(pathname)) {
    const m = pathname.match(/^\/(?:r|invite|ambassadeur)\/([^/?#]+)/i);
    if (m && m[1]) {
      return {
        type: 'referral',
        code: decodeURIComponent(m[1]).trim().toUpperCase(),
        role: parsedRole
      };
    }
  }

  if (refParam.trim()) {
    return {
      type: 'referral',
      code: refParam.trim().toUpperCase(),
      role: parsedRole
    };
  }

  if (/^\/produit\/([^/?#]+)/i.test(pathname)) {
    const m = pathname.match(/^\/produit\/([^/?#]+)/i);
    if (m && m[1]) {
      return { type: 'product', id: decodeURIComponent(m[1]).trim() };
    }
  }

  if (/^\/video\/([^/?#]+)/i.test(pathname)) {
    const m = pathname.match(/^\/video\/([^/?#]+)/i);
    if (m && m[1]) {
      return { type: 'video', id: decodeURIComponent(m[1]).trim() };
    }
  }

  if (/^\/commande\/([^/?#]+)/i.test(pathname)) {
    const m = pathname.match(/^\/commande\/([^/?#]+)/i);
    if (m && m[1]) {
      return { type: 'order', id: decodeURIComponent(m[1]).trim() };
    }
  }

  if (/^\/join-group\/([^/?#]+)/i.test(pathname)) {
    const m = pathname.match(/^\/join-group\/([^/?#]+)/i);
    if (m && m[1]) {
      const token = searchParams.get('token') || undefined;
      return {
        type: 'join_group',
        chatId: decodeURIComponent(m[1]).trim(),
        token
      };
    }
  }

  const joinGroupId = searchParams.get('joinGroup');
  if (joinGroupId) {
    return {
      type: 'join_group',
      chatId: joinGroupId.trim(),
      token: searchParams.get('token') || undefined
    };
  }

  if (pathname === '/' || pathname === '') {
    return { type: 'home' };
  }

  return null;
}
