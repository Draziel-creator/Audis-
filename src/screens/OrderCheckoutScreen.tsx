import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
  Lock, 
  CheckCircle2, 
  AlertCircle, 
  CreditCard, 
  Smartphone, 
  Coins, 
  Bike, 
  Zap, 
  ChevronRight,
  ExternalLink,
  Info,
  Award
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { 
  MOBILE_MONEY_OPERATORS, 
  CRYPTO_OPTIONS, 
  PAYMENT_CONFIG, 
  SUPPORTED_CURRENCIES 
} from '../config/payments';
import { ServiceItem, OrderItem, LinkedProductInfo } from '../types';
import { createPaymentAndOrder } from '../services/paymentWorkerService';
import { getWorkerMediaUrl } from '../services/r2StorageService';
import { db, doc, getDoc, updateDoc, setDoc, serverTimestamp } from '../firebase/firebase';
import { computeEffectiveServicePricing } from '../services/ambassadorService';

const USE_BANK_SYSTEM = false;

interface OrderCheckoutScreenProps {
  serviceId: string;
  fallbackProduct?: (LinkedProductInfo & { sellerId?: string; sellerName?: string }) | null;
  orderSource?: 'accueil' | 'video' | 'reel' | 'live' | 'shop' | string;
  onBack: () => void;
  onOrderSuccess: (order: OrderItem) => void;
  onGoToFinance: () => void;
}

export const OrderCheckoutScreen: React.FC<OrderCheckoutScreenProps> = ({
  serviceId,
  fallbackProduct,
  orderSource,
  onBack,
  onOrderSuccess,
  onGoToFinance
}) => {
  const { currentUser, userProfile, upgradeToPremium } = useAuth();
  const { t } = useLanguage();

  const isProUpgrade = serviceId === 'pro-upgrade';

  const [service, setService] = useState<ServiceItem | null>(null);
  const [loading, setLoading] = useState(!isProUpgrade);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [agreedEscrowTerms, setAgreedEscrowTerms] = useState(false);
  const [paymentCategory, setPaymentCategory] = useState<'momo' | 'card' | 'crypto'>('momo');
  const [selectedMomo, setSelectedMomo] = useState<string>('airtel_cd');
  const [selectedCrypto, setSelectedCrypto] = useState<string>('usdt_trc20');
  const [phoneNumber, setPhoneNumber] = useState(currentUser?.phoneNumber || '');
  
  // Card details state
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardHolder, setCardHolder] = useState(currentUser?.displayName || '');

  // Crypto details state
  const [cryptoWalletAddress, setCryptoWalletAddress] = useState('');

  const [buyerNotes, setBuyerNotes] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [successOrder, setSuccessOrder] = useState<OrderItem | null>(null);

  // New Direct Order System states
  const [showSellerNumber, setShowSellerNumber] = useState(false);
  const [directOrderSuccess, setDirectOrderSuccess] = useState<any | null>(null);
  const [sellerMoneyNumber, setSellerMoneyNumber] = useState<string>('');
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Direct order placement without bank system
  const handleDirectOrder = async () => {
    if (!currentUser) return;
    if (!service && !isProUpgrade) return;

    setIsProcessing(true);
    setError(null);

    try {
      const orderId = 'CMD' + Math.floor(100000 + Math.random() * 900000);
      let sellerMoney = sellerMoneyNumber;
      if (!sellerMoney && service?.ownerId) {
        try {
          const sSnap = await getDoc(doc(db, 'users', service.ownerId));
          if (sSnap.exists()) {
            sellerMoney = sSnap.data().moneyNumber || '';
            setSellerMoneyNumber(sellerMoney);
          }
        } catch {}
      }

      const orderData = {
        orderId,
        orderNumber: orderId,
        source: orderSource || 'shop',
        productId: service?.id || 'pro-upgrade',
        serviceId: service?.id || 'pro-upgrade',
        serviceTitle: isProUpgrade ? 'Abonnement PRO 3 mois' : (service?.title || 'Produit'),
        serviceImage: service?.imageUrl || '',
        serviceType: service?.type || 'Service',
        vendeurId: service?.ownerId || 'admin',
        sellerId: service?.ownerId || 'admin',
        sellerName: service?.ownerName || 'AUDIS',
        clientId: currentUser.uid,
        buyerId: currentUser.uid,
        buyerName: userProfile?.displayName || currentUser.displayName || 'Client',
        buyerPhone: phoneNumber || userProfile?.phone || '',
        vendeurMoneyNumber: sellerMoney,
        status: 'commande_laissee',
        date: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        productPrice: productPrice,
        ...(ambassadorDiscountPct > 0
          ? {
              ambassadorDiscountPercent: ambassadorDiscountPct,
              ambassadorDiscountAmount: ambassadorDiscountAmt
            }
          : {}),
        currency: currency
      };

      await setDoc(doc(db, 'orders', orderId), orderData);
      setDirectOrderSuccess(orderData);
    } catch (err: any) {
      console.error('Error placing direct order:', err);
      setError(err.message || "Erreur lors de l'enregistrement de la commande.");
    } finally {
      setIsProcessing(false);
    }
  };

  // Load service details
  useEffect(() => {
    if (isProUpgrade) return;

    let isMounted = true;
    async function loadService() {
      try {
        setLoading(true);
        const docRef = doc(db, 'services', serviceId);
        const snap = await getDoc(docRef);
        if (snap.exists() && isMounted) {
          const sData = { id: snap.id, ...snap.data() } as ServiceItem;
          setService(sData);
          if (sData.ownerId) {
            try {
              const uSnap = await getDoc(doc(db, 'users', sData.ownerId));
              if (uSnap.exists()) {
                setSellerMoneyNumber(uSnap.data().moneyNumber || '');
              }
            } catch {}
          }
        } else if (fallbackProduct && isMounted) {
          const resolvedImg = fallbackProduct.imageKey
            ? getWorkerMediaUrl(fallbackProduct.imageKey, currentUser?.uid)
            : fallbackProduct.imageUrl
              ? getWorkerMediaUrl(fallbackProduct.imageUrl, currentUser?.uid)
              : '';
          setService({
            id: fallbackProduct.id || serviceId,
            ownerId: fallbackProduct.sellerId || '',
            title: fallbackProduct.title || 'Produit',
            description: fallbackProduct.title || '',
            imageUrl: resolvedImg,
            type: fallbackProduct.type === 'Service' ? 'Service' : 'Produit',
            category: fallbackProduct.category || 'Produits',
            price: Number(fallbackProduct.price || 0),
            currency: fallbackProduct.currency || 'USD',
            ambassadorDiscountPercent: fallbackProduct.ambassadorDiscountPercent,
            status: 'actif',
            likes: 0,
            ownerName: fallbackProduct.sellerName || ''
          });
          if (fallbackProduct.sellerId) {
            try {
              const uSnap = await getDoc(doc(db, 'users', fallbackProduct.sellerId));
              if (uSnap.exists() && isMounted) {
                setSellerMoneyNumber(uSnap.data().moneyNumber || '');
              }
            } catch {}
          }
        } else if (isMounted) {
          setError("Service ou produit introuvable.");
        }
      } catch (err: any) {
        console.error('Error fetching service for order:', err);
        if (isMounted) setError("Erreur de chargement de la fiche.");
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadService();
    return () => { isMounted = false; };
  }, [serviceId, isProUpgrade, fallbackProduct, currentUser?.uid]);

  // Financial calculations with real seller promos + Client Ambassador discounts
  const currency = isProUpgrade ? 'USD' : (service?.currency || 'USD');
  const isSelfService = Boolean(currentUser && service?.ownerId && currentUser.uid === service.ownerId);
  const pricing = isProUpgrade
    ? null
    : computeEffectiveServicePricing(service, userProfile, isSelfService);
  const baseProductPrice = isProUpgrade ? 10 : (pricing?.basePrice ?? (Number(service?.price) || 0));
  const ambassadorDiscountPct = isProUpgrade ? 0 : (pricing?.appliedDiscountPct ?? 0);
  const ambassadorDiscountAmt = isProUpgrade ? 0 : (pricing?.discountAmount ?? 0);
  const productPrice = isProUpgrade ? 10 : (pricing?.finalPrice ?? baseProductPrice);
  const motoFee = (!isProUpgrade && service?.fulfillmentType === 'physical')
    ? (Number(service?.motoDeliveryFee) || 0)
    : 0;
  const totalAmount = +(productPrice + motoFee).toFixed(2);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setError("Veuillez vous connecter avec votre compte pour finaliser la commande sécurisée.");
      return;
    }

    if (!agreedEscrowTerms && !isProUpgrade) {
      setError("Veuillez cocher la case attestant que vous comprenez que les fonds restent bloqués chez AUDIS jusqu'à validation par code.");
      return;
    }

    if (paymentCategory === 'momo' && !phoneNumber.trim()) {
      setError("Veuillez saisir votre numéro de téléphone Mobile Money.");
      return;
    }

    if (paymentCategory === 'card') {
      if (!cardNumber.replace(/\s/g, '').trim() || cardNumber.replace(/\s/g, '').length < 15) {
        setError("Veuillez saisir un numéro de carte bancaire valide (16 chiffres).");
        return;
      }
      if (!cardExpiry.trim()) {
        setError("Veuillez saisir la date d'expiration de votre carte (MM/AA).");
        return;
      }
      if (!cardCvc.trim() || cardCvc.length < 3) {
        setError("Veuillez saisir le code CVC (3 ou 4 chiffres).");
        return;
      }
    }

    if (paymentCategory === 'crypto' && !cryptoWalletAddress.trim()) {
      setError("Veuillez renseigner votre adresse de portefeuille ou identifiant de transaction TxHash.");
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      if (isProUpgrade) {
        // PRO PASSAGE (10$ direct marchand, non-escrow)
        // TODO: APPELER API PAWAPAY ICI (Paiement 10$ marchand pour jokerjoko141@gmail.com)
        // TODO: APPELER API NOWPAYMENTS ICI (Paiement crypto/card 10$)
        await new Promise((r) => setTimeout(r, 1400)); // Simulate gateway
        await upgradeToPremium();
        setIsProcessing(false);
        onBack();
        return;
      }

      if (!service) throw new Error("Fiche service manquante.");

      const selectedMethodLabel = paymentCategory === 'momo'
        ? (MOBILE_MONEY_OPERATORS.find((m) => m.id === selectedMomo)?.name || 'Mobile Money')
        : paymentCategory === 'card'
        ? 'Carte Bancaire Visa / Mastercard'
        : (CRYPTO_OPTIONS.find((c) => c.id === selectedCrypto)?.name || 'Crypto');

      // TODO: APPELER API PAWAPAY ICI (Initialisation Escrow pawaPay pour paiement marchand jokajoko141@gmail.com)
      // TODO: APPELER API NOWPAYMENTS ICI (Initialisation Escrow NOWPayments)

      // Call Cloudflare Worker /createPayment & create order in Firestore "orders"
      const { order: newOrder, paymentUrl } = await createPaymentAndOrder({
        service: ambassadorDiscountAmt > 0 ? { ...service, price: productPrice } : service,
        buyerId: currentUser.uid,
        buyerName: currentUser.displayName || userProfile?.displayName || 'Client AUDIS',
        buyerEmail: currentUser.email || userProfile?.email || '',
        buyerPhone: phoneNumber || userProfile?.phone || '',
        paymentMethod: selectedMethodLabel,
        deliveryMotoFee: motoFee,
        currency
      });

      if (paymentUrl) {
        try {
          window.open(paymentUrl, '_blank');
        } catch (e) {
          console.warn('Popup blocked:', e);
        }
      }

      setSuccessOrder(newOrder);
      setIsProcessing(false);
      onOrderSuccess(newOrder);
    } catch (err: any) {
      console.error('Order creation error:', err);
      setError(err.message || "Erreur lors du traitement du paiement.");
      setIsProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-full border-4 border-emerald-500/20 border-t-emerald-500 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3">Initialisation de la commande sécurisée...</span>
      </div>
    );
  }

  // Nouveau Système Direct: Confirmation Commande avec les 2 Boutons Exigés
  if (directOrderSuccess) {
    return (
      <div className="min-h-screen bg-zinc-950 p-4 sm:p-6 flex flex-col items-center justify-center max-w-lg mx-auto space-y-5">
        <div className="w-16 h-16 rounded-3xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-2xl shadow-emerald-500/20">
          <CheckCircle2 size={36} />
        </div>

        <div className="text-center space-y-2">
          <div className="inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase bg-blue-500/15 text-blue-400 border border-blue-500/30">
            Statut : Commande laissée
          </div>
          <h2 className="text-xl font-black text-white">
            Commande Confirmée #{directOrderSuccess.orderNumber}
          </h2>
          <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
            Votre commande a bien été enregistrée. Le paiement s&apos;effectue directement auprès du vendeur en main propre ou par Mobile Money direct, entre vous.
          </p>
        </div>

        <div className="w-full p-4 rounded-3xl bg-zinc-900 border border-zinc-800 space-y-2.5 text-xs">
          <div className="flex justify-between text-zinc-400">
            <span>Offre / Produit :</span>
            <strong className="text-white text-right truncate max-w-[200px]">{directOrderSuccess.serviceTitle}</strong>
          </div>
          <div className="flex justify-between text-zinc-400">
            <span>Vendeur :</span>
            <strong className="text-zinc-200">{directOrderSuccess.sellerName}</strong>
          </div>
          <div className="flex justify-between text-zinc-400">
            <span>Montant convenu :</span>
            <strong className="text-emerald-400 font-mono text-sm">{directOrderSuccess.productPrice} {directOrderSuccess.currency}</strong>
          </div>
        </div>

        {/* Affichage du numéro Mobile Money du vendeur */}
        {showSellerNumber && (
          <div className="w-full p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-center animate-in fade-in">
            <span className="text-[11px] font-semibold text-amber-300 block">
              Numéro Mobile Money du vendeur pour payer :
            </span>
            <div className="text-xl font-black font-mono text-white tracking-wider">
              {sellerMoneyNumber || directOrderSuccess.vendeurMoneyNumber || 'Non renseigné'}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const num = sellerMoneyNumber || directOrderSuccess.vendeurMoneyNumber || '';
                  if (num) {
                    navigator.clipboard.writeText(num);
                    setCopiedPhone(true);
                    setTimeout(() => setCopiedPhone(false), 2000);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-amber-400 transition-colors"
              >
                {copiedPhone ? <CheckCircle2 size={13} /> : <Coins size={13} />}
                <span>{copiedPhone ? 'Numéro copié !' : 'Copier le numéro'}</span>
              </button>
            </div>
            <p className="text-[10px] text-zinc-400">
              Payez directement ce montant sur son Airtel Money, M-Pesa ou Orange Money.
            </p>
          </div>
        )}

        {/* LES 2 BOUTONS EXIGÉS */}
        <div className="w-full space-y-2">
          <button
            type="button"
            onClick={() => setShowSellerNumber(!showSellerNumber)}
            className="w-full py-3.5 px-4 rounded-2xl bg-zinc-800 hover:bg-zinc-700 active:scale-[0.98] text-white font-extrabold text-xs border border-zinc-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Smartphone size={16} className="text-amber-400" />
            <span>{showSellerNumber ? 'MASQUER LE NUMÉRO' : 'VOIR NUMERO VENDEUR POUR PAYER'}</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-extrabold text-xs shadow-lg shadow-emerald-950/40 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Smartphone size={16} />
            <span>CONTACTER VENDEUR</span>
          </button>

          <button
            type="button"
            onClick={onGoToFinance}
            className="w-full py-2.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer text-center"
          >
            Voir dans FINANCE &amp; STATS
          </button>
        </div>
      </div>
    );
  }

  // Success Confirmation Screen
  if (successOrder) {
    return (
      <div className="min-h-screen bg-zinc-950 p-4 sm:p-6 flex flex-col items-center justify-center max-w-lg mx-auto space-y-5">
        <div className="w-20 h-20 rounded-3xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-2xl shadow-emerald-500/20">
          <ShieldCheck size={44} />
        </div>

        <div className="text-center space-y-2">
          <div className="inline-block px-3 py-1.5 rounded-full text-[11px] font-extrabold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            {successOrder.paymentStatus || "argent bloque chez AUDIS - en attente confirmation client"}
          </div>
          <h2 className="text-xl font-black text-white">
            Commande Confirmée #{successOrder.orderNumber}
          </h2>
          <p className="text-xs text-zinc-400 max-w-sm">
            Vos {successOrder.totalPaid || successOrder.totalAmount} {successOrder.currency} sont en sécurité chez AUDIS (90% vendeur, 10% AUDIS). Le vendeur prépare votre livraison.
          </p>

          {successOrder.pawaPayPaymentUrl && (
            <div className="pt-2">
              <a
                href={successOrder.pawaPayPaymentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs shadow-md transition-colors"
              >
                <span>Accéder à la page de paiement PawaPay</span>
                <ExternalLink size={13} />
              </a>
            </div>
          )}
        </div>

        {/* SECRET BUYER CODE CARD */}
        <div className="w-full p-4 rounded-3xl bg-gradient-to-br from-zinc-900 to-indigo-950/60 border border-blue-500/40 shadow-xl space-y-2 text-center">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-blue-400 block">
            Votre Code Secret Client (À donner au vendeur lors de la remise)
          </span>
          <div className="py-2.5 px-4 rounded-2xl bg-zinc-950 border border-blue-500/50 inline-block">
            <span className="text-3xl font-black font-mono tracking-widest text-emerald-400">
              {successOrder.clientCode}
            </span>
          </div>
          <p className="text-[11px] text-zinc-300 leading-relaxed">
            Donnez ce code au vendeur <strong className="text-white">uniquement lorsque vous êtes face à face</strong>. Quand le vendeur tapera ce code sur son téléphone, cela enclenchera le <strong className="text-amber-400">compteur de 3 jours</strong> pour tester votre produit en toute tranquillité.
          </p>
        </div>

        <div className="w-full flex gap-3 pt-2">
          <button
            onClick={onGoToFinance}
            className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs shadow-lg shadow-emerald-900/40 transition-all cursor-pointer text-center"
          >
            Voir dans FINANCE &amp; STATS
          </button>
          <button
            onClick={onBack}
            className="py-3.5 px-4 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 pb-28">
      {/* Top Bar */}
      <header
        className="sticky top-0 z-30 w-full backdrop-blur-xl bg-zinc-950/90 border-b border-zinc-800 px-4 pb-3 flex items-center justify-between"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
      >
        <button
          onClick={onBack}
          className="p-2 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center gap-2 text-xs font-semibold"
        >
          <ArrowLeft size={16} />
          <span>Retour</span>
        </button>
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <ShieldCheck size={16} />
          <span>AUDIS Escrow Sécurisé</span>
        </div>
      </header>

      <main className="max-w-xl md:max-w-5xl mx-auto p-4 md:p-6 md:grid md:grid-cols-12 md:gap-6 items-start space-y-5 md:space-y-0">
        {/* LEFT COLUMN ON TABLET/PC: Résumé Commande */}
        <div className="md:col-span-5 md:sticky md:top-20">
        {/* Résumé Commande */}
        <div className="p-4 rounded-3xl bg-zinc-900/90 border border-zinc-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {isProUpgrade ? 'Souscription Abonnement' : 'Résumé de la Commande'}
            </h3>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
              <Lock size={10} />
              <span>Garantie Bloquée</span>
            </span>
          </div>

          <div className="flex items-start gap-3.5">
            <img
              src={isProUpgrade ? '/favicon.png' : (service?.imageUrl || '/favicon.png')}
              alt={isProUpgrade ? 'Badge Pro' : service?.title}
              className="w-20 h-20 rounded-2xl object-cover bg-zinc-800 border border-zinc-700/80 shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1">
              <h2 className="text-sm font-extrabold text-white leading-snug">
                {isProUpgrade ? 'Activation Badge Pro AUDIS à Vie' : service?.title}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isProUpgrade ? 'Compte Vendeur Vérifié' : `Vendu par ${service?.ownerName || 'Vendeur Certifié'}`}
              </p>

              {/* Badges Fiche */}
              {!isProUpgrade && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    {service?.fulfillmentType === 'digital_image' 
                      ? 'Numérique Image' 
                      : service?.fulfillmentType === 'digital_app' 
                      ? 'Numérique App/Site' 
                      : 'Physique (Main en main)'}
                  </span>

                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-md ${
                    service?.isPriceNegotiable 
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                      : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                  }`}>
                    Prix discutable : {service?.isPriceNegotiable ? 'Oui (Prix à discuter)' : 'Non (Fixe)'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Calcul Automatique Détaillé */}
          <div className="p-3.5 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-2 text-xs">
            <div className="flex items-center justify-between text-zinc-300">
              <span>Prix de base de l&apos;offre :</span>
              <span className="font-mono font-bold text-white">
                {baseProductPrice} {currency}
              </span>
            </div>

            {ambassadorDiscountPct > 0 && ambassadorDiscountAmt > 0 && (
              <div className="flex items-center justify-between text-amber-300 bg-amber-400/10 border border-amber-400/35 px-2.5 py-1.5 rounded-xl">
                <span className="flex items-center gap-1 font-bold">
                  <Award size={13} className="text-amber-400" />
                  <span>
                    {pricing?.discountSource === 'vendor_promo'
                      ? `Promo vendeur (-${ambassadorDiscountPct}%) :`
                      : `Réduction Ambassadeur (-${ambassadorDiscountPct}%) :`}
                  </span>
                </span>
                <span className="font-mono font-black text-amber-400">
                  -{ambassadorDiscountAmt} {currency}
                </span>
              </div>
            )}

            {!isProUpgrade && service?.fulfillmentType === 'physical' && (
              <div className="flex items-center justify-between text-zinc-300">
                <span className="flex items-center gap-1">
                  <Bike size={13} className="text-amber-400" />
                  <span>Frais livraison moto (défini à la publication) :</span>
                </span>
                <span className="font-mono font-bold text-amber-400">
                  +{motoFee} {currency}
                </span>
              </div>
            )}

            <div className="border-t border-zinc-800 pt-2 flex items-center justify-between text-sm">
              <span className="font-extrabold text-white">Montant Total à Payer :</span>
              <span className="font-mono font-black text-emerald-400 text-base">
                {totalAmount} {currency}
              </span>
            </div>
          </div>
        </div>
        </div>

        {/* RIGHT COLUMN ON TABLET/PC: Finaliser commande / Paiement */}
        <div className="md:col-span-7 space-y-5">
        {/* NOUVEAU SYSTÈME DIRECT (Pas de banque / pas d'argent chez AUDIS) */}
        {!USE_BANK_SYSTEM && (
          <div className="p-5 rounded-3xl bg-zinc-900/90 border border-zinc-800 space-y-4 shadow-xl">
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-white">
                Finaliser votre commande directe
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Notre plateforme ne touche plus à l&apos;argent. Le règlement s&apos;effectue directement auprès du vendeur en main propre ou via Mobile Money direct.
              </p>
            </div>

            {/* Téléphone client */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300 block">
                Votre numéro de téléphone pour que le vendeur vous contacte
              </label>
              <div className="relative">
                <Smartphone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="ex: 0991234567..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 font-mono transition-colors"
                />
              </div>
            </div>

            {/* Note ou message pour le vendeur */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300 block">
                Précisions / Notes pour le vendeur (Optionnel)
              </label>
              <textarea
                value={buyerNotes}
                onChange={(e) => setBuyerNotes(e.target.value)}
                placeholder="Lieu de rendez-vous souhaité, heure disponible..."
                rows={2}
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors resize-none"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Bouton COMMANDER */}
            <button
              type="button"
              onClick={handleDirectOrder}
              disabled={isProcessing}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-extrabold text-sm shadow-xl shadow-blue-950/60 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isProcessing ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <CheckCircle2 size={18} />
              )}
              <span>COMMANDER</span>
            </button>
          </div>
        )}

        {/* ANCIEN SYSTÈME BANCAIRE MASQUÉ AVEC USE_BANK_SYSTEM */}
        {USE_BANK_SYSTEM && (
          <>
            {/* Checkbox Obligatoire Escrow */}
            {!isProUpgrade && (
              <label className="p-4 rounded-3xl bg-zinc-900 border border-emerald-500/30 flex items-start gap-3 cursor-pointer hover:border-emerald-500/50 transition-colors">
            <input
              type="checkbox"
              checked={agreedEscrowTerms}
              onChange={(e) => setAgreedEscrowTerms(e.target.checked)}
              className="w-5 h-5 accent-emerald-500 rounded-lg mt-0.5 cursor-pointer shrink-0"
              required
            />
            <span className="text-xs text-zinc-200 leading-relaxed select-none">
              Je comprends que mes <strong className="text-white">{totalAmount} {currency}</strong> seront <strong className="text-emerald-400">bloqués chez AUDIS</strong> et ne seront envoyés au vendeur qu&apos;après que j&apos;ai confirmé avec le code. Si je ne confirme pas en 3 jours, l&apos;argent partira auto. Si je conteste, AUDIS garde l&apos;argent.
            </span>
          </label>
        )}

        {/* Section Moyens de Paiement */}
        <div className="p-4 rounded-3xl bg-zinc-900/90 border border-zinc-800 space-y-4">
          <div>
            <h3 className="text-sm font-extrabold text-white">
              Choisissez comment payer - Argent bloqué chez AUDIS
            </h3>
            <p className="text-[11px] text-zinc-400">
              Plateforme certifiée • Zéro risque d&apos;arnaque pour l&apos;acheteur et le vendeur
            </p>
          </div>

          {/* Payment Category Selector */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setPaymentCategory('momo')}
              className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                paymentCategory === 'momo'
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300 shadow-md'
                  : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              <Smartphone size={18} />
              <span>Mobile Money</span>
              <span className="text-[9px] font-normal opacity-75">Afrique (pawaPay)</span>
            </button>

            <button
              type="button"
              onClick={() => setPaymentCategory('card')}
              className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                paymentCategory === 'card'
                  ? 'bg-blue-500/15 border-blue-500 text-blue-300 shadow-md'
                  : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              <CreditCard size={18} />
              <span>Carte Bancaire</span>
              <span className="text-[9px] font-normal opacity-75">Visa / Mastercard</span>
            </button>

            <button
              type="button"
              onClick={() => setPaymentCategory('crypto')}
              className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                paymentCategory === 'crypto'
                  ? 'bg-amber-500/15 border-amber-500 text-amber-300 shadow-md'
                  : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              <Coins size={18} />
              <span>Crypto</span>
              <span className="text-[9px] font-normal opacity-75">USDT / BTC / ETH</span>
            </button>
          </div>

          {/* Sub-view: Mobile Money Africa */}
          {paymentCategory === 'momo' && (
            <div className="space-y-3 pt-1">
              <div className="p-3 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-zinc-300">
                    Sélectionnez votre réseau Mobile Money
                  </span>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    via pawaPay
                  </span>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {MOBILE_MONEY_OPERATORS.map((op) => {
                    const isSelected = selectedMomo === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setSelectedMomo(op.id)}
                        className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-500/20 border-emerald-500/60 text-white'
                            : 'bg-zinc-900 border-zinc-800/80 text-zinc-300 hover:bg-zinc-850'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base">{op.flag}</span>
                          <div className="truncate">
                            <span className="text-xs font-bold block truncate">
                              {op.name}
                            </span>
                            <span className="text-[10px] text-zinc-500 truncate block">
                              {op.country} ({op.currency})
                            </span>
                          </div>
                        </div>
                        {isSelected && (
                          <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Numéro de téléphone Mobile Money (avec indicatif pays)
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+243 970 000 000 ou +225 ..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none font-mono"
                  required
                />
              </div>

              <div className="p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800 text-[11px] text-zinc-400 space-y-1">
                <span className="font-semibold text-zinc-300 block">
                  💡 Note internationale & résidents :
                </span>
                <p>
                  Ce flux est également disponible pour les expatriés et résidents internationaux en Afrique qui utilisent ces réseaux locaux avec leur carte SIM africaine.
                </p>
              </div>
            </div>
          )}

          {/* Sub-view: World Card Visa/Mastercard */}
          {paymentCategory === 'card' && (
            <div className="space-y-3 pt-1">
              <div className="p-4 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <CreditCard size={16} className="text-blue-400" />
                    <span>Carte Bancaire Visa / Mastercard</span>
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Chiffrement SSL 256-bit
                  </span>
                </div>

                {/* Card Number Input */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Numéro de carte bancaire
                  </label>
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => {
                      // Format with space every 4 digits
                      const val = e.target.value.replace(/\D/g, '').slice(0, 16);
                      const formatted = val.match(/.{1,4}/g)?.join(' ') || val;
                      setCardNumber(formatted);
                    }}
                    placeholder="4532 •••• •••• 8910"
                    maxLength={19}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none font-mono tracking-wider"
                    required
                  />
                </div>

                {/* Expiry and CVC */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Date d&apos;expiration
                    </label>
                    <input
                      type="text"
                      value={cardExpiry}
                      onChange={(e) => {
                        let val = e.target.value.replace(/\D/g, '').slice(0, 4);
                        if (val.length >= 3) {
                          val = `${val.slice(0, 2)}/${val.slice(2)}`;
                        }
                        setCardExpiry(val);
                      }}
                      placeholder="MM/AA"
                      maxLength={5}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none font-mono text-center"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Code CVC / CVV
                    </label>
                    <input
                      type="password"
                      value={cardCvc}
                      onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="•••"
                      maxLength={4}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none font-mono text-center"
                      required
                    />
                  </div>
                </div>

                {/* Cardholder Name */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Nom complet sur la carte
                  </label>
                  <input
                    type="text"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    placeholder="Ex: JEAN-LUC BARAKA"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none uppercase"
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {/* Sub-view: Crypto via NOWPayments */}
          {paymentCategory === 'crypto' && (
            <div className="space-y-3 pt-1">
              <div className="p-4 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Coins size={16} className="text-amber-400" />
                    <span>Cryptomonnaies (Réseau Décentralisé)</span>
                  </span>
                  <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                    NOWPayments Gateway
                  </span>
                </div>

                {/* Crypto coins selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CRYPTO_OPTIONS.map((c) => {
                    const isSelected = selectedCrypto === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCrypto(c.id)}
                        className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500/20 border-amber-500/60 text-white'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-850'
                        }`}
                      >
                        <div>
                          <span className="text-xs font-bold block">{c.name}</span>
                          <span className="text-[10px] text-zinc-500 block">{c.network}</span>
                        </div>
                        {isSelected && <CheckCircle2 size={14} className="text-amber-400" />}
                      </button>
                    );
                  })}
                </div>

                {/* AUDIS Reception Address Box */}
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-zinc-400">
                      Adresse de dépôt AUDIS ({selectedCrypto.toUpperCase()})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const addr = selectedCrypto.includes('trc20') 
                          ? 'TYG5QZ8audisEscrowTRC20Official949102' 
                          : '0x847392audisEscrowOfficial9574ae11';
                        navigator.clipboard?.writeText(addr);
                        alert("Adresse officielle AUDIS copiée !");
                      }}
                      className="text-[10px] font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      Copier l&apos;adresse
                    </button>
                  </div>
                  <div className="font-mono text-xs text-amber-300 select-all break-all bg-zinc-950 p-2 rounded border border-zinc-800">
                    {selectedCrypto.includes('trc20') 
                      ? 'TYG5QZ8audisEscrowTRC20Official949102' 
                      : '0x847392audisEscrowOfficial9574ae11'}
                  </div>
                </div>

                {/* User Wallet Address or TxHash Input */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Votre adresse de portefeuille ou Hash de transaction (TxHash)
                  </label>
                  <input
                    type="text"
                    value={cryptoWalletAddress}
                    onChange={(e) => setCryptoWalletAddress(e.target.value)}
                    placeholder="Ex: TXYZ... ou 0xabc... ou hash de transfert"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none font-mono"
                    required
                  />
                  <span className="text-[10px] text-zinc-500 block mt-1">
                    Permet d&apos;identifier votre versement sur la blockchain et débloquer automatiquement la commande.
                  </span>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Button */}
          <button
            type="button"
            onClick={handlePay}
            disabled={isProcessing || (!agreedEscrowTerms && !isProUpgrade)}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-40 text-white font-black text-sm shadow-xl shadow-emerald-950/60 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock size={16} />
            <span>
              {isProcessing 
                ? 'Sécurisation des fonds...' 
                : isProUpgrade 
                ? 'Payer 10$ & Devenir Pro Immédiatement' 
                : `Bloquer mes ${totalAmount} ${currency} chez AUDIS`}
            </span>
            </button>
          </div>
        </>
      )}
        </div>
      </main>
    </div>
  );
};

export default OrderCheckoutScreen;
