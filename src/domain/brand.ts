export const BRAND_DISPLAY = 'JUSTメOG';
export const BRAND_THERMAL_FALLBACK = 'JUST×OG';
export const BRAND_ASCII_FALLBACK = 'JUST-OG';

export function todayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns safe brand header for thermal printers or plain text exports.
 * Thermal ESC/POS printers often drop katakana glyphs like メ, so we fall back cleanly.
 */
export function getSafeReceiptBrand(asciiOnly = false): string {
  return asciiOnly ? BRAND_ASCII_FALLBACK : BRAND_THERMAL_FALLBACK;
}

export function formatSafeLoungeName(name: string, asciiOnly = false): string {
  const replacement = asciiOnly ? '-' : '×';
  return name.replace(/メ/g, replacement).trim();
}

export function formatThermalHeader(loungeName: string, asciiOnly = false): string {
  const safeName = formatSafeLoungeName(loungeName, asciiOnly);
  const safeBrand = getSafeReceiptBrand(asciiOnly);
  if (safeName.toUpperCase().startsWith(safeBrand.toUpperCase()) || safeName.toUpperCase().startsWith('JUST×OG') || safeName.toUpperCase().startsWith('JUST-OG')) {
    return safeName;
  }
  return `${safeBrand} · ${safeName}`;
}

export function getBackupFilename(date = new Date()): string {
  return `justog-backup-${todayIsoDate(date)}.json`;
}

export function getZReportFilename(dateStr?: string): string {
  const d = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : todayIsoDate();
  return `justog-zreport-${d}.json`;
}

export function formatMoney(amount: number, currency = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe) || 0;
  const abs = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `-${currency}${abs}` : `${currency}${abs}`;
}

export function formatMoneyExact(amount: number, currency = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const normalized = safe || 0;
  const isWhole = Math.abs(normalized - Math.round(normalized)) < 0.005;
  if (isWhole) return formatMoney(normalized, currency);
  const abs = Math.abs(normalized).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return normalized < 0 ? `-${currency}${abs}` : `${currency}${abs}`;
}
