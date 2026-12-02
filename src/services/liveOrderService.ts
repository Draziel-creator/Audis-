import {
  db,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  runTransaction,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import { OrderItem, OrderStatus, ServiceItem, UserProfile } from '../types';
import { computeEffectiveServicePricing } from './ambassadorService';

export interface PlaceLiveOrderInput {
  liveId: string;
  liveTitle: string;
  product: ServiceItem;
  quantity: number;
  buyerId: string;
  buyerName: string;
  buyerPhoto?: string;
  buyerPhone?: string;
  buyerProfile?: Partial<UserProfile> | null;
  sellerId: string;
  sellerName: string;
  sellerPhoto?: string;
}

export interface PlaceLiveOrderResult {
  orderId: string;
  orderNumber: string;
  order: OrderItem;
  remainingStock: number | null;
}

/**
 * Place a real order from a Live Vente stream.
 * Atomically checks and decrements product stock via Firestore transaction,
 * creates `orders/{orderId}`, and notifies the seller.
 */
export async function placeLiveOrder(input: PlaceLiveOrderInput): Promise<PlaceLiveOrderResult> {
  const safeQty = Math.max(1, Math.floor(Number(input.quantity) || 1));
  const pricing = computeEffectiveServicePricing(
    input.product,
    input.buyerProfile,
    input.buyerId === input.sellerId
  );
  const unitPrice = pricing.finalPrice;
  const deliveryFee =
    input.product.fulfillmentType === 'physical' ? Number(input.product.motoDeliveryFee || 0) : 0;
  const totalAmount = Number((unitPrice * safeQty + deliveryFee).toFixed(2));
  const orderId = `ord_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const orderNumber = `LIVE-${Math.floor(100000 + Math.random() * 900000)}`;

  const productRef = doc(db, 'services', input.product.id);
  const orderRef = doc(db, 'orders', orderId);

  let remainingStock: number | null = null;

  const orderDocPayload: Record<string, any> = {
    orderId,
    orderNumber,
    liveId: input.liveId,
    liveTitle: input.liveTitle || 'Live Vente AUDIS',
    source: 'live',
    productId: input.product.id,
    productName: input.product.title,
    productImage: input.product.imageUrl || input.product.images?.[0] || '',
    productPrice: unitPrice,
    ...(pricing.appliedDiscountPct > 0
      ? {
          ambassadorDiscountPercent: pricing.appliedDiscountPct,
          ambassadorDiscountAmount: Number((pricing.discountAmount * safeQty).toFixed(2))
        }
      : {}),
    quantity: safeQty,
    totalAmount,
    deliveryFee,
    serviceId: input.product.id,
    serviceTitle: input.product.title,
    serviceImage: input.product.imageUrl || input.product.images?.[0] || '',
    serviceType: input.product.type || 'Produit',
    fulfillmentType: input.product.fulfillmentType || 'physical',
    buyerId: input.buyerId,
    clientId: input.buyerId,
    buyerName: input.buyerName || 'Acheteur AUDIS',
    buyerPhoto: input.buyerPhoto || '',
    buyerPhone: input.buyerPhone || '',
    sellerId: input.sellerId,
    vendeurId: input.sellerId,
    sellerName: input.sellerName || input.product.ownerName || 'Vendeur AUDIS',
    sellerPhoto: input.sellerPhoto || input.product.ownerPhoto || '',
    currency: input.product.currency || 'USD',
    totalPaid: totalAmount,
    audisCommission: 0,
    netSellerAmount: totalAmount,
    paymentMethod: 'Paiement à la livraison',
    paymentStatus: 'Paiement à la livraison — À convenir avec le vendeur dans le chat',
    status: 'en_attente' as OrderStatus,
    clientCode: String(Math.floor(100000 + Math.random() * 900000)),
    sellerCode: String(Math.floor(100000 + Math.random() * 900000)),
    clientCodeAttempts: 0,
    sellerCodeAttempts: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);
      if (prodSnap.exists()) {
        const prodData = prodSnap.data() as ServiceItem;
        if (typeof prodData.stock === 'number' && !Number.isNaN(prodData.stock)) {
          if (prodData.stock < safeQty) {
            throw new Error(
              prodData.stock <= 0
                ? 'Stock épuisé pour ce produit.'
                : `Stock insuffisant (${prodData.stock} disponible(s)).`
            );
          }
          const nextStock = Math.max(0, prodData.stock - safeQty);
          remainingStock = nextStock;
          tx.update(productRef, {
            stock: nextStock,
            ...(nextStock === 0 ? { status: 'termine' } : {})
          });
        }
      }
      tx.set(orderRef, orderDocPayload);
    });
  } catch (err: any) {
    if (String(err?.message || '').toLowerCase().includes('stock')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
    throw err;
  }

  // Notify seller in real time
  try {
    await addDoc(collection(db, 'user_notifications'), {
      recipientUid: input.sellerId,
      senderId: input.buyerId,
      type: 'live_order',
      orderId,
      liveId: input.liveId,
      title: 'Nouvelle commande en Live !',
      body: `${input.buyerName} a commandé ${safeQty}x ${input.product.title} (${totalAmount} ${input.product.currency || 'USD'})`,
      read: false,
      createdAt: serverTimestamp()
    });
  } catch {
    // non-fatal notification
  }

  return {
    orderId,
    orderNumber,
    order: { id: orderId, ...orderDocPayload } as OrderItem,
    remainingStock
  };
}

/**
 * Seller updates a Live / Direct order status (`en_attente` -> `confirmée` -> `expédiée` -> `livrée`)
 * and notifies the buyer immediately.
 */
export async function updateLiveOrderStatus(
  order: OrderItem,
  nextStatus: 'confirmée' | 'expédiée' | 'livrée' | 'annulée',
  actorUid: string
): Promise<void> {
  if (!order?.id) return;
  const targetRef = doc(db, 'orders', order.id);

  try {
    await updateDoc(targetRef, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
      ...(nextStatus === 'livrée' ? { releasedAt: serverTimestamp() } : {})
    });

    // If cancelled by seller, restore stock if numeric stock is used
    if (nextStatus === 'annulée' && (order.productId || order.serviceId)) {
      const prodRef = doc(db, 'services', order.productId || order.serviceId);
      const qty = Math.max(1, Number(order.quantity || 1));
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(prodRef);
        if (!snap.exists()) return;
        const d = snap.data() as ServiceItem;
        if (typeof d.stock === 'number') {
          tx.update(prodRef, { stock: d.stock + qty, status: 'en_cours' });
        }
      }).catch(() => {});
    }

    const statusLabelMap: Record<string, string> = {
      confirmée: 'confirmée par le vendeur',
      expédiée: 'expédiée / en route',
      livrée: 'livrée',
      annulée: 'annulée'
    };

    const recipientUid = actorUid === order.sellerId ? order.buyerId : order.sellerId;
    if (recipientUid) {
      await addDoc(collection(db, 'user_notifications'), {
        recipientUid,
        senderId: actorUid,
        type: 'order_status',
        orderId: order.orderId || order.id,
        liveId: order.liveId || '',
        title: `Commande ${order.orderNumber || ''}`,
        body: `Votre commande "${order.productName || order.serviceTitle}" est maintenant ${statusLabelMap[nextStatus] || nextStatus}.`,
        read: false,
        createdAt: serverTimestamp()
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    throw err;
  }
}

/**
 * Buyer cancels their own order while it is still `en_attente`, restoring product stock.
 */
export async function cancelLiveOrderByBuyer(order: OrderItem, buyerUid: string): Promise<void> {
  if (!order?.id) return;
  if (order.buyerId !== buyerUid) {
    throw new Error('Seul l’acheteur peut annuler cette commande.');
  }
  if (order.status !== 'en_attente' && order.status !== 'en attente' && order.status !== 'commande_laissee') {
    throw new Error('Cette commande a déjà été traitée par le vendeur.');
  }
  await updateLiveOrderStatus(order, 'annulée', buyerUid);
}

/**
 * Create or open deterministic direct chat `chats/{buyerId}_{sellerId}` linked to an order,
 * pinning the order card inside the chat and auto-sending the greeting on new chat.
 */
export async function createOrOpenOrderChat(params: {
  order: OrderItem;
  currentUserId: string;
  currentUserName?: string;
  currentUserPhoto?: string;
}): Promise<string> {
  const { order, currentUserId, currentUserName, currentUserPhoto } = params;
  const buyerId = order.buyerId || order.clientId || currentUserId;
  const sellerId = order.sellerId || order.vendeurId || '';
  if (!buyerId || !sellerId) {
    throw new Error('Identifiants acheteur/vendeur manquants pour ouvrir la discussion.');
  }

  const chatId = `${buyerId}_${sellerId}`;
  const chatRef = doc(db, 'chats', chatId);
  const prodName = order.productName || order.serviceTitle || 'Produit';
  const liveLabel = order.liveTitle ? ` dans ton live ${order.liveTitle}` : '';
  const initialGreeting = `Bonjour, je viens de commander ${prodName}${liveLabel}.`;

  const orderContext = {
    orderId: order.orderId || order.id,
    liveId: order.liveId || '',
    liveTitle: order.liveTitle || '',
    productId: order.productId || order.serviceId || '',
    productName: prodName,
    productImage: order.productImage || order.serviceImage || '',
    productPrice: Number(order.productPrice || 0),
    quantity: Number(order.quantity || 1),
    totalAmount: Number(order.totalAmount || order.totalPaid || order.productPrice || 0),
    currency: order.currency || 'USD',
    status: order.status || 'en_attente'
  };

  try {
    const existingSnap = await getDoc(chatRef);
    if (!existingSnap.exists()) {
      await setDoc(chatRef, {
        type: 'direct',
        buyerId,
        sellerId,
        participants: [buyerId, sellerId],
        orderId: orderContext.orderId,
        liveId: orderContext.liveId,
        orderContext,
        participantDetails: {
          [buyerId]: {
            displayName: order.buyerName || (currentUserId === buyerId ? currentUserName : '') || 'Acheteur',
            photoURL: order.buyerPhoto || (currentUserId === buyerId ? currentUserPhoto : '') || ''
          },
          [sellerId]: {
            displayName: order.sellerName || (currentUserId === sellerId ? currentUserName : '') || 'Vendeur',
            photoURL: order.sellerPhoto || (currentUserId === sellerId ? currentUserPhoto : '') || ''
          }
        },
        lastMessage: initialGreeting,
        lastSenderId: buyerId,
        unreadCounts: {
          [buyerId]: 0,
          [sellerId]: 1
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        chatId,
        senderId: buyerId,
        senderName: order.buyerName || currentUserName || 'Acheteur',
        senderPhoto: order.buyerPhoto || currentUserPhoto || '',
        text: initialGreeting,
        type: 'text',
        read: false,
        delivered: false,
        createdAt: serverTimestamp()
      });
    } else {
      await updateDoc(chatRef, {
        orderId: orderContext.orderId,
        liveId: orderContext.liveId,
        orderContext,
        updatedAt: serverTimestamp()
      });
    }
    return chatId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}`);
    throw err;
  }
}
