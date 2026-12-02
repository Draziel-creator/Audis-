import React from 'react';
import { Video, Package, X, Sparkles, Film, ArrowRight } from 'lucide-react';

interface PublishChoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPublishVideo: () => void;
  onSelectPublishProductOrService: () => void;
}

export const PublishChoiceModal: React.FC<PublishChoiceModalProps> = ({
  isOpen,
  onClose,
  onSelectPublishVideo,
  onSelectPublishProductOrService
}) => {
  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex flex-col justify-end p-3 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-md mx-auto bg-zinc-950 border border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4 animate-in slide-in-from-bottom duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-zinc-800/80">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
            <h3 className="text-sm font-black text-white uppercase tracking-wider">
              Que souhaitez-vous publier ?
            </h3>
          </div>
          <button 
            type="button" 
            onClick={onClose} 
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-zinc-400">
          Développez vos ventes partout grâce à la vidéo et au catalogue AUDIS.
        </p>

        {/* 2 Big Choice Buttons */}
        <div className="space-y-3 pt-1">
          {/* Option 1: Publier une vidéo */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectPublishVideo();
            }}
            className="w-full p-4 rounded-2xl bg-gradient-to-r from-blue-600/20 via-indigo-600/20 to-purple-600/20 hover:from-blue-600/30 hover:via-indigo-600/30 hover:to-purple-600/30 border border-blue-500/40 hover:border-blue-400 text-left transition-all group cursor-pointer flex items-center justify-between shadow-lg"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform">
                <Video size={24} />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-white">Publier une vidéo</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-blue-500/30 text-blue-300 font-bold text-[9px] uppercase">
                    STUDIO
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Éditeur STUDIO vendeur, sous-titres, musique &amp; panier d'achat lié
                </p>
              </div>
            </div>
            <ArrowRight size={18} className="text-blue-400 group-hover:translate-x-1 transition-transform" />
          </button>

          {/* Option 2: Produits et Services */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectPublishProductOrService();
            }}
            className="w-full p-4 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800/90 border border-zinc-800 hover:border-zinc-700 text-left transition-all group cursor-pointer flex items-center justify-between shadow-md"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-zinc-800 group-hover:bg-zinc-700 flex items-center justify-center text-zinc-200 shadow-md group-hover:scale-105 transition-transform">
                <Package size={24} />
              </div>
              <div className="space-y-0.5">
                <span className="text-sm font-extrabold text-white">Produits et Services</span>
                <p className="text-[11px] text-zinc-400">
                  Publication dans le catalogue, prix Mobile Money et livraison
                </p>
              </div>
            </div>
            <ArrowRight size={18} className="text-zinc-400 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>
      </div>
    </div>
  );
};
