/**
 * Smart fuzzy search, bilingual synonym expansion, Lotto shuffle,
 * and persistent Sponsored slider full-rotation queue for AUDIS.
 */

const SYNONYM_GROUPS: string[][] = [
  ['chaussure', 'chaussures', 'sneaker', 'sneakers', 'basket', 'baskets', 'sandale', 'sandales', 'soulier', 'souliers', 'botte', 'bottes', 'talon', 'talons', 'shoe', 'shoes', 'nikes', 'adidas', 'jordan'],
  ['telephone', 'telephones', 'tel', 'smartphone', 'smartphones', 'iphone', 'samsung', 'android', 'mobile', 'portable', 'cellulaire', 'tecno', 'infinix', 'xiaomi', 'redmi', 'oppo', 'huawei', 'pixel'],
  ['pc', 'ordinateur', 'ordinateurs', 'laptop', 'laptops', 'machine', 'machines', 'macbook', 'hp', 'dell', 'lenovo', 'asus', 'acer', 'informatique', 'clavier', 'souris', 'ecran'],
  ['habit', 'habits', 'vetement', 'vetements', 'mode', 'fashion', 'robe', 'robes', 'pantalon', 'pantalons', 'tshirt', 'chemise', 'veste', 'pull', 'jupe', 'costume', 'jean', 'jeans'],
  ['beaute', 'cosmetique', 'cosmetiques', 'parfum', 'parfums', 'creme', 'maquillage', 'coiffure', 'meche', 'meches', 'perruque', 'perruques', 'soin', 'soins', 'savon', 'huile'],
  ['maison', 'meuble', 'meubles', 'canape', 'lit', 'matelas', 'table', 'chaise', 'cuisine', 'electromenager', 'frigo', 'mixeur', 'marmite', 'decoration', 'deco'],
  ['logement', 'chambre', 'chambres', 'studio', 'maison', 'appartement', 'loyer', 'colocation', 'parcelle', 'terrain', 'immobilier'],
  ['devoir', 'devoirs', 'tfc', 'memoire', 'memoires', 'these', 'theses', 'travail', 'recherche', 'redaction', 'expose', 'exposes', 'tp'],
  ['saisie', 'frappe', 'dactylographie', 'word', 'excel', 'powerpoint', 'pdf', 'document', 'documents', 'cv'],
  ['impression', 'imprimer', 'reliure', 'photocopie', 'scan', 'plastification', 'tirage'],
  ['cours', 'repetition', 'tutorat', 'formation', 'professeur', 'maths', 'statistiques', 'comptabilite', 'anglais', 'informatique', 'coaching'],
  ['design', 'graphisme', 'logo', 'affiche', 'affiches', 'flyer', 'flyers', 'montage', 'video', 'photoshop', 'canva', 'branding'],
  ['traduction', 'traduire', 'anglais', 'francais', 'swahili', 'lingala', 'espagnol'],
  ['nourriture', 'repas', 'plat', 'plats', 'restaurant', 'traiteur', 'gateau', 'patisserie', 'boisson', 'jus', 'alimentation', 'livraison'],
  ['moto', 'voiture', 'auto', 'vehicule', 'vehicules', 'transport', 'piece', 'pieces', 'casque'],
  ['sac', 'sacs', 'sacoche', 'cartable', 'valise', 'montre', 'montres', 'bijou', 'bijoux', 'lunette', 'lunettes', 'accessoire', 'accessoires'],
  ['sante', 'pharmacie', 'sport', 'fitness', 'musculation', 'complement', 'vitamines'],
  ['site', 'application', 'app', 'apk', 'web', 'developpement', 'code', 'logiciel', 'ecommerce'],
  ['audio', 'ecouteur', 'ecouteurs', 'airpods', 'casque', 'baffle', 'hautparleur', 'enceinte', 'micro', 'musique', 'studio']
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    SYNONYM_LOOKUP.set(term, group);
  }
}

export function normalizeSearchText(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s#@._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 3) return Math.abs(m - n);

  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function expandTokenSynonyms(token: string): string[] {
  const out = new Set<string>([token]);
  const direct = SYNONYM_LOOKUP.get(token);
  if (direct) {
    direct.forEach((s) => out.add(s));
  }
  if (token.length >= 3) {
    for (const group of SYNONYM_GROUPS) {
      if (group.some((w) => w.startsWith(token) || (w.length >= 4 && token.startsWith(w)))) {
        group.forEach((s) => out.add(s));
      }
    }
  }
  return Array.from(out);
}

/**
 * Returns a relevance score >= 0 (0 = no match, higher = better match).
 * Supports exact matches, prefixes, accents ignored, typos (Levenshtein <= 2), and synonym groups.
 */
export function computeSmartMatchScore(
  rawQuery: string,
  fields: Array<string | null | undefined>
): number {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return 1;

  const corpusRaw = fields.filter(Boolean).join(' ');
  const corpus = normalizeSearchText(corpusRaw);
  if (!corpus) return 0;

  // Full phrase substring fast path
  if (corpus.includes(qNorm)) {
    return 100 + (corpus.startsWith(qNorm) ? 20 : 0);
  }

  const queryTokens = qNorm.split(/\s+/).filter((t) => t.length >= 1);
  if (queryTokens.length === 0) return 1;

  const corpusWords = corpus.split(/[\s,.;:/|()_-]+/).filter(Boolean);
  let totalScore = 0;
  let matchedTokens = 0;

  for (const tok of queryTokens) {
    let bestForToken = 0;
    const expanded = expandTokenSynonyms(tok);

    for (const variant of expanded) {
      const isDirect = variant === tok;
      if (corpus.includes(variant)) {
        bestForToken = Math.max(bestForToken, isDirect ? 50 : 28);
        continue;
      }

      if (variant.length >= 3) {
        for (const word of corpusWords) {
          if (word.startsWith(variant) || variant.startsWith(word)) {
            if (word.length >= 3) {
              bestForToken = Math.max(bestForToken, isDirect ? 40 : 22);
            }
          } else if (isDirect && tok.length >= 4 && Math.abs(word.length - tok.length) <= 2) {
            const dist = levenshtein(tok, word);
            const maxAllowed = tok.length >= 7 ? 2 : 1;
            if (dist <= maxAllowed) {
              bestForToken = Math.max(bestForToken, 24 - dist * 6);
            }
          }
        }
      }
    }

    if (bestForToken > 0) {
      matchedTokens++;
      totalScore += bestForToken;
    }
  }

  // Require at least all tokens for short queries (1-2 words) or >= 50% tokens for longer queries
  const required = queryTokens.length <= 2 ? queryTokens.length : Math.ceil(queryTokens.length * 0.5);
  if (matchedTokens < required) return 0;

  return totalScore;
}

/**
 * Generates up to `maxSuggestions` helpful close keywords/categories when a search returns 0 exact matches.
 */
export function getSmartSearchSuggestions(
  rawQuery: string,
  candidates: string[],
  maxSuggestions = 4
): string[] {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm || qNorm.length < 2) return [];

  const unique = Array.from(new Set(candidates.map((c) => c.trim()).filter((c) => c.length >= 2)));
  const scored = unique
    .map((label) => {
      const lNorm = normalizeSearchText(label);
      let score = computeSmartMatchScore(qNorm, [label]);
      if (score === 0) {
        const words = lNorm.split(/\s+/);
        for (const w of words) {
          const dist = levenshtein(qNorm, w);
          if (dist <= 2) {
            score = Math.max(score, 15 - dist * 4);
          }
        }
      }
      return { label, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, maxSuggestions).map((s) => s.label);
}

/**
 * True Fisher-Yates ("Lotto") random shuffle on every refresh / call.
 */
export function lottoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const SPONSORED_CYCLE_KEY = 'audis_sponsored_seen_cycle_v1';

function readSeenSponsoredIds(): string[] {
  try {
    const raw = localStorage.getItem(SPONSORED_CYCLE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeSeenSponsoredIds(ids: string[]): void {
  try {
    localStorage.setItem(SPONSORED_CYCLE_KEY, JSON.stringify(ids));
  } catch {}
}

/**
 * Marks a sponsored slide as viewed in the current rotation cycle.
 * Once all active slides have been seen, the cycle resets automatically so rotation restarts cleanly.
 */
export function markSponsoredSlideSeen(slideId: string, allActiveIds: string[]): void {
  if (!slideId || allActiveIds.length === 0) return;
  const activeSet = new Set(allActiveIds);
  const currentSeen = readSeenSponsoredIds().filter((id) => activeSet.has(id));
  if (!currentSeen.includes(slideId)) {
    currentSeen.push(slideId);
  }
  if (currentSeen.length >= allActiveIds.length) {
    // Full rotation completed -> reset cycle keeping only the just-viewed one at the end of next cycle
    writeSeenSponsoredIds([slideId]);
  } else {
    writeSeenSponsoredIds(currentSeen);
  }
}

/**
 * Orders active sponsored slides so unseen slides always come FIRST (shuffled in lotto),
 * ensuring every boosted product/shop is displayed before any repeats on refresh.
 */
export function orderSponsoredSlidesForCycle<T extends { id: string }>(slides: T[]): T[] {
  if (slides.length <= 1) return slides;
  const activeIds = slides.map((s) => s.id);
  const seenSet = new Set(readSeenSponsoredIds().filter((id) => activeIds.includes(id)));

  const unseen = slides.filter((s) => !seenSet.has(s.id));
  const seen = slides.filter((s) => seenSet.has(s.id));

  if (unseen.length === 0) {
    writeSeenSponsoredIds([]);
    return lottoShuffle(slides);
  }

  return [...lottoShuffle(unseen), ...lottoShuffle(seen)];
}
