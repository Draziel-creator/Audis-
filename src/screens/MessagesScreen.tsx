import React, { useState, useEffect, useRef } from 'react';
import { 
  ArrowLeft, 
  Send, 
  Check, 
  CheckCheck, 
  ShieldCheck, 
  MessageSquare, 
  Sparkles, 
  User, 
  Search, 
  Phone, 
  Video, 
  Plus, 
  Paperclip, 
  Mic, 
  MicOff, 
  Trash2, 
  Pause, 
  Play, 
  Smile, 
  MoreVertical, 
  Pin, 
  Star, 
  Radio, 
  Users, 
  Lock, 
  Languages, 
  Settings, 
  X, 
  Download, 
  FileText, 
  Bot, 
  Clock, 
  Copy, 
  Share2, 
  Forward,
  AlertCircle,
  CheckCircle2,
  Loader2,
  HelpCircle,
  Camera,
  Image as ImageIcon,
  UserX,
  Ban,
  Flag,
  ShieldAlert,
  VolumeX,
  RotateCcw,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  PhoneCall,
  Shapes,
  Eye,
  EyeOff,
  Film,
  FileSpreadsheet,
  Presentation,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { 
  db, 
  collection, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  doc, 
  getDoc, 
  getDocs,
  setDoc,
  addDoc, 
  updateDoc, 
  deleteDoc,
  deleteField,
  serverTimestamp, 
  arrayUnion,
  arrayRemove,
  increment
} from '../firebase/firebase';
import { ChatItem, MessageItem, UserProfile, StatusItem, MessagingSettingsState, ChannelItem } from '../types';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LogoAUDIS } from '../components/LogoAUDIS';
import {
  uploadMediaToWorker,
  isStatusExpired,
  getWorkerMediaUrl,
  resolveOwnerIdentity,
  resolveUserLocation,
  getSupportedAudioMimeType,
  getAudioExtensionForMime
} from '../services/r2StorageService';
import { sendFcmMessagePush } from '../services/fcmService';
import { getStatusList, deleteWorkerMedia } from '../services/workerService';
import { initUserPresence, formatPresenceStatus } from '../services/presenceService';
import {
  loadChatsCache,
  saveChatsCache,
  loadMessagesCache,
  saveMessagesCache,
  loadUsersCache,
  saveUsersCache,
  loadOutboxQueue,
  enqueueOutboxItem,
  updateOutboxItem,
  removeOutboxItem,
  putOutboxBlob,
  getOutboxBlob,
  getOutboxObjectUrl,
  outboxItemToMessage,
  OutboxQueuedItem,
  getLocalChatWallpaperUrl,
  LOCAL_WALLPAPER_SENTINEL,
  cacheRemoteMediaForOffline,
  getOfflineCachedMediaUrl
} from '../services/offlineMessagingCache';
import {
  getMessagingSettings,
  MESSAGING_SETTINGS_EVENT,
  shouldAutoDownloadMedia
} from '../services/messagingPreferences';
import { downloadChatMedia } from '../utils/mediaDownload';
import {
  sendAudisAiMessage,
  generateSellerAiAutoReply,
  translateTextWithAi,
  getUserQuotaStatus,
  hasActiveAiSubscription,
  QuotaStatus
} from '../services/audisAiService';
import { subscribeToUserSubscription, isFutureIso } from '../services/subscriptionService';
import { SubscriptionRecord } from '../types';
import { playMessageNotificationSound } from '../services/notificationService';
import { WhatsAppAudioPlayer } from '../components/WhatsAppAudioPlayer';

import { StatusViewerModal } from '../components/StatusViewerModal';
import { StatusCreatorModal } from '../components/StatusCreatorModal';
import { AddContactModal } from '../components/AddContactModal';
import { CreateGroupModal } from '../components/CreateGroupModal';
import { CreateBroadcastModal } from '../components/CreateBroadcastModal';
import { CallModal } from '../components/CallModal';
import { ProfilePhotoViewerModal } from '../components/ProfilePhotoViewerModal';
import { ChatMediaViewerModal, ViewerImageItem } from '../components/ChatMediaViewerModal';
import { VendorAiModal } from '../components/VendorAiModal';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import { MessagingLockModal } from '../components/MessagingLockModal';
import { ChannelsView } from '../components/ChannelsView';
import { ChannelBottomSheet } from '../components/ChannelBottomSheet';
import { GroupBottomSheet } from '../components/GroupBottomSheet';
import { ShapeVideoRecorderModal } from '../components/ShapeVideoRecorderModal';
import { ShapeVideoPlayerModal } from '../components/ShapeVideoPlayerModal';
import { MediaPreviewSendModal } from '../components/MediaPreviewSendModal';
import { ViewOnceViewerModal } from '../components/ViewOnceViewerModal';
import { DocumentViewerModal } from '../components/DocumentViewerModal';
import { getShapeById, getShapeMaskStyle } from '../components/VideoShapesData';
import { 
  createCallSession, 
  createGroupCallSession,
  joinGroupCallSession,
  subscribeToActiveChatCall,
  subscribeToUserCallHistory, 
  deleteCallFromHistory, 
  CallHistoryItem,
  ActiveCallData,
  formatCallDurationText,
  getMeetingIdForCall
} from '../services/callService';
import { requestCallMediaOnUserAction } from '../services/cloudflareCallsService';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE,
  isLikelyNetworkError
} from '../utils/network';
import { useViewportMode } from '../hooks/useViewportMode';

export interface MessagesScreenProps {
  initialChatId?: string | null;
  onCloseChat?: () => void;
  onChatOpenChange?: (chatId: string | null) => void;
  onOpenSellerProfile?: (sellerId: string) => void;
  onOpenMessagingSettings?: () => void;
  onOpenSubscription?: (ctx: SubscriptionModalContext) => void;
  pendingJoinGroup?: { chatId: string; token: string } | null;
  onClearPendingJoinGroup?: () => void;
}

export const MessagesScreen: React.FC<MessagesScreenProps> = ({
  initialChatId = null,
  onCloseChat,
  onChatOpenChange,
  onOpenSellerProfile,
  onOpenMessagingSettings,
  onOpenSubscription,
  pendingJoinGroup = null,
  onClearPendingJoinGroup
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const { t, language } = useLanguage();
  const { isOnline, checking: checkingNetwork, recheck: recheckNetwork } = useNetworkStatus();
  const { isWideScreen } = useViewportMode();
  const [chatsLoadError, setChatsLoadError] = useState<string | null>(null);

  // Top Tabs: Discussion | Groupe | Chaînes | Appels
  const [activeTab, setActiveTab] = useState<'discussions' | 'groupes' | 'chaines' | 'appels'>('discussions');

  // Call history list
  const [callHistory, setCallHistory] = useState<CallHistoryItem[]>([]);

  // Search filter
  const [searchQuery, setSearchQuery] = useState('');

  // Chats list
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [activeChatId, setActiveChatIdState] = useState<string | null>(initialChatId);
  const [activeChat, setActiveChat] = useState<ChatItem | null>(null);
  const [activeChatOtherUser, setActiveChatOtherUser] = useState<UserProfile | null>(null);

  // Synchronized activeChatId setter that notifies parent to hide BottomNav
  const activeChatIdRef = useRef<string | null>(initialChatId);
  const setActiveChatId = (id: string | null) => {
    activeChatIdRef.current = id;
    setActiveChatIdState(id);
    if (onChatOpenChange) {
      onChatOpenChange(id);
    }
  };

  // Messages list in active chat
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [replyMessage, setReplyMessage] = useState<MessageItem | null>(null);
  const [activeMessageAction, setActiveMessageAction] = useState<string | null>(null);

  // Statuses (9:16 vertical rectangles)
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [selectedStatusIndex, setSelectedStatusIndex] = useState<number | null>(null);
  const [showStatusCreator, setShowStatusCreator] = useState(false);

  // Modals
  const [showAddContact, setShowAddContact] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [showVendorAi, setShowVendorAi] = useState(false);
  const [previewPhotoUser, setPreviewPhotoUser] = useState<any | null>(null);
  const [showNewCallModal, setShowNewCallModal] = useState(false);
  const [allRegisteredUsers, setAllRegisteredUsers] = useState<UserProfile[]>([]);
  const [loadingRegisteredUsers, setLoadingRegisteredUsers] = useState(false);
  const [callModalData, setCallModalData] = useState<{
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
    isIncoming?: boolean;
    isGroupCall?: boolean;
    groupName?: string;
    invitedParticipants?: string[];
    firebaseWriteStatus?: {
      success?: boolean;
      error?: string;
      receiverId?: string;
      callId?: string;
    };
  }>({ isOpen: false, type: 'audio', user: null });

  // Offline Cache + Live User Profiles + Outbox + Media Viewer + Group Calls + Toast/Confirm
  const [usersMap, setUsersMap] = useState<Record<string, UserProfile>>(() => loadUsersCache());
  const usersMapRef = useRef<Record<string, UserProfile>>(usersMap);
  useEffect(() => {
    usersMapRef.current = usersMap;
  }, [usersMap]);

  const [brokenAvatarKeys, setBrokenAvatarKeys] = useState<Record<string, boolean>>({});
  const [offlineAvatarMap, setOfflineAvatarMap] = useState<Record<string, string>>({});
  const requestedAvatarCacheRef = useRef<Set<string>>(new Set());

  const resolveAvatarSrc = (u?: Partial<UserProfile> | any | null, rawDirect?: string | null): string => {
    const candidateDirect = typeof rawDirect === 'string' ? rawDirect.trim() : '';
    const rawUrl = typeof u?.photoURL === 'string' ? u.photoURL.trim() : '';
    const rawB64 = typeof u?.photoBase64 === 'string' ? u.photoBase64.trim() : '';
    const rawKey = String(u?.profileImageKey || u?.photoKey || '').trim();

    const resolved =
      (candidateDirect && (candidateDirect.startsWith('http') || candidateDirect.startsWith('data:')) ? candidateDirect : '') ||
      (rawUrl && (rawUrl.startsWith('http') || rawUrl.startsWith('data:')) ? rawUrl : '') ||
      rawB64 ||
      (rawKey ? getWorkerMediaUrl(rawKey, currentUser?.uid) || '' : '') ||
      (candidateDirect ? getWorkerMediaUrl(candidateDirect, currentUser?.uid) || '' : '') ||
      (rawUrl ? getWorkerMediaUrl(rawUrl, currentUser?.uid) || '' : '');

    if (!resolved) return '';
    return offlineAvatarMap[resolved] || resolved;
  };

  useEffect(() => {
    const urlsToHydrate = new Set<string>();
    Object.values(usersMap).forEach((u) => {
      const url = resolveAvatarSrc(u);
      if (url && url.startsWith('http')) urlsToHydrate.add(url);
    });
    chats.forEach((c) => {
      if (c.photoUrl) {
        const u = resolveAvatarSrc(null, c.photoUrl);
        if (u && u.startsWith('http')) urlsToHydrate.add(u);
      }
      if (c.otherUser) {
        const u = resolveAvatarSrc(c.otherUser);
        if (u && u.startsWith('http')) urlsToHydrate.add(u);
      }
    });

    const urls = Array.from(urlsToHydrate).slice(0, 45);
    urls.forEach((url) => {
      if (isOnline && !requestedAvatarCacheRef.current.has(url)) {
        requestedAvatarCacheRef.current.add(url);
        void cacheRemoteMediaForOffline(url);
      }
      if (!offlineAvatarMap[url]) {
        void getOfflineCachedMediaUrl(url).then((cachedObjUrl) => {
          if (cachedObjUrl && cachedObjUrl !== url) {
            setOfflineAvatarMap((prev) => (prev[url] ? prev : { ...prev, [url]: cachedObjUrl }));
          }
        });
      }
    });
  }, [chats, usersMap, isOnline]);

  const [outboxItems, setOutboxItems] = useState<OutboxQueuedItem[]>([]);
  const [outboxObjectUrls, setOutboxObjectUrls] = useState<Record<string, string>>({});
  const isFlushingOutboxRef = useRef<boolean>(false);

  const [mediaViewerState, setMediaViewerState] = useState<{
    images: ViewerImageItem[];
    initialIndex: number;
  } | null>(null);
  const [forwardMessageModal, setForwardMessageModal] = useState<MessageItem | null>(null);
  const [activeGroupCall, setActiveGroupCall] = useState<ActiveCallData | null>(null);
  const [msgToast, setMsgToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const showMsgToast = (text: string, type: 'ok' | 'err' = 'ok') => {
    setMsgToast({ type, text });
    setTimeout(() => setMsgToast(null), 2800);
  };
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  // Contact specific 3-dots menu & Bottom sheets
  const [showContactMenu, setShowContactMenu] = useState(false);
  const [selectedChannelForSheet, setSelectedChannelForSheet] = useState<ChannelItem | null>(null);
  const [selectedGroupForSheet, setSelectedGroupForSheet] = useState<ChatItem | null>(null);
  const [showContactLangPicker, setShowContactLangPicker] = useState(false);
  const [targetContactLang, setTargetContactLang] = useState<string>('');
  const [selectedReactionMsg, setSelectedReactionMsg] = useState<MessageItem | null>(null);
  const [modalSwipeY, setModalSwipeY] = useState(0);
  const modalSwipeStartYRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<any>(null);
  const longPressStartPointRef = useRef<{ x: number; y: number } | null>(null);
  const typingThrottleRef = useRef<{ chatId: string; mode: string; ts: number } | null>(null);
  const typingClearTimeoutRef = useRef<any>(null);

  const handleLongPressStart = (msgId: string, clientX: number, clientY: number) => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressStartPointRef.current = { x: clientX, y: clientY };
    longPressTimerRef.current = setTimeout(() => {
      longPressStartPointRef.current = null;
      setModalSwipeY(0);
      setActiveMessageAction(msgId);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(40); } catch {}
      }
    }, 500);
  };

  const handleLongPressMove = (clientX: number, clientY: number) => {
    const start = longPressStartPointRef.current;
    if (!start || !longPressTimerRef.current) return;
    if (Math.abs(clientX - start.x) > 10 || Math.abs(clientY - start.y) > 10) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
      longPressStartPointRef.current = null;
    }
  };

  const handleLongPressEnd = () => {
    longPressStartPointRef.current = null;
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Live Messaging Settings state (synced via MESSAGING_SETTINGS_EVENT + storage)
  const [msgSettings, setMsgSettings] = useState<MessagingSettingsState>(() => getMessagingSettings());
  const [localWallpaperUrl, setLocalWallpaperUrl] = useState<string | null>(null);
  const [manuallyDownloadedIds, setManuallyDownloadedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const refreshSettings = () => {
      const latest = getMessagingSettings();
      setMsgSettings(latest);
      setPasscodePin(latest.passcodePin || localStorage.getItem('audis_msg_passcode_pin') || '1234');
      if (latest.passcodeEnabled) {
        setIsPasscodeLocked((prev) => prev);
      } else {
        setIsPasscodeLocked(false);
      }
    };
    window.addEventListener(MESSAGING_SETTINGS_EVENT, refreshSettings as EventListener);
    window.addEventListener('storage', refreshSettings);
    return () => {
      window.removeEventListener(MESSAGING_SETTINGS_EVENT, refreshSettings as EventListener);
      window.removeEventListener('storage', refreshSettings);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!msgSettings.globalWallpaper) {
      setLocalWallpaperUrl(null);
      return;
    }
    getLocalChatWallpaperUrl().then((url) => {
      if (active) {
        setLocalWallpaperUrl(
          url || (msgSettings.globalWallpaper.startsWith('http') ? msgSettings.globalWallpaper : null)
        );
      }
    });
    return () => {
      active = false;
    };
  }, [msgSettings.globalWallpaper, activeChatId]);

  // Security Lock state
  const [isPasscodeLocked, setIsPasscodeLocked] = useState<boolean>(() => {
    const latest = getMessagingSettings();
    return Boolean(latest.passcodeEnabled || localStorage.getItem('audis_msg_passcode_enabled') === 'true');
  });
  const [passcodePin, setPasscodePin] = useState<string>(() => {
    const latest = getMessagingSettings();
    return latest.passcodePin || localStorage.getItem('audis_msg_passcode_pin') || '1234';
  });

  // Sync Firestore PIN/lock state when user profile loads
  useEffect(() => {
    if (!userProfile) return;
    if (userProfile.msgPasscodePin && !localStorage.getItem('audis_msg_passcode_pin')) {
      setPasscodePin(userProfile.msgPasscodePin);
    }
  }, [userProfile]);

  // Audio Recording with 3 mandatory filters
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [sendingAudio, setSendingAudio] = useState(false);
  const [audioSendError, setAudioSendError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimerRef = useRef<any>(null);
  const recordingStartMsRef = useRef<number>(0);
  const recordingMimeRef = useRef<string>('');

  // Attachments & V3 Messaging Features (GIF, 100-Shape Video, View Once, Swipe Reply, In-App File Reader)
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [pendingPreviewUpload, setPendingPreviewUpload] = useState<{
    file: File;
    mediaKind: 'image' | 'video' | 'file';
    isGif: boolean;
  } | null>(null);
  const [showShapeRecorder, setShowShapeRecorder] = useState(false);
  const [shapePlayerState, setShapePlayerState] = useState<{
    url: string;
    shapeId: string;
    senderName?: string;
    fileName?: string;
  } | null>(null);
  const [viewOnceViewerState, setViewOnceViewerState] = useState<{
    msg: MessageItem;
    url: string;
    mediaType: 'image' | 'video';
  } | null>(null);
  const [docViewerState, setDocViewerState] = useState<{
    url: string;
    fileName: string;
    fileSize?: number;
    fileMime?: string;
  } | null>(null);

  // Swipe right to reply state
  const [swipeReplyState, setSwipeReplyState] = useState<{ msgId: string; dx: number } | null>(null);
  const swipeStartRef = useRef<{
    msgId: string;
    x: number;
    y: number;
    active: boolean;
    lockedScroll: boolean;
    triggeredVibrate: boolean;
  } | null>(null);

  // Quick replies popup state
  const [showQuickReplies, setShowQuickReplies] = useState(false);

  // AUDIS.AI states (thinking mirror effect, 800ms sub-status, daily quota & subscription)
  const [aiThinking, setAiThinking] = useState(false);
  const [aiSubStepIndex, setAiSubStepIndex] = useState(0);
  const [aiDotsIndex, setAiDotsIndex] = useState(1);
  const [aiSubscription, setAiSubscription] = useState<SubscriptionRecord | null>(null);
  const [aiQuota, setAiQuota] = useState<QuotaStatus>(() => getUserQuotaStatus('guest', false));
  const [aiLimitReached, setAiLimitReached] = useState(false);
  const [dismissedOfflineSummaryIds, setDismissedOfflineSummaryIds] = useState<string[]>([]);

  const isPaidAiActive = hasActiveAiSubscription(userProfile, aiSubscription);

  useEffect(() => {
    if (!currentUser?.uid) {
      setAiSubscription(null);
      const q = getUserQuotaStatus('guest', false);
      setAiQuota(q);
      setAiLimitReached(q.isReached);
      return;
    }
    const unsubSub = subscribeToUserSubscription(currentUser.uid, (sub) => {
      setAiSubscription(sub);
    });
    return () => unsubSub();
  }, [currentUser?.uid]);

  useEffect(() => {
    const q = getUserQuotaStatus(currentUser?.uid || 'guest', isPaidAiActive);
    setAiQuota(q);
    setAiLimitReached(!isPaidAiActive && q.isReached);
  }, [currentUser?.uid, isPaidAiActive, activeChatId]);

  useEffect(() => {
    if (!aiThinking) {
      setAiSubStepIndex(0);
      setAiDotsIndex(1);
      return;
    }
    const stepTimer = setInterval(() => {
      setAiSubStepIndex((prev) => (prev + 1) % 3);
    }, 800);
    const dotTimer = setInterval(() => {
      setAiDotsIndex((prev) => (prev % 3) + 1);
    }, 360);
    return () => {
      clearInterval(stepTimer);
      clearInterval(dotTimer);
    };
  }, [aiThinking]);

  useEffect(() => {
    if (aiThinking && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiThinking]);

  // 1. Sync presence for current logged in user (respecting whoCanSeeOnline privacy)
  useEffect(() => {
    if (currentUser?.uid && msgSettings.whoCanSeeOnline !== 'nobody') {
      const cleanup = initUserPresence(currentUser.uid);
      return cleanup;
    }
  }, [currentUser?.uid, msgSettings.whoCanSeeOnline]);

  // 2. Sync initialChatId prop
  useEffect(() => {
    if (initialChatId) {
      setActiveChatId(initialChatId);
    }
  }, [initialChatId]);

  // Note: Incoming calls are listened globally in App.tsx across the entire application

  // Subscribe to real-time call history for current user
  useEffect(() => {
    if (!currentUser?.uid) {
      setCallHistory([]);
      return;
    }
    const unsubHistory = subscribeToUserCallHistory(currentUser.uid, (items) => {
      setCallHistory(items);
    });
    return () => unsubHistory();
  }, [currentUser?.uid]);

  // Reset per-user unread counter immediately when conversation is opened
  useEffect(() => {
    if (!activeChatId || !currentUser?.uid || activeChatId === 'audis_ai_chat') return;
    const chatDocRef = doc(db, 'chats', activeChatId);
    const resetPayload: Record<string, any> = {
      [`unreadCounts.${currentUser.uid}`]: 0
    };
    const foundChat = chats.find((c) => c.id === activeChatId);
    if (foundChat && foundChat.lastSenderId && foundChat.lastSenderId !== currentUser.uid) {
      resetPayload.unreadCount = 0;
    }
    updateDoc(chatDocRef, resetPayload).catch(() => {});
  }, [activeChatId, currentUser?.uid]);

  // Mark unread messages as read in real-time when conversation is opened or new incoming messages arrive
  useEffect(() => {
    if (!activeChatId || !currentUser?.uid || activeChatId === 'audis_ai_chat') return;
    let hasNewlyRead = false;
    const allowReadReceipts = msgSettings.readReceiptsEnabled !== false;
    for (const msg of messages) {
      if (msg.localPending) continue;
      const needsRead = allowReadReceipts && (!msg.read || (msg as any).isRead === false);
      const needsDelivered = !msg.delivered;
      if (msg.senderId !== currentUser.uid && (needsRead || needsDelivered)) {
        hasNewlyRead = true;
        const patch: Record<string, any> = { delivered: true };
        if (allowReadReceipts) {
          patch.read = true;
          patch.isRead = true;
        }
        updateDoc(doc(db, 'chats', activeChatId, 'messages', msg.id), patch).catch(() => {});
      }
    }
    if (hasNewlyRead) {
      updateDoc(doc(db, 'chats', activeChatId), {
        [`unreadCounts.${currentUser.uid}`]: 0,
        unreadCount: 0
      }).catch(() => {});
    }
  }, [activeChatId, messages, currentUser?.uid, msgSettings.readReceiptsEnabled]);

  const launchOutgoingCallSession = (
    callerUser: { uid: string; displayName: string; photoURL: string },
    targetUser: UserProfile,
    realReceiverUid: string,
    type: 'audio' | 'video',
    presetCallId: string,
    deterministicRoom: string,
    acquiredStream: MediaStream,
    chatId?: string
  ) => {
    setCallModalData({
      isOpen: true,
      type,
      user: targetUser,
      callId: presetCallId,
      channelName: deterministicRoom,
      preAcquiredStream: acquiredStream,
      initialPermissionError: null,
      isIncoming: false,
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
      chatId,
      presetCallId,
      onFirebaseWriteStatus: (status) => {
        setCallModalData((prev) => ({
          ...prev,
          firebaseWriteStatus: status
        }));
      }
    }).then((res) => {
      if (res.isBusy) {
        acquiredStream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        showMsgToast('Ce correspondant est actuellement déjà en appel (Occupé).', 'err');
        setCallModalData({ isOpen: false, type: 'audio', user: null });
        return;
      }
      setCallModalData((prev) => ({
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
      }));
    }).catch(async (err) => {
      console.error('Call background setup error:', err);
      const online = await checkRealInternetConnection(2500, true);
      setCallModalData((prev) => ({
        ...prev,
        firebaseWriteStatus: {
          success: false,
          error: !online || isLikelyNetworkError(err) ? OFFLINE_ERROR_MESSAGE : (err?.message || 'Impossible de joindre le correspondant'),
          receiverId: realReceiverUid,
          callId: presetCallId
        }
      }));
    });
  };

  // Start or Join Group Call (Shared Room across all group members, preserves 1-to-1 Cloudflare flow!)
  const handleStartGroupCall = async (type: 'audio' | 'video', joinExisting?: ActiveCallData | null) => {
    if (!currentUser || !activeChat || !activeChatId) {
      openAuthModal('Connectez-vous pour passer un appel de groupe');
      return;
    }

    const callerUser = {
      uid: currentUser.uid,
      displayName: userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
      photoURL: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || ''
    };
    const groupTarget = {
      id: activeChatId,
      uid: activeChatId,
      displayName: activeChat.name || 'Groupe AUDIS',
      photoURL: activeChat.photoUrl || ''
    };

    try {
      const stream = await requestCallMediaOnUserAction(type === 'video');
      if (joinExisting) {
        await joinGroupCallSession(joinExisting.id, currentUser.uid).catch(() => {});
        setCallModalData({
          isOpen: true,
          type: joinExisting.type === 'video' ? 'video' : 'audio',
          user: groupTarget,
          callId: joinExisting.id,
          channelName: joinExisting.channelName,
          meetingId: joinExisting.meetingId,
          preAcquiredStream: stream,
          isIncoming: false,
          isGroupCall: true,
          groupName: activeChat.name || 'Groupe AUDIS',
          invitedParticipants: activeChat.participants || []
        });
        return;
      }

      const presetCallId = `gcall_${activeChatId}_${Date.now()}`;
      setCallModalData({
        isOpen: true,
        type,
        user: groupTarget,
        callId: presetCallId,
        channelName: `call_group_${activeChatId}`,
        preAcquiredStream: stream,
        isIncoming: false,
        isGroupCall: true,
        groupName: activeChat.name || 'Groupe AUDIS',
        invitedParticipants: activeChat.participants || []
      });

      createGroupCallSession({
        chatId: activeChatId,
        groupName: activeChat.name || 'Groupe AUDIS',
        caller: callerUser,
        memberUids: activeChat.participants || [],
        type
      })
        .then((res) => {
          setCallModalData((prev) => ({
            ...prev,
            callId: res.callId,
            channelName: res.channelName,
            meetingId: res.meetingId,
            initialToken: res.token,
            initialTokenFetchedAt: res.tokenFetchedAt,
            firebaseWriteStatus: {
              success: true,
              receiverId: activeChatId,
              callId: res.callId
            }
          }));
        })
        .catch(async (err) => {
          const online = await checkRealInternetConnection(2500, true);
          showMsgToast(!online || isLikelyNetworkError(err) ? OFFLINE_ERROR_MESSAGE : (err?.message || "Impossible de démarrer l'appel de groupe"), 'err');
        });
    } catch {
      showMsgToast('Permission refusée, clique à nouveau pour autoriser', 'err');
    }
  };

  // Real Call Session Launcher (Permission requested ONLY on APPELER click)
  const handleStartCall = async (type: 'audio' | 'video') => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour passer un appel AUDIS');
      return;
    }

    if (activeChat?.type === 'group') {
      await handleStartGroupCall(type, activeGroupCall && activeGroupCall.status !== 'ended' ? activeGroupCall : null);
      return;
    }

    // 1. Determine caller
    const callerUser = {
      uid: currentUser.uid,
      displayName: userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
      photoURL: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || ''
    };

    // 2. Determine target recipient with robust fallbacks
    let realReceiverUid = 
      (activeChatOtherUser?.uid && activeChatOtherUser.uid !== callerUser.uid ? activeChatOtherUser.uid : null) || 
      (activeChatOtherUser?.id && activeChatOtherUser.id !== callerUser.uid ? activeChatOtherUser.id : null) || 
      activeChat?.participants?.find((p: string) => p !== callerUser.uid && p !== 'audis_ai' && p !== 'audis_official');

    if (!realReceiverUid && activeChat?.id) {
      if (activeChat.id.startsWith('chat_')) {
        const parts = activeChat.id.replace('chat_', '').split('_');
        const found = parts.find((p: string) => p !== callerUser.uid);
        if (found) realReceiverUid = found;
      } else if (activeChat.id.includes('_')) {
        const parts = activeChat.id.split('_');
        const found = parts.find((p: string) => p && p !== callerUser.uid);
        if (found) realReceiverUid = found;
      }
    }
    if (!realReceiverUid && activeChat?.id && activeChat.id !== callerUser.uid && !activeChat.id.includes('_')) {
      realReceiverUid = activeChat.id;
    }

    if (!realReceiverUid || realReceiverUid === 'audis_ai' || realReceiverUid === 'audis_official') {
      showMsgToast("Impossible de lancer un appel avec l'assistant IA.", 'err');
      return;
    }

    if (realReceiverUid === callerUser.uid) {
      showMsgToast("Impossible de vous appeler vous-même.", 'err');
      return;
    }

    const resolvedTargetName =
      activeChatOtherUser?.displayName ||
      (activeChatOtherUser as any)?.name ||
      'Correspondant AUDIS';

    const targetUser: UserProfile = {
      ...(activeChatOtherUser || {}),
      id: realReceiverUid,
      uid: realReceiverUid,
      displayName: resolvedTargetName,
      photoURL: activeChatOtherUser?.photoURL || activeChatOtherUser?.photoBase64 || activeChat?.photoUrl || '',
      email: activeChatOtherUser?.email || '',
      accountType: (activeChatOtherUser as any)?.accountType || 'particulier',
      isOnline: true,
      createdAt: new Date().toISOString()
    } as unknown as UserProfile;

    // 3. Request mic + camera permission strictly INSIDE this APPELER user click
    const presetCallId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const deterministicRoom = getMeetingIdForCall(callerUser.uid, realReceiverUid);

    try {
      const stream = await requestCallMediaOnUserAction(type === 'video');
      launchOutgoingCallSession(callerUser, targetUser, realReceiverUid, type, presetCallId, deterministicRoom, stream, activeChatId || undefined);
    } catch {
      const permErrMsg = 'Permission refusée, clique à nouveau pour autoriser';
      setCallModalData({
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
            launchOutgoingCallSession(callerUser, targetUser, realReceiverUid, type, presetCallId, deterministicRoom, retryStream, activeChatId || undefined);
            return { granted: true, stream: retryStream };
          } catch {
            return { granted: false, error: permErrMsg };
          }
        },
        isIncoming: false,
        firebaseWriteStatus: {
          success: false,
          receiverId: realReceiverUid,
          callId: presetCallId
        }
      });
    }
  };

  // Redial or call any user from call history or contact picker (Permission requested ONLY on click)
  const handleStartCallWithUser = async (user: any, type: 'audio' | 'video') => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour passer un appel AUDIS');
      return;
    }

    const callerUser = {
      uid: currentUser.uid,
      displayName: userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
      photoURL: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || ''
    };

    const realReceiverUid = user.uid || user.id || '';
    if (!realReceiverUid) {
      showMsgToast("Identifiant de l'utilisateur introuvable.", 'err');
      return;
    }
    if (realReceiverUid === callerUser.uid) {
      showMsgToast("Impossible de vous appeler vous-même.", 'err');
      return;
    }

    const targetUser: UserProfile = {
      ...user,
      id: realReceiverUid,
      uid: realReceiverUid,
      displayName: user.displayName || user.name || 'Correspondant AUDIS',
      photoURL: user.photoURL || user.photoBase64 || user.photoUrl || '',
      email: user.email || '',
      accountType: user.accountType || 'particulier',
      isOnline: true,
      createdAt: new Date().toISOString()
    } as unknown as UserProfile;

    const presetCallId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const deterministicRoom = getMeetingIdForCall(callerUser.uid, realReceiverUid);

    try {
      const stream = await requestCallMediaOnUserAction(type === 'video');
      launchOutgoingCallSession(callerUser, targetUser, realReceiverUid, type, presetCallId, deterministicRoom, stream);
    } catch {
      const permErrMsg = 'Permission refusée, clique à nouveau pour autoriser';
      setCallModalData({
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
            launchOutgoingCallSession(callerUser, targetUser, realReceiverUid, type, presetCallId, deterministicRoom, retryStream);
            return { granted: true, stream: retryStream };
          } catch {
            return { granted: false, error: permErrMsg };
          }
        },
        isIncoming: false,
        firebaseWriteStatus: {
          success: false,
          receiverId: realReceiverUid,
          callId: presetCallId
        }
      });
    }
  };

  // 3. Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeChatId]);

  // 4. Load 24h statuses strictly from Official Worker /api/status/list (grouped by owner -> slides)
  const refreshStatuses = React.useCallback(async () => {
    if (!currentUser?.uid) {
      setStatuses([]);
      return;
    }
    const contactOwnerIds = Array.from(
      new Set([
        currentUser.uid,
        ...chats
          .map((c) => c.otherUser?.id || c.participants?.find((p) => p !== currentUser.uid))
          .filter((id): id is string => Boolean(id && id !== 'audis_ai' && id !== 'audis_official'))
      ])
    );

    const online = await checkRealInternetConnection(3000);
    if (!online) {
      return;
    }

    try {
      const workerStatuses = await getStatusList(currentUser.uid, contactOwnerIds);
      const groupedByOwner = new Map<string, StatusItem>();

      for (const ws of workerStatuses) {
        if (isStatusExpired(ws.createdAt)) continue;
        const ownerKey = ws.ownerId || ws.userId;
        if (!ownerKey) continue;

        const slideUrl = ws.url || ws.mediaUrl || getWorkerMediaUrl(ws.r2Key || ws.mediaKey, currentUser.uid);
        const slideItem = {
          id: ws.mediaId || ws.id,
          type: ws.type,
          mediaUrl: slideUrl,
          mediaKey: ws.mediaKey || ws.r2Key,
          r2Key: ws.r2Key || ws.mediaKey,
          mediaId: ws.mediaId || ws.id,
          caption: ws.caption,
          createdAt: ws.createdAt
        };

        const existing = groupedByOwner.get(ownerKey);
        if (existing) {
          existing.slides = [...(existing.slides || []), slideItem];
        } else {
          groupedByOwner.set(ownerKey, {
            ...ws,
            url: slideUrl,
            mediaUrl: slideUrl,
            slides: [slideItem]
          });
        }
      }

      const items = Array.from(groupedByOwner.values());
      items.sort((a, b) => {
        const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return tB - tA;
      });
      setStatuses(items);
    } catch (err: any) {
      console.warn('Worker statuses load note:', err?.message || err);
    }
  }, [currentUser?.uid, chats.length]);

  useEffect(() => {
    refreshStatuses();
  }, [refreshStatuses]);

  // 5. Default conversations: AUDIS.AI + Groupe Officiel AUDIS (real Firestore group)
  const defaultChats: ChatItem[] = [
    {
      id: 'audis_ai_chat',
      type: 'ai',
      isAi: true,
      participants: currentUser ? [currentUser.uid, 'audis_ai'] : ['audis_ai'],
      name: 'AUDIS.AI',
      description: 'Assistant Intelligent Officiel AUDIS - Conseils ventes, produits & assistance 24/7',
      lastMessage: 'Bonjour ! Je suis AUDIS.AI. Posez-moi vos questions sur vos ventes, produits ou services.',
      lastSenderId: 'audis_ai',
      photoUrl: '',
      unreadCount: 0
    },
    {
      id: 'audis_official_group',
      type: 'group',
      isOfficialGroup: true,
      participants: currentUser ? [currentUser.uid] : [],
      name: 'AUDIS Officiel',
      description: 'Groupe officiel de la communauté AUDIS • Annonces, entraide et échanges libres.',
      lastMessage: 'Bienvenue dans le groupe officiel AUDIS Officiel !',
      lastSenderId: 'audis_official',
      photoUrl: '/logo-audis-transparent.png',
      onlyAdminsCanPost: false,
      onlyAdminsCanEditInfo: true,
      unreadCount: 0
    }
  ];

  // Auto-ensure official group "AUDIS Officiel" exists and auto-join current user
  useEffect(() => {
    if (!currentUser?.uid) return;
    const officialRef = doc(db, 'chats', 'audis_official_group');
    getDoc(officialRef)
      .then(async (snap) => {
        const isPrimaryAdmin = currentUser.email === 'jokajoko141@gmail.com';
        if (!snap.exists()) {
          await setDoc(officialRef, {
            id: 'audis_official_group',
            type: 'group',
            isOfficialGroup: true,
            name: 'AUDIS Officiel',
            description: 'Groupe officiel de la communauté AUDIS • Annonces, entraide et échanges libres.',
            photoUrl: '/logo-audis-transparent.png',
            participants: [currentUser.uid],
            groupAdmins: isPrimaryAdmin ? [currentUser.uid] : [],
            admins: isPrimaryAdmin ? [currentUser.uid] : [],
            groupCreatedBy: currentUser.uid,
            onlyAdminsCanPost: false,
            onlyAdminsCanEditInfo: true,
            lastMessage: 'Bienvenue dans le groupe officiel AUDIS !',
            lastSenderId: 'audis_official',
            updatedAt: serverTimestamp()
          });
        } else {
          const data = snap.data();
          const parts: string[] = Array.isArray(data.participants) ? data.participants : [];
          const admins: string[] = Array.isArray(data.groupAdmins) ? data.groupAdmins : [];
          const updates: Record<string, any> = {};
          if (!parts.includes(currentUser.uid)) {
            updates.participants = arrayUnion(currentUser.uid);
          }
          if (isPrimaryAdmin && !admins.includes(currentUser.uid)) {
            updates.groupAdmins = arrayUnion(currentUser.uid);
            updates.admins = arrayUnion(currentUser.uid);
          }
          if (Object.keys(updates).length > 0) {
            await updateDoc(officialRef, updates).catch(() => {});
          }
        }
      })
      .catch(() => {});
  }, [currentUser?.uid, currentUser?.email]);

  // Handle #/join-group/:chatId?token=... invite link
  useEffect(() => {
    if (!pendingJoinGroup || !currentUser?.uid) return;
    const { chatId, token } = pendingJoinGroup;
    const joinViaInvite = async () => {
      try {
        const chatSnap = await getDoc(doc(db, 'chats', chatId));
        if (!chatSnap.exists()) {
          showMsgToast('Lien d’invitation invalide ou groupe introuvable.', 'err');
          return;
        }
        const data = chatSnap.data();
        if (data.inviteLinkEnabled === false || (data.inviteToken && token && data.inviteToken !== token)) {
          showMsgToast('Ce lien d’invitation a expiré ou a été réinitialisé.', 'err');
          return;
        }
        const parts: string[] = Array.isArray(data.participants) ? data.participants : [];
        if (parts.includes(currentUser.uid)) {
          setActiveChatId(chatId);
          setActiveTab('discussions');
          return;
        }
        const myName = userProfile?.displayName || currentUser.displayName || 'Un membre';
        const myPhoto = userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '';
        if (data.approveNewMembers) {
          await updateDoc(doc(db, 'chats', chatId), {
            pendingMemberIds: arrayUnion(currentUser.uid),
            pendingMemberProfiles: arrayUnion({
              uid: currentUser.uid,
              displayName: myName,
              photoURL: myPhoto,
              requestedAt: new Date().toISOString()
            })
          });
          showMsgToast("Demande d'adhésion envoyée aux administrateurs.");
        } else {
          await updateDoc(doc(db, 'chats', chatId), {
            participants: arrayUnion(currentUser.uid),
            [`unreadCounts.${currentUser.uid}`]: 0
          });
          await addDoc(collection(db, 'chats', chatId, 'messages'), {
            chatId,
            senderId: currentUser.uid,
            senderName: myName,
            text: `${myName} a rejoint le groupe via le lien d'invitation.`,
            type: 'system',
            read: true,
            createdAt: serverTimestamp()
          });
          setActiveChatId(chatId);
          setActiveTab('discussions');
          showMsgToast(`Vous avez rejoint ${data.name || 'le groupe'} !`);
        }
      } catch (err) {
        console.warn('Join group invite note:', err);
        showMsgToast('Impossible de rejoindre ce groupe pour le moment.', 'err');
      } finally {
        if (onClearPendingJoinGroup) onClearPendingJoinGroup();
      }
    };
    void joinViaInvite();
  }, [pendingJoinGroup, currentUser?.uid]);

  const getChatActivityMs = (c: ChatItem): number => {
    const raw = c.updatedAt;
    let updatedMs = 0;
    if (raw) {
      if (typeof raw?.toMillis === 'function') {
        updatedMs = raw.toMillis();
      } else if (typeof raw?.seconds === 'number') {
        updatedMs = raw.seconds * 1000 + Math.floor((raw.nanoseconds || 0) / 1e6);
      } else if (typeof raw === 'number') {
        updatedMs = raw;
      } else if (typeof raw === 'string') {
        const parsed = Date.parse(raw);
        if (!Number.isNaN(parsed)) updatedMs = parsed;
      }
    }
    const directMs = typeof c.lastMessageAtMs === 'number' ? c.lastMessageAtMs : 0;
    const best = Math.max(updatedMs, directMs);
    if (best > 0) return best;
    return c.id === 'audis_ai_chat' ? 2 : 1;
  };

  const sortChatsWhatsApp = (list: ChatItem[], uid?: string): ChatItem[] => {
    return [...list].sort((a, b) => {
      if (uid) {
        const aPinned = a.isPinned?.[uid] ? 1 : 0;
        const bPinned = b.isPinned?.[uid] ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
      }
      return getChatActivityMs(b) - getChatActivityMs(a);
    });
  };

  const formatChatTimeLabel = (c: ChatItem): string => {
    const ms = getChatActivityMs(c);
    if (ms <= 10) return '';
    try {
      return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  // 6. Real-time Chats Subscription + Immediate Local Cache Hydration
  useEffect(() => {
    if (!currentUser) {
      setChats(defaultChats);
      return;
    }

    // Immediate offline/cached render before Firestore network syncs
    const cachedChats = loadChatsCache(currentUser.uid);
    if (cachedChats.length > 0) {
      const hydratedCached = [...defaultChats];
      for (const c of cachedChats) {
        if (!hydratedCached.some((d) => d.id === c.id)) {
          hydratedCached.push(c);
        } else if (c.id === 'audis_official_group' || c.id === 'audis_ai_chat') {
          const idx = hydratedCached.findIndex((d) => d.id === c.id);
          if (idx !== -1) hydratedCached[idx] = c;
        }
      }
      setChats(sortChatsWhatsApp(hydratedCached, currentUser.uid));
    }

    const chatsRef = collection(db, 'chats');
    const q = query(chatsRef, where('participants', 'array-contains', currentUser.uid));

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      setChatsLoadError(null);
      const userChats: ChatItem[] = [];
      const fetchedUsersBatch: Record<string, UserProfile> = {};

      for (const docSnap of snapshot.docs) {
        const data = docSnap.data({ serverTimestamps: 'estimate' });
        const participants = (data.participants || []) as string[];
        const chatType = data.type || 'direct';
        const otherUid = chatType === 'direct' ? participants.find((id) => id !== currentUser.uid) : undefined;

        let otherUser: UserProfile | undefined = otherUid ? usersMapRef.current[otherUid] : undefined;
        if (otherUid && otherUid !== 'audis_ai' && otherUid !== 'audis_official' && !otherUser) {
          try {
            const uSnap = await getDoc(doc(db, 'users', otherUid));
            if (uSnap.exists()) {
              otherUser = { id: uSnap.id, uid: uSnap.id, ...uSnap.data() } as unknown as UserProfile;
              fetchedUsersBatch[otherUid] = otherUser;
            }
          } catch (e) {
            console.warn('Other user fetch note:', e);
          }
        }

        const isDirectChat = chatType === 'direct' && !data.isAi && !data.isOfficial;
        const resolvedDirectName =
          otherUser?.displayName ||
          (otherUser as any)?.name ||
          (otherUid ? data.participantDetails?.[otherUid]?.displayName : '') ||
          undefined;

        const myUnreadRaw =
          typeof data.unreadCounts?.[currentUser.uid] === 'number'
            ? data.unreadCounts[currentUser.uid]
            : (data.lastSenderId && data.lastSenderId !== currentUser.uid ? (Number(data.unreadCount) || 0) : 0);

        userChats.push({
          id: docSnap.id,
          type: chatType,
          isOfficialGroup: Boolean(data.isOfficialGroup || docSnap.id === 'audis_official_group'),
          participants,
          name: isDirectChat ? resolvedDirectName : data.name,
          description: data.description,
          photoUrl: data.photoUrl,
          lastMessage: data.lastMessage || 'Nouvelle conversation',
          lastSenderId: data.lastSenderId,
          lastMessageType: data.lastMessageType,
          updatedAt: data.updatedAt,
          lastMessageAtMs: typeof data.lastMessageAtMs === 'number' ? data.lastMessageAtMs : undefined,
          unreadCount: activeChatIdRef.current === docSnap.id ? 0 : Math.max(0, myUnreadRaw),
          unreadCounts: data.unreadCounts || {},
          otherUser,
          orderId: data.orderId,
          liveId: data.liveId,
          orderContext: data.orderContext,
          isPinned: data.isPinned || {},
          labels: data.labels || {},
          customWallpaper: data.customWallpaper || {},
          customLanguages: data.customLanguages || {},
          aiAutoReplySummary: data.aiAutoReplySummary,
          groupAdmins: data.groupAdmins || data.admins || [],
          groupCreatedBy: data.groupCreatedBy || data.createdBy,
          onlyAdminsCanPost: Boolean(data.onlyAdminsCanPost),
          onlyAdminsCanEditInfo: Boolean(data.onlyAdminsCanEditInfo),
          onlyAdminsCanAddMembers: Boolean(data.onlyAdminsCanAddMembers),
          onlyAdminsCanStartCall: Boolean(data.onlyAdminsCanStartCall),
          approveNewMembers: Boolean(data.approveNewMembers),
          inviteLinkEnabled: data.inviteLinkEnabled !== false,
          inviteToken: data.inviteToken,
          ephemeralDuration: typeof data.ephemeralDuration === 'number' ? data.ephemeralDuration : 0,
          mutedBy: data.mutedBy || [],
          hideMemberNumbers: Boolean(data.hideMemberNumbers),
          pendingMemberIds: data.pendingMemberIds || [],
          pendingMemberProfiles: data.pendingMemberProfiles || [],
          typingStatus: data.typingStatus || {}
        });
      }

      if (Object.keys(fetchedUsersBatch).length > 0) {
        setUsersMap((prev) => {
          const next = { ...prev, ...fetchedUsersBatch };
          saveUsersCache(next);
          return next;
        });
      }

      // Replace default audis_official_group with real Firestore snapshot when present
      const combined = defaultChats.filter(
        (dc) => !userChats.some((uc) => uc.id === dc.id)
      );
      for (const uc of userChats) {
        if (!combined.some((c) => c.id === uc.id)) {
          combined.push(uc);
        }
      }

      // Preserve local timestamp for virtual audis_ai_chat if previously active and sort newest first
      setChats((prev) => {
        const merged = [...combined];
        const prevAi = prev.find((c) => c.id === 'audis_ai_chat');
        if (prevAi && prevAi.lastMessageAtMs) {
          const aiIdx = merged.findIndex((c) => c.id === 'audis_ai_chat');
          if (aiIdx !== -1) {
            merged[aiIdx] = {
              ...merged[aiIdx],
              lastMessage: prevAi.lastMessage,
              lastMessageAtMs: prevAi.lastMessageAtMs,
              updatedAt: prevAi.updatedAt
            };
          }
        }
        const sortedCombined = sortChatsWhatsApp(merged, currentUser.uid);
        saveChatsCache(currentUser.uid, sortedCombined);
        return sortedCombined;
      });
    }, async (err) => {
      const online = await checkRealInternetConnection(2500, true);
      if (!online || isLikelyNetworkError(err)) {
        setChatsLoadError(OFFLINE_ERROR_MESSAGE);
      }
    });

    return () => unsubscribe();
  }, [currentUser]);

  // Live real-time presence listeners on visible direct contacts + active group members
  useEffect(() => {
    if (!currentUser?.uid) return;
    const uidSet = new Set<string>();
    chats.forEach((c) => {
      if (c.type === 'direct' || !c.type) {
        const otherId = c.participants?.find((p) => p && p !== currentUser.uid && p !== 'audis_ai' && p !== 'audis_official');
        if (otherId) uidSet.add(otherId);
      }
    });
    if (activeChat?.type === 'group' && Array.isArray(activeChat.participants)) {
      activeChat.participants.slice(0, 25).forEach((p) => {
        if (p && p !== currentUser.uid) uidSet.add(p);
      });
    }
    const targetUids = Array.from(uidSet).slice(0, 35);
    if (targetUids.length === 0) return;

    const unsubs = targetUids.map((uid) =>
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (!snap.exists()) return;
          const profile = { id: snap.id, uid: snap.id, ...snap.data() } as UserProfile;
          setUsersMap((prev) => {
            const next = { ...prev, [uid]: profile };
            saveUsersCache({ [uid]: profile });
            return next;
          });
        },
        () => {}
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser?.uid, chats.length, activeChatId, activeChat?.participants?.length]);

  // Subscribe to active group call in active group chat
  useEffect(() => {
    if (!activeChatId || activeChat?.type !== 'group') {
      setActiveGroupCall(null);
      return;
    }
    const unsub = subscribeToActiveChatCall(activeChatId, (call) => {
      setActiveGroupCall(call);
    });
    return () => unsub();
  }, [activeChatId, activeChat?.type]);

  // 7. Active Chat Setup & Messages Subscription + Instant Cache
  useEffect(() => {
    if (!activeChatId) {
      setActiveChat(null);
      setActiveChatOtherUser(null);
      setMessages([]);
      return;
    }

    const currentFound = chats.find((c) => c.id === activeChatId);
    if (currentFound) {
      setActiveChat(currentFound);
      const otherUid = currentFound.type === 'direct' || !currentFound.type
        ? currentFound.participants?.find((p) => p !== currentUser?.uid)
        : undefined;
      setActiveChatOtherUser((otherUid && usersMapRef.current[otherUid]) || currentFound.otherUser || null);
    } else if (currentUser && activeChatId !== 'audis_ai_chat') {
      getDoc(doc(db, 'chats', activeChatId)).then(async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const participants = (data.participants || []) as string[];
        const otherUid = participants.find((id) => id !== currentUser.uid);
        let otherUser: UserProfile | undefined = otherUid ? usersMapRef.current[otherUid] : undefined;
        if (otherUid && !otherUser && data.type !== 'group') {
          const uSnap = await getDoc(doc(db, 'users', otherUid)).catch(() => null);
          if (uSnap && uSnap.exists()) {
            otherUser = { id: uSnap.id, uid: uSnap.id, ...uSnap.data() } as unknown as UserProfile;
          }
        }
        const loadedChat: ChatItem = {
          id: snap.id,
          type: data.type || 'direct',
          isOfficialGroup: Boolean(data.isOfficialGroup || snap.id === 'audis_official_group'),
          participants,
          name: data.type === 'group' ? data.name : (otherUser?.displayName || (otherUid ? data.participantDetails?.[otherUid]?.displayName : '') || data.name),
          description: data.description,
          photoUrl: data.photoUrl,
          lastMessage: data.lastMessage || '',
          lastSenderId: data.lastSenderId,
          updatedAt: data.updatedAt,
          unreadCount: 0,
          otherUser,
          orderId: data.orderId,
          liveId: data.liveId,
          orderContext: data.orderContext,
          groupAdmins: data.groupAdmins || data.admins || [],
          groupCreatedBy: data.groupCreatedBy || data.createdBy,
          onlyAdminsCanPost: Boolean(data.onlyAdminsCanPost),
          onlyAdminsCanEditInfo: Boolean(data.onlyAdminsCanEditInfo),
          onlyAdminsCanAddMembers: Boolean(data.onlyAdminsCanAddMembers),
          onlyAdminsCanStartCall: Boolean(data.onlyAdminsCanStartCall),
          approveNewMembers: Boolean(data.approveNewMembers),
          inviteLinkEnabled: data.inviteLinkEnabled !== false,
          inviteToken: data.inviteToken,
          ephemeralDuration: typeof data.ephemeralDuration === 'number' ? data.ephemeralDuration : 0,
          typingStatus: data.typingStatus || {}
        };
        setActiveChat(loadedChat);
        setActiveChatOtherUser(otherUser || null);
      }).catch(() => {});
    }

    // Special AI Chat handler
    if (activeChatId === 'audis_ai_chat') {
      const storedAi = localStorage.getItem('audis_ai_chat_history');
      if (storedAi) {
        try {
          setMessages(JSON.parse(storedAi));
        } catch {
          setMessages([]);
        }
      } else {
        setMessages([
          {
            id: 'ai_welcome',
            chatId: 'audis_ai_chat',
            senderId: 'audis_ai',
            senderName: 'AUDIS.AI',
            text: 'Bonjour ! Je suis AUDIS.AI, votre assistant pour vos ventes, achats et services. Posez-moi vos questions !',
            read: true,
            createdAt: new Date().toISOString()
          }
        ]);
      }
      return;
    }

    // Instant cached messages before Firestore snapshot completes
    const cachedMsgs = loadMessagesCache(activeChatId);
    if (cachedMsgs.length > 0) {
      setMessages(cachedMsgs);
    }

    // Real Chat / Group messages subscription
    const messagesRef = collection(db, 'chats', activeChatId, 'messages');
    const q = query(messagesRef, orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const loaded: MessageItem[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        if (currentUser && data.deletedFor?.includes(currentUser.uid)) {
          return;
        }
        loaded.push({ id: d.id, ...data } as MessageItem);
      });
      setMessages(loaded);
      saveMessagesCache(activeChatId, loaded);
    });

    return () => unsubscribe();
  }, [activeChatId, chats, currentUser]);

  // Keep activeChatOtherUser synced with live usersMap updates
  useEffect(() => {
    if (!activeChat || activeChat.type === 'group' || !currentUser?.uid) return;
    const otherUid = activeChat.participants?.find((p) => p !== currentUser.uid);
    if (otherUid && usersMap[otherUid]) {
      setActiveChatOtherUser(usersMap[otherUid]);
    }
  }, [usersMap, activeChat, currentUser?.uid]);

  const resolveTargetIds = () => {
    const chatType = activeChat?.type || 'direct';
    if (chatType === 'group') {
      return { toUserId: undefined, groupId: activeChatId || undefined, channelId: undefined };
    }
    if (chatType === 'channel' || chatType === 'official') {
      return { toUserId: undefined, groupId: undefined, channelId: activeChatId || undefined };
    }
    let directUid =
      activeChatOtherUser?.id ||
      activeChat?.participants?.find((uid) => uid && uid !== currentUser?.uid) ||
      '';
    if (!directUid && activeChatId && currentUser?.uid) {
      if (activeChatId.startsWith('chat_')) {
        const parts = activeChatId.replace(/^chat_/, '').split('_');
        directUid = parts.find((p) => p && p !== currentUser.uid) || '';
      } else if (activeChatId.includes('_')) {
        const parts = activeChatId.split('_');
        directUid = parts.find((p) => p && p !== currentUser.uid) || '';
      }
    }
    return {
      toUserId: directUid || undefined,
      groupId: undefined,
      channelId: undefined
    };
  };

  // Dynamic Typing / Recording presence helper
  const updateMyTypingStatus = (mode: 'typing' | 'recording' | null) => {
    if (!activeChatId || !currentUser?.uid || activeChatId === 'audis_ai_chat') return;
    if (activeChat?.type === 'channel' || activeChat?.isOfficial) return;

    if (typingClearTimeoutRef.current) {
      clearTimeout(typingClearTimeoutRef.current);
      typingClearTimeoutRef.current = null;
    }

    const now = Date.now();
    if (mode) {
      const prev = typingThrottleRef.current;
      if (prev && prev.chatId === activeChatId && prev.mode === mode && now - prev.ts < 2200) {
        typingClearTimeoutRef.current = setTimeout(() => updateMyTypingStatus(null), 4000);
        return;
      }
      typingThrottleRef.current = { chatId: activeChatId, mode, ts: now };
      const myName = userProfile?.displayName || currentUser.displayName || 'Membre';
      updateDoc(doc(db, 'chats', activeChatId), {
        [`typingStatus.${currentUser.uid}`]: {
          name: myName,
          mode,
          updatedAt: now
        }
      }).catch(() => {});
      typingClearTimeoutRef.current = setTimeout(() => updateMyTypingStatus(null), 4000);
    } else {
      typingThrottleRef.current = null;
      updateDoc(doc(db, 'chats', activeChatId), {
        [`typingStatus.${currentUser.uid}`]: deleteField()
      }).catch(() => {});
    }
  };

  useEffect(() => {
    const targetId = activeChatId;
    const uid = currentUser?.uid;
    return () => {
      if (typingClearTimeoutRef.current) {
        clearTimeout(typingClearTimeoutRef.current);
        typingClearTimeoutRef.current = null;
      }
      if (targetId && uid && targetId !== 'audis_ai_chat') {
        updateDoc(doc(db, 'chats', targetId), {
          [`typingStatus.${uid}`]: deleteField()
        }).catch(() => {});
      }
    };
  }, [activeChatId, currentUser?.uid]);

  const getTypingIndicatorForChat = (chatObj: ChatItem | null | undefined) => {
    if (!chatObj?.typingStatus || !currentUser?.uid) return null;
    const now = Date.now();
    const activeEntries = Object.entries(chatObj.typingStatus)
      .filter(([uid, entry]) => uid !== currentUser.uid && entry && (now - Number(entry.updatedAt || 0) < 7000))
      .map(([, entry]) => entry);

    if (activeEntries.length === 0) return null;
    const recordingEntries = activeEntries.filter((e) => e.mode === 'recording');
    const typingEntries = activeEntries.filter((e) => e.mode === 'typing');

    if (chatObj.type === 'group') {
      if (recordingEntries.length === 1) {
        return { mode: 'recording' as const, label: `${recordingEntries[0].name || 'Quelqu’un'} enregistre un vocal...` };
      }
      if (recordingEntries.length > 1) {
        return { mode: 'recording' as const, label: `${recordingEntries.length} personnes enregistrent un vocal...` };
      }
      if (typingEntries.length === 1) {
        return { mode: 'typing' as const, label: `${typingEntries[0].name || 'Quelqu’un'} est en train d'écrire...` };
      }
      return { mode: 'typing' as const, label: `${typingEntries.length} personnes sont en train d'écrire...` };
    }

    if (recordingEntries.length > 0) {
      return { mode: 'recording' as const, label: 'Un vocal arrive...' };
    }
    return { mode: 'typing' as const, label: 'Il te prépare quelque chose...' };
  };

  // Load outbox queue & hydrate IndexedDB blob previews
  const syncOutboxPreviewUrls = async (items: OutboxQueuedItem[]) => {
    const newUrls: Record<string, string> = {};
    for (const item of items) {
      if (item.hasBlob) {
        const u = await getOutboxObjectUrl(item.localId);
        if (u) newUrls[item.localId] = u;
      }
    }
    if (Object.keys(newUrls).length > 0) {
      setOutboxObjectUrls((prev) => ({ ...prev, ...newUrls }));
    }
  };

  const deliverSingleOutboxItem = async (item: OutboxQueuedItem) => {
    if (!currentUser || currentUser.uid !== item.senderId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const next = updateOutboxItem(currentUser.uid, item.localId, { status: 'pending', error: undefined });
      setOutboxItems(next);
      return;
    }

    setOutboxItems(updateOutboxItem(currentUser.uid, item.localId, { status: 'uploading', error: undefined }));

    try {
      let uploadedMeta: {
        fileUrl?: string;
        key?: string;
        r2Key?: string;
        mediaId?: string;
        kind?: string;
        size?: number;
      } = {};

      if (item.hasBlob) {
        const blob = await getOutboxBlob(item.localId);
        if (!blob) {
          throw new Error('Fichier local introuvable');
        }
        const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
        const { region, country } = resolveUserLocation(userProfile);
        const res = await uploadMediaToWorker({
          file: blob,
          userId: currentUser.uid,
          toUserId: item.targets.toUserId,
          groupId: item.targets.groupId,
          channelId: item.targets.channelId,
          kind: item.mediaKind || 'message-file',
          caption: item.text || '',
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          ownerAvatarKey: userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || '',
          fileName: item.fileName
        });
        uploadedMeta = {
          fileUrl: res.fileUrl,
          key: res.key,
          r2Key: res.r2Key,
          mediaId: res.mediaId,
          kind: res.kind,
          size: res.size
        };
      }

      const payload: any = {
        chatId: item.chatId,
        ownerId: currentUser.uid,
        toUserId: item.targets.toUserId || null,
        groupId: item.targets.groupId || null,
        channelId: item.targets.channelId || null,
        senderId: item.senderId,
        senderName: item.senderName,
        senderPhoto: item.senderPhoto,
        text: item.text,
        type: item.type || 'text',
        fileUrl: uploadedMeta.fileUrl || null,
        mediaKey: uploadedMeta.key || uploadedMeta.r2Key || null,
        r2Key: uploadedMeta.r2Key || uploadedMeta.key || null,
        mediaId: uploadedMeta.mediaId || null,
        kind: uploadedMeta.kind || item.mediaKind || null,
        fileName: item.fileName || null,
        fileSize: uploadedMeta.size || item.fileSize || null,
        fileMime: item.fileMime || null,
        isGif: Boolean(item.isGif),
        videoShape: item.videoShape || null,
        viewOnce: Boolean(item.viewOnce),
        ...(item.viewOnce ? { viewOnceOpenedBy: [], viewOnceExpiredBy: [], viewOnceExpired: false } : {}),
        audioDuration: item.audioDuration || null,
        replyTo: item.replyTo || null,
        read: false,
        isRead: false,
        delivered: false,
        createdAt: serverTimestamp(),
        ...(item.ephemeralDuration && item.ephemeralDuration > 0
          ? { ephemeralExpiresAt: Date.now() + item.ephemeralDuration * 1000 }
          : {})
      };

      await addDoc(collection(db, 'chats', item.chatId, 'messages'), payload);

      let chatParticipants: string[] = [];
      try {
        const cSnap = await getDoc(doc(db, 'chats', item.chatId));
        if (cSnap.exists()) {
          chatParticipants = (cSnap.data()?.participants as string[]) || [];
        }
      } catch {}
      const recipients = Array.from(
        new Set(
          [...chatParticipants, ...(item.targets.toUserId ? [item.targets.toUserId] : [])].filter(
            (uid) => uid && uid !== currentUser.uid
          )
        )
      );
      const fallbackOutboxLabel = item.viewOnce
        ? item.type === 'video'
          ? '👁️ Vidéo vue unique'
          : '👁️ Photo vue unique'
        : item.isGif
        ? 'GIF'
        : item.videoShape
        ? '🎬 Vidéo en forme'
        : item.type === 'audio'
        ? '🎤 Note vocale'
        : item.type === 'video'
        ? '🎬 Vidéo'
        : item.type === 'file'
        ? `📄 ${item.fileName || 'Fichier'}`
        : '📷 Photo';
      const sentAtMs = Date.now();
      const chatPatch: Record<string, any> = {
        lastMessage: item.text || fallbackOutboxLabel,
        lastSenderId: currentUser.uid,
        lastMessageType: item.type || 'text',
        updatedAt: serverTimestamp(),
        lastMessageAtMs: sentAtMs,
        [`unreadCounts.${currentUser.uid}`]: 0
      };
      recipients.forEach((uid) => {
        chatPatch[`unreadCounts.${uid}`] = increment(1);
      });
      await updateDoc(doc(db, 'chats', item.chatId), chatPatch).catch(() => {});
      if (recipients.length > 0) {
        const queuedChat = chats.find((c) => c.id === item.chatId);
        void sendFcmMessagePush({
          recipientUids: recipients,
          chatId: item.chatId,
          chatTitle: queuedChat?.name || undefined,
          isGroup: queuedChat?.type === 'group',
          senderId: currentUser.uid,
          senderName: item.senderName || 'Membre AUDIS',
          senderPhoto: item.senderPhoto || undefined,
          messagePreview: item.text || fallbackOutboxLabel,
          imageUrl:
            item.type === 'image' && !item.viewOnce && uploadedMeta.fileUrl
              ? uploadedMeta.fileUrl
              : undefined
        });
      }
      setChats((prev) =>
        sortChatsWhatsApp(
          prev.map((c) =>
            c.id === item.chatId
              ? { ...c, lastMessage: item.text || fallbackOutboxLabel, lastSenderId: currentUser.uid, lastMessageAtMs: sentAtMs, updatedAt: sentAtMs }
              : c
          ),
          currentUser.uid
        )
      );

      const remaining = await removeOutboxItem(currentUser.uid, item.localId);
      setOutboxItems(remaining);
    } catch (err: any) {
      const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      const updated = updateOutboxItem(currentUser.uid, item.localId, {
        status: isOfflineNow ? 'pending' : 'failed',
        error: err?.message || 'Erreur réseau'
      });
      setOutboxItems(updated);
    }
  };

  const flushOutboxQueue = async () => {
    if (!currentUser?.uid || isFlushingOutboxRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const queue = loadOutboxQueue(currentUser.uid).sort((a, b) => a.createdAtMs - b.createdAtMs);
    if (queue.length === 0) return;

    isFlushingOutboxRef.current = true;
    try {
      for (const item of queue) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        await deliverSingleOutboxItem(item);
      }
    } finally {
      isFlushingOutboxRef.current = false;
    }
  };

  useEffect(() => {
    if (!currentUser?.uid) {
      setOutboxItems([]);
      return;
    }
    const items = loadOutboxQueue(currentUser.uid);
    setOutboxItems(items);
    void syncOutboxPreviewUrls(items);
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void flushOutboxQueue();
    }

    const onOnline = () => {
      showMsgToast('Connexion rétablie — envoi des messages en attente...');
      void flushOutboxQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [currentUser?.uid]);

  const queueOfflineOutboxItem = async (
    item: Omit<OutboxQueuedItem, 'localId' | 'status' | 'createdAtMs'>,
    blob?: Blob | null
  ) => {
    if (!currentUser?.uid) return;
    const localId = `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (blob) {
      await putOutboxBlob(localId, blob);
      const previewUrl = await getOutboxObjectUrl(localId);
      if (previewUrl) {
        setOutboxObjectUrls((prev) => ({ ...prev, [localId]: previewUrl }));
      }
    }
    const fullItem: OutboxQueuedItem = {
      ...item,
      localId,
      hasBlob: Boolean(blob),
      status: 'pending',
      createdAtMs: Date.now()
    };
    const nextQueue = enqueueOutboxItem(currentUser.uid, fullItem);
    setOutboxItems(nextQueue);
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void deliverSingleOutboxItem(fullItem);
    }
  };

  // Handle Send Message
  const handleSendMessage = async (
    e?: React.FormEvent,
    customContent?: {
      type: any;
      fileUrl: string;
      mediaKey?: string;
      r2Key?: string;
      mediaId?: string;
      groupId?: string;
      channelId?: string;
      kind?: string;
      fileName?: string;
      fileSize?: number;
      fileMime?: string;
      isGif?: boolean;
      videoShape?: string;
      viewOnce?: boolean;
      captionText?: string;
      duration?: number;
    }
  ) => {
    if (e) e.preventDefault();
    if (!currentUser) {
      openAuthModal('Connectez-vous pour envoyer des messages sur AUDIS');
      return;
    }

    const textToSend = (customContent?.captionText !== undefined ? customContent.captionText : inputText).trim();
    if (!textToSend && !customContent) return;

    // Reset input & clear typing status
    if (customContent?.captionText === undefined) {
      setInputText('');
      if (messageInputRef.current) {
        messageInputRef.current.innerText = '';
      }
    }
    setShowQuickReplies(false);
    updateMyTypingStatus(null);
    const replyContext = replyMessage ? {
      id: replyMessage.id,
      senderName: replyMessage.senderName || 'Correspondant',
      text: replyMessage.text,
      type: replyMessage.type
    } : undefined;
    setReplyMessage(null);

    // AI Chat handling via AUDIS.AI Worker (https://groq.jokajoko141.workers.dev/)
    if (activeChatId === 'audis_ai_chat') {
      const currentQuotaCheck = getUserQuotaStatus(currentUser.uid, isPaidAiActive);
      if (!isPaidAiActive && (aiLimitReached || currentQuotaCheck.isReached)) {
        setAiLimitReached(true);
        setAiQuota(currentQuotaCheck);
        return;
      }

      const priorUserCount = messages.filter(
        (m) => m.senderId !== 'audis_ai' && m.id !== 'ai_welcome'
      ).length;
      const isFirstMessage = priorUserCount === 0;

      const resolvedAttachmentUrl = customContent?.fileUrl || (
        customContent?.r2Key || customContent?.mediaKey
          ? getWorkerMediaUrl(customContent.r2Key || customContent.mediaKey, currentUser.uid)
          : null
      );
      const imageUrl = customContent?.type === 'image' ? resolvedAttachmentUrl : null;
      const audioUrl = customContent?.type === 'audio' ? resolvedAttachmentUrl : null;

      const userMsg: MessageItem = {
        id: `user_${Date.now()}`,
        chatId: 'audis_ai_chat',
        senderId: currentUser.uid,
        senderName: userProfile?.displayName || currentUser.displayName || 'Vous',
        text: textToSend || (imageUrl ? 'Photo envoyée' : audioUrl ? 'Note vocale envoyée' : ''),
        type: customContent?.type || 'text',
        fileUrl: customContent?.fileUrl,
        mediaKey: customContent?.mediaKey,
        r2Key: customContent?.r2Key,
        audioDuration: customContent?.duration,
        replyTo: replyContext,
        read: true,
        createdAt: new Date().toISOString()
      };

      const updated = [...messages, userMsg];
      setMessages(updated);
      localStorage.setItem('audis_ai_chat_history', JSON.stringify(updated));
      setAiThinking(true);

      try {
        const aiResult = await sendAudisAiMessage({
          userId: currentUser.uid,
          userMessage: textToSend,
          userName: userProfile?.displayName || currentUser.displayName || 'Membre',
          imageUrl,
          audioUrl,
          isFirstMessage,
          isPaidUnlimited: isPaidAiActive,
          conversationHistory: messages
            .filter((m) => m.id !== 'ai_welcome')
            .slice(-10)
            .map((m) => ({
              sender: m.senderId === 'audis_ai' ? 'ai' : 'user',
              text: m.text
            }))
        });

        setAiThinking(false);

        const refreshedQuota = getUserQuotaStatus(currentUser.uid, isPaidAiActive);
        setAiQuota(refreshedQuota);
        setAiLimitReached(!isPaidAiActive && (aiResult.limiteAtteinte || refreshedQuota.isReached));

        const aiMsg: MessageItem = {
          id: `ai_${Date.now()}`,
          chatId: 'audis_ai_chat',
          senderId: 'audis_ai',
          senderName: 'AUDIS.AI',
          text: aiResult.reponse,
          type: 'text',
          read: true,
          createdAt: new Date().toISOString()
        };

        const finalHistory = [...updated, aiMsg];
        setMessages(finalHistory);
        localStorage.setItem('audis_ai_chat_history', JSON.stringify(finalHistory));
        const aiNowMs = Date.now();
        setChats((prev) => {
          const next = sortChatsWhatsApp(
            prev.map((c) =>
              c.id === 'audis_ai_chat'
                ? { ...c, lastMessage: aiResult.reponse, lastSenderId: 'audis_ai', lastMessageAtMs: aiNowMs, updatedAt: aiNowMs }
                : c
            ),
            currentUser.uid
          );
          saveChatsCache(currentUser.uid, next);
          return next;
        });
      } catch {
        setAiThinking(false);
      }
      return;
    }

    if (!activeChatId) return;

    // Group "onlyAdminsCanPost" enforcement
    if (
      activeChat?.type === 'group' &&
      activeChat.onlyAdminsCanPost &&
      currentUser.email !== 'jokajoko141@gmail.com' &&
      activeChat.groupCreatedBy !== currentUser.uid &&
      !(activeChat.groupAdmins?.includes(currentUser.uid))
    ) {
      showMsgToast('Seuls les administrateurs peuvent écrire dans ce groupe.', 'err');
      return;
    }

    const targets = resolveTargetIds();
    const { ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    const senderDisplayName = ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS';
    const senderAvatar = userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '';
    const ephemSec = activeChat?.ephemeralDuration || 0;

    // If offline and sending text directly, queue into persistent Outbox
    if (!customContent && typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueOfflineOutboxItem({
        chatId: activeChatId,
        senderId: currentUser.uid,
        senderName: senderDisplayName,
        senderPhoto: senderAvatar,
        type: 'text',
        text: textToSend,
        replyTo: replyContext,
        targets,
        ephemeralDuration: ephemSec
      });
      return;
    }

    try {
      const payload: any = {
        chatId: activeChatId,
        ownerId: currentUser.uid,
        toUserId: targets.toUserId || null,
        groupId: customContent?.groupId || targets.groupId || null,
        channelId: customContent?.channelId || targets.channelId || null,
        senderId: currentUser.uid,
        senderName: senderDisplayName,
        senderPhoto: senderAvatar,
        text: textToSend,
        type: customContent?.type || 'text',
        fileUrl: customContent?.fileUrl || null,
        mediaKey: customContent?.mediaKey || customContent?.r2Key || null,
        r2Key: customContent?.r2Key || customContent?.mediaKey || null,
        mediaId: customContent?.mediaId || null,
        kind: customContent?.kind || null,
        fileName: customContent?.fileName || null,
        fileSize: customContent?.fileSize || null,
        fileMime: customContent?.fileMime || null,
        isGif: Boolean(customContent?.isGif),
        videoShape: customContent?.videoShape || null,
        viewOnce: Boolean(customContent?.viewOnce),
        ...(customContent?.viewOnce ? { viewOnceOpenedBy: [], viewOnceExpiredBy: [], viewOnceExpired: false } : {}),
        audioDuration: customContent?.duration || null,
        replyTo: replyContext || null,
        read: false,
        isRead: false,
        delivered: false,
        createdAt: serverTimestamp(),
        ...(ephemSec > 0 ? { ephemeralExpiresAt: Date.now() + ephemSec * 1000 } : {})
      };

      await addDoc(collection(db, 'chats', activeChatId, 'messages'), payload);

      // Compute recipient UIDs so each recipient's unread badge increments by +1 in real time
      let chatParticipants = activeChat?.participants || [];
      if (chatParticipants.length === 0) {
        try {
          const chatSnap = await getDoc(doc(db, 'chats', activeChatId));
          if (chatSnap.exists()) {
            chatParticipants = (chatSnap.data()?.participants as string[]) || [];
          }
        } catch {}
      }
      const recipientUids = Array.from(
        new Set(
          [
            ...chatParticipants,
            ...(activeChatOtherUser?.id ? [activeChatOtherUser.id] : [])
          ].filter((uid) => uid && uid !== currentUser.uid)
        )
      );

      const defaultPreviewLabel = customContent?.viewOnce
        ? (customContent.type === 'video' ? '🎥 Vidéo à vue unique' : '📷 Photo à vue unique')
        : customContent?.isGif
        ? 'GIF'
        : customContent?.videoShape
        ? '🎥 Audio-vidéo en forme'
        : customContent?.type === 'audio'
        ? '🎤 Note vocale'
        : customContent?.type === 'file'
        ? `📄 ${customContent.fileName || 'Document'}`
        : '📷 Fichier média';

      const sentNowMs = Date.now();
      const chatUpdatePayload: Record<string, any> = {
        lastMessage: textToSend || defaultPreviewLabel,
        lastSenderId: currentUser.uid,
        lastMessageType: customContent?.type || 'text',
        updatedAt: serverTimestamp(),
        lastMessageAtMs: sentNowMs,
        [`unreadCounts.${currentUser.uid}`]: 0
      };
      recipientUids.forEach((uid) => {
        chatUpdatePayload[`unreadCounts.${uid}`] = increment(1);
      });

      await updateDoc(doc(db, 'chats', activeChatId), chatUpdatePayload);
      if (recipientUids.length > 0 && !activeChat?.isAi) {
        void sendFcmMessagePush({
          recipientUids,
          chatId: activeChatId,
          chatTitle: activeChat?.name || undefined,
          isGroup: activeChat?.type === 'group',
          senderId: currentUser.uid,
          senderName: senderDisplayName,
          senderPhoto: senderAvatar || undefined,
          messagePreview: textToSend || defaultPreviewLabel,
          imageUrl:
            customContent?.type === 'image' && !customContent?.viewOnce && customContent?.fileUrl
              ? customContent.fileUrl
              : undefined
        });
      }
      setChats((prev) =>
        sortChatsWhatsApp(
          prev.map((c) =>
            c.id === activeChatId
              ? {
                  ...c,
                  lastMessage: textToSend || defaultPreviewLabel,
                  lastSenderId: currentUser.uid,
                  lastMessageAtMs: sentNowMs,
                  updatedAt: sentNowMs
                }
              : c
          ),
          currentUser.uid
        )
      );

      // VENDOR AI AUTO-REPLY TRIGGER:
      // Checks seller live presence & paid AI subscription: ONLY replies when seller is OFFLINE!
      const sellerHasPaidAi =
        Boolean(activeChatOtherUser?.isAiAssistantActive) &&
        (!activeChatOtherUser?.aiAssistantExpiresAt ||
          isFutureIso(activeChatOtherUser.aiAssistantExpiresAt));
      const sellerPresenceNow = formatPresenceStatus(
        activeChatOtherUser?.isOnline,
        activeChatOtherUser?.lastSeen
      );
      const isDirectSellerChat =
        (!activeChat?.type || activeChat.type === 'direct') &&
        !activeChat?.isOfficial &&
        !activeChat?.isAi &&
        Boolean(activeChatOtherUser?.id) &&
        activeChatOtherUser!.id !== currentUser.uid;

      if (isDirectSellerChat && sellerHasPaidAi && !sellerPresenceNow.isOnline && activeChatOtherUser) {
        const isFirstClientMsg = messages.filter((m) => m.senderId === currentUser.uid).length === 0;
        const resolvedMediaUrl = customContent?.fileUrl || (
          customContent?.r2Key || customContent?.mediaKey
            ? getWorkerMediaUrl(customContent.r2Key || customContent.mediaKey, currentUser.uid)
            : null
        );
        const autoImageUrl = customContent?.type === 'image' ? resolvedMediaUrl : null;
        const autoAudioUrl = customContent?.type === 'audio' ? resolvedMediaUrl : null;
        const clientDisplayName =
          ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Client';

        setTimeout(async () => {
          try {
            const autoResult = await generateSellerAiAutoReply({
              sellerId: activeChatOtherUser.id!,
              sellerName: activeChatOtherUser.displayName || 'Boutique',
              sellerProfile: activeChatOtherUser,
              clientMessage: textToSend,
              clientName: clientDisplayName,
              imageUrl: autoImageUrl,
              audioUrl: autoAudioUrl,
              isFirstMessage: isFirstClientMsg,
              conversationHistory: messages.slice(-8).map((m) => ({
                sender: m.senderId === currentUser.uid ? 'user' : 'ai',
                text: m.text
              }))
            });

            if (!autoResult || autoResult.skippedBecauseOnline || !autoResult.reponse) {
              return;
            }

            await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
              chatId: activeChatId,
              senderId: activeChatOtherUser.id,
              senderName: `${activeChatOtherUser.displayName || 'Boutique'} (AUDIS.AI)`,
              senderPhoto: activeChatOtherUser.photoURL || activeChatOtherUser.photoBase64 || '',
              text: autoResult.reponse,
              type: 'text',
              isAiAutoReply: true,
              read: false,
              isRead: false,
              createdAt: serverTimestamp()
            });

            const prevSummary = activeChat?.aiAutoReplySummary;
            const prevCount =
              prevSummary?.unseenBySeller && prevSummary?.sellerId === activeChatOtherUser.id
                ? Number(prevSummary.count || 0)
                : 0;

            await updateDoc(doc(db, 'chats', activeChatId), {
              lastMessage: autoResult.reponse,
              lastSenderId: activeChatOtherUser.id,
              lastMessageType: 'text',
              updatedAt: serverTimestamp(),
              [`unreadCounts.${currentUser.uid}`]: increment(1),
              aiAutoReplySummary: {
                sellerId: activeChatOtherUser.id,
                clientId: currentUser.uid,
                clientName: clientDisplayName,
                lastClientMessage:
                  textToSend || (customContent?.type === 'audio' ? 'Note vocale' : 'Média'),
                lastReply: autoResult.reponse,
                count: prevCount + 1,
                unseenBySeller: true,
                updatedAt: serverTimestamp()
              }
            }).catch(() => {});
          } catch (autoErr) {
            console.warn('Auto reply error:', autoErr);
          }
        }, 1200);
      }
    } catch (err) {
      console.error('Send message error:', err);
      if (!customContent) {
        await queueOfflineOutboxItem({
          chatId: activeChatId,
          senderId: currentUser.uid,
          senderName: senderDisplayName,
          senderPhoto: senderAvatar,
          type: 'text',
          text: textToSend,
          replyTo: replyContext,
          targets,
          ephemeralDuration: ephemSec
        });
      }
    }
  };

  // Core Worker upload + send for Images, GIFs, Videos, Shaped Videos, and Files
  const uploadAndSendMediaFile = async (opts: {
    file: File;
    mediaKind: 'image' | 'video' | 'file';
    caption?: string;
    viewOnce?: boolean;
    isGif?: boolean;
    videoShape?: string;
    duration?: number;
  }) => {
    const { file, mediaKind, caption = '', viewOnce = false, isGif = false, videoShape, duration } = opts;
    if (!file || !currentUser || !activeChatId) return;

    const targets = resolveTargetIds();
    // CRITICAL WORKER KEYWORDS:
    // - GIFs MUST use the exact same image keyword ('message-image' / 'group-image' / 'channel-image')
    // - Shaped Videos MUST use the exact same video keyword ('message-video' / 'group-video' / 'channel-video')
    const workerKind = targets.groupId
      ? (mediaKind === 'image' ? 'group-image' : mediaKind === 'video' ? 'group-video' : 'group-file')
      : targets.channelId
        ? (mediaKind === 'image' ? 'channel-image' : mediaKind === 'video' ? 'channel-video' : 'channel-file')
        : (mediaKind === 'image' ? 'message-image' : mediaKind === 'video' ? 'message-video' : 'message-file');

    const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    const captionText = caption.trim();

    if (activeChatId !== 'audis_ai_chat' && typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueOfflineOutboxItem(
        {
          chatId: activeChatId,
          senderId: currentUser.uid,
          senderName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
          senderPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
          type: mediaKind,
          text: captionText,
          targets,
          fileName: file.name,
          fileSize: file.size,
          fileMime: file.type,
          isGif,
          videoShape,
          viewOnce: mediaKind !== 'file' ? Boolean(viewOnce) : false,
          audioDuration: duration,
          mediaKind: workerKind,
          ephemeralDuration: activeChat?.ephemeralDuration || 0
        },
        file
      );
      showMsgToast('Hors ligne : média mis en file d’attente.');
      return;
    }

    setUploadingAttachment(true);
    setAudioSendError(null);
    try {
      const { region, country } = resolveUserLocation(userProfile);
      const res = await uploadMediaToWorker({
        file,
        userId: currentUser.uid,
        toUserId: targets.toUserId,
        groupId: targets.groupId,
        channelId: targets.channelId,
        kind: workerKind,
        caption: captionText,
        region,
        country,
        ownerUsername,
        ownerDisplayName,
        ownerAvatarKey: userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || '',
        fileName: file.name
      });

      await handleSendMessage(undefined, {
        type: mediaKind,
        fileUrl: res.fileUrl,
        mediaKey: res.key,
        r2Key: res.r2Key,
        mediaId: res.mediaId,
        groupId: targets.groupId,
        channelId: targets.channelId,
        kind: res.kind,
        fileName: file.name,
        fileSize: res.size,
        fileMime: (file.type || res.contentType || '').split(';')[0].trim() || 'video/mp4',
        isGif,
        videoShape,
        viewOnce: mediaKind !== 'file' ? Boolean(viewOnce) : false,
        captionText,
        duration
      });
      if (videoShape) {
        showMsgToast('Audio-vidéo envoyé ✓');
      }
    } catch (err: any) {
      console.error('Attachment upload error:', err);
      const errMsg = String(err?.message || "Échec de l'envoi du fichier.");
      const isWorkerRejection = errMsg.includes('HTTP 4') || errMsg.includes('rejeté') || errMsg.includes('suspendu');
      if (activeChatId !== 'audis_ai_chat' && !isWorkerRejection) {
        await queueOfflineOutboxItem(
          {
            chatId: activeChatId,
            senderId: currentUser.uid,
            senderName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
            senderPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
            type: mediaKind,
            text: captionText,
            targets,
            fileName: file.name,
            fileSize: file.size,
            fileMime: file.type,
            isGif,
            videoShape,
            viewOnce: mediaKind !== 'file' ? Boolean(viewOnce) : false,
            audioDuration: duration,
            mediaKind: workerKind,
            ephemeralDuration: activeChat?.ephemeralDuration || 0
          },
          file
        );
        showMsgToast('Envoi différé (fichier sauvegardé localement).');
      } else {
        setAudioSendError(err?.message || "Échec de l'envoi du fichier.");
      }
    } finally {
      setUploadingAttachment(false);
    }
  };

  // Picked from Epingle (Images / Vidéos / Fichiers): opens local Preview before send (WhatsApp style)
  const handleAttachmentPickedForPreview = (
    e: React.ChangeEvent<HTMLInputElement>,
    forcedKind?: 'image' | 'video' | 'file'
  ) => {
    const file = e.target.files?.[0];
    const inputEl = e.currentTarget;
    window.setTimeout(() => {
      try {
        inputEl.value = '';
      } catch {}
    }, 0);
    setShowAttachmentMenu(false);
    if (!file || !currentUser || !activeChatId) return;

    const isImg = forcedKind === 'image' || file.type.startsWith('image/');
    const isVid = forcedKind === 'video' || (!isImg && file.type.startsWith('video/'));
    const mediaKind: 'image' | 'video' | 'file' = isImg ? 'image' : isVid ? 'video' : 'file';
    const isGif =
      file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');

    setPendingPreviewUpload({
      file,
      mediaKind,
      isGif
    });
  };

  // Send Keyboard GIF / Pasted Image immediately (uses exact image Worker keyword, preserves GIF animation)
  const handleKeyboardGifOrImage = async (file: File) => {
    if (!currentUser || !activeChatId) return;
    const isGif =
      file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
    await uploadAndSendMediaFile({
      file,
      mediaKind: 'image',
      caption: '',
      viewOnce: false,
      isGif
    });
  };

  // Listen for native Android InputConnection GIF commits dispatched by MainActivity.java
  useEffect(() => {
    const onNativeKeyboardGif = async (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.dataUrl || !activeChatIdRef.current) return;
      try {
        const res = await fetch(detail.dataUrl);
        const blob = await res.blob();
        const mime = detail.mimeType || blob.type || 'image/gif';
        const name = detail.fileName || `AUDIS_gif_${Date.now()}.gif`;
        const file = new File([blob], name, { type: mime });
        await handleKeyboardGifOrImage(file);
      } catch (err) {
        console.warn('Keyboard GIF conversion error:', err);
        showMsgToast('Impossible de charger le GIF du clavier.', 'err');
      }
    };
    window.addEventListener('audis-keyboard-gif', onNativeKeyboardGif);
    return () => window.removeEventListener('audis-keyboard-gif', onNativeKeyboardGif);
  }, [currentUser?.uid, activeChatId]);

  const extractImageFileFromDataTransfer = (dt: DataTransfer | null | undefined): File | null => {
    if (!dt) return null;
    if (dt.files && dt.files.length > 0) {
      for (let i = 0; i < dt.files.length; i++) {
        const f = dt.files[i];
        if (f && (f.type.startsWith('image/') || /\.(gif|webp|png|jpe?g)$/i.test(f.name || ''))) {
          return f;
        }
      }
    }
    if (dt.items && dt.items.length > 0) {
      for (let i = 0; i < dt.items.length; i++) {
        const item = dt.items[i];
        if (item.kind === 'file' && (item.type.startsWith('image/') || !item.type)) {
          const f = item.getAsFile();
          if (f && (f.type.startsWith('image/') || /\.(gif|webp|png|jpe?g)$/i.test(f.name || ''))) {
            return f;
          }
        }
      }
    }
    return null;
  };

  const buildReplyPreviewText = (msg: MessageItem): string => {
    if (msg.text && msg.text.trim()) return msg.text;
    const isGif = Boolean(msg.isGif || msg.fileMime === 'image/gif' || msg.fileName?.toLowerCase().endsWith('.gif'));
    if (msg.viewOnce) return msg.type === 'video' ? '🎥 Vidéo à vue unique' : '📷 Photo à vue unique';
    if (isGif) return 'GIF';
    if (msg.type === 'image') return '📷 Photo';
    if (msg.type === 'video') return msg.videoShape ? '🎥 Audio-vidéo en forme' : '🎥 Vidéo';
    if (msg.type === 'audio') return '🎤 Note vocale';
    if (msg.type === 'file') return `📄 ${msg.fileName || 'Document'}`;
    return 'Message';
  };

  const handleOpenViewOnceMessage = async (msg: MessageItem, resolvedMediaUrl: string) => {
    if (!currentUser || !activeChatId || !resolvedMediaUrl) return;
    if (msg.senderId === currentUser.uid) {
      showMsgToast('Vous ne pouvez pas rouvrir un média à vue unique envoyé.', 'err');
      return;
    }
    const alreadyExpired =
      Boolean(msg.viewOnceExpired) ||
      Boolean(msg.viewOnceExpiredBy?.includes(currentUser.uid));
    if (alreadyExpired) {
      showMsgToast('Ce média à vue unique a déjà été consulté.', 'err');
      return;
    }

    setViewOnceViewerState({
      msg,
      url: resolvedMediaUrl,
      mediaType: msg.type === 'video' ? 'video' : 'image'
    });

    try {
      await updateDoc(doc(db, 'chats', activeChatId, 'messages', msg.id), {
        viewOnceOpenedBy: arrayUnion(currentUser.uid),
        read: true,
        isRead: true
      });
    } catch {}
  };

  const handleCloseViewOnceViewer = async () => {
    const state = viewOnceViewerState;
    setViewOnceViewerState(null);
    if (!state || !currentUser || !activeChatId) return;

    // Optimistic local expiry immediately when recipient exits
    setMessages((prev) =>
      prev.map((m) =>
        m.id === state.msg.id
          ? {
              ...m,
              viewOnceExpired: true,
              viewOnceExpiredBy: Array.from(new Set([...(m.viewOnceExpiredBy || []), currentUser.uid]))
            }
          : m
      )
    );

    try {
      await updateDoc(doc(db, 'chats', activeChatId, 'messages', state.msg.id), {
        viewOnceExpired: true,
        viewOnceExpiredBy: arrayUnion(currentUser.uid)
      });
    } catch {}
  };

  const formatFileSizeLabel = (bytes?: number): string => {
    if (!bytes || bytes <= 0) return 'Document';
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  };

  // START AUDIO RECORDING WITH MANDATORY 3 VOICE CLEANERS
  const startAudioRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAudioSendError("Votre navigateur ne prend pas en charge l'enregistrement audio.");
      return;
    }

    setAudioSendError(null);
    try {
      // 3 MANDATORY VOICES CLEANINGS: echoCancellation, noiseSuppression, autoGainControl (with clean fallback)
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === 'OverconstrainedError' ||
          constraintErr?.name === 'ConstraintNotSatisfiedError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }

      audioChunksRef.current = [];
      const chosenMime = getSupportedAudioMimeType();
      recordingMimeRef.current = chosenMime;
      const mediaRecorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recordingStartMsRef.current = Date.now();
      mediaRecorder.start(200);
      setIsRecordingAudio(true);
      setIsAudioPaused(false);
      setRecordingSeconds(0);
      updateMyTypingStatus('recording');

      if (audioTimerRef.current) clearInterval(audioTimerRef.current);
      audioTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      const errName = err?.name || '';
      const errMsg = String(err?.message || '').toLowerCase();
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError' ||
        errMsg.includes('permission') ||
        errMsg.includes('denied')
      ) {
        console.warn('Microphone permission denied by user or browser:', err?.message || errName);
        setAudioSendError('Permission refusée, clique à nouveau pour autoriser');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        console.warn('No microphone device found:', err?.message || errName);
        setAudioSendError("Aucun microphone détecté sur cet appareil.");
      } else {
        console.warn('Audio recorder init note:', err?.message || err);
        setAudioSendError('Permission refusée, clique à nouveau pour autoriser');
      }
    }
  };

  // Pause / Resume audio
  const togglePauseAudio = () => {
    if (!mediaRecorderRef.current) return;
    if (isAudioPaused) {
      mediaRecorderRef.current.resume();
      setIsAudioPaused(false);
      updateMyTypingStatus('recording');
      if (audioTimerRef.current) clearInterval(audioTimerRef.current);
      audioTimerRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } else {
      mediaRecorderRef.current.pause();
      setIsAudioPaused(true);
      updateMyTypingStatus(null);
      if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    }
  };

  // Cancel / Delete recorded audio
  const cancelAudioRecording = () => {
    updateMyTypingStatus(null);
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.onstop = null;
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    setIsRecordingAudio(false);
    setAudioSendError(null);
    audioChunksRef.current = [];
  };

  // Send recorded voice note via Official AUDIS Media Worker -> R2 (with true Offline Outbox Queue!)
  const sendAudioRecording = async () => {
    if (!mediaRecorderRef.current || !currentUser || !activeChatId) return;
    updateMyTypingStatus(null);

    const recorder = mediaRecorderRef.current;
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    const measuredDuration = Math.max(
      1,
      recordingSeconds || Math.round((Date.now() - recordingStartMsRef.current) / 1000)
    );

    const targets = resolveTargetIds();
    const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    const { region, country } = resolveUserLocation(userProfile);

    recorder.onstop = async () => {
      const finalMime = recorder.mimeType || recordingMimeRef.current || audioChunksRef.current[0]?.type || 'audio/webm';
      const audioBlob = new Blob(audioChunksRef.current, { type: finalMime });
      setIsRecordingAudio(false);

      if (audioBlob.size <= 0) {
        setAudioSendError("Note vocale vide. Veuillez parler au moins 1 seconde.");
        return;
      }

      const ext = getAudioExtensionForMime(finalMime);
      const audioKind = targets.groupId
        ? 'group-audio'
        : targets.channelId
          ? 'channel-audio'
          : 'message-audio';
      const fileName = `voice_${Date.now()}.${ext}`;

      if (activeChatId !== 'audis_ai_chat' && typeof navigator !== 'undefined' && !navigator.onLine) {
        await queueOfflineOutboxItem(
          {
            chatId: activeChatId,
            senderId: currentUser.uid,
            senderName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
            senderPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
            type: 'audio',
            text: '',
            targets,
            fileName,
            fileSize: audioBlob.size,
            fileMime: finalMime,
            mediaKind: audioKind,
            audioDuration: measuredDuration,
            ephemeralDuration: activeChat?.ephemeralDuration || 0
          },
          audioBlob
        );
        audioChunksRef.current = [];
        showMsgToast('Hors ligne : note vocale sauvegardée.');
        return;
      }

      setSendingAudio(true);
      setAudioSendError(null);

      try {
        const res = await uploadMediaToWorker({
          file: audioBlob,
          userId: currentUser.uid,
          toUserId: targets.toUserId,
          groupId: targets.groupId,
          channelId: targets.channelId,
          kind: audioKind,
          caption: '',
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          ownerAvatarKey: userProfile?.photoKey || userProfile?.photoURL || '',
          fileName
        });
        await handleSendMessage(undefined, {
          type: 'audio',
          fileUrl: res.fileUrl,
          mediaKey: res.key,
          r2Key: res.r2Key,
          mediaId: res.mediaId,
          groupId: targets.groupId,
          channelId: targets.channelId,
          kind: audioKind,
          fileSize: res.size,
          duration: measuredDuration
        });
      } catch (err: any) {
        console.error('Audio upload error:', err);
        if (activeChatId !== 'audis_ai_chat') {
          await queueOfflineOutboxItem(
            {
              chatId: activeChatId,
              senderId: currentUser.uid,
              senderName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
              senderPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
              type: 'audio',
              text: '',
              targets,
              fileName,
              fileSize: audioBlob.size,
              fileMime: finalMime,
              mediaKind: audioKind,
              audioDuration: measuredDuration,
              ephemeralDuration: activeChat?.ephemeralDuration || 0
            },
            audioBlob
          );
          showMsgToast('Note vocale mise en file d’attente.');
        } else {
          setAudioSendError(err?.message || "Échec de l'envoi de la note vocale.");
        }
      } finally {
        setSendingAudio(false);
        audioChunksRef.current = [];
      }
    };

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    recorder.stream.getTracks().forEach((t) => t.stop());
  };

  // Message Reaction: Toggles reaction in real-time
  const handleAddReaction = async (messageId: string, emoji: string) => {
    if (!currentUser || !activeChatId) return;
    setActiveMessageAction(null);

    const msgTarget = messages.find((m) => m.id === messageId);
    const alreadyReacted = msgTarget?.reactions?.[emoji]?.includes(currentUser.uid);

    // Optimistic local state update
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const currentUids = m.reactions?.[emoji] || [];
        const nextUids = alreadyReacted
          ? currentUids.filter((u) => u !== currentUser.uid)
          : [...currentUids, currentUser.uid];
        const nextReactions = { ...(m.reactions || {}) };
        if (nextUids.length > 0) {
          nextReactions[emoji] = nextUids;
        } else {
          delete nextReactions[emoji];
        }
        return { ...m, reactions: nextReactions };
      })
    );

    if (activeChatId === 'audis_ai_chat') {
      const updatedHistory = messages.map((m) => {
        if (m.id !== messageId) return m;
        const currentUids = m.reactions?.[emoji] || [];
        const nextUids = alreadyReacted ? currentUids.filter((u) => u !== currentUser.uid) : [...currentUids, currentUser.uid];
        return { ...m, reactions: { ...(m.reactions || {}), [emoji]: nextUids } };
      });
      localStorage.setItem('audis_ai_chat_history', JSON.stringify(updatedHistory));
      return;
    }

    try {
      const msgRef = doc(db, 'chats', activeChatId, 'messages', messageId);
      await updateDoc(msgRef, {
        [`reactions.${emoji}`]: alreadyReacted ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid)
      });
    } catch (err) {
      console.warn('Reaction error:', err);
    }
  };

  const resolveDefaultAppLanguageLabel = (): string => {
    const map: Record<string, string> = {
      fr: 'Français',
      en: 'English',
      sw: 'Kiswahili',
      ln: 'Lingala',
      es: 'Español'
    };
    return map[language] || 'Français';
  };

  // Translate Message via AUDIS.AI Worker using user's app language (or per-contact custom language)
  const handleTranslateMessage = async (msg: MessageItem, specifiedLang?: string) => {
    if (!activeChatId) return;
    setActiveMessageAction(null);

    const contactCustomLang =
      targetContactLang ||
      (currentUser?.uid && (activeChat as any)?.customLanguages?.[currentUser.uid]) ||
      (activeChatId && localStorage.getItem(`audis_contact_lang_${activeChatId}`)) ||
      (activeChatOtherUser?.id && localStorage.getItem(`audis_contact_lang_${activeChatOtherUser.id}`)) ||
      '';

    const lang = specifiedLang || contactCustomLang || resolveDefaultAppLanguageLabel();
    const translated = await translateTextWithAi(msg.text, lang);

    // Update local state immediately
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? {
              ...m,
              translatedText: {
                ...(m.translatedText || {}),
                [lang]: translated
              }
            }
          : m
      )
    );

    if (activeChatId === 'audis_ai_chat') {
      const updatedHistory = messages.map((m) =>
        m.id === msg.id
          ? {
              ...m,
              translatedText: {
                ...(m.translatedText || {}),
                [lang]: translated
              }
            }
          : m
      );
      localStorage.setItem('audis_ai_chat_history', JSON.stringify(updatedHistory));
      return;
    }

    try {
      const msgRef = doc(db, 'chats', activeChatId, 'messages', msg.id);
      await updateDoc(msgRef, {
        [`translatedText.${lang}`]: translated
      });
    } catch (err) {
      console.warn('Translation save note:', err);
    }
  };

  // Real download of chat image, video, audio or file
  const handleDownloadChatMedia = async (msg: MessageItem) => {
    setActiveMessageAction(null);
    const rawDirectUrl =
      msg.localObjectUrl ||
      (msg as any).url ||
      (typeof msg.fileUrl === 'string' && msg.fileUrl.startsWith('http') ? msg.fileUrl : '');
    const resolvedUrl =
      rawDirectUrl || getWorkerMediaUrl(msg.r2Key || msg.mediaKey || msg.fileUrl, currentUser?.uid);
    if (!resolvedUrl) {
      showMsgToast('Aucun fichier téléchargeable.', 'err');
      return;
    }
    const kind = msg.type === 'image' ? 'image' : msg.type === 'video' ? 'video' : msg.type === 'audio' ? 'audio' : 'file';
    const res = await downloadChatMedia({
      url: resolvedUrl,
      kind,
      fileName: msg.fileName
    });
    if (res.ok) {
      const successLabels: Record<string, string> = {
        image: 'Image enregistrée',
        video: 'Vidéo enregistrée',
        audio: 'Audio enregistré',
        file: 'Fichier enregistré'
      };
      showMsgToast(res.label || successLabels[kind] || 'Média enregistré');
    } else {
      showMsgToast(res.error || 'Téléchargement impossible.', 'err');
    }
  };

  // Forward message to another conversation
  const handleForwardMessageToChat = async (msg: MessageItem, targetChat: ChatItem) => {
    if (!currentUser) return;
    setForwardMessageModal(null);
    try {
      const { ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const senderName = ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS';
      const senderPhoto = userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '';
      const otherUid = targetChat.type === 'direct'
        ? targetChat.participants?.find((p) => p !== currentUser.uid)
        : undefined;

      await addDoc(collection(db, 'chats', targetChat.id, 'messages'), {
        chatId: targetChat.id,
        ownerId: currentUser.uid,
        toUserId: otherUid || null,
        groupId: targetChat.type === 'group' ? targetChat.id : null,
        senderId: currentUser.uid,
        senderName,
        senderPhoto,
        text: msg.text || '',
        type: msg.type || 'text',
        fileUrl: msg.fileUrl || null,
        mediaKey: msg.mediaKey || msg.r2Key || null,
        r2Key: msg.r2Key || msg.mediaKey || null,
        mediaId: msg.mediaId || null,
        fileName: msg.fileName || null,
        fileSize: msg.fileSize || null,
        audioDuration: msg.audioDuration || null,
        forwarded: true,
        read: false,
        isRead: false,
        delivered: false,
        createdAt: serverTimestamp()
      });

      const recipients = (targetChat.participants || []).filter((uid) => uid && uid !== currentUser.uid);
      const fwdAtMs = Date.now();
      const fwdLabel = msg.text || (msg.type === 'audio' ? '🎤 Note vocale transférée' : '📷 Média transféré');
      const patch: Record<string, any> = {
        lastMessage: fwdLabel,
        lastSenderId: currentUser.uid,
        lastMessageType: msg.type || 'text',
        updatedAt: serverTimestamp(),
        lastMessageAtMs: fwdAtMs,
        [`unreadCounts.${currentUser.uid}`]: 0
      };
      recipients.forEach((uid) => {
        patch[`unreadCounts.${uid}`] = increment(1);
      });
      await updateDoc(doc(db, 'chats', targetChat.id), patch);
      if (recipients.length > 0) {
        void sendFcmMessagePush({
          recipientUids: recipients,
          chatId: targetChat.id,
          chatTitle: targetChat.name || undefined,
          isGroup: targetChat.type === 'group',
          senderId: currentUser.uid,
          senderName,
          senderPhoto: senderPhoto || undefined,
          messagePreview: fwdLabel,
          imageUrl: msg.type === 'image' && msg.fileUrl ? msg.fileUrl : undefined
        });
      }
      setChats((prev) =>
        sortChatsWhatsApp(
          prev.map((c) =>
            c.id === targetChat.id
              ? { ...c, lastMessage: fwdLabel, lastSenderId: currentUser.uid, lastMessageAtMs: fwdAtMs, updatedAt: fwdAtMs }
              : c
          ),
          currentUser.uid
        )
      );
      showMsgToast(`Message transféré à ${targetChat.name || targetChat.otherUser?.displayName || 'la discussion'}`);
    } catch (err) {
      console.warn('Forward error:', err);
      showMsgToast('Impossible de transférer ce message.', 'err');
    }
  };

  // Retry last AUDIS.AI prompt on temporary unavailability
  const handleRetryLastAiPrompt = async (failedMsgId?: string) => {
    let lastUserPrompt = '';
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId !== 'audis_ai' && messages[i].text) {
        lastUserPrompt = messages[i].text;
        break;
      }
    }
    if (!lastUserPrompt) return;

    if (failedMsgId) {
      setMessages((prev) => prev.filter((m) => m.id !== failedMsgId));
    }

    setAiThinking(true);
    try {
      const uid = currentUser?.uid || 'user';
      const priorUserCount = messages.filter(
        (m) => m.senderId !== 'audis_ai' && m.id !== 'ai_welcome'
      ).length;
      const aiResult = await sendAudisAiMessage({
        userId: uid,
        userMessage: lastUserPrompt,
        userName: userProfile?.displayName || currentUser?.displayName || 'Membre',
        isFirstMessage: priorUserCount <= 1,
        isPaidUnlimited: isPaidAiActive,
        conversationHistory: messages
          .filter((m) => m.id !== 'ai_welcome')
          .slice(-10)
          .map((m) => ({
            sender: m.senderId === 'audis_ai' ? 'ai' : 'user',
            text: m.text
          }))
      });

      setAiThinking(false);
      const refreshedQuota = getUserQuotaStatus(uid, isPaidAiActive);
      setAiQuota(refreshedQuota);
      setAiLimitReached(!isPaidAiActive && (aiResult.limiteAtteinte || refreshedQuota.isReached));

      const aiMsg: MessageItem = {
        id: `ai_${Date.now()}`,
        chatId: 'audis_ai_chat',
        senderId: 'audis_ai',
        senderName: 'AUDIS.AI',
        text: aiResult.reponse,
        type: 'text',
        read: true,
        createdAt: new Date().toISOString()
      };

      setMessages((prev) => {
        const next = [...prev, aiMsg];
        localStorage.setItem('audis_ai_chat_history', JSON.stringify(next));
        return next;
      });
    } catch {
      setAiThinking(false);
    }
  };

  // Delete message: for me vs for everyone (with in-app confirmation + unread-only guard)
  const executeDeleteMessage = async (msg: MessageItem, forEveryone: boolean) => {
    if (!currentUser || !activeChatId) return;
    if (msg.localPending || msg.id.startsWith('outbox_')) {
      const next = await removeOutboxItem(currentUser.uid, msg.id);
      setOutboxItems(next);
      return;
    }

    if (activeChatId === 'audis_ai_chat') {
      const updated = messages.filter((m) => m.id !== msg.id);
      setMessages(updated);
      localStorage.setItem('audis_ai_chat_history', JSON.stringify(updated));
      return;
    }

    try {
      const msgRef = doc(db, 'chats', activeChatId, 'messages', msg.id);
      if (forEveryone) {
        if (msg.read || (msg as any).isRead) {
          showMsgToast('Ce message a déjà été lu, impossible de le supprimer pour tout le monde.', 'err');
          return;
        }
        await updateDoc(msgRef, {
          deletedForAll: true,
          text: 'Ce message a été supprimé',
          fileUrl: null,
          mediaKey: null,
          r2Key: null
        });
        const nonDeleted = messages.filter((m) => !m.localPending);
        const latestMsg = nonDeleted[nonDeleted.length - 1];
        if (latestMsg && latestMsg.id === msg.id) {
          await updateDoc(doc(db, 'chats', activeChatId), {
            lastMessage: 'Ce message a été supprimé'
          }).catch(() => {});
        }
      } else {
        await updateDoc(msgRef, {
          deletedFor: arrayUnion(currentUser.uid)
        });
      }
    } catch (err) {
      console.warn('Delete message error:', err);
      showMsgToast('Erreur lors de la suppression du message.', 'err');
    }
  };

  const handleDeleteMessage = (msg: MessageItem, forEveryone: boolean) => {
    setActiveMessageAction(null);
    if (forEveryone && (msg.read || (msg as any).isRead)) {
      showMsgToast('Ce message a déjà été lu.', 'err');
      return;
    }
    setConfirmModal({
      title: forEveryone ? 'Supprimer pour tout le monde' : 'Supprimer pour moi',
      message: forEveryone
        ? 'Es-tu sûr ? Ce message sera remplacé par « Ce message a été supprimé » pour tous les membres.'
        : 'Es-tu sûr ? Ce message ne sera plus visible sur ton appareil.',
      confirmLabel: 'Oui',
      destructive: true,
      onConfirm: () => executeDeleteMessage(msg, forEveryone)
    });
  };

  // Format presence
  const presence = formatPresenceStatus(activeChatOtherUser?.isOnline, activeChatOtherUser?.lastSeen);

  // If Cadenas Passcode is locked
  if (isPasscodeLocked) {
    return (
      <MessagingLockModal
        isLocked={true}
        correctPin={passcodePin}
        onUnlocked={() => setIsPasscodeLocked(false)}
        onPinReset={(newPin) => setPasscodePin(newPin)}
      />
    );
  }

  // Filtered & WhatsApp-sorted Chats (newest activity always at #1 on top)
  const filteredChats = sortChatsWhatsApp(
    chats.filter((c) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const isDirect = (!c.type || c.type === 'direct') && !c.isAi && !c.isOfficial;
      const effectiveName = isDirect
        ? (c.otherUser?.displayName || (c.otherUser as any)?.name || c.name || '')
        : (c.name || c.otherUser?.displayName || '');
      const nameMatch = effectiveName.toLowerCase().includes(q);
      const emailMatch = (c.otherUser?.email || '').toLowerCase().includes(q);
      return nameMatch || emailMatch;
    }),
    currentUser?.uid
  );

  const activeChatDisplayName = (
    activeChat?.isAi ||
    activeChat?.isOfficial ||
    activeChat?.isOfficialGroup ||
    activeChat?.type === 'group' ||
    activeChat?.type === 'channel'
  )
    ? (activeChat?.name || activeChatOtherUser?.displayName || 'Correspondant AUDIS')
    : (activeChatOtherUser?.displayName || (activeChatOtherUser as any)?.name || activeChat?.name || 'Correspondant AUDIS');

  const nowMs = Date.now();
  const pendingOutboxForActiveChat: MessageItem[] = activeChatId
    ? outboxItems
        .filter((item) => item.chatId === activeChatId)
        .map((item) => outboxItemToMessage(item, outboxObjectUrls[item.localId]))
    : [];

  const displayedMessages: MessageItem[] = [
    ...messages.filter(
      (m) =>
        (!m.deletedFor || !currentUser?.uid || !m.deletedFor.includes(currentUser.uid)) &&
        (!m.ephemeralExpiresAt || m.ephemeralExpiresAt > nowMs)
    ),
    ...pendingOutboxForActiveChat
  ];

  const chatViewerImages: ViewerImageItem[] = displayedMessages
    .filter((m) => m.type === 'image' && !m.deletedForAll && !m.viewOnce)
    .map((m) => {
      const rawDirect =
        (m as any).url || (typeof m.fileUrl === 'string' && m.fileUrl.startsWith('http') ? m.fileUrl : '');
      const resolved =
        m.localObjectUrl || rawDirect || getWorkerMediaUrl(m.r2Key || m.mediaKey || m.fileUrl, currentUser?.uid) || '';
      const tStr = m.createdAt?.toDate
        ? m.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '';
      const isGif = Boolean(
        m.isGif || m.fileMime === 'image/gif' || m.fileName?.toLowerCase().endsWith('.gif')
      );
      return {
        id: m.id,
        url: resolved,
        isGif,
        senderName: m.senderName,
        timeLabel: tStr,
        fileName: m.fileName
      };
    })
    .filter((v) => Boolean(v.url));

  const activeChatTyping = getTypingIndicatorForChat(activeChat);
  const groupOnlineCount =
    isOnline && activeChat?.type === 'group' && Array.isArray(activeChat.participants)
      ? activeChat.participants.filter((uid) => {
          if (uid === currentUser?.uid) return true;
          const u = usersMap[uid];
          return u ? formatPresenceStatus(u.isOnline, u.lastSeen).isOnline : false;
        }).length
      : 0;

  const isUserGroupAdmin =
    Boolean(currentUser?.email === 'jokajoko141@gmail.com') ||
    Boolean(
      currentUser?.uid &&
        (activeChat?.groupCreatedBy === currentUser.uid || activeChat?.groupAdmins?.includes(currentUser.uid))
    );

  const actionMsg = activeMessageAction
    ? displayedMessages.find((m) => m.id === activeMessageAction) || null
    : null;

  const rawPerChatWallpaper =
    activeChatId !== 'audis_ai_chat' ? activeChat?.customWallpaper?.[currentUser?.uid || ''] : '';
  const activeWallpaperUrl =
    activeChatId !== 'audis_ai_chat'
      ? rawPerChatWallpaper && rawPerChatWallpaper !== LOCAL_WALLPAPER_SENTINEL
        ? rawPerChatWallpaper
        : localWallpaperUrl || (msgSettings.globalWallpaper?.startsWith('http') ? msgSettings.globalWallpaper : null)
      : null;

  const bubbleFontSizeClass =
    msgSettings.fontSize === 'small'
      ? 'text-[11px]'
      : msgSettings.fontSize === 'large'
      ? 'text-sm'
      : msgSettings.fontSize === 'xlarge'
      ? 'text-base'
      : 'text-xs';

  const canDisplayOnline = msgSettings.whoCanSeeOnline !== 'nobody';
  const canDisplayLastSeen = msgSettings.whoCanSeeLastSeen !== 'nobody';

  const activeChatGroupPhotoSrc = resolveAvatarSrc(null, activeChat?.photoUrl);
  const activeChatOtherPhotoSrc = resolveAvatarSrc(activeChatOtherUser);
  const activeHeaderAvatarBroken = Boolean(brokenAvatarKeys[`header_${activeChatId}`]);

  const chatTopInsetExtraPx =
    72 +
    (activeChat?.type === 'group' && activeGroupCall && activeGroupCall.status !== 'ended' ? 44 : 0) +
    (activeChat?.orderContext ? 66 : 0) +
    (activeChatId === 'audis_ai_chat' ? 40 : 0);

  const chatBottomInsetExtraPx =
    82 +
    (replyMessage ? 54 : 0) +
    (showQuickReplies ? 48 : 0) +
    (sendingAudio || uploadingAttachment || audioSendError ? 46 : 0);

  const activeChatPaneNode = activeChatId ? (
        <div className="fixed inset-0 z-30 md:relative md:inset-auto md:z-auto md:flex-1 h-[100dvh] md:h-full w-full min-h-0 bg-zinc-950 text-white overflow-hidden">
          {/* Strictly FIXED & STATIC Wallpaper (never stretches, widens, or scrolls with messages) */}
          {activeWallpaperUrl && (
            <div
              className="pointer-events-none fixed inset-0 w-screen h-[100lvh] md:absolute md:w-full md:h-full z-0 overflow-hidden"
              style={{ transform: 'translate3d(0,0,0)', willChange: 'transform' }}
              aria-hidden="true"
            >
              <div
                className="w-full h-full bg-cover bg-center bg-no-repeat"
                style={{
                  backgroundImage: `url("${activeWallpaperUrl}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center center',
                  backgroundRepeat: 'no-repeat'
                }}
              />
              <div className="absolute inset-0 bg-black/45" />
            </div>
          )}

          {/* Subtle Rainbow Backdrop for AI Chat Only (also fixed/static behind messages) */}
          {activeChatId === 'audis_ai_chat' && (
            <div
              className="pointer-events-none absolute inset-0 audis-ai-rainbow-bg z-0"
              aria-hidden="true"
            />
          )}

          {/* FIXED Top Header Stack (WhatsApp style: messages scroll behind the translucent blurred bar) */}
          <div className="absolute top-0 inset-x-0 z-30 flex flex-col">
          {/* Conversation Top Header */}
          <header
            className={`relative shrink-0 border-b border-zinc-800/70 px-3 py-2.5 flex items-center justify-between backdrop-blur-md ${
              activeWallpaperUrl ? 'bg-zinc-950/60' : 'bg-zinc-950/82'
            }`}
            style={{ paddingTop: 'max(var(--safe-top, 0px), 10px)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveChatId(null);
                  if (onCloseChat) onCloseChat();
                }}
                className="md:hidden p-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft size={17} />
              </button>

              {/* Profile Photo (Click to open in large fullscreen / group sheet) */}
              <div
                onClick={() => {
                  if (activeChat?.isAi) {
                    setShowVendorAi(true);
                  } else if (activeChat?.type === 'group') {
                    setSelectedGroupForSheet(activeChat);
                  } else if (activeChat?.isOfficial) {
                    // Legacy official
                  } else if (activeChatOtherUser) {
                    setPreviewPhotoUser(activeChatOtherUser);
                  }
                }}
                className="relative cursor-pointer shrink-0"
                title={activeChat?.type === 'group' ? 'Infos du groupe' : 'Agrandir la photo'}
              >
                {activeChat?.isAi ? (
                  <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center shadow-lg border border-blue-400/40">
                    <Bot size={20} />
                  </div>
                ) : activeChat?.isOfficial || activeChat?.isOfficialGroup || activeChat?.id === 'audis_official_group' ? (
                  <div className="w-10 h-10 rounded-full bg-amber-500/10 border-2 border-amber-500/40 flex items-center justify-center shadow-lg">
                    <LogoAUDIS size={24} />
                  </div>
                ) : activeChat?.type === 'group' ? (
                  activeChatGroupPhotoSrc && !activeHeaderAvatarBroken ? (
                    <img
                      src={activeChatGroupPhotoSrc}
                      alt={activeChatDisplayName}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenAvatarKeys((prev) => ({ ...prev, [`header_${activeChatId}`]: true }))
                      }
                      className="w-10 h-10 rounded-full object-cover border border-purple-500/40 shadow-sm"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-purple-600/25 border border-purple-500/40 text-purple-300 flex items-center justify-center">
                      <Users size={18} />
                    </div>
                  )
                ) : activeChatOtherPhotoSrc && !activeHeaderAvatarBroken ? (
                  <img
                    src={activeChatOtherPhotoSrc}
                    alt={activeChatDisplayName}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenAvatarKeys((prev) => ({ ...prev, [`header_${activeChatId}`]: true }))
                    }
                    className="w-10 h-10 rounded-full object-cover border border-zinc-700 shadow-sm"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-sm">
                    {activeChatDisplayName.charAt(0)}
                  </div>
                )}

                {/* Real-time Green Online Dot (Strictly gated on real device online status) */}
                {!activeChat?.isAi && !activeChat?.isOfficial && activeChat?.type !== 'group' && canDisplayOnline && isOnline && presence.isOnline && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-zinc-950 animate-pulse" />
                )}
              </div>

              {/* Name & Status */}
              <div className="min-w-0">
                <div
                  onClick={() => {
                    if (activeChat?.isAi) {
                      setShowVendorAi(true);
                    } else if (activeChat?.isOfficial) {
                      // Legacy official
                    } else if (activeChat?.type === 'channel') {
                      setSelectedChannelForSheet(activeChat as unknown as ChannelItem);
                    } else if (activeChat?.type === 'group') {
                      setSelectedGroupForSheet(activeChat);
                    } else if (activeChatOtherUser?.id && onOpenSellerProfile) {
                      onOpenSellerProfile(activeChatOtherUser.id);
                    }
                  }}
                  className={`flex items-center gap-1.5 ${activeChat?.isOfficial ? 'cursor-default' : 'cursor-pointer hover:underline'}`}
                  title={
                    activeChat?.type === 'channel'
                      ? 'Voir les infos et abonnés de la chaîne'
                      : activeChat?.type === 'group'
                      ? 'Voir les membres et paramètres du groupe'
                      : 'Voir le profil public du vendeur'
                  }
                >
                  <h2 className="text-xs font-bold text-white truncate max-w-[170px] sm:max-w-xs">
                    {activeChatDisplayName}
                  </h2>

                  {/* Certified Badges */}
                  {activeChat?.isOfficial || activeChat?.isOfficialGroup || activeChat?.id === 'audis_official_group' ? (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-black shadow-sm">
                      OFFICIEL
                    </span>
                  ) : activeChat?.isAi ? (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                      IA
                    </span>
                  ) : activeChatOtherUser?.isPro && msgSettings.showProBadgeBesideName !== false ? (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-600 text-white shadow-sm flex items-center gap-0.5">
                      <ShieldCheck size={9} />
                      <span>PRO</span>
                    </span>
                  ) : null}
                </div>

                {/* Live Presence / Typing / Group Online Members */}
                <p className="text-[10px] text-zinc-400 truncate">
                  {activeChat?.isAi ? (
                    <span className="text-blue-400 flex items-center gap-1">
                      <Sparkles size={9} />
                      <span>Assistant 24/7 • Cliquez pour infos & quotas</span>
                    </span>
                  ) : activeChatTyping ? (
                    <span className={`${activeChatTyping.mode === 'recording' ? 'text-rose-400' : 'text-emerald-400'} font-semibold flex items-center gap-1`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${activeChatTyping.mode === 'recording' ? 'bg-rose-400' : 'bg-emerald-400'} animate-pulse`} />
                      <span>{activeChatTyping.label}</span>
                    </span>
                  ) : activeChat?.isOfficial ? (
                    <span className="text-amber-400/90">Annonces officielles certifiées</span>
                  ) : activeChat?.type === 'channel' ? (
                    <span className="text-blue-400">Cliquez pour voir les abonnés réels</span>
                  ) : activeChat?.type === 'group' ? (
                    <span className="flex items-center gap-1.5">
                      <span className="text-purple-300">{activeChat.participants?.length || 0} membres</span>
                      {canDisplayOnline && groupOnlineCount > 0 && (
                        <>
                          <span className="text-zinc-600">•</span>
                          <span className="text-emerald-400 font-semibold">{groupOnlineCount} en ligne</span>
                        </>
                      )}
                    </span>
                  ) : !isOnline ? (
                    <span>Hors ligne</span>
                  ) : canDisplayOnline && presence.isOnline ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      <span>En ligne</span>
                    </span>
                  ) : canDisplayLastSeen ? (
                    <span>{presence.text}</span>
                  ) : (
                    <span>Messagerie AUDIS</span>
                  )}
                </p>
              </div>
            </div>

            {/* Header Action Buttons: Call & 3-dots menu */}
            <div className="flex items-center gap-1.5">
              {activeChat?.type !== 'channel' && !activeChat?.isAi && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeChat?.type === 'group' && activeChat.onlyAdminsCanStartCall && !isUserGroupAdmin) {
                        showMsgToast('Seuls les administrateurs peuvent démarrer un appel dans ce groupe.', 'err');
                        return;
                      }
                      handleStartCall('audio');
                    }}
                    className="p-2 sm:p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:text-emerald-400 hover:bg-zinc-800 active:scale-90 active:bg-zinc-700 transition-all cursor-pointer shadow-sm flex items-center justify-center"
                    title="Appel audio"
                  >
                    <Phone size={17} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (activeChat?.type === 'group' && activeChat.onlyAdminsCanStartCall && !isUserGroupAdmin) {
                        showMsgToast('Seuls les administrateurs peuvent démarrer un appel vidéo dans ce groupe.', 'err');
                        return;
                      }
                      handleStartCall('video');
                    }}
                    className="p-2 sm:p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:text-purple-400 hover:bg-zinc-800 active:scale-90 active:bg-zinc-700 transition-all cursor-pointer shadow-sm flex items-center justify-center"
                    title="Appel vidéo"
                  >
                    <Video size={17} />
                  </button>
                </>
              )}

              {/* 3-dots menu for direct contact or group */}
              {!activeChat?.isAi && !activeChat?.isOfficial && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowContactMenu((prev) => !prev)}
                    className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                    title="Options de la discussion"
                  >
                    <MoreVertical size={16} />
                  </button>

                  {showContactMenu && (
                    <>
                      {/* Transparent outside-click backdrop so menu never gets stuck */}
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setShowContactMenu(false)}
                      />

                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-1.5 z-50 text-xs divide-y divide-zinc-800/80 animate-fade-in"
                      >
                        <div className="flex items-center justify-between px-3 py-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Options
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowContactMenu(false)}
                            className="p-1 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
                            title="Fermer"
                          >
                            <X size={13} />
                          </button>
                        </div>

                        <div className="py-1">
                          {activeChat?.type === 'group' && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowContactMenu(false);
                                setSelectedGroupForSheet(activeChat);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-800 text-purple-300 flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <Users size={14} />
                              <span>Infos & paramètres du groupe</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              showMsgToast(`Signalement enregistré pour ${activeChatDisplayName}.`);
                              setShowContactMenu(false);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-800 text-yellow-400 flex items-center gap-2 transition-colors cursor-pointer"
                          >
                            <Flag size={14} />
                            <span>Signaler {activeChat?.type === 'group' ? 'ce groupe' : 'ce correspondant'}</span>
                          </button>

                          {activeChat?.type !== 'group' && activeChatOtherUser && activeChatOtherUser.id && (
                            <button
                              type="button"
                              onClick={async () => {
                                const otherId = activeChatOtherUser.id;
                                if (!currentUser || !otherId) return;
                                try {
                                  const userRef = doc(db, 'users', currentUser.uid);
                                  const isBlocked = userProfile?.blockedUsers?.includes(otherId);
                                  await updateDoc(userRef, {
                                    blockedUsers: isBlocked ? arrayRemove(otherId) : arrayUnion(otherId)
                                  });
                                  showMsgToast(isBlocked ? 'Correspondant débloqué' : 'Correspondant bloqué');
                                } catch (err) {
                                  console.error(err);
                                  showMsgToast('Action impossible.', 'err');
                                }
                                setShowContactMenu(false);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-800 text-zinc-300 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <Ban size={14} className="text-zinc-400" />
                              <span>{userProfile?.blockedUsers?.includes(activeChatOtherUser.id || '') ? 'Débloquer le contact' : 'Bloquer le contact'}</span>
                            </button>
                          )}

                          {activeChat?.type !== 'group' && activeChatOtherUser && activeChatOtherUser.id && (
                            <button
                              type="button"
                              onClick={async () => {
                                const otherId = activeChatOtherUser.id;
                                if (!currentUser || !otherId) return;
                                try {
                                  const userRef = doc(db, 'users', currentUser.uid);
                                  const local: string[] = JSON.parse(localStorage.getItem('audis_blacklist_contacts') || '[]');
                                  const isBlacklisted = userProfile?.blacklist?.includes(otherId) || local.includes(otherId);
                                  if (isBlacklisted) {
                                    await updateDoc(userRef, { blacklist: arrayRemove(otherId) });
                                    localStorage.setItem('audis_blacklist_contacts', JSON.stringify(local.filter((id: string) => id !== otherId)));
                                    showMsgToast('Retiré de la liste noire');
                                  } else {
                                    await updateDoc(userRef, { blacklist: arrayUnion(otherId) });
                                    localStorage.setItem('audis_blacklist_contacts', JSON.stringify([...local, otherId]));
                                    showMsgToast('Ajouté à la liste noire');
                                  }
                                } catch (err) {
                                  console.error(err);
                                  showMsgToast('Action impossible.', 'err');
                                }
                                setShowContactMenu(false);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-800 text-red-400 hover:text-red-300 flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <UserX size={14} />
                              <span>
                                {(userProfile?.blacklist?.includes(activeChatOtherUser.id || '') ||
                                  (JSON.parse(localStorage.getItem('audis_blacklist_contacts') || '[]') as string[]).includes(activeChatOtherUser.id || ''))
                                  ? 'Retirer de la liste noire'
                                  : 'Mettre dans la liste noire'}
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowContactLangPicker(true);
                              setShowContactMenu(false);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-800 text-blue-400 flex items-center gap-2 transition-colors cursor-pointer"
                          >
                            <Languages size={14} />
                            <span>Paramétrage traduction</span>
                          </button>

                          {activeChat?.type !== 'group' && activeChatOtherUser?.id && onOpenSellerProfile && (
                            <button
                              type="button"
                              onClick={() => {
                                if (activeChatOtherUser.id) {
                                  onOpenSellerProfile(activeChatOtherUser.id);
                                }
                                setShowContactMenu(false);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-800 text-zinc-300 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <ShieldCheck size={14} className="text-blue-400" />
                              <span>Voir profil & boutique du vendeur</span>
                            </button>
                          )}
                        </div>

                        {activeChat?.type !== 'group' && (
                          <div className="py-1">
                            <button
                              type="button"
                              onClick={() => {
                                setShowContactMenu(false);
                                if (!activeChatId) return;
                                setConfirmModal({
                                  title: 'Supprimer la discussion',
                                  message: 'Es-tu sûr ? Cette conversation sera définitivement supprimée.',
                                  confirmLabel: 'Oui',
                                  destructive: true,
                                  onConfirm: async () => {
                                    try {
                                      await deleteDoc(doc(db, 'chats', activeChatId));
                                      setActiveChatId(null);
                                      showMsgToast('Discussion supprimée');
                                    } catch (err) {
                                      console.error(err);
                                      showMsgToast('Impossible de supprimer cette discussion.', 'err');
                                    }
                                  }
                                });
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-red-950/40 text-red-400 flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <Trash2 size={14} />
                              <span>Supprimer la discussion</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeChat?.isAi && (
                <button
                  type="button"
                  onClick={() => setShowVendorAi(true)}
                  className="px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold shadow-md cursor-pointer flex items-center gap-1"
                >
                  <Sparkles size={11} />
                  <span>Assistant Vendeur</span>
                </button>
              )}
            </div>
          </header>

          {/* Active Group Call Banner ("Appel en cours • Rejoindre") */}
          {activeChat?.type === 'group' && activeGroupCall && activeGroupCall.status !== 'ended' && (
            <div className="px-3 py-2 bg-emerald-950/90 border-b border-emerald-500/40 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <p className="text-xs font-bold text-emerald-300 truncate">
                  Appel {activeGroupCall.type === 'video' ? 'vidéo' : 'audio'} en cours •{' '}
                  {activeGroupCall.activeParticipants?.length || 1} participant
                  {(activeGroupCall.activeParticipants?.length || 1) > 1 ? 's' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleStartGroupCall(activeGroupCall.type === 'video' ? 'video' : 'audio', activeGroupCall)}
                className="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                Rejoindre
              </button>
            </div>
          )}

          {/* Pinned Order Card when conversation stems from a Live / Direct order */}
          {activeChat?.orderContext && (
            <div className="px-3 py-2 bg-zinc-900/95 border-b border-zinc-800 flex items-center gap-3 shrink-0">
              {activeChat.orderContext.productImage && (
                <img
                  src={activeChat.orderContext.productImage}
                  alt={activeChat.orderContext.productName}
                  className="w-11 h-11 rounded-xl object-cover border border-zinc-700 shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  {activeChat.orderContext.liveId && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                      LIVE
                    </span>
                  )}
                  <span className="text-xs font-bold text-white truncate">
                    {activeChat.orderContext.productName}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  {activeChat.orderContext.quantity} x {activeChat.orderContext.productPrice}{' '}
                  {activeChat.orderContext.currency || 'USD'} ={' '}
                  <strong className="text-emerald-400">
                    {activeChat.orderContext.totalAmount} {activeChat.orderContext.currency || 'USD'}
                  </strong>
                  {activeChat.orderContext.liveTitle ? ` • ${activeChat.orderContext.liveTitle}` : ''}
                </div>
              </div>
              <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                {activeChat.orderContext.status || 'en_attente'}
              </span>
            </div>
          )}

          {/* AUDIS.AI Daily Quota Top Banner (Inside AI Space Only) */}
          {activeChatId === 'audis_ai_chat' && (
            <div className="px-3 py-2 bg-zinc-900/95 border-b border-zinc-800/80 flex items-center justify-between gap-2 text-[11px] shrink-0">
              {isPaidAiActive ? (
                <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                  <Sparkles size={12} />
                  <span>Messages illimités (Abonnement AUDIS.AI actif)</span>
                </span>
              ) : (aiLimitReached || aiQuota.isReached) ? (
                <div className="flex-1 flex items-center justify-between gap-2">
                  <span className="text-amber-300 font-semibold leading-snug">
                    Tu as atteint tes 15 messages gratuits aujourd&apos;hui, repasse demain ou passe à l&apos;abonnement pour illimité.
                  </span>
                  {onOpenSubscription && (
                    <button
                      type="button"
                      onClick={() => onOpenSubscription({ initialPack: 'ia' })}
                      className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      Payer
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-zinc-300 font-medium">
                  Il te reste <strong className="text-blue-400">{aiQuota.remaining}</strong> messages aujourd&apos;hui
                </span>
              )}
            </div>
          )}

          </div>

          {/* Full-Bleed Scrollable Messages Layer (scrolls ABOVE static wallpaper and BEHIND blurred header & footer) */}
          <main
            className="absolute inset-0 z-10 overflow-y-auto overscroll-contain px-2 sm:px-3 space-y-2.5 bg-transparent"
            style={{
              paddingTop: `calc(max(var(--safe-top, 0px), 10px) + ${chatTopInsetExtraPx}px)`,
              paddingBottom: `calc(max(var(--safe-bottom, 0px), 12px) + ${chatBottomInsetExtraPx}px)`
            }}
          >
            {displayedMessages.length === 0 && !aiThinking ? (
              <div className="text-center py-16 text-zinc-500 space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
                  <MessageSquare size={22} />
                </div>
                <p className="text-xs font-semibold">Aucun message pour l&apos;instant</p>
                <p className="text-[11px] max-w-xs mx-auto">
                  Envoyez un message texte, une note vocale ou un fichier pour démarrer la discussion.
                </p>
              </div>
            ) : (
              displayedMessages.map((msg) => {
                if (msg.type === 'system') {
                  return (
                    <div key={msg.id} className="text-[11px] text-zinc-400 italic text-center my-1.5 px-4 select-none">
                      {msg.text}
                    </div>
                  );
                }

                const isMe = msg.senderId === currentUser?.uid;
                const isAiSender = msg.senderId === 'audis_ai';
                const time = msg.createdAt?.toDate
                  ? msg.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : msg.localPending
                  ? new Date(msg.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '';
                const isReadMessage = Boolean(msg.read || (msg as any).isRead);

                const activeSwipeDx = swipeReplyState?.msgId === msg.id ? swipeReplyState.dx : 0;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col group relative ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    {/* Swipe-right Reply Arrow Indicator */}
                    {activeSwipeDx > 8 && (
                      <div
                        className="absolute left-1 top-1/2 -translate-y-1/2 z-0 flex items-center justify-center w-8 h-8 rounded-full bg-zinc-800/90 border border-zinc-700 text-blue-400 pointer-events-none"
                        style={{ opacity: Math.min(1, activeSwipeDx / 52) }}
                      >
                        <Forward size={15} />
                      </div>
                    )}

                    {/* Message Bubble Container - Long Press (500ms) opens Action Modal; Swipe Right triggers Reply */}
                    <div
                      onTouchStart={(e) => {
                        const t = e.touches[0];
                        if (t) {
                          handleLongPressStart(msg.id, t.clientX, t.clientY);
                          if (!msg.deletedForAll) {
                            swipeStartRef.current = {
                              msgId: msg.id,
                              x: t.clientX,
                              y: t.clientY,
                              active: false,
                              lockedScroll: false,
                              triggeredVibrate: false
                            };
                          }
                        }
                      }}
                      onTouchMove={(e) => {
                        const t = e.touches[0];
                        if (!t) return;
                        handleLongPressMove(t.clientX, t.clientY);

                        const sw = swipeStartRef.current;
                        if (sw && sw.msgId === msg.id && !sw.lockedScroll) {
                          const dx = t.clientX - sw.x;
                          const dy = t.clientY - sw.y;
                          if (!sw.active) {
                            if (Math.abs(dy) > 14 && Math.abs(dy) >= Math.abs(dx)) {
                              sw.lockedScroll = true;
                              return;
                            }
                            if (dx > 12 && dx > Math.abs(dy) * 1.3) {
                              sw.active = true;
                            }
                          }
                          if (sw.active) {
                            const clamped = Math.max(0, Math.min(72, dx));
                            setSwipeReplyState({ msgId: msg.id, dx: clamped });
                            if (clamped >= 52 && !sw.triggeredVibrate) {
                              sw.triggeredVibrate = true;
                              try { navigator.vibrate?.(20); } catch {}
                            }
                          }
                        }
                      }}
                      onTouchEnd={() => {
                        handleLongPressEnd();
                        const sw = swipeStartRef.current;
                        swipeStartRef.current = null;
                        if (sw && sw.msgId === msg.id && sw.active && swipeReplyState && swipeReplyState.dx >= 52) {
                          setReplyMessage({
                            ...msg,
                            text: buildReplyPreviewText(msg)
                          });
                        }
                        setSwipeReplyState(null);
                      }}
                      onTouchCancel={() => {
                        handleLongPressEnd();
                        swipeStartRef.current = null;
                        setSwipeReplyState(null);
                      }}
                      onMouseDown={(e) => {
                        if (e.button === 0) handleLongPressStart(msg.id, e.clientX, e.clientY);
                      }}
                      onMouseMove={(e) => handleLongPressMove(e.clientX, e.clientY)}
                      onMouseUp={handleLongPressEnd}
                      onMouseLeave={handleLongPressEnd}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setModalSwipeY(0);
                        setActiveMessageAction(msg.id);
                      }}
                      style={{
                        transform: activeSwipeDx > 0 ? `translateX(${activeSwipeDx}px)` : undefined,
                        transition: activeSwipeDx > 0 ? 'none' : 'transform 160ms ease-out'
                      }}
                      className={`relative z-10 max-w-[85%] sm:max-w-md rounded-2xl px-3.5 py-1.5 shadow-sm transition-colors select-none ${
                        msg.deletedForAll
                          ? 'bg-zinc-900/70 border border-zinc-800/80 text-zinc-400'
                          : isMe
                          ? 'bg-blue-600 text-white rounded-tr-none'
                          : isAiSender
                          ? 'bg-gradient-to-br from-indigo-950 via-zinc-900 to-zinc-900 border border-blue-500/30 text-zinc-100 rounded-tl-none'
                          : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-tl-none'
                      }`}
                    >
                      {/* Sender Name in group / channel */}
                      {!isMe && !isAiSender && activeChat?.type === 'group' && (
                        <span className="text-[10px] font-bold text-blue-400 block mb-0.5">
                          {msg.senderName}
                        </span>
                      )}

                      {/* Forwarded label */}
                      {msg.forwarded && !msg.deletedForAll && (
                        <div className="text-[10px] italic opacity-75 flex items-center gap-1 mb-0.5">
                          <Forward size={10} />
                          <span>Transféré</span>
                        </div>
                      )}

                      {/* Quoted / Replied message preview */}
                      {msg.replyTo && !msg.deletedForAll && (
                        <div className="p-2 mb-1.5 rounded-xl bg-black/20 border-l-2 border-white/60 text-[11px] text-zinc-200">
                          <span className="font-bold block text-[10px]">{msg.replyTo.senderName}</span>
                          <p className="truncate opacity-80">{msg.replyTo.text}</p>
                        </div>
                      )}

                      {msg.deletedForAll ? (
                        <p className="text-xs italic text-zinc-400 flex items-center gap-1.5 py-0.5">
                          <Ban size={12} />
                          <span>Ce message a été supprimé</span>
                        </p>
                      ) : (
                        <>
                          {(() => {
                            const rawDirectUrl =
                              msg.localObjectUrl ||
                              (msg as any).url ||
                              (typeof msg.fileUrl === 'string' && msg.fileUrl.startsWith('http') ? msg.fileUrl : '');
                            const resolvedMediaUrl =
                              rawDirectUrl ||
                              getWorkerMediaUrl(msg.r2Key || msg.mediaKey || msg.fileUrl, currentUser?.uid);
                            if (!resolvedMediaUrl) return null;

                            // 1) VIEW ONCE (Images & Videos ONLY)
                            if (msg.viewOnce && (msg.type === 'image' || msg.type === 'video')) {
                              const isVid = msg.type === 'video';
                              const hasOpened = Boolean(msg.viewOnceOpenedBy && msg.viewOnceOpenedBy.length > 0);
                              const isExpired =
                                Boolean(msg.viewOnceExpired) ||
                                Boolean(msg.viewOnceExpiredBy && msg.viewOnceExpiredBy.length > 0);

                              if (isMe) {
                                return (
                                  <div className="flex items-center gap-2.5 py-1.5 px-2.5 my-1 rounded-xl bg-black/25 border border-white/15">
                                    <span className="w-6 h-6 rounded-full border border-white/60 flex items-center justify-center text-[10px] font-black shrink-0">
                                      {isExpired ? <EyeOff size={13} /> : '1'}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold leading-tight">
                                        {isExpired
                                          ? 'Vue unique expirée'
                                          : hasOpened
                                          ? 'Vu'
                                          : isVid
                                          ? 'Vidéo à vue unique'
                                          : 'Photo à vue unique'}
                                      </p>
                                      {msg.text && !isExpired && (
                                        <p className="text-[10px] opacity-80 truncate">{msg.text}</p>
                                      )}
                                    </div>
                                  </div>
                                );
                              }

                              if (isExpired) {
                                return (
                                  <div className="flex items-center gap-2 py-1.5 px-2.5 my-1 rounded-xl bg-black/25 text-zinc-400 italic text-xs">
                                    <EyeOff size={15} className="shrink-0" />
                                    <span>{isVid ? 'Vidéo vue une fois' : 'Photo vue une fois'}</span>
                                  </div>
                                );
                              }

                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!activeMessageAction) {
                                      void handleOpenViewOnceMessage(msg, resolvedMediaUrl);
                                    }
                                  }}
                                  className="flex items-center gap-2.5 py-2 px-3 my-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 transition-colors cursor-pointer"
                                >
                                  <span className="w-6 h-6 rounded-full border-2 border-emerald-400 flex items-center justify-center text-[11px] font-black text-emerald-300 shrink-0">
                                    1
                                  </span>
                                  <div className="text-left">
                                    <p className="text-xs font-bold flex items-center gap-1.5">
                                      {isVid ? <Film size={13} /> : <ImageIcon size={13} />}
                                      <span>{isVid ? 'Vidéo' : 'Photo'}</span>
                                    </p>
                                    <p className="text-[10px] text-emerald-300/80">
                                      Vue unique • appuyer pour voir
                                    </p>
                                  </div>
                                </button>
                              );
                            }

                            // 2) IMAGES & ANIMATED GIFs (Respect autoDownloadImages)
                            if (msg.type === 'image') {
                              const isGifMsg = Boolean(
                                msg.isGif ||
                                msg.fileMime === 'image/gif' ||
                                msg.fileName?.toLowerCase().endsWith('.gif')
                              );
                              const canLoadImage =
                                isMe ||
                                msg.localPending ||
                                manuallyDownloadedIds.has(msg.id) ||
                                shouldAutoDownloadMedia('image', msgSettings);

                              if (!canLoadImage) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManuallyDownloadedIds((prev) => new Set(prev).add(msg.id))
                                    }
                                    className="w-full my-1 p-3 rounded-xl bg-black/35 hover:bg-black/50 border border-white/15 flex items-center gap-2.5 text-left cursor-pointer"
                                  >
                                    <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0">
                                      <Download size={16} />
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-xs font-bold text-white block">
                                        Télécharger la photo
                                      </span>
                                      <span className="text-[10px] text-zinc-400 block">
                                        {msg.fileSize ? formatFileSizeLabel(msg.fileSize) : 'Appuyer pour charger'}
                                      </span>
                                    </div>
                                  </button>
                                );
                              }

                              return (
                                <div
                                  onClick={() => {
                                    if (activeMessageAction) return;
                                    const imgIdx = chatViewerImages.findIndex((vi) => vi.id === msg.id);
                                    setMediaViewerState({
                                      images:
                                        chatViewerImages.length > 0
                                          ? chatViewerImages
                                          : [
                                              {
                                                id: msg.id,
                                                url: resolvedMediaUrl,
                                                isGif: isGifMsg,
                                                senderName: msg.senderName,
                                                timeLabel: time,
                                                fileName: msg.fileName
                                              }
                                            ],
                                      initialIndex: imgIdx >= 0 ? imgIdx : 0
                                    });
                                  }}
                                  className="relative rounded-xl overflow-hidden my-1 bg-black/40 cursor-pointer"
                                >
                                  <img
                                    src={resolvedMediaUrl}
                                    alt={isGifMsg ? 'GIF animé' : 'Média'}
                                    className="w-full max-h-64 object-cover"
                                  />
                                  {isGifMsg && (
                                    <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/20 text-[9px] font-black text-white tracking-wider uppercase">
                                      GIF
                                    </span>
                                  )}
                                </div>
                              );
                            }

                            // 3) SHAPED AUDIO-VIDEO OR NORMAL VIDEO (Respect autoDownloadVideos)
                            if (msg.type === 'video') {
                              const canLoadVideo =
                                isMe ||
                                msg.localPending ||
                                manuallyDownloadedIds.has(msg.id) ||
                                shouldAutoDownloadMedia('video', msgSettings);

                              if (!canLoadVideo) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManuallyDownloadedIds((prev) => new Set(prev).add(msg.id))
                                    }
                                    className="w-full my-1 p-3 rounded-xl bg-black/35 hover:bg-black/50 border border-white/15 flex items-center gap-2.5 text-left cursor-pointer"
                                  >
                                    <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center shrink-0">
                                      <Download size={16} />
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-xs font-bold text-white block">
                                        Télécharger la vidéo
                                      </span>
                                      <span className="text-[10px] text-zinc-400 block">
                                        {msg.fileSize ? formatFileSizeLabel(msg.fileSize) : 'Appuyer pour charger'}
                                      </span>
                                    </div>
                                  </button>
                                );
                              }

                              if (msg.videoShape) {
                                const shapeDef = getShapeById(msg.videoShape);
                                return (
                                  <div
                                    onClick={() => {
                                      if (activeMessageAction) return;
                                      setShapePlayerState({
                                        url: resolvedMediaUrl,
                                        shapeId: msg.videoShape!,
                                        senderName: msg.senderName,
                                        fileName: msg.fileName
                                      });
                                    }}
                                    className="relative w-48 h-48 sm:w-56 sm:h-56 my-1.5 mx-auto cursor-pointer group/shape"
                                  >
                                    <div
                                      className="w-full h-full bg-black overflow-hidden"
                                      style={getShapeMaskStyle(msg.videoShape)}
                                    >
                                      <video
                                        src={resolvedMediaUrl}
                                        muted
                                        playsInline
                                        preload="metadata"
                                        className="w-full h-full object-cover"
                                      />
                                    </div>
                                    {shapeDef && (
                                      <svg
                                        viewBox="0 0 100 100"
                                        preserveAspectRatio="none"
                                        className="pointer-events-none absolute inset-0 w-full h-full"
                                      >
                                        <path d={shapeDef.path} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2.2" />
                                      </svg>
                                    )}
                                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                      <div className="w-12 h-12 rounded-full bg-black/65 border border-white/40 flex items-center justify-center text-white shadow-xl group-hover/shape:scale-110 transition-transform">
                                        <Play size={20} className="ml-0.5 fill-white" />
                                      </div>
                                    </div>
                                  </div>
                                );
                              }
                              return (
                                <div className="rounded-xl overflow-hidden my-1 bg-black">
                                  <video src={resolvedMediaUrl} controls className="w-full max-h-64 object-contain" />
                                </div>
                              );
                            }

                            if (msg.type === 'audio') {
                              const canLoadAudio =
                                isMe ||
                                msg.localPending ||
                                manuallyDownloadedIds.has(msg.id) ||
                                shouldAutoDownloadMedia('audio', msgSettings);

                              if (!canLoadAudio) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManuallyDownloadedIds((prev) => new Set(prev).add(msg.id))
                                    }
                                    className="w-full my-1 p-2.5 rounded-xl bg-black/35 hover:bg-black/50 border border-white/15 flex items-center gap-2.5 text-left cursor-pointer"
                                  >
                                    <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                                      <Download size={14} />
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-xs font-bold text-white block">
                                        Télécharger la note vocale
                                      </span>
                                      <span className="text-[10px] text-zinc-400 block">
                                        Appuyer pour écouter
                                      </span>
                                    </div>
                                  </button>
                                );
                              }

                              return (
                                <div className="py-1">
                                  <WhatsAppAudioPlayer
                                    src={resolvedMediaUrl}
                                    duration={msg.audioDuration}
                                    senderName={msg.senderName || 'Audio'}
                                    senderPhoto={msg.senderPhoto}
                                    isOwn={isMe}
                                    isRead={msgSettings.readReceiptsEnabled === false ? false : isReadMessage}
                                  />
                                </div>
                              );
                            }

                            // 4) FILES / DOCUMENTS (Click opens in-app Word/PDF/Office reader; Download button right on card)
                            if (msg.type === 'file') {
                              const ext = (msg.fileName || '').split('.').pop()?.toUpperCase() || 'DOC';
                              const isExcel = ['XLS', 'XLSX', 'CSV'].includes(ext);
                              const isPpt = ['PPT', 'PPTX'].includes(ext);
                              const badgeColor = ext === 'PDF'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : isExcel
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : isPpt
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : 'bg-sky-500/20 text-sky-300 border-sky-500/40';

                              return (
                                <div
                                  onClick={() => {
                                    if (activeMessageAction) return;
                                    setDocViewerState({
                                      url: resolvedMediaUrl,
                                      fileName: msg.fileName || 'Document AUDIS',
                                      fileSize: msg.fileSize,
                                      fileMime: msg.fileMime
                                    });
                                  }}
                                  className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-black/25 hover:bg-black/35 border border-white/10 transition-colors my-1 text-xs cursor-pointer"
                                >
                                  <div className={`w-9 h-9 rounded-xl border flex flex-col items-center justify-center shrink-0 ${badgeColor}`}>
                                    {isExcel ? (
                                      <FileSpreadsheet size={15} />
                                    ) : isPpt ? (
                                      <Presentation size={15} />
                                    ) : (
                                      <FileText size={15} />
                                    )}
                                    <span className="text-[7px] font-black leading-none mt-0.5">{ext.slice(0, 4)}</span>
                                  </div>
                                  <div className="min-w-0 flex-1 text-left">
                                    <p className="truncate font-bold">{msg.fileName || 'Document'}</p>
                                    <p className="text-[10px] opacity-75">
                                      {formatFileSizeLabel(msg.fileSize)} • Lire dans AUDIS
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (!activeMessageAction) void handleDownloadChatMedia(msg);
                                    }}
                                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0 cursor-pointer"
                                    title="Télécharger le fichier"
                                  >
                                    <Download size={14} />
                                  </button>
                                </div>
                              );
                            }
                            return null;
                          })()}

                          {/* Call Log */}
                          {msg.type === 'call' && (
                            <div className="flex items-center gap-2.5 py-1 px-1">
                              <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                  msg.callStatus === 'missed'
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : 'bg-emerald-500/20 text-emerald-400'
                                }`}
                              >
                                {msg.callStatus === 'missed' ? <PhoneMissed size={16} /> : <PhoneCall size={16} />}
                              </div>
                              <div className="flex flex-col">
                                <span
                                  className={`text-xs font-bold leading-tight ${
                                    msg.callStatus === 'missed' ? 'text-rose-400' : 'text-emerald-400'
                                  }`}
                                >
                                  {msg.text || (msg.callStatus === 'missed' ? 'Appel manqué' : 'Appel')}
                                </span>
                                <span className="text-[10px] text-zinc-400 mt-0.5">
                                  {msg.callType === 'video' ? 'Appel vidéo' : 'Appel audio'}
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Text content (caption hidden inside bubble when View Once is expired) */}
                          {msg.text && msg.type !== 'call' && !(msg.viewOnce && msg.viewOnceExpired) && (
                            <div>
                              <p className={`${bubbleFontSizeClass} leading-relaxed whitespace-pre-wrap select-text`}>
                                {msg.text.replace('[ACTION_RETRY]', '').trim()}
                              </p>
                              {msg.text.includes('[ACTION_RETRY]') && (
                                <button
                                  type="button"
                                  onClick={() => handleRetryLastAiPrompt(msg.id)}
                                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                                >
                                  <RotateCcw size={13} />
                                  <span>RÉESSAYER</span>
                                </button>
                              )}
                            </div>
                          )}

                          {/* Translated text if available */}
                          {msg.translatedText &&
                            Object.entries(msg.translatedText).map(([lang, tr]) => (
                              <div key={lang} className="mt-1.5 pt-1 border-t border-white/10 text-[11px] text-blue-200">
                                <span className="font-bold text-[10px] text-blue-300 not-italic uppercase tracking-wider">
                                  [{lang}] :{' '}
                                </span>
                                <span className="italic">{tr}</span>
                              </div>
                            ))}
                        </>
                      )}

                      {/* Sticky reaction badge on corner of bubble */}
                      {msg.reactions && Object.keys(msg.reactions).length > 0 && !msg.deletedForAll && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedReactionMsg(msg);
                          }}
                          className="absolute -bottom-2.5 right-2 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700/80 shadow-md text-[10px] cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                          title="Voir qui a réagi"
                        >
                          {Object.entries(msg.reactions).map(([emo, uids]) => (
                            uids && uids.length > 0 && (
                              <span key={emo} className="flex items-center gap-0.5 text-zinc-200">
                                <span>{emo}</span>
                                {uids.length > 1 && <span className="text-[9px] font-bold text-zinc-400">{uids.length}</span>}
                              </span>
                            )
                          ))}
                        </button>
                      )}
                    </div>

                    {/* Time, Offline Outbox Retry & Blue Read Checkmarks */}
                    <div className={`flex items-center gap-1.5 mt-0.5 px-1.5 text-[9px] text-zinc-400 select-none ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <span>{time}</span>
                      {isMe && (
                        msg.localPending ? (
                          msg.localStatus === 'failed' ? (
                            <button
                              type="button"
                              onClick={() => {
                                const found = outboxItems.find((o) => o.localId === msg.id);
                                if (found) void deliverSingleOutboxItem(found);
                              }}
                              className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
                            >
                              <AlertCircle size={11} />
                              <span>Réessayer</span>
                            </button>
                          ) : (
                            <span title="En attente de connexion" className="inline-flex items-center gap-0.5 text-amber-400">
                              <Clock size={11} className="animate-pulse" />
                              <span>En attente</span>
                            </span>
                          )
                        ) : (
                          <span title={msgSettings.readReceiptsEnabled !== false && isReadMessage ? 'Lu' : msg.delivered ? 'Reçu' : 'Envoyé'} className="inline-flex items-center">
                            {msgSettings.readReceiptsEnabled !== false && isReadMessage ? (
                              /* 2 V BLEUS quand lu */
                              <CheckCheck size={13} className="text-sky-400 font-bold" />
                            ) : msg.delivered ? (
                              <CheckCheck size={12} className="text-zinc-400" />
                            ) : (
                              <Check size={12} className="text-zinc-500" />
                            )}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Dynamic Live Typing / Recording Indicator inside Chat */}
            {activeChatId !== 'audis_ai_chat' && activeChatTyping && (
              <div className="flex flex-col items-start animate-in fade-in">
                <div className="rounded-2xl rounded-tl-none px-3.5 py-2 bg-zinc-900/95 border border-zinc-800 shadow-sm flex items-center gap-2">
                  {activeChatTyping.mode === 'recording' ? (
                    <>
                      <Mic size={14} className="text-rose-500 animate-pulse shrink-0" />
                      <div className="flex items-end gap-0.5 h-3">
                        <span className="w-0.5 h-2 bg-rose-400 rounded-full animate-bounce" />
                        <span className="w-0.5 h-3 bg-rose-400 rounded-full animate-bounce" style={{ animationDelay: '0.12s' }} />
                        <span className="w-0.5 h-1.5 bg-rose-400 rounded-full animate-bounce" style={{ animationDelay: '0.24s' }} />
                      </div>
                      <span className="text-[11px] font-semibold text-rose-300">{activeChatTyping.label}</span>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" />
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0.15s' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0.3s' }} />
                      </div>
                      <span className="text-[11px] font-medium text-emerald-300">{activeChatTyping.label}</span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Temporary Gray Thinking Bubble with Mirror Sweep + 800ms Cycling Sub-Status */}
            {activeChatId === 'audis_ai_chat' && aiThinking && (
              <div className="flex flex-col items-start animate-in fade-in">
                <div className="max-w-[85%] sm:max-w-md rounded-2xl rounded-tl-none px-3.5 py-2.5 bg-zinc-800/80 border border-zinc-700/60 shadow-sm">
                  <div className="text-xs font-bold audis-mirror-text select-none">
                    AUDIS.AI réfléchit{'.'.repeat(aiDotsIndex)}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1 select-none">
                    {
                      [
                        'Je vérifie les produits en stock...',
                        'Je cherche la boutique...',
                        'Je prépare la réponse...'
                      ][aiSubStepIndex]
                    }
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </main>

          {/* FIXED Bottom Composer Stack (WhatsApp style: messages scroll behind the translucent blurred bar) */}
          <div className="absolute bottom-0 inset-x-0 z-30 flex flex-col">

          {/* Replying banner */}
          {replyMessage && (
            <div className="px-4 py-2 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-300">
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-blue-400 block">
                  Réponse à {replyMessage.senderName}
                </span>
                <p className="truncate opacity-80">{replyMessage.text}</p>
              </div>
              <button type="button" onClick={() => setReplyMessage(null)} className="text-zinc-500 hover:text-white p-1">
                <X size={15} />
              </button>
            </div>
          )}

          {/* Quick Replies Popup when user types "/" */}
          {showQuickReplies && (
            <div className="mx-4 mb-2 p-2 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-xl flex items-center gap-2 overflow-x-auto text-xs">
              <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider pl-2">Raccourcis:</span>
              {[
                { tag: '/prix', text: 'Le prix est de 10$ (ou équivalent en Francs Congolais). Paiement via Mobile Money ou en main propre.' },
                { tag: '/livraison', text: 'Livraison possible à Goma via motard sous 1 heure pour 1$ à 2$.' },
                { tag: '/merci', text: 'Merci pour votre confiance sur AUDIS !' }
              ].map((qr) => (
                <button
                  key={qr.tag}
                  type="button"
                  onClick={() => {
                    setInputText(qr.text);
                    if (messageInputRef.current) {
                      messageInputRef.current.innerText = qr.text;
                      messageInputRef.current.focus();
                    }
                    setShowQuickReplies(false);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-amber-300 font-mono font-bold cursor-pointer"
                >
                  {qr.tag}
                </button>
              ))}
            </div>
          )}

          {(sendingAudio || uploadingAttachment || audioSendError) && (
            <div className={`mx-3 mb-2 px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 ${
              audioSendError
                ? 'bg-rose-500/15 border border-rose-500/30 text-rose-300'
                : 'bg-blue-500/15 border border-blue-500/30 text-blue-200'
            }`}>
              {audioSendError ? (
                <button
                  type="button"
                  onClick={() => {
                    setAudioSendError(null);
                    void startAudioRecording();
                  }}
                  className="truncate text-left underline cursor-pointer"
                >
                  {audioSendError}
                </button>
              ) : (
                <span className="truncate">
                  {sendingAudio ? 'Envoi de la note vocale en cours...' : 'Envoi du fichier en cours...'}
                </span>
              )}
              {audioSendError && (
                <button
                  type="button"
                  onClick={() => setAudioSendError(null)}
                  className="text-rose-200 hover:text-white shrink-0 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {/* Bottom Chat Input Bar */}
          <footer
            className={`relative shrink-0 p-3 border-t border-zinc-800/70 backdrop-blur-md ${
              activeWallpaperUrl ? 'bg-zinc-950/65' : 'bg-zinc-950/86'
            }`}
            style={{ paddingBottom: 'max(var(--safe-bottom, 0px), 12px)' }}
          >
            {isRecordingAudio ? (
              /* Active Voice Recording Bar with 3 Voice Cleaners */
              <div className="flex items-center justify-between gap-3 p-2 rounded-2xl bg-zinc-900 border border-zinc-800 animate-in fade-in">
                <button
                  type="button"
                  onClick={cancelAudioRecording}
                  className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  title="Supprimer la note vocale"
                >
                  <Trash2 size={18} />
                </button>

                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                  <span className="text-xs font-mono font-bold text-white">
                    {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                  </span>
                  <span className="text-[10px] text-zinc-400">(Filtres HD actifs)</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePauseAudio}
                    className="p-2 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    {isAudioPaused ? <Play size={16} /> : <Pause size={16} />}
                  </button>

                  <button
                    type="button"
                    onClick={sendAudioRecording}
                    className="p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md cursor-pointer"
                    title="Envoyer la note vocale"
                  >
                    <Send size={16} />
                  </button>
                </div>
              </div>
            ) : ((activeChat?.isOfficial || activeChat?.id === 'audis_official_chat' || activeChat?.id === 'audis_official_channel') && currentUser?.email !== 'jokajoko141@gmail.com') ? (
              <div className="py-3 px-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 text-center flex items-center justify-center gap-2 text-xs font-semibold text-zinc-400 select-none">
                <Lock size={14} className="text-amber-400" />
                <span>{activeChat?.type === 'channel' ? "Seule AUDIS peut écrire dans cette chaîne" : "Seule AUDIS peut écrire ici"}</span>
              </div>
            ) : (activeChat?.type === 'channel' && activeChat.createdBy !== currentUser?.uid && currentUser?.email !== 'jokajoko141@gmail.com') ? (
              <div className="py-3 px-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 text-center flex items-center justify-center gap-2 text-xs font-semibold text-zinc-400 select-none">
                <Lock size={14} className="text-zinc-500" />
                <span>Seul le créateur peut écrire dans cette chaîne</span>
              </div>
            ) : (activeChat?.type === 'group' && activeChat.onlyAdminsCanPost && !isUserGroupAdmin) ? (
              <div className="py-3 px-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-center text-xs text-zinc-400">
                Seuls les administrateurs peuvent envoyer des messages dans ce groupe.
              </div>
            ) : (activeChatId === 'audis_ai_chat' && !isPaidAiActive && (aiLimitReached || aiQuota.isReached)) ? (
              <div className="py-2.5 px-3.5 rounded-2xl bg-zinc-900 border border-amber-500/40 flex items-center justify-between gap-2 text-xs">
                <span className="text-amber-300 font-semibold leading-snug">
                  Tu as atteint tes 15 messages gratuits aujourd&apos;hui, repasse demain ou passe à l&apos;abonnement pour illimité.
                </span>
                {onOpenSubscription && (
                  <button
                    type="button"
                    onClick={() => onOpenSubscription({ initialPack: 'ia' })}
                    className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shrink-0 cursor-pointer"
                  >
                    Payer
                  </button>
                )}
              </div>
            ) : (
              /* Standard Sleek Input Bar */
              <div className="flex items-end gap-1.5 relative">
                {/* Attachment Epingle Button (opens top-level z-[95]/z-[96] vertical 3-option menu) */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    disabled={uploadingAttachment}
                    onClick={() => setShowAttachmentMenu((v) => !v)}
                    className={`p-2.5 rounded-2xl border transition-colors cursor-pointer shrink-0 ${
                      showAttachmentMenu
                        ? 'bg-blue-600/20 border-blue-500 text-blue-400'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                    title="Images, Vidéos ou Fichiers"
                  >
                    <Paperclip size={17} />
                  </button>
                </div>

                {/* Rich GIF-capable contentEditable input field (accepts Keyboard GIFs + Paste + Text) */}
                <div className="flex-1 relative flex items-center min-w-0">
                  {!inputText && (
                    <span className="pointer-events-none absolute left-3.5 top-2.5 text-xs text-zinc-500 truncate right-3 select-none">
                      {replyMessage
                        ? 'Répondre à...'
                        : activeChat?.isAi
                        ? 'Posez votre question à AUDIS.AI...'
                        : activeChat?.isOfficial
                        ? 'Lecture seule (Compte officiel)'
                        : 'Écrire un message AUDIS...'}
                    </span>
                  )}
                  <div
                    ref={messageInputRef}
                    role="textbox"
                    aria-multiline="true"
                    spellCheck={true}
                    tabIndex={0}
                    style={{ WebkitUserSelect: 'text', userSelect: 'text' }}
                    contentEditable={!(activeChat?.isOfficial && currentUser?.email !== 'jokajoko141@gmail.com')}
                    suppressContentEditableWarning
                    onInput={(e) => {
                      const el = e.currentTarget;
                      // Intercept any GIF/Image inserted directly by mobile keyboard into contentEditable
                      const imgEl = el.querySelector('img');
                      if (imgEl && imgEl.src) {
                        const imgSrc = imgEl.src;
                        imgEl.remove();
                        fetch(imgSrc)
                          .then((r) => r.blob())
                          .then((blob) => {
                            const mime = blob.type || 'image/gif';
                            const ext = mime.includes('gif') ? 'gif' : mime.includes('png') ? 'png' : 'jpg';
                            const f = new File([blob], `AUDIS_gif_${Date.now()}.${ext}`, { type: mime });
                            return handleKeyboardGifOrImage(f);
                          })
                          .catch(() => {});
                      }
                      const val = (el.innerText || '').replace(/\u00A0/g, ' ');
                      const cleanVal = val === '\n' ? '' : val;
                      setInputText(cleanVal);
                      setShowQuickReplies(cleanVal.startsWith('/'));
                      updateMyTypingStatus(cleanVal.trim() ? 'typing' : null);
                    }}
                    onBeforeInput={(e: any) => {
                      const dt = e.dataTransfer || e.nativeEvent?.dataTransfer;
                      const imgFile = extractImageFileFromDataTransfer(dt);
                      if (imgFile) {
                        e.preventDefault();
                        void handleKeyboardGifOrImage(imgFile);
                      }
                    }}
                    onPaste={(e) => {
                      const imgFile = extractImageFileFromDataTransfer(e.clipboardData);
                      if (imgFile) {
                        e.preventDefault();
                        void handleKeyboardGifOrImage(imgFile);
                        return;
                      }
                      const htmlData = e.clipboardData?.getData('text/html') || '';
                      const imgMatch = htmlData.match(/<img[^>]+src=["']([^"']+)["']/i);
                      if (imgMatch?.[1]) {
                        e.preventDefault();
                        fetch(imgMatch[1])
                          .then((r) => r.blob())
                          .then((blob) => {
                            const mime = blob.type || 'image/gif';
                            const ext = mime.includes('gif') ? 'gif' : mime.includes('png') ? 'png' : 'jpg';
                            const f = new File([blob], `AUDIS_gif_${Date.now()}.${ext}`, { type: mime });
                            return handleKeyboardGifOrImage(f);
                          })
                          .catch(() => {});
                        return;
                      }
                      e.preventDefault();
                      const plain = e.clipboardData?.getData('text/plain') || '';
                      if (plain) {
                        document.execCommand('insertText', false, plain);
                      }
                    }}
                    onDrop={(e) => {
                      const imgFile = extractImageFileFromDataTransfer(e.dataTransfer);
                      if (imgFile) {
                        e.preventDefault();
                        void handleKeyboardGifOrImage(imgFile);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    className="w-full min-h-[38px] max-h-24 overflow-y-auto px-3.5 py-2 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500 leading-relaxed transition-all whitespace-pre-wrap break-words"
                  />
                </div>

                {/* Geometric Shapes Audio-Video Button (strictly to the left of Mic/Send) */}
                <button
                  type="button"
                  disabled={uploadingAttachment}
                  onClick={() => setShowShapeRecorder(true)}
                  className="p-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-purple-400 hover:border-purple-500/60 transition-all cursor-pointer shrink-0"
                  title="Audio-vidéo en forme géométrique"
                >
                  <Shapes size={17} />
                </button>

                {/* Send or Voice Record Microphone button */}
                {inputText.trim() ? (
                  <button
                    type="button"
                    onClick={() => handleSendMessage()}
                    className="p-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white shadow-lg transition-all cursor-pointer shrink-0"
                  >
                    <Send size={17} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startAudioRecording}
                    className="p-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-blue-400 hover:border-blue-500 transition-all cursor-pointer shrink-0"
                    title="Enregistrer note vocale HD"
                  >
                    <Mic size={17} />
                  </button>
                )}
              </div>
            )}
          </footer>
          </div>
        </div>
  ) : null;

  const listTopControlsNode = (
    <>
          {/* Header */}
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black text-white tracking-tight">Messageries</h1>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Broadcast */}
              <button
                type="button"
                onClick={() => setShowBroadcast(true)}
                className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-amber-400 transition-colors cursor-pointer"
                title="Liste de Diffusion Vendeur"
              >
                <Radio size={16} />
              </button>

              {/* Add contact by email */}
              <button
                type="button"
                onClick={() => setShowAddContact(true)}
                className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                title="Ajouter un contact par email"
              >
                <Plus size={16} />
              </button>

              {/* Messaging Settings */}
              {onOpenMessagingSettings && (
                <button
                  type="button"
                  onClick={onOpenMessagingSettings}
                  className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  title="Paramètres Messagerie"
                >
                  <Settings size={16} />
                </button>
              )}
            </div>
          </header>

          {/* Search bar */}
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par nom ou email..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* REQ 7: 4 TOP TABS: Discussion | Groupe | Chaînes | Appels */}
          <div className="grid grid-cols-4 p-1 bg-zinc-900 rounded-2xl border border-zinc-800 text-xs font-bold gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('discussions')}
              className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer text-[11px] sm:text-xs ${
                activeTab === 'discussions' ? 'bg-blue-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <MessageSquare size={13} />
              <span className="truncate">Discussion</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('groupes')}
              className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer text-[11px] sm:text-xs ${
                activeTab === 'groupes' ? 'bg-blue-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Users size={13} />
              <span className="truncate">Groupe</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('chaines')}
              className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer text-[11px] sm:text-xs ${
                activeTab === 'chaines' ? 'bg-blue-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Radio size={13} />
              <span className="truncate">Chaînes</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('appels')}
              className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer text-[11px] sm:text-xs ${
                activeTab === 'appels' ? 'bg-blue-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Phone size={13} />
              <span className="truncate">Appels</span>
            </button>
          </div>

          {(!isOnline || chatsLoadError) && (
            <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-500/40 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-200 min-w-0">
                <WifiOff size={15} className="shrink-0 text-amber-400" />
                <span className="font-semibold truncate">{chatsLoadError || OFFLINE_ERROR_MESSAGE}</span>
              </div>
              <button
                type="button"
                disabled={checkingNetwork}
                onClick={async () => {
                  const ok = await recheckNetwork();
                  if (ok) {
                    setChatsLoadError(null);
                    refreshStatuses();
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw size={12} className={checkingNetwork ? 'animate-spin' : ''} />
                <span>Réessayer</span>
              </button>
            </div>
          )}
    </>
  );

  const listBodyNode = activeTab === 'appels' ? (
            /* ==============================================================
                REQ 7: APPELS TAB (Call history list with redial & delete)
               ============================================================== */
            <div className="space-y-3">
              {/* Nouvel appel */}
              <button
                type="button"
                onClick={async () => {
                  setShowNewCallModal(true);
                  setLoadingRegisteredUsers(true);
                  try {
                    const snap = await getDocs(collection(db, 'users'));
                    const list: UserProfile[] = [];
                    snap.forEach((d: any) => {
                      if (d.id !== currentUser?.uid) {
                        list.push({ id: d.id, uid: d.id, ...d.data() } as UserProfile);
                      }
                    });
                    setAllRegisteredUsers(list);
                  } catch (e) {
                    console.warn('Load users note:', e);
                  } finally {
                    setLoadingRegisteredUsers(false);
                  }
                }}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all active:scale-98 cursor-pointer"
              >
                <Phone size={15} />
                <span>+ Nouvel appel</span>
              </button>

              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Phone size={13} className="text-emerald-400" />
                  <span>Historique des Appels</span>
                </span>
                <span className="text-[10px] text-zinc-500 font-medium">Récent</span>
              </div>

              {callHistory.length === 0 ? (
                <div className="text-center py-16 text-zinc-500 space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
                    <Phone size={22} />
                  </div>
                  <p className="text-xs font-semibold">Aucun appel récent</p>
                  <p className="text-[11px] max-w-xs mx-auto">
                    Vos appels audio et vidéo passés ou reçus apparaîtront ici.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden">
                  {callHistory.map((item) => {
                    const callDate = item.timestamp?.toDate
                      ? item.timestamp.toDate()
                      : (item.clientCreatedAt ? new Date(item.clientCreatedAt) : null);
                    const dateStr = callDate
                      ? callDate.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' à ' + callDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : '';
                    const isMissed = item.status === 'missed' || item.status === 'rejected';
                    const isOutgoing = item.direction === 'outgoing';

                    return (
                      <div
                        key={item.id}
                        onClick={() => handleStartCallWithUser({ id: item.otherUserId, uid: item.otherUserId, displayName: item.otherUserName, photoURL: item.otherUserPhoto }, item.type)}
                        className="p-3.5 hover:bg-zinc-800/60 transition-colors flex items-center justify-between cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {(() => {
                            const callAvatarSrc = resolveAvatarSrc(null, item.otherUserPhoto);
                            const callAvatarBroken = Boolean(brokenAvatarKeys[`call_${item.id}`]);
                            return callAvatarSrc && !callAvatarBroken ? (
                              <img
                                src={callAvatarSrc}
                                alt={item.otherUserName}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenAvatarKeys((prev) => ({ ...prev, [`call_${item.id}`]: true }))
                                }
                                className="w-11 h-11 rounded-full object-cover border border-zinc-700 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-full bg-blue-600/30 text-blue-300 font-bold flex items-center justify-center text-sm border border-blue-500/30 shrink-0">
                                {(item.otherUserName || 'U').charAt(0)}
                              </div>
                            );
                          })()}

                          <div className="min-w-0">
                            <h3 className={`text-xs font-bold transition-colors truncate ${isMissed ? 'text-rose-400' : 'text-white group-hover:text-blue-400'}`}>
                              {item.otherUserName}
                            </h3>

                            <div className="flex items-center gap-1.5 text-[11px] mt-0.5">
                              {isMissed ? (
                                <PhoneMissed size={13} className="text-rose-500 shrink-0" />
                              ) : isOutgoing ? (
                                <PhoneOutgoing size={13} className="text-emerald-400 shrink-0" />
                              ) : (
                                <PhoneIncoming size={13} className="text-blue-400 shrink-0" />
                              )}

                              {isMissed ? (
                                <span className="text-rose-400 font-bold">Appel manqué</span>
                              ) : isOutgoing ? (
                                <span className="text-emerald-400 font-semibold">
                                  Sortant • {formatCallDurationText(item.duration)}
                                </span>
                              ) : (
                                <span className="text-blue-400 font-semibold">
                                  Entrant • {formatCallDurationText(item.duration)}
                                </span>
                              )}

                              <span className="text-zinc-600">•</span>
                              {item.type === 'video' ? (
                                <Video size={11} className="text-zinc-400 shrink-0" />
                              ) : (
                                <Phone size={11} className="text-zinc-400 shrink-0" />
                              )}
                              {dateStr && (
                                <span className="text-zinc-500 text-[10px] truncate">{dateStr}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Action buttons: Recall audio, Recall video, Delete */}
                        <div className="flex items-center gap-1 shrink-0 ml-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleStartCallWithUser({ id: item.otherUserId, uid: item.otherUserId, displayName: item.otherUserName, photoURL: item.otherUserPhoto }, 'audio')}
                            className="p-2 rounded-xl bg-zinc-800 hover:bg-emerald-600 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                            title="Rappeler en audio"
                          >
                            <Phone size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStartCallWithUser({ id: item.otherUserId, uid: item.otherUserId, displayName: item.otherUserName, photoURL: item.otherUserPhoto }, 'video')}
                            className="p-2 rounded-xl bg-zinc-800 hover:bg-purple-600 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                            title="Rappeler en vidéo"
                          >
                            <Video size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCallFromHistory(item.id);
                            }}
                            className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                            title="Supprimer de l'historique"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'groupes' ? (
            /* ==============================================================
                GROUPES TAB (Groups created by users with create button)
               ============================================================== */
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowCreateGroup(true)}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all active:scale-98 cursor-pointer"
              >
                <Users size={16} />
                <span>+ Créer un nouveau groupe</span>
              </button>

              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                  <Users size={12} className="text-purple-400" />
                  <span>Vos Groupes ({filteredChats.filter(c => c.type === 'group').length})</span>
                </span>
              </div>

              {(() => {
                const groupChats = filteredChats.filter((c) => c.type === 'group');
                if (groupChats.length === 0) {
                  return (
                    <div className="text-center py-16 text-zinc-500 space-y-2">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
                        <Users size={22} />
                      </div>
                      <p className="text-xs font-semibold">Aucun groupe pour l&apos;instant</p>
                      <p className="text-[11px] max-w-xs mx-auto">
                        Créez un groupe pour discuter entre membres ou étudiants sur AUDIS.
                      </p>
                    </div>
                  );
                }
                return (
                  <div className="space-y-0.5">
                    {groupChats.map((chat, idx) => {
                      const isOfficialGrp = Boolean(chat.isOfficialGroup || chat.id === 'audis_official_group');
                      const groupTyping = getTypingIndicatorForChat(chat);
                      const pendingOut = outboxItems.find((o) => o.chatId === chat.id);
                      return (
                        <React.Fragment key={chat.id}>
                          <div
                            onClick={() => setActiveChatId(chat.id)}
                            className={`px-2.5 py-3 rounded-xl transition-colors flex items-center justify-between cursor-pointer group border ${
                              activeChatId === chat.id
                                ? 'bg-blue-600/15 border-blue-500/40'
                                : 'hover:bg-zinc-900/60 border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {isOfficialGrp ? (
                                <div className="w-12 h-12 rounded-full bg-amber-500/10 border-2 border-amber-500/40 flex items-center justify-center shrink-0">
                                  <LogoAUDIS size={28} />
                                </div>
                              ) : chat.photoUrl ? (
                                <img
                                  src={chat.photoUrl}
                                  alt={chat.name || 'Groupe AUDIS'}
                                  className="w-12 h-12 rounded-full object-cover border border-purple-500/30 shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-full bg-purple-600/20 border border-purple-500/30 text-purple-300 flex items-center justify-center font-bold shrink-0">
                                  <Users size={20} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <h3 className="text-xs font-bold text-white group-hover:text-purple-400 transition-colors truncate">
                                    {chat.name || 'Groupe AUDIS'}
                                  </h3>
                                  {isOfficialGrp && (
                                    <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-amber-500 text-black shrink-0">
                                      OFFICIEL
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5 max-w-[210px] sm:max-w-xs">
                                  {groupTyping ? (
                                    <span className={groupTyping.mode === 'recording' ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                                      {groupTyping.label}
                                    </span>
                                  ) : pendingOut ? (
                                    <span className="text-amber-400">⏳ En attente : {pendingOut.text || 'Média'}</span>
                                  ) : (
                                    chat.lastMessage || 'Nouvelle conversation de groupe'
                                  )}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                              <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                                {formatChatTimeLabel(chat)}
                              </span>
                              {(chat.unreadCount || 0) > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black shadow-md min-w-[20px] text-center">
                                  {chat.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                          {idx < groupChats.length - 1 && (
                            <div className="h-[1px] ml-16 mr-4 rounded-full bg-gradient-to-r from-zinc-800/30 via-zinc-700/70 to-zinc-800/10" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          ) : (
            <>
              {/* ==============================================================
                  STATUTS SECTION: 9:16 VERTICAL RECTANGLES (TikTok / Story style)
                  Horizontally scrollable standing cards!
                 ============================================================== */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <Clock size={12} className="text-blue-400" />
                    <span>Statuts (24h)</span>
                  </span>
                  <span className="text-[10px] text-zinc-500 font-medium">Éphémère 24h</span>
                </div>

                {(() => {
                  const userStatusesMap = new Map<string, StatusItem>();
                  statuses.forEach((st) => {
                    if (!userStatusesMap.has(st.userId)) {
                      userStatusesMap.set(st.userId, st);
                    }
                  });
                  const uniqueStatuses = Array.from(userStatusesMap.values());
                  const myStatus = uniqueStatuses.find(s => s.userId === currentUser?.uid);
                  const otherStatuses = uniqueStatuses.filter(s => s.userId !== currentUser?.uid);

                  return (
                    <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none pt-1">
                      {/* First Card: Mon Statut */}
                      {myStatus ? (
                        <div
                          className="audis-media-overlay relative w-24 sm:w-28 aspect-[9/16] rounded-2xl overflow-hidden border border-blue-500/60 transition-all cursor-pointer shrink-0 shadow-xl bg-zinc-900 group"
                        >
                          {/* My status preview background */}
                          <div 
                            onClick={() => {
                              const myIdx = uniqueStatuses.findIndex(s => s.id === myStatus.id);
                              setSelectedStatusIndex(myIdx !== -1 ? myIdx : 0);
                            }}
                            className="w-full h-full"
                          >
                            {myStatus.type === 'text' ? (
                              <div
                                className="w-full h-full p-2 flex items-center justify-center text-center text-[10px] font-bold text-white overflow-hidden"
                                style={{ background: myStatus.backgroundStyle || 'linear-gradient(135deg, #1e3a8a, #9333ea)' }}
                              >
                                <span className="line-clamp-4 leading-tight">{myStatus.text}</span>
                              </div>
                            ) : myStatus.type === 'video' ? (
                              <video
                                src={myStatus.url || getWorkerMediaUrl(myStatus.r2Key || myStatus.mediaKey || myStatus.mediaUrl, currentUser?.uid)}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-cover"
                              />
                            ) : myStatus.type === 'audio' ? (
                              <div className="w-full h-full bg-gradient-to-br from-emerald-800 to-blue-900 flex flex-col items-center justify-center p-2 text-white gap-1">
                                <Mic size={22} />
                                <span className="text-[9px] font-bold text-center line-clamp-2">{myStatus.caption || 'Vocal'}</span>
                              </div>
                            ) : (
                              <img
                                src={myStatus.url || getWorkerMediaUrl(myStatus.r2Key || myStatus.mediaKey || myStatus.mediaUrl, currentUser?.uid)}
                                alt="Mon statut"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            )}
                          </div>

                          {/* Dark overlay at bottom */}
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 to-transparent pointer-events-none" />

                          {/* Slide count badge */}
                          <div className="absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm text-[9px] font-bold text-white border border-white/20">
                            {myStatus.slides?.length || 1} slide{(myStatus.slides?.length || 1) > 1 ? 's' : ''}
                          </div>

                          {/* Delete Button for my status */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!currentUser) return;
                              setConfirmModal({
                                title: 'Supprimer le statut',
                                message: 'Es-tu sûr de vouloir supprimer ton statut ?',
                                confirmLabel: 'Oui',
                                destructive: true,
                                onConfirm: async () => {
                                  try {
                                    const slideIds = myStatus.slides && myStatus.slides.length > 0
                                      ? myStatus.slides.map((s) => s.mediaId || s.id).filter(Boolean)
                                      : [myStatus.mediaId || myStatus.id].filter(Boolean);
                                    await Promise.all(slideIds.map((id) => deleteWorkerMedia(id, currentUser.uid)));
                                    await refreshStatuses();
                                    showMsgToast('Statut supprimé');
                                  } catch (err) {
                                    console.error(err);
                                    showMsgToast('Erreur lors de la suppression.', 'err');
                                  }
                                }
                              });
                            }}
                            className="absolute top-2 right-2 z-20 p-1 rounded-full bg-red-600/80 hover:bg-red-600 text-white shadow-md transition-transform hover:scale-110 cursor-pointer"
                            title="Supprimer mon statut"
                          >
                            <Trash2 size={12} />
                          </button>

                          {/* Bottom action: + Ajouter suite */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowStatusCreator(true);
                            }}
                            className="absolute bottom-2 inset-x-2 z-10 py-1 rounded-xl bg-blue-600/90 hover:bg-blue-600 text-white text-[10px] font-bold shadow-md transition-colors text-center cursor-pointer"
                          >
                            + Ajouter
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => {
                            if (!currentUser) openAuthModal('Connectez-vous pour publier un statut');
                            else setShowStatusCreator(true);
                          }}
                          className="relative w-24 sm:w-28 aspect-[9/16] rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-blue-500 transition-all flex flex-col items-center justify-center cursor-pointer shrink-0 overflow-hidden group shadow-lg"
                        >
                          <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                            <Plus size={20} />
                          </div>
                          <span className="text-[10px] font-bold text-white mt-2">Mon statut</span>
                          <span className="text-[9px] text-zinc-500">+ Ajouter</span>
                        </div>
                      )}

                      {/* Other users' statuses (1 unique status per user) */}
                      {otherStatuses.map((st) => {
                        const globalIdx = uniqueStatuses.findIndex(s => s.id === st.id);
                        const slidesCount = st.slides?.length || 1;

                        return (
                          <div
                            key={st.id}
                            onClick={() => setSelectedStatusIndex(globalIdx !== -1 ? globalIdx : 0)}
                            className="audis-media-overlay relative w-24 sm:w-28 aspect-[9/16] rounded-2xl overflow-hidden border border-zinc-800 hover:border-blue-400 hover:scale-[1.02] transition-all cursor-pointer shrink-0 shadow-xl bg-zinc-900 group"
                          >
                            {st.type === 'text' ? (
                              <div
                                className="w-full h-full p-2 flex items-center justify-center text-center text-[10px] font-bold text-white overflow-hidden"
                                style={{ background: st.backgroundStyle || 'linear-gradient(135deg, #1e3a8a, #9333ea)' }}
                              >
                                <span className="line-clamp-4 leading-tight">{st.text}</span>
                              </div>
                            ) : st.type === 'video' ? (
                              <video
                                src={st.url || getWorkerMediaUrl(st.r2Key || st.mediaKey || st.mediaUrl, currentUser?.uid)}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-cover"
                              />
                            ) : st.type === 'audio' ? (
                              <div className="w-full h-full bg-gradient-to-br from-emerald-800 to-blue-900 flex flex-col items-center justify-center p-2 text-white gap-1">
                                <Mic size={22} />
                                <span className="text-[9px] font-bold text-center line-clamp-2">{st.caption || 'Vocal'}</span>
                              </div>
                            ) : (
                              <img
                                src={st.url || getWorkerMediaUrl(st.r2Key || st.mediaKey || st.mediaUrl, currentUser?.uid)}
                                alt="Statut"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            )}

                            {/* Dark overlay at bottom */}
                            <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />

                            {/* Slide count badge if > 1 */}
                            {slidesCount > 1 && (
                              <div className="absolute top-2 right-2 z-10 px-1.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm text-[8px] font-bold text-white border border-white/20">
                                {slidesCount}
                              </div>
                            )}

                            {/* Bottom-left: SMALL PROFILE PHOTO IN CIRCLE */}
                            <div className="absolute bottom-2 left-2 z-10">
                              {(() => {
                                const stPhoto = resolveAvatarSrc(null, st.userPhoto);
                                const stBroken = Boolean(brokenAvatarKeys[`st_${st.id}`]);
                                return stPhoto && !stBroken ? (
                                  <img
                                    src={stPhoto}
                                    alt="Avatar"
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenAvatarKeys((prev) => ({ ...prev, [`st_${st.id}`]: true }))
                                    }
                                    className="w-7 h-7 rounded-full object-cover border-2 border-blue-500 shadow-md"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-blue-600 border-2 border-blue-400 text-white text-[10px] font-bold flex items-center justify-center shadow-md">
                                    {st.userName?.charAt(0) || 'U'}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Group / Broadcast action shortcuts */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(true)}
                  className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-semibold text-zinc-300 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Users size={14} className="text-purple-400" />
                  <span>Nouveau Groupe</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAddContact(true)}
                  className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-semibold text-zinc-300 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} className="text-blue-400" />
                  <span>Ajouter par Email</span>
                </button>
              </div>

              {/* Seller Return Summary Banner ("Pendant ton absence, j'ai répondu à X clients...") */}
              {(() => {
                const offlineSummaries = chats.filter(
                  (c) =>
                    c.aiAutoReplySummary?.unseenBySeller === true &&
                    c.aiAutoReplySummary?.sellerId === currentUser?.uid &&
                    !dismissedOfflineSummaryIds.includes(c.id)
                );
                if (offlineSummaries.length === 0) return null;

                return (
                  <div className="p-3.5 rounded-2xl bg-indigo-950/50 border border-indigo-500/40 space-y-2.5 animate-in fade-in">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <Bot size={16} className="text-indigo-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white leading-snug">
                            Pendant ton absence, j&apos;ai répondu à {offlineSummaries.length} client{offlineSummaries.length > 1 ? 's' : ''} :
                          </p>
                          <div className="mt-1.5 space-y-1">
                            {offlineSummaries.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setActiveChatId(c.id)}
                                className="w-full text-left px-2.5 py-1.5 rounded-xl bg-zinc-900/90 border border-zinc-800 hover:border-indigo-500/60 text-[11px] transition-colors cursor-pointer block"
                              >
                                <span className="font-bold text-indigo-300">
                                  {c.aiAutoReplySummary?.clientName || 'Client'}
                                </span>{' '}
                                <span className="text-zinc-400">
                                  ({c.aiAutoReplySummary?.count || 1} rép.) :
                                </span>{' '}
                                <span className="text-zinc-200 line-clamp-1">
                                  {c.aiAutoReplySummary?.lastReply}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const ids = offlineSummaries.map((c) => c.id);
                          setDismissedOfflineSummaryIds((prev) => [...prev, ...ids]);
                          await Promise.all(
                            ids.map((cid) =>
                              updateDoc(doc(db, 'chats', cid), {
                                'aiAutoReplySummary.unseenBySeller': false
                              }).catch(() => {})
                            )
                          );
                        }}
                        className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0 cursor-pointer"
                        title="Marquer comme lu"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Conversations List (Frameless WhatsApp Style + Sexy Tapered Divider) */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Discussions ({filteredChats.length})
                  </span>
                </div>

                <div className="space-y-0.5">
                  {filteredChats.map((chat, idx) => {
                    const isAi = chat.type === 'ai';
                    const isOfficial = Boolean(chat.type === 'official' || chat.isOfficialGroup || chat.id === 'audis_official_group');
                    const isGroup = chat.type === 'group';
                    const isChannel = chat.type === 'channel';

                    const otherUid = !isAi && !isGroup && !isChannel && currentUser?.uid
                      ? chat.participants?.find((p) => p !== currentUser.uid)
                      : undefined;
                    const liveOtherUser = (otherUid && usersMap[otherUid]) || chat.otherUser;

                    const name = (isAi || isOfficial || isGroup || isChannel)
                      ? (chat.name || liveOtherUser?.displayName || 'Membre AUDIS')
                      : (liveOtherUser?.displayName || (liveOtherUser as any)?.name || chat.name || 'Membre AUDIS');
                    const groupPhoto = resolveAvatarSrc(null, chat.photoUrl);
                    const photo = groupPhoto || resolveAvatarSrc(liveOtherUser);
                    const rowAvatarBroken = Boolean(brokenAvatarKeys[`chat_${chat.id}`]);
                    const otherPres = formatPresenceStatus(liveOtherUser?.isOnline, liveOtherUser?.lastSeen);
                    const rowTyping = getTypingIndicatorForChat(chat);
                    const pendingOut = outboxItems.find((o) => o.chatId === chat.id);

                    return (
                      <React.Fragment key={chat.id}>
                        <div
                          onClick={() => setActiveChatId(chat.id)}
                          className={`px-2.5 py-3 rounded-xl transition-colors flex items-center justify-between cursor-pointer group border ${
                            activeChatId === chat.id
                              ? 'bg-blue-600/15 border-blue-500/40'
                              : 'hover:bg-zinc-900/60 border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {/* Profile Photo */}
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isAi) {
                                  setShowVendorAi(true);
                                } else if (isGroup) {
                                  setSelectedGroupForSheet(chat);
                                } else if (!isOfficial && liveOtherUser) {
                                  setPreviewPhotoUser(liveOtherUser);
                                }
                              }}
                              className="relative shrink-0"
                              title={isGroup ? 'Infos du groupe' : 'Agrandir la photo'}
                            >
                              {isAi ? (
                                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center shadow-md border border-blue-400/30">
                                  <Bot size={22} />
                                </div>
                              ) : isOfficial ? (
                                <div className="w-12 h-12 rounded-full bg-amber-500/10 border-2 border-amber-500/40 flex items-center justify-center shadow-md">
                                  <LogoAUDIS size={28} />
                                </div>
                              ) : isGroup ? (
                                groupPhoto && !rowAvatarBroken ? (
                                  <img
                                    src={groupPhoto}
                                    alt={name}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenAvatarKeys((prev) => ({ ...prev, [`chat_${chat.id}`]: true }))
                                    }
                                    className="w-12 h-12 rounded-full object-cover border border-purple-500/30"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-full bg-purple-600/20 border border-purple-500/30 text-purple-300 flex items-center justify-center font-bold">
                                    <Users size={20} />
                                  </div>
                                )
                              ) : photo && !rowAvatarBroken ? (
                                <img
                                  src={photo}
                                  alt={name}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenAvatarKeys((prev) => ({ ...prev, [`chat_${chat.id}`]: true }))
                                  }
                                  className="w-12 h-12 rounded-full object-cover border border-zinc-700"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-sm">
                                  {name.charAt(0)}
                                </div>
                              )}

                              {/* Online Green dot (Only when current device has real internet) */}
                              {!isAi && !isOfficial && !isGroup && canDisplayOnline && isOnline && otherPres.isOnline && (
                                <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-zinc-950 animate-pulse" />
                              )}
                            </div>

                            {/* Chat Info */}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h3 className="text-xs font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                                  {name}
                                </h3>

                                {isOfficial ? (
                                  <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-amber-500 text-black">
                                    OFFICIEL
                                  </span>
                                ) : isAi ? (
                                  <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                                    IA
                                  </span>
                                ) : liveOtherUser?.isPro && msgSettings.showProBadgeBesideName !== false ? (
                                  <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-blue-600 text-white flex items-center gap-0.5">
                                    <ShieldCheck size={9} />
                                    <span>PRO</span>
                                  </span>
                                ) : null}
                              </div>

                              <p className="text-[11px] text-zinc-400 truncate mt-0.5 max-w-[210px] sm:max-w-xs">
                                {rowTyping ? (
                                  <span className={rowTyping.mode === 'recording' ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                                    {rowTyping.label}
                                  </span>
                                ) : pendingOut ? (
                                  <span className="text-amber-400">⏳ En attente : {pendingOut.text || 'Média'}</span>
                                ) : (
                                  chat.lastMessage
                                )}
                              </p>
                            </div>
                          </div>

                          {/* Unread Counter Badge */}
                          <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                            <span className="text-[10px] text-zinc-500 font-mono">
                              {formatChatTimeLabel(chat)}
                            </span>

                            {(chat.unreadCount || 0) > 0 && msgSettings.badgeCountEnabled !== false && (
                              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black shadow-md min-w-[20px] text-center">
                                {chat.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>

                        {idx < filteredChats.length - 1 && (
                          <div className="h-[1px] ml-16 mr-4 rounded-full bg-gradient-to-r from-zinc-800/30 via-zinc-700/70 to-zinc-800/10" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </>
          );

  return (
    <div className={`flex-1 flex flex-col bg-zinc-950 text-zinc-100 ${(isWideScreen || activeChatId) ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'}`}>
      {/* Permanently mounted file inputs (identical mechanism to StatusCreatorModal) */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => handleAttachmentPickedForPreview(e, 'image')}
        className="hidden"
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        onChange={(e) => handleAttachmentPickedForPreview(e, 'video')}
        className="hidden"
      />
      <input
        ref={docInputRef}
        type="file"
        accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv,application/rtf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf"
        onChange={(e) => handleAttachmentPickedForPreview(e, 'file')}
        className="hidden"
      />

      {isWideScreen ? (
        activeTab === 'chaines' ? (
          <ChannelsView
            onOpenPublicProfile={onOpenSellerProfile}
            desktopLeftTopControls={listTopControlsNode}
            desktopSplitMode={true}
          />
        ) : (
          <div className="flex-1 flex h-[100dvh] overflow-hidden w-full">
            {/* LEFT PANE: Contacts / Groups / Calls / Statuses (Telegram & WhatsApp Style) */}
            <div className="w-[340px] lg:w-[390px] xl:w-[410px] shrink-0 h-[100dvh] overflow-y-auto border-r border-zinc-800/80 px-3.5 py-4 space-y-4">
              {listTopControlsNode}
              {listBodyNode}
            </div>

            {/* RIGHT PANE: Opened Conversation OR Empty Placeholder */}
            <div className="flex-1 flex flex-col h-[100dvh] overflow-hidden relative min-w-0">
              {activeChatPaneNode || (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4 bg-zinc-950">
                  <div className="w-20 h-20 rounded-3xl bg-blue-600/10 border border-blue-500/25 flex items-center justify-center text-blue-400 shadow-xl">
                    <MessageSquare size={36} />
                  </div>
                  <div className="space-y-1.5 max-w-sm">
                    <h2 className="text-lg font-black text-white">Sélectionnez une discussion</h2>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Choisissez un correspondant, un groupe ou l&apos;IA Vendeur AUDIS dans la liste à gauche pour afficher vos échanges ici.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCreateGroup(true)}
                      className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users size={14} className="text-purple-400" />
                      <span>Nouveau Groupe</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddContact(true)}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Ajouter par Email</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      ) : activeChatId ? (
        activeChatPaneNode
      ) : (
        <div
          className="flex-1 flex flex-col w-full max-w-4xl mx-auto px-2 sm:px-4 py-3 sm:py-4 pb-24 space-y-4"
          style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
        >
          {listTopControlsNode}
          {activeTab === 'chaines' ? (
            <ChannelsView onOpenPublicProfile={onOpenSellerProfile} />
          ) : (
            listBodyNode
          )}
        </div>
      )}

      {/* =========================================================================
          POPUP MODALS
         ========================================================================= */}
      {/* 1. Status Viewer */}
      {selectedStatusIndex !== null && (
        <StatusViewerModal
          isOpen={true}
          statuses={statuses}
          initialIndex={selectedStatusIndex}
          onStatusDeleted={() => refreshStatuses()}
          onClose={() => setSelectedStatusIndex(null)}
        />
      )}

      {/* 2. Status Creator */}
      {showStatusCreator && (
        <StatusCreatorModal
          isOpen={true}
          onStatusPublished={() => refreshStatuses()}
          onClose={() => setShowStatusCreator(false)}
        />
      )}

      {/* 3. Add Contact by Email */}
      {showAddContact && (
        <AddContactModal
          isOpen={true}
          onClose={() => setShowAddContact(false)}
          onOpenChat={(chatId) => setActiveChatId(chatId)}
        />
      )}

      {/* 4. Create Group */}
      {showCreateGroup && (
        <CreateGroupModal
          isOpen={true}
          onClose={() => setShowCreateGroup(false)}
          onGroupCreated={(groupId) => setActiveChatId(groupId)}
        />
      )}

      {/* 5. Broadcast / Diffusion */}
      {showBroadcast && (
        <CreateBroadcastModal
          isOpen={true}
          onClose={() => setShowBroadcast(false)}
          chats={chats}
        />
      )}

      {/* 6. Vendor AI Modal & Quota tracker */}
      {showVendorAi && (
        <VendorAiModal
          isOpen={true}
          onClose={() => setShowVendorAi(false)}
          onOpenSubscription={onOpenSubscription}
        />
      )}

      {/* 7. Profile Photo Large Preview */}
      {previewPhotoUser && (
        <ProfilePhotoViewerModal
          isOpen={true}
          user={previewPhotoUser}
          onClose={() => setPreviewPhotoUser(null)}
          onStartChat={() => {
            // Find chat with this user
            const chat = chats.find((c) => c.otherUser?.id === previewPhotoUser.id);
            if (chat) setActiveChatId(chat.id);
          }}
          onAudioCall={() => {
            const target = previewPhotoUser;
            setPreviewPhotoUser(null);
            handleStartCallWithUser(target, 'audio');
          }}
          onVideoCall={() => {
            const target = previewPhotoUser;
            setPreviewPhotoUser(null);
            handleStartCallWithUser(target, 'video');
          }}
        />
      )}

      {/* 8. Channel Bottom Sheet */}
      {selectedChannelForSheet && (
        <ChannelBottomSheet
          channel={selectedChannelForSheet}
          isOpen={true}
          onClose={() => setSelectedChannelForSheet(null)}
          onOpenChat={(userId) => {
            const chat = chats.find((c) => c.otherUser?.id === userId);
            if (chat) {
              setActiveChatId(chat.id);
            } else {
              const newChatId = `chat_${[currentUser?.uid, userId].sort().join('_')}`;
              setActiveChatId(newChatId);
            }
          }}
        />
      )}

      {/* 9. Group Bottom Sheet */}
      {selectedGroupForSheet && (
        <GroupBottomSheet
          chat={selectedGroupForSheet}
          isOpen={true}
          onClose={() => setSelectedGroupForSheet(null)}
          onOpenChat={(userId) => {
            const chat = chats.find((c) => c.otherUser?.id === userId);
            if (chat) {
              setActiveChatId(chat.id);
            } else {
              const newChatId = `chat_${[currentUser?.uid, userId].sort().join('_')}`;
              setActiveChatId(newChatId);
            }
          }}
          onLeftGroup={(gid) => {
            setSelectedGroupForSheet(null);
            if (activeChatId === gid) {
              setActiveChatId(null);
              if (onCloseChat) onCloseChat();
            }
            showMsgToast('Vous avez quitté le groupe.');
          }}
          onStartGroupCall={(t) => {
            setSelectedGroupForSheet(null);
            void handleStartGroupCall(t, activeGroupCall && activeGroupCall.status !== 'ended' ? activeGroupCall : null);
          }}
        />
      )}

      {/* 10. Per-contact Translation Language Picker Modal */}
      {showContactLangPicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
          onClick={() => setShowContactLangPicker(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Languages size={15} className="text-blue-400" />
                Langue de traduction personnalisée
              </span>
              <button
                type="button"
                onClick={() => setShowContactLangPicker(false)}
                className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-[11px] text-zinc-400">
              Choisissez la langue vers laquelle traduire les messages pour cette discussion ({activeChatDisplayName}).
            </p>

            <div className="space-y-1 max-h-56 overflow-y-auto">
              {['Français', 'English (Anglais)', 'Swahili', 'Lingala', 'Kikongo', 'Tshiluba', 'Español (Espagnol)', 'العربية (Arabe)', 'Português', '中文 (Chinois)'].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={async () => {
                    setTargetContactLang(lang);
                    if (activeChatId) {
                      localStorage.setItem(`audis_contact_lang_${activeChatId}`, lang);
                      try {
                        const chatRef = doc(db, 'chats', activeChatId);
                        await updateDoc(chatRef, {
                          [`customLanguages.${currentUser?.uid}`]: lang
                        });
                      } catch (err) {
                        console.warn('Lang save note:', err);
                      }
                      showMsgToast(`Langue définie sur ${lang}.`);
                    }
                    setShowContactLangPicker(false);
                  }}
                  className="w-full py-2 px-3 rounded-xl text-left text-xs text-zinc-200 hover:bg-blue-600 hover:text-white transition-colors cursor-pointer"
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Call Modal (1-on-1 Cloudflare Calls preserved + Group Calls shared room) */}
      {callModalData.isOpen && (
        <CallModal
          key={callModalData.callId}
          isOpen={true}
          otherUser={callModalData.user || { displayName: 'Correspondant AUDIS' }}
          callType={callModalData.type}
          callId={callModalData.callId}
          channelName={callModalData.channelName || callModalData.callId}
          meetingId={callModalData.meetingId}
          initialToken={callModalData.initialToken}
          initialTokenFetchedAt={callModalData.initialTokenFetchedAt}
          preAcquiredStream={callModalData.preAcquiredStream}
          initialPermissionError={callModalData.initialPermissionError}
          onRetryOutgoingPermission={callModalData.onRetryOutgoingPermission}
          isIncoming={callModalData.isIncoming}
          isGroupCall={callModalData.isGroupCall}
          groupName={callModalData.groupName}
          invitedParticipants={callModalData.invitedParticipants}
          currentUserUid={currentUser?.uid}
          firebaseWriteStatus={callModalData.firebaseWriteStatus}
          onRecall={() => {
            if (callModalData.isGroupCall) {
              void handleStartGroupCall(callModalData.type);
            } else if (callModalData.user && (callModalData.user.uid || callModalData.user.id)) {
              handleStartCallWithUser(callModalData.user, callModalData.type);
            } else {
              handleStartCall(callModalData.type);
            }
          }}
          onClose={() => setCallModalData({ isOpen: false, type: 'audio', user: null })}
        />
      )}

      {/* Modal Nouvel Appel */}
      {showNewCallModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setShowNewCallModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 shadow-2xl max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Phone className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Choisir un correspondant</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewCallModal(false)}
                className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-[11px] text-zinc-400">
              Sélectionnez un contact AUDIS pour lancer un appel vocal ou vidéo.
            </p>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {loadingRegisteredUsers ? (
                <div className="py-8 text-center text-xs text-zinc-400">Chargement des contacts...</div>
              ) : allRegisteredUsers.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-400">Aucun autre contact trouvé.</div>
              ) : (
                allRegisteredUsers.map((u) => (
                  <div key={u.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate">{u.displayName || 'Utilisateur AUDIS'}</p>
                      <p className="text-[10px] text-zinc-400 truncate">{u.email || u.campus || 'Membre AUDIS'}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewCallModal(false);
                          handleStartCallWithUser(u, 'audio');
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        title="Appel Vocal"
                      >
                        <Phone size={12} />
                        <span>Vocal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewCallModal(false);
                          handleStartCallWithUser(u, 'video');
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        title="Appel Vidéo"
                      >
                        <Video size={12} />
                        <span>Vidéo</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reaction Details Modal */}
      {selectedReactionMsg && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setSelectedReactionMsg(null)}
        >
          <div
            className="w-full max-w-xs bg-zinc-900 border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">Réactions au message</h4>
              <button
                type="button"
                onClick={() => setSelectedReactionMsg(null)}
                className="text-zinc-400 hover:text-white p-1 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {Object.entries(selectedReactionMsg.reactions || {}).map(([emo, uids]) => (
                <div key={emo} className="flex items-center justify-between text-xs py-2 px-3 rounded-xl bg-zinc-800/60 border border-zinc-700/50">
                  <span className="text-xl">{emo}</span>
                  <span className="text-zinc-200 font-semibold">
                    {uids.length} {uids.length > 1 ? 'personnes' : 'personne'}
                    {currentUser && uids.includes(currentUser.uid) && ' (dont vous)'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 11. Long-Press Message Action Modal (Closes with X, Backdrop Click, or Swipe Down) */}
      {actionMsg && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 animate-in fade-in"
          onClick={() => {
            setModalSwipeY(0);
            setActiveMessageAction(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) modalSwipeStartYRef.current = t.clientY;
            }}
            onTouchMove={(e) => {
              const t = e.touches[0];
              if (t && modalSwipeStartYRef.current !== null) {
                const delta = t.clientY - modalSwipeStartYRef.current;
                if (delta > 0) setModalSwipeY(delta);
              }
            }}
            onTouchEnd={() => {
              if (modalSwipeY > 75) {
                setActiveMessageAction(null);
              }
              setModalSwipeY(0);
              modalSwipeStartYRef.current = null;
            }}
            style={{
              transform: modalSwipeY > 0 ? `translateY(${modalSwipeY}px)` : undefined,
              transition: modalSwipeY === 0 ? 'transform 160ms ease-out' : 'none'
            }}
            className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 shadow-2xl p-4 space-y-3"
          >
            {/* Swipe Handle + Top-Right X Close Button */}
            <div className="flex items-center justify-between pb-1">
              <div className="w-6" />
              <div className="w-10 h-1 rounded-full bg-zinc-700" />
              <button
                type="button"
                onClick={() => {
                  setModalSwipeY(0);
                  setActiveMessageAction(null);
                }}
                className="p-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
                title="Fermer"
              >
                <X size={15} />
              </button>
            </div>

            {/* Emojis reaction bar */}
            {!actionMsg.deletedForAll && !actionMsg.localPending && (
              <div className="flex items-center justify-around px-2 py-2 rounded-2xl bg-zinc-950/70 border border-zinc-800">
                {['👍', '❤️', '😂', '😮', '😢', '🙏'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => handleAddReaction(actionMsg.id, em)}
                    className="text-xl hover:scale-125 active:scale-95 transition-transform p-1 cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Message Actions */}
            <div className="flex flex-col text-xs text-zinc-200 divide-y divide-zinc-800/70 rounded-2xl bg-zinc-950/50 border border-zinc-800/80 overflow-hidden">
              {!actionMsg.deletedForAll && (
                <button
                  type="button"
                  onClick={() => {
                    setReplyMessage({
                      ...actionMsg,
                      text: buildReplyPreviewText(actionMsg)
                    });
                    setActiveMessageAction(null);
                  }}
                  className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Share2 size={14} className="text-zinc-400" />
                  <span>Répondre</span>
                </button>
              )}

              {actionMsg.text && !actionMsg.deletedForAll && !actionMsg.viewOnce && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(actionMsg.text).catch(() => {});
                    setActiveMessageAction(null);
                    showMsgToast('Message copié');
                  }}
                  className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Copy size={14} className="text-zinc-400" />
                  <span>Copier</span>
                </button>
              )}

              {!actionMsg.deletedForAll && !actionMsg.localPending && !actionMsg.viewOnce && (
                <button
                  type="button"
                  onClick={() => {
                    setForwardMessageModal(actionMsg);
                    setActiveMessageAction(null);
                  }}
                  className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Forward size={14} className="text-zinc-400" />
                  <span>Transférer</span>
                </button>
              )}

              {actionMsg.text && !actionMsg.deletedForAll && !actionMsg.viewOnce && (
                <button
                  type="button"
                  onClick={() => handleTranslateMessage(actionMsg)}
                  className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer text-blue-400"
                >
                  <Languages size={14} />
                  <span>Traduire le message</span>
                </button>
              )}

              {['image', 'video', 'audio', 'file'].includes(actionMsg.type || '') &&
                !actionMsg.deletedForAll &&
                !actionMsg.viewOnce && (
                <button
                  type="button"
                  onClick={() => handleDownloadChatMedia(actionMsg)}
                  className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer text-emerald-400"
                >
                  <Download size={14} />
                  <span>Télécharger</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDeleteMessage(actionMsg, false)}
                className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer text-rose-400"
              >
                <Trash2 size={14} />
                <span>Supprimer pour moi</span>
              </button>

              {actionMsg.senderId === currentUser?.uid &&
                !actionMsg.read &&
                !(actionMsg as any).isRead &&
                !actionMsg.deletedForAll &&
                !actionMsg.localPending && (
                  <button
                    type="button"
                    onClick={() => handleDeleteMessage(actionMsg, true)}
                    className="py-2.5 px-3.5 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer text-rose-500 font-bold"
                  >
                    <Trash2 size={14} />
                    <span>Supprimer pour tout le monde</span>
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* 12. Fullscreen Image / GIF Viewer Modal */}
      {mediaViewerState && (
        <ChatMediaViewerModal
          isOpen={true}
          images={mediaViewerState.images}
          initialIndex={mediaViewerState.initialIndex}
          onClose={() => setMediaViewerState(null)}
        />
      )}

      {/* 12b. Preview Before Send Modal (Caption + View Once for Images/Videos; Caption only for Files) */}
      {pendingPreviewUpload && (
        <MediaPreviewSendModal
          isOpen={true}
          file={pendingPreviewUpload.file}
          mediaKind={pendingPreviewUpload.mediaKind}
          isGif={pendingPreviewUpload.isGif}
          sending={uploadingAttachment}
          recipientLabel={activeChatDisplayName}
          onClose={() => {
            if (!uploadingAttachment) setPendingPreviewUpload(null);
          }}
          onSend={async ({ file, caption, viewOnce }) => {
            const current = pendingPreviewUpload;
            setPendingPreviewUpload(null);
            await uploadAndSendMediaFile({
              file,
              mediaKind: current.mediaKind,
              caption,
              viewOnce: current.mediaKind !== 'file' ? viewOnce : false,
              isGif: current.isGif
            });
          }}
        />
      )}

      {/* 12c. 100 Geometric Shapes Audio-Video Recorder Modal */}
      <ShapeVideoRecorderModal
        isOpen={showShapeRecorder}
        onClose={() => setShowShapeRecorder(false)}
        onSendShapedVideo={async ({ blob, mimeType, duration, shapeId, fileName }) => {
          const cleanMime = (mimeType || blob.type || 'video/mp4').split(';')[0].trim().toLowerCase();
          const finalMime = cleanMime.includes('mp4')
            ? 'video/mp4'
            : cleanMime.includes('quicktime')
              ? 'video/quicktime'
              : 'video/webm';
          const safeExt = finalMime === 'video/mp4' ? 'mp4' : finalMime === 'video/quicktime' ? 'mov' : 'webm';
          const safeFileName = fileName.replace(/\.[^/.]+$/, '') + `.${safeExt}`;
          let detachedBlob: Blob = blob;
          try {
            const buf = await blob.arrayBuffer();
            detachedBlob = new Blob([buf], { type: finalMime });
          } catch {
            detachedBlob = blob.slice(0, blob.size, finalMime);
          }
          const videoFile = new File([detachedBlob], safeFileName, { type: finalMime });
          showMsgToast("Envoi de l'audio-vidéo en cours...");
          await uploadAndSendMediaFile({
            file: videoFile,
            mediaKind: 'video',
            caption: '',
            viewOnce: false,
            videoShape: shapeId,
            duration
          });
        }}
      />

      {/* 12d. Fullscreen Shaped Audio-Video Player Modal */}
      {shapePlayerState && (
        <ShapeVideoPlayerModal
          isOpen={true}
          videoUrl={shapePlayerState.url}
          shapeId={shapePlayerState.shapeId}
          senderName={shapePlayerState.senderName}
          fileName={shapePlayerState.fileName}
          onClose={() => setShapePlayerState(null)}
          onToast={(text, type) => showMsgToast(text, type || 'ok')}
        />
      )}

      {/* 12e. View Once Protected Viewer Modal (Screenshot Blocked ONLY here) */}
      {viewOnceViewerState && (
        <ViewOnceViewerModal
          isOpen={true}
          mediaUrl={viewOnceViewerState.url}
          mediaType={viewOnceViewerState.mediaType}
          senderName={viewOnceViewerState.msg.senderName}
          caption={viewOnceViewerState.msg.text}
          onClose={() => void handleCloseViewOnceViewer()}
        />
      )}

      {/* 12f. In-App Document Reader Modal (PDF, Word, Excel, PowerPoint, Text) */}
      {docViewerState && (
        <DocumentViewerModal
          isOpen={true}
          fileUrl={docViewerState.url}
          fileName={docViewerState.fileName}
          fileSize={docViewerState.fileSize}
          fileMime={docViewerState.fileMime}
          onClose={() => setDocViewerState(null)}
          onToast={(text, type) => showMsgToast(text, type || 'ok')}
        />
      )}

      {/* 13. Forward Message Modal */}
      {forwardMessageModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setForwardMessageModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-zinc-800 p-5 space-y-3 shadow-2xl max-h-[80vh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Forward size={16} className="text-blue-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Transférer vers</h3>
              </div>
              <button
                type="button"
                onClick={() => setForwardMessageModal(null)}
                className="p-1 rounded-full bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {chats
                .filter((c) => c.id !== 'audis_ai_chat' && c.type !== 'channel')
                .map((targetChat) => (
                  <button
                    key={targetChat.id}
                    type="button"
                    onClick={() => handleForwardMessageToChat(forwardMessageModal, targetChat)}
                    className="w-full p-2.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800/80 flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-bold text-white truncate">
                      {targetChat.name || targetChat.otherUser?.displayName || 'Discussion AUDIS'}
                    </span>
                    <Send size={13} className="text-blue-400 shrink-0" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* 14. In-App Confirmation Modal (Replaces window.confirm) */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setConfirmModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-white">{confirmModal.title}</h4>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">{confirmModal.message}</p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Non
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  await fn();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer ${
                  confirmModal.destructive
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                {confirmModal.confirmLabel || 'Oui'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 15. Top-level Epingle 3-Option Vertical Menu (always in front of messages, identical picker to StatusCreatorModal) */}
      {showAttachmentMenu && activeChatId && (
        <div
          className="fixed inset-0 z-[95] bg-black/25"
          onClick={() => setShowAttachmentMenu(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed bottom-[68px] left-3 md:left-[440px] lg:left-[635px] xl:left-[655px] w-48 rounded-2xl bg-zinc-900 border border-zinc-700/80 shadow-2xl p-1.5 z-[96] flex flex-col gap-1 text-xs animate-in fade-in"
          >
            <button
              type="button"
              onClick={() => {
                imageInputRef.current?.click();
                setShowAttachmentMenu(false);
              }}
              className="w-full px-3 py-2.5 rounded-xl hover:bg-zinc-800 active:bg-zinc-800 text-left flex items-center gap-2.5 text-zinc-100 font-semibold cursor-pointer"
            >
              <ImageIcon size={16} className="text-blue-400 shrink-0" />
              <span>Images</span>
            </button>
            <button
              type="button"
              onClick={() => {
                videoInputRef.current?.click();
                setShowAttachmentMenu(false);
              }}
              className="w-full px-3 py-2.5 rounded-xl hover:bg-zinc-800 active:bg-zinc-800 text-left flex items-center gap-2.5 text-zinc-100 font-semibold cursor-pointer"
            >
              <Film size={16} className="text-purple-400 shrink-0" />
              <span>Vidéos</span>
            </button>
            <button
              type="button"
              onClick={() => {
                docInputRef.current?.click();
                setShowAttachmentMenu(false);
              }}
              className="w-full px-3 py-2.5 rounded-xl hover:bg-zinc-800 active:bg-zinc-800 text-left flex items-center gap-2.5 text-zinc-100 font-semibold cursor-pointer"
            >
              <FileText size={16} className="text-emerald-400 shrink-0" />
              <span>Fichiers</span>
            </button>
          </div>
        </div>
      )}

      {/* 16. Non-intrusive Toast Notification */}
      {msgToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[100] px-4 py-2.5 rounded-2xl shadow-2xl border text-xs font-bold flex items-center gap-2 animate-in fade-in bg-zinc-900 border-zinc-700 text-white">
          {msgToast.type === 'err' ? (
            <AlertCircle size={15} className="text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
          )}
          <span>{msgToast.text}</span>
        </div>
      )}
    </div>
  );
};

export default MessagesScreen;
