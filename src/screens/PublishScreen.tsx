import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import { 
  ArrowLeft, 
  Upload, 
  Sparkles, 
  CheckCircle, 
  AlertCircle, 
  DollarSign, 
  Clock, 
  Tag, 
  Image as ImageIcon,
  MapPin,
  Camera,
  X,
  Bike,
  Lock,
  FolderLock,
  Globe,
  Youtube,
  Key,
  ShieldCheck,
  FileCode,
  Smartphone,
  Video as VideoIcon,
  Mic,
  Square,
  Trash2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { 
  db, 
  collection, 
  addDoc, 
  doc, 
  updateDoc, 
  getDocs, 
  query, 
  where, 
  serverTimestamp, 
  handleFirestoreError, 
  cleanFirestoreData, 
  OperationType 
} from '../firebase/firebase';
import { validateReferralOnActivity } from '../utils/referral';
import { isProfessionalAccount, resolveAmbassadorBadgeLabel } from '../services/ambassadorService';
import { WORLD_UNIVERSITIES } from '../data/universities';
import AutocompleteSelect from '../components/AutocompleteSelect';
import { ServiceItem, ServiceFulfillmentType, ServiceVaultData } from '../types';
import { SUPPORTED_CURRENCIES } from '../config/payments';
import {
  uploadMediaToWorker,
  resolveOwnerIdentity,
  resolveUserLocation,
  getSupportedAudioMimeType,
  getAudioExtensionForMime
} from '../services/r2StorageService';
import { getUserSubscription, hasActiveAccountBoost } from '../services/subscriptionService';
import { AUDIS_CATEGORIES, CATEGORY_PRESET_IMAGES } from '../constants/categories';
import { WorldRegionSelector } from '../components/WorldRegionSelector';
import { incrementRegionCount } from '../services/discoveryMetadataService';
import { notifyFollowersOnProductPublish } from '../services/notificationService';

interface PublishScreenProps {
  onBack: () => void;
  onPublished: (newServiceId: string) => void;
  initialService?: ServiceItem | null;
  onGoToSettings?: () => void;
}

const CATEGORIES = [...AUDIS_CATEGORIES];
const UNIVERSITY_OPTIONS = WORLD_UNIVERSITIES.map(u => `${u.name} — ${u.city} (${u.country})`);

export const PublishScreen: React.FC<PublishScreenProps> = ({ onBack, onPublished, initialService, onGoToSettings }) => {
  const { currentUser, userProfile } = useAuth();
  const { t } = useLanguage();

  const isEditing = Boolean(initialService);

  const [title, setTitle] = useState(initialService?.title || '');
  const [description, setDescription] = useState(initialService?.description || '');
  const [type, setType] = useState<'Service' | 'Produit'>(initialService?.type || 'Service');
  const [category, setCategory] = useState<string>(initialService?.category || AUDIS_CATEGORIES[0]);
  const [price, setPrice] = useState<string>(initialService?.price ? String(initialService.price) : '20');
  const [currency, setCurrency] = useState<string>(initialService?.currency || 'USD');
  const [deadline, setDeadline] = useState(initialService?.deadline || '24h');
  const [stock, setStock] = useState<string>(
    typeof initialService?.stock === 'number' ? String(initialService.stock) : ''
  );
  const [university, setUniversity] = useState(
    initialService?.university || initialService?.campus || userProfile?.university || userProfile?.campus || ''
  );
  const [city, setCity] = useState(initialService?.city || initialService?.region || userProfile?.city || '');
  const [selectedCountry, setSelectedCountry] = useState(initialService?.country || userProfile?.country || '');
  const [selectedCountryCode, setSelectedCountryCode] = useState('');
  const [imagesList, setImagesList] = useState<string[]>(
    initialService?.images && initialService.images.length > 0
      ? initialService.images
      : (initialService?.imageUrl ? [initialService.imageUrl] : [])
  );
  const [sliderImageFile, setSliderImageFile] = useState<File | null>(null);
  const [sliderImagePreview, setSliderImagePreview] = useState<string>(initialService?.sliderImageUrl || '');
  const [sliderImageKey, setSliderImageKey] = useState<string>(initialService?.sliderImageKey || '');
  const [applySliderToShop, setApplySliderToShop] = useState<boolean>(false);

  // Fulfillment & Pricing Fields
  const [isPriceNegotiable, setIsPriceNegotiable] = useState<boolean>(initialService?.isPriceNegotiable || false);
  const [fulfillmentType, setFulfillmentType] = useState<ServiceFulfillmentType>(initialService?.fulfillmentType || 'physical');
  const [motoDeliveryFee, setMotoDeliveryFee] = useState<string>(
    initialService?.motoDeliveryFee !== undefined ? String(initialService.motoDeliveryFee) : '2'
  );

  // Digital image HD
  const [hdFileUrl, setHdFileUrl] = useState<string>(initialService?.hdFileUrl || '');

  // Digital App/Site Vault
  const [apkUrl, setApkUrl] = useState<string>(initialService?.vaultData?.apkUrl || '');
  const [zipCodeUrl, setZipCodeUrl] = useState<string>(initialService?.vaultData?.zipCodeUrl || '');
  const [adminEmail, setAdminEmail] = useState<string>(initialService?.vaultData?.adminEmail || '');
  const [adminPassword, setAdminPassword] = useState<string>(initialService?.vaultData?.adminPassword || '');
  const [firebaseUrl, setFirebaseUrl] = useState<string>(initialService?.vaultData?.firebaseUrl || '');
  const [firebaseApiKey, setFirebaseApiKey] = useState<string>(initialService?.vaultData?.firebaseApiKey || '');
  const [youtubeDemoUrl, setYoutubeDemoUrl] = useState<string>(initialService?.vaultData?.youtubeDemoUrl || '');
  const [webDemoUrl, setWebDemoUrl] = useState<string>(initialService?.vaultData?.webDemoUrl || '');
  const [apkTestUrl, setApkTestUrl] = useState<string>(initialService?.vaultData?.apkTestUrl || '');
  const [vaultInstructions, setVaultInstructions] = useState<string>(initialService?.vaultData?.instructions || '');

  // Optional Product Video & Voice/Audio Presentation
  const [productVideoFile, setProductVideoFile] = useState<File | null>(null);
  const [productVideoUrl, setProductVideoUrl] = useState<string>(initialService?.videoUrl || '');
  const [productVideoKey, setProductVideoKey] = useState<string>(initialService?.videoKey || '');
  const [productAudioFile, setProductAudioFile] = useState<File | Blob | null>(null);
  const [productAudioUrl, setProductAudioUrl] = useState<string>(initialService?.audioUrl || '');
  const [productAudioKey, setProductAudioKey] = useState<string>(initialService?.audioKey || '');
  const [productAudioDuration, setProductAudioDuration] = useState<number>(initialService?.audioDuration || 0);
  const [isRecordingProductAudio, setIsRecordingProductAudio] = useState(false);
  const [productAudioSeconds, setProductAudioSeconds] = useState(0);

  const imageFilesMapRef = useRef<Map<string, File>>(new Map());
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimerRef = useRef<any>(null);
  const recordingStartMsRef = useRef<number>(0);
  const recordingMimeRef = useRef<string>('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto set image fallback if none selected
  const activeImageUrl =
    imagesList[0] ||
    (CATEGORY_PRESET_IMAGES[category]?.[0]) ||
    CATEGORY_PRESET_IMAGES['Produits'][0];

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (imagesList.length + files.length > 5) {
      setError("Vous pouvez ajouter jusqu'à 5 images au maximum par annonce.");
      return;
    }

    const newPreviews: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 10 * 1024 * 1024) {
        setError(`L'image ${file.name} dépasse 10 Mo`);
        return;
      }
      const previewUrl = URL.createObjectURL(file);
      imageFilesMapRef.current.set(previewUrl, file);
      newPreviews.push(previewUrl);
    }

    setImagesList((prev) => [...prev, ...newPreviews].slice(0, 5));
    setError(null);
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setImagesList((prev) => {
      const target = prev[indexToRemove];
      if (target && target.startsWith('blob:')) {
        imageFilesMapRef.current.delete(target);
        URL.revokeObjectURL(target);
      }
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  };

  const handleSliderBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("L'image bannière du slider dépasse 10 Mo");
      return;
    }
    if (sliderImagePreview && sliderImagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(sliderImagePreview);
    }
    setSliderImageFile(file);
    setSliderImagePreview(URL.createObjectURL(file));
    setSliderImageKey('');
    setError(null);
  };

  const handleProductVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 60 * 1024 * 1024) {
      setError('La vidéo du produit ne doit pas dépasser 60 Mo.');
      return;
    }
    if (productVideoUrl.startsWith('blob:')) URL.revokeObjectURL(productVideoUrl);
    setProductVideoFile(file);
    setProductVideoUrl(URL.createObjectURL(file));
    setProductVideoKey('');
    setError(null);
  };

  const handleProductAudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setError("L'audio du produit ne doit pas dépasser 20 Mo.");
      return;
    }
    if (productAudioUrl.startsWith('blob:')) URL.revokeObjectURL(productAudioUrl);
    setProductAudioFile(file);
    setProductAudioUrl(URL.createObjectURL(file));
    setProductAudioKey('');
    setError(null);
  };

  const startProductAudioRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError("Enregistrement audio indisponible sur cet appareil.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      audioChunksRef.current = [];
      const supportedMime = getSupportedAudioMimeType();
      recordingMimeRef.current = supportedMime;
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      audioRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || recordingMimeRef.current || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        if (blob.size <= 0) {
          setError("L'enregistrement audio est vide. Maintenez quelques secondes puis réessayez.");
          return;
        }
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordingStartMsRef.current) / 1000));
        if (productAudioUrl.startsWith('blob:')) URL.revokeObjectURL(productAudioUrl);
        setProductAudioFile(blob);
        setProductAudioUrl(URL.createObjectURL(blob));
        setProductAudioKey('');
        setProductAudioDuration(elapsedSec);
        setError(null);
      };

      recordingStartMsRef.current = Date.now();
      recorder.start(250);
      setIsRecordingProductAudio(true);
      setProductAudioSeconds(0);
      audioTimerRef.current = setInterval(() => {
        const sec = Math.floor((Date.now() - recordingStartMsRef.current) / 1000);
        setProductAudioSeconds(sec);
      }, 300);
    } catch {
      setError('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  const stopProductAudioRecording = () => {
    if (audioTimerRef.current) {
      clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    if (audioRecorderRef.current && audioRecorderRef.current.state !== 'inactive') {
      audioRecorderRef.current.stop();
      audioRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    setIsRecordingProductAudio(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    // Requirement: Le vendeur doit enregistrer son numéro avant de pouvoir publier un produit/service. Si moneyNumber vide, bloque publication avec message "Ajoute ton numéro Money dans Paramètres"
    if (!userProfile?.moneyNumber || !userProfile.moneyNumber.trim()) {
      setError("Ajoute ton numéro Money dans Paramètres");
      return;
    }

    if (!title.trim() || !description.trim()) {
      setError('Veuillez remplir le titre et la description');
      return;
    }

    const numericPrice = parseFloat(price);
    if (isNaN(numericPrice) || numericPrice <= 0) {
      setError('Veuillez indiquer un prix valide');
      return;
    }

    const parsedMotoFee = fulfillmentType === 'physical' ? (parseFloat(motoDeliveryFee) || 0) : 0;
    if (fulfillmentType === 'physical' && isNaN(parsedMotoFee)) {
      setError('Veuillez renseigner les frais de livraison moto estimés (ex: 2$)');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region: defaultRegion, country: defaultCountry } = resolveUserLocation(userProfile);
      const region = city.trim() || defaultRegion;
      const country = selectedCountryCode || selectedCountry || defaultCountry;

      const finalImagesList: string[] = imagesList.length > 0 ? [...imagesList] : [activeImageUrl];
      const finalImageKeys: string[] = initialService?.imageKeys ? [...initialService.imageKeys] : [];
      const uploadedMediaIds: string[] = Array.isArray(initialService?.mediaIds) ? [...initialService.mediaIds] : [];
      let finalImageUrl = finalImagesList[0] || activeImageUrl;
      let primaryMediaId: string | undefined = (initialService as any)?.mediaId;
      let primaryR2Key: string | undefined = initialService?.r2Key || initialService?.imageKeys?.[0];

      // Upload all heavy product images strictly via Official Worker -> Cloudflare R2 (never send hashtags for products)
      for (let i = 0; i < finalImagesList.length; i++) {
        const localFile = imageFilesMapRef.current.get(finalImagesList[i]);
        if (localFile) {
          const workerRes = await uploadMediaToWorker({
            file: localFile,
            userId: currentUser.uid,
            kind: 'product-image',
            caption: title.trim(),
            title: title.trim(),
            price: numericPrice,
            region,
            country,
            ownerUsername,
            ownerDisplayName
          });
          finalImagesList[i] = workerRes.fileUrl;
          finalImageKeys[i] = workerRes.r2Key;
          if (workerRes.mediaId && !uploadedMediaIds.includes(workerRes.mediaId)) {
            uploadedMediaIds.push(workerRes.mediaId);
          }
          if (i === 0) {
            finalImageUrl = workerRes.fileUrl;
            primaryMediaId = workerRes.mediaId;
            primaryR2Key = workerRes.r2Key;
          }
        } else if (finalImagesList[i].startsWith('data:') || finalImagesList[i].startsWith('blob:')) {
          throw new Error("Une image n'a pas pu être préparée pour l'envoi vers le serveur média. Veuillez la sélectionner à nouveau.");
        }
      }

      // Optional custom Sponsored Slider Rectangular Banner Image (strictly uses kind: 'product-image')
      let finalSliderImageUrl: string | undefined =
        sliderImagePreview && !sliderImagePreview.startsWith('blob:') ? sliderImagePreview : undefined;
      let finalSliderImageKey: string | undefined = sliderImageKey || undefined;
      if (sliderImageFile) {
        const sliderRes = await uploadMediaToWorker({
          file: sliderImageFile,
          userId: currentUser.uid,
          kind: 'product-image',
          caption: title.trim(),
          title: title.trim(),
          price: numericPrice,
          region,
          country,
          ownerUsername,
          ownerDisplayName
        });
        finalSliderImageUrl = sliderRes.fileUrl;
        finalSliderImageKey = sliderRes.r2Key;
        if (sliderRes.mediaId && !uploadedMediaIds.includes(sliderRes.mediaId)) {
          uploadedMediaIds.push(sliderRes.mediaId);
        }
      }

      // Upload optional Product Video via Official Worker -> R2 (never send hashtags for products)
      let finalVideoUrl: string | undefined = productVideoUrl && !productVideoUrl.startsWith('blob:') ? productVideoUrl : undefined;
      let finalVideoKey: string | undefined = productVideoKey || undefined;
      if (productVideoFile) {
        const vidRes = await uploadMediaToWorker({
          file: productVideoFile,
          userId: currentUser.uid,
          kind: 'product-video',
          caption: title.trim(),
          title: title.trim(),
          price: numericPrice,
          region,
          country,
          ownerUsername,
          ownerDisplayName
        });
        finalVideoUrl = vidRes.fileUrl;
        finalVideoKey = vidRes.r2Key;
        if (!primaryMediaId) primaryMediaId = vidRes.mediaId;
        if (!primaryR2Key) primaryR2Key = vidRes.r2Key;
      }

      // Upload optional Product Audio via Official Worker -> R2
      let finalAudioUrl: string | undefined = productAudioUrl && !productAudioUrl.startsWith('blob:') ? productAudioUrl : undefined;
      let finalAudioKey: string | undefined = productAudioKey || undefined;
      if (productAudioFile) {
        const audioExt = getAudioExtensionForMime(productAudioFile.type);
        const audRes = await uploadMediaToWorker({
          file: productAudioFile,
          userId: currentUser.uid,
          kind: 'product-audio',
          caption: title.trim(),
          title: title.trim(),
          price: numericPrice,
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          fileName: productAudioFile instanceof File ? productAudioFile.name : `prod_audio_${Date.now()}.${audioExt}`
        });
        finalAudioUrl = audRes.fileUrl;
        finalAudioKey = audRes.r2Key;
      }

      // Vault data construction for apps/sites
      const vaultDataPayload: ServiceVaultData = {
        apkUrl: apkUrl.trim() || undefined,
        zipCodeUrl: zipCodeUrl.trim() || undefined,
        adminEmail: adminEmail.trim() || undefined,
        adminPassword: adminPassword.trim() || undefined,
        firebaseUrl: firebaseUrl.trim() || undefined,
        firebaseApiKey: firebaseApiKey.trim() || undefined,
        youtubeDemoUrl: youtubeDemoUrl.trim() || undefined,
        webDemoUrl: webDemoUrl.trim() || undefined,
        apkTestUrl: apkTestUrl.trim() || undefined,
        instructions: vaultInstructions.trim() || undefined
      };

      // If editing existing service, update and return
      if (isEditing && initialService) {
        const updatedDocData: Record<string, any> = {
          ownerId: currentUser.uid,
          ownerUsername,
          ownerDisplayName,
          ownerAmbassadorBadge: resolveAmbassadorBadgeLabel(userProfile) || '',
          ownerIsAmbassador: Boolean(userProfile?.isAmbassador || resolveAmbassadorBadgeLabel(userProfile)),
          ...(primaryMediaId ? { mediaId: primaryMediaId } : {}),
          ...(uploadedMediaIds.length > 0 ? { mediaIds: uploadedMediaIds } : {}),
          ...(primaryR2Key ? { r2Key: primaryR2Key } : {}),
          title: title.trim(),
          description: description.trim(),
          imageUrl: finalImageUrl,
          images: finalImagesList,
          imageKeys: finalImageKeys.filter(Boolean),
          sliderImageUrl: finalSliderImageUrl || null,
          sliderImageKey: finalSliderImageKey || null,
          videoUrl: finalVideoUrl || null,
          videoKey: finalVideoKey || null,
          audioUrl: finalAudioUrl || null,
          audioKey: finalAudioKey || null,
          audioDuration: productAudioDuration || null,
          type: type,
          category: category,
          price: numericPrice,
          currency: currency || 'USD',
          isPriceNegotiable,
          fulfillmentType,
          motoDeliveryFee: parsedMotoFee,
          hdFileUrl: hdFileUrl.trim() || null,
          vaultData: fulfillmentType === 'digital_app' ? vaultDataPayload : null,
          deadline: deadline.trim() || '24h',
          ...(stock.trim() !== '' && !isNaN(Number(stock))
            ? { stock: Math.max(0, Math.floor(Number(stock))) }
            : {}),
          campus: university,
          university: university,
          city: region,
          region,
          country,
          location: `${region} • ${university}`,
          updatedAt: serverTimestamp()
        };

        await updateDoc(doc(db, 'services', initialService.id), cleanFirestoreData(updatedDocData));
        if (applySliderToShop && finalSliderImageUrl) {
          try {
            await updateDoc(
              doc(db, 'users', currentUser.uid),
              cleanFirestoreData({
                shopSliderImageUrl: finalSliderImageUrl,
                shopSliderImageKey: finalSliderImageKey || null
              })
            );
          } catch {}
        }
        onPublished(initialService.id);
        return;
      }

      // Check if user has an active Whole-Account Boost OR referred newcomer boost
      let isBoosted = false;
      let boostIsActive = false;
      let boostStartDate: string | null = null;
      let boostEndDate: string | null = null;
      let boostUntil: string | null = null;
      let boostDays: number | null = null;
      let boostType: 'parrainage_filleul' | 'ambassadeur' | 'whole_account' | null = null;

      try {
        const sub = await getUserSubscription(currentUser.uid);
        const accBoost = hasActiveAccountBoost(sub, userProfile);
        if (accBoost.active && accBoost.endDate) {
          isBoosted = true;
          boostIsActive = true;
          boostStartDate = sub?.boostStartDate || new Date().toISOString();
          boostEndDate = accBoost.endDate;
          boostUntil = accBoost.endDate;
          boostDays = accBoost.totalDays;
          boostType = 'whole_account';
        }
      } catch (e) {
        console.warn('Could not check active account boost:', e);
      }

      if (!isBoosted && userProfile?.parrainId) {
        try {
          const userServicesSnap = await getDocs(
            query(collection(db, 'services'), where('ownerId', '==', currentUser.uid))
          );
          if (userServicesSnap.size < 3) {
            isBoosted = true;
            boostUntil = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
            boostType = 'parrainage_filleul';
          }
        } catch (e) {
          console.warn('Could not check user services count for boost:', e);
        }
      }

      // Add to Firestore collection "services"
      const parsedStock = stock.trim() !== '' && !isNaN(Number(stock))
        ? Math.max(0, Math.floor(Number(stock)))
        : undefined;

      const newServiceDoc: Record<string, any> = {
        ownerId: currentUser.uid,
        ownerUsername,
        ownerDisplayName,
        ...(primaryMediaId ? { mediaId: primaryMediaId } : {}),
        ...(uploadedMediaIds.length > 0 ? { mediaIds: uploadedMediaIds } : {}),
        ...(primaryR2Key ? { r2Key: primaryR2Key } : {}),
        title: title.trim(),
        description: description.trim(),
        imageUrl: finalImageUrl,
        images: finalImagesList,
        imageKeys: finalImageKeys.filter(Boolean),
        sliderImageUrl: finalSliderImageUrl || null,
        sliderImageKey: finalSliderImageKey || null,
        videoUrl: finalVideoUrl || null,
        videoKey: finalVideoKey || null,
        audioUrl: finalAudioUrl || null,
        audioKey: finalAudioKey || null,
        audioDuration: productAudioDuration || null,
        type: type,
        category: category,
        price: numericPrice,
        currency: currency || 'USD',
        ...(parsedStock !== undefined ? { stock: parsedStock } : {}),
        isPriceNegotiable,
        fulfillmentType,
        motoDeliveryFee: parsedMotoFee,
        hdFileUrl: hdFileUrl.trim() || null,
        vaultData: fulfillmentType === 'digital_app' ? vaultDataPayload : null,
        deadline: deadline.trim() || '24h',
        status: 'en_cours' as const,
        createdAt: serverTimestamp(),
        likes: 0,
        ownerName: isProfessionalAccount(userProfile?.accountType) && userProfile?.businessName
          ? `${userProfile.businessName}${ownerDisplayName && ownerDisplayName !== userProfile.businessName ? ` • ${ownerDisplayName}` : ''}`
          : ownerDisplayName,
        ownerPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
        ownerIsPremium: Boolean(userProfile?.isPremium || userProfile?.isPro),
        ownerIsPro: Boolean(userProfile?.isPro || userProfile?.isPremium),
        ownerIsAmbassador: Boolean(userProfile?.isAmbassador || resolveAmbassadorBadgeLabel(userProfile)),
        ownerAmbassadorBadge: resolveAmbassadorBadgeLabel(userProfile) || '',
        ownerAccountType: userProfile?.accountType || 'student',
        ownerBusinessName: userProfile?.businessName || '',
        campus: university.trim() || '',
        university: university.trim() || '',
        city: city.trim() || '',
        region: city.trim() || region,
        country: selectedCountry || country,
        location: [city.trim() || region, university.trim()].filter(Boolean).join(' • '),
        boostUntil: boostUntil,
        isBoosted: isBoosted,
        boostIsActive: boostIsActive || undefined,
        boostStartDate: boostStartDate || undefined,
        boostEndDate: boostEndDate || undefined,
        boostDays: boostDays || undefined,
        boostType: boostType
      };

      const docRef = await addDoc(collection(db, 'services'), cleanFirestoreData(newServiceDoc));

      if (city.trim()) {
        incrementRegionCount({
          countryCode: selectedCountryCode || undefined,
          countryName: selectedCountry || undefined,
          regionName: city.trim(),
        }).catch(() => {});
      }

      if (applySliderToShop && finalSliderImageUrl) {
        try {
          await updateDoc(
            doc(db, 'users', currentUser.uid),
            cleanFirestoreData({
              shopSliderImageUrl: finalSliderImageUrl,
              shopSliderImageKey: finalSliderImageKey || null
            })
          );
        } catch {}
      }

      // Validate parrain referral activity on publication
      try {
        await validateReferralOnActivity(currentUser.uid);
      } catch (refErr) {
        console.warn('Referral activity validation note:', refErr);
      }

      // Notify followers with product image + name so clicking opens /produit/:id directly
      notifyFollowersOnProductPublish({
        sellerId: currentUser.uid,
        sellerName: newServiceDoc.ownerName,
        sellerPhoto: newServiceDoc.ownerPhoto,
        productId: docRef.id,
        productTitle: newServiceDoc.title,
        productImage: newServiceDoc.imageUrl
      }).catch(() => {});

      onPublished(docRef.id);
    } catch (err: any) {
      console.error('Error publishing service:', err);
      handleFirestoreError(err, OperationType.CREATE, 'services');
      setError("Impossible d'enregistrer l'annonce pour le moment.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="flex-1 w-full max-w-md sm:max-w-2xl md:max-w-5xl lg:max-w-6xl mx-auto px-4 pb-28 md:pb-12"
      style={{ paddingTop: 'max(var(--safe-top, 0px), 16px)' }}
    >
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={onBack}
          className="p-2 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-lg font-bold text-white">
            {isEditing ? "Modifier l'annonce" : "Publier une annonce"}
          </h1>
          <p className="text-xs text-zinc-400">
            {isEditing ? "Ajustez vos prix, délais et modalités" : "Vendez vos services ou produits en toute sécurité sur AUDIS"}
          </p>
        </div>
      </div>

      {(!userProfile?.moneyNumber || !userProfile.moneyNumber.trim()) && (
        <div className="mb-5 p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2.5">
            <Smartphone size={20} className="text-amber-400 shrink-0" />
            <div>
              <strong className="block text-white font-bold">Ajoute ton numéro Money dans Paramètres</strong>
              <span className="text-[11px] text-zinc-300">
                Vous devez enregistrer votre numéro Mobile Money pour recevoir vos paiements directement avant de pouvoir publier.
              </span>
            </div>
          </div>
          {onGoToSettings && (
            <button
              type="button"
              onClick={onGoToSettings}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs shrink-0 cursor-pointer transition-colors"
            >
              Paramètres
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5 md:space-y-0 md:grid md:grid-cols-12 md:gap-6 items-start">
        <div className="md:col-span-7 md:order-2 space-y-5">
        {/* Type Service ou Produit */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
          <button
            type="button"
            onClick={() => setType('Service')}
            className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              type === 'Service'
                ? 'bg-blue-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Service / Prestation
          </button>
          <button
            type="button"
            onClick={() => setType('Produit')}
            className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              type === 'Produit'
                ? 'bg-blue-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Matériel / Produit
          </button>
        </div>

        {/* Modalité de Livraison / Remise */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-zinc-900 via-indigo-950/20 to-zinc-900 border border-blue-500/30 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-emerald-400" />
            <span className="text-xs font-extrabold uppercase tracking-wide text-white">
              Mode de livraison ou de remise
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setFulfillmentType('physical')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                fulfillmentType === 'physical'
                  ? 'bg-emerald-500/15 border-emerald-500 text-white'
                  : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <Bike size={14} className="text-emerald-400" />
                <span>Physique (Livraison)</span>
              </div>
              <span className="text-[10px] text-zinc-400 block mt-1 leading-tight">
                Remise directe en main propre ou livraison
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFulfillmentType('digital_image')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                fulfillmentType === 'digital_image'
                  ? 'bg-blue-500/15 border-blue-500 text-white'
                  : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <ImageIcon size={14} className="text-blue-400" />
                <span>Numérique Image</span>
              </div>
              <span className="text-[10px] text-zinc-400 block mt-1 leading-tight">
                Logo, affiche, graphisme avec filigrane protégé
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFulfillmentType('digital_app')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                fulfillmentType === 'digital_app'
                  ? 'bg-purple-500/15 border-purple-500 text-white'
                  : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <FolderLock size={14} className="text-purple-400" />
                <span>Numérique App/Site</span>
              </div>
              <span className="text-[10px] text-zinc-400 block mt-1 leading-tight">
                Système Coffre-fort chiffré (APK, ZIP, clés admin)
              </span>
            </button>
          </div>

          {/* If Physique: Frais de livraison moto obligatoires */}
          {fulfillmentType === 'physical' && (
            <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Bike size={14} className="text-amber-400" />
                <span>Frais de livraison moto estimés *</span>
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={motoDeliveryFee}
                  onChange={(e) => setMotoDeliveryFee(e.target.value)}
                  placeholder="ex: 2"
                  className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  required
                />
                <span className="absolute right-3 top-2.5 text-xs font-bold text-amber-400">
                  {currency}
                </span>
              </div>
              <p className="text-[10px] text-zinc-400">
                Ce montant sera ajouté au total payé par le client et vous sera reversé à 100% lors de la livraison.
              </p>
            </div>
          )}

          {/* Toggle: Prix discutable? */}
          <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 flex items-center justify-between">
            <div className="pr-3">
              <span className="text-xs font-bold text-white block">
                Prix discutable ?
              </span>
              <span className="text-[10px] text-zinc-400 block">
                Si activé, affiche le badge « Prix à discuter » sur votre annonce
              </span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isPriceNegotiable}
                onChange={(e) => setIsPriceNegotiable(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>
        </div>

        {/* Titre */}
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
            {t.titleLabel} *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ex: Application Web & Mobile React ou Frappe TFC Express"
            maxLength={100}
            required
            className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors"
          />
        </div>

        {/* Catégorie */}
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
            {t.categoryLabel} *
          </label>
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`py-2 px-3 rounded-xl text-xs font-medium border text-left transition-all cursor-pointer ${
                  category === cat
                    ? 'bg-blue-500/15 border-blue-500 text-blue-400 font-semibold shadow-sm'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        </div>

        {/* Colonne Gauche sur Tablette / PC : Photos, Bannière Slider et Vidéo/Audio */}
        <div className="md:col-span-5 md:order-1 md:row-span-2 md:sticky md:top-6 space-y-5">
        {/* Image HD Upload & Multi-image Gallery */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-semibold text-zinc-200">
              Photos HD de l&apos;annonce (Jusqu&apos;à 5 photos) *
            </label>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
              {imagesList.length} / 5 photos
            </span>
          </div>

          <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-900 group">
            <img
              src={activeImageUrl}
              alt="Aperçu principal"
              className="w-full h-full object-cover"
            />
            {imagesList.length > 0 && (
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10px] font-bold text-amber-400 border border-white/10">
                Photo de couverture 🌟
              </span>
            )}
          </div>

          <div className="grid grid-cols-5 gap-2 pt-1">
            {imagesList.map((img, idx) => (
              <div key={idx} className="relative aspect-square rounded-xl overflow-hidden border border-zinc-700 bg-zinc-800 group">
                <img src={img} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => handleRemoveImage(idx)}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/80 text-white hover:bg-rose-600 transition-colors cursor-pointer shadow"
                  title="Supprimer cette image"
                >
                  <X size={10} />
                </button>
                <span className="absolute bottom-1 left-1 px-1 rounded bg-black/60 text-[8px] font-bold text-white">
                  #{idx + 1}
                </span>
              </div>
            ))}

            {imagesList.length < 5 && (
              <label className="aspect-square rounded-xl border-2 border-dashed border-zinc-700 hover:border-blue-500 hover:bg-blue-500/5 bg-zinc-900 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all text-zinc-400 hover:text-blue-400">
                <Camera size={18} />
                <span className="text-[9px] font-bold">+ Ajouter</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Optional Rectangular Sponsored Slider Banner */}
          <div className="mt-3 p-3 rounded-2xl bg-zinc-900/70 border border-amber-500/25 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Sparkles size={13} className="shrink-0" />
                  <span>Bannière Slider Sponsorisé (format rectangle, facultatif)</span>
                </span>
                <p className="text-[10px] text-zinc-400 mt-0.5">
                  Image affichée sur le grand slider publicitaire en haut de l&apos;Accueil si votre offre ou boutique est boostée.
                </p>
              </div>
              {sliderImagePreview && (
                <button
                  type="button"
                  onClick={() => {
                    if (sliderImagePreview.startsWith('blob:')) URL.revokeObjectURL(sliderImagePreview);
                    setSliderImageFile(null);
                    setSliderImagePreview('');
                    setSliderImageKey('');
                  }}
                  className="p-1.5 rounded-full bg-zinc-800 hover:bg-rose-600 text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
                  title="Retirer la bannière"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>

            {sliderImagePreview ? (
              <div className="relative aspect-[16/7] w-full rounded-xl overflow-hidden border border-amber-500/30 bg-zinc-950">
                <img src={sliderImagePreview} alt="Bannière slider sponsorisé" className="w-full h-full object-cover" />
              </div>
            ) : (
              <label className="w-full py-2.5 px-3 rounded-xl border border-dashed border-amber-500/35 hover:border-amber-400 bg-zinc-950/60 text-[11px] font-semibold text-amber-200/90 flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <ImageIcon size={14} className="text-amber-400" />
                <span>Importer une image bannière rectangulaire</span>
                <input type="file" accept="image/*" onChange={handleSliderBannerChange} className="hidden" />
              </label>
            )}

            {sliderImagePreview && (
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={applySliderToShop}
                  onChange={(e) => setApplySliderToShop(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                />
                <span>Utiliser aussi cette bannière pour le slider de ma boutique entière (si Boost Compte actif)</span>
              </label>
            )}
          </div>
        </div>

        {/* Optional Product Video & Voice/Audio Pitch */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
          <span className="text-xs font-bold text-white block">
            Vidéo ou note vocale de présentation (facultatif)
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Video input */}
            <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <VideoIcon size={14} className="text-blue-400" />
                  <span>Vidéo du produit</span>
                </span>
                {productVideoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (productVideoUrl.startsWith('blob:')) URL.revokeObjectURL(productVideoUrl);
                      setProductVideoFile(null);
                      setProductVideoUrl('');
                      setProductVideoKey('');
                    }}
                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              {productVideoUrl ? (
                <video src={productVideoUrl} controls className="w-full max-h-32 rounded-lg bg-black" />
              ) : (
                <label className="w-full py-2 px-3 rounded-xl border border-dashed border-zinc-700 hover:border-blue-500 text-[11px] text-zinc-400 hover:text-blue-300 flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload size={13} />
                  <span>Importer une vidéo</span>
                  <input type="file" accept="video/*" onChange={handleProductVideoChange} className="hidden" />
                </label>
              )}
            </div>

            {/* Audio / Voice input */}
            <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <Mic size={14} className="text-emerald-400" />
                  <span>Audio / Vocal vendeur</span>
                </span>
                {productAudioUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (productAudioUrl.startsWith('blob:')) URL.revokeObjectURL(productAudioUrl);
                      setProductAudioFile(null);
                      setProductAudioUrl('');
                      setProductAudioKey('');
                    }}
                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              {productAudioUrl ? (
                <audio src={productAudioUrl} controls className="w-full h-8" />
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={isRecordingProductAudio ? stopProductAudioRecording : startProductAudioRecording}
                    className={`flex-1 py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      isRecordingProductAudio
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30'
                    }`}
                  >
                    {isRecordingProductAudio ? <Square size={12} /> : <Mic size={12} />}
                    <span>{isRecordingProductAudio ? `Stop (${productAudioSeconds}s)` : 'Enregistrer'}</span>
                  </button>
                  <label className="py-2 px-2.5 rounded-xl border border-dashed border-zinc-700 hover:border-blue-500 text-[11px] text-zinc-400 hover:text-blue-300 flex items-center justify-center cursor-pointer">
                    <span>Fichier</span>
                    <input type="file" accept="audio/*" onChange={handleProductAudioFileChange} className="hidden" />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* SUB-FORM: NUMÉRIQUE IMAGE HD */}
        {fulfillmentType === 'digital_image' && (
          <div className="p-4 rounded-2xl bg-zinc-900/90 border border-blue-500/30 space-y-3">
            <div className="flex items-center gap-2 text-blue-400">
              <ImageIcon size={16} />
              <span className="text-xs font-bold text-white">
                Fichier Original HD Débloqué après Paiement
              </span>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Lien Google Drive / DropBox ou URL directe du fichier HD (4000px)
              </label>
              <input
                type="url"
                value={hdFileUrl}
                onChange={(e) => setHdFileUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/..."
                className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none"
              />
            </div>
            <p className="text-[10px] text-zinc-400">
              Le client verra uniquement un aperçu flouté filigrané dynamique. Ce lien direct ne sera révélé qu&apos;après validation complète du code vendeur.
            </p>
          </div>
        )}

        {/* SUB-FORM: NUMÉRIQUE APPLICATION / SITE WEB (FORMULAIRE COFFRE-FORT) */}
        {fulfillmentType === 'digital_app' && (
          <div className="p-4 rounded-2xl bg-zinc-900/90 border border-purple-500/40 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-purple-400">
                <FolderLock size={18} />
                <span className="text-xs font-bold text-white">
                  Formulaire Coffre-fort Numérique (Chiffré)
                </span>
              </div>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300">
                Scellé avant paiement
              </span>
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Le client ne verra RIEN de ces clés secrètes avant la validation de la commande. Il aura seulement accès à la vidéo démo et à l&apos;espace test pour essayer avant d&apos;accepter.
            </p>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                  Lien APK (Google Drive ou direct)
                </label>
                <input
                  type="url"
                  value={apkUrl}
                  onChange={(e) => setApkUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                  Lien Code Source ZIP (GitHub / Drive)
                </label>
                <input
                  type="url"
                  value={zipCodeUrl}
                  onChange={(e) => setZipCodeUrl(e.target.value)}
                  placeholder="https://drive.google.com/.../source.zip"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Email Admin
                  </label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@monapp.com"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Mot de passe Admin
                  </label>
                  <input
                    type="text"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="SuperSecretPassword2026!"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-amber-400 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Lien Firebase Console
                  </label>
                  <input
                    type="url"
                    value={firebaseUrl}
                    onChange={(e) => setFirebaseUrl(e.target.value)}
                    placeholder="https://console.firebase.google.com/project/..."
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Clé API Firebase
                  </label>
                  <input
                    type="text"
                    value={firebaseApiKey}
                    onChange={(e) => setFirebaseApiKey(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  />
                </div>
              </div>

              {/* Démos publiques pour permettre au client de tester */}
              <div className="pt-2 border-t border-zinc-800 space-y-2">
                <span className="text-[10px] font-extrabold text-purple-300 uppercase tracking-wider block">
                  Éléments de Test Publics (Visibles par l&apos;acheteur avant paiement)
                </span>

                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Lien du site web / Démo live
                  </label>
                  <input
                    type="url"
                    value={webDemoUrl}
                    onChange={(e) => setWebDemoUrl(e.target.value)}
                    placeholder="https://mon-app-demo.vercel.app"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Espace test APK / Fichier démo pour tester
                  </label>
                  <input
                    type="url"
                    value={apkTestUrl}
                    onChange={(e) => setApkTestUrl(e.target.value)}
                    placeholder="Lien Drive / Xender pour version de test temporaire"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Vidéo Démo YouTube (facultatif)
                  </label>
                  <input
                    type="url"
                    value={youtubeDemoUrl}
                    onChange={(e) => setYoutubeDemoUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-0.5">
                    Instructions d&apos;installation
                  </label>
                  <textarea
                    value={vaultInstructions}
                    onChange={(e) => setVaultInstructions(e.target.value)}
                    placeholder="Instructions détaillées pour installer, configurer et lancer..."
                    rows={2}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Prix & Devise & Délai */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Prix du service ou produit *
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="ex: 20"
                min={1}
                required
                className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors font-mono font-bold"
              />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="px-2.5 py-2.5 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-emerald-400 font-bold focus:outline-none"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Délai d&apos;exécution *
            </label>
            <input
              type="text"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              placeholder="ex: 24h ou Immédiat"
              required
              className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors"
            />
          </div>
        </div>

        {/* Stock disponible (optionnel - utilisé en Boutique & Live Vente) */}
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
            Quantité en stock (optionnel)
          </label>
          <input
            type="number"
            min={0}
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            placeholder="Ex: 10 (laisser vide si illimité)"
            className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors font-mono"
          />
        </div>

        {/* Université / Campus (Optionnel) */}
        <AutocompleteSelect
          label="Université / Campus / Établissement (Optionnel)"
          placeholder="Rechercher une université ou laisser vide..."
          value={university}
          onChange={setUniversity}
          options={UNIVERSITY_OPTIONS}
          type="university"
        />

        {/* Pays & Région / Ville (Optionnel) */}
        <WorldRegionSelector
          country={selectedCountry}
          region={city}
          onChangeCountry={(countryName, countryIsoCode) => {
            setSelectedCountry(countryName);
            setSelectedCountryCode(countryIsoCode);
          }}
          onChangeRegion={setCity}
          variant="dark"
          optionalLabel="Optionnel"
        />

        {/* Description */}
        <div className="w-full overflow-hidden">
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
            {t.descLabel} *
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Détaillez clairement votre offre, les prérequis et vos garanties..."
            rows={4}
            required
            className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Bouton de Publication */}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-40 text-white font-black text-sm shadow-xl shadow-emerald-950/60 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <>
              <ShieldCheck size={18} />
              <span>{isEditing ? "Enregistrer les modifications" : "Publier l'annonce sur AUDIS"}</span>
            </>
          )}
        </button>
        </div>
      </form>
    </div>
  );
};

export default PublishScreen;
