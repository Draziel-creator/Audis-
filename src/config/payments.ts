/**
 * AUDIS Secure Escrow & Payment Configuration
 * Support: jokajoko141@gmail.com
 */

export const PAYMENT_CONFIG = {
  pawaPayApiKey: "", // TODO: Clé pawaPay Marchand de jokajoko141@gmail.com
  pawaPayMerchantId: "",
  nowPaymentsApiKey: "", // TODO: Clé NOWPayments pour crypto + carte Visa monde
  nowPaymentsIpnSecret: "",
  commissionAUDIS: 0.10, // 10%
  supportEmail: "jokajoko141@gmail.com"
};

export interface MobileMoneyOperator {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  flag: string;
  currency: string;
  logoColor: string;
}

export const SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'USD ($) - Dollar américain' },
  { code: 'CDF', symbol: 'FC', label: 'CDF (FC) - Franc congolais' },
  { code: 'XOF', symbol: 'CFA', label: 'XOF (CFA) - Franc CFA Ouest' },
  { code: 'XAF', symbol: 'FCFA', label: 'XAF (FCFA) - Franc CFA Centre' },
  { code: 'NGN', symbol: '₦', label: 'NGN (₦) - Naira nigérian' },
  { code: 'KES', symbol: 'KSh', label: 'KES (KSh) - Shilling kényan' },
  { code: 'GHS', symbol: 'GH₵', label: 'GHS (GH₵) - Cedi ghanéen' },
  { code: 'ZAR', symbol: 'R', label: 'ZAR (R) - Rand sud-africain' }
];

export const MOBILE_MONEY_OPERATORS: MobileMoneyOperator[] = [
  // RDC
  { id: 'airtel_cd', name: 'Airtel Money', country: 'RDC (Congo Kinshasa)', countryCode: 'CD', flag: '🇨🇩', currency: 'USD / CDF', logoColor: '#E60000' },
  { id: 'orange_cd', name: 'Orange Money', country: 'RDC (Congo Kinshasa)', countryCode: 'CD', flag: '🇨🇩', currency: 'USD / CDF', logoColor: '#FF6600' },
  { id: 'vodacom_cd', name: 'Vodacom M-Pesa', country: 'RDC (Congo Kinshasa)', countryCode: 'CD', flag: '🇨🇩', currency: 'USD / CDF', logoColor: '#E60000' },
  { id: 'africell_cd', name: 'Africell Money', country: 'RDC (Congo Kinshasa)', countryCode: 'CD', flag: '🇨🇩', currency: 'USD / CDF', logoColor: '#9C27B0' },

  // Congo-Brazzaville
  { id: 'airtel_cg', name: 'Airtel Money', country: 'Congo-Brazzaville', countryCode: 'CG', flag: '🇨🇬', currency: 'XAF', logoColor: '#E60000' },
  { id: 'mtn_cg', name: 'MTN MoMo', country: 'Congo-Brazzaville', countryCode: 'CG', flag: '🇨🇬', currency: 'XAF', logoColor: '#FFCC00' },

  // Cameroun
  { id: 'mtn_cm', name: 'MTN Mobile Money', country: 'Cameroun', countryCode: 'CM', flag: '🇨🇲', currency: 'XAF', logoColor: '#FFCC00' },
  { id: 'orange_cm', name: 'Orange Money', country: 'Cameroun', countryCode: 'CM', flag: '🇨🇲', currency: 'XAF', logoColor: '#FF6600' },

  // Côte d'Ivoire
  { id: 'wave_ci', name: 'Wave', country: "Côte d'Ivoire", countryCode: 'CI', flag: '🇨🇮', currency: 'XOF', logoColor: '#1DC3F4' },
  { id: 'orange_ci', name: 'Orange Money', country: "Côte d'Ivoire", countryCode: 'CI', flag: '🇨🇮', currency: 'XOF', logoColor: '#FF6600' },
  { id: 'mtn_ci', name: 'MTN MoMo', country: "Côte d'Ivoire", countryCode: 'CI', flag: '🇨🇮', currency: 'XOF', logoColor: '#FFCC00' },
  { id: 'moov_ci', name: 'Moov Money', country: "Côte d'Ivoire", countryCode: 'CI', flag: '🇨🇮', currency: 'XOF', logoColor: '#0066B3' },

  // Sénégal
  { id: 'wave_sn', name: 'Wave', country: 'Sénégal', countryCode: 'SN', flag: '🇸🇳', currency: 'XOF', logoColor: '#1DC3F4' },
  { id: 'orange_sn', name: 'Orange Money', country: 'Sénégal', countryCode: 'SN', flag: '🇸🇳', currency: 'XOF', logoColor: '#FF6600' },
  { id: 'free_sn', name: 'Free Money', country: 'Sénégal', countryCode: 'SN', flag: '🇸🇳', currency: 'XOF', logoColor: '#C41230' },

  // Mali, Burkina, Bénin, Togo, Niger
  { id: 'orange_ml', name: 'Orange Money', country: 'Mali', countryCode: 'ML', flag: '🇲🇱', currency: 'XOF', logoColor: '#FF6600' },
  { id: 'moov_ml', name: 'Moov Money', country: 'Mali', countryCode: 'ML', flag: '🇲🇱', currency: 'XOF', logoColor: '#0066B3' },
  { id: 'orange_bf', name: 'Orange Money', country: 'Burkina Faso', countryCode: 'BF', flag: '🇧🇫', currency: 'XOF', logoColor: '#FF6600' },
  { id: 'moov_bf', name: 'Moov Money', country: 'Burkina Faso', countryCode: 'BF', flag: '🇧🇫', currency: 'XOF', logoColor: '#0066B3' },
  { id: 'mtn_bj', name: 'MTN MoMo', country: 'Bénin', countryCode: 'BJ', flag: '🇧🇯', currency: 'XOF', logoColor: '#FFCC00' },
  { id: 'moov_tg', name: 'Moov Money (Flooz)', country: 'Togo', countryCode: 'TG', flag: '🇹🇬', currency: 'XOF', logoColor: '#0066B3' },
  { id: 't_money_tg', name: 'T-Money', country: 'Togo', countryCode: 'TG', flag: '🇹🇬', currency: 'XOF', logoColor: '#00A651' },
  { id: 'airtel_ne', name: 'Airtel Money', country: 'Niger', countryCode: 'NE', flag: '🇳🇪', currency: 'XOF', logoColor: '#E60000' },

  // Afrique de l'Est & Autres
  { id: 'mpesa_ke', name: 'Safaricom M-Pesa', country: 'Kenya', countryCode: 'KE', flag: '🇰🇪', currency: 'KES', logoColor: '#00853F' },
  { id: 'airtel_ke', name: 'Airtel Money', country: 'Kenya', countryCode: 'KE', flag: '🇰🇪', currency: 'KES', logoColor: '#E60000' },
  { id: 'mpesa_tz', name: 'Vodacom M-Pesa', country: 'Tanzanie', countryCode: 'TZ', flag: '🇹🇿', currency: 'TZS', logoColor: '#E60000' },
  { id: 'tigo_tz', name: 'Tigo Pesa', country: 'Tanzanie', countryCode: 'TZ', flag: '🇹🇿', currency: 'TZS', logoColor: '#0033A0' },
  { id: 'mtn_ug', name: 'MTN MoMo', country: 'Ouganda', countryCode: 'UG', flag: '🇺🇬', currency: 'UGX', logoColor: '#FFCC00' },
  { id: 'airtel_ug', name: 'Airtel Money', country: 'Ouganda', countryCode: 'UG', flag: 'UG', flag_icon: '🇺🇬', currency: 'UGX', logoColor: '#E60000' } as any,
  { id: 'opay_ng', name: 'OPay', country: 'Nigeria', countryCode: 'NG', flag: '🇳🇬', currency: 'NGN', logoColor: '#00BA66' },
  { id: 'palmpay_ng', name: 'PalmPay', country: 'Nigeria', countryCode: 'NG', flag: '🇳🇬', currency: 'NGN', logoColor: '#5329FF' },
  { id: 'mtn_ng', name: 'MTN MoMo PSB', country: 'Nigeria', countryCode: 'NG', flag: '🇳🇬', currency: 'NGN', logoColor: '#FFCC00' },
  { id: 'mtn_gh', name: 'MTN MoMo', country: 'Ghana', countryCode: 'GH', flag: '🇬🇭', currency: 'GHS', logoColor: '#FFCC00' },
  { id: 'vodafone_gh', name: 'Telecel / Vodafone Cash', country: 'Ghana', countryCode: 'GH', flag: '🇬🇭', currency: 'GHS', logoColor: '#E60000' },
  { id: 'mtn_rw', name: 'MTN MoMo', country: 'Rwanda', countryCode: 'RW', flag: '🇷🇼', currency: 'RWF', logoColor: '#FFCC00' },
  { id: 'airtel_rw', name: 'Airtel Money', country: 'Rwanda', countryCode: 'RW', flag: '🇷🇼', currency: 'RWF', logoColor: '#E60000' },
  { id: 'airtel_zm', name: 'Airtel Money', country: 'Zambie', countryCode: 'ZM', flag: '🇿🇲', currency: 'ZMW', logoColor: '#E60000' },
  { id: 'mtn_zm', name: 'MTN MoMo', country: 'Zambie', countryCode: 'ZM', flag: '🇿🇲', currency: 'ZMW', logoColor: '#FFCC00' }
];

export const CRYPTO_OPTIONS = [
  { id: 'usdt_trc20', name: 'USDT (TRC20)', symbol: 'USDT', network: 'Tron', color: '#26A17B' },
  { id: 'usdt_erc20', name: 'USDT (ERC20)', symbol: 'USDT', network: 'Ethereum', color: '#26A17B' },
  { id: 'btc', name: 'Bitcoin (BTC)', symbol: 'BTC', network: 'Bitcoin', color: '#F7931A' },
  { id: 'eth', name: 'Ethereum (ETH)', symbol: 'ETH', network: 'Ethereum', color: '#627EEA' },
  { id: 'bnb', name: 'BNB (BEP20)', symbol: 'BNB', network: 'BNB Chain', color: '#F3BA2F' }
];
