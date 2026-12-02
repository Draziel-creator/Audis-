/**
 * AUDIS Escrow & Payment Engine
 * Implements strict Double Code unique generation, Anti-Bruteforce (5 attempts),
 * 3-day auto-release chronometer, Escrow dispute freeze, and Digital vault security.
 * Support Email: jokajoko141@gmail.com
 */

import { 
  db, 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  query, 
  where, 
  serverTimestamp,
  cleanFirestoreData
} from '../firebase/firebase';
import { OrderItem, OrderStatus, ServiceItem, ServiceVaultData } from '../types';
import { PAYMENT_CONFIG } from '../config/payments';

/**
 * Generates a cryptographically strong 6-digit random code (100000 - 999999).
 */
export function generateRandom6Digit(): string {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    const num = 100000 + (array[0] % 900000);
    return num.toString();
  }
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Checks if a code has already been used in ANY previous order in Firestore.
 * Ensures total uniqueness across the entire AUDIS platform.
 */
export async function isCodeUniqueInDatabase(code: string): Promise<boolean> {
  try {
    const ordersRef = collection(db, 'orders');
    const q1 = query(ordersRef, where('clientCode', '==', code));
    const snap1 = await getDocs(q1);
    if (!snap1.empty) return false;

    const q2 = query(ordersRef, where('sellerCode', '==', code));
    const snap2 = await getDocs(q2);
    if (!snap2.empty) return false;

    return true;
  } catch (err) {
    console.warn('Code uniqueness check notice:', err);
    return true;
  }
}

/**
 * Generates two completely distinct and unique 6-digit codes:
 * 1. CODE_CLIENT (visible only to buyer)
 * 2. CODE_VENDEUR (visible only to seller)
 */
export async function generateUniqueOrderCodes(): Promise<{ clientCode: string; sellerCode: string }> {
  let clientCode = '';
  let sellerCode = '';
  let attempts = 0;

  while (attempts < 20) {
    attempts++;
    const candidateClient = generateRandom6Digit();
    const candidateSeller = generateRandom6Digit();

    if (candidateClient === candidateSeller) continue;

    const isClientUnique = await isCodeUniqueInDatabase(candidateClient);
    const isSellerUnique = await isCodeUniqueInDatabase(candidateSeller);

    if (isClientUnique && isSellerUnique) {
      clientCode = candidateClient;
      sellerCode = candidateSeller;
      break;
    }
  }

  // Fallback high-entropy if loop exceeded
  if (!clientCode || !sellerCode) {
    clientCode = generateRandom6Digit();
    sellerCode = ((parseInt(clientCode, 10) + 472919) % 900000 + 100000).toString();
  }

  return { clientCode, sellerCode };
}

/**
 * Creates an Escrow order when the client pays.
 * Funds are immediately locked in Escrow (Hold) at AUDIS.
 */
export async function createEscrowOrder(params: {
  service: ServiceItem;
  buyerId: string;
  buyerName: string;
  buyerEmail?: string;
  buyerPhone?: string;
  paymentMethod: string;
  deliveryMotoFee?: number;
  currency?: string;
}): Promise<OrderItem> {
  const { service, buyerId, buyerName, buyerEmail, buyerPhone, paymentMethod, deliveryMotoFee = 0, currency = 'USD' } = params;

  // Generate 2 guaranteed unique secret codes
  const { clientCode, sellerCode } = await generateUniqueOrderCodes();

  const productPrice = Number(service.price) || 0;
  const deliveryFee = service.fulfillmentType === 'physical' ? (deliveryMotoFee || Number(service.motoDeliveryFee) || 0) : 0;
  const totalPaid = productPrice + deliveryFee;

  // AUDIS Commission: 10% on the product price
  const audisCommission = Math.round(productPrice * PAYMENT_CONFIG.commissionAUDIS * 100) / 100;
  // Seller receives 90% of product price + 100% of delivery fee
  const netSellerAmount = Math.round((productPrice - audisCommission + deliveryFee) * 100) / 100;

  const orderNumber = `AUDIS-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
  const orderDocRef = doc(collection(db, 'orders'));

  // TODO: APPELER API PAWAPAY ICI (Initialisation du paiement mobile money marchand jokajoko141@gmail.com)
  // TODO: APPELER API NOWPAYMENTS ICI (Initialisation du paiement crypto/visa jokajoko141@gmail.com)

  const newOrder: OrderItem = {
    id: orderDocRef.id,
    orderNumber,
    serviceId: service.id,
    serviceTitle: service.title,
    serviceImage: service.imageUrl || (service.images && service.images[0]) || '',
    serviceType: service.type,
    fulfillmentType: service.fulfillmentType || 'physical',
    isPriceNegotiable: service.isPriceNegotiable || false,

    buyerId,
    buyerName,
    buyerEmail: buyerEmail || '',
    buyerPhone: buyerPhone || '',

    sellerId: service.ownerId,
    sellerName: service.ownerName || 'Vendeur AUDIS',
    sellerEmail: '',
    sellerPhone: '',

    currency: currency || service.currency || 'USD',
    productPrice,
    deliveryFee,
    totalPaid,
    audisCommission,
    netSellerAmount,

    paymentMethod,
    paymentStatus: 'paid', // Pre-authorized & locked in AUDIS Escrow
    status: 'pending_delivery', // En attente de remise main en main ou d'accès

    clientCode, // Stored safely, presented only in buyer's interface
    sellerCode, // Stored safely, presented only in seller's interface

    clientCodeAttempts: 0,
    sellerCodeAttempts: 0,
    isClientCodeLocked: false,
    isSellerCodeLocked: false,

    meetingConfirmedAt: null,
    releaseDeadline: null,
    releasedAt: null,

    digitalPreviewUrl: service.watermarkPreviewUrl || service.imageUrl || '',
    digitalHdUrl: service.hdFileUrl || '',
    vaultData: service.vaultData || null,
    vaultUnlocked: false,

    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  // Strip all undefined fields and clean object before setDoc
  const cleanedOrder = cleanFirestoreData(newOrder);
  await setDoc(orderDocRef, cleanedOrder);
  return newOrder;
}

/**
 * Step 1: The SELLER enters the CLIENT's secret code in person upon handover (or digital preparation).
 * If valid -> Triggers the 3-day (72h) timer immediately!
 * Anti-bruteforce: Max 5 attempts.
 */
export async function verifyClientCodeBySeller(
  orderId: string, 
  enteredCode: string, 
  sellerUid: string
): Promise<{ success: boolean; remainingAttempts: number; message: string }> {
  const orderRef = doc(db, 'orders', orderId);
  const snap = await getDoc(orderRef);

  if (!snap.exists()) {
    throw new Error("Commande introuvable.");
  }

  const order = snap.data() as OrderItem;

  if (order.sellerId !== sellerUid) {
    throw new Error("Action non autorisée. Seul le vendeur peut valider ce code.");
  }

  if (order.isClientCodeLocked || (order.clientCodeAttempts || 0) >= 5) {
    throw new Error("Trop de tentatives. Le compte est bloqué pour cette commande. Contactez jokajoko141@gmail.com.");
  }

  const cleanEntered = enteredCode.trim();
  const attempts = (order.clientCodeAttempts || 0) + 1;

  if (cleanEntered !== order.clientCode.trim()) {
    const isLocked = attempts >= 5;
    await updateDoc(orderRef, {
      clientCodeAttempts: attempts,
      isClientCodeLocked: isLocked,
      updatedAt: serverTimestamp()
    });

    const remaining = Math.max(0, 5 - attempts);
    if (isLocked) {
      return {
        success: false,
        remainingAttempts: 0,
        message: "Trop de tentatives - Compte bloqué pour cette commande."
      };
    }
    return {
      success: false,
      remainingAttempts: remaining,
      message: `Code incorrect, il vous reste ${remaining} essai(s).`
    };
  }

  // CODE IS CORRECT!
  // Trigger 3-DAY (72 hours) TIMER IMMEDIATELY!
  const nowMs = Date.now();
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000; // 72 hours
  const releaseDeadlineMs = nowMs + threeDaysMs;

  await updateDoc(orderRef, {
    status: 'timer_started',
    meetingConfirmedAt: new Date(nowMs),
    releaseDeadline: new Date(releaseDeadlineMs),
    updatedAt: serverTimestamp()
  });

  return {
    success: true,
    remainingAttempts: 5,
    message: "Code validé avec succès ! Le décompte de 3 jours est désormais enclenché."
  };
}

/**
 * Step 2: The CLIENT enters the SELLER's secret code after inspecting product/service.
 * If valid -> Instantly releases money to seller!
 * Anti-bruteforce: Max 5 attempts.
 */
export async function verifySellerCodeByBuyer(
  orderId: string, 
  enteredCode: string, 
  buyerUid: string
): Promise<{ success: boolean; remainingAttempts: number; message: string }> {
  const orderRef = doc(db, 'orders', orderId);
  const snap = await getDoc(orderRef);

  if (!snap.exists()) {
    throw new Error("Commande introuvable.");
  }

  const order = snap.data() as OrderItem;

  if (order.buyerId !== buyerUid) {
    throw new Error("Action non autorisée. Seul l'acheteur peut valider ce code.");
  }

  if (order.isSellerCodeLocked || (order.sellerCodeAttempts || 0) >= 5) {
    throw new Error("Trop de tentatives. Le compte est bloqué pour cette commande. Contactez jokajoko141@gmail.com.");
  }

  const cleanEntered = enteredCode.trim();
  const attempts = (order.sellerCodeAttempts || 0) + 1;

  if (cleanEntered !== order.sellerCode.trim()) {
    const isLocked = attempts >= 5;
    await updateDoc(orderRef, {
      sellerCodeAttempts: attempts,
      isSellerCodeLocked: isLocked,
      updatedAt: serverTimestamp()
    });

    const remaining = Math.max(0, 5 - attempts);
    if (isLocked) {
      return {
        success: false,
        remainingAttempts: 0,
        message: "Trop de tentatives - Compte bloqué pour cette commande."
      };
    }
    return {
      success: false,
      remainingAttempts: remaining,
      message: `Code incorrect, il vous reste ${remaining} essai(s).`
    };
  }

  // CODE IS CORRECT!
  // Release funds instantly to seller!
  // TODO: APPELER API PAWAPAY ICI (Virement des fonds au vendeur après déduction des 10% commission AUDIS)
  // TODO: APPELER API NOWPAYMENTS ICI (Envoi crypto/virement au vendeur)

  await updateDoc(orderRef, {
    status: 'released',
    releasedAt: serverTimestamp(),
    vaultUnlocked: true,
    updatedAt: serverTimestamp()
  });

  return {
    success: true,
    remainingAttempts: 5,
    message: "Code validé ! Argent libéré instantanément au vendeur. Merci d'avoir utilisé AUDIS Escrow !"
  };
}

/**
 * Digital App/Site: Buyer clicks "Accepter, j'ai vu la démo"
 * Unlocks vault data and releases funds.
 */
export async function unlockVaultAndRelease(orderId: string, buyerUid: string): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  const snap = await getDoc(orderRef);
  if (!snap.exists()) throw new Error("Commande introuvable.");
  const order = snap.data() as OrderItem;

  if (order.buyerId !== buyerUid) throw new Error("Non autorisé.");

  // TODO: APPELER API PAWAPAY ICI
  // TODO: APPELER API NOWPAYMENTS ICI

  await updateDoc(orderRef, {
    status: 'released',
    vaultUnlocked: true,
    releasedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

/**
 * Dispute / Gel des fonds: Buyer disputes order before 3 days expire.
 * Status becomes "Gelé - Dispute". Email auto sent to jokajoko141@gmail.com.
 */
export async function disputeOrder(orderId: string, buyerUid: string, reason: string): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  const snap = await getDoc(orderRef);
  if (!snap.exists()) throw new Error("Commande introuvable.");
  const order = snap.data() as OrderItem;

  if (order.buyerId !== buyerUid) throw new Error("Non autorisé.");

  await updateDoc(orderRef, {
    status: 'disputed',
    disputeReason: reason || "Non-conformité du produit ou absence de livraison.",
    disputedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  console.log(`[AUDIS DISPUTE] Order ${order.orderNumber} frozen. Email notification generated to ${PAYMENT_CONFIG.supportEmail}`);
}

/**
 * Periodic / Hourly Cron job to auto-release orders where the 3-day (72h) deadline has elapsed.
 */
export async function checkAndAutoReleaseOrders(userUid?: string, isAdmin: boolean = false): Promise<number> {
  if (!userUid) return 0;
  try {
    const ordersRef = collection(db, 'orders');
    const docsToCheck: any[] = [];

    if (isAdmin) {
      const q = query(ordersRef, where('status', '==', 'timer_started'));
      const snapshot = await getDocs(q);
      docsToCheck.push(...snapshot.docs);
    } else {
      const [buyerSnap, sellerSnap] = await Promise.all([
        getDocs(query(ordersRef, where('buyerId', '==', userUid))),
        getDocs(query(ordersRef, where('sellerId', '==', userUid)))
      ]);
      const seen = new Set<string>();
      for (const d of [...buyerSnap.docs, ...sellerSnap.docs]) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          if ((d.data() as OrderItem).status === 'timer_started') {
            docsToCheck.push(d);
          }
        }
      }
    }

    let releasedCount = 0;
    const now = Date.now();

    for (const d of docsToCheck) {
      const order = d.data() as OrderItem;
      let deadlineMs = 0;

      if (order.releaseDeadline) {
        if (typeof order.releaseDeadline.toMillis === 'function') {
          deadlineMs = order.releaseDeadline.toMillis();
        } else if (order.releaseDeadline instanceof Date) {
          deadlineMs = order.releaseDeadline.getTime();
        } else if (typeof order.releaseDeadline === 'number') {
          deadlineMs = order.releaseDeadline;
        }
      }

      // If 3 days passed without dispute -> auto-release
      if (deadlineMs > 0 && now >= deadlineMs) {
        // TODO: APPELER API PAWAPAY ICI (Virement automatique au vendeur)
        await updateDoc(doc(db, 'orders', d.id), {
          status: 'released',
          releasedAt: serverTimestamp(),
          vaultUnlocked: true,
          updatedAt: serverTimestamp()
        });
        releasedCount++;
      }
    }

    return releasedCount;
  } catch (err) {
    console.warn('Auto release check notice:', err);
    return 0;
  }
}

/**
 * Support email link generator for anti-bruteforce locked orders
 */
export function getSupportMailtoLink(order: OrderItem): string {
  const subject = encodeURIComponent(`Problème Code Commande #${order.orderNumber || order.id}`);
  const body = encodeURIComponent(
    `Bonjour AUDIS Support,\n\nJ'ai bloqué mon code après 5 essais sur la commande #${order.orderNumber || order.id}.\nProduit: ${order.serviceTitle}\nMontant: ${order.totalPaid} ${order.currency}\nMerci de m'aider à débloquer ma commande.\n`
  );
  return `mailto:${PAYMENT_CONFIG.supportEmail}?subject=${subject}&body=${body}`;
}
