/**
 * Real-time profanity & abuse filter for AUDIS / Joka Live chat
 */

const BLOCKED_TERMS = [
  'connard',
  'connasse',
  'salope',
  'pute',
  'putain',
  'encule',
  'enculé',
  'fdp',
  'batard',
  'bâtard',
  'merde',
  'nique',
  'ntm',
  'bordel',
  'imbecile',
  'imbécile',
  'fuck',
  'bitch',
  'shit',
  'asshole',
  'bastard',
  'slut',
  'whore',
  'motherfucker',
  'malaya',
  'mbwa',
  'mjinga',
  'mpumbavu',
  'shege',
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
}

export function containsProfanity(input: string): boolean {
  const normalized = normalizeText(input);
  return BLOCKED_TERMS.some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(normalized);
  });
}

export function sanitizeLiveComment(input: string): string {
  let out = input;
  for (const term of BLOCKED_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), (m) => '*'.repeat(m.length));
  }
  return out;
}
