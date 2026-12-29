import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  Minus,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  X,
} from 'lucide-react';
import { formatMoney } from '../domain/brand';
import { compressImageToDataUrl, isSafeImageUrl } from '../domain/imageUtils';
import { calculateSetupPlan, SETUP_TIER_META } from '../domain/setupPlanner';
import type { RequirementBucket, SetupPlannerState, SetupTier } from '../domain/types';
import { HardwareGlyph, PastelProgressBar } from './MicroCharts';

interface SetupViewProps {
  planner: SetupPlannerState;
  currency: string;
  onChangePlanner: (next: SetupPlannerState) => void;
  onConvertToLive: (planner: SetupPlannerState) => void;
}

const PRESET_LABEL: Record<SetupTier, { short: string }> = {
  low: { short: 'Starter' },
  medium: { short: 'Pro Lounge' },
  high: { short: 'Flagship' },
};

const FILTER_OPTIONS: { id: 'All' | RequirementBucket; label: string }[] = [
  { id: 'All', label: 'All' },
  { id: 'Necessary', label: 'Necessary' },
  { id: 'Suggested', label: 'Suggested' },
  { id: 'Ignorable', label: 'Skip Now' },
];

export const SetupView: React.FC<SetupViewProps> = ({
  planner,
  currency,
  onChangePlanner,
  onConvertToLive,
}) => {
  const [bucketView, setBucketView] = useState<'All' | RequirementBucket>('All');
  const [converted, setConverted] = useState(false);
  const [showBurnTuning, setShowBurnTuning] = useState(false);
  const [photoItem, setPhotoItem] = useState<{ id: string; name: string } | null>(null);
  const [photoDraft, setPhotoDraft] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

  const calc = useMemo(() => calculateSetupPlan(planner), [planner]);

  const visibleLines = useMemo(
    () =>
      bucketView === 'All'
        ? calc.lines
        : calc.lines.filter((l) => l.item.bucket === bucketView),
    [calc.lines, bucketView]
  );

  const totalItemsInCart = useMemo(
    () => calc.lines.reduce((sum, l) => sum + (l.included ? l.qty : 0), 0),
    [calc.lines]
  );

  const dailyEstRevenue = Math.round(calc.projectedMonthlyRevenue / 30);
  const paybackProgress =
    calc.paybackMonths !== null
      ? Math.max(8, Math.min(100, Math.round((12 / Math.max(1, calc.paybackMonths)) * 65)))
      : 0;

  const handleQty = (itemId: string, bucket: RequirementBucket, nextQty: number) => {
    const cleanQty = Math.max(0, Math.min(30, Math.round(nextQty)));
    onChangePlanner({
      ...planner,
      includeSuggested:
        bucket === 'Suggested' && cleanQty > 0 ? true : planner.includeSuggested,
      includeIgnorable:
        bucket === 'Ignorable' && cleanQty > 0 ? true : planner.includeIgnorable,
      customQtyOverrides: {
        ...planner.customQtyOverrides,
        [itemId]: cleanQty,
      },
    });
  };

  const applyPreset = (tier: SetupTier) => {
    onChangePlanner({
      ...planner,
      selectedTier: tier,
      customQtyOverrides: {},
      includeSuggested: tier !== 'low',
      includeIgnorable: false,
      monthlyRent: tier === 'low' ? 22000 : tier === 'medium' ? 38000 : 72000,
      monthlyElectricity: tier === 'low' ? 9500 : tier === 'medium' ? 16000 : 28000,
      monthlyStaff: tier === 'low' ? 16000 : tier === 'medium' ? 28000 : 52000,
    });
  };

  const handleLaunch = () => {
    onConvertToLive(planner);
    setConverted(true);
    setTimeout(() => setConverted(false), 2600);
  };

  const handleSaveItemPhoto = (itemId: string, url: string | null) => {
    const nextOverrides = { ...(planner.customPhotoOverrides ?? {}) };
    if (url && isSafeImageUrl(url)) nextOverrides[itemId] = url;
    else delete nextOverrides[itemId];
    onChangePlanner({ ...planner, customPhotoOverrides: nextOverrides });
    setBrokenPhotos((prev) => ({ ...prev, [itemId]: false }));
  };

  return (
    <div className="space-y-5 reveal-rise pb-44 lg:pb-28">
      {/* Compact Visual Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink">Setup Store</h1>
          <p className="text-xs sm:text-sm text-ink-muted">
            Tap hardware to build your lounge cart and simulate payback live.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBurnTuning((s) => !s)}
          className="press-tactile self-start sm:self-auto inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.7} />
          Burn &amp; Costs
          {showBurnTuning ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Budget Tier Presets (Starter / Pro Lounge / Flagship) */}
      <section className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
        {(['low', 'medium', 'high'] as SetupTier[]).map((tier) => {
          const active = planner.selectedTier === tier;
          const preview = calculateSetupPlan({
            ...planner,
            selectedTier: tier,
            customQtyOverrides: {},
            includeSuggested: tier !== 'low',
            includeIgnorable: false,
          });
          return (
            <button
              key={tier}
              type="button"
              onClick={() => applyPreset(tier)}
              className={`press-tactile text-left rounded-[20px] p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 cursor-pointer ${
                active ? 'matte-black-card' : 'glass-card glass-card-hover'
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <div className="min-w-0">
                  <div className={`text-xs sm:text-base font-semibold truncate ${active ? 'text-white' : 'text-ink'}`}>
                    {PRESET_LABEL[tier].short}
                  </div>
                  <div className={`text-[10px] sm:text-xs mt-0.5 whitespace-nowrap ${active ? 'text-white/65' : 'text-ink-subtle'}`}>
                    {preview.stationCount} seats
                  </div>
                </div>
                <span
                  className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums shrink-0 ${
                    active ? 'bg-white/14 text-white/90' : 'badge-available'
                  }`}
                >
                  {SETUP_TIER_META[tier].label}
                </span>
              </div>
              <div
                className={`rounded-[10px] px-2 py-1.5 sm:px-3 sm:py-2 flex items-baseline justify-between gap-1 ${
                  active ? 'bg-white/[0.08] border border-white/10' : 'glass-well'
                }`}
              >
                <span className={`hidden sm:inline text-[10px] ${active ? 'text-white/55' : 'text-ink-subtle'}`}>
                  Est. CapEx
                </span>
                <span
                  className={`font-mono tabular-nums text-[11px] sm:text-base font-semibold whitespace-nowrap ${
                    active ? 'text-white' : 'text-ink'
                  }`}
                >
                  {formatMoney(preview.totalCapex, currency)}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Collapsible Monthly Burn & Cash Buffer Panel */}
      {showBurnTuning && (
        <section className="glass-card rounded-[20px] p-4 sm:p-5 space-y-3 reveal-rise">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-ink-muted">
              Monthly Burn · <span className="font-mono tabular-nums text-ink">{formatMoney(calc.monthlyBurn, currency)}/mo</span>
            </h2>
            <span className="text-[11px] text-ink-subtle font-mono tabular-nums">
              Cash Buffer {formatMoney(calc.recommendedCashBuffer, currency)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <label className="space-y-1 text-ink-muted">
              <span>Rent ({currency})</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={planner.monthlyRent}
                onChange={(e) => onChangePlanner({ ...planner, monthlyRent: Number(e.target.value) || 0 })}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink"
              />
            </label>
            <label className="space-y-1 text-ink-muted">
              <span>Power ({currency})</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={planner.monthlyElectricity}
                onChange={(e) => onChangePlanner({ ...planner, monthlyElectricity: Number(e.target.value) || 0 })}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink"
              />
            </label>
            <label className="space-y-1 text-ink-muted">
              <span>Staff ({currency})</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={planner.monthlyStaff}
                onChange={(e) => onChangePlanner({ ...planner, monthlyStaff: Number(e.target.value) || 0 })}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink"
              />
            </label>
            <label className="space-y-1 text-ink-muted">
              <span>Wi-Fi ({currency})</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={planner.monthlyWifi}
                onChange={(e) => onChangePlanner({ ...planner, monthlyWifi: Number(e.target.value) || 0 })}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink"
              />
            </label>
            <label className="space-y-1 text-ink-muted">
              <span>Snack Attach %</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={80}
                value={planner.snackAttachRatePercent}
                onChange={(e) => onChangePlanner({ ...planner, snackAttachRatePercent: Number(e.target.value) || 0 })}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink"
              />
            </label>
            <label className="space-y-1 text-ink-muted">
              <span>Buffer (mos)</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={12}
                value={planner.cashBufferMonths}
                onChange={(e) => onChangePlanner({ ...planner, cashBufferMonths: Number(e.target.value) || 0 })}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink"
              />
            </label>
          </div>
        </section>
      )}

      {/* Filter Pills + Live Cart Count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-0.5 p-1 rounded-[12px] glass-card overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Filter hardware bucket"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={bucketView === opt.id}
              onClick={() => setBucketView(opt.id)}
              className={`press-tactile px-3.5 py-2 sm:py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                bucketView === opt.id
                  ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <span className="glass-well px-3 py-1.5 rounded-full font-mono tabular-nums">
            <span className="font-semibold text-ink">{calc.stationCount}</span> seats ·{' '}
            <span className="font-semibold text-ink">{totalItemsInCart}</span> items
          </span>
        </div>
      </div>

      {/* Visual E-Commerce Hardware Store Grid (2-col mobile, 3-col desktop) */}
      <section className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {visibleLines.map((line) => {
          const isInCart = line.included && line.qty > 0;
          const badgeClass =
            line.item.bucket === 'Necessary'
              ? 'badge-running'
              : line.item.bucket === 'Suggested'
                ? 'badge-paused'
                : 'glass-well text-ink-subtle';
          const badgeLabel =
            line.item.bucket === 'Ignorable' ? 'Skip Now' : line.item.bucket;

          return (
            <article
              key={line.item.id}
              className={`glass-card glass-card-hover rounded-[20px] p-3.5 sm:p-4 flex flex-col justify-between gap-3 ${
                isInCart ? 'ring-1 ring-[#141518]/18 dark:ring-white/25' : ''
              }`}
            >
              {/* Top-left colored pill badge + optional station tag */}
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap ${badgeClass}`}>
                  {badgeLabel}
                </span>
                {line.item.stationKind && (
                  <span className="text-[10px] font-mono tabular-nums text-ink-subtle truncate">
                    ~{formatMoney(line.item.defaultHourlyRate ?? planner.avgHourlyRate, currency)}/h
                  </span>
                )}
              </div>

              {/* Clean minimalist SVG or custom photo showcase well */}
              <div className="glass-well rounded-[12px] h-24 sm:h-28 flex items-center justify-center relative overflow-hidden group">
                {(() => {
                  const customUrl = planner.customPhotoOverrides?.[line.item.id];
                  if (customUrl && isSafeImageUrl(customUrl) && !brokenPhotos[line.item.id]) {
                    return (
                      <img
                        src={customUrl}
                        alt={line.item.name}
                        className="w-full h-full object-cover"
                        onError={() =>
                          setBrokenPhotos((prev) => ({ ...prev, [line.item.id]: true }))
                        }
                      />
                    );
                  }
                  return <HardwareGlyph itemId={line.item.id} className="w-14 h-14 sm:w-16 sm:h-16" />;
                })()}
                <button
                  type="button"
                  onClick={() => {
                    setPhotoItem({ id: line.item.id, name: line.item.name });
                    setPhotoDraft(planner.customPhotoOverrides?.[line.item.id] ?? '');
                    setPhotoError('');
                  }}
                  aria-label={`Set photo for ${line.item.name}`}
                  title="Upload custom photo"
                  className="absolute bottom-1.5 left-1.5 w-6 h-6 rounded-full bg-white/85 dark:bg-black/60 border border-hairline flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer opacity-75 group-hover:opacity-100"
                >
                  <ImagePlus className="w-3 h-3" strokeWidth={1.8} />
                </button>
                {isInCart && (
                  <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-[10px] font-mono font-semibold flex items-center justify-center shadow-xs">
                    {line.qty}
                  </span>
                )}
              </div>

              {/* Compact low-text product title & spec */}
              <div className="space-y-0.5 min-w-0">
                <h2 className="text-xs sm:text-sm font-semibold text-ink leading-snug line-clamp-2">
                  {line.item.name}
                </h2>
                <p className="text-[10px] sm:text-xs text-ink-subtle truncate">
                  {line.item.category}
                </p>
              </div>

              {/* Unit price + One-tap Add / Stepper */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="min-w-0">
                  <div className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-ink leading-tight whitespace-nowrap">
                    {formatMoney(line.unitCost, currency)}
                  </div>
                  {isInCart && line.qty > 1 && (
                    <div className="font-mono tabular-nums text-[10px] text-ink-subtle whitespace-nowrap">
                      {formatMoney(line.lineTotal, currency)}
                    </div>
                  )}
                </div>

                {isInCart ? (
                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full border border-hairline bg-surface-subtle shrink-0">
                    <button
                      type="button"
                      onClick={() => handleQty(line.item.id, line.item.bucket, line.qty - 1)}
                      aria-label={`Remove one ${line.item.name}`}
                      className="w-7 h-7 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono tabular-nums text-[11px] font-semibold w-5 text-center text-ink">
                      {line.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQty(line.item.id, line.item.bucket, line.qty + 1)}
                      aria-label={`Add one more ${line.item.name}`}
                      className="w-7 h-7 sm:w-7 sm:h-7 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleQty(line.item.id, line.item.bucket, 1)}
                    aria-label={`Add ${line.item.name} to setup cart`}
                    className="press-tactile inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3 h-3" strokeWidth={2.2} />
                    Add
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Pinned Bottom Live Income & ROI Simulator Bar (portaled so backdrop-filter/transform never traps position:fixed) */}
      {totalItemsInCart > 0 && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed left-3 right-3 lg:left-1/2 lg:-translate-x-1/2 lg:w-[calc(min(100vw-40px,1440px)-32px)] bottom-[calc(76px+env(safe-area-inset-bottom,0px))] lg:bottom-5 z-20 glass-sheet rounded-[22px] p-3 sm:p-4 shadow-xl border border-hairline-strong"
          role="region"
          aria-label="Live Setup CapEx and ROI Simulator"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Cart CapEx + Live Projected Earnings */}
            <div className="flex items-center justify-between lg:justify-start gap-4 sm:gap-6">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" strokeWidth={1.8} />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] text-ink-subtle font-medium uppercase tracking-wider">
                    {totalItemsInCart} items · {calc.stationCount} seats
                  </div>
                  <div className="font-mono tabular-nums text-base sm:text-lg font-semibold text-ink leading-tight">
                    {formatMoney(calc.totalCapex, currency)}
                  </div>
                </div>
              </div>

              <div className="text-right lg:text-left">
                <div className="inline-flex items-center gap-1 text-[10px] text-ok font-medium">
                  <Sparkles className="w-3 h-3" />
                  Est. {formatMoney(dailyEstRevenue, currency)}/day
                </div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-semibold text-ink leading-tight">
                  {formatMoney(calc.projectedMonthlyRevenue, currency)}
                  <span className="text-[11px] font-normal text-ink-subtle">/mo</span>
                </div>
              </div>
            </div>

            {/* Interactive Daily Play Hours Slider + Hourly Rate Stepper */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 flex-1 lg:max-w-md">
              <div className="flex-1 min-w-[140px] space-y-1">
                <div className="flex items-center justify-between text-[10px] text-ink-muted">
                  <span>Daily Play Hours</span>
                  <span className="font-mono tabular-nums font-semibold text-ink">
                    {planner.avgDailyHoursPerStation}h/seat
                  </span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={14}
                  step={0.5}
                  aria-label="Expected daily play hours per station"
                  value={planner.avgDailyHoursPerStation}
                  onChange={(e) =>
                    onChangePlanner({
                      ...planner,
                      avgDailyHoursPerStation: Number(e.target.value),
                    })
                  }
                  className="w-full h-1.5 rounded-full accent-[#141518] dark:accent-white cursor-pointer"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-0.5 rounded-full glass-well shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onChangePlanner({
                      ...planner,
                      avgHourlyRate: Math.max(30, planner.avgHourlyRate - 10),
                    })
                  }
                  aria-label="Decrease hourly rate"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="px-1.5 text-[11px] font-mono tabular-nums font-semibold text-ink whitespace-nowrap">
                  {formatMoney(planner.avgHourlyRate, currency)}/h
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangePlanner({
                      ...planner,
                      avgHourlyRate: Math.min(300, planner.avgHourlyRate + 10),
                    })
                  }
                  aria-label="Increase hourly rate"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Payback Gauge + Launch Floor CTA */}
            <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
              <div className="w-28 sm:w-32 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-ink-subtle">Payback</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      calc.paybackMonths !== null ? 'text-ok' : 'text-danger'
                    }`}
                  >
                    {calc.paybackMonths !== null ? `~${calc.paybackMonths}m` : 'Adjust'}
                  </span>
                </div>
                <PastelProgressBar
                  percent={paybackProgress}
                  tone={calc.paybackMonths !== null && calc.paybackMonths <= 14 ? 'mint' : 'peach'}
                />
              </div>

              <button
                type="button"
                onClick={handleLaunch}
                className="press-tactile inline-flex items-center justify-center gap-1.5 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer whitespace-nowrap shadow-sm"
              >
                {converted ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                    Launched
                  </>
                ) : (
                  <>
                    Launch Floor
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Setup Item Custom Photo Modal */}
      {photoItem && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPhotoItem(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = photoDraft.trim();
              if (clean && !isSafeImageUrl(clean)) {
                setPhotoError('Use an https:// URL or upload an image file.');
                return;
              }
              handleSaveItemPhoto(photoItem.id, clean || null);
              setPhotoItem(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-ink truncate">Photo · {photoItem.name}</h3>
              <button
                type="button"
                onClick={() => setPhotoItem(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="glass-well rounded-[14px] h-32 flex items-center justify-center overflow-hidden">
              {photoDraft && isSafeImageUrl(photoDraft) ? (
                <img src={photoDraft} alt={photoItem.name} className="h-full w-full object-contain" />
              ) : (
                <HardwareGlyph itemId={photoItem.id} className="w-16 h-16" />
              )}
            </div>
            <input
              type="url"
              value={photoDraft}
              onChange={(e) => {
                setPhotoDraft(e.target.value);
                setPhotoError('');
              }}
              placeholder="Paste https:// image URL"
              className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 text-xs text-ink"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                Upload File
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPhotoError('');
                    const result = await compressImageToDataUrl(file);
                    if (!result.ok) {
                      setPhotoError(result.error);
                      return;
                    }
                    setPhotoDraft(result.dataUrl);
                  }}
                />
              </label>
              {photoDraft && (
                <button
                  type="button"
                  onClick={() => setPhotoDraft('')}
                  className="h-9 px-3 text-xs text-danger cursor-pointer"
                >
                  Reset Icon
                </button>
              )}
            </div>
            {photoError && <p className="text-[11px] text-danger">{photoError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPhotoItem(null)}
                className="h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-10 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                Save Photo
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
};
