import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, Sparkles, CheckCircle, X } from 'lucide-react';
import { requestNotificationPermission, hasNotificationPermission } from '../services/notificationService';

export const NotificationPermissionModal: React.FC = () => {
  const [show, setShow] = useState(false);
  const [grantedToast, setGrantedToast] = useState(false);

  useEffect(() => {
    // Only show if not previously prompted and permission is default
    const prompted = localStorage.getItem('audis_notif_permission_prompted');
    if (!prompted && 'Notification' in window && Notification.permission === 'default') {
      const timer = setTimeout(() => {
        setShow(true);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleAccept = async () => {
    const granted = await requestNotificationPermission();
    setShow(false);
    if (granted) {
      setGrantedToast(true);
      setTimeout(() => setGrantedToast(false), 3000);
    }
  };

  const handleDismiss = () => {
    setShow(false);
    localStorage.setItem('audis_notif_permission_prompted', 'true');
  };

  return (
    <>
      <AnimatePresence>
        {show && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-700/80 p-5 shadow-2xl relative space-y-4 text-center overflow-hidden"
            >
              {/* Background ambient glow */}
              <div className="absolute -top-12 -right-12 w-32 h-32 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute -bottom-12 -left-12 w-32 h-32 bg-purple-500/20 rounded-full blur-2xl pointer-events-none" />

              <button
                onClick={handleDismiss}
                className="absolute top-3.5 right-3.5 p-1 rounded-full text-zinc-400 hover:text-white transition-colors"
                aria-label="Fermer"
              >
                <X size={16} />
              </button>

              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white mx-auto shadow-lg shadow-blue-500/25">
                <Bell size={26} className="animate-bounce" />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-white tracking-tight">
                  Ne manquez aucun client ! 🚀
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Activez les notifications pour recevoir vos commandes, les réponses de vos clients et les rappels pour gagner de l&apos;argent (7h, 12h, 19h) même hors ligne.
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  onClick={handleAccept}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 active:scale-98 text-white font-bold text-xs shadow-lg shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Sparkles size={14} />
                  <span>Activer les notifications</span>
                </button>

                <button
                  onClick={handleDismiss}
                  className="w-full py-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  Plus tard
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirmation Toast */}
      <AnimatePresence>
        {grantedToast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold shadow-xl flex items-center gap-2 border border-emerald-400/40"
          >
            <CheckCircle size={15} />
            <span>Alertes AUDIS activées avec succès !</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default NotificationPermissionModal;
