/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useNetworkStatus } from './utils/network';
import Header from './components/Header';
import BottomNav from './components/BottomNav';
import AuthModal from './components/AuthModal';
import HomeScreen, { HomeSubTab } from './screens/HomeScreen';
import ServiceDetailScreen from './screens/ServiceDetailScreen';
import PublishScreen from './screens/PublishScreen';
import { MessagesScreen } from './screens/MessagesScreen';
import FavoritesScreen from './screens/FavoritesScreen';
import ProfileScreen from './screens/ProfileScreen';
import SettingsScreen from './screens/SettingsScreen';
import ReferralLandingScreen from './screens/ReferralLandingScreen';
import FinanceScreen from './screens/FinanceScreen';
import OrderCheckoutScreen from './screens/OrderCheckoutScreen';
import DevenirProScreen from './screens/DevenirProScreen';
import UploadPreuveProScreen from './screens/UploadPreuveProScreen';
import AdminJokaScreen from './screens/AdminJokaScreen';
import { MessagingSettingsScreen } from './screens/MessagingSettingsScreen';
import { VideoFeedScreen } from './screens/VideoFeedScreen';
import { PublishVideoScreen } from './screens/PublishVideoScreen';
import { PublishChoiceModal } from './components/PublishChoiceModal';
import { LiveStreamModal } from './screens/LiveStreamModal';
import { LiveBroadcastModal } from './screens/LiveBroadcastModal';
import WebDownloadBanner from './components/WebDownloadBanner';
import NotificationPermissionModal from './components/NotificationPermissionModal';
import PhoenixMotivationDrawer from './components/PhoenixMotivationDrawer';
import SubscriptionModal, { SubscriptionModalContext } from './components/SubscriptionModal';
import { 
  initNotificationScheduler, 
  sendChatMessageNotification, 
  sendFollowedSellerNotification,
  getNotificationSettings,
  showRichNotification,
  triggerDailyDiscoveryRichNotifications,
  hasNotificationPermission
} from './services/notificationService';
import {
  getMessagingSettings,
  isMessagingInSilenceMode,
  playConfiguredMessagingAlert
} from './services/messagingPreferences';
import { subscribeToIncomingCalls, subscribeToIncomingGroupCalls, createCallSession, ActiveCallData, getMeetingIdForCall } from './services/callService';
import { requestCallMediaOnUserAction } from './services/cloudflareCallsService';
import { getOrCreateDeviceFcmToken } from './services/fcmService';
import { CallModal } from './components/CallModal';
import { checkAndAutoReleaseOrders } from './services/escrowService';
import { checkRecoverableHostLive, cleanupStuckLegacyLives } from './services/liveService';
import { NavTab, ServiceItem, LiveStreamItem, LinkedProductInfo, VideoItem } from './types';
import { setStoredReferralCode } from './utils/referral';
import { parseAudisDeepLinkUrl } from './utils/publicUrl';
import { trackFilleulAmbassadorActivity } from './services/ambassadorService';
import { 
  db, 
  collection, 
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  query, 
  where, 
  limit,
  onSnapshot,
  serverTimestamp,
  increment
} from './firebase/firebase';
import AddFriendsModal from './components/friends/AddFriendsModal';
import {
  hasDismissedFriendsModalToday,
  subscribeToFollowLists
} from './services/friendsService';

// Device detector for initial launch (Mobile -> TikTok Video direct, PC -> Services page)
const checkIsMobileDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(userAgent);
  const isSmallScreen = window.innerWidth <= 768;
  return isMobileUA || isSmallScreen;
};

const MainApp: React.FC = () => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const { isOnline, isSlow, recheck } = useNetworkStatus();

  // On phone / Chrome mobile -> Fullscreen video like TikTok! On PC -> Services catalog
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    return checkIsMobileDevice() ? 'videos' : 'home';
  });
  const [homeSubTab, setHomeSubTab] = useState<HomeSubTab>('for_you');
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [selectedServiceSource, setSelectedServiceSource] = useState<'accueil' | 'video' | 'reel' | 'live' | 'shop'>('accueil');
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null);
  const [sellerInitialTab, setSellerInitialTab] = useState<'all' | 'products'>('all');
  const [checkoutServiceId, setCheckoutServiceId] = useState<string | null>(null);
  const [fallbackAttachedProduct, setFallbackAttachedProduct] = useState<(LinkedProductInfo & { sellerId?: string; sellerName?: string }) | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [referralLandingCode, setReferralLandingCode] = useState<string | null>(null);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [proScreen, setProScreen] = useState<'none' | 'devenir-pro' | 'upload-preuve-pro' | 'admin-joka'>('none');
  const [proofType, setProofType] = useState<'activation_3mois' | 'renouvellement_mensuel'>('activation_3mois');
  const [showMessagingSettings, setShowMessagingSettings] = useState(false);

  // Video commerce & Live streaming states
  const [initialVideoIndex, setInitialVideoIndex] = useState<number>(0);
  const [selectedFavoriteVideo, setSelectedFavoriteVideo] = useState<VideoItem | null>(null);
  const [deepLinkVideoId, setDeepLinkVideoId] = useState<string | null>(null);
  const [showPublishChoice, setShowPublishChoice] = useState<boolean>(false);
  const [isPublishingVideo, setIsPublishingVideo] = useState<boolean>(false);
  const [activeLiveStream, setActiveLiveStream] = useState<LiveStreamItem | null>(null);
  const [showLiveBroadcast, setShowLiveBroadcast] = useState<boolean>(false);
  const [subscriptionModalState, setSubscriptionModalState] = useState<{
    isOpen: boolean;
    context: SubscriptionModalContext | null;
  }>({ isOpen: false, context: null });
  const [showAddFriendsModal, setShowAddFriendsModal] = useState<boolean>(false);
  const [followNotifToast, setFollowNotifToast] = useState<{
    text: string;
    productId?: string;
    videoId?: string;
    sellerId?: string;
  } | null>(null);
  const [pendingNotifReply, setPendingNotifReply] = useState<{ chatId: string; text: string } | null>(null);
  const friendsPromptCheckedRef = React.useRef<boolean>(false);
  const activeChatContextRef = React.useRef<{ activeTab: NavTab; activeChatId: string | null }>({
    activeTab,
    activeChatId
  });
  useEffect(() => {
    activeChatContextRef.current = { activeTab, activeChatId };
  }, [activeTab, activeChatId]);

  const openSubscriptionModal = (ctx?: SubscriptionModalContext) => {
    setSubscriptionModalState({
      isOpen: true,
      context: ctx || { initialPack: 'pack_pro' }
    });
  };

  // Global Incoming Call Signaling Listener State
  const [incomingCallData, setIncomingCallData] = useState<ActiveCallData | null>(null);
  const [pendingJoinGroup, setPendingJoinGroup] = useState<{ chatId: string; token: string } | null>(null);

  // Outgoing call initiated from App (e.g. from Recall on callee hangup)
  const [outgoingCallData, setOutgoingCallData] = useState<{
    isOpen: boolean;
    type: 'audio' | 'video';
    user: any;
    callId?: string;
    channelName?: string;
    meetingId?: string;
    initialToken?: string;
    initialTokenFetchedAt?: number;
    preAcquiredStream?: MediaStream | null;
    initialPermissionError?: string | null;
    onRetryOutgoingPermission?: () => Promise<{ granted: boolean; stream?: MediaStream | null; error?: string }>;
    firebaseWriteStatus?: {
      success?: boolean;
      error?: string;
      receiverId?: string;
      callId?: string;
    };
  } | null>(null);

  // Sync Device FCM Token for current user (console.log only)
  useEffect(() => {
    if (!currentUser?.uid) return;
    getOrCreateDeviceFcmToken(currentUser.uid)
      .then((tok) => {
        console.log('[AUDIS] Listener actif • UID:', currentUser.uid, '• FCM:', tok);
      })
      .catch(console.warn);

    checkRecoverableHostLive(currentUser.uid)
      .then((rec) => {
        if (rec) setShowLiveBroadcast(true);
      })
      .catch(() => {});
  }, [currentUser?.uid]);

  // Evaluate next-day login anti-fake condition when an invited user opens the app
  useEffect(() => {
    if (!currentUser?.uid || !userProfile?.parrainId) return;
    trackFilleulAmbassadorActivity(currentUser.uid, 'app_open', undefined, userProfile).catch(() => {});
  }, [currentUser?.uid, userProfile?.parrainId]);

  // Opening "Ajoute tes amis pour ne rien manquer" prompt (max 1x/day when dismissed, or if 0 following & not dismissed today)
  useEffect(() => {
    if (referralLandingCode) return;
    if (friendsPromptCheckedRef.current) return;

    if (!currentUser?.uid) {
      if (!hasDismissedFriendsModalToday(null)) {
        friendsPromptCheckedRef.current = true;
        const timer = setTimeout(() => setShowAddFriendsModal(true), 1200);
        return () => clearTimeout(timer);
      }
      return;
    }

    let resolved = false;
    const unsub = subscribeToFollowLists(currentUser.uid, (_fIds, gIds) => {
      if (resolved) return;
      resolved = true;
      friendsPromptCheckedRef.current = true;
      if (!hasDismissedFriendsModalToday(userProfile) && gIds.length === 0) {
        setTimeout(() => setShowAddFriendsModal(true), 900);
      }
    });
    return () => unsub();
  }, [currentUser?.uid, userProfile?.friendsModalLastDismissedAt, referralLandingCode]);

  // Real-time listener for incoming follow, followed-product, followed-video, and followed-badge notifications
  useEffect(() => {
    if (!currentUser?.uid) return;
    const notifQ = query(
      collection(db, 'user_notifications'),
      where('recipientUid', '==', currentUser.uid)
    );
    let initialLoad = true;
    const shownIds = new Set<string>();
    const unsub = onSnapshot(
      notifQ,
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = change.doc.data();
            if (initialLoad || data.read) {
              shownIds.add(change.doc.id);
              return;
            }
            if (
              !['follow', 'follow_product', 'follow_video', 'follow_badge'].includes(
                String(data.type || '')
              )
            ) {
              return;
            }
            if (!shownIds.has(change.doc.id)) {
              shownIds.add(change.doc.id);
              const text = data.body || `${data.senderName || 'Quelqu’un'} t'a ajouté`;
              setFollowNotifToast({
                text,
                productId: data.productId || undefined,
                videoId: data.videoId || undefined,
                sellerId: data.senderId || undefined
              });
              setTimeout(() => setFollowNotifToast(null), 5000);

              if (getNotificationSettings().follows && !isMessagingInSilenceMode()) {
                const titleOverride =
                  data.type === 'follow_product'
                    ? `${data.senderName || 'Vendeur suivi'} • Nouveau produit`
                    : data.type === 'follow_video'
                    ? `${data.senderName || 'Créateur suivi'} • Nouvelle vidéo`
                    : data.type === 'follow_badge'
                    ? `${data.senderName || 'Membre suivi'} • Nouveau badge !`
                    : `${data.senderName || 'Nouvel abonné'} t'a suivi`;
                sendFollowedSellerNotification(
                  data.senderName || 'Membre AUDIS',
                  text,
                  data.senderId || '',
                  {
                    productId: data.productId || undefined,
                    videoId: data.videoId || undefined,
                    imageUrl: data.imageUrl || data.senderPhoto || undefined,
                    url: data.url || undefined,
                    titleOverride
                  }
                );
              }
              updateDoc(doc(db, 'user_notifications', change.doc.id), { read: true }).catch(() => {});
            }
          }
        });
        initialLoad = false;
      },
      () => {}
    );
    return () => unsub();
  }, [currentUser?.uid]);

  const launchAppOutgoingSession = (
    callerUser: { uid: string; displayName: string; photoURL: string },
    targetUser: any,
    realReceiverUid: string,
    type: 'audio' | 'video',
    presetCallId: string,
    deterministicRoom: string,
    acquiredStream: MediaStream
  ) => {
    setOutgoingCallData({
      isOpen: true,
      type,
      user: targetUser,
      callId: presetCallId,
      channelName: deterministicRoom,
      preAcquiredStream: acquiredStream,
      initialPermissionError: null,
      firebaseWriteStatus: {
        success: false,
        receiverId: realReceiverUid,
        callId: presetCallId
      }
    });

    createCallSession({
      caller: callerUser,
      receiver: targetUser,
      type,
      presetCallId,
      onFirebaseWriteStatus: (status) => {
        setOutgoingCallData((prev) => prev ? ({
          ...prev,
          firebaseWriteStatus: status
        }) : null);
      }
    }).then((res) => {
      if (res.isBusy) {
        acquiredStream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        alert('Ce correspondant est actuellement déjà en appel (Occupé).');
        setOutgoingCallData(null);
        return;
      }
      setOutgoingCallData((prev) => prev ? ({
        ...prev,
        callId: res.callId || prev.callId,
        channelName: res.channelName || prev.channelName || deterministicRoom,
        meetingId: res.meetingId || prev.meetingId,
        initialToken: res.token || prev.initialToken,
        initialTokenFetchedAt: res.tokenFetchedAt || prev.initialTokenFetchedAt,
        firebaseWriteStatus: {
          success: true,
          receiverId: realReceiverUid,
          callId: res.callId || prev.callId
        }
      }) : null);
    }).catch((err) => {
      setOutgoingCallData((prev) => prev ? ({
        ...prev,
        firebaseWriteStatus: {
          success: false,
          error: err?.message || 'Erreur Firebase Firestore',
          receiverId: realReceiverUid,
          callId: presetCallId
        }
      }) : null);
    });
  };

  const handleAppOutgoingCall = async (targetUser: any, type: 'audio' | 'video') => {
    if (!currentUser) return;
    const realReceiverUid = targetUser.uid || targetUser.id;
    if (!realReceiverUid || realReceiverUid === currentUser.uid) return;

    const callerUser = {
      uid: currentUser.uid,
      displayName: currentUser.displayName || 'Membre AUDIS',
      photoURL: currentUser.photoURL || ''
    };

    const presetCallId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const deterministicRoom = getMeetingIdForCall(currentUser.uid, realReceiverUid);

    try {
      const stream = await requestCallMediaOnUserAction(type === 'video');
      launchAppOutgoingSession(callerUser, targetUser, realReceiverUid, type, presetCallId, deterministicRoom, stream);
    } catch {
      const permErrMsg = 'Permission refusée, clique à nouveau pour autoriser';
      setOutgoingCallData({
        isOpen: true,
        type,
        user: targetUser,
        callId: presetCallId,
        channelName: deterministicRoom,
        preAcquiredStream: null,
        initialPermissionError: permErrMsg,
        onRetryOutgoingPermission: async () => {
          try {
            const retryStream = await requestCallMediaOnUserAction(type === 'video');
            launchAppOutgoingSession(callerUser, targetUser, realReceiverUid, type, presetCallId, deterministicRoom, retryStream);
            return { granted: true, stream: retryStream };
          } catch {
            return { granted: false, error: permErrMsg };
          }
        },
        firebaseWriteStatus: {
          success: false,
          receiverId: realReceiverUid,
          callId: presetCallId
        }
      });
    }
  };

  useEffect(() => {
    if (!currentUser?.uid) return;
    cleanupStuckLegacyLives().catch(() => {});

    const unsub = subscribeToIncomingCalls(
      currentUser.uid,
      (call) => {
        const msgCfg = getMessagingSettings();
        if (msgCfg.acceptCalls === false || isMessagingInSilenceMode(msgCfg)) {
          return;
        }
        if (!call.callerId || call.callerId === currentUser.uid) {
          console.warn('[App] Appel entrant ignoré : callerId identique à currentUser.uid');
          return;
        }
        // ÉTAPE 2 : B calcule lui-même la salle avec getMeetingIdForCall(UID_B, callerId)
        const computedRoomName = getMeetingIdForCall(currentUser.uid, call.callerId);
        const receivedMeetingId = call.meetingId || call.fcmData?.meetingId || '';
        const receivedChannelName = computedRoomName || call.channelName || call.fcmData?.channelName || call.id;
        console.log(`B calcule la salle : ${receivedChannelName} (callerId: ${call.callerId}, UUID: ${receivedMeetingId})`);

        const enrichedCall: ActiveCallData = {
          ...call,
          meetingId: receivedMeetingId || call.meetingId,
          channelName: receivedChannelName
        };

        setIncomingCallData((prev) => {
          if (prev && prev.id === enrichedCall.id) {
            return {
              ...prev,
              meetingId: prev.meetingId || enrichedCall.meetingId,
              channelName: prev.channelName || enrichedCall.channelName
            };
          }
          return enrichedCall;
        });

        // Show rich notification with action if browser backgrounded
        showRichNotification(`${call.callerName || 'Un contact'} t'appelle`, {
          body: `Appel ${call.type === 'video' ? 'vidéo' : 'vocal'} entrant AUDIS - Cliquez pour répondre`,
          tag: `audis_call_${call.id}`,
          requireInteraction: true,
          data: {
            callId: call.id,
            channelName: receivedChannelName,
            meetingId: receivedMeetingId,
            callerId: call.callerId,
            callerName: call.callerName,
            type: call.type
          }
        }).catch(() => {});
      },
      () => {
        // IMPORTANT: Do NOT close incomingCallData when status changes from 'ringing' -> 'accepted'!
        // CallModal itself subscribes to calls/{callId} and stays open during 'accepted'/'connected'.
        setIncomingCallData((prev) => {
          if (!prev) return null;
          getDoc(doc(db, 'calls', prev.id))
            .then((snap) => {
              if (!snap.exists()) {
                setIncomingCallData((curr) => (curr?.id === prev.id ? null : curr));
              }
            })
            .catch(() => {});
          return prev;
        });
      },
      (err) => {
        console.error('Incoming call listener error:', err);
      }
    );

    const unsubGroup = subscribeToIncomingGroupCalls(
      currentUser.uid,
      (call) => {
        const msgCfg = getMessagingSettings();
        if (msgCfg.acceptCalls === false || isMessagingInSilenceMode(msgCfg)) {
          return;
        }
        if (!call.callerId || call.callerId === currentUser.uid) return;
        setIncomingCallData((prev) => {
          if (prev && prev.id === call.id) return prev;
          return call;
        });
        showRichNotification(`${call.groupName || 'Groupe AUDIS'}`, {
          body: `${call.callerName || 'Un membre'} a lancé un appel ${call.type === 'video' ? 'vidéo' : 'vocal'} de groupe`,
          tag: `audis_call_${call.id}`,
          requireInteraction: true,
          data: {
            callId: call.id,
            channelName: call.channelName,
            meetingId: call.meetingId,
            callerId: call.callerId,
            callerName: call.callerName,
            type: call.type
          }
        }).catch(() => {});
      },
      (err) => {
        console.error('Incoming group call listener error:', err);
      }
    );

    return () => {
      unsub();
      unsubGroup();
    };
  }, [currentUser?.uid]);

  // Parse URL on mount, popstate, & native Android App Links for /r/:code, /ambassadeur/:code, /produit/:id, /video/:id, /commande/:id, /join-group/:id
  useEffect(() => {
    const applyDeepLink = (overrideUrl?: string) => {
      try {
        const effectiveHref = overrideUrl || window.location.href;
        const parsedObj = new URL(effectiveHref, window.location.origin);
        const path = parsedObj.pathname;
        const hash = parsedObj.hash || (overrideUrl ? '' : window.location.hash);
        const searchParams = parsedObj.searchParams;
        const refParam = searchParams.get('ref') || searchParams.get('invite');
        const progParam = searchParams.get('p') || searchParams.get('prog');
        const programmeOrigine: 'client' | 'vendeur' | undefined =
          progParam === 'vendeur' ? 'vendeur' : progParam === 'client' ? 'client' : undefined;

        let codeFound: string | null = null;
        let shouldShowLanding = false;

        const canonicalMatch = parseAudisDeepLinkUrl(effectiveHref);
        if (canonicalMatch?.type === 'referral') {
          codeFound = canonicalMatch.code;
          shouldShowLanding = true;
        } else if (canonicalMatch?.type === 'product') {
          setSelectedSellerId(null);
          setCheckoutServiceId(null);
          setSelectedServiceId(canonicalMatch.id);
          setActiveTab('home');
        } else if (canonicalMatch?.type === 'video') {
          setSelectedFavoriteVideo(null);
          setDeepLinkVideoId(canonicalMatch.id);
          setActiveTab('videos');
        } else if (canonicalMatch?.type === 'order') {
          setCheckoutServiceId(canonicalMatch.id);
        } else if (canonicalMatch?.type === 'join_group') {
          setPendingJoinGroup({ chatId: canonicalMatch.chatId, token: canonicalMatch.token || '' });
          setActiveTab('messages');
          try { window.history.replaceState(null, '', '/'); } catch {}
        }

        if (!codeFound) {
          if (hash.startsWith('#/invite/')) {
            codeFound = decodeURIComponent(hash.slice(9).replace(/\/$/, ''));
            shouldShowLanding = true;
          } else if (hash.startsWith('#/r/')) {
            codeFound = decodeURIComponent(hash.slice(4).replace(/\/$/, ''));
            shouldShowLanding = true;
          } else if (hash.startsWith('#/ambassadeur/')) {
            codeFound = decodeURIComponent(hash.slice(14).replace(/\/$/, ''));
            shouldShowLanding = true;
          } else if (refParam) {
            codeFound = refParam;
          }
        }

        // Fallback query / hash product & video & order checks
        const productParam = searchParams.get('produit') || searchParams.get('service');
        if (hash.startsWith('#/produit/')) {
          const prodId = decodeURIComponent(hash.slice(10).replace(/\/$/, '').split('?')[0]);
          if (prodId) {
            setSelectedSellerId(null);
            setCheckoutServiceId(null);
            setSelectedServiceId(prodId);
            setActiveTab('home');
          }
        } else if (productParam) {
          setSelectedSellerId(null);
          setCheckoutServiceId(null);
          setSelectedServiceId(productParam);
          setActiveTab('home');
        }

        const videoParam = searchParams.get('video');
        if (hash.startsWith('#/video/')) {
          const vidId = decodeURIComponent(hash.slice(8).replace(/\/$/, '').split('?')[0]);
          if (vidId) {
            setSelectedFavoriteVideo(null);
            setDeepLinkVideoId(vidId);
            setActiveTab('videos');
          }
        } else if (videoParam) {
          setSelectedFavoriteVideo(null);
          setDeepLinkVideoId(videoParam);
          setActiveTab('videos');
        }

        if (hash.startsWith('#/commande/')) {
          const orderTargetId = decodeURIComponent(hash.slice(11).replace(/\/$/, ''));
          if (orderTargetId) setCheckoutServiceId(orderTargetId);
        }

        // Check for PRO system routes
        if (path === '/devenir-pro' || hash === '#/devenir-pro' || path === '/upload-preuve-pro' || hash === '#/upload-preuve-pro') {
          openSubscriptionModal({ initialPack: 'pack_pro' });
        } else if (path === '/admin-joka' || hash === '#/admin-joka') {
          setProScreen('admin-joka');
        }

        if (hash.startsWith('#/join-group/')) {
          const rawPart = hash.slice(13);
          const [rawId, rawQs] = rawPart.split('?');
          const joinChatId = decodeURIComponent((rawId || '').replace(/\/$/, ''));
          const hashParams = new URLSearchParams(rawQs || '');
          const tok = hashParams.get('token') || searchParams.get('token') || '';
          if (joinChatId) {
            setPendingJoinGroup({ chatId: joinChatId, token: tok });
            setActiveTab('messages');
            try { window.history.replaceState(null, '', '/'); } catch {}
          }
        }

        // Check for deep links from notifications
        const sellerIdParam = searchParams.get('sellerId');
        const chatIdParam = searchParams.get('chatId');
        const notifReplyParam = searchParams.get('notifReply');
        if (notifReplyParam && chatIdParam) {
          setPendingNotifReply({ chatId: chatIdParam, text: notifReplyParam });
          try {
            window.history.replaceState(null, '', `/?chatId=${encodeURIComponent(chatIdParam)}`);
          } catch {}
        }
        if (sellerIdParam) {
          setSelectedSellerId(sellerIdParam);
        } else if (chatIdParam) {
          setActiveChatId(chatIdParam);
          setActiveTab('messages');
        }

        if (codeFound && codeFound.trim()) {
          const clean = codeFound.trim().toUpperCase();
          setStoredReferralCode(clean, programmeOrigine);
          if (shouldShowLanding) {
            setReferralLandingCode(clean);
          }
        }
      } catch (e) {
        console.warn('URL parse warning:', e);
      }
    };

    const handlePopState = () => applyDeepLink();
    const handleNativeDeepLink = (ev: Event) => {
      const detailUrl = (ev as CustomEvent<{ url?: string }>)?.detail?.url;
      if (detailUrl) applyDeepLink(detailUrl);
    };

    applyDeepLink();
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('audis-deep-link', handleNativeDeepLink);

    const nativeDeepLinkPlugin = (window as any)?.Capacitor?.Plugins?.AudisDeepLink;
    if (nativeDeepLinkPlugin?.getInitialUrl) {
      nativeDeepLinkPlugin
        .getInitialUrl()
        .then((res: { url?: string } | null) => {
          if (res?.url) applyDeepLink(res.url);
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('audis-deep-link', handleNativeDeepLink);
    };
  }, []);

  // Send quick inline reply received from Notification action or SW deep link
  const dispatchInlineNotificationReply = React.useCallback(
    async (chatId: string, replyText: string) => {
      const cleanText = replyText.trim();
      if (!currentUser?.uid || !chatId || !cleanText) return;
      try {
        const senderName =
          userProfile?.displayName || currentUser.displayName || 'Membre AUDIS';
        const senderPhoto =
          userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '';
        await addDoc(collection(db, 'chats', chatId, 'messages'), {
          chatId,
          senderId: currentUser.uid,
          senderName,
          senderPhoto,
          text: cleanText,
          type: 'text',
          read: false,
          isRead: false,
          delivered: true,
          createdAt: serverTimestamp()
        });
        const chatSnap = await getDoc(doc(db, 'chats', chatId));
        const chatData = chatSnap.exists() ? chatSnap.data() : {};
        const participants: string[] = Array.isArray(chatData?.participants)
          ? chatData.participants
          : [];
        const updatePayload: Record<string, any> = {
          lastMessage: cleanText,
          lastSenderId: currentUser.uid,
          lastMessageType: 'text',
          updatedAt: serverTimestamp(),
          [`unreadCounts.${currentUser.uid}`]: 0
        };
        participants.forEach((uid) => {
          if (uid && uid !== currentUser.uid) {
            updatePayload[`unreadCounts.${uid}`] = increment(1);
          }
        });
        await updateDoc(doc(db, 'chats', chatId), updatePayload);
      } catch (err) {
        console.warn('Inline notification reply send error:', err);
      }
    },
    [currentUser?.uid, currentUser?.displayName, currentUser?.photoURL, userProfile]
  );

  // Flush queued notification reply if launched from URL param
  useEffect(() => {
    if (pendingNotifReply && currentUser?.uid) {
      const { chatId, text } = pendingNotifReply;
      setPendingNotifReply(null);
      dispatchInlineNotificationReply(chatId, text);
    }
  }, [pendingNotifReply, currentUser?.uid, dispatchInlineNotificationReply]);

  // Listen to Service Worker notification clicks & inline replies
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'NOTIF_REPLY_ACTION' && payload.chatId && payload.replyText) {
        if (currentUser?.uid) {
          dispatchInlineNotificationReply(String(payload.chatId), String(payload.replyText));
        } else {
          setPendingNotifReply({
            chatId: String(payload.chatId),
            text: String(payload.replyText)
          });
        }
      } else if (payload.type === 'NOTIF_NAVIGATE_ACTION') {
        const targetUrl = String(payload.url || '');
        const d = payload.data || {};
        if (d.productId || targetUrl.startsWith('/produit/')) {
          const pid = d.productId || decodeURIComponent(targetUrl.slice(9).split('?')[0]);
          if (pid) {
            setSelectedSellerId(null);
            setCheckoutServiceId(null);
            setSelectedServiceId(pid);
            setActiveTab('home');
          }
        } else if (d.videoId || targetUrl.startsWith('/video/')) {
          const vid = d.videoId || decodeURIComponent(targetUrl.slice(7).split('?')[0]);
          if (vid) {
            setSelectedFavoriteVideo(null);
            setDeepLinkVideoId(vid);
            setActiveTab('videos');
          }
        } else if (d.chatId || targetUrl.includes('chatId=')) {
          const cid = d.chatId || new URLSearchParams(targetUrl.split('?')[1] || '').get('chatId');
          if (cid) {
            setSelectedServiceId(null);
            setSelectedSellerId(null);
            setActiveChatId(cid);
            setActiveTab('messages');
          }
        } else if (d.sellerId || targetUrl.includes('sellerId=')) {
          const sid = d.sellerId || new URLSearchParams(targetUrl.split('?')[1] || '').get('sellerId');
          if (sid) {
            setSelectedServiceId(null);
            setSelectedSellerId(sid);
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [currentUser?.uid, dispatchInlineNotificationReply]);

  // Initialize offline 7h/12h/19h notification scheduler & daily rich discovery notifications
  useEffect(() => {
    const cleanup = initNotificationScheduler();
    return cleanup;
  }, []);

  useEffect(() => {
    if (!isOnline || !hasNotificationPermission()) return;
    const timer = setTimeout(async () => {
      try {
        let boostedProduct: { id: string; title: string; imageUrl?: string; priceLabel?: string } | undefined;
        let suggestedPerson: { uid: string; displayName: string; photoUrl?: string; subtitle?: string } | undefined;

        const boostedSnap = await getDocs(
          query(collection(db, 'services'), where('isBoosted', '==', true), limit(5))
        );
        boostedSnap.forEach((docSnap) => {
          if (boostedProduct) return;
          const d = docSnap.data() as any;
          const img = d.imageUrl || (Array.isArray(d.images) ? d.images[0] : '') || '';
          if (d.title) {
            boostedProduct = {
              id: docSnap.id,
              title: String(d.title),
              imageUrl: img || undefined,
              priceLabel: typeof d.price === 'number' ? `${d.price} ${d.currency || 'USD'}` : undefined
            };
          }
        });

        const peopleSnap = await getDocs(query(collection(db, 'users'), limit(10)));
        peopleSnap.forEach((docSnap) => {
          if (suggestedPerson || docSnap.id === currentUser?.uid) return;
          const u = docSnap.data() as any;
          if (u.displayName || u.businessName) {
            suggestedPerson = {
              uid: docSnap.id,
              displayName: String(u.businessName || u.displayName),
              photoUrl: u.photoURL || u.photoBase64 || undefined,
              subtitle: u.university || u.businessCategory || undefined
            };
          }
        });

        if (boostedProduct || suggestedPerson) {
          triggerDailyDiscoveryRichNotifications({ boostedProduct, suggestedPerson });
        }
      } catch {}
    }, 4500);
    return () => clearTimeout(timer);
  }, [isOnline, currentUser?.uid]);

  // Hourly Cron Job: Auto-releases Escrow funds for orders whose 3-day (72h) timer expired without dispute
  useEffect(() => {
    if (!currentUser?.uid) return;
    const isAdmin = currentUser.email === 'jokajoko141@gmail.com';
    checkAndAutoReleaseOrders(currentUser.uid, isAdmin).catch(console.warn);
    const hourlyCron = setInterval(() => {
      checkAndAutoReleaseOrders(currentUser.uid, isAdmin).catch(console.warn);
    }, 60 * 60 * 1000); // 1 hour
    return () => clearInterval(hourlyCron);
  }, [currentUser?.uid, currentUser?.email]);

  // Real-time unread messages count + direct/group message rich push alerts
  useEffect(() => {
    if (!currentUser) {
      setUnreadCount(0);
      return;
    }

    const chatsRef = collection(db, 'chats');
    const q = query(chatsRef, where('participants', 'array-contains', currentUser.uid));

    let initialLoad = true;
    const prevUnreadByChat = new Map<string, number>();

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let count = 0;
      const msgCfg = getMessagingSettings();
      const notifCfg = getNotificationSettings();
      const silenced = isMessagingInSilenceMode(msgCfg);

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const chatUnread =
          typeof data.unreadCounts?.[currentUser.uid] === 'number'
            ? data.unreadCounts[currentUser.uid]
            : (data.lastSenderId && data.lastSenderId !== currentUser.uid ? (Number(data.unreadCount) || 0) : 0);
        if (chatUnread > 0) {
          count += chatUnread;
        }

        const prevForChat = prevUnreadByChat.get(docSnap.id) ?? 0;
        const isMuted = Array.isArray(data.mutedBy) && data.mutedBy.includes(currentUser.uid);
        const isViewingThisChat =
          activeChatContextRef.current.activeTab === 'messages' &&
          activeChatContextRef.current.activeChatId === docSnap.id;

        if (
          !initialLoad &&
          chatUnread > prevForChat &&
          data.lastSenderId &&
          data.lastSenderId !== currentUser.uid &&
          !isMuted &&
          !isViewingThisChat
        ) {
          const isGroup = data.type === 'group';
          const allowedByKind = isGroup ? msgCfg.notifyGroups !== false : msgCfg.notifyDirect !== false;

          if (notifCfg.messages && allowedByKind && !silenced) {
            playConfiguredMessagingAlert(isGroup);

            const senderInfo = data.participantDetails?.[data.lastSenderId];
            const preview = data.lastMessage || 'Nouveau message';
            const groupName = isGroup ? data.name || 'Groupe AUDIS' : undefined;

            if (senderInfo?.displayName) {
              sendChatMessageNotification(
                senderInfo.displayName,
                preview,
                docSnap.id,
                senderInfo.photoURL,
                isGroup,
                groupName
              );
            } else {
              getDoc(doc(db, 'users', String(data.lastSenderId)))
                .then((uSnap) => {
                  const uData = uSnap.exists() ? uSnap.data() : null;
                  sendChatMessageNotification(
                    uData?.displayName || data.name || 'Correspondant AUDIS',
                    preview,
                    docSnap.id,
                    uData?.photoURL || uData?.photoBase64 || data.photoUrl,
                    isGroup,
                    groupName
                  );
                })
                .catch(() => {
                  sendChatMessageNotification(
                    data.name || 'Correspondant AUDIS',
                    preview,
                    docSnap.id,
                    data.photoUrl,
                    isGroup,
                    groupName
                  );
                });
            }
          }
        }

        prevUnreadByChat.set(docSnap.id, chatUnread);
      });

      initialLoad = false;
      setUnreadCount(count);
    }, (error) => {
      console.warn('Unread chats listener note:', error?.message || error);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // Navigate to service detail
  const handleSelectService = (
    serviceId: string,
    source: 'accueil' | 'video' | 'reel' | 'live' | 'shop' = 'accueil'
  ) => {
    setSelectedSellerId(null);
    setCheckoutServiceId(null);
    setSelectedServiceSource(source);
    setSelectedServiceId(serviceId);
  };

  // Open direct chat from service detail or seller profile
  const handleOpenChat = (chatId: string) => {
    setSelectedServiceId(null);
    setSelectedSellerId(null);
    setCheckoutServiceId(null);
    setActiveChatId(chatId);
    setActiveTab('messages');
  };

  // When published, go to home or view the new service
  const handlePublished = (newServiceId: string) => {
    setSelectedSellerId(null);
    setCheckoutServiceId(null);
    setSelectedServiceId(newServiceId);
    setActiveTab('home');
  };

  const handleEditService = (service: ServiceItem) => {
    setEditingService(service);
    setSelectedServiceId(null);
    setSelectedSellerId(null);
    setCheckoutServiceId(null);
    setActiveTab('publish');
  };

  const isHomeScreen = activeTab === 'home' && !selectedServiceId && !selectedSellerId && !checkoutServiceId && proScreen === 'none';
  const isDetailOrCheckout = Boolean(
    selectedServiceId || 
    selectedSellerId || 
    checkoutServiceId || 
    activeTab === 'finance' || 
    activeTab === 'videos' ||
    isPublishingVideo ||
    activeLiveStream ||
    showLiveBroadcast ||
    proScreen !== 'none' ||
    showMessagingSettings ||
    (activeTab === 'messages' && !!activeChatId)
  );

  // Dedicated Referral Landing Page /r/:code
  if (referralLandingCode) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col antialiased">
        <ReferralLandingScreen
          referralCode={referralLandingCode}
          onContinueOnSite={() => {
            try {
              window.history.pushState(null, '', '/');
            } catch {}
            setReferralLandingCode(null);
            setActiveTab('home');
            if (!currentUser) {
              openAuthModal("Créez votre compte pour profiter de vos 3 services boostés gratuits");
            }
          }}
        />
        <AuthModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col antialiased selection:bg-blue-600 selection:text-white">
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="audis-media-overlay fixed top-0 inset-x-0 md:left-20 lg:left-60 z-[95] px-3 py-2 bg-rose-600/95 backdrop-blur-md text-white shadow-lg flex items-center justify-center gap-2.5 text-xs font-bold"
          style={{ paddingTop: 'max(var(--safe-top, 0px), 8px)' }}
        >
          <WifiOff size={14} className="shrink-0" />
          <span>Pas de connexion internet</span>
          <button
            type="button"
            onClick={() => {
              recheck();
            }}
            className="ml-1 px-2.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <RefreshCw size={11} />
            <span>Réessayer</span>
          </button>
        </div>
      )}

      {isOnline && isSlow && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-[90] px-2.5 py-1 rounded-full bg-zinc-900/85 border border-amber-400/40 backdrop-blur-md text-amber-300 shadow-lg flex items-center gap-1.5 text-[10px] font-bold tracking-wide"
          style={{ top: 'calc(max(var(--safe-top, 0px), 8px) + 6px)' }}
        >
          <Wifi size={11} className="shrink-0 animate-pulse" />
          <span>Connexion faible</span>
        </div>
      )}

      {/* Content Wrapper shifted right on Tablet / PC to clear the Left Sidebar */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-20 lg:pl-60">
        {/* Top Header strictly on HomeScreen only: edge-to-edge full screen on all other tabs */}
        {isHomeScreen && (
          <Header
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            activeHomeSubTab={homeSubTab}
            onProfileClick={() => {
              setSelectedServiceId(null);
              setSelectedSellerId(null);
              setCheckoutServiceId(null);
              setProScreen('none');
              setActiveTab('profile');
            }}
            onLogoClick={() => {
              setSelectedServiceId(null);
              setSelectedSellerId(null);
              setCheckoutServiceId(null);
              setProScreen('none');
              setSearchQuery('');
              setHomeSubTab('for_you');
              setActiveTab('home');
            }}
          />
        )}

        {/* Main Screen Content */}
        <main className="flex-1 flex flex-col w-full relative">
        {proScreen === 'devenir-pro' ? (
          <DevenirProScreen
            onBack={() => setProScreen('none')}
            onGoToUploadProof={() => {
              setProofType('activation_3mois');
              setProScreen('upload-preuve-pro');
            }}
          />
        ) : proScreen === 'upload-preuve-pro' ? (
          <UploadPreuveProScreen
            initialType={proofType}
            onBack={() => setProScreen('none')}
            onSuccess={() => {
              setProScreen('none');
              setActiveTab('profile');
            }}
          />
        ) : proScreen === 'admin-joka' ? (
          <AdminJokaScreen
            onBack={() => setProScreen('none')}
          />
        ) : showMessagingSettings ? (
          <MessagingSettingsScreen
            onBack={() => setShowMessagingSettings(false)}
          />
        ) : checkoutServiceId ? (
          <OrderCheckoutScreen
            serviceId={checkoutServiceId}
            fallbackProduct={fallbackAttachedProduct}
            orderSource={selectedServiceSource}
            onBack={() => setCheckoutServiceId(null)}
            onOrderSuccess={(order) => {
              setCheckoutServiceId(null);
              setFallbackAttachedProduct(null);
              setActiveTab('finance');
            }}
            onGoToFinance={() => {
              setCheckoutServiceId(null);
              setFallbackAttachedProduct(null);
              setActiveTab('finance');
            }}
          />
        ) : selectedSellerId ? (
          <ProfileScreen
            targetUserId={selectedSellerId}
            initialMediaTab={sellerInitialTab}
            onBack={() => {
              setSelectedSellerId(null);
              setSellerInitialTab('all');
            }}
            onGoToSettings={() => {
              setSelectedSellerId(null);
              setSellerInitialTab('all');
              setActiveTab('settings');
            }}
            onSelectService={(id) => {
              setSelectedSellerId(null);
              setSellerInitialTab('all');
              setFallbackAttachedProduct(null);
              setSelectedServiceSource('shop');
              setSelectedServiceId(id);
            }}
            onOpenPublish={() => {
              setSelectedSellerId(null);
              setSellerInitialTab('all');
              setEditingService(null);
              setActiveTab('publish');
            }}
            onEditService={handleEditService}
            onOpenFinance={() => {
              setSelectedSellerId(null);
              setSellerInitialTab('all');
              setActiveTab('finance');
            }}
            onOpenProCheckout={() => openSubscriptionModal({ initialPack: 'pack_pro' })}
            onOpenAdminJoka={() => setProScreen('admin-joka')}
            onOpenUploadPreuvePro={() => openSubscriptionModal({ initialPack: 'pack_pro' })}
            onOpenSubscription={openSubscriptionModal}
            onOpenChat={(chatId) => {
              setSelectedSellerId(null);
              setSellerInitialTab('all');
              handleOpenChat(chatId);
            }}
            onOpenVideoFeed={(idx) => {
              setInitialVideoIndex(idx || 0);
              setSelectedSellerId(null);
              setSellerInitialTab('all');
              setActiveTab('videos');
            }}
            onOpenUserProfile={(uid) => {
              setSelectedServiceId(null);
              setSellerInitialTab('all');
              setSelectedSellerId(uid);
            }}
          />
        ) : selectedServiceId ? (
          <ServiceDetailScreen
            serviceId={selectedServiceId}
            fallbackProduct={fallbackAttachedProduct}
            orderSource={selectedServiceSource}
            onBack={() => {
              setSelectedServiceId(null);
              setFallbackAttachedProduct(null);
            }}
            onSelectService={(id) => {
              setFallbackAttachedProduct(null);
              setSelectedServiceId(id);
            }}
            onOpenChat={handleOpenChat}
            onOpenSellerProfile={(sellerId) => {
              setSelectedServiceId(null);
              setSellerInitialTab('all');
              setSelectedSellerId(sellerId);
            }}
            onEditService={handleEditService}
            onOpenOrder={(servId) => setCheckoutServiceId(servId)}
            onOpenSubscription={openSubscriptionModal}
          />
        ) : isPublishingVideo ? (
          <PublishVideoScreen
            onBack={() => setIsPublishingVideo(false)}
            onPublishedSuccess={() => {
              setIsPublishingVideo(false);
              setActiveTab('videos');
            }}
          />
        ) : activeTab === 'videos' ? (
          <VideoFeedScreen
            initialVideoIndex={initialVideoIndex}
            initialSelectedVideo={selectedFavoriteVideo}
            initialVideoId={deepLinkVideoId}
            onGoToHome={() => {
              setSelectedFavoriteVideo(null);
              setDeepLinkVideoId(null);
              setActiveTab('home');
            }}
            onOpenPublishVideo={() => {
              setSelectedFavoriteVideo(null);
              setDeepLinkVideoId(null);
              setIsPublishingVideo(true);
            }}
            onOpenProductCheckout={(productId, productInfo, sellerId, sellerName, orderSource) => {
              setFallbackAttachedProduct(
                productInfo ? { ...productInfo, sellerId, sellerName } : null
              );
              setSelectedServiceSource(orderSource || 'video');
              setSelectedServiceId(productId);
            }}
            onOpenSellerProfile={(sellerId) => {
              setSellerInitialTab('all');
              setSelectedSellerId(sellerId);
            }}
            onOpenSubscription={openSubscriptionModal}
          />
        ) : activeTab === 'home' ? (
          <HomeScreen
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeSubTab={homeSubTab}
            onSubTabChange={setHomeSubTab}
            onSelectService={(id) => handleSelectService(id, 'accueil')}
            onOpenPublish={() => setShowPublishChoice(true)}
            onOpenVideoFeed={(idx, selectedVideo) => {
              if (selectedVideo) {
                setSelectedFavoriteVideo(selectedVideo);
                setDeepLinkVideoId(selectedVideo.mediaId || selectedVideo.id || null);
                setInitialVideoIndex(0);
              } else {
                setSelectedFavoriteVideo(null);
                setDeepLinkVideoId(null);
                setInitialVideoIndex(idx || 0);
              }
              setActiveTab('videos');
            }}
            onOpenLiveBroadcast={() => setShowLiveBroadcast(true)}
            onOpenLiveStream={(live) => setActiveLiveStream(live)}
            onOpenUserProfile={(uid, initialTab) => {
              setSelectedServiceId(null);
              setSellerInitialTab(initialTab || 'all');
              setSelectedSellerId(uid);
            }}
          />
        ) : activeTab === 'messages' ? (
          <MessagesScreen
            initialChatId={activeChatId}
            onChatOpenChange={(id) => setActiveChatId(id)}
            onCloseChat={() => setActiveChatId(null)}
            onOpenSellerProfile={(sellerId: string) => {
              setActiveChatId(null);
              setSelectedSellerId(sellerId);
            }}
            onOpenMessagingSettings={() => setShowMessagingSettings(true)}
            onOpenSubscription={openSubscriptionModal}
            pendingJoinGroup={pendingJoinGroup}
            onClearPendingJoinGroup={() => setPendingJoinGroup(null)}
          />
        ) : activeTab === 'publish' ? (
          <PublishScreen
            onBack={() => {
              setEditingService(null);
              setActiveTab('home');
            }}
            onGoToSettings={() => setActiveTab('settings')}
            onPublished={(newId) => {
              setEditingService(null);
              handlePublished(newId);
            }}
            initialService={editingService}
          />
        ) : activeTab === 'favorites' ? (
          <FavoritesScreen
            onSelectService={(id) => handleSelectService(id, 'shop')}
            onGoHome={() => setActiveTab('home')}
            onOpenVideo={(video) => {
              setSelectedFavoriteVideo(video);
              setInitialVideoIndex(0);
              setActiveTab('videos');
            }}
          />
        ) : activeTab === 'profile' ? (
          <ProfileScreen
            onBack={() => setActiveTab('home')}
            onGoToSettings={() => setActiveTab('settings')}
            onSelectService={(id) => handleSelectService(id, 'shop')}
            onOpenPublish={() => {
              setEditingService(null);
              setActiveTab('publish');
            }}
            onEditService={handleEditService}
            onOpenFinance={() => {
              setSelectedServiceId(null);
              setSelectedSellerId(null);
              setCheckoutServiceId(null);
              setActiveTab('finance');
            }}
            onOpenProCheckout={() => openSubscriptionModal({ initialPack: 'pro_lifetime' })}
            onOpenAdminJoka={() => setProScreen('admin-joka')}
            onOpenUploadPreuvePro={() => openSubscriptionModal({ initialPack: 'pro_lifetime' })}
            onOpenSubscription={openSubscriptionModal}
            onOpenUserProfile={(uid) => {
              setSelectedServiceId(null);
              setSelectedSellerId(uid);
            }}
          />
        ) : activeTab === 'settings' ? (
          <SettingsScreen
            onOpenProfile={() => setActiveTab('profile')}
            onBack={() => setActiveTab('home')}
            onOpenMessagingSettings={() => setShowMessagingSettings(true)}
          />
        ) : activeTab === 'finance' ? (
          <FinanceScreen
            onBack={() => setActiveTab('profile')}
            onOpenService={(id) => handleSelectService(id, 'shop')}
            onOpenChat={handleOpenChat}
            onOpenSubscription={openSubscriptionModal}
            onOpenProCheckout={() => openSubscriptionModal({ initialPack: 'pro_lifetime' })}
          />
        ) : null}
        </main>
      </div>

      {/* Persistent Left Sidebar on Tablet/PC + Floating Glass Bottom Nav on Phone */}
      <BottomNav
        activeTab={activeTab}
        showMobileBar={!isDetailOrCheckout && activeTab !== 'profile'}
        setActiveTab={(tab) => {
          setSelectedServiceId(null);
          setSelectedSellerId(null);
          setCheckoutServiceId(null);
          setProScreen('none');
          setShowMessagingSettings(false);
          setIsPublishingVideo(false);
          if (tab !== 'messages') setActiveChatId(null);
          if (tab !== 'videos') setSelectedFavoriteVideo(null);
          setActiveTab(tab);
        }}
        onOpenProfile={() => {
          setSelectedServiceId(null);
          setSelectedSellerId(null);
          setCheckoutServiceId(null);
          setProScreen('none');
          setShowMessagingSettings(false);
          setIsPublishingVideo(false);
          setActiveTab('profile');
        }}
        onOpenFinance={() => {
          setSelectedServiceId(null);
          setSelectedSellerId(null);
          setCheckoutServiceId(null);
          setProScreen('none');
          setShowMessagingSettings(false);
          setIsPublishingVideo(false);
          setActiveTab('finance');
        }}
        onSelectVideos={() => {
          setSelectedServiceId(null);
          setSelectedSellerId(null);
          setCheckoutServiceId(null);
          setProScreen('none');
          setShowMessagingSettings(false);
          setIsPublishingVideo(false);
          setSelectedFavoriteVideo(null);
          setDeepLinkVideoId(null);
          setActiveTab('videos');
        }}
        unreadCount={unreadCount}
        onOpenPublishChoice={() => setShowPublishChoice(true)}
      />

      {/* Système Phoenix / Joyeux: Strictly visible on Accueil only, shrinks to 3mm arrow after 10s */}
      {isHomeScreen && <PhoenixMotivationDrawer />}

      {/* First-launch rich notification permission prompt */}
      <NotificationPermissionModal />

      {/* Web-only APK download popup after 3s & floating draggable button */}
      <WebDownloadBanner />

      {/* Global Auth Modal for Protected Routes / Actions */}
      <AuthModal />

      {/* Choice Modal: Publier une vidéo vs Produits et Services */}
      <PublishChoiceModal
        isOpen={showPublishChoice}
        onClose={() => setShowPublishChoice(false)}
        onSelectPublishVideo={() => setIsPublishingVideo(true)}
        onSelectPublishProductOrService={() => {
          setEditingService(null);
          if (!currentUser) {
            openAuthModal("Connectez-vous pour publier un service ou produit");
          } else {
            setActiveTab('publish');
          }
        }}
      />

      {/* Interactive Live Stream Modal */}
      {activeLiveStream && (
        <LiveStreamModal
          live={activeLiveStream}
          isOpen={true}
          onClose={() => setActiveLiveStream(null)}
          onOpenCheckout={(prodId) => {
            setActiveLiveStream(null);
            setSelectedServiceSource('live');
            setCheckoutServiceId(prodId);
          }}
          onOpenSellerProfile={(sellerId) => {
            setActiveLiveStream(null);
            setSelectedSellerId(sellerId);
          }}
          onOpenChat={(chatId) => {
            setActiveLiveStream(null);
            handleOpenChat(chatId);
          }}
        />
      )}

      {/* Live Broadcaster Setup & Streaming Modal */}
      {showLiveBroadcast && (
        <LiveBroadcastModal
          isOpen={true}
          isSubscriptionModalOpen={subscriptionModalState.isOpen}
          onClose={() => setShowLiveBroadcast(false)}
          onLiveCreated={() => {
            setShowLiveBroadcast(false);
          }}
          onOpenSellerProfile={(sellerId) => {
            setShowLiveBroadcast(false);
            setSelectedSellerId(sellerId);
          }}
          onOpenSubscription={openSubscriptionModal}
        />
      )}

      {/* Unified VisaPay Subscription & Boost Modal */}
      <SubscriptionModal
        isOpen={subscriptionModalState.isOpen}
        context={subscriptionModalState.context}
        onClose={() => setSubscriptionModalState({ isOpen: false, context: null })}
      />

      {/* Global Incoming Call Fullscreen Screen */}
      {incomingCallData && (
        <CallModal
          key={incomingCallData.id}
          isOpen={true}
          callType={incomingCallData.type === 'video' ? 'video' : 'audio'}
          otherUser={{
            id: incomingCallData.callerId,
            uid: incomingCallData.callerId,
            displayName: incomingCallData.callerName || 'Correspondant AUDIS',
            photoURL: incomingCallData.callerPhoto
          } as any}
          callId={incomingCallData.id}
          channelName={incomingCallData.channelName || incomingCallData.fcmData?.channelName || incomingCallData.id}
          meetingId={incomingCallData.meetingId || incomingCallData.fcmData?.meetingId}
          isIncoming={true}
          currentUserUid={currentUser?.uid}
          isGroupCall={incomingCallData.isGroupCall}
          groupName={incomingCallData.groupName}
          invitedParticipants={incomingCallData.invitedParticipants}
          onClose={() => setIncomingCallData(null)}
          onRecall={() => {
            const callerUid = incomingCallData.callerId;
            const callerName = incomingCallData.callerName;
            const callerPhoto = incomingCallData.callerPhoto;
            const callType = incomingCallData.type === 'video' ? 'video' : 'audio';
            setIncomingCallData(null);
            handleAppOutgoingCall({
              id: callerUid,
              uid: callerUid,
              displayName: callerName,
              photoURL: callerPhoto
            }, callType);
          }}
        />
      )}

      {/* Global Outgoing Call Screen (e.g. initiated by callee clicking RAPPEL) */}
      {outgoingCallData?.isOpen && (
        <CallModal
          key={outgoingCallData.callId}
          isOpen={true}
          callType={outgoingCallData.type}
          otherUser={outgoingCallData.user}
          callId={outgoingCallData.callId}
          channelName={outgoingCallData.channelName || outgoingCallData.callId}
          meetingId={outgoingCallData.meetingId}
          initialToken={outgoingCallData.initialToken}
          initialTokenFetchedAt={outgoingCallData.initialTokenFetchedAt}
          preAcquiredStream={outgoingCallData.preAcquiredStream}
          initialPermissionError={outgoingCallData.initialPermissionError}
          onRetryOutgoingPermission={outgoingCallData.onRetryOutgoingPermission}
          isIncoming={false}
          currentUserUid={currentUser?.uid}
          firebaseWriteStatus={outgoingCallData.firebaseWriteStatus}
          onClose={() => setOutgoingCallData(null)}
          onRecall={() => {
            if (outgoingCallData?.user) {
              handleAppOutgoingCall(outgoingCallData.user, outgoingCallData.type);
            }
          }}
        />
      )}
      {/* Opening Friends Discovery Modal ("Ajoute tes amis pour ne rien manquer", max 1x/day) */}
      <AddFriendsModal
        isOpen={showAddFriendsModal}
        onClose={() => setShowAddFriendsModal(false)}
        onOpenUserProfile={(uid) => {
          setShowAddFriendsModal(false);
          setSelectedServiceId(null);
          setSelectedSellerId(uid);
        }}
      />

      {/* Non-intrusive Follow / Followed Product / Video / Badge Notification Toast */}
      {followNotifToast && (
        <button
          type="button"
          onClick={() => {
            const target = followNotifToast;
            setFollowNotifToast(null);
            if (target.productId) {
              handleSelectService(target.productId, 'accueil');
              setActiveTab('home');
            } else if (target.videoId) {
              setSelectedFavoriteVideo(null);
              setDeepLinkVideoId(target.videoId);
              setActiveTab('videos');
            } else if (target.sellerId) {
              setSelectedServiceId(null);
              setSelectedSellerId(target.sellerId);
            }
          }}
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] px-4 py-2.5 rounded-full bg-zinc-950 border border-amber-400/70 text-white text-xs font-bold shadow-2xl hover:border-amber-300 cursor-pointer truncate"
        >
          {followNotifToast.text}
        </button>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <MainApp />
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
