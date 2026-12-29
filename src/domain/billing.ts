import { formatMoney, formatThermalHeader } from './brand';
import type {
  BillingMode,
  BrandingConfig,
  PaymentBreakdown,
  PaymentMode,
  RoundingRule,
  SessionCartItem,
  TransactionRecord,
} from './types';

export interface TimeChargeResult {
  rawMinutes: number;
  billableMinutes: number;
  gamingCharge: number;
  appliedHourlyRate: number;
  rateLabel: string;
}

const safeNum = (n: number | undefined | null): number =>
  typeof n === 'number' && Number.isFinite(n) ? n : 0;

function parseMinutesOfDay(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map((v) => Number(v) || 0);
  return h * 60 + m;
}

export function isTimeInWindow(nowMinutes: number, startHHMM: string, endHHMM: string): boolean {
  const start = parseMinutesOfDay(startHHMM);
  const end = parseMinutesOfDay(endHHMM);
  if (start === end) return false;
  if (start < end) return nowMinutes >= start && nowMinutes < end;
  // overnight wrap
  return nowMinutes >= start || nowMinutes < end;
}

export function resolveEffectiveHourlyRate(
  baseHourlyRate: number,
  config: Pick<
    BrandingConfig,
    | 'happyHourEnabled'
    | 'happyHourStart'
    | 'happyHourEnd'
    | 'happyHourDiscountPercent'
    | 'peakEnabled'
    | 'peakStart'
    | 'peakEnd'
    | 'peakMultiplier'
  >,
  atDate: Date = new Date()
): { effectiveRate: number; label: string } {
  const nowMinutes = atDate.getHours() * 60 + atDate.getMinutes();

  if (config.happyHourEnabled && isTimeInWindow(nowMinutes, config.happyHourStart, config.happyHourEnd)) {
    const discount = Math.min(80, Math.max(0, config.happyHourDiscountPercent));
    return {
      effectiveRate: Math.round(baseHourlyRate * (1 - discount / 100)),
      label: `Happy Hour (-${discount}%)`,
    };
  }

  if (config.peakEnabled && isTimeInWindow(nowMinutes, config.peakStart, config.peakEnd)) {
    const mult = Math.max(1, config.peakMultiplier);
    return {
      effectiveRate: Math.round(baseHourlyRate * mult),
      label: `Peak (${mult.toFixed(2)}×)`,
    };
  }

  return { effectiveRate: baseHourlyRate, label: 'Standard Rate' };
}

/**
 * Exact-minute pro-rata billing engine.
 * Default: exact mode, minCharge = 0 (e.g. 15m @ ₹50/hr = Math.round(12.5) = ₹13).
 * Optional slabs: 30-min slab or 1-hr slab, with grace minutes applied only to slab rounding.
 */
export function calculateTimeCharge(params: {
  rawMinutes: number;
  hourlyRate: number;
  billingMode: BillingMode;
  roundingRule?: RoundingRule;
  minCharge?: number;
  graceMinutes?: number;
  rewardMinutesApplied?: number;
  rateLabel?: string;
}): TimeChargeResult {
  const rawMinutes = Math.max(0, Math.floor(safeNum(params.rawMinutes)));
  const rewardMinutes = Math.max(0, Math.floor(safeNum(params.rewardMinutesApplied)));
  const netMinutes = Math.max(0, rawMinutes - rewardMinutes);
  const grace = Math.max(0, Math.floor(safeNum(params.graceMinutes)));
  const minCharge = Math.max(0, safeNum(params.minCharge));
  const rate = Math.max(0, safeNum(params.hourlyRate));
  const roundingRule: RoundingRule = params.roundingRule ?? 'exact';

  let billableMinutes = 0;

  if (netMinutes === 0) {
    billableMinutes = 0;
  } else if (params.billingMode === 'exact') {
    if (roundingRule === 'min5') {
      billableMinutes = Math.ceil(netMinutes / 5) * 5;
    } else {
      // Exact-minute pro-rata: never silently round up
      billableMinutes = netMinutes;
    }
  } else if (params.billingMode === 'slab30') {
    const slab = 30;
    const remainder = netMinutes % slab;
    if (remainder === 0) {
      billableMinutes = netMinutes;
    } else if (netMinutes > slab && remainder <= grace) {
      billableMinutes = netMinutes - remainder;
    } else {
      billableMinutes = Math.ceil(netMinutes / slab) * slab;
    }
  } else {
    // slab60
    const slab = 60;
    const remainder = netMinutes % slab;
    if (remainder === 0) {
      billableMinutes = netMinutes;
    } else if (netMinutes > slab && remainder <= grace) {
      billableMinutes = netMinutes - remainder;
    } else {
      billableMinutes = Math.ceil(netMinutes / slab) * slab;
    }
  }

  const rawCharge = (billableMinutes / 60) * rate;
  let roundedCharge = Math.round(safeNum(rawCharge)) || 0;
  if (roundingRule === 'rs10' && roundedCharge > 0) {
    roundedCharge = Math.ceil(roundedCharge / 10) * 10;
  }
  const gamingCharge = rawMinutes > 0 && netMinutes > 0 ? Math.max(minCharge, roundedCharge) : 0;

  return {
    rawMinutes,
    billableMinutes,
    gamingCharge: gamingCharge || 0,
    appliedHourlyRate: rate,
    rateLabel: params.rateLabel ?? 'Standard Rate',
  };
}

/**
 * Computes transparent preset preview based on controller count × per-controller hourly rate.
 */
export function estimatePresetBill(params: {
  minutes: number;
  controllerCount: number;
  hourlyRatePerController: number;
  roundingRule?: RoundingRule;
}): { minutes: number; controllerCount: number; rateTotal: number; estimatedTotal: number } {
  const minutes = Math.max(0, Math.round(safeNum(params.minutes)));
  const controllerCount = Math.max(1, Math.round(safeNum(params.controllerCount)));
  const unitRate = Math.max(0, safeNum(params.hourlyRatePerController));
  const rateTotal = Math.round(unitRate * controllerCount) || 0;
  if (minutes === 0 || rateTotal === 0) {
    return { minutes, controllerCount, rateTotal, estimatedTotal: 0 };
  }
  const billableMinutes =
    params.roundingRule === 'min5' ? Math.ceil(minutes / 5) * 5 : minutes;
  let total = Math.round((billableMinutes / 60) * rateTotal) || 0;
  if (params.roundingRule === 'rs10' && total > 0) {
    total = Math.ceil(total / 10) * 10;
  }
  return { minutes: billableMinutes, controllerCount, rateTotal, estimatedTotal: total };
}

export interface InvoiceTotals {
  gamingSubtotal: number;
  stockSubtotal: number;
  damageFee: number;
  cogsTotal: number;
  grossSubtotal: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
}

export function calculateInvoiceTotals(params: {
  gamingSubtotal: number;
  cart: SessionCartItem[];
  damageFee?: number;
  discountPercent: number;
  gstEnabled: boolean;
  gstPercent: number;
}): InvoiceTotals {
  const gamingSubtotal = Math.max(0, Math.round(safeNum(params.gamingSubtotal))) || 0;
  const damageFee = Math.max(0, Math.round(safeNum(params.damageFee))) || 0;
  const stockSubtotal = Math.max(
    0,
    Math.round(
      params.cart.reduce((sum, item) => sum + Math.max(0, safeNum(item.qty)) * Math.max(0, safeNum(item.unitSellPrice)), 0)
    )
  ) || 0;
  const cogsTotal = Math.max(
    0,
    Math.round(
      params.cart.reduce((sum, item) => sum + Math.max(0, safeNum(item.qty)) * Math.max(0, safeNum(item.unitCostPrice)), 0)
    )
  ) || 0;
  const grossSubtotal = gamingSubtotal + stockSubtotal + damageFee;
  const clampedDiscount = Math.min(100, Math.max(0, safeNum(params.discountPercent)));
  const discountAmount = Math.round(grossSubtotal * (clampedDiscount / 100)) || 0;
  const taxableAmount = Math.max(0, grossSubtotal - discountAmount);
  const gstPct = Math.max(0, Math.min(50, safeNum(params.gstPercent)));
  const gstAmount = params.gstEnabled
    ? Math.round(taxableAmount * (gstPct / 100)) || 0
    : 0;
  const grandTotal = (taxableAmount + gstAmount) || 0;

  return {
    gamingSubtotal,
    stockSubtotal,
    damageFee,
    cogsTotal,
    grossSubtotal,
    discountAmount,
    taxableAmount,
    gstAmount,
    grandTotal,
  };
}

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

/**
 * Generates a deterministic, human-readable Unique Customer ID / Token tied to the phone number.
 * Same phone number always produces the same token for repeat tracking, offers, and memberships.
 */
export function generateCustomerToken(phone: string): string {
  const digits = normalizePhone(phone);
  if (!digits) return '';
  let hash = 2166136261;
  for (let i = 0; i < digits.length; i++) {
    hash ^= digits.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = (Math.abs(hash) % 1296).toString(36).toUpperCase().padStart(2, '0');
  const tail = digits.slice(-4);
  return `JOG-${code}${tail}`;
}

export function validateAndBuildPayment(params: {
  mode: PaymentMode;
  grandTotal: number;
  cashInput: number;
  upiInput: number;
  udhaarInput?: number;
  prepaidInput?: number;
  utrRef: string;
  availablePrepaidMinutes: number;
  hourlyRate: number;
  billableMinutes: number;
}): { ok: boolean; error?: string; payment: PaymentBreakdown } {
  const total = Math.max(0, Math.round(safeNum(params.grandTotal))) || 0;
  const empty: PaymentBreakdown = {
    mode: params.mode,
    cashAmount: 0,
    upiAmount: 0,
    cardAmount: 0,
    prepaidMinutesUsed: 0,
    prepaidValue: 0,
    udhaarAmount: 0,
    utrRef: (params.utrRef ?? '').trim(),
  };

  if (params.mode === 'Cash') {
    return { ok: true, payment: { ...empty, cashAmount: total } };
  }
  if (params.mode === 'UPI') {
    return { ok: true, payment: { ...empty, upiAmount: total } };
  }
  if (params.mode === 'Card') {
    return { ok: true, payment: { ...empty, cardAmount: total } };
  }
  if (params.mode === 'Udhaar') {
    return { ok: true, payment: { ...empty, udhaarAmount: total } };
  }
  if (params.mode === 'Split') {
    const cash = Math.max(0, Math.round(safeNum(params.cashInput))) || 0;
    const upi = Math.max(0, Math.round(safeNum(params.upiInput))) || 0;
    const udhaar = Math.max(0, Math.round(safeNum(params.udhaarInput))) || 0;
    const prepaid = Math.max(0, Math.round(safeNum(params.prepaidInput))) || 0;
    const rate = Math.max(0, safeNum(params.hourlyRate));
    const maxPrepaidValue =
      rate > 0
        ? Math.round((Math.max(0, safeNum(params.availablePrepaidMinutes)) / 60) * rate) || 0
        : 0;
    const sum = cash + upi + udhaar + prepaid;
    const prepaidMins = prepaid > 0 && rate > 0 ? Math.ceil((prepaid / rate) * 60) : 0;

    if (prepaid > maxPrepaidValue) {
      return {
        ok: false,
        error: `Prepaid wallet balance covers up to ${maxPrepaidValue}.`,
        payment: {
          ...empty,
          cashAmount: cash,
          upiAmount: upi,
          udhaarAmount: udhaar,
          prepaidValue: prepaid,
          prepaidMinutesUsed: prepaidMins,
        },
      };
    }

    if (sum !== total) {
      return {
        ok: false,
        error: `Split total (${sum}) must equal invoice total (${total}).`,
        payment: {
          ...empty,
          cashAmount: cash,
          upiAmount: upi,
          udhaarAmount: udhaar,
          prepaidValue: prepaid,
          prepaidMinutesUsed: prepaidMins,
        },
      };
    }
    return {
      ok: true,
      payment: {
        ...empty,
        cashAmount: cash,
        upiAmount: upi,
        udhaarAmount: udhaar,
        prepaidValue: prepaid,
        prepaidMinutesUsed: prepaidMins,
      },
    };
  }

  // Prepaid Hour Pack mode: covers gaming minutes first; remainder settles via cash/UPI
  const usableMinutes = Math.min(
    Math.max(0, Math.round(safeNum(params.availablePrepaidMinutes))),
    Math.max(0, Math.round(safeNum(params.billableMinutes)))
  );
  const prepaidValue = Math.min(
    total,
    Math.round((usableMinutes / 60) * Math.max(0, safeNum(params.hourlyRate))) || 0
  );
  const remaining = Math.max(0, total - prepaidValue);
  return {
    ok: true,
    payment: {
      ...empty,
      prepaidMinutesUsed: usableMinutes,
      prepaidValue,
      cashAmount: remaining,
    },
  };
}

export function buildReceiptPlainText(tx: TransactionRecord, branding: BrandingConfig): string {
  const c = branding.currency;
  const lines: string[] = [];
  const rule = '--------------------------------';
  lines.push(formatThermalHeader(branding.loungeName, true));
  if (branding.cityAddress) lines.push(branding.cityAddress);
  lines.push(rule);
  lines.push(`Receipt: ${tx.receiptNo}`);
  lines.push(`Date:    ${new Date(tx.createdAt).toLocaleString('en-IN')}`);
  lines.push(`Station: ${tx.stationName}`);
  if (tx.customerName || tx.customerToken) {
    lines.push(`Player:  ${tx.customerName || 'Walk-in'} (${tx.customerToken || 'NO-TOKEN'})`);
  }
  lines.push(rule);
  for (const item of tx.items) {
    lines.push(`${item.label} x${item.qty}  ${formatMoney(item.total, c)}`);
  }
  lines.push(rule);
  if (tx.discountAmount > 0) {
    lines.push(`Discount (${tx.discountPercent}%): -${formatMoney(tx.discountAmount, c)}`);
  }
  if (tx.gstAmount > 0) {
    lines.push(`GST: ${formatMoney(tx.gstAmount, c)}`);
  }
  lines.push(`TOTAL: ${formatMoney(tx.grandTotal, c)}`);
  lines.push(`Paid via: ${tx.payment.mode}`);
  if (tx.payment.mode === 'Split') {
    const parts: string[] = [];
    if (tx.payment.cashAmount > 0) parts.push(`Cash ${formatMoney(tx.payment.cashAmount, c)}`);
    if (tx.payment.upiAmount > 0) parts.push(`UPI ${formatMoney(tx.payment.upiAmount, c)}`);
    if (tx.payment.prepaidValue > 0) parts.push(`Prepaid ${formatMoney(tx.payment.prepaidValue, c)}`);
    if (tx.payment.udhaarAmount > 0) parts.push(`Udhaar ${formatMoney(tx.payment.udhaarAmount, c)}`);
    lines.push(`  ${parts.length ? parts.join(' + ') : `Cash ${formatMoney(0, c)}`}`);
    if (tx.payment.utrRef) lines.push(`  UTR: ${tx.payment.utrRef}`);
  } else if (tx.payment.mode === 'UPI' && tx.payment.utrRef) {
    lines.push(`  UTR: ${tx.payment.utrRef}`);
  } else if (tx.payment.mode === 'Prepaid') {
    lines.push(`  Pack used: ${tx.payment.prepaidMinutesUsed}m (${formatMoney(tx.payment.prepaidValue, c)})`);
    if (tx.payment.cashAmount > 0) lines.push(`  Cash balance: ${formatMoney(tx.payment.cashAmount, c)}`);
  } else if (tx.payment.mode === 'Udhaar') {
    lines.push(`  Added to Udhaar ledger`);
  }
  if (tx.status === 'Voided') {
    lines.push(`** VOIDED: ${tx.voidReason} **`);
  }
  lines.push(rule);
  if (branding.receiptFooter) lines.push(branding.receiptFooter);
  return lines.join('\n');
}

export function buildWhatsAppShareUrl(tx: TransactionRecord, branding: BrandingConfig): string {
  const digits = normalizePhone(tx.customerPhone);
  const text = encodeURIComponent(buildReceiptPlainText(tx, branding));
  if (digits.length === 10) {
    return `https://wa.me/91${digits}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}
