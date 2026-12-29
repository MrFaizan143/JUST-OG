import React, { useState, useMemo, useEffect } from 'react';
import { Check, Lock, X } from 'lucide-react';
import {
  calculateInvoiceTotals,
  calculateTimeCharge,
  generateCustomerToken,
  normalizePhone,
  validateAndBuildPayment,
} from '../domain/billing';
import { formatMoney } from '../domain/brand';
import { evaluateCampaignProgress, resolveMembershipDiscount } from '../domain/offers';
import { getElapsedMinutes, getSessionGroupTotals } from '../domain/stations';
import type {
  Asset,
  BrandingConfig,
  CampaignOffer,
  Customer,
  MembershipTier,
  PaymentMode,
  Station,
  TransactionRecord,
} from '../domain/types';
import { PastelProgressBar } from './MicroCharts';

export interface CheckoutCompletionPayload {
  stationId: string;
  customerName: string;
  customerPhone: string;
  customerToken: string;
  matchedCustomerId: string | null;
  discountPercent: number;
  discountReason: string;
  rewardMinutesApplied: number;
  compMinutesApplied?: number;
  damageFee?: number;
  damageNote?: string;
  paymentMode: PaymentMode;
  cashInput: number;
  upiInput: number;
  udhaarInput: number;
  prepaidInput?: number;
  utrRef: string;
  rawMinutes: number;
  billableMinutes: number;
  gamingSubtotal: number;
  stockSubtotal: number;
  cogsTotal: number;
  discountAmount: number;
  gstAmount: number;
  grandTotal: number;
  overrideAuditReason?: string;
  selectedControllerIds?: string[];
  controllerLineItems?: { label: string; minutes: number; charge: number; hourlyRate: number; tag: string }[];
}

interface CheckoutDrawerProps {
  station: Station | null;
  assets?: Asset[];
  selectedControllerIds?: string[];
  branding: BrandingConfig;
  customers: Customer[];
  memberships: MembershipTier[];
  activeCampaign: CampaignOffer | null;
  isOwnerMode: boolean;
  onClose: () => void;
  onComplete: (payload: CheckoutCompletionPayload) => TransactionRecord | null;
  onRequireOwner: (actionLabel: string, cb: (reason: string) => void) => void;
}

export const CheckoutDrawer: React.FC<CheckoutDrawerProps> = ({
  station,
  assets = [],
  selectedControllerIds,
  branding,
  customers,
  memberships,
  activeCampaign,
  isOwnerMode,
  onClose,
  onComplete,
  onRequireOwner,
}) => {
  const session = station?.activeSession ?? null;
  const isPartialCtrlCheckout = Boolean(selectedControllerIds && selectedControllerIds.length > 0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [cashSplit, setCashSplit] = useState(0);
  const [upiSplit, setUpiSplit] = useState(0);
  const [udhaarSplit, setUdhaarSplit] = useState(0);
  const [prepaidSplit, setPrepaidSplit] = useState(0);
  const [utrRef, setUtrRef] = useState('');
  const [customDiscount, setCustomDiscount] = useState(0);
  const [applyRewardMinutes, setApplyRewardMinutes] = useState(true);
  const [frozenMinutes, setFrozenMinutes] = useState(0);
  const [error, setError] = useState('');
  const [completing, setCompleting] = useState(false);
  const completingRef = React.useRef(false);
  const completeTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (completeTimerRef.current) window.clearTimeout(completeTimerRef.current);
      completingRef.current = false;
    };
  }, []);

  // Freeze billed minutes strictly when opening checkout for a specific session ID
  useEffect(() => {
    if (station?.activeSession) {
      setName(station.activeSession.customerName);
      setPhone(station.activeSession.customerPhone);
      setPaymentMode('Cash');
      setUdhaarSplit(0);
      setPrepaidSplit(0);
      setUtrRef('');
      setCustomDiscount(0);
      setApplyRewardMinutes(true);
      setFrozenMinutes(Math.round(getElapsedMinutes(station.activeSession)));
      setError('');
      setCompleting(false);
      completingRef.current = false;
    }
  }, [station?.id, station?.activeSession?.id]);

  const token = useMemo(() => generateCustomerToken(phone), [phone]);
  const normalizedPhone = normalizePhone(phone);

  const matchedCustomer = useMemo(() => {
    const rawDigits = phone.replace(/\D/g, '');
    if (normalizedPhone.length >= 10) {
      const exact = customers.find((c) => normalizePhone(c.phone) === normalizedPhone);
      if (exact) return exact;
    }
    if (rawDigits.length >= 4) {
      return customers.find((c) => c.phone.replace(/\D/g, '').endsWith(rawDigits.slice(-4))) ?? null;
    }
    return null;
  }, [customers, normalizedPhone, phone]);

  useEffect(() => {
    if (matchedCustomer && !name.trim()) {
      setName(matchedCustomer.name);
    }
  }, [matchedCustomer]);

  const membershipInfo = useMemo(
    () => resolveMembershipDiscount(matchedCustomer, memberships),
    [matchedCustomer, memberships]
  );

  const rawMinutes = session ? frozenMinutes : 0;
  const compMinutes = Math.max(0, Math.round(session?.compMinutes ?? 0));
  const compApplied = Math.min(compMinutes, rawMinutes);
  const remainingAfterComp = Math.max(0, rawMinutes - compApplied);
  const availableReward = matchedCustomer?.freeRewardMinutes ?? 0;
  const rewardApplied = applyRewardMinutes ? Math.min(availableReward, remainingAfterComp) : 0;
  const damageFee = Math.max(0, Math.round(session?.damageFee ?? 0));
  const damageNote = session?.damageNote ?? '';

  const poolTotals = useMemo(() => {
    if (!session) return null;
    const t = getSessionGroupTotals({
      session,
      assets,
      now: Date.now(),
      billingMode: branding.billingMode,
      roundingRule: branding.roundingRule,
      graceMinutes: branding.graceMinutes,
      minCharge: branding.minCharge,
      compMinutes: compApplied + rewardApplied,
    });
    if (!t.isControllerPoolBilling) return null;
    return t;
  }, [session, assets, branding, compApplied, rewardApplied, frozenMinutes]);

  const poolEntriesForCheckout = useMemo(() => {
    if (!poolTotals) return [];
    if (isPartialCtrlCheckout) {
      return poolTotals.entries.filter((e) => selectedControllerIds!.includes(e.assetId));
    }
    return poolTotals.entries;
  }, [poolTotals, isPartialCtrlCheckout, selectedControllerIds]);

  const poolGamingCharge = useMemo(() => {
    if (!poolTotals) return 0;
    if (isPartialCtrlCheckout) {
      return poolEntriesForCheckout.reduce((sum, e) => sum + e.liveCharge, 0);
    }
    return poolTotals.gamingSubtotal;
  }, [poolTotals, isPartialCtrlCheckout, poolEntriesForCheckout]);

  const timeCalc = useMemo(() => {
    if (!session) {
      return { rawMinutes: 0, billableMinutes: 0, gamingCharge: 0, appliedHourlyRate: 0, rateLabel: '' };
    }
    if (poolTotals) {
      const totalMins = poolEntriesForCheckout.reduce((sum, e) => sum + e.liveMinutes, 0);
      return {
        rawMinutes: totalMins,
        billableMinutes: totalMins,
        gamingCharge: poolGamingCharge,
        appliedHourlyRate: session.hourlyRateSnapshot,
        rateLabel: 'Per-Controller Pool',
      };
    }
    return calculateTimeCharge({
      rawMinutes,
      hourlyRate: session.hourlyRateSnapshot,
      billingMode: branding.billingMode,
      roundingRule: branding.roundingRule,
      minCharge: branding.minCharge,
      graceMinutes: branding.graceMinutes,
      rewardMinutesApplied: compApplied + rewardApplied,
    });
  }, [session, poolTotals, poolEntriesForCheckout, poolGamingCharge, rawMinutes, branding, compApplied, rewardApplied]);

  const effectiveDiscount = Math.max(membershipInfo.discountPercent, customDiscount);
  const discountReason =
    customDiscount > membershipInfo.discountPercent
      ? `Manual override (${customDiscount}%)`
      : membershipInfo.tier
        ? `${membershipInfo.tier.name} (${membershipInfo.discountPercent}%)`
        : '';

  const partialSettled = poolTotals ? 0 : Math.max(0, Math.round(session?.partialSettledAmount ?? 0));
  const netGamingSubtotal = Math.max(0, timeCalc.gamingCharge - partialSettled);
  const cartForCheckout = isPartialCtrlCheckout ? [] : (session?.cart ?? []);
  const damageForCheckout = isPartialCtrlCheckout ? 0 : damageFee;

  const totals = useMemo(() => {
    if (!session) {
      return { gamingSubtotal: 0, stockSubtotal: 0, damageFee: 0, cogsTotal: 0, grossSubtotal: 0, discountAmount: 0, taxableAmount: 0, gstAmount: 0, grandTotal: 0 };
    }
    return calculateInvoiceTotals({
      gamingSubtotal: netGamingSubtotal,
      cart: cartForCheckout,
      damageFee: damageForCheckout,
      discountPercent: effectiveDiscount,
      gstEnabled: branding.gstEnabled,
      gstPercent: branding.gstPercent,
    });
  }, [session, netGamingSubtotal, cartForCheckout, damageForCheckout, effectiveDiscount, branding]);

  const maxPrepaidWalletValue =
    session && (matchedCustomer?.prepaidMinutes ?? 0) > 0 && session.hourlyRateSnapshot > 0
      ? Math.round(((matchedCustomer?.prepaidMinutes ?? 0) / 60) * session.hourlyRateSnapshot)
      : 0;

  useEffect(() => {
    if (paymentMode === 'Split') {
      const half = Math.floor(totals.grandTotal / 2);
      setCashSplit(half);
      setUpiSplit(totals.grandTotal - half);
      setUdhaarSplit(0);
      setPrepaidSplit(0);
    }
  }, [paymentMode, totals.grandTotal]);

  const campaignPreview = useMemo(() => {
    if (!activeCampaign || !activeCampaign.active) return null;
    return evaluateCampaignProgress(
      matchedCustomer ?? { campaignProgressMinutes: 0, freeRewardMinutes: 0 },
      rawMinutes,
      activeCampaign
    );
  }, [matchedCustomer, rawMinutes, activeCampaign]);

  if (!station || !session) return null;

  const c = branding.currency;
  const needsPinForDiscount =
    customDiscount > branding.staffMaxDiscountPercent && !isOwnerMode;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (
      (paymentMode === 'Udhaar' || (paymentMode === 'Split' && udhaarSplit > 0)) &&
      (!name.trim() || (normalizedPhone.length < 10 && !matchedCustomer))
    ) {
      setError('Customer name and 10-digit phone number are required whenever Udhaar credit is included.');
      return;
    }

    const payCheck = validateAndBuildPayment({
      mode: paymentMode,
      grandTotal: totals.grandTotal,
      cashInput: cashSplit,
      upiInput: upiSplit,
      udhaarInput: udhaarSplit,
      prepaidInput: prepaidSplit,
      utrRef,
      availablePrepaidMinutes: matchedCustomer?.prepaidMinutes ?? 0,
      hourlyRate: session.hourlyRateSnapshot,
      billableMinutes: timeCalc.billableMinutes,
    });

    if (!payCheck.ok) {
      setError(payCheck.error ?? 'Check payment split values.');
      return;
    }

    const finalize = (overrideAuditReason?: string) => {
      if (completingRef.current) return;
      completingRef.current = true;
      setCompleting(true);
      const effectivePhone = normalizedPhone.length >= 10
        ? normalizedPhone
        : matchedCustomer
          ? normalizePhone(matchedCustomer.phone)
          : normalizedPhone;
      const effectiveToken = effectivePhone ? generateCustomerToken(effectivePhone) : token;
      completeTimerRef.current = window.setTimeout(() => {
        onComplete({
          stationId: station.id,
          customerName: name.trim() || matchedCustomer?.name || 'Walk-in',
          customerPhone: effectivePhone,
          customerToken: effectiveToken,
          matchedCustomerId: matchedCustomer?.id ?? null,
          discountPercent: effectiveDiscount,
          discountReason,
          rewardMinutesApplied: rewardApplied,
          compMinutesApplied: compApplied,
          damageFee,
          damageNote,
          paymentMode,
          cashInput: cashSplit,
          upiInput: upiSplit,
          udhaarInput: udhaarSplit,
          prepaidInput: prepaidSplit,
          utrRef,
          rawMinutes,
          billableMinutes: timeCalc.billableMinutes,
          gamingSubtotal: totals.gamingSubtotal,
          stockSubtotal: totals.stockSubtotal,
          cogsTotal: totals.cogsTotal,
          discountAmount: totals.discountAmount,
          gstAmount: totals.gstAmount,
          grandTotal: totals.grandTotal,
          overrideAuditReason,
          selectedControllerIds: isPartialCtrlCheckout ? selectedControllerIds : undefined,
          controllerLineItems: poolTotals
            ? poolEntriesForCheckout.map((e) => ({
                label: `${e.tag}${e.playerName ? ` (${e.playerName})` : ''} (${e.liveMinutes}m @ ${formatMoney(e.hourlyRateSnapshot, c)}/hr)`,
                minutes: e.liveMinutes,
                charge: e.liveCharge,
                hourlyRate: e.hourlyRateSnapshot,
                tag: e.tag,
              }))
            : undefined,
        });
        completingRef.current = false;
        setCompleting(false);
      }, 260);
    };

    if (needsPinForDiscount) {
      onRequireOwner(`Approve ${customDiscount}% discount`, (reason) => finalize(reason));
      return;
    }

    finalize(
      customDiscount > branding.staffMaxDiscountPercent
        ? `Owner applied ${customDiscount}% discount`
        : undefined
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/38 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Checkout ${station.name}`}
      onClick={onClose}
    >
      <div
        className="drawer-enter glass-sheet w-full sm:max-w-lg max-h-[92dvh] sm:max-h-none sm:h-full rounded-t-[24px] sm:rounded-none sm:rounded-l-[24px] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-2.5 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-9 h-1 rounded-full bg-ink/15" />
        </div>

        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-ink">Checkout · {station.name}</h2>
            <p className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
              {rawMinutes}m played · {timeCalc.billableMinutes}m billed ({branding.billingMode})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="press-tactile w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.7} />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 3 Fast Customer Identity Fields */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-ink-muted">Customer Identity</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="co-name" className="block text-xs text-ink-subtle mb-1">
                  Name
                </label>
                <input
                  id="co-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Player name"
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                />
              </div>
              <div>
                <label htmlFor="co-phone" className="block text-xs text-ink-subtle mb-1">
                  Phone Number
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono tabular-nums text-ink focus:outline-none focus:border-hairline-strong"
                />
              </div>
            </div>
            <div className="glass-well flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
              <span className="text-ink-muted">Unique Token ID</span>
              <span className="font-mono font-semibold text-ink tabular-nums">
                {matchedCustomer ? matchedCustomer.token : (token || 'Enter last 4 digits')}
              </span>
            </div>
            {matchedCustomer && (
              <div className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
                <span className="badge-running px-2 py-0.5 rounded-full text-[11px] font-medium">
                  Repeat Player · {matchedCustomer.visits} visits
                </span>
                {membershipInfo.tier && (
                  <span className="badge-available px-2 py-0.5 rounded-full text-[11px] font-medium">
                    {membershipInfo.tier.name} ({membershipInfo.discountPercent}% off)
                  </span>
                )}
                {matchedCustomer.prepaidMinutes > 0 && (
                  <span className="font-mono tabular-nums text-ink">
                    {matchedCustomer.prepaidMinutes}m prepaid
                  </span>
                )}
                {matchedCustomer.udhaarBalance > 0 && (
                  <span className="badge-paused px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums">
                    Due {formatMoney(matchedCustomer.udhaarBalance, c)}
                  </span>
                )}
              </div>
            )}
            {campaignPreview && (
              <div className="glass-well p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted truncate">{campaignPreview.campaignName}</span>
                  <span className="font-mono tabular-nums font-semibold text-ink">
                    {campaignPreview.progressPercent}%
                  </span>
                </div>
                <PastelProgressBar percent={campaignPreview.progressPercent} tone="lavender" />
                {campaignPreview.unlockedRewardsCount > 0 && (
                  <p className="text-ok font-medium">
                    Unlocks +{campaignPreview.unlockedMinutesTotal}m free bonus!
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Line Items & Exact Breakdown inside Concentric Glass Well */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-ink-muted">Bill Breakdown</h3>
            <div className="glass-well p-4 space-y-3">
              <div className="space-y-2 text-sm">
                {poolTotals && poolEntriesForCheckout.length > 0 ? (
                  poolEntriesForCheckout.map((entry) => (
                    <div key={entry.assetId} className="flex justify-between gap-3">
                      <span className="text-ink">
                        <span className="font-mono font-semibold">{entry.tag}</span>
                        {entry.playerName ? ` · ${entry.playerName}` : ''}{' '}
                        <span className="text-xs text-ink-subtle font-mono tabular-nums">
                          ({entry.liveMinutes}m @ {formatMoney(entry.hourlyRateSnapshot, c)}/hr{entry.status === 'frozen' ? ' · frozen' : ''})
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-medium text-ink shrink-0">
                        {formatMoney(entry.liveCharge, c)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between gap-3">
                    <span className="text-ink">
                      {station.name}{' '}
                      <span className="text-xs text-ink-subtle font-mono tabular-nums">
                        ({timeCalc.billableMinutes}m @ {formatMoney(session.hourlyRateSnapshot, c)}/hr)
                      </span>
                    </span>
                    <span className="font-mono tabular-nums font-medium text-ink shrink-0">
                      {formatMoney(timeCalc.gamingCharge, c)}
                    </span>
                  </div>
                )}
                {compApplied > 0 && (
                  <div className="flex justify-between gap-3 text-ok text-xs">
                    <span>Comp / free minutes</span>
                    <span className="font-mono tabular-nums shrink-0">-{compApplied}m</span>
                  </div>
                )}
                {partialSettled > 0 && (
                  <div className="flex justify-between gap-3 text-ok text-xs">
                    <span>Already paid (early leaving player{session.partialSettledPlayers && session.partialSettledPlayers > 1 ? 's' : ''})</span>
                    <span className="font-mono tabular-nums shrink-0">
                      -{formatMoney(partialSettled, c)}
                    </span>
                  </div>
                )}
                {damageForCheckout > 0 && (
                  <div className="flex justify-between gap-3 text-danger text-xs">
                    <span>Damage / breakage{damageNote ? ` · ${damageNote}` : ''}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      +{formatMoney(damageForCheckout, c)}
                    </span>
                  </div>
                )}
                {cartForCheckout.map((item) => (
                  <div key={item.skuId} className="flex justify-between gap-3 text-ink-muted">
                    <span>
                      {item.name} ×{item.qty}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatMoney(item.qty * item.unitSellPrice, c)}
                    </span>
                  </div>
                ))}
              </div>

              {availableReward > 0 && (
                <label className="flex items-center justify-between pt-2 border-t border-hairline text-xs text-ok cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={applyRewardMinutes}
                      onChange={(e) => setApplyRewardMinutes(e.target.checked)}
                    />
                    Apply free reward time ({availableReward}m)
                  </span>
                  <span className="font-mono tabular-nums font-medium">-{rewardApplied}m</span>
                </label>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-hairline">
                <label
                  htmlFor="co-discount"
                  className="text-xs text-ink-muted flex items-center gap-1.5"
                >
                  Custom Discount %
                  {needsPinForDiscount && <Lock className="w-3 h-3 text-warn" strokeWidth={1.7} />}
                </label>
                <input
                  id="co-discount"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={customDiscount}
                  onChange={(e) =>
                    setCustomDiscount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                  }
                  className="w-20 rounded-full border border-hairline bg-surface-subtle px-3 py-1.5 text-center text-xs font-mono tabular-nums text-ink"
                />
              </div>

              <div className="border-t border-hairline pt-3 space-y-1.5 text-xs">
                {totals.discountAmount > 0 && (
                  <div className="flex justify-between text-ink-muted">
                    <span>Discount · {discountReason}</span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(totals.discountAmount, c)}
                    </span>
                  </div>
                )}
                {branding.gstEnabled && (
                  <div className="flex justify-between text-ink-muted">
                    <span>GST ({branding.gstPercent}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.gstAmount, c)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-semibold text-ink pt-1">
                  <span>Total Due</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.grandTotal, c)}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Payment Modes */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-ink-muted">Payment Mode</h3>
            <div className="grid grid-cols-3 gap-2">
              {(['Cash', 'UPI', 'Card', 'Split', 'Prepaid', 'Udhaar'] as PaymentMode[]).map(
                (mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={`press-tactile h-11 sm:h-9 px-3 rounded-full border text-xs font-medium cursor-pointer whitespace-nowrap ${
                      paymentMode === mode
                        ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent shadow-xs'
                        : 'border-hairline bg-surface-subtle text-ink-muted hover:text-ink hover:border-hairline-strong'
                    }`}
                  >
                    {mode}
                  </button>
                )
              )}
            </div>

            {paymentMode === 'UPI' && (
              <div>
                <label htmlFor="co-utr" className="block text-xs text-ink-subtle mb-1">
                  Manual UTR / Reference Note
                </label>
                <input
                  id="co-utr"
                  type="text"
                  value={utrRef}
                  onChange={(e) => setUtrRef(e.target.value)}
                  placeholder="Optional last 4–12 digits"
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono text-ink"
                />
              </div>
            )}

            {paymentMode === 'Split' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label htmlFor="co-split-cash" className="block text-xs text-ink-subtle mb-1">
                      Cash ({c})
                    </label>
                    <input
                      id="co-split-cash"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={cashSplit}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setCashSplit(val);
                        setUpiSplit(Math.max(0, totals.grandTotal - val - udhaarSplit - prepaidSplit));
                      }}
                      className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-sm font-mono tabular-nums text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-split-upi" className="block text-xs text-ink-subtle mb-1">
                      UPI ({c})
                    </label>
                    <input
                      id="co-split-upi"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={upiSplit}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setUpiSplit(val);
                      }}
                      className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-sm font-mono tabular-nums text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-split-udhaar" className="block text-xs text-ink-subtle mb-1">
                      Udhaar ({c})
                    </label>
                    <input
                      id="co-split-udhaar"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={udhaarSplit}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setUdhaarSplit(val);
                      }}
                      className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-sm font-mono tabular-nums text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-split-prepaid" className="block text-xs text-ink-subtle mb-1 truncate">
                      Wallet {maxPrepaidWalletValue > 0 ? `(≤${maxPrepaidWalletValue})` : `(${c})`}
                    </label>
                    <input
                      id="co-split-prepaid"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={maxPrepaidWalletValue}
                      disabled={maxPrepaidWalletValue <= 0}
                      value={prepaidSplit}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(maxPrepaidWalletValue, Number(e.target.value) || 0));
                        setPrepaidSplit(val);
                      }}
                      className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-sm font-mono tabular-nums text-ink disabled:opacity-45"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums px-1">
                  <span className="text-ink-subtle">
                    Entered {formatMoney(cashSplit + upiSplit + udhaarSplit + prepaidSplit, c)} / {formatMoney(totals.grandTotal, c)}
                  </span>
                  {cashSplit + upiSplit + udhaarSplit + prepaidSplit !== totals.grandTotal ? (
                    <span className="text-danger font-medium">
                      Diff {formatMoney(totals.grandTotal - (cashSplit + upiSplit + udhaarSplit + prepaidSplit), c)}
                    </span>
                  ) : (
                    <span className="text-ok font-medium">Balanced</span>
                  )}
                </div>
                {upiSplit > 0 && (
                  <input
                    type="text"
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="Optional UPI UTR note"
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 text-xs font-mono text-ink"
                  />
                )}
              </div>
            )}

            {paymentMode === 'Prepaid' && (
              <p className="text-xs text-ink-muted glass-well p-3">
                {(matchedCustomer?.prepaidMinutes ?? 0) > 0
                  ? `Deducts from customer prepaid hour pack (${matchedCustomer?.prepaidMinutes ?? 0}m available). Any remaining snack or balance amount is recorded as Cash.`
                  : 'No prepaid balance found for this player — full total will be recorded as Cash.'}
              </p>
            )}

            {paymentMode === 'Udhaar' && (
              <p className="text-xs badge-paused rounded-[12px] p-3">
                Full balance of{' '}
                <span className="font-mono tabular-nums font-semibold">
                  {formatMoney(totals.grandTotal, c)}
                </span>{' '}
                will be added to the customer&apos;s Udhaar credit ledger.
              </p>
            )}
          </section>

          {error && (
            <p className="text-xs badge-danger rounded-[12px] px-3 py-2 font-medium" role="alert">
              {error}
            </p>
          )}
        </form>

        <div className="p-4 sm:p-5 border-t border-hairline shrink-0 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] text-ink-subtle font-medium">Payable Total</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-ink leading-tight">
              {formatMoney(totals.grandTotal, c)}
            </div>
          </div>
          <button
            type="button"
            disabled={completing}
            onClick={handleConfirm}
            className={`press-tactile inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full text-sm font-semibold cursor-pointer whitespace-nowrap shadow-sm transition-colors ${
              completing
                ? 'bg-[#2E9B6E] text-white'
                : 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] hover:opacity-92'
            }`}
          >
            <Check
              className={`w-4 h-4 ${completing ? 'check-morph' : ''}`}
              strokeWidth={2.4}
            />
            {completing
              ? 'Receipt Printing…'
              : needsPinForDiscount
                ? 'Approve & Checkout'
                : 'Complete Checkout'}
          </button>
        </div>
      </div>
    </div>
  );
};
