/**
 * AUDIS.AI Service
 * Powered exclusively by the official AUDIS.AI Worker:
 * https://groq.jokajoko141.workers.dev/
 */

import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit
} from '../firebase/firebase';
import { SellerAiInstruction, ServiceItem, SubscriptionRecord, UserProfile } from '../types';
import { formatPresenceStatus } from './presenceService';
import { isFutureIso } from './subscriptionService';

export const AUDIS_AI_WORKER_URL = 'https://groq.jokajoko141.workers.dev/';
export const DAILY_FREE_MESSAGES = 15;

export interface QuotaStatus {
  used: number;
  total: number;
  remaining: number;
  resetDate: string;
  isReached: boolean;
  isUnlimited?: boolean;
}

export interface AudisAiWorkerResponse {
  reponse: string;
  restant: number;
  limiteAtteinte: boolean;
}

export interface AudisAiTurn {
  sender: 'user' | 'ai';
  text: string;
}

function getTodayKey(): string {
  return new Date().toISOString().split('T')[0];
}

function getQuotaStorageKey(userId: string): string {
  return `audis_ai_quota_${userId || 'guest'}_${getTodayKey()}`;
}

export function hasActiveAiSubscription(
  userProfile?: Partial<UserProfile> | null,
  subscription?: Partial<SubscriptionRecord> | null
): boolean {
  const userAiActive =
    Boolean(userProfile?.isAiAssistantActive) &&
    (!userProfile?.aiAssistantExpiresAt || isFutureIso(userProfile.aiAssistantExpiresAt));

  const subIaActive =
    Boolean(subscription?.iaProActive) &&
    (!subscription?.iaExpiresAt || isFutureIso(subscription.iaExpiresAt));

  const packProActive =
    subscription?.pack === 'pack_pro' &&
    subscription?.status === 'actif' &&
    (!subscription?.endDate || isFutureIso(subscription.endDate));

  return Boolean(userAiActive || subIaActive || packProActive);
}

/**
 * Checks the user's daily quota of free AUDIS.AI messages (15 / day for free accounts)
 */
export function getUserQuotaStatus(
  userId: string,
  isPaidActive: boolean = false
): QuotaStatus {
  const today = getTodayKey();
  if (isPaidActive) {
    return {
      used: 0,
      total: DAILY_FREE_MESSAGES,
      remaining: DAILY_FREE_MESSAGES,
      resetDate: today,
      isReached: false,
      isUnlimited: true
    };
  }

  const storageKey = getQuotaStorageKey(userId);
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(storageKey) : null;
  const parsedUsed = raw ? parseInt(raw, 10) : 0;
  const used = Number.isFinite(parsedUsed) ? Math.max(0, Math.min(DAILY_FREE_MESSAGES, parsedUsed)) : 0;
  const remaining = Math.max(0, DAILY_FREE_MESSAGES - used);

  return {
    used,
    total: DAILY_FREE_MESSAGES,
    remaining,
    resetDate: today,
    isReached: remaining <= 0,
    isUnlimited: false
  };
}

/**
 * Syncs local daily quota state with Worker { restant, limiteAtteinte } or increments locally
 */
export function syncUserQuotaFromWorker(
  userId: string,
  restant?: number,
  limiteAtteinte?: boolean,
  isPaidActive: boolean = false
): QuotaStatus {
  if (isPaidActive) {
    return getUserQuotaStatus(userId, true);
  }

  const today = getTodayKey();
  const storageKey = getQuotaStorageKey(userId);
  const current = getUserQuotaStatus(userId, false);

  let nextUsed = current.used + 1;
  if (limiteAtteinte === true) {
    nextUsed = DAILY_FREE_MESSAGES;
  } else if (typeof restant === 'number' && Number.isFinite(restant)) {
    const clampedRemaining = Math.max(0, Math.min(DAILY_FREE_MESSAGES, Math.round(restant)));
    nextUsed = DAILY_FREE_MESSAGES - clampedRemaining;
  }

  nextUsed = Math.max(0, Math.min(DAILY_FREE_MESSAGES, nextUsed));
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(storageKey, String(nextUsed));
  }

  const remaining = Math.max(0, DAILY_FREE_MESSAGES - nextUsed);
  return {
    used: nextUsed,
    total: DAILY_FREE_MESSAGES,
    remaining,
    resetDate: today,
    isReached: remaining <= 0 || Boolean(limiteAtteinte),
    isUnlimited: false
  };
}

/**
 * Increments the daily quota count locally
 */
export function consumeUserQuota(userId: string): QuotaStatus {
  return syncUserQuotaFromWorker(userId, undefined, undefined, false);
}

/**
 * Compiles structured instructions & store hours into readable text for AUDIS.AI
 */
export function formatVendorInstructionsText(params: {
  instructions?: SellerAiInstruction[];
  hours?: string;
  legacyKnowledge?: string;
}): string {
  const sections: string[] = [];
  if (params.hours && params.hours.trim()) {
    sections.push(`Horaires d'ouverture: ${params.hours.trim()}`);
  }
  if (Array.isArray(params.instructions) && params.instructions.length > 0) {
    const lines = params.instructions
      .filter((item) => item && (item.title?.trim() || item.text?.trim()))
      .map((item) => `- [${item.title?.trim() || 'Instruction'}]: ${item.text?.trim() || ''}`);
    if (lines.length > 0) {
      sections.push(`Instructions du vendeur:\n${lines.join('\n')}`);
    }
  }
  if (params.legacyKnowledge && params.legacyKnowledge.trim()) {
    const legacyTrim = params.legacyKnowledge.trim();
    if (!sections.some((s) => s.includes(legacyTrim))) {
      sections.push(`Infos complémentaires: ${legacyTrim}`);
    }
  }
  return sections.join('\n\n');
}

/**
 * Loads real-time Firestore catalog + stock + out-of-stock + seller structured instructions
 */
export async function buildSellerCatalogAndInstructions(
  sellerId: string,
  sellerProfile?: Partial<UserProfile> | null
): Promise<{
  vendeurEnLigne: boolean;
  instructionsVendeur: string;
  catalogSummary: string;
  inStockCount: number;
  outOfStockCount: number;
}> {
  let resolvedProfile: Partial<UserProfile> | null = sellerProfile || null;

  if (sellerId) {
    try {
      const userSnap = await getDoc(doc(db, 'users', sellerId));
      if (userSnap.exists()) {
        resolvedProfile = { ...(userSnap.data() as UserProfile), id: userSnap.id, uid: userSnap.id };
      }
    } catch (err) {
      console.warn('Seller profile fetch note for AI:', err);
    }
  }

  const presence = formatPresenceStatus(resolvedProfile?.isOnline, resolvedProfile?.lastSeen);
  const vendeurEnLigne = Boolean(presence.isOnline);

  const inStockLines: string[] = [];
  const outOfStockLines: string[] = [];

  if (sellerId) {
    try {
      const servicesSnap = await getDocs(
        query(collection(db, 'services'), where('ownerId', '==', sellerId), limit(40))
      );
      servicesSnap.forEach((d) => {
        const s = d.data() as ServiceItem;
        const stockNum = typeof s.stock === 'number' ? s.stock : undefined;
        const isOut = stockNum === 0 || s.status === 'termine' || s.status === 'en_pause';
        const priceLabel = `${s.price} ${s.currency || 'USD'}${s.isPriceNegotiable ? ' (prix discutable)' : ''}`;
        const deliveryNote =
          s.motoDeliveryFee && s.motoDeliveryFee > 0 ? ` | Livraison ~${s.motoDeliveryFee}$` : '';

        if (isOut) {
          outOfStockLines.push(
            `- ${s.title} (${priceLabel}) -> RUPTURE DE STOCK / INDISPONIBLE ACTUELLEMENT`
          );
        } else {
          const stockText = typeof stockNum === 'number' ? `Stock: ${stockNum}` : 'Disponible';
          inStockLines.push(
            `- ${s.title} (${s.type || 'Produit'}) | Prix: ${priceLabel} | ${stockText}${deliveryNote}`
          );
        }
      });
    } catch (err) {
      console.warn('Seller catalog fetch note for AI:', err);
    }
  }

  const storeName =
    resolvedProfile?.businessName ||
    resolvedProfile?.displayName ||
    'Boutique AUDIS';
  const locationText = [resolvedProfile?.city, resolvedProfile?.campus, resolvedProfile?.country]
    .filter(Boolean)
    .join(', ');

  const vendorRulesText = formatVendorInstructionsText({
    instructions: resolvedProfile?.aiAssistantInstructions,
    hours: resolvedProfile?.aiAssistantHours,
    legacyKnowledge: resolvedProfile?.aiAssistantKnowledge
  });

  const catalogParts: string[] = [];
  catalogParts.push(
    `Boutique: ${storeName}${locationText ? ` (${locationText})` : ''} | Statut vendeur: ${
      vendeurEnLigne ? 'En ligne' : 'Hors ligne / Absent'
    }`
  );
  if (inStockLines.length > 0) {
    catalogParts.push(`PRODUITS & SERVICES DISPONIBLES EN STOCK (${inStockLines.length}):\n${inStockLines.join('\n')}`);
  } else {
    catalogParts.push('PRODUITS DISPONIBLES: Aucun produit publié en stock actuellement.');
  }
  if (outOfStockLines.length > 0) {
    catalogParts.push(`PRODUITS EN RUPTURE / INDISPONIBLES (${outOfStockLines.length}):\n${outOfStockLines.join('\n')}`);
  }

  const catalogSummary = catalogParts.join('\n\n');
  const instructionsVendeur = [
    'Identité: Tu es AUDIS.AI, assistant officiel intégré à la boutique sur la plateforme AUDIS.',
    vendorRulesText || 'Sois chaleureux, précis, concis et poli avec les clients.',
    catalogSummary
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    vendeurEnLigne,
    instructionsVendeur,
    catalogSummary,
    inStockCount: inStockLines.length,
    outOfStockCount: outOfStockLines.length
  };
}

/**
 * Searches real Firestore services and vendors for general AUDIS.AI marketplace chat
 */
async function buildMarketplaceContext(queryText: string): Promise<{
  contextText: string;
  matchedSellerId: string | null;
}> {
  const lowerQuery = (queryText || '').toLowerCase();
  let matchedSellerId: string | null = null;
  const vendorLines: string[] = [];
  const productLines: string[] = [];

  try {
    const [usersSnap, servicesSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(15))),
      getDocs(query(collection(db, 'services'), limit(25)))
    ]);

    usersSnap.forEach((docSnap) => {
      const u = docSnap.data() as UserProfile;
      const displayName = u.businessName || u.displayName || 'Membre AUDIS';
      const city = u.city || u.campus || 'RDC';
      const isPro = u.isPro ? 'Vendeur PRO' : 'Vendeur';
      if (
        !matchedSellerId &&
        displayName.length >= 3 &&
        lowerQuery.includes(displayName.toLowerCase())
      ) {
        matchedSellerId = docSnap.id;
      }
      vendorLines.push(`• ${displayName} (ID: ${docSnap.id}) | ${isPro} | ${city}`);
    });

    servicesSnap.forEach((docSnap) => {
      const s = docSnap.data() as ServiceItem;
      const stockNum = typeof s.stock === 'number' ? s.stock : undefined;
      const isOut = stockNum === 0 || s.status === 'termine' || s.status === 'en_pause';
      const stateLabel = isOut ? 'RUPTURE' : typeof stockNum === 'number' ? `Stock: ${stockNum}` : 'Disponible';
      productLines.push(
        `• ${s.title} — ${s.price} ${s.currency || 'USD'} (${stateLabel}) par ${s.ownerBusinessName || s.ownerName || 'Vendeur'} [#seller:${s.ownerId}]`
      );
      if (
        !matchedSellerId &&
        s.title &&
        s.title.length >= 3 &&
        lowerQuery.includes(s.title.toLowerCase())
      ) {
        matchedSellerId = s.ownerId;
      }
    });
  } catch (err) {
    console.warn('Marketplace AI context fetch note:', err);
  }

  let matchedSellerContext = '';
  if (matchedSellerId) {
    const sellerCtx = await buildSellerCatalogAndInstructions(matchedSellerId);
    matchedSellerContext = `\n\n[BOUTIQUE CIBLÉE EN TEMPS RÉEL]:\n${sellerCtx.instructionsVendeur}`;
  }

  const parts: string[] = [
    `Tu es AUDIS.AI, l'assistant officiel de la marketplace AUDIS (produits, services, commandes sécurisées Mobile Money / VisaPay, livraisons, boutiques vérifiées).`,
    `Tu peux proposer des liens internes #seller:USER_ID ou #chat:USER_ID.`
  ];
  if (productLines.length > 0) {
    parts.push(`[PRODUITS & SERVICES RÉELS SUR AUDIS]:\n${productLines.slice(0, 18).join('\n')}`);
  }
  if (vendorLines.length > 0) {
    parts.push(`[BOUTIQUES & MEMBRES AUDIS]:\n${vendorLines.slice(0, 12).join('\n')}`);
  }
  if (matchedSellerContext) {
    parts.push(matchedSellerContext);
  }

  return {
    contextText: parts.join('\n\n'),
    matchedSellerId
  };
}

/**
 * Single Worker entry point: POST https://groq.jokajoko141.workers.dev/
 */
export async function callAudisAiWorker(payload: {
  vendeurId: string | null;
  message: string;
  historique: Array<{ role: 'user' | 'assistant'; content: string }>;
  isFirstMessage: boolean;
  imageUrl?: string | null;
  audioUrl?: string | null;
  vendeurEnLigne?: boolean;
  instructionsVendeur?: string;
  userId?: string;
}): Promise<AudisAiWorkerResponse> {
  const body = {
    vendeurId: payload.vendeurId,
    message: payload.message,
    historique: payload.historique,
    isFirstMessage: Boolean(payload.isFirstMessage),
    imageUrl: payload.imageUrl || null,
    audioUrl: payload.audioUrl || null,
    vendeurEnLigne: payload.vendeurEnLigne,
    instructionsVendeur: payload.instructionsVendeur,
    userId: payload.userId
  };

  const response = await fetch(AUDIS_AI_WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000)
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const reponseText =
    typeof data?.reponse === 'string'
      ? data.reponse.trim()
      : typeof data?.reply === 'string'
      ? data.reply.trim()
      : '';

  const restant =
    typeof data?.restant === 'number' && Number.isFinite(data.restant)
      ? Math.max(0, data.restant)
      : DAILY_FREE_MESSAGES;

  const limiteAtteinte = Boolean(data?.limiteAtteinte);

  return {
    reponse: reponseText,
    restant,
    limiteAtteinte
  };
}

/**
 * Sends a message in the AUDIS.AI chat space
 */
export async function sendAudisAiMessage(params: {
  userId: string;
  userMessage: string;
  userName?: string;
  vendeurId?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  isFirstMessage?: boolean;
  isPaidUnlimited?: boolean;
  conversationHistory?: AudisAiTurn[];
}): Promise<AudisAiWorkerResponse> {
  const {
    userId,
    userMessage,
    userName = 'Membre',
    vendeurId = null,
    imageUrl = null,
    audioUrl = null,
    isPaidUnlimited = false,
    conversationHistory = []
  } = params;

  const currentQuota = getUserQuotaStatus(userId, isPaidUnlimited);
  if (!isPaidUnlimited && currentQuota.isReached) {
    return {
      reponse:
        "Tu as atteint tes 15 messages gratuits aujourd'hui, repasse demain ou passe à l'abonnement pour illimité.",
      restant: 0,
      limiteAtteinte: true
    };
  }

  const hasPriorUserTurns = conversationHistory.some((t) => t.sender === 'user');
  const isFirstMessage =
    typeof params.isFirstMessage === 'boolean' ? params.isFirstMessage : !hasPriorUserTurns;

  const marketplaceCtx = await buildMarketplaceContext(userMessage);
  const resolvedVendorId = vendeurId || marketplaceCtx.matchedSellerId;

  const greetingInstruction = isFirstMessage
    ? 'Premier message de la discussion : tu peux saluer chaleureusement une seule fois.'
    : 'Conversation déjà commencée : NE DIS PAS Bonjour et ne répète aucune formule de salutation.';

  const instructionsVendeur = `${marketplaceCtx.contextText}\n\n[RÈGLE DE CONVERSATION]:\n- Utilisateur actuel: ${userName}\n- ${greetingInstruction}\n- Réponse claire, concise (100 mots max) et directement utile.`;

  const formattedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [
    ...conversationHistory.slice(-10).map((turn) => ({
      role: (turn.sender === 'ai' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: turn.text
    }))
  ];

  try {
    const workerRes = await callAudisAiWorker({
      vendeurId: resolvedVendorId,
      message: userMessage || (imageUrl ? '[Image envoyée]' : audioUrl ? '[Note vocale envoyée]' : ''),
      historique: formattedHistory,
      isFirstMessage,
      imageUrl,
      audioUrl,
      instructionsVendeur,
      userId
    });

    if (workerRes.limiteAtteinte && !isPaidUnlimited) {
      syncUserQuotaFromWorker(userId, 0, true, false);
      return {
        reponse:
          workerRes.reponse ||
          "Tu as atteint tes 15 messages gratuits aujourd'hui, repasse demain ou passe à l'abonnement pour illimité.",
        restant: 0,
        limiteAtteinte: true
      };
    }

    const updatedQuota = syncUserQuotaFromWorker(
      userId,
      workerRes.restant,
      workerRes.limiteAtteinte,
      isPaidUnlimited
    );

    return {
      reponse:
        workerRes.reponse ||
        "AUDIS.AI est très demandé en ce moment, réessaie dans quelques secondes [ACTION_RETRY]",
      restant: updatedQuota.remaining,
      limiteAtteinte: !isPaidUnlimited && updatedQuota.isReached
    };
  } catch (err) {
    console.warn('AUDIS.AI worker call failed:', err);
    return {
      reponse:
        "AUDIS.AI est momentanément indisponible, réessaie dans quelques secondes [ACTION_RETRY]",
      restant: currentQuota.remaining,
      limiteAtteinte: false
    };
  }
}

/**
 * Seller AI Auto-Reply when the seller is OFFLINE and has an active paid AUDIS.AI subscription.
 * Returns null if the seller is ONLINE (vendeurEnLigne === true) or does not have active AI.
 */
export async function generateSellerAiAutoReply(params: {
  sellerId: string;
  sellerName: string;
  sellerProfile?: Partial<UserProfile> | null;
  clientMessage: string;
  clientName?: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  isFirstMessage?: boolean;
  conversationHistory?: AudisAiTurn[];
}): Promise<{
  reponse: string;
  skippedBecauseOnline?: boolean;
} | null> {
  const {
    sellerId,
    sellerName,
    sellerProfile,
    clientMessage,
    clientName = 'Client',
    imageUrl = null,
    audioUrl = null,
    isFirstMessage = false,
    conversationHistory = []
  } = params;

  const liveSellerCtx = await buildSellerCatalogAndInstructions(sellerId, sellerProfile);

  // If the seller is ONLINE, never trigger AUDIS.AI — the seller handles it directly
  if (liveSellerCtx.vendeurEnLigne) {
    return { reponse: '', skippedBecauseOnline: true };
  }

  const greetingRule = isFirstMessage
    ? `C'est le premier message du client ${clientName} : accueille-le chaleureusement une fois avec le nom de la boutique.`
    : `La discussion avec ${clientName} est déjà en cours : NE DIS PAS Bonjour et ne répète aucune salutation.`;

  const instructionsVendeur = [
    liveSellerCtx.instructionsVendeur,
    `[RÈGLES AUTO-RÉPONDEUR HORS LIGNE]:`,
    `- Le vendeur (${sellerName}) est actuellement hors ligne.`,
    `- ${greetingRule}`,
    `- Renseigne fidèlement sur les produits en stock, les prix, et signale clairement les articles en rupture.`,
    `- Applique strictement toutes les instructions configurées par le vendeur ci-dessus.`,
    `- Reste courtois, naturel et concis (80 mots max).`
  ].join('\n');

  const formattedHistory = conversationHistory.slice(-10).map((turn) => ({
    role: (turn.sender === 'ai' ? 'assistant' : 'user') as 'user' | 'assistant',
    content: turn.text
  }));

  try {
    const workerRes = await callAudisAiWorker({
      vendeurId: sellerId,
      message: clientMessage || (imageUrl ? '[Photo du client]' : audioUrl ? '[Note vocale du client]' : ''),
      historique: formattedHistory,
      isFirstMessage,
      imageUrl,
      audioUrl,
      vendeurEnLigne: false,
      instructionsVendeur
    });

    if (workerRes.reponse) {
      return { reponse: workerRes.reponse, skippedBecauseOnline: false };
    }
  } catch (err) {
    console.warn('Seller offline AUDIS.AI auto-reply note:', err);
  }

  return {
    reponse: `${
      isFirstMessage ? `Bienvenue chez ${sellerProfile?.businessName || sellerName} ! ` : ''
    }${sellerName} est momentanément hors ligne, mais j'ai bien transmis votre message. Vous recevrez une réponse dès son retour.`,
    skippedBecauseOnline: false
  };
}

/**
 * Instant text translation via AUDIS.AI Worker (zero external direct keys)
 */
export async function translateTextWithAi(
  text: string,
  targetLanguage: string
): Promise<string> {
  if (!text || !text.trim()) return text;
  try {
    const res = await callAudisAiWorker({
      vendeurId: null,
      message: `Traduis ce texte en ${targetLanguage}. Réponds UNIQUEMENT par la traduction exacte, sans explications ni guillemets :\n\n${text}`,
      historique: [],
      isFirstMessage: false,
      instructionsVendeur: `Tu es le traducteur intégré d'AUDIS.AI. Retourne uniquement la traduction exacte en ${targetLanguage}.`
    });
    return res.reponse || text;
  } catch {
    return text;
  }
}
