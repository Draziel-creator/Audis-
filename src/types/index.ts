export type UserAccountType = 'student' | 'business' | 'personal' | 'professional';

export type AmbassadorClientLevelName =
  | 'Débutant'
  | 'Débutant confirmé'
  | 'Actif'
  | 'Confirmé'
  | 'Premium'
  | 'Exceptionnel';

export type AmbassadorVendeurLevelName =
  | 'Débutant'
  | 'Actif'
  | 'Partenaire'
  | 'Pro'
  | 'Élite'
  | 'Légende';

export type AmbassadorCreatorLevelName =
  | 'Starter'
  | 'Rising Star'
  | 'Star'
  | 'Super Star'
  | 'AUDIS Icon';

export interface AmbassadorProfileDoc {
  userId: string;
  displayName: string;
  photoURL?: string;
  referralCode: string;
  accountType: 'personal' | 'professional';
  invitesTotales: number;
  invitesActives: number;
  invitesValideesClient: number;
  invitesValideesVendeur: number;
  totalPoints: number;
  niveauClient: AmbassadorClientLevelName | string;
  niveauVendeur: AmbassadorVendeurLevelName | string;
  niveauCreator: AmbassadorCreatorLevelName | string;
  boostUntil?: any;
  updatedAt?: any;
  createdAt?: any;
}

export interface EarnedBoostDoc {
  id: string;
  userId: string;
  source: string;
  label?: string;
  durationDays: number;
  expiresAt?: string;
  active: boolean;
  appliedServiceId?: string;
  appliedServiceTitle?: string;
  appliedAt?: any;
  createdAt?: any;
}

export interface CreatorStatsDoc {
  userId: string;
  displayName: string;
  photoURL?: string;
  weekKey: string;
  scoreSemaine: number;
  videosPubliees: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  livesCount: number;
  niveauCreator: AmbassadorCreatorLevelName;
  claimedChallengeIds?: string[];
  claimedChallengePoints?: number;
  updatedAt?: any;
}

export interface CreatorWeeklyRankingDoc {
  id: string;
  userId: string;
  displayName: string;
  photoURL?: string;
  weekKey: string;
  score: number;
  videosPubliees: number;
  totalViews: number;
  niveauCreator: AmbassadorCreatorLevelName | string;
  updatedAt?: any;
}

export interface CreatorChallengeDefinition {
  id: string;
  title: string;
  description: string;
  metric: 'videosPubliees' | 'totalViews' | 'totalLikes' | 'livesCount';
  targetCount: number;
  rewardPoints: number;
}

export interface SellerAiInstruction {
  id: string;
  title: string;
  text: string;
}

export interface UserProfile {
  id?: string;
  uid: string;
  displayName: string;
  username?: string;
  email: string;
  photoURL?: string;
  photoKey?: string;
  profileImageKey?: string;
  profileImageId?: string;
  coverUrl?: string;
  coverKey?: string;
  coverImageKey?: string;
  coverImageId?: string;
  photoBase64?: string; // Legacy read-only fallback
  coverBase64?: string; // Legacy read-only fallback
  isPremium: boolean;
  followers: string[];
  following: string[];
  bio?: string;
  phone?: string;
  accountType?: UserAccountType; // Rôle utilisateur: Personnel/Étudiant ou Professionnel/Commerçant
  businessName?: string; // Nom boutique / entreprise si pro
  businessCategory?: string; // Catégorie d'activité si pro
  businessAddress?: string; // Adresse professionnelle
  university?: string; // Université / Établissement
  campus?: string; // Campus / Établissement
  faculty?: string; // Faculté / Filière académique
  city?: string; // Ville / Localité
  country?: string; // Pays
  cardUrl?: string; // Student ID card photo
  rating?: number; // Real calculated rating (0 if no reviews)
  reviewCount?: number; // Total number of reviews
  createdAt?: any;
  // Referral & Ambassador fields (non-monetary advantages)
  referralCode?: string;
  parrainId?: string;
  parrainCode?: string;
  programmeOrigine?: 'client' | 'vendeur';
  referredAt?: any;
  referredBadgeUntil?: any; // Active for 7 days
  referralCount?: number; // Validated referrals count
  isAmbassador?: boolean; // Permanent Ambassador AUDIS badge
  ambassadorBadgeLabel?: string; // Canonical Ambassador badge title shown across app
  reputationPoints?: number;
  totalPoints?: number;
  niveauClient?: AmbassadorClientLevelName | string;
  niveauVendeur?: AmbassadorVendeurLevelName | string;
  niveauCreator?: AmbassadorCreatorLevelName | string;
  boostUntil?: any;
  // Mobile Money for direct seller payments
  moneyNumber?: string; // Numéro Mobile Money pour recevoir paiement
  msgPasscodeEnabled?: boolean;
  msgPasscodePin?: string;
  msgBiometricEnabled?: boolean;
  // PRO System fields
  isPro?: boolean;
  proLifetime?: boolean;
  proBonusBoostEndsAt?: any;
  proType?: 'initial_3mois' | 'renouvellement_mensuel' | 'pro_lifetime' | string;
  proStartAt?: any;
  proExpiresAt?: any;
  badge?: string;
  isVerified?: boolean;
  isBoosted?: boolean;
  // Live, Boost & Subscription fields
  liveLikesTotal?: number;
  isOnline?: boolean;
  lastSeen?: any;
  isAiAssistantActive?: boolean;
  aiAssistantKnowledge?: string;
  aiAssistantInstructions?: SellerAiInstruction[];
  aiAssistantHours?: string;
  aiAssistantExpiresAt?: any;
  boostStartDate?: string;
  boostEndDate?: string;
  boostIsActive?: boolean;
  boostDays?: number;
  subscriptionPack?: SubscriptionPackType | string;
  liveProActive?: boolean;
  liveProExpiresAt?: string;
  liveHoursUsedThisMonth?: number;
  maxLiveHours?: number;
  freeLivesUsedThisMonth?: number;
  currentMonthKey?: string;
  blacklist?: string[]; // IDs des contacts mis dans la liste noire
  blockedUsers?: string[]; // IDs des utilisateurs bloqués
  friendsModalLastDismissedAt?: string; // YYYY-MM-DD day key when opening Friends prompt was dismissed
  watchedVideosCount?: number; // Persistent counter for every-50 Reels discovery slider
  links?: UserProfileLink[]; // Up to 5 profile links (title + URL)
  shopSliderImageUrl?: string; // Bannière custom pour le slider Sponsorisé (Boost tout le compte)
  shopSliderImageKey?: string;
}

export interface UserProfileLink {
  id: string;
  title: string;
  url: string;
}

export interface FollowDoc {
  id: string;
  followerId: string;
  followingId: string;
  date?: any;
  createdAt?: any;
}

export interface BlockedUserDoc {
  id: string;
  blockerId: string;
  blockedId: string;
  date?: any;
  createdAt?: any;
}

export type ServiceFulfillmentType = 'physical' | 'digital_image' | 'digital_app';

export interface ServiceVaultData {
  apkUrl?: string; // Lien APK Google Drive ou direct
  zipCodeUrl?: string; // Lien ZIP code source
  adminEmail?: string; // Email Admin
  adminPassword?: string; // Mot de passe Admin
  firebaseUrl?: string; // Lien Firebase console/projet
  firebaseApiKey?: string; // Clé API Firebase
  youtubeDemoUrl?: string; // Vidéo démo YouTube
  webDemoUrl?: string; // Lien du site web / Démo live
  apkTestUrl?: string; // Espace test APK ou transfert
  instructions?: string; // Instructions complètes d'installation
}

export type ServiceStatus = 'en_cours' | 'en_pause' | 'termine' | 'actif';

export interface ServiceItem {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  imageUrl: string;
  images?: string[]; // Up to 5 images for 3D Cube slider
  imageKeys?: string[];
  mediaIds?: string[]; // All R2 mediaIds for deduplication
  sliderImageUrl?: string; // Image rectangle optionnelle pour slider Sponsorisé
  sliderImageKey?: string;
  videoUrl?: string;
  videoKey?: string;
  audioUrl?: string;
  audioKey?: string;
  audioDuration?: number;
  type: 'Service' | 'Produit';
  category: string;
  price: number; // in local currency (FC or USD)
  currency?: string; // USD, CDF, XOF, etc.
  isPriceNegotiable?: boolean; // Prix discutable? Oui / Non
  fulfillmentType?: ServiceFulfillmentType; // Physique, Image/Affiche, App/Site Web
  motoDeliveryFee?: number; // Frais de livraison moto estimés (ex: 2$)
  hdFileUrl?: string; // Fichier HD débloqué uniquement après paiement
  watermarkPreviewUrl?: string; // Aperçu filigrané dynamique
  vaultData?: ServiceVaultData | null; // Coffre-fort numérique chiffré
  status: ServiceStatus;
  deadline?: string;
  likes: number;
  rating?: number;
  reviewCount?: number;
  ownerName: string;
  ownerPhoto?: string;
  ownerPhone?: string;
  moneyNumber?: string;
  ownerIsPremium?: boolean;
  ownerIsPro?: boolean;
  ownerIsAmbassador?: boolean;
  ownerAmbassadorBadge?: string;
  ambassadorDiscountPercent?: number;
  ambassadorDiscountUpdatedAt?: any;
  viewCount?: number;
  viewsCount?: number;
  ownerAccountType?: UserAccountType;
  ownerBusinessName?: string;
  businessName?: string;
  campus?: string;
  university?: string;
  city?: string;
  country?: string;
  location?: string;
  createdAt?: any;
  mediaId?: string;
  r2Key?: string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  watermark?: boolean;
  region?: string;
  // Stock & Boosting properties
  stock?: number;
  boostUntil?: any;
  boostStartDate?: string;
  boostEndDate?: string;
  boostIsActive?: boolean;
  boostDays?: number;
  isBoosted?: boolean;
  boostType?: 'parrainage_filleul' | 'ambassadeur' | 'paid' | 'whole_account' | string;
}

export type OrderStatus = 
  | 'en_attente'
  | 'confirmée'
  | 'expédiée'
  | 'livrée'
  | 'annulée'
  | 'commande_laissee'
  | 'en attente'
  | 'paye'
  | 'livre'
  | 'conteste'
  | 'rembourse'
  | 'pending_payment'
  | 'pending_delivery'
  | 'timer_started'
  | 'released'
  | 'disputed'
  | 'cancelled';

export interface ProProofItem {
  id: string;
  ownerId?: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  screenshotUrl: string;
  proofKey?: string;
  phone: string;
  accountName?: string;
  type: 'activation_3mois' | 'renouvellement_mensuel' | 'assistant_ia' | string;
  amount?: number;
  currency?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: any;
  approvedAt?: any;
}

export interface OrderItem {
  id: string; // Document ID = orderId
  orderId?: string;
  orderNumber: string; // Ex: CMD-123456
  liveId?: string;
  liveTitle?: string;
  source?: 'live' | 'video' | 'video_basket' | 'reel' | 'shop' | 'accueil' | string;
  productId?: string; // Produit / service commandé
  productName?: string;
  productImage?: string;
  quantity?: number;
  serviceId: string;
  serviceTitle: string;
  serviceImage?: string;
  serviceType: 'Service' | 'Produit';
  fulfillmentType: ServiceFulfillmentType;
  isPriceNegotiable?: boolean;
  
  // Parties
  buyerId: string;
  clientId?: string;
  buyerName: string;
  buyerPhoto?: string;
  buyerEmail?: string;
  buyerPhone?: string;
  sellerId: string;
  vendeurId?: string;
  sellerName: string;
  sellerPhoto?: string;
  sellerEmail?: string;
  sellerPhone?: string;
  vendeurMoneyNumber?: string; // Numéro Mobile Money direct du vendeur
  date?: any;

  // Cloudflare Worker payout fields
  vendorAmount?: number; // Vendeur reçoit 90%
  commissionAmount?: number; // AUDIS garde 10%
  totalAmount?: number;
  vendorPhone?: string; // Numéro vendeur pour payout
  clientPhone?: string; // Numéro client

  // Financials (Escrow)
  currency: string;
  productPrice: number;
  ambassadorDiscountPercent?: number;
  ambassadorDiscountAmount?: number;
  deliveryFee: number;
  totalPaid: number;
  audisCommission: number; // 10%
  netSellerAmount: number; // 90%
  
  paymentMethod: string;
  paymentStatus: string; // Texte explicatif ex: "argent bloque chez AUDIS - en attente confirmation client"
  status: OrderStatus;
  pawaPayPaymentUrl?: string;

  // Double Secret Unique Codes (6 digits)
  clientCode: string; // Visible UNIQUEMENT par l'acheteur dans "Mes Achats"
  sellerCode: string; // Visible UNIQUEMENT par le vendeur dans "Mes Ventes"

  // Anti-Bruteforce Tracking (Max 5 attempts)
  clientCodeAttempts: number; // Vendeur entrant le code client
  sellerCodeAttempts: number; // Client entrant le code vendeur
  isClientCodeLocked?: boolean;
  isSellerCodeLocked?: boolean;

  // Chrono 3 Days Life Cycle
  meetingConfirmedAt?: any; // Moment où le vendeur a entré le code client
  releaseDeadline?: any; // meetingConfirmedAt + 3 jours (72h)
  releasedAt?: any;

  // Digital Deliverables & Vault
  digitalPreviewUrl?: string;
  digitalHdUrl?: string;
  vaultData?: ServiceVaultData | null;
  vaultUnlocked?: boolean;

  // Dispute & Freeze
  disputeReason?: string;
  disputedAt?: any;

  createdAt: any;
  updatedAt: any;
}

export interface ReferralConditions {
  profilComplet: boolean;
  videosVues: number;
  produitsDecouverts: number;
  personnesSuivies: number;
  estRevenuLendemain: boolean;
  produitsPublies?: number;
  videosPubliees?: number;
  watchedVideoIds?: string[];
  viewedProductIds?: string[];
}

export interface ReferralItem {
  id: string;
  parrainId: string;
  parrainCode: string;
  filleulId: string;
  filleulName: string;
  filleulPhoto?: string;
  filleulPhone?: string;
  programmeOrigine?: 'client' | 'vendeur';
  source?: 'lien_client' | 'lien_vendeur' | string;
  status: 'pending' | 'validated';
  statut?: 'inscrit' | 'actif' | 'valide';
  conditions?: ReferralConditions;
  dateInscription?: any;
  createdAt: any;
  validatedAt?: any;
  updatedAt?: any;
}

export interface ReviewItem {
  id: string;
  serviceId?: string; // Present when review is for a specific service
  serviceTitle?: string;
  sellerId: string; // The seller receiving the rating
  buyerId: string;
  buyerName: string;
  buyerPhoto?: string;
  rating: number; // 1 to 5
  comment: string;
  reviewType?: 'service' | 'seller';
  createdAt: any;
}

export interface FavoriteItem {
  id: string;
  userId: string;
  serviceId: string;
  kind?: 'service' | 'video' | string;
  mediaId?: string;
  videoSnapshot?: {
    id: string;
    mediaId?: string;
    r2Key?: string;
    videoKey?: string;
    url?: string;
    videoUrl?: string;
    thumbnailUrl?: string;
    title?: string;
    description?: string;
    sellerId?: string;
    ownerId?: string;
    sellerName?: string;
    ownerDisplayName?: string;
    ownerUsername?: string;
    ownerAvatarKey?: string;
    sellerPhoto?: string;
    likeCount?: number;
    commentCount?: number;
    shareCount?: number;
    aspectRatio?: '9:16' | '16:9' | '1:1';
    isVerified?: boolean;
    isPro?: boolean;
    creatorStarsBadge?: string;
  };
  createdAt: any;
}

export interface TypingIndicatorEntry {
  uid: string;
  name: string;
  mode: 'typing' | 'recording';
  updatedAt: number;
}

export interface PendingGroupMember {
  uid: string;
  displayName: string;
  photoURL?: string;
  requestedAt: number;
}

export interface ChatItem {
  id: string;
  type?: 'direct' | 'group' | 'channel' | 'community' | 'official' | 'ai';
  participants: string[];
  participantDetails?: Record<string, {
    displayName: string;
    photoURL?: string;
    isPro?: boolean;
    badge?: string;
    moneyNumber?: string;
    email?: string;
  }>;
  name?: string; // Group / Channel / Community name
  description?: string;
  photoUrl?: string; // R2 direct URL
  photoKey?: string;
  admins?: string[]; // Group / Channel admin user UIDs
  createdBy?: string;
  lastMessage?: string;
  lastSenderId?: string;
  lastMessageType?: 'text' | 'image' | 'video' | 'audio' | 'file' | 'system' | 'call';
  updatedAt?: any;
  lastMessageAtMs?: number;
  unreadCount?: number;
  unreadCounts?: Record<string, number>; // uid -> count
  otherUser?: UserProfile;
  isPinned?: Record<string, boolean>; // uid -> boolean
  isArchived?: Record<string, boolean>; // uid -> boolean
  labels?: Record<string, string[]>; // uid -> tags array ['Nouveau client', 'A payé']
  customWallpaper?: Record<string, string>; // uid -> image URL or hex color
  isOfficial?: boolean;
  isOfficialGroup?: boolean;
  isAi?: boolean;
  groupName?: string;
  contactName?: string;
  groupDescription?: string;
  onlyAdminsCanPost?: boolean;
  onlyAdminsCanEditInfo?: boolean;
  onlyAdminsCanAddMembers?: boolean;
  onlyAdminsCanSeeMembers?: boolean;
  onlyAdminsCanStartCall?: boolean;
  ephemeralDuration?: number; // Off (0), 24h, 7j, 90j (seconds)
  inviteLinkEnabled?: boolean;
  inviteToken?: string;
  approveNewMembers?: boolean;
  hideMemberNumbers?: boolean;
  mutedBy?: string[];
  customLanguages?: Record<string, string>;
  pendingMemberIds?: string[];
  pendingMemberProfiles?: PendingGroupMember[];
  blockedByUsers?: string[];
  groupCreatedBy?: string;
  groupAdmins?: string[];
  groupMembersList?: GroupMember[];
  typingStatus?: Record<string, TypingIndicatorEntry>;
  contactAvatar?: string;
  orderId?: string;
  liveId?: string;
  orderContext?: {
    orderId: string;
    liveId?: string;
    liveTitle?: string;
    productId?: string;
    productName: string;
    productImage?: string;
    productPrice: number;
    quantity: number;
    totalAmount: number;
    currency?: string;
    status?: string;
  };
  aiAutoReplySummary?: {
    sellerId: string;
    clientId: string;
    clientName: string;
    lastClientMessage?: string;
    lastReply: string;
    count: number;
    unseenBySeller: boolean;
    updatedAt?: any;
  };
}

export interface GroupMember {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: 'creator' | 'admin' | 'member';
}

export type MessageContentType = 'text' | 'image' | 'video' | 'audio' | 'file' | 'system' | 'call';

export interface MessageItem {
  id: string;
  chatId: string;
  senderId: string;
  senderName?: string;
  senderPhoto?: string;
  text: string;
  type?: MessageContentType;
  fileUrl?: string; // Worker R2 media URL
  mediaKey?: string; // Cloudflare R2 object key
  r2Key?: string; // Cloudflare R2 object key
  mediaId?: string; // Worker media ID
  kind?: string;
  ownerId?: string;
  toUserId?: string;
  groupId?: string;
  channelId?: string;
  fileName?: string;
  fileSize?: number;
  fileMime?: string;
  isGif?: boolean;
  videoShape?: string;
  viewOnce?: boolean;
  viewOnceOpenedBy?: string[];
  viewOnceExpiredBy?: string[];
  viewOnceExpired?: boolean;
  audioDuration?: number; // seconds
  isRead?: boolean;
  forwarded?: boolean;
  forwardedFromName?: string;
  callStatus?: 'completed' | 'missed' | 'rejected' | 'busy' | 'active' | string;
  callType?: 'audio' | 'video';
  callDuration?: number;
  reactions?: Record<string, string[]>; // emoji -> [userId1, userId2]
  replyTo?: {
    id: string;
    senderName: string;
    text: string;
    type?: MessageContentType;
  };
  translatedText?: Record<string, string>; // langCode -> translated string
  isPinned?: boolean;
  deletedFor?: string[]; // user UIDs who deleted for themselves
  deletedForAll?: boolean; // deleted for everyone
  ephemeralExpiresAt?: number | any;
  readBy?: string[];
  read: boolean;
  delivered?: boolean;
  isAiAutoReply?: boolean;
  isSystem?: boolean;
  // Local offline outbox metadata (never persisted to Firestore)
  localPending?: boolean;
  localStatus?: 'pending' | 'uploading' | 'failed';
  localError?: string;
  localObjectUrl?: string;
  createdAt: any;
}

export interface StatusView {
  userId: string;
  userName: string;
  userPhoto?: string;
  viewedAt: any;
}

export interface StatusComment {
  id: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  text: string;
  createdAt: any;
}

export interface StatusSlideItem {
  id: string;
  type: 'image' | 'video' | 'audio' | 'text';
  mediaId?: string;
  mediaUrl?: string;
  mediaKey?: string;
  r2Key?: string;
  audioDuration?: number;
  caption?: string;
  text?: string;
  backgroundStyle?: string;
  createdAt: any;
}

export interface StatusItem {
  id: string;
  ownerId?: string;
  mediaId?: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  userBadge?: string;
  isPro?: boolean;
  type: 'image' | 'video' | 'audio' | 'text';
  url?: string;
  mediaUrl?: string;
  mediaKey?: string;
  r2Key?: string;
  audioDuration?: number;
  caption?: string;
  text?: string;
  backgroundStyle?: string;
  fontFamily?: string;
  slides?: StatusSlideItem[]; // Multiple slides inside one status per user
  likeCount?: number;
  viewCount?: number;
  commentCount?: number;
  likes: string[]; // user UIDs
  comments: StatusComment[];
  views: StatusView[];
  createdAt: any;
  updatedAt?: any;
  expiresAt: any; // 24h
}

export interface ChannelFollower {
  uid: string;
  displayName: string;
  photoURL?: string;
  followedAt?: any;
}

export interface ChannelItem {
  id: string;
  name: string;
  description: string;
  photoUrl?: string;
  photoKey?: string;
  bannerUrl?: string;
  adminId: string;
  adminName: string;
  adminEmail?: string;
  subscribersCount: number;
  followers?: ChannelFollower[];
  followerIds?: string[];
  isVerified?: boolean;
  verified?: boolean;
  isPublic?: boolean;
  createdBy?: string;
  createdAt: any;
}

export interface ChannelPostItem {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorEmail?: string;
  title?: string;
  text?: string;
  caption?: string;
  url?: string;
  fileUrl?: string;
  r2Key?: string;
  mediaKey?: string;
  mediaId?: string;
  kind?: string;
  fileType?: string;
  viewsCount?: number;
  viewedBy?: string[];
  reactions?: Record<string, string[]>;
  editedAt?: any;
  createdAt: any;
}

export interface CommunityItem {
  id: string;
  name: string;
  description: string;
  photoUrl?: string;
  adminId: string;
  groups: string[]; // array of chat group IDs
  membersCount: number;
  createdAt: any;
}

export interface CallSession {
  id: string;
  callerId: string;
  callerName: string;
  callerPhoto?: string;
  receiverId: string;
  receiverName: string;
  receiverPhoto?: string;
  type: 'audio' | 'video';
  status: 'calling' | 'ringing' | 'connected' | 'ended' | 'rejected' | 'missed';
  isGroupCall?: boolean;
  groupName?: string;
  invitedParticipants?: string[];
  activeParticipants?: string[];
  offer?: any;
  answer?: any;
  startedAt?: any;
  endedAt?: any;
}

export interface MessagingSettingsState {
  // 1-4. Notifications
  notifyDirect: boolean;
  notifyGroups: boolean;
  notifyChannels: boolean;
  notifyCommunities: boolean;
  // 5-9. Alert styling
  notificationSound: string;
  vibrationEnabled: boolean;
  vibrationType: 'court' | 'long' | 'defaut';
  popupEnabled: boolean;
  badgeCountEnabled: boolean;
  messagePreviewEnabled: boolean;
  // 10-15. Confidentialité
  whoCanSeePhoto: 'all' | 'contacts' | 'nobody';
  whoCanSeeStatus: 'all' | 'contacts' | 'nobody';
  whoCanSeeOnline: 'all' | 'contacts' | 'nobody';
  whoCanSeeLastSeen: 'all' | 'contacts' | 'nobody';
  readReceiptsEnabled: boolean;
  deliveryReceiptsEnabled: boolean;
  // 16-18. Fonds d'écran
  globalWallpaper: string;
  // 19-21. Apparence
  fontSize: 'small' | 'medium' | 'large' | 'xlarge';
  theme: 'dark' | 'light' | 'auto';
  language: string;
  // 22-24. Sécurité & Stockage
  passcodeEnabled: boolean;
  passcodePin: string;
  autoBackupEnabled: boolean;
  backupEmail: string;
  // 25-29. Médias & Téléchargement
  autoDownloadImages: 'wifi' | 'wifi_cellular' | 'never';
  autoDownloadVideos: 'wifi' | 'wifi_cellular' | 'never';
  autoDownloadAudio: 'wifi' | 'wifi_cellular' | 'never';
  uploadImageQuality: 'original' | 'high' | 'eco';
  uploadVideoQuality: '720p' | '480p' | 'eco';
  // 30-31. Appels
  acceptCalls: boolean;
  dataSaverCalls: boolean;
  // 32-35. Modération & Organisation
  blockedUsers: string[];
  archivedChats: string[];
  pinnedChats: string[];
  // 36-37. Messages spéciaux
  ephemeralDefault: number; // 0, 86400, 604800, 7776000
  starredMessages: string[];
  // 38-41. Silences & Horaires
  doNotDisturb: boolean;
  silenceStart: string; // "22:00"
  silenceEnd: string; // "06:00"
  // 42-44. Gestion auto
  autoArchiveDays: number;
  autoDeleteDays: number;
  // 45-48. Traduction & Vocal
  defaultTranslateLang: string;
  autoTranslateEnabled: boolean;
  voiceInputEnabled: boolean;
  saveAudiosInR2: boolean;
  // 49-50. Visibilité & Reset
  showProBadgeBesideName: boolean;
  biometricLockEnabled?: boolean;
}

export type ThemeType = 'dark' | 'light' | 'blue' | 'crimson' | 'violet' | 'custom';
export type LanguageType = string;

export type NavTab = 'home' | 'messages' | 'publish' | 'favorites' | 'settings' | 'profile' | 'finance' | 'videos';

export interface LinkedProductInfo {
  id: string;
  title: string;
  price: number;
  currency?: string;
  imageUrl?: string;
  imageKey?: string;
  type?: 'Service' | 'Produit' | string;
  category?: string;
  ambassadorDiscountPercent?: number;
}

export interface ServiceViewRecord {
  id?: string;
  serviceId: string;
  ownerId: string;
  viewerId: string;
  source?: 'accueil' | 'video' | 'reel' | 'live' | 'shop' | string;
  dayKey?: string;
  createdAt?: any;
}

export interface MusicTrackItem {
  id: string;
  title: string;
  artist: string;
  duration?: number;
  category?: string;
  url?: string;
  coverUrl?: string;
  artistId?: string;
  artistPhoto?: string;
  source?: 'jamendo' | 'goma' | 'custom' | 'original';
}

export interface ArtistMusicItem {
  id: string;
  title: string;
  artistName: string;
  ownerId: string;
  ownerName: string;
  ownerPhoto?: string;
  photoUrl: string;
  photoKey?: string;
  audioUrl: string;
  audioKey?: string;
  mediaId?: string;
  duration?: number;
  authorizedForAll: boolean;
  category?: string;
  createdAt?: any;
}

export interface StudioTimelineClip {
  id: string;
  kind: 'image' | 'video';
  url: string;
  durationSec?: number;
  label?: string;
  source?: 'gallery' | 'library' | 'camera' | 'main';
}

export interface StudioOverlayClip {
  id: string;
  kind: 'image' | 'video';
  url: string;
  label?: string;
  xPct?: number;
  yPct?: number;
  scale?: number;
}

export interface VideoItem {
  id: string;
  mediaId?: string;
  r2Key?: string;
  url?: string;
  kind?: string;
  fileType?: string;
  fileSize?: number;
  ownerId?: string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  ownerAvatarKey?: string;
  sellerId: string;
  sellerName: string;
  sellerPhoto?: string;
  sellerBusinessName?: string;
  isVerified?: boolean;
  isPro?: boolean;
  creatorStarsBadge?: string;
  ownerAmbassadorBadge?: string;
  isBoosted?: boolean;
  isProBoosted?: boolean;
  boostStartDate?: string;
  boostEndDate?: string;
  boostIsActive?: boolean;
  watermark?: boolean;
  title: string;
  description: string;
  caption?: string;
  videoUrl: string;
  videoKey?: string;
  thumbnailUrl?: string;
  thumbnailKey?: string;
  backgroundUrl?: string;
  audioUrl?: string;
  audioKey?: string;
  size?: number;
  aspectRatio: '9:16' | '16:9' | '1:1';
  likeCount?: number;
  commentCount?: number;
  shareCount?: number;
  viewCount?: number;
  watchTimeAvg?: number;
  reportCount?: number;
  likes: number;
  likedBy?: string[];
  commentsCount: number;
  favoritesCount: number;
  favoritedBy?: string[];
  sharesCount: number;
  hashtags: string[];
  musicTrack?: {
    id?: string;
    musicId?: string;
    title: string;
    artist: string;
    audioUrl?: string;
    audioKey?: string;
    coverUrl?: string;
    artistId?: string;
    artistPhoto?: string;
    source?: 'jamendo' | 'goma' | 'custom' | 'original' | 'audis';
  };
  muteOriginalAudio?: boolean;
  originalVolume?: number;
  musicVolume?: number;
  composerMode?: 'creator' | 'vendeur';
  linkedProduct?: LinkedProductInfo;
  pinnedProducts?: LinkedProductInfo[];
  attachedProductId?: string;
  attachedProductTitle?: string;
  attachedProductPrice?: number;
  attachedProductImageKey?: string;
  pinnedComment?: string;
  city?: string;
  region?: string;
  country?: string;
  visibility: 'public' | 'followers';
  subtitles?: string;
  subtitleLanguage?: string;
  videoFilters?: string;
  speed?: number;
  trimStart?: number;
  trimEnd?: number;
  timelineClips?: StudioTimelineClip[];
  overlayClips?: StudioOverlayClip[];
  textOverlays?: Array<{
    text: string;
    color: string;
    position: 'top' | 'middle' | 'bottom';
    xPct?: number;
    yPct?: number;
  }>;
  commercialBadges?: string[];
  scanStatus?: string;
  status?: 'approved' | 'rejected' | 'banned' | 'pending' | string;
  reports?: number;
  reportedBy?: string[];
  views?: number;
  score?: number;
  isAdult?: boolean;
  createdAt: any;
}

export interface VideoCommentItem {
  id: string;
  videoId: string;
  mediaId?: string;
  r2Key?: string;
  ownerId?: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  isPro?: boolean;
  creatorStarsBadge?: string;
  ambassadorBadge?: string;
  text?: string;
  imageUrl?: string;
  imageKey?: string;
  audioUrl?: string;
  audioKey?: string;
  audioDuration?: number;
  size?: number;
  likes: number;
  likedBy?: string[];
  parentId?: string; // Reply to another comment
  replyToName?: string;
  isPinned?: boolean;
  createdAt: any;
}

export interface LiveStreamItem {
  id: string;
  liveId?: string;
  userId?: string;
  mediaId?: string;
  r2Key?: string;
  ownerId?: string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  hostId?: string;
  sellerId: string;
  sellerName: string;
  sellerPhoto?: string;
  sellerBusinessName?: string;
  isVerified?: boolean;
  watermark?: boolean;
  region?: string;
  country?: string;
  title: string;
  description: string;
  thumbnailUrl?: string;
  thumbnailKey?: string;
  type: 'normal' | 'vente' | 'formation' | 'produits';
  productIds?: string[];
  paymentInfo?: string;
  status: 'created' | 'live' | 'terminé' | 'ended' | 'ready_to_publish' | 'published_replay';
  isPaused?: boolean;
  mp4Url?: string;
  viewerCount: number;
  maxViewerCount?: number;
  likeCount?: number;
  giftCount?: number;
  commentCount?: number;
  shareCount?: number;
  durationSeconds?: number;
  liveMaxEndMs?: number;
  likes: number;
  pinnedComment?: {
    id: string;
    userId: string;
    userName: string;
    text: string;
  } | null;
  pinnedProductId?: string;
  mutedUsers?: string[];
  blockedUsers?: string[];
  linkedProduct?: LinkedProductInfo;
  vendeurId?: string;
  vendeurNom?: string;
  produit?: string;
  prix?: number;
  streamName?: string;
  roomName?: string;
  roomUrl?: string;
  dailyDomain?: string;
  playbackUrl?: string;
  replayUrl?: string;
  replayKey?: string;
  startedAt?: any;
  createdAt: any;
  endedAt?: any;
}

export interface LiveCommentItem {
  id: string;
  liveId: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  text: string;
  isGift?: boolean;
  isSystem?: boolean;
  systemType?: 'join' | 'follow' | 'gift' | 'like' | 'chat';
  giftType?: string;
  createdAt: any;
}

export type SubscriptionPackType = 'pro_lifetime' | 'live' | 'boost' | 'ia' | 'pack_pro';
export type BillingCycle = 'monthly' | 'annual' | 'lifetime' | 'daily';
export type BoostTargetScope = 'single_product' | 'single_video' | 'whole_account';

export interface SubscriptionRecord {
  userId: string;
  pack: SubscriptionPackType | string;
  billingCycle?: BillingCycle;
  startDate?: string;
  endDate?: string;
  status: 'actif' | 'expiré' | 'en_attente' | 'annulé';
  proLifetime?: boolean;
  proBonusBoostEndsAt?: string;
  liveProActive?: boolean;
  liveProExpiresAt?: string;
  iaProActive?: boolean;
  iaExpiresAt?: string;
  boostIsActive?: boolean;
  boostStartDate?: string;
  boostEndDate?: string;
  boostDays?: number;
  boostType?: BoostTargetScope;
  liveHoursUsedThisMonth?: number;
  maxLiveHours?: number;
  freeLivesUsedThisMonth?: number;
  currentMonthKey?: string;
  lastRenewalAlertDate?: string;
  validatedByAdmin?: string;
  updatedAt?: any;
}

export interface PaymentRequestItem {
  id: string;
  requestId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userPhoto?: string;
  userPhone?: string;
  pack: SubscriptionPackType;
  billingCycle?: BillingCycle;
  durationDays?: number;
  amount: number;
  currency?: string;
  boostDurationDays?: number;
  boostType?: BoostTargetScope;
  targetProductId?: string;
  targetProductTitle?: string;
  targetVideoId?: string;
  targetVideoTitle?: string;
  proofImageUrl: string;
  proofR2Key?: string;
  cardCaptureUrl?: string;
  cardCaptureR2Key?: string;
  idCardFrontUrl?: string;
  idCardFrontR2Key?: string;
  idCardBackUrl?: string;
  idCardBackR2Key?: string;
  paymentChannel: 'visapay' | 'international_transfer';
  internationalProvider?: string;
  visapayAdminId?: string;
  status: 'en_attente' | 'validé' | 'refusé';
  rejectionReason?: string;
  validatedByAdmin?: string;
  createdAt: any;
  updatedAt?: any;
  validatedAt?: any;
}




