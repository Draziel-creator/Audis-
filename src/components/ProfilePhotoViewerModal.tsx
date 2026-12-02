import React from 'react';
import { X, MessageSquare, Phone, Video, ShieldCheck } from 'lucide-react';
import { UserProfile } from '../types';

export interface ProfilePhotoViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | { displayName: string; photoURL?: string; photoBase64?: string; isPro?: boolean; id?: string };
  onStartChat?: () => void;
  onAudioCall?: () => void;
  onVideoCall?: () => void;
}

export const ProfilePhotoViewerModal: React.FC<ProfilePhotoViewerModalProps> = ({
  isOpen,
  onClose,
  user,
  onStartChat,
  onAudioCall,
  onVideoCall
}) => {
  if (!isOpen) return null;

  const photo = (user as any)?.photoURL || (user as any)?.photoBase64 || '';
  const name = user.displayName || 'Utilisateur AUDIS';

  return (
    <div 
      className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-between p-4 backdrop-blur-md animate-in fade-in select-none"
      onClick={onClose}
    >
      {/* Top Header */}
      <div 
        className="w-full max-w-md flex items-center justify-between pt-4 px-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-white truncate">{name}</h3>
          {(user as any)?.isPro && (
            <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-500 text-white">PRO</span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-zinc-900/80 text-white flex items-center justify-center hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <X size={18} />
        </button>
      </div>

      {/* Main Image */}
      <div 
        className="relative my-auto max-w-sm w-full aspect-square rounded-3xl overflow-hidden bg-zinc-900 border border-zinc-800 shadow-2xl flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {photo ? (
          <img src={photo} alt={name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-tr from-blue-700 to-indigo-600 text-white font-black text-7xl flex items-center justify-center">
            {name.charAt(0)}
          </div>
        )}
      </div>

      {/* Quick Action Bar at bottom */}
      <div 
        className="w-full max-w-sm bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-2.5 mb-6 flex items-center justify-around backdrop-blur-lg"
        onClick={(e) => e.stopPropagation()}
      >
        {onStartChat && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartChat();
            }}
            className="flex flex-col items-center gap-1 text-zinc-300 hover:text-blue-400 transition-colors cursor-pointer"
          >
            <MessageSquare size={18} />
            <span className="text-[10px] font-semibold">Message</span>
          </button>
        )}

        {onAudioCall && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onAudioCall();
            }}
            className="flex flex-col items-center gap-1 text-zinc-300 hover:text-emerald-400 transition-colors cursor-pointer"
          >
            <Phone size={18} />
            <span className="text-[10px] font-semibold">Appel Audio</span>
          </button>
        )}

        {onVideoCall && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onVideoCall();
            }}
            className="flex flex-col items-center gap-1 text-zinc-300 hover:text-purple-400 transition-colors cursor-pointer"
          >
            <Video size={18} />
            <span className="text-[10px] font-semibold">Vidéo</span>
          </button>
        )}
      </div>
    </div>
  );
};
