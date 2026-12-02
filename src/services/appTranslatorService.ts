import { resolveTranslateTargetCode } from '../data/worldLanguages';

const CACHE_PREFIX = 'audis_ui_tr_cache_v1_';
const ORIG_TEXT_MAP = new WeakMap<Text, string>();
const ORIG_ATTR_MAP = new WeakMap<Element, { placeholder?: string; title?: string; ariaLabel?: string }>();
const memoryCacheByLang = new Map<string, Record<string, string>>();
const inFlightRequests = new Map<string, Promise<string>>();

let observerInstance: MutationObserver | null = null;
let pendingFlushTimer: number | null = null;
let currentActiveLang = 'fr';

function loadLangCache(lang: string): Record<string, string> {
  if (memoryCacheByLang.has(lang)) {
    return memoryCacheByLang.get(lang)!;
  }
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${lang}`);
    const parsed = raw ? JSON.parse(raw) : {};
    const safeObj = parsed && typeof parsed === 'object' ? parsed : {};
    memoryCacheByLang.set(lang, safeObj);
    return safeObj;
  } catch {
    const empty: Record<string, string> = {};
    memoryCacheByLang.set(lang, empty);
    return empty;
  }
}

let saveCacheTimer: number | null = null;
function schedulePersistLangCache(lang: string) {
  if (saveCacheTimer !== null) return;
  saveCacheTimer = window.setTimeout(() => {
    saveCacheTimer = null;
    try {
      const cache = memoryCacheByLang.get(lang);
      if (!cache) return;
      const entries = Object.entries(cache);
      const trimmed = entries.length > 1800 ? Object.fromEntries(entries.slice(-1800)) : cache;
      localStorage.setItem(`${CACHE_PREFIX}${lang}`, JSON.stringify(trimmed));
    } catch {
      // Ignore quota errors
    }
  }, 500);
}

function shouldSkipText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (trimmed.length > 480) return true;
  // Skip pure numbers, currencies, times, handles, URLs, emails
  if (/^[\d\s.,:/+\-()$€£%#@!?•*]+$/.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^@[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (trimmed === 'AUDIS' || trimmed === 'AUDIS.AI' || trimmed === 'PRO' || trimmed === 'USD' || trimmed === 'CDF' || trimmed === 'FC') {
    return true;
  }
  return false;
}

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  const tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'PRE') {
    return true;
  }
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.closest('[data-no-translate="true"]')) return true;
  return false;
}

export async function translateTextViaApi(text: string, targetLangCode: string): Promise<string> {
  const trimmed = text.trim();
  const target = resolveTranslateTargetCode(targetLangCode);
  if (!trimmed || target === 'fr' || target.startsWith('fr-')) return text;

  const cache = loadLangCache(target);
  if (cache[trimmed]) {
    return text.replace(trimmed, cache[trimmed]);
  }

  const flightKey = `${target}::${trimmed}`;
  const existingPromise = inFlightRequests.get(flightKey);
  if (existingPromise) {
    const res = await existingPromise;
    return text.replace(trimmed, res);
  }

  const reqPromise = (async () => {
    try {
      const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(trimmed)}`;
      const res = await fetch(gUrl);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.[0])) {
          const joined = data[0]
            .map((seg: any) => (Array.isArray(seg) ? seg[0] || '' : ''))
            .join('')
            .trim();
          if (joined) {
            cache[trimmed] = joined;
            schedulePersistLangCache(target);
            return joined;
          }
        }
      }
    } catch {
      // Fallback below
    }

    try {
      const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=fr|${encodeURIComponent(target)}`;
      const res = await fetch(mmUrl);
      if (res.ok) {
        const data = await res.json();
        const translated = data?.responseData?.translatedText;
        if (typeof translated === 'string' && translated.trim() && !translated.includes('MYMEMORY WARNING')) {
          cache[trimmed] = translated.trim();
          schedulePersistLangCache(target);
          return translated.trim();
        }
      }
    } catch {
      // Offline / network fallback returns original string
    }

    return trimmed;
  })();

  inFlightRequests.set(flightKey, reqPromise);
  try {
    const out = await reqPromise;
    return text.replace(trimmed, out);
  } finally {
    inFlightRequests.delete(flightKey);
  }
}

async function translateBatchChunk(texts: string[], targetLangCode: string): Promise<void> {
  const target = resolveTranslateTargetCode(targetLangCode);
  const cache = loadLangCache(target);
  const missing = texts.filter((t) => !cache[t]);
  if (missing.length === 0) return;

  // Join small batches with a reliable separator for single fast HTTP call
  const SEPARATOR = '\n§§§\n';
  const BATCH_SIZE = 18;
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const slice = missing.slice(i, i + BATCH_SIZE);
    const joinedPayload = slice.join(SEPARATOR);
    if (joinedPayload.length > 1800) {
      await Promise.all(slice.map((item) => translateTextViaApi(item, target)));
      continue;
    }

    try {
      const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(joinedPayload)}`;
      const res = await fetch(gUrl);
      if (res.ok) {
        const data = await res.json();
        const fullOut = Array.isArray(data?.[0])
          ? data[0].map((seg: any) => (Array.isArray(seg) ? seg[0] || '' : '')).join('')
          : '';
        const parts = fullOut.split(/\n?§§§\n?/);
        if (parts.length === slice.length) {
          slice.forEach((orig, idx) => {
            const tr = (parts[idx] || '').trim();
            if (tr) cache[orig] = tr;
          });
          schedulePersistLangCache(target);
          continue;
        }
      }
    } catch {
      // Fallback per-item
    }

    await Promise.all(slice.map((item) => translateTextViaApi(item, target)));
  }
}

function collectTranslatableNodes(root: Element): {
  textNodes: Array<{ node: Text; orig: string }>;
  attrEls: Array<{ el: Element; attrs: { placeholder?: string; title?: string; ariaLabel?: string } }>;
} {
  const textNodes: Array<{ node: Text; orig: string }> = [];
  const attrEls: Array<{ el: Element; attrs: { placeholder?: string; title?: string; ariaLabel?: string } }> = [];

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let current: Node | null = walker.currentNode;

  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      const textNode = current as Text;
      const parent = textNode.parentElement;
      if (parent && !shouldSkipElement(parent)) {
        const currentVal = textNode.nodeValue || '';
        const orig = ORIG_TEXT_MAP.has(textNode) ? ORIG_TEXT_MAP.get(textNode)! : currentVal;
        if (!ORIG_TEXT_MAP.has(textNode) && !shouldSkipText(currentVal)) {
          ORIG_TEXT_MAP.set(textNode, currentVal);
        }
        if (!shouldSkipText(orig)) {
          textNodes.push({ node: textNode, orig });
        }
      }
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as Element;
      if (!shouldSkipElement(el)) {
        const saved = ORIG_ATTR_MAP.get(el);
        const placeholder = saved?.placeholder ?? el.getAttribute('placeholder') ?? undefined;
        const title = saved?.title ?? el.getAttribute('title') ?? undefined;
        const ariaLabel = saved?.ariaLabel ?? el.getAttribute('aria-label') ?? undefined;
        if (!saved && (placeholder || title || ariaLabel)) {
          ORIG_ATTR_MAP.set(el, { placeholder, title, ariaLabel });
        }
        if (placeholder || title || ariaLabel) {
          attrEls.push({ el, attrs: { placeholder, title, ariaLabel } });
        }
      }
    }
    current = walker.nextNode();
  }

  return { textNodes, attrEls };
}

function restoreOriginalFrench(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let current: Node | null = walker.currentNode;
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      const textNode = current as Text;
      const orig = ORIG_TEXT_MAP.get(textNode);
      if (orig !== undefined && textNode.nodeValue !== orig) {
        textNode.nodeValue = orig;
      }
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as Element;
      const origAttrs = ORIG_ATTR_MAP.get(el);
      if (origAttrs) {
        if (origAttrs.placeholder !== undefined) el.setAttribute('placeholder', origAttrs.placeholder);
        if (origAttrs.title !== undefined) el.setAttribute('title', origAttrs.title);
        if (origAttrs.ariaLabel !== undefined) el.setAttribute('aria-label', origAttrs.ariaLabel);
      }
    }
    current = walker.nextNode();
  }
}

export async function applyAppWideTranslation(langCode: string) {
  currentActiveLang = langCode || 'fr';
  const root = document.getElementById('root');
  if (!root) return;

  const target = resolveTranslateTargetCode(currentActiveLang);
  document.documentElement.lang = target;

  if (target === 'fr' || target.startsWith('fr-')) {
    restoreOriginalFrench(root);
    return;
  }

  const { textNodes, attrEls } = collectTranslatableNodes(root);
  const cache = loadLangCache(target);
  const stringsToFetch = new Set<string>();

  for (const { orig } of textNodes) {
    const trimmed = orig.trim();
    if (!shouldSkipText(trimmed) && !cache[trimmed]) {
      stringsToFetch.add(trimmed);
    }
  }
  for (const { attrs } of attrEls) {
    if (attrs.placeholder && !shouldSkipText(attrs.placeholder) && !cache[attrs.placeholder.trim()]) {
      stringsToFetch.add(attrs.placeholder.trim());
    }
    if (attrs.title && !shouldSkipText(attrs.title) && !cache[attrs.title.trim()]) {
      stringsToFetch.add(attrs.title.trim());
    }
  }

  // Apply cached entries immediately for zero-lag UX
  const applyCachedToDom = () => {
    const activeTarget = resolveTranslateTargetCode(currentActiveLang);
    if (activeTarget !== target) return;

    for (const { node, orig } of textNodes) {
      const trimmed = orig.trim();
      const tr = cache[trimmed];
      if (tr) {
        const nextVal = orig.replace(trimmed, tr);
        if (node.nodeValue !== nextVal) {
          node.nodeValue = nextVal;
        }
      }
    }

    for (const { el, attrs } of attrEls) {
      if (attrs.placeholder) {
        const tr = cache[attrs.placeholder.trim()];
        if (tr && el.getAttribute('placeholder') !== tr) el.setAttribute('placeholder', tr);
      }
      if (attrs.title) {
        const tr = cache[attrs.title.trim()];
        if (tr && el.getAttribute('title') !== tr) el.setAttribute('title', tr);
      }
      if (attrs.ariaLabel) {
        const tr = cache[attrs.ariaLabel.trim()];
        if (tr && el.getAttribute('aria-label') !== tr) el.setAttribute('aria-label', tr);
      }
    }
  };

  applyCachedToDom();

  if (stringsToFetch.size > 0) {
    await translateBatchChunk(Array.from(stringsToFetch), target);
    applyCachedToDom();
  }
}

export function startAppWideTranslatorObserver(langCode: string): () => void {
  currentActiveLang = langCode || 'fr';
  const root = document.getElementById('root');
  if (!root) return () => {};

  if (observerInstance) {
    observerInstance.disconnect();
    observerInstance = null;
  }

  void applyAppWideTranslation(currentActiveLang);

  if (currentActiveLang === 'fr' || currentActiveLang.startsWith('fr-')) {
    return () => {};
  }

  observerInstance = new MutationObserver(() => {
    if (pendingFlushTimer !== null) {
      window.clearTimeout(pendingFlushTimer);
    }
    pendingFlushTimer = window.setTimeout(() => {
      pendingFlushTimer = null;
      void applyAppWideTranslation(currentActiveLang);
    }, 120);
  });

  observerInstance.observe(root, {
    childList: true,
    subtree: true
  });

  return () => {
    if (pendingFlushTimer !== null) {
      window.clearTimeout(pendingFlushTimer);
      pendingFlushTimer = null;
    }
    if (observerInstance) {
      observerInstance.disconnect();
      observerInstance = null;
    }
  };
}
