import React, { useState, useEffect, useRef } from 'react';
import { 
  PhoneOff, 
  Mic, 
  MicOff, 
  Video, 
  VideoOff, 
  RotateCcw, 
  Volume2, 
  PhoneCall,
  UserPlus,
  Search,
  X,
  Users,
  AlertCircle
} from 'lucide-react';
import { UserProfile } from '../types';
import { 
  acceptCallSession, 
  endCallSession, 
  subscribeToCall, 
  inviteParticipantToCall,
  getCallParticipantToken,
  getMeetingIdForCall,
  joinGroupCallSession,
  rejectGroupCallSession,
  leaveGroupCallSession
} from '../services/callService';
import { 
  createCleanVoiceProcessorFromStream,
  requestCallMediaOnUserAction,
  isPermissionDeniedError,
  CleanVoiceProcessor,
  prepareRealtimeKitClient,
  joinPreparedRealtimeKitMeeting,
  setSpeakerphoneOn,
  applyBitrateAndCodecTuning,
  ADAPTIVE_VIDEO_720P,
  ADAPTIVE_VIDEO_480P
} from '../services/cloudflareCallsService';
import { auth, db, collection, getDocs } from '../firebase/firebase';

export interface CallModalProps {
  isOpen: boolean;
  onClose: () => void;
  otherUser: UserProfile | { displayName: string; photoURL?: string; photoBase64?: string; id?: string; uid?: string; isOnline?: boolean; lastSeen?: any };
  callType: 'audio' | 'video';
  callId?: string;
  channelName?: string;
  meetingId?: string;
  initialToken?: string;
  initialTokenFetchedAt?: number;
  preAcquiredStream?: MediaStream | null;
  initialPermissionError?: string | null;
  onRetryOutgoingPermission?: () => Promise<{ granted: boolean; stream?: MediaStream | null; error?: string }>;
  isIncoming?: boolean;
  onRecall?: () => void;
  currentUserUid?: string;
  isGroupCall?: boolean;
  groupName?: string;
  invitedParticipants?: string[];
  firebaseWriteStatus?: {
    success?: boolean;
    error?: string;
    receiverId?: string;
    callId?: string;
  };
}

const GroupRemoteAudioPlayer: React.FC<{
  participant: any;
  isSpeaker: boolean;
  rtkClient: any;
}> = ({ participant, isSpeaker, rtkClient }) => {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = audioRef.current;
    const track = participant?.audioTrack;
    if (!el || !track) return;
    const currentTrackId = (el.srcObject as MediaStream | null)?.getAudioTracks?.()[0]?.id;
    if (currentTrackId !== track.id) {
      el.srcObject = new MediaStream([track]);
    }
    setSpeakerphoneOn(isSpeaker, el, rtkClient).catch(() => {});
    el.play().catch(() => {});
  }, [participant?.audioTrack, isSpeaker, rtkClient]);

  return <audio ref={audioRef} autoPlay playsInline />;
};

const GroupParticipantTile: React.FC<{
  participant: any;
  isVideoCall: boolean;
}> = ({ participant, isVideoCall }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hasVideo = Boolean(isVideoCall && participant?.videoTrack && participant?.videoEnabled !== false);
  const pName = participant?.name && participant.name !== 'Moi' ? participant.name : 'Participant';
  const isAudioOff = participant?.audioEnabled === false;

  useEffect(() => {
    const el = videoRef.current;
    const track = participant?.videoTrack;
    if (!el || !track || !hasVideo) return;
    const currentId = (el.srcObject as MediaStream | null)?.getVideoTracks?.()[0]?.id;
    if (currentId !== track.id) {
      el.srcObject = new MediaStream([track]);
    }
    el.play().catch(() => {});
  }, [participant?.videoTrack, hasVideo]);

  return (
    <div className="relative rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 flex flex-col items-center justify-center min-h-[150px] h-full shadow-lg">
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-4">
          {participant?.picture ? (
            <img src={participant.picture} alt={pName} className="w-16 h-16 rounded-full object-cover border-2 border-blue-500/60" />
          ) : (
            <div className="w-16 h-16 rounded-full bg-blue-600/25 border-2 border-blue-500/60 text-blue-300 font-black text-2xl flex items-center justify-center">
              {pName.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
      )}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-sm">
        <span className="text-[11px] font-bold text-white truncate">{pName}</span>
        {isAudioOff ? (
          <MicOff size={12} className="text-rose-400 shrink-0" />
        ) : (
          <Mic size={12} className="text-emerald-400 shrink-0" />
        )}
      </div>
    </div>
  );
};

export const CallModal: React.FC<CallModalProps> = ({
  isOpen,
  onClose,
  otherUser,
  callType,
  callId,
  channelName,
  meetingId,
  initialToken,
  initialTokenFetchedAt,
  preAcquiredStream,
  initialPermissionError,
  onRetryOutgoingPermission,
  isIncoming = false,
  onRecall,
  currentUserUid,
  isGroupCall = false,
  groupName,
  firebaseWriteStatus
}) => {
  const isTargetOnline = !!(otherUser as any)?.isOnline;
  const otherUserUid = (otherUser as any)?.uid || (otherUser as any)?.id || '';
  const deterministicMeetingName = isGroupCall
    ? (channelName || callId || '')
    : ((currentUserUid && otherUserUid)
      ? getMeetingIdForCall(currentUserUid, otherUserUid)
      : (channelName || callId || ''));

  const [callMeetingId, setCallMeetingId] = useState<string | undefined>(meetingId);
  const callMeetingIdRef = useRef<string | undefined>(meetingId);
  const channelNameRef = useRef<string | undefined>(deterministicMeetingName || channelName || callId);
  const hasRemoteStreamArrivedRef = useRef<boolean>(false);
  const [participantsCount, setParticipantsCount] = useState<number>(0);
  const [remoteParticipantsList, setRemoteParticipantsList] = useState<any[]>([]);

  useEffect(() => {
    if (meetingId) {
      callMeetingIdRef.current = meetingId;
      if (meetingId !== callMeetingId) {
        setCallMeetingId(meetingId);
      }
    }
  }, [meetingId, callMeetingId]);

  useEffect(() => {
    channelNameRef.current = deterministicMeetingName || channelName || callId;
  }, [deterministicMeetingName, channelName, callId]);

  const [callState, setCallState] = useState<'calling' | 'ringing' | 'connected' | 'ended' | 'rejected' | 'busy'>(
    isIncoming ? 'ringing' : 'calling'
  );
  // Status message:
  // If callee is online: "Appel en cours...". If callee not online: write nothing at all!
  const [statusMessage, setStatusMessage] = useState<string>(() => {
    if (isIncoming) return 'Appel entrant...';
    return isTargetOnline ? 'Appel en cours...' : '';
  });

  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(callType === 'video');
  // Par défaut en mode oreille (isSpeaker = false) pour éviter la boucle haut-parleur/micro
  const [isSpeaker, setIsSpeaker] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  const isMutedRef = useRef<boolean>(false);
  const isVideoEnabledRef = useRef<boolean>(callType === 'video');
  const isSpeakerRef = useRef<boolean>(false);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isVideoEnabledRef.current = isVideoEnabled;
  }, [isVideoEnabled]);

  useEffect(() => {
    isSpeakerRef.current = isSpeaker;
  }, [isSpeaker]);

  useEffect(() => {
    const defaultSpeaker = false;
    setIsSpeaker(defaultSpeaker);
    isSpeakerRef.current = defaultSpeaker;
    setIsVideoEnabled(callType === 'video');
    isVideoEnabledRef.current = callType === 'video';
  }, [callId, callType]);

  // Multi-participant Invite Modal State
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [availableContacts, setAvailableContacts] = useState<UserProfile[]>([]);
  const [inviteSearchQuery, setInviteSearchQuery] = useState('');
  const [invitedUids, setInvitedUids] = useState<string[]>([]);

  // Draggable PiP (Picture in Picture) for self-view video
  const [pipPosition, setPipPosition] = useState<{ x: number; y: number }>({ x: 16, y: 70 });
  const isDraggingPipRef = useRef(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initX: number; initY: number }>({
    startX: 0,
    startY: 0,
    initX: 16,
    initY: 70
  });

  // Audio Equalizer & Visualizer
  const [voiceBars, setVoiceBars] = useState<number[]>([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const visualizerRafRef = useRef<number | null>(null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const localStreamRef = useRef<MediaStream | null>(preAcquiredStream || null);
  const preAcquiredStreamRef = useRef<MediaStream | null>(preAcquiredStream || null);
  const voiceProcessorRef = useRef<CleanVoiceProcessor | null>(null);
  const rtkClientRef = useRef<any>(null);
  const activeRtkCallIdRef = useRef<string | null>(null);
  const isJoiningRef = useRef<boolean>(false);
  const hasJoinedCallIdRef = useRef<string | null>(null);
  const callerInitialTokenRef = useRef<{ callId: string; token: string; fetchedAt: number; used: boolean } | null>(null);
  const myPreFetchedTokenRef = useRef<{
    callId: string;
    userId: string;
    token: string;
    meetingId: string;
    roomName: string;
    fetchedAt: number;
  } | null>(null);
  const myPreFetchPromiseRef = useRef<{
    callId: string;
    userId: string;
    promise: Promise<{ token: string; meetingId: string; roomName: string; fetchedAt: number }>;
  } | null>(null);
  const adaptiveVideoIntervalRef = useRef<any>(null);
  const wakeLockRef = useRef<any>(null);
  const [realtimeError, setRealtimeError] = useState<string | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(initialPermissionError || null);
  const [hasMediaReady, setHasMediaReady] = useState<boolean>(Boolean(preAcquiredStream));
  const timerRef = useRef<any>(null);
  const timeoutRef = useRef<any>(null);
  const toneIntervalRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (preAcquiredStream) {
      preAcquiredStreamRef.current = preAcquiredStream;
      localStreamRef.current = preAcquiredStream;
      setHasMediaReady(true);
      if (callType === 'video' && localVideoRef.current) {
        const vTrack = preAcquiredStream.getVideoTracks()[0];
        if (vTrack) {
          localVideoRef.current.srcObject = new MediaStream([vTrack]);
          localVideoRef.current.play().catch(() => {});
        }
      }
    }
  }, [preAcquiredStream, callType]);

  useEffect(() => {
    if (initialPermissionError) {
      setPermissionError(initialPermissionError);
    }
  }, [initialPermissionError]);

  useEffect(() => {
    if (callId && initialToken && !isIncoming) {
      if (!callerInitialTokenRef.current || callerInitialTokenRef.current.callId !== callId || callerInitialTokenRef.current.token !== initialToken) {
        callerInitialTokenRef.current = {
          callId,
          token: initialToken,
          fetchedAt: initialTokenFetchedAt || Date.now(),
          used: false
        };
      }
    }
  }, [callId, initialToken, initialTokenFetchedAt, isIncoming]);

  // Load contacts for invite modal
  useEffect(() => {
    if (!isOpen || !currentUserUid) return;
    async function loadContacts() {
      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        const list: UserProfile[] = [];
        usersSnap.forEach((d) => {
          if (d.id !== currentUserUid && d.id !== (otherUser as any).id && d.id !== (otherUser as any).uid) {
            list.push({ id: d.id, uid: d.id, ...d.data() } as UserProfile);
          }
        });
        setAvailableContacts(list);
      } catch (e) {
        console.warn('Contacts load note:', e);
      }
    }
    loadContacts();
  }, [isOpen, currentUserUid, otherUser]);

  // Dynamic voice visualizer & acoustic ripple loop during active audio/video call
  useEffect(() => {
    if (!isOpen || callState !== 'connected') {
      setIsSpeaking(false);
      setVoiceBars([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
      if (visualizerRafRef.current) {
        cancelAnimationFrame(visualizerRafRef.current);
        visualizerRafRef.current = null;
      }
      return;
    }

    let isRunning = true;
    let fallbackFreqData: Uint8Array<ArrayBuffer> | null = null;

    const renderVisualizer = () => {
      if (!isRunning) return;

      const processorAnalyser = voiceProcessorRef.current?.getAnalyser();
      if (processorAnalyser) {
        if (!fallbackFreqData || fallbackFreqData.length !== processorAnalyser.frequencyBinCount) {
          fallbackFreqData = new Uint8Array(processorAnalyser.frequencyBinCount);
        }
        processorAnalyser.getByteFrequencyData(fallbackFreqData);
        let sum = 0;
        const bars: number[] = [];
        const step = Math.max(1, Math.floor(fallbackFreqData.length / 12));
        for (let i = 0; i < 12; i++) {
          const val = fallbackFreqData[i * step] || 0;
          sum += val;
          bars.push(Math.round(4 + (val / 255) * 32));
        }
        const avg = sum / (fallbackFreqData.length || 1);
        const speakingNow = avg > 8 && !isMuted;
        setIsSpeaking(speakingNow);
        setVoiceBars(speakingNow ? bars : [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
      } else {
        setIsSpeaking(false);
        setVoiceBars([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
      }

      visualizerRafRef.current = requestAnimationFrame(renderVisualizer);
    };

    visualizerRafRef.current = requestAnimationFrame(renderVisualizer);

    return () => {
      isRunning = false;
      if (visualizerRafRef.current) {
        cancelAnimationFrame(visualizerRafRef.current);
      }
    };
  }, [isOpen, callState, isMuted]);

  // =========================================================================
  // SONNERIE & TONES (Caller hears tuuu... tuuu..., Callee hears real phone ring)
  // =========================================================================
  const startCallerWaitingTone = () => {
    // Caller waiting tone: standard 425Hz "tuuuu... tuuuu..." (1.2s beep, 3.2s silence)
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;

      const playTuu = () => {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(425, ctx.currentTime);

        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + 1.2);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.25);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start();
        osc.stop(ctx.currentTime + 1.25);
      };

      playTuu();
      toneIntervalRef.current = setInterval(playTuu, 4400);
    } catch (e) {
      console.warn('Waiting tone note:', e);
    }
  };

  const startCalleeRingtone = () => {
    // Callee incoming ringtone: real ringing telephone cadence with vibration
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;

      const playRing = () => {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') return;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(440, ctx.currentTime);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(480, ctx.currentTime);

        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.8);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start();
        osc2.start();
        osc1.stop(ctx.currentTime + 1.8);
        osc2.stop(ctx.currentTime + 1.8);

        // Vibrate phone
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([500, 250, 500, 250]);
        }
      };

      playRing();
      toneIntervalRef.current = setInterval(playRing, 3500);
    } catch (e) {
      console.warn('Ringtone note:', e);
    }
  };

  const stopAllTones = () => {
    if (toneIntervalRef.current) {
      clearInterval(toneIntervalRef.current);
      toneIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try { audioContextRef.current.close(); } catch {}
      audioContextRef.current = null;
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(0);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopAllTones();
      return;
    }

    if (callState === 'calling' && !isIncoming) {
      // Caller hears waiting tuuuu...
      startCallerWaitingTone();
    } else if (callState === 'ringing' && isIncoming) {
      // Callee hears real phone ringtone
      startCalleeRingtone();
    } else {
      stopAllTones();
    }

    return () => stopAllTones();
  }, [isOpen, callState, isIncoming]);

  // NOTE: NEVER call getUserMedia on mount/background here!
  // Camera + microphone permissions are strictly requested ONLY when the user clicks APPELER or DÉCROCHER.

  // Caller 2-minute no-answer timeout + cleanup on unmount
  useEffect(() => {
    if (!isOpen) return;

    if (!isIncoming && !isGroupCall) {
      timeoutRef.current = setTimeout(() => {
        if (callState === 'calling' || callState === 'ringing') {
          setStatusMessage('Aucune réponse');
          setCallState('ended');
          stopAllTones();
          if (callId) {
            endCallSession(callId, 'missed', 0);
          }
        }
      }, 120000);
    }

    return () => {
      stopAllTones();
      if (timerRef.current) clearInterval(timerRef.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [isOpen, isIncoming, callId]);

  // Background Audio & Screen-Lock Resilience (keeps mic & speaker alive when screen locks or app is backgrounded)
  useEffect(() => {
    if (!isOpen) return;

    const handleVisibilityOrFocus = () => {
      voiceProcessorRef.current?.resumeContext().catch(() => {});
      const cleanTrack = voiceProcessorRef.current?.getTrack();
      if (cleanTrack && !isMutedRef.current) {
        cleanTrack.enabled = true;
      }
      if (remoteAudioRef.current && remoteAudioRef.current.srcObject) {
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    // MediaSession keeps browser audio focus active during background / lockscreen
    try {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `Appel AUDIS (${otherUser.displayName || 'Correspondant'})`,
          artist: callType === 'video' ? 'Appel vidéo en cours' : 'Appel vocal en cours',
          album: 'AUDIS'
        });
        navigator.mediaSession.playbackState = 'playing';
      }
    } catch {}

    // Acquire Screen Wake Lock during active call (safe fallback if unsupported)
    if ('wakeLock' in navigator && typeof (navigator as any).wakeLock?.request === 'function') {
      (navigator as any).wakeLock.request('screen').then((lock: any) => {
        wakeLockRef.current = lock;
      }).catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      try {
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'none';
        }
      } catch {}
    };
  }, [isOpen, callType, otherUser.displayName]);

  // Apply speakerphone / earpiece routing whenever toggled or call opens
  useEffect(() => {
    if (!isOpen) return;
    setSpeakerphoneOn(isSpeaker, remoteAudioRef.current, rtkClientRef.current).catch(() => {});
    voiceProcessorRef.current?.setSpeakerMode(isSpeaker);
  }, [isOpen, isSpeaker]);

  // Keep local PiP video synced when switching into connected video view
  useEffect(() => {
    if (!isOpen || callType !== 'video' || callState !== 'connected') return;
    if (localVideoRef.current) {
      const rtkTrack = rtkClientRef.current?.self?.videoTrack;
      if (rtkTrack) {
        localVideoRef.current.srcObject = new MediaStream([rtkTrack]);
        localVideoRef.current.play().catch(() => {});
      } else if (localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
        localVideoRef.current.play().catch(() => {});
      }
    }
  }, [isOpen, callType, callState, isVideoEnabled]);

  // Subscribe to real Firestore Call updates
  useEffect(() => {
    if (!callId) return;

    const unsubscribe = subscribeToCall(callId, (data) => {
      if (!data) return;

      const docMeetingId = data.meetingId || data.fcmData?.meetingId;
      if (docMeetingId) {
        callMeetingIdRef.current = docMeetingId;
        setCallMeetingId((prev) => prev || docMeetingId);
      }
      if (data.channelName) {
        channelNameRef.current = data.channelName;
      }

      if (data.status === 'accepted' || data.status === 'connected' || data.status === 'active') {
        stopAllTones();
        setCallState('connected');
        setStatusMessage(isGroupCall ? 'En communication (groupe)...' : 'Connexion en cours...');
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        // NOTE: Counter does NOT start on answer - only when remote stream/participant arrives!
      } else if (data.status === 'busy') {
        stopAllTones();
        setCallState('busy');
        setStatusMessage('Occupé');
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        setTimeout(() => handleEndCall(), 2500);
      } else if (data.status === 'rejected') {
        stopAllTones();
        setCallState('rejected');
        setStatusMessage('Appel refusé');
        stopMedia();
        if (timerRef.current) clearInterval(timerRef.current);
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
      } else if (data.status === 'ended' || data.status === 'missed') {
        stopAllTones();
        setCallState('ended');
        setStatusMessage(data.status === 'missed' ? 'Aucune réponse' : 'Appel terminé');
        stopMedia();
        if (timerRef.current) clearInterval(timerRef.current);
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
      } else if (data.status === 'ringing') {
        if (isTargetOnline || isGroupCall) {
          setStatusMessage('Appel en cours...');
        }
      }
    });

    return () => unsubscribe();
  }, [callId, isTargetOnline, isGroupCall]);

  // PRÉ-CHARGEMENT B :
  // - Pré-charge UNIQUEMENT le propre token de B avec le propre UID de B (jamais callerId, jamais un cache global)
  // - Stocké uniquement dans myPreFetchedTokenRef, jeté immédiatement après 1 utilisation
  useEffect(() => {
    if (!isOpen || !isIncoming || !callId) return;
    const myUid = auth.currentUser?.uid || currentUserUid || '';
    if (!myUid) return;
    if (otherUserUid && myUid === otherUserUid) {
      console.error('[AUDIS] Pré-chargement ignoré : UID identique à callerId', myUid);
      return;
    }
    if (
      (myPreFetchedTokenRef.current?.callId === callId && myPreFetchedTokenRef.current.userId === myUid) ||
      (myPreFetchPromiseRef.current?.callId === callId && myPreFetchPromiseRef.current.userId === myUid)
    ) {
      return;
    }

    const effectiveMeetingId = callMeetingIdRef.current || meetingId || (otherUser as any)?.meetingId;
    const effectiveChannelName = deterministicMeetingName || channelNameRef.current || callId;

    const promise = getCallParticipantToken(
      callId,
      myUid,
      'Moi',
      false,
      effectiveMeetingId,
      effectiveChannelName,
      otherUserUid
    ).then((session) => {
      const stored = {
        callId,
        userId: myUid,
        token: session.token,
        meetingId: session.meetingId,
        roomName: session.roomName,
        fetchedAt: session.fetchedAt || Date.now()
      };
      myPreFetchedTokenRef.current = stored;
      if (myPreFetchPromiseRef.current?.callId === callId) {
        myPreFetchPromiseRef.current = null;
      }
      if (session.meetingId) {
        callMeetingIdRef.current = session.meetingId;
        setCallMeetingId((prev) => prev || session.meetingId);
      }
      return session;
    });

    myPreFetchPromiseRef.current = {
      callId,
      userId: myUid,
      promise
    };
    promise.catch((err) => {
      if (myPreFetchPromiseRef.current?.callId === callId) {
        myPreFetchPromiseRef.current = null;
      }
      console.warn('[AUDIS] Pré-chargement token B note:', err?.message || err);
    });
  }, [isOpen, isIncoming, callId, currentUserUid, otherUserUid, deterministicMeetingName, meetingId]);

  // Connexion RealtimeKit :
  // - Ne démarre JAMAIS sans permission micro/caméra déjà accordée par le clic APPELER (A) ou DÉCROCHER (B)
  // - Jamais de token partagé entre A et B
  // - Un token ne sert qu'une fois ; si myPreFetchedToken échoue (Failed to initialize / InvalidStateError closed), redemande un token neuf
  const hasAuthenticatedUid = Boolean(auth.currentUser?.uid || currentUserUid);
  const isReadyForCallerEarlyJoin =
    !isIncoming &&
    hasAuthenticatedUid &&
    hasMediaReady &&
    !permissionError &&
    (callState === 'calling' || callState === 'connected') &&
    Boolean((callMeetingId || meetingId) && (initialToken || firebaseWriteStatus?.success));
  const isReadyForCalleeJoin =
    isIncoming &&
    hasAuthenticatedUid &&
    hasMediaReady &&
    !permissionError &&
    callState === 'connected';
  const shouldConnectRealtimeKit = Boolean(
    isOpen &&
    callId &&
    callState !== 'ended' &&
    callState !== 'rejected' &&
    callState !== 'busy' &&
    (isReadyForCallerEarlyJoin || isReadyForCalleeJoin)
  );

  useEffect(() => {
    if (!shouldConnectRealtimeKit || !callId) return;
    if (isJoiningRef.current || hasJoinedCallIdRef.current === callId || activeRtkCallIdRef.current === callId) return;

    activeRtkCallIdRef.current = callId;
    isJoiningRef.current = true;
    let isCancelled = false;

    async function connectRealtimeKitSession() {
      try {
        setRealtimeError(null);
        if (isIncoming) {
          setStatusMessage('Connexion...');
        }

        const myUid = auth.currentUser?.uid || currentUserUid || '';
        if (!myUid) {
          throw new Error('Utilisateur non connecté.');
        }
        if (isIncoming && otherUserUid && myUid === otherUserUid) {
          throw new Error(`Identité invalide : B (${myUid}) ne peut pas rejoindre avec l'UID de l'appelant.`);
        }

        const effectiveMeetingId = callMeetingIdRef.current || meetingId || (otherUser as any)?.meetingId;
        const effectiveChannelName = channelNameRef.current || deterministicMeetingName || callId!;

        // 1. Always leave any previous/closed RealtimeKit client before creating a new one
        if (rtkClientRef.current) {
          try {
            await rtkClientRef.current.leave();
          } catch {}
          rtkClientRef.current = null;
        }

        // 2. Obtain a single-use token for THIS participant's own UID
        let myPreFetchedToken = '';
        let sessionToken = '';
        let sessionMeetingId = effectiveMeetingId || '';
        let usedPreFetchedOrInitialToken = false;

        try {
          if (isIncoming) {
            if (myPreFetchPromiseRef.current && myPreFetchPromiseRef.current.callId === callId && myPreFetchPromiseRef.current.userId === myUid) {
              try {
                await myPreFetchPromiseRef.current.promise;
              } catch {}
            }

            const prefetched = myPreFetchedTokenRef.current;
            // Clear immediately on read — single use only!
            myPreFetchedTokenRef.current = null;
            myPreFetchPromiseRef.current = null;

            if (prefetched && prefetched.callId === callId && prefetched.userId === myUid && prefetched.token) {
              myPreFetchedToken = prefetched.token;
              sessionToken = myPreFetchedToken;
              sessionMeetingId = prefetched.meetingId || sessionMeetingId;
              myPreFetchedToken = ''; // discard reference immediately after handoff
              usedPreFetchedOrInitialToken = true;
            } else {
              const fresh = await getCallParticipantToken(
                callId!,
                myUid,
                'Moi',
                false,
                effectiveMeetingId,
                effectiveChannelName,
                otherUserUid
              );
              sessionToken = fresh.token;
              sessionMeetingId = fresh.meetingId || sessionMeetingId;
            }
          } else {
            const callerTok = callerInitialTokenRef.current;
            callerInitialTokenRef.current = null; // single use: consume & clear immediately
            if (callerTok && callerTok.callId === callId && callerTok.token && !callerTok.used) {
              callerTok.used = true;
              sessionToken = callerTok.token;
              usedPreFetchedOrInitialToken = true;
            } else {
              const fresh = await getCallParticipantToken(
                callId!,
                myUid,
                'Moi',
                true,
                effectiveMeetingId,
                effectiveChannelName,
                otherUserUid
              );
              sessionToken = fresh.token;
              sessionMeetingId = fresh.meetingId || sessionMeetingId;
            }
          }

          if (sessionMeetingId) {
            callMeetingIdRef.current = sessionMeetingId;
            setCallMeetingId(sessionMeetingId);
          }
        } catch (tokenErr: any) {
          const msg = tokenErr?.message || String(tokenErr);
          console.error('[CallModal] Erreur token :', msg);
          activeRtkCallIdRef.current = null;
          isJoiningRef.current = false;
          if (!isCancelled) {
            setRealtimeError(`Erreur token : ${msg}`);
            setStatusMessage('Erreur token');
          }
          return;
        }

        if (isCancelled || !sessionToken) {
          activeRtkCallIdRef.current = null;
          isJoiningRef.current = false;
          return;
        }

        // 3. Verify we have the user-gesture MediaStream (no background getUserMedia if permission denied)
        const activeMediaStream = preAcquiredStreamRef.current;
        if (!activeMediaStream) {
          activeRtkCallIdRef.current = null;
          isJoiningRef.current = false;
          if (!isCancelled) {
            setHasMediaReady(false);
            setPermissionError('Permission refusée, clique à nouveau pour autoriser');
          }
          return;
        }

        // 4. Prepare Web Audio studio voice DSP + user-gesture video track
        let customAudioTrack: MediaStreamTrack | null = null;
        if (!isMutedRef.current) {
          try {
            const processor = await createCleanVoiceProcessorFromStream(activeMediaStream, isSpeakerRef.current);
            if (isCancelled) {
              processor.dispose();
              activeRtkCallIdRef.current = null;
              isJoiningRef.current = false;
              return;
            }
            voiceProcessorRef.current = processor;
            customAudioTrack = processor.getTrack();
          } catch (dspErr) {
            console.warn('[AUDIS Audio] DSP note:', dspErr);
            customAudioTrack = activeMediaStream.getAudioTracks()[0] || null;
          }
        }

        const customVideoTrack =
          callType === 'video' && isVideoEnabledRef.current
            ? activeMediaStream.getVideoTracks()[0] || null
            : null;

        // Helper: init + join ONCE with a given single-use token
        const initAndJoinOnce = async (tokenToUse: string) => {
          const preparedClient = await prepareRealtimeKitClient(tokenToUse);
          if (isCancelled) {
            try { await preparedClient.leave(); } catch {}
            return null;
          }
          try {
            const joinedClient = await joinPreparedRealtimeKitMeeting(preparedClient, {
              audio: !isMutedRef.current,
              video: isVideoEnabledRef.current,
              customAudioTrack,
              customVideoTrack
            });
            return joinedClient;
          } catch (joinErr) {
            try { await preparedClient.leave(); } catch {}
            throw joinErr;
          }
        };

        let client: any = null;
        try {
          client = await initAndJoinOnce(sessionToken);
        } catch (firstErr: any) {
          const firstMsg = firstErr?.message || String(firstErr);
          const isRecoverableTokenOrStateErr =
            usedPreFetchedOrInitialToken ||
            /failed to initialize|invalidstateerror|closed/i.test(firstMsg);

          if (isRecoverableTokenOrStateErr && !isCancelled) {
            console.warn(`[CallModal] Token initial/pré-chargé rejeté (${firstMsg}) -> demande d'un nouveau token neuf pour ${myUid}`);
            try {
              const fresh = await getCallParticipantToken(
                callId!,
                myUid,
                'Moi',
                !isIncoming,
                callMeetingIdRef.current || effectiveMeetingId,
                effectiveChannelName,
                otherUserUid
              );
              if (fresh.meetingId) {
                callMeetingIdRef.current = fresh.meetingId;
                setCallMeetingId(fresh.meetingId);
              }
              client = await initAndJoinOnce(fresh.token);
            } catch (retryErr: any) {
              const retryMsg = retryErr?.message || String(retryErr);
              console.error('[CallModal] Erreur join (après nouveau token) :', retryMsg);
              activeRtkCallIdRef.current = null;
              hasJoinedCallIdRef.current = null;
              isJoiningRef.current = false;
              voiceProcessorRef.current?.dispose();
              voiceProcessorRef.current = null;
              if (!isCancelled) {
                setRealtimeError(`Erreur join : ${retryMsg}`);
                setStatusMessage('Erreur join');
              }
              return;
            }
          } else {
            console.error('[CallModal] Erreur join :', firstMsg);
            activeRtkCallIdRef.current = null;
            hasJoinedCallIdRef.current = null;
            isJoiningRef.current = false;
            voiceProcessorRef.current?.dispose();
            voiceProcessorRef.current = null;
            if (!isCancelled) {
              setRealtimeError(`Erreur join : ${firstMsg}`);
              setStatusMessage('Erreur join');
            }
            return;
          }
        }

        if (isCancelled || !client) {
          if (client) {
            try { await client.leave(); } catch {}
          }
          activeRtkCallIdRef.current = null;
          isJoiningRef.current = false;
          return;
        }

        hasJoinedCallIdRef.current = callId!;
        rtkClientRef.current = client;
        isJoiningRef.current = false;

        // Apply speakerphone / earpiece routing immediately on join
        setSpeakerphoneOn(isSpeakerRef.current, remoteAudioRef.current, client).catch(() => {});

        // Sync local stream & self PiP video from RealtimeKit's active local tracks
        const syncLocalPreviewFromSelf = () => {
          try {
            const selfAudioTrack = client.self?.audioTrack;
            const selfVideoTrack = client.self?.videoTrack;
            const tracks = [selfAudioTrack, selfVideoTrack].filter(Boolean);
            if (tracks.length > 0) {
              localStreamRef.current = new MediaStream(tracks);
            }
            if (localVideoRef.current && selfVideoTrack) {
              localVideoRef.current.srcObject = new MediaStream([selfVideoTrack]);
              localVideoRef.current.play().catch(() => {});
            }
          } catch (e) {
            console.warn('Local preview sync note:', e);
          }
        };
        syncLocalPreviewFromSelf();
        client.self?.on?.('videoUpdate', syncLocalPreviewFromSelf);
        client.self?.on?.('audioUpdate', syncLocalPreviewFromSelf);

        if (isIncoming) {
          setStatusMessage('Connexion...');
        }

        // Start timer ONLY when remote participant/stream arrives
        const triggerTimerOnRemoteStream = () => {
          if (!hasRemoteStreamArrivedRef.current) {
            hasRemoteStreamArrivedRef.current = true;
            stopAllTones();
            setCallState('connected');
            setStatusMessage('En communication');
            startTimer();
          }
        };

        const getRemoteJoinedParticipants = (): any[] => {
          const joined = client.participants?.joined;
          if (!joined) return [];
          let list: any[] = [];
          if (typeof joined.toArray === 'function') list = joined.toArray();
          else if (joined instanceof Map || typeof joined.values === 'function') list = Array.from(joined.values());
          else if (Array.isArray(joined)) list = joined;
          else list = Object.values(joined);
          return list.filter(
            (p: any) => p && p.id !== client.self?.id && p.id !== client.peerId
          );
        };

        const whoLabel = isIncoming ? 'B' : 'A';
        let lastLoggedParticipantCount = 1 + getRemoteJoinedParticipants().length;
        console.log(`${whoLabel} a rejoint, participants = ${lastLoggedParticipantCount}`);

        const attachRemoteTracks = () => {
          try {
            const remoteParticipants = getRemoteJoinedParticipants();
            setRemoteParticipantsList([...remoteParticipants]);
            const totalInRoom = 1 + remoteParticipants.length; // 1 (self) + remote participants
            setParticipantsCount(totalInRoom);
            if (totalInRoom !== lastLoggedParticipantCount) {
              lastLoggedParticipantCount = totalInRoom;
              console.log(`${whoLabel} a rejoint, participants = ${totalInRoom}`);
            }

            if (isGroupCall) {
              // Group call renders per-participant tiles & audio players; start timer when joined or remote joins
              if (remoteParticipants.length > 0) {
                triggerTimerOnRemoteStream();
              } else if (!hasRemoteStreamArrivedRef.current) {
                startTimer();
              }
              return;
            }

            const remote = remoteParticipants[0];

            if (remote) {
              let trackAttached = false;

              // Remote Video track ONLY (muted video element so audio plays exclusively through remoteAudioRef!)
              if (remoteVideoRef.current && remote.videoTrack && remoteParticipants.length <= 1) {
                const currentTrackId = (remoteVideoRef.current.srcObject as MediaStream | null)?.getVideoTracks?.()[0]?.id;
                if (currentTrackId !== remote.videoTrack.id) {
                  remoteVideoRef.current.srcObject = new MediaStream([remote.videoTrack]);
                }
                remoteVideoRef.current.onloadedmetadata = triggerTimerOnRemoteStream;
                remoteVideoRef.current.onplay = triggerTimerOnRemoteStream;
                remoteVideoRef.current.play().catch((e) => console.warn('Remote video play note:', e));
                trackAttached = true;
              }

              // Remote Audio track EXCLUSIVELY via remoteAudioRef for 1-to-1 calls
              if (remote.audioTrack && remoteAudioRef.current && remoteParticipants.length <= 1) {
                const currentAudioTrackId = (remoteAudioRef.current.srcObject as MediaStream | null)?.getAudioTracks?.()[0]?.id;
                if (currentAudioTrackId !== remote.audioTrack.id) {
                  remoteAudioRef.current.srcObject = new MediaStream([remote.audioTrack]);
                }
                setSpeakerphoneOn(isSpeakerRef.current, remoteAudioRef.current, client).catch(() => {});
                remoteAudioRef.current.onloadedmetadata = triggerTimerOnRemoteStream;
                remoteAudioRef.current.onplay = triggerTimerOnRemoteStream;
                remoteAudioRef.current.play().catch((e) => console.warn('Audio auto-play note:', e));
                trackAttached = true;
              }

              // Start timer once remote participant has joined with active tracks
              if (trackAttached || remote.audioTrack || remote.videoTrack || remoteParticipants.length > 0) {
                triggerTimerOnRemoteStream();
              }
            }
          } catch (e) {
            console.warn('Track attach note:', e);
          }
        };

        // CRITICAL: In @cloudflare/realtimekit v2, participantJoined/videoUpdate/audioUpdate emit on participants.joined (ClientMap)!
        client.participants?.joined?.on?.('participantJoined', attachRemoteTracks);
        client.participants?.joined?.on?.('participantLeft', attachRemoteTracks);
        client.participants?.joined?.on?.('participantsUpdate', attachRemoteTracks);
        client.participants?.joined?.on?.('videoUpdate', attachRemoteTracks);
        client.participants?.joined?.on?.('audioUpdate', attachRemoteTracks);
        attachRemoteTracks();

        // Adaptive 720p -> 480p video monitor (protects voice priority on weak networks like Goma)
        if (callType === 'video') {
          let currentTier: '720p' | '480p' = '720p';
          if (adaptiveVideoIntervalRef.current) clearInterval(adaptiveVideoIntervalRef.current);
          adaptiveVideoIntervalRef.current = setInterval(async () => {
            if (!rtkClientRef.current || !isVideoEnabledRef.current) return;
            try {
              let weakNetwork = false;
              let strongNetwork = true;
              const navConn = (navigator as any).connection;
              if (navConn) {
                if (navConn.effectiveType === '2g' || navConn.effectiveType === '3g' || (typeof navConn.downlink === 'number' && navConn.downlink < 1.2)) {
                  weakNetwork = true;
                  strongNetwork = false;
                }
              }

              const producers: any[] = Array.isArray(rtkClientRef.current.self?.producers)
                ? rtkClientRef.current.self.producers
                : [];
              const videoProducer = producers.find((p) => p.kind === 'video' && !p.closed);
              if (videoProducer && typeof videoProducer.getStats === 'function') {
                const stats = await videoProducer.getStats();
                stats?.forEach?.((report: any) => {
                  if (report.type === 'remote-inbound-rtp') {
                    if ((report.roundTripTime && report.roundTripTime > 0.45) || (report.fractionLost && report.fractionLost > 0.04)) {
                      weakNetwork = true;
                      strongNetwork = false;
                    } else if ((report.roundTripTime && report.roundTripTime > 0.25) || (report.fractionLost && report.fractionLost > 0.015)) {
                      strongNetwork = false;
                    }
                  }
                });
              }

              if (weakNetwork && currentTier !== '480p') {
                currentTier = '480p';
                console.log('[AUDIS Video] Réseau faible détecté -> passage adaptatif en 640x480 (voix prioritaire)');
                await rtkClientRef.current.self?.updateVideoConstraints?.(ADAPTIVE_VIDEO_480P).catch(() => {});
                await applyBitrateAndCodecTuning(rtkClientRef.current, { videoTier: '480p' });
              } else if (strongNetwork && currentTier !== '720p') {
                currentTier = '720p';
                console.log('[AUDIS Video] Réseau stable -> retour 1280x720 @ 30fps (1 Mbps)');
                await rtkClientRef.current.self?.updateVideoConstraints?.(ADAPTIVE_VIDEO_720P).catch(() => {});
                await applyBitrateAndCodecTuning(rtkClientRef.current, { videoTier: '720p' });
              }
            } catch {}
          }, 4000);
        }
      } catch (err: any) {
        console.error('[Cloudflare RealtimeKit] Error in call session:', err);
        activeRtkCallIdRef.current = null;
        isJoiningRef.current = false;
        const msg = err?.message || 'Erreur RealtimeKit inconnue';
        if (!isCancelled) {
          setRealtimeError(`Erreur join : ${msg}`);
          setStatusMessage('Erreur RealtimeKit');
        }
      }
    }

    connectRealtimeKitSession();

    return () => {
      isCancelled = true;
    };
  }, [shouldConnectRealtimeKit, callId, currentUserUid, isIncoming, otherUserUid, callType]);

  // Clean up RealtimeKit session & audio processor ONLY when modal closes, callId changes, or call ends
  useEffect(() => {
    const isTerminalState = callState === 'ended' || callState === 'rejected' || callState === 'busy';
    if (isOpen && !isTerminalState) return;

    if (adaptiveVideoIntervalRef.current) {
      clearInterval(adaptiveVideoIntervalRef.current);
      adaptiveVideoIntervalRef.current = null;
    }
    if (rtkClientRef.current) {
      try { rtkClientRef.current.leave(); } catch {}
      rtkClientRef.current = null;
    }
    if (voiceProcessorRef.current) {
      voiceProcessorRef.current.dispose();
      voiceProcessorRef.current = null;
    }
    activeRtkCallIdRef.current = null;
  }, [isOpen, callState]);

  useEffect(() => {
    return () => {
      if (adaptiveVideoIntervalRef.current) {
        clearInterval(adaptiveVideoIntervalRef.current);
        adaptiveVideoIntervalRef.current = null;
      }
      if (rtkClientRef.current) {
        try { rtkClientRef.current.leave(); } catch {}
        rtkClientRef.current = null;
      }
      if (voiceProcessorRef.current) {
        voiceProcessorRef.current.dispose();
        voiceProcessorRef.current = null;
      }
      if (preAcquiredStreamRef.current) {
        preAcquiredStreamRef.current.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
        preAcquiredStreamRef.current = null;
      }
      activeRtkCallIdRef.current = null;
      hasJoinedCallIdRef.current = null;
      isJoiningRef.current = false;
      myPreFetchedTokenRef.current = null;
      myPreFetchPromiseRef.current = null;
      callerInitialTokenRef.current = null;
    };
  }, [callId]);

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setDuration((d) => d + 1);
    }, 1000);
  };

  const stopMedia = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      localStreamRef.current = null;
    }
    if (preAcquiredStreamRef.current) {
      preAcquiredStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      preAcquiredStreamRef.current = null;
    }
  };

  const handleEndCall = async () => {
    stopAllTones();
    hasRemoteStreamArrivedRef.current = false;
    setParticipantsCount(0);
    const finalDuration = duration;
    setCallState('ended');
    setStatusMessage('Appel terminé');
    stopMedia();
    if (adaptiveVideoIntervalRef.current) {
      clearInterval(adaptiveVideoIntervalRef.current);
      adaptiveVideoIntervalRef.current = null;
    }
    if (timerRef.current) clearInterval(timerRef.current);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    if (voiceProcessorRef.current) {
      voiceProcessorRef.current.dispose();
      voiceProcessorRef.current = null;
    }

    if (rtkClientRef.current) {
      try {
        await rtkClientRef.current.leave();
      } catch (e) {
        console.warn('RealtimeKit leave error:', e);
      }
      rtkClientRef.current = null;
    }
    activeRtkCallIdRef.current = null;
    hasJoinedCallIdRef.current = null;
    isJoiningRef.current = false;

    if (callId) {
      const myUid = auth.currentUser?.uid || currentUserUid || '';
      if (isGroupCall && myUid) {
        if (isIncoming && callState === 'ringing') {
          await rejectGroupCallSession(callId, myUid);
        } else {
          await leaveGroupCallSession(callId, myUid, finalDuration);
        }
      } else {
        await endCallSession(
          callId,
          isIncoming && callState === 'ringing' ? 'rejected' : finalDuration > 0 ? 'ended' : 'missed',
          finalDuration
        );
      }
    }

    setTimeout(() => {
      onClose();
    }, 600);
  };

  const handleAnswer = async () => {
    // Request mic (+ camera if video) STRICTLY inside the DÉCROCHER user click!
    stopAllTones();
    setRealtimeError(null);
    setPermissionError(null);

    try {
      const stream = await requestCallMediaOnUserAction(callType === 'video');
      preAcquiredStreamRef.current = stream;
      localStreamRef.current = stream;
      setHasMediaReady(true);
    } catch (mediaErr: any) {
      console.error('[CallModal] Permission média refusée au DÉCROCHER:', mediaErr);
      setHasMediaReady(false);
      setPermissionError('Permission refusée, clique à nouveau pour autoriser');
      return; // NEVER close screen on permission denied!
    }

    setSpeakerphoneOn(isSpeakerRef.current, remoteAudioRef.current, rtkClientRef.current).catch(() => {});
    try {
      remoteAudioRef.current?.play().catch(() => {});
    } catch {}

    setCallState('connected');
    setStatusMessage('Connexion...');

    if (callId) {
      const myUid = auth.currentUser?.uid || currentUserUid || '';
      const answerPromise = isGroupCall && myUid
        ? joinGroupCallSession(callId, myUid)
        : acceptCallSession(callId);
      answerPromise.catch((err: any) => {
        const msg = err?.message || String(err);
        console.error('[CallModal] Erreur acceptation appel:', msg);
        setRealtimeError(`Erreur acceptation appel : ${msg}`);
      });
    }
  };

  const handleRetryMediaPermission = async () => {
    setPermissionError(null);
    setRealtimeError(null);

    if (isIncoming) {
      await handleAnswer();
      return;
    }

    if (onRetryOutgoingPermission) {
      const res = await onRetryOutgoingPermission();
      if (res.granted && res.stream) {
        preAcquiredStreamRef.current = res.stream;
        localStreamRef.current = res.stream;
        setHasMediaReady(true);
        setPermissionError(null);
      } else {
        setHasMediaReady(false);
        setPermissionError(res.error || 'Permission refusée, clique à nouveau pour autoriser');
      }
      return;
    }

    try {
      const stream = await requestCallMediaOnUserAction(callType === 'video');
      preAcquiredStreamRef.current = stream;
      localStreamRef.current = stream;
      setHasMediaReady(true);
    } catch {
      setHasMediaReady(false);
      setPermissionError('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  const handleRecall = () => {
    hasRemoteStreamArrivedRef.current = false;
    setCallState('calling');
    setStatusMessage(isTargetOnline ? 'Appel en cours...' : '');
    setDuration(0);
    if (onRecall) {
      onRecall();
    }
  };

  const toggleMute = async () => {
    const nextMuted = !isMuted;
    isMutedRef.current = nextMuted;
    voiceProcessorRef.current?.setMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
    setIsMuted(nextMuted);

    if (rtkClientRef.current?.self) {
      try {
        if (nextMuted) {
          await rtkClientRef.current.self.disableAudio();
        } else {
          const cleanTrack = voiceProcessorRef.current?.getTrack();
          await rtkClientRef.current.self.enableAudio(cleanTrack || undefined);
          await applyBitrateAndCodecTuning(rtkClientRef.current);
        }
      } catch {}
    }
  };

  const toggleSpeaker = async () => {
    const nextSpeaker = !isSpeaker;
    setIsSpeaker(nextSpeaker);
    isSpeakerRef.current = nextSpeaker;
    voiceProcessorRef.current?.setSpeakerMode(nextSpeaker);
    await setSpeakerphoneOn(nextSpeaker, remoteAudioRef.current, rtkClientRef.current);
  };

  const toggleVideo = async () => {
    const nextVideo = !isVideoEnabled;
    isVideoEnabledRef.current = nextVideo;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = nextVideo;
      });
    }
    setIsVideoEnabled(nextVideo);

    if (rtkClientRef.current?.self) {
      try {
        if (nextVideo) {
          await rtkClientRef.current.self.enableVideo();
          await rtkClientRef.current.self.updateVideoConstraints?.(ADAPTIVE_VIDEO_720P).catch(() => {});
          await applyBitrateAndCodecTuning(rtkClientRef.current, { videoTier: '720p' });
        } else {
          await rtkClientRef.current.self.disableVideo();
        }
      } catch {}
    }
  };

  const switchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);

    if (rtkClientRef.current?.self && isVideoEnabledRef.current) {
      try {
        const producers: any[] = Array.isArray(rtkClientRef.current.self.producers)
          ? rtkClientRef.current.self.producers
          : [];
        const videoProducer = producers.find((p) => p.kind === 'video' && !p.closed);
        const newCamStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: nextFacing,
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 }
          }
        });
        const newTrack = newCamStream.getVideoTracks()[0];
        if (newTrack && videoProducer && typeof videoProducer.replaceTrack === 'function') {
          await videoProducer.replaceTrack({ track: newTrack });
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = new MediaStream([newTrack]);
            localVideoRef.current.play().catch(() => {});
          }
        } else {
          newCamStream.getTracks().forEach((t) => t.stop());
        }
      } catch (camErr) {
        console.warn('Switch camera note:', camErr);
        if (isPermissionDeniedError(camErr)) {
          setPermissionError('Permission refusée, clique à nouveau pour autoriser');
        }
      }
    }
  };

  const handleInviteContact = async (contact: UserProfile) => {
    if (!callId) return;
    await inviteParticipantToCall(callId, { id: contact.id || (contact as any).uid, displayName: contact.displayName || 'Correspondant' });
    setInvitedUids(prev => [...prev, contact.id || (contact as any).uid]);
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // PiP Drag Handlers for Mobile & Desktop
  const onPipTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    isDraggingPipRef.current = true;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    dragStartRef.current = {
      startX: clientX,
      startY: clientY,
      initX: pipPosition.x,
      initY: pipPosition.y
    };
  };

  const onPipTouchMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isDraggingPipRef.current) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const deltaX = clientX - dragStartRef.current.startX;
    const deltaY = clientY - dragStartRef.current.startY;

    const newX = Math.max(10, Math.min(window.innerWidth - 120, dragStartRef.current.initX - deltaX));
    const newY = Math.max(10, Math.min(window.innerHeight - 170, dragStartRef.current.initY + deltaY));
    setPipPosition({ x: newX, y: newY });
  };

  const onPipTouchEnd = () => {
    isDraggingPipRef.current = false;
  };

  if (!isOpen) return null;

  const photo = (otherUser as any)?.photoBase64 || (otherUser as any)?.photoURL || '';
  const name = isGroupCall
    ? (groupName || otherUser.displayName || 'Groupe AUDIS')
    : (otherUser.displayName || 'Correspondant');

  const filteredInviteContacts = availableContacts.filter(c => {
    if (!inviteSearchQuery.trim()) return true;
    const q = inviteSearchQuery.toLowerCase();
    return (c.displayName || '').toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q);
  });

  // Technical telemetry stays in console.log only (never displayed on the WhatsApp-style call screen)
  useEffect(() => {
    if (!isOpen) return;
    console.log('[CallModal Debug]', {
      callId,
      meeting: deterministicMeetingName || channelName || callMeetingId || null,
      meetingUuid: callMeetingId || meetingId || null,
      uid: currentUserUid || null,
      participantsCount,
      firebaseWriteStatus: firebaseWriteStatus || null
    });
  }, [isOpen, callId, deterministicMeetingName, channelName, callMeetingId, meetingId, currentUserUid, participantsCount, firebaseWriteStatus]);

  return (
    <div 
      className="fixed inset-0 z-50 h-[100dvh] bg-zinc-950 flex flex-col items-center justify-between overflow-hidden select-none"
      onMouseMove={onPipTouchMove}
      onMouseUp={onPipTouchEnd}
      onTouchMove={onPipTouchMove}
      onTouchEnd={onPipTouchEnd}
    >
      {/* Hidden audio element for crystal clear remote voice playback (1-to-1) + per-participant audio for group calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline />
      {(isGroupCall || remoteParticipantsList.length > 1) && remoteParticipantsList.map((p, idx) => (
        <GroupRemoteAudioPlayer
          key={p?.id || p?.userId || `gaudio-${idx}`}
          participant={p}
          isSpeaker={isSpeaker}
          rtkClient={rtkClientRef.current}
        />
      ))}

      {/* Red Media Permission Banner with "Réessayer" button */}
      {permissionError && (
        <div className="relative z-40 w-full max-w-lg px-4 mt-4 shrink-0">
          <div className="p-4 rounded-2xl bg-rose-950/98 border-2 border-rose-500 shadow-2xl backdrop-blur-md flex flex-col gap-3 ring-2 ring-rose-500/50">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 text-left">
                <p className="text-xs font-black uppercase tracking-wider text-rose-300">
                  Permission Micro / Caméra Requise
                </p>
                <p className="text-sm font-bold text-white mt-1 leading-snug">
                  {permissionError}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRetryMediaPermission}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
            >
              <RotateCcw size={15} />
              <span>Réessayer</span>
            </button>
          </div>
        </div>
      )}

      {/* Clean Connection Error Banner */}
      {realtimeError && (
        <div className="absolute top-16 left-4 right-4 z-50 p-4 rounded-2xl bg-rose-950/98 border-2 border-rose-500 shadow-2xl backdrop-blur-md flex items-start gap-3 ring-2 ring-rose-500/50">
          <AlertCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 text-left">
            <p className="text-xs font-black uppercase tracking-wider text-rose-300">
              Problème de connexion
            </p>
            <p className="text-xs font-bold text-white mt-1 break-words leading-relaxed">
              {realtimeError}
            </p>
          </div>
          <button 
            type="button" 
            onClick={() => setRealtimeError(null)}
            className="text-rose-300 hover:text-white p-1 rounded-lg bg-rose-900/60"
            title="Fermer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* =========================================================================
          TIKTOK-STYLE FULLSCREEN EDGE-TO-EDGE VIDEO OR CLEAN AUDIO DISPLAY
         ========================================================================= */}
      {(isGroupCall || remoteParticipantsList.length > 1) && callState === 'connected' ? (
        /* Group / Multi-participant Call Grid */
        <div className="relative z-10 flex-1 w-full max-w-2xl px-4 pt-14 pb-4 flex flex-col justify-center overflow-y-auto">
          <div className="text-center mb-3">
            <h2 className="text-lg font-black text-white truncate">{name}</h2>
            <p className="text-xs font-mono font-bold text-emerald-400">
              {formatDuration(duration)} • {Math.max(1, 1 + remoteParticipantsList.length)} dans l&apos;appel
            </p>
          </div>
          <div className={`grid gap-3 flex-1 max-h-[62vh] ${
            remoteParticipantsList.length === 0 ? 'grid-cols-1' : 'grid-cols-2'
          }`}>
            {remoteParticipantsList.map((participant, idx) => (
              <GroupParticipantTile
                key={participant?.id || participant?.userId || `gp-${idx}`}
                participant={participant}
                isVideoCall={callType === 'video'}
              />
            ))}
            {/* Self Tile */}
            <div className="relative rounded-2xl overflow-hidden bg-zinc-900 border border-blue-500/40 flex flex-col items-center justify-center min-h-[150px] h-full shadow-lg">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${callType === 'video' && isVideoEnabled ? '' : 'hidden'}`}
              />
              {!(callType === 'video' && isVideoEnabled) && (
                <div className="flex flex-col items-center justify-center gap-2 p-4">
                  <div className="w-16 h-16 rounded-full bg-zinc-800 border-2 border-zinc-700 text-white font-black text-2xl flex items-center justify-center">
                    V
                  </div>
                </div>
              )}
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-sm">
                <span className="text-[11px] font-bold text-white">Vous</span>
                {isMuted ? (
                  <MicOff size={12} className="text-rose-400 shrink-0" />
                ) : (
                  <Mic size={12} className="text-emerald-400 shrink-0" />
                )}
              </div>
            </div>
          </div>
        </div>
      ) : callType === 'video' && callState === 'connected' ? (
        /* Fullscreen edge-to-edge remote video (No black bars) */
        <div className="absolute inset-0 w-full h-full overflow-hidden bg-black">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />

          {/* Remote user fallback background */}
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/80 -z-10">
            {photo ? (
              <img src={photo} alt={name} className="w-28 h-28 rounded-full object-cover border-2 border-blue-500 shadow-2xl mb-4" />
            ) : (
              <div className="w-28 h-28 rounded-full bg-blue-600/30 text-blue-300 font-black text-4xl flex items-center justify-center border-2 border-blue-500 mb-4">
                {name.charAt(0)}
              </div>
            )}
            <h2 className="text-xl font-black text-white">{name}</h2>
            <span className="text-sm text-emerald-400 mt-1 font-mono font-bold">{formatDuration(duration)}</span>
          </div>

          {/* Draggable PiP (Self-view in top right) */}
          <div
            style={{
              top: `${pipPosition.y}px`,
              right: `${pipPosition.x}px`
            }}
            onMouseDown={onPipTouchStart}
            onTouchStart={onPipTouchStart}
            className="absolute z-30 w-24 h-36 sm:w-28 sm:h-40 rounded-2xl overflow-hidden bg-zinc-900 border-2 border-white/30 shadow-2xl cursor-grab active:cursor-grabbing touch-none transition-transform hover:scale-105"
            title="Glissez avec le doigt pour déplacer"
          >
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {!isVideoEnabled && (
              <div className="absolute inset-0 bg-zinc-900 flex items-center justify-center text-zinc-400">
                <VideoOff size={20} />
              </div>
            )}
            <span className="absolute bottom-1 left-2 text-[9px] font-bold text-white/80 drop-shadow">Vous</span>
          </div>
        </div>
      ) : (
        /* Audio Call View / Connecting View: Clean, sleek avatar with soundwaves */
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center w-full max-w-md text-center px-4 py-2">
          {/* Subtle background pulse */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-25">
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-blue-600 blur-3xl animate-pulse" />
          </div>

          <div className="relative inline-block mx-auto mb-5 sm:mb-8">
            {/* Dynamic Acoustic Soundwave ripples reacting to speech */}
            {callState === 'connected' && isSpeaking && (
              <>
                <div className="absolute -inset-4 rounded-full border-2 border-blue-400/60 animate-ping pointer-events-none" />
                <div className="absolute -inset-8 rounded-full border border-indigo-500/40 animate-pulse pointer-events-none" />
                <div className="absolute -inset-12 rounded-full bg-blue-500/15 blur-2xl pointer-events-none" />
              </>
            )}

            {photo ? (
              <img
                src={photo}
                alt={name}
                className={`w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover border-4 transition-all duration-300 shadow-2xl relative z-10 ${
                  callState === 'connected' && isSpeaking
                    ? 'border-blue-400 ring-4 ring-blue-500/30 scale-105'
                    : 'border-zinc-800'
                }`}
              />
            ) : (
              <div
                className={`w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-zinc-900 border-4 text-zinc-300 font-black text-4xl sm:text-5xl flex items-center justify-center shadow-2xl transition-all duration-300 relative z-10 ${
                  callState === 'connected' && isSpeaking
                    ? 'border-blue-400 ring-4 ring-blue-500/30 scale-105'
                    : 'border-zinc-800'
                }`}
              >
                {name.charAt(0)}
              </div>
            )}

            {/* Pulsing ring while ringing */}
            {(callState === 'calling' || callState === 'ringing') && (
              <div className="absolute -inset-3 rounded-full border-2 border-blue-500/60 animate-ping pointer-events-none" />
            )}
          </div>

          {/* Equalizer Waveform Bars */}
          {callState === 'connected' && (
            <div className="flex items-center justify-center gap-1.5 h-10 px-4 py-2 rounded-full bg-zinc-900/90 border border-zinc-800/80 shadow-inner mb-4">
              {voiceBars.map((height, idx) => (
                <div
                  key={idx}
                  style={{ height: `${Math.max(4, height)}px` }}
                  className={`w-1 rounded-full transition-all duration-75 ${
                    isSpeaking
                      ? 'bg-gradient-to-t from-blue-500 via-indigo-400 to-cyan-300 shadow-[0_0_8px_rgba(56,189,248,0.5)]'
                      : 'bg-zinc-700/60 h-1'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Contact Name & Status (Full screen JOKA T'APPELLE banner) */}
          <div className="space-y-2 w-full px-2">
            {isIncoming && callState === 'ringing' ? (
              <>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wider uppercase drop-shadow-lg animate-pulse">
                  {isGroupCall ? `${name.toUpperCase()}` : `${name.toUpperCase()} T'APPELLE`}
                </h1>
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  <span>
                    {isGroupCall
                      ? `Appel de groupe ${callType === 'video' ? 'vidéo' : 'vocal'} (${otherUser.displayName || 'Membre'})`
                      : (callType === 'video' ? 'Appel Vidéo Entrant' : 'Appel Vocal Entrant')}
                  </span>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">{name}</h2>
                <div className="text-sm font-semibold min-h-[24px]">
                  {callState === 'connected' ? (
                    <span className="text-emerald-400 font-mono font-bold text-lg">
                      {formatDuration(duration)}
                    </span>
                  ) : callState === 'busy' ? (
                    <span className="text-amber-400 font-bold">Occupé</span>
                  ) : (
                    <span className="text-zinc-400">{statusMessage}</span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          TOP BAR (No unnecessary branding labels, just the INVITER button)
         ========================================================================= */}
      <header
        className="relative z-20 shrink-0 w-full px-4 pt-4 flex items-center justify-between"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)' }}
      >
        {/* Call Timer or Status in Video Mode */}
        {callType === 'video' && callState === 'connected' ? (
          <div className="px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-xs font-mono font-bold text-emerald-400 shadow-lg">
            {formatDuration(duration)}
          </div>
        ) : (
          <div className="w-10" />
        )}

        {/* REQ 5: INVITER DANS L'APPEL (+ Personne) */}
        {callState === 'connected' && (
          <button
            type="button"
            onClick={() => setShowInviteModal(true)}
            className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-lg transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="Inviter un correspondant dans cet appel"
          >
            <UserPlus size={15} />
            <span>INVITER</span>
          </button>
        )}
      </header>

      {/* =========================================================================
          BOTTOM CONTROLS BAR (Sleek, refined icons)
         ========================================================================= */}
      <footer
        className="relative z-20 shrink-0 w-full max-w-md pb-8 px-4 flex flex-col items-center gap-6"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 24px)' }}
      >
        {callState === 'ringing' && isIncoming ? (
          /* Incoming Call Actions: DÉCROCHER (Green) or RACCROCHER (Red) */
          <div className="w-full flex items-center justify-around px-4">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleEndCall}
                className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer"
                title="Raccrocher"
              >
                <PhoneOff size={28} />
              </button>
              <span className="text-xs font-bold text-rose-400">REFUSER</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleAnswer}
                className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer animate-bounce"
                title="Décrocher"
              >
                <PhoneCall size={28} />
              </button>
              <span className="text-xs font-bold text-emerald-400">DÉCROCHER</span>
            </div>
          </div>
        ) : (callState === 'ended' || callState === 'rejected' || callState === 'busy') ? (
          /* Post-Call Actions: RAPPEL or ANNULER */
          <div className="flex items-center gap-3 w-full px-2">
            <button
              type="button"
              onClick={handleRecall}
              className="flex-1 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw size={16} />
              <span>RAPPEL</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3.5 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs transition-all cursor-pointer"
            >
              ANNULER
            </button>
          </div>
        ) : (
          /* Connected or Outgoing Controls */
          <div className="flex items-center justify-center gap-3.5 w-full">
            {/* Mute Mic */}
            <button
              type="button"
              onClick={toggleMute}
              className={`w-13 h-13 rounded-full flex items-center justify-center text-white transition-all cursor-pointer shadow-lg active:scale-95 ${
                isMuted ? 'bg-rose-600' : 'bg-zinc-900/80 backdrop-blur-md border border-zinc-700/80 hover:bg-zinc-800'
              }`}
              title={isMuted ? 'Activer micro' : 'Couper micro'}
            >
              {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>

            {/* Toggle Camera */}
            {callType === 'video' && (
              <button
                type="button"
                onClick={toggleVideo}
                className={`w-13 h-13 rounded-full flex items-center justify-center text-white transition-all cursor-pointer shadow-lg active:scale-95 ${
                  !isVideoEnabled ? 'bg-rose-600' : 'bg-zinc-900/80 backdrop-blur-md border border-zinc-700/80 hover:bg-zinc-800'
                }`}
                title={isVideoEnabled ? 'Couper caméra' : 'Activer caméra'}
              >
                {!isVideoEnabled ? <VideoOff size={20} /> : <Video size={20} />}
              </button>
            )}

            {/* Switch Camera (Front / Back) */}
            {callType === 'video' && (
              <button
                type="button"
                onClick={switchCamera}
                className="w-13 h-13 rounded-full bg-zinc-900/80 backdrop-blur-md border border-zinc-700/80 hover:bg-zinc-800 text-white flex items-center justify-center shadow-lg transition-all cursor-pointer active:scale-95"
                title="Changer de caméra"
              >
                <RotateCcw size={18} />
              </button>
            )}

            {/* Speakerphone (Haut-parleur = Blanc/Bleu) vs Earpiece (Oreille = Gris) */}
            <button
              type="button"
              onClick={toggleSpeaker}
              className={`w-13 h-13 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-lg active:scale-95 ${
                isSpeaker
                  ? 'bg-white text-blue-600 ring-2 ring-blue-400 shadow-[0_0_16px_rgba(59,130,246,0.45)]'
                  : 'bg-zinc-800/90 backdrop-blur-md border border-zinc-700 text-zinc-400 hover:bg-zinc-700'
              }`}
              title={isSpeaker ? 'Haut-parleur activé (cliquer pour oreille)' : 'Mode oreille (cliquer pour haut-parleur)'}
              aria-label={isSpeaker ? 'Haut-parleur activé' : 'Mode oreille'}
            >
              <Volume2 size={20} />
            </button>

            {/* Raccrocher */}
            <button
              type="button"
              onClick={handleEndCall}
              className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer ml-1"
              title="Raccrocher"
            >
              <PhoneOff size={24} />
            </button>
          </div>
        )}
      </footer>

      {/* =========================================================================
          INVITE MODAL: Translucent blurred glass backdrop, video still visible!
         ========================================================================= */}
      {showInviteModal && (
        <div className="absolute inset-0 z-40 bg-zinc-950/70 backdrop-blur-md flex flex-col justify-end p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md mx-auto bg-zinc-900/90 border border-zinc-800 rounded-3xl p-4 shadow-2xl space-y-3 max-h-[70vh] flex flex-col">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-blue-400" />
                <h3 className="text-sm font-bold text-white">Inviter dans l&apos;appel</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="p-1.5 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Search contacts */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={inviteSearchQuery}
                onChange={(e) => setInviteSearchQuery(e.target.value)}
                placeholder="Rechercher un correspondant..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Contacts list */}
            <div className="flex-1 overflow-y-auto space-y-2 py-1">
              {filteredInviteContacts.length === 0 ? (
                <div className="text-center py-6 text-zinc-500 text-xs">
                  Aucun autre contact trouvé
                </div>
              ) : (
                filteredInviteContacts.map((contact) => {
                  const cPhoto = contact.photoBase64 || contact.photoURL || '';
                  const cUid = contact.id || (contact as any).uid;
                  const isInvited = invitedUids.includes(cUid);

                  return (
                    <div
                      key={cUid}
                      className="flex items-center justify-between p-2 rounded-2xl bg-zinc-800/60 hover:bg-zinc-800 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {cPhoto ? (
                          <img src={cPhoto} alt={contact.displayName} className="w-9 h-9 rounded-full object-cover border border-zinc-700" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-blue-600/30 text-blue-300 font-bold flex items-center justify-center text-xs">
                            {(contact.displayName || 'U').charAt(0)}
                          </div>
                        )}
                        <div className="truncate">
                          <p className="text-xs font-bold text-white truncate">{contact.displayName || 'Correspondant'}</p>
                          <p className="text-[10px] text-zinc-400 truncate">{contact.email}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isInvited}
                        onClick={() => handleInviteContact(contact)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isInvited
                            ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 cursor-default'
                            : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md active:scale-95'
                        }`}
                      >
                        {isInvited ? 'Invité ✓' : 'Inviter'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
