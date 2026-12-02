import React from 'react';
import { motion } from 'motion/react';
import { Heart, ShieldCheck, MapPin, Clock, Sparkles } from 'lucide-react';
import { ServiceItem } from '../types';
import { useAuth } from '../context/AuthContext';
import { isServiceBoosted } from '../utils/referral';
import { db, collection, addDoc, deleteDoc, doc, getDocs, query, where, serverTimestamp } from '../firebase/firebase';
import { getWorkerMediaUrl } from '../services/r2StorageService';
import { formatExactPrice } from '../utils/currency';
import { computeEffectiveServicePricing } from '../services/ambassadorService';

interface ServiceCardProps {
  service: ServiceItem;
  isFavorite: boolean;
  onToggleFavorite?: (serviceId: string, currentStatus: boolean) => void;
  onClick: () => void;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({
  service,
  isFavorite,
  onToggleFavorite,
  onClick
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();

  const handleHeartClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      openAuthModal("Connectez-vous pour ajouter ce service à vos favoris");
      return;
    }
    if (onToggleFavorite) {
      onToggleFavorite(service.id, isFavorite);
    }
  };

  const isOwner = Boolean(currentUser?.uid && service.ownerId && currentUser.uid === service.ownerId);
  const pricing = computeEffectiveServicePricing(service, userProfile, isOwner);
  const exactPriceLabel = formatExactPrice(pricing.finalPrice, service.currency);
  const originalPriceLabel = formatExactPrice(pricing.basePrice, service.currency);

  const isPaused = service.status === 'en_pause';
  const isTerminated = service.status === 'termine';
  const isOwnerPro = Boolean(service.ownerIsPremium || service.ownerIsPro);

  return (
    <motion.div
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`group relative flex flex-col rounded-2xl bg-zinc-900/90 border border-zinc-800/80 hover:border-zinc-700 overflow-hidden cursor-pointer shadow-md transition-all duration-200 ${
        isPaused ? 'opacity-70 grayscale-[35%]' : ''
      }`}
    >
      {/* Top Image Container (protected media overlay) */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-800 audis-media-overlay">
        <img
          src={getWorkerMediaUrl(service.imageKeys?.[0] || service.imageUrl, currentUser?.uid) || 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=600&auto=format&fit=crop&q=80'}
          alt={service.title}
          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
          loading="lazy"
          onError={(e) => {
            // Fallback image if broken link
            (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=600&auto=format&fit=crop&q=80';
          }}
        />

        {/* Subtle Dark Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/80 via-transparent to-black/30 pointer-events-none" />

        {/* Top-Right Heart Bookmark Button */}
        <motion.button
          whileTap={{ scale: 1.4 }}
          onClick={handleHeartClick}
          className="absolute top-2.5 right-2.5 z-10 p-2 rounded-full bg-zinc-950/60 backdrop-blur-md border border-white/10 text-white hover:bg-zinc-900/80 transition-all cursor-pointer focus:outline-none"
          aria-label={isFavorite ? "Retirer des favoris" : "Ajouter aux favoris"}
        >
          <motion.div
            animate={{ scale: isFavorite ? [1, 1.25, 1] : 1 }}
            transition={{ duration: 0.3 }}
          >
            <Heart
              size={16}
              className={`transition-colors duration-200 ${
                isFavorite 
                  ? 'fill-rose-500 text-rose-500 filter drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]' 
                  : 'text-white/90 hover:text-white'
              }`}
            />
          </motion.div>
        </motion.button>

        {/* Top-Left Category Tag, Boost Badge & Promo -X% */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1 flex-wrap max-w-[72%]">
          {isServiceBoosted(service) ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 text-black shadow-lg shadow-amber-500/30">
              <Sparkles size={10} className="fill-black" />
              <span>{service.boostType === 'ambassadeur' ? 'Recommandé' : 'Boosté'}</span>
            </span>
          ) : (
            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-zinc-900/85 backdrop-blur-md text-zinc-200 border border-white/10 shadow-sm">
              {service.category}
            </span>
          )}
          {pricing.appliedDiscountPct > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-black shadow-lg">
              -{pricing.appliedDiscountPct}%
            </span>
          )}
        </div>

        {/* Status Badge at bottom left of image */}
        <div className="absolute bottom-2 left-2.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-[10px] font-medium text-white border border-white/10">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isPaused
                ? 'bg-zinc-400'
                : isTerminated || (typeof service.stock === 'number' && service.stock <= 0)
                ? 'bg-rose-500'
                : 'bg-emerald-400 animate-pulse'
            }`}
          />
          <span
            className={`text-[10px] font-medium ${
              isPaused
                ? 'text-zinc-300'
                : isTerminated || (typeof service.stock === 'number' && service.stock <= 0)
                ? 'text-rose-300'
                : 'text-emerald-300'
            }`}
          >
            {typeof service.stock === 'number' && service.stock <= 0
              ? 'Épuisé'
              : isPaused
              ? 'En pause'
              : isTerminated
              ? 'Terminé'
              : 'En cours'}
          </span>
        </div>
      </div>

      {/* Content Section */}
      <div className="flex flex-col flex-1 p-2.5 pt-2">
        {/* Title */}
        <h4 className="text-xs font-semibold text-zinc-100 line-clamp-2 leading-snug group-hover:text-blue-400 transition-colors">
          {service.title}
        </h4>

        {/* Campus / Location Pin */}
        <div className="flex items-center gap-1 text-[10px] text-zinc-400 mt-1 truncate">
          <MapPin size={10} className="text-purple-400 shrink-0" />
          <span className="truncate">
            {service.university || service.campus || service.city || service.location || 'Campus International'}
          </span>
        </div>

        {/* Owner Info & Verified Pro Badge */}
        <div className="flex items-center gap-1.5 mt-1.5 min-w-0">
          {service.ownerPhoto ? (
            <img
              src={getWorkerMediaUrl(service.ownerPhoto, currentUser?.uid)}
              alt={service.ownerName}
              referrerPolicy="no-referrer"
              className="w-4 h-4 rounded-full object-cover bg-zinc-800 shrink-0"
            />
          ) : (
            <div className="w-4 h-4 rounded-full bg-zinc-800 text-[8px] flex items-center justify-center text-zinc-300 font-bold shrink-0">
              {service.ownerName?.charAt(0) || 'E'}
            </div>
          )}
          <span className="text-[11px] text-zinc-400 truncate max-w-[105px]">
            {service.businessName || service.ownerName}
          </span>
          {service.ownerAccountType === 'business' ? (
            <span title="Commerçant & Pro" className="text-[10px] shrink-0" aria-label="Pro">
              🏢
            </span>
          ) : (
            <span title="Étudiant Campus" className="text-[10px] shrink-0" aria-label="Étudiant">
              🎓
            </span>
          )}
          {isOwnerPro && (
            <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
              <ShieldCheck size={13} strokeWidth={2.6} />
            </span>
          )}
        </div>

        {/* Price & Turnaround at the bottom */}
        <div className="mt-2 pt-2 border-t border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-emerald-400 tracking-tight">
              {exactPriceLabel}
            </span>
            {pricing.appliedDiscountPct > 0 && (
              <span className="text-[10px] text-zinc-500 line-through">
                {originalPriceLabel}
              </span>
            )}
          </div>

          {service.deadline && (
            <span className="text-[10px] text-zinc-400 flex items-center gap-1 bg-zinc-800/60 px-1.5 py-0.5 rounded-md">
              <Clock size={10} className="text-zinc-500" />
              {service.deadline}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default ServiceCard;
