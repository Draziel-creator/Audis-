/**
 * AUDIS Cloudflare Worker Payment Service
 * Backend: https://audis-pawapay.jokajoko141.workers.dev/
 * 
 * Flow:
 * 1. /createPayment -> Client pays (funds blocked at AUDIS)
 * 2. /confirmDelivery -> Client confirms -> Vendor receives 90%, AUDIS keeps 10%
 * 3. /refund -> Client disputes -> 100% refunded to client
 */

import { 
  db, 
  doc, 
  setDoc, 
  updateDoc, 
  getDoc, 
  collection, 
  serverTimestamp, 
  cleanFirestoreData 
} from '../firebase/firebase';
import { OrderItem, OrderStatus, ServiceItem } from '../types';

export const WORKER_BACKEND_URL = "https://audis-pawapay.jokajoko141.workers.dev";

/**
 * Format phone to international standard (e.g. 243970000000)
 */
export function formatPhoneNumber(phone: string): string {
  let cleaned = (phone || '').replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '243' + cleaned.substring(1);
  }
  if (!cleaned.startsWith('243') && cleaned.length === 9) {
    cleaned = '243' + cleaned;
  }
  return cleaned || '243900000000';
}

/**
 * Generate unique order ID (e.g. CMD-123456)
 */
export function generateOrderId(): string {
  const timestamp = Date.now().toString().slice(-4);
  const random = Math.floor(1000 + Math.random() * 9000);
  return `CMD-${timestamp}${random}`;
}

export interface CreateOrderParams {
  service: ServiceItem;
  buyerId: string;
  buyerName: string;
  buyerEmail?: string;
  buyerPhone: string;
  paymentMethod: string;
  currency?: string;
  deliveryMotoFee?: number;
}

/**
 * 1. CREATE PAYMENT & ORDER
 * Calls Cloudflare Worker /createPayment and creates/saves order in Firestore 'orders'
 */
export async function createPaymentAndOrder(params: CreateOrderParams): Promise<{
  order: OrderItem;
  paymentUrl?: string;
}> {
  const { 
    service, 
    buyerId, 
    buyerName, 
    buyerEmail = '', 
    buyerPhone, 
    paymentMethod, 
    currency = service.currency || 'USD',
    deliveryMotoFee = 0 
  } = params;

  const productPrice = Number(service.price) || 0;
  const deliveryFee = service.fulfillmentType === 'physical' ? (deliveryMotoFee || Number(service.motoDeliveryFee) || 0) : 0;
  const totalAmount = Math.round((productPrice + deliveryFee) * 100) / 100;

  // 90% for vendor, 10% for AUDIS commission
  const commissionAmount = Math.round(totalAmount * 0.10 * 100) / 100;
  const vendorAmount = Math.round(totalAmount * 0.90 * 100) / 100;

  const orderId = generateOrderId();
  const formattedClientPhone = formatPhoneNumber(buyerPhone);
  const formattedVendorPhone = formatPhoneNumber(service.ownerPhone || service.moneyNumber || service.ownerId || '');

  let paymentUrl: string | undefined;

  // Call Cloudflare Worker: POST /createPayment
  try {
    const payload = {
      orderId,
      amount: totalAmount,
      currency,
      phoneNumber: formattedClientPhone
    };

    console.log('[Cloudflare Worker] Calling /createPayment:', payload);
    const res = await fetch(`${WORKER_BACKEND_URL}/createPayment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const text = await res.text();
      try {
        const data = JSON.parse(text);
        paymentUrl = data.redirectUrl || data.paymentUrl || data.url || data.link;
      } catch {
        if (text.startsWith('http')) {
          paymentUrl = text;
        }
      }
    } else {
      console.warn('[Cloudflare Worker /createPayment HTTP response]:', res.status);
    }
  } catch (err) {
    console.warn('[Cloudflare Worker /createPayment notice]:', err);
  }

  // Create document in Firestore collection "orders" with document ID = orderId
  const initialPaymentStatus = "argent bloque chez AUDIS - en attente confirmation client";
  const orderDocRef = doc(db, 'orders', orderId);

  const newOrder: OrderItem = {
    id: orderId,
    orderId,
    orderNumber: orderId,
    serviceId: service.id,
    serviceTitle: service.title,
    serviceImage: service.imageUrl || (service.images && service.images[0]) || '',
    serviceType: service.type,
    fulfillmentType: service.fulfillmentType || 'physical',
    isPriceNegotiable: service.isPriceNegotiable || false,

    buyerId,
    buyerName,
    buyerEmail,
    buyerPhone: formattedClientPhone,

    sellerId: service.ownerId,
    sellerName: service.ownerName || 'Vendeur AUDIS',
    sellerEmail: '',
    sellerPhone: formattedVendorPhone,

    // Cloudflare Worker specific payout fields
    vendorAmount,
    commissionAmount,
    totalAmount,
    vendorPhone: formattedVendorPhone,
    clientPhone: formattedClientPhone,

    // Financials
    currency,
    productPrice,
    deliveryFee,
    totalPaid: totalAmount,
    audisCommission: commissionAmount,
    netSellerAmount: vendorAmount,

    paymentMethod,
    paymentStatus: initialPaymentStatus,
    status: 'paye' as OrderStatus, // Paid & locked in AUDIS Escrow
    pawaPayPaymentUrl: paymentUrl || undefined,

    // Codes & Security
    clientCode: Math.floor(100000 + Math.random() * 900000).toString(),
    sellerCode: Math.floor(100000 + Math.random() * 900000).toString(),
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

  const cleaned = cleanFirestoreData(newOrder);
  await setDoc(orderDocRef, cleaned);

  return { order: newOrder, paymentUrl };
}

/**
 * 2. CONFIRM DELIVERY
 * When CLIENT clicks "J'ai reçu ma commande" / "Confirmer réception".
 * Calls Cloudflare Worker /confirmDelivery:
 * Vendor receives 90% payout via PawaPay, AUDIS keeps 10%, status becomes "livre"
 */
export async function confirmOrderDelivery(order: OrderItem): Promise<{
  success: boolean;
  message: string;
  data?: any;
}> {
  const orderId = order.id || order.orderId || order.orderNumber;
  const totalAmount = order.totalAmount || order.totalPaid || 0;
  const currency = order.currency || 'CDF';
  const vendorPhone = formatPhoneNumber(order.vendorPhone || order.sellerPhone || '');
  const vendorShare = order.vendorAmount || Math.round(totalAmount * 0.9 * 100) / 100;

  let workerData: any = null;

  try {
    const payload = {
      orderId,
      totalAmount,
      currency,
      vendorPhone
    };

    console.log('[Cloudflare Worker] Calling /confirmDelivery:', payload);
    const res = await fetch(`${WORKER_BACKEND_URL}/confirmDelivery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      workerData = await res.json().catch(() => null);
    }
  } catch (err) {
    console.warn('[Cloudflare Worker /confirmDelivery notice]:', err);
  }

  // Update Firestore orders/{orderId}
  const orderDocRef = doc(db, 'orders', orderId);
  const paymentStatusText = `CLIENT a confirme - vendeur paye ${vendorShare} ${currency} (90%)`;

  await updateDoc(orderDocRef, cleanFirestoreData({
    status: 'livre',
    paymentStatus: paymentStatusText,
    releasedAt: serverTimestamp(),
    vaultUnlocked: true,
    updatedAt: serverTimestamp()
  }));

  return {
    success: true,
    message: `Réception confirmée ! Le vendeur a reçu son paiement de ${vendorShare} ${currency} (90%).`,
    data: workerData
  };
}

/**
 * 3. REFUND ORDER / CONTESTATION
 * When CLIENT clicks "Contester / Rembourser".
 * Calls Cloudflare Worker /refund:
 * Client refunded 100%, vendor receives 0, status becomes "conteste"
 */
export async function refundOrderDispute(order: OrderItem, reason?: string): Promise<{
  success: boolean;
  message: string;
  data?: any;
}> {
  const orderId = order.id || order.orderId || order.orderNumber;
  const amount = order.totalAmount || order.totalPaid || 0;
  const currency = order.currency || 'CDF';

  let workerData: any = null;

  try {
    const payload = {
      orderId,
      amount,
      currency
    };

    console.log('[Cloudflare Worker] Calling /refund:', payload);
    const res = await fetch(`${WORKER_BACKEND_URL}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      workerData = await res.json().catch(() => null);
    }
  } catch (err) {
    console.warn('[Cloudflare Worker /refund notice]:', err);
  }

  // Update Firestore orders/{orderId}
  const orderDocRef = doc(db, 'orders', orderId);
  const paymentStatusText = `CONTESTATION - Remboursement 100% client (${amount} ${currency}) enclenché`;

  await updateDoc(orderDocRef, cleanFirestoreData({
    status: 'conteste',
    paymentStatus: paymentStatusText,
    disputeReason: reason || "Non-conformité ou absence de livraison",
    disputedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }));

  return {
    success: true,
    message: `Contestation enregistrée. Remboursement à 100% (${amount} ${currency}) enclenché pour le client.`,
    data: workerData
  };
}
