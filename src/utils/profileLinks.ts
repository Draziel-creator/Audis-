import { UserProfileLink } from '../types';

export const MAX_PROFILE_LINKS = 5;

export interface ProfileLinkValidationResult {
  valid: boolean;
  url: string;
  error?: string;
}

/**
 * Normalizes and validates a user-entered profile link URL.
 * - Automatically prepends "https://" when no protocol is specified.
 * - Rejects dangerous protocols (javascript:, data:, file:, etc.), spaces, or invalid domains.
 * - Returns "Lien invalide, vérifie" on failure.
 */
export function normalizeAndValidateProfileUrl(rawUrl: string): ProfileLinkValidationResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return { valid: false, url: '', error: 'Lien invalide, vérifie' };
  }

  let candidate = trimmed;
  const schemeMatch = candidate.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return { valid: false, url: '', error: 'Lien invalide, vérifie' };
    }
    if (!/^https?:\/\//i.test(candidate)) {
      return { valid: false, url: '', error: 'Lien invalide, vérifie' };
    }
  } else {
    candidate = candidate.replace(/^\/+/, '');
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, url: '', error: 'Lien invalide, vérifie' };
    }

    const hostname = parsed.hostname;
    if (
      !hostname ||
      !hostname.includes('.') ||
      hostname.startsWith('.') ||
      hostname.endsWith('.') ||
      hostname.includes('..')
    ) {
      return { valid: false, url: '', error: 'Lien invalide, vérifie' };
    }

    const parts = hostname.split('.');
    const tld = parts[parts.length - 1] || '';
    if (!/^[a-zA-Z]{2,}$/.test(tld)) {
      return { valid: false, url: '', error: 'Lien invalide, vérifie' };
    }

    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, url: '', error: 'Lien invalide, vérifie' };
  }
}

/**
 * Sanitizes an array of profile links read from Firestore, ensuring valid URLs and max 5 entries.
 */
export function sanitizeProfileLinks(rawLinks: unknown): UserProfileLink[] {
  if (!Array.isArray(rawLinks)) return [];
  const cleaned: UserProfileLink[] = [];
  for (let i = 0; i < rawLinks.length && cleaned.length < MAX_PROFILE_LINKS; i++) {
    const item = rawLinks[i] as Partial<UserProfileLink> | null | undefined;
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
    if (!title || !rawUrl) continue;
    const check = normalizeAndValidateProfileUrl(rawUrl);
    if (!check.valid) continue;
    cleaned.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `link_${i + 1}`,
      title: title.slice(0, 48),
      url: check.url,
    });
  }
  return cleaned;
}
