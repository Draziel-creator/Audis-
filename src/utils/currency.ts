import { SUPPORTED_CURRENCIES } from '../config/payments';

/**
 * Resolves the human-readable symbol for any currency code configured in AUDIS.
 * Defaults strictly to FC only when no currency is specified (legacy records).
 */
export function getCurrencySymbol(currency?: string | null): string {
  const raw = (currency || '').trim().toUpperCase();
  if (!raw || raw === 'CDF' || raw === 'FC') return 'FC';
  if (raw === 'USD') return '$';
  if (raw === 'EUR') return '€';

  const found = SUPPORTED_CURRENCIES.find((c) => c.code.toUpperCase() === raw);
  if (found) return found.symbol;
  return currency?.trim() || 'FC';
}

/**
 * Formats an exact numeric price with its published currency symbol without
 * any forced CDF<->USD conversion so $5 stays 5 $ and 5000 FC stays 5 000 FC.
 */
export function formatExactPrice(price: number | string | undefined | null, currency?: string | null): string {
  const num = Number(price ?? 0);
  const safeNum = Number.isFinite(num) ? num : 0;
  const formattedNumber = Number.isInteger(safeNum)
    ? safeNum.toLocaleString('fr-FR')
    : safeNum.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = getCurrencySymbol(currency);
  return `${formattedNumber} ${symbol}`;
}
