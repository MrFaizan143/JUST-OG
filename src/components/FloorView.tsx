import React, { useState, useMemo } from 'react';
import {
  Play,
  Pause,
  Plus,
  Minus,
  ArrowLeftRight,
  Clock,
  ReceiptText,
  X,
  Check,
  SlidersHorizontal,
  ArrowUpRight,
  Ban,
  MoveRight,
  UserMinus,
  Zap,
  ZapOff,
  BatteryWarning,
  Gift,
  ShieldAlert,
} from 'lucide-react';
import { calculateTimeCharge, estimatePresetBill, generateCustomerToken } from '../domain/billing';
import { formatMoney, todayIsoDate } from '../domain/brand';
import {
  formatTimerHMS,
  getControllerPoolStats,
  getElapsedMs,
  getRemainingMs,
  getSessionGroupTotals,
} from '../domain/stations';
import type {
  Asset,
  BrandingConfig,
  Customer,
  SessionMode,
  Station,
  StockItem,
  TransactionRecord,
} from '../domain/types';
import {
  DashedProgressTicks,
  DotMatrixGrid,
  HeroDottedCurve,
  LiveProgressTrack,
  LiveTimerRing,
  MiniBarSparkline,
} from './MicroCharts';

interface FloorViewProps {
  stations: Station[];
  assets: Asset[];
  stock: StockItem[];
  transactions: TransactionRecord[];
  customers: Customer[];
  branding: BrandingConfig;
  nowMs: number;
  selectedStationId: string | null;
  onSelectStation: (id: string | null) => void;
  onStartSession: (params: {
    stationId: string;
    mode: SessionMode;
    presetMinutes: number | null;
    customerName: string;
    customerPhone: string;
    playerCount: number;
    controllerAssetIds: string[];
    controllerPlayerNames?: Record<string, string>;
    useControllerPoolBilling?: boolean;
  }) => void;
  onTogglePause: (stationId: string) => void;
  onExtend: (stationId: string, minutes: number) => void;
  onAddCartItem: (stationId: string, sku: StockItem, delta: number) => void;
  onSwapController: (params: {
    stationId: string;
    fromAssetId: string | null;
    toAssetId: string;
    reason: string;
    sendOldTo: 'Charging' | 'Maintenance' | 'Ready';
  }) => void;
  onUpdateRate: (stationId: string, newRate: number) => void;
  onCancelSession: (stationId: string, reason: string) => void;
  onTransferSession: (fromStationId: string, toStationId: string) => void;
  onAddSessionController: (stationId: string, assetId: string) => void;
  onRemoveSessionController: (stationId: string, assetId: string) => void;
  onUpdatePlayerCount: (stationId: string, nextCount: number) => void;
  onPartialPlayerSettle: (params: {
    stationId: string;
    amount: number;
    mode: 'Cash' | 'UPI';
    note: string;
  }) => void;
  onTogglePowerCut?: () => void;
  onFreezeController?: (stationId: string, assetId: string) => void;
  onApplyCompMinutes?: (stationId: string, minutes: number) => void;
  onUpdateDamageFee?: (stationId: string, amount: number, note: string) => void;
  onOpenCheckout: (stationId: string, selectedControllerIds?: string[]) => void;
  onAddFirstStation?: () => void;
  onOpenSetupBuilder?: () => void;
  onTurnOffControllers?: (stationId: string, assetIds: string[], sendTo: 'Charging' | 'Ready') => void;
  onMoveSplitControllers?: (fromStationId: string, toStationId: string, assetIds: string[]) => void;
  reservedBySku?: Record<string, number>;
  quickStartTrigger?: number;
}

export const FloorView: React.FC<FloorViewProps> = ({
  stations,
  assets,
  stock,
  transactions,
  customers,
  branding,
  nowMs,
  selectedStationId,
  onSelectStation,
  onStartSession,
  onTogglePause,
  onExtend,
  onAddCartItem,
  onSwapController,
  onUpdateRate,
  onCancelSession,
  onTransferSession,
  onAddSessionController,
  onRemoveSessionController,
  onUpdatePlayerCount,
  onPartialPlayerSettle,
  onTogglePowerCut,
  onFreezeController,
  onApplyCompMinutes,
  onUpdateDamageFee,
  onOpenCheckout,
  onAddFirstStation,
  onOpenSetupBuilder,
  onTurnOffControllers,
  onMoveSplitControllers,
  reservedBySku = {},
  quickStartTrigger = 0,
}) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'available'>('all');
  const [startTargetId, setStartTargetId] = useState<string | null>(null);
  const [startMode, setStartMode] = useState<SessionMode>('open');
  const [presetMins, setPresetMins] = useState(60);
  const [customPresetOpen, setCustomPresetOpen] = useState(false);
  const [startName, setStartName] = useState('');
  const [startPhone, setStartPhone] = useState('');
  const [startPlayers, setStartPlayers] = useState(1);
  const [startCtrlIds, setStartCtrlIds] = useState<string[]>([]);
  const [startCtrlNames, setStartCtrlNames] = useState<Record<string, string>>({});
  const [selectedMoveCtrlIds, setSelectedMoveCtrlIds] = useState<string[]>([]);
  const [moveTargetStationId, setMoveTargetStationId] = useState('');

  // Secondary drawer state
  const [extendCustom, setExtendCustom] = useState(30);
  const [swapFromId, setSwapFromId] = useState<string>('');
  const [swapToId, setSwapToId] = useState<string>('');
  const [swapReason, setSwapReason] = useState('Battery / drift swap');
  const [swapDest, setSwapDest] = useState<'Charging' | 'Maintenance' | 'Ready'>('Charging');
  const [swapFeedback, setSwapFeedback] = useState('');
  const [rateDraft, setRateDraft] = useState('');
  const [transferTargetId, setTransferTargetId] = useState('');
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('Wrong tap');
  const [partialMode, setPartialMode] = useState<'Cash' | 'UPI'>('Cash');
  const [partialConfirmOpen, setPartialConfirmOpen] = useState(false);
  const [addCtrlId, setAddCtrlId] = useState('');
  const [damageDraft, setDamageDraft] = useState('');
  const [damageNoteDraft, setDamageNoteDraft] = useState('');

  const c = branding.currency;
  const powerCutActive = Boolean(branding.powerCutActive);
  const graceVoidMins = Math.max(0, branding.voidGraceMinutes ?? 3);

  const readyControllers = useMemo(
    () =>
      assets.filter(
        (a) => a.category === 'Controller' && (a.status === 'Ready' || a.status === 'Charging')
      ),
    [assets]
  );

  const orderedStations = useMemo(
    () => [...stations].sort((a, b) => a.sortOrder - b.sortOrder),
    [stations]
  );

  const filteredStations = useMemo(() => {
    if (filter === 'active')
      return orderedStations.filter((s) => s.status === 'Running' || s.status === 'Paused');
    if (filter === 'available') return orderedStations.filter((s) => s.status === 'Available');
    return orderedStations;
  }, [orderedStations, filter]);

  const activeStations = useMemo(
    () => orderedStations.filter((s) => s.status === 'Running' || s.status === 'Paused'),
    [orderedStations]
  );

  const activeCount = activeStations.length;
  const availableCount = stations.filter((s) => s.status === 'Available').length;
  const occupancyPct = stations.length > 0 ? Math.round((activeCount / stations.length) * 100) : 0;

  // Highlight the first currently running station in Matte Black (#141518)
  const featuredActiveId = useMemo(() => {
    const running = filteredStations.find((s) => s.status === 'Running');
    if (running) return running.id;
    const paused = filteredStations.find((s) => s.status === 'Paused');
    return paused?.id ?? null;
  }, [filteredStations]);

  const poolStats = useMemo(() => getControllerPoolStats(assets), [assets]);

  const liveFloorTotal = useMemo(() => {
    return stations.reduce((sum, st) => {
      if (!st.activeSession) return sum;
      const totals = getSessionGroupTotals({
        session: st.activeSession,
        assets,
        now: nowMs,
        billingMode: branding.billingMode,
        roundingRule: branding.roundingRule,
        graceMinutes: branding.graceMinutes,
        minCharge: branding.minCharge,
      });
      return sum + totals.grandSubtotal;
    }, 0);
  }, [stations, assets, nowMs, branding]);

  // Real metrics derived from persisted transactions & assets
  const { todayRevenue, curveValues, avgSessionMins, sparkOcc, sparkDur } = useMemo(() => {
    const today = todayIsoDate();
    const completed = transactions.filter((t) => t.status === 'Completed');
    const todayTx = completed.filter(
      (t) => todayIsoDate(new Date(t.createdAt)) === today
    );
    const revToday = todayTx.reduce((sum, t) => sum + t.grandTotal, 0);

    // Smooth intraday + recent progression across settled transactions plus live open tab
    const chrono = [...completed].sort((a, b) => a.createdAt - b.createdAt).slice(-6);
    const buckets: number[] = [];
    let running = 0;
    for (const tx of chrono) {
      running += tx.grandTotal;
      buckets.push(running);
    }
    if (buckets.length === 0) {
      buckets.push(0, Math.round(liveFloorTotal * 0.4), liveFloorTotal);
    } else {
      buckets.push(running + liveFloorTotal);
    }

    const sessionTxs = completed.filter((t) => t.type === 'session' && t.durationMinutes > 0);
    const avgDur =
      sessionTxs.length > 0
        ? Math.round(sessionTxs.reduce((s, t) => s + t.durationMinutes, 0) / sessionTxs.length)
        : 0;

    // Derive compact mini sparkline arrays
    const occTrend = [
      Math.max(18, occupancyPct - 24),
      Math.max(22, occupancyPct - 10),
      Math.max(14, occupancyPct - 28),
      Math.max(28, occupancyPct - 6),
      Math.max(20, occupancyPct - 14),
      Math.max(10, occupancyPct),
    ];
    const durTrend = [
      Math.max(30, avgDur - 20),
      Math.max(35, avgDur - 8),
      Math.max(25, avgDur - 15),
      Math.max(40, avgDur + 12),
      Math.max(35, avgDur - 4),
      Math.max(20, avgDur || 45),
    ];

    return {
      todayRevenue: revToday,
      curveValues: buckets,
      avgSessionMins: avgDur,
      sparkOcc: occTrend,
      sparkDur: durTrend,
    };
  }, [transactions, liveFloorTotal, occupancyPct, nowMs]);

  const chargingAssets = useMemo(
    () => assets.filter((a) => a.category === 'Controller' && a.status === 'Charging'),
    [assets]
  );
  const readyCtrlCount = useMemo(
    () => assets.filter((a) => a.category === 'Controller' && a.status === 'Ready').length,
    [assets]
  );
  const totalDocks = Math.max(4, chargingAssets.length + readyCtrlCount > 0 ? Math.min(8, Math.max(4, Math.ceil((chargingAssets.length + readyCtrlCount) / 2) * 2)) : 4);

  const activePlayers = useMemo(() => {
    const sum = activeStations.reduce((s, st) => s + (st.activeSession?.playerCount ?? 0), 0);
    return sum;
  }, [activeStations]);

  const repeatCustomers = useMemo(
    () => customers.filter((cust) => cust.visits >= 2).length,
    [customers]
  );

  const selectedStation = stations.find((s) => s.id === selectedStationId) ?? null;
  const startTarget = stations.find((s) => s.id === startTargetId) ?? null;
  const firstOpenStation = orderedStations.find((s) => s.status === 'Available') ?? null;

  const openStartDialog = (station: Station) => {
    setStartTargetId(station.id);
    setStartMode('open');
    setPresetMins(60);
    setCustomPresetOpen(false);
    setStartName('');
    setStartPhone('');
    setStartPlayers(1);
    setStartCtrlIds([]);
    setStartCtrlNames({});
  };

  // Trigger Start Session sheet from floating + Quick-Action menu
  React.useEffect(() => {
    if (quickStartTrigger > 0 && firstOpenStation) {
      openStartDialog(firstOpenStation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickStartTrigger]);

  // Last-4-digit returning player auto-match for Start Session sheet
  const startPhoneDigits = startPhone.replace(/\D/g, '');
  const matchedStartPlayer = useMemo(() => {
    if (startPhoneDigits.length < 4) return null;
    if (startPhoneDigits.length >= 10) {
      const full = customers.find((cust) => cust.phone.replace(/\D/g, '').endsWith(startPhoneDigits.slice(-10)));
      if (full) return full;
    }
    return customers.find((cust) => cust.phone.replace(/\D/g, '').endsWith(startPhoneDigits.slice(-4))) ?? null;
  }, [customers, startPhoneDigits]);

  const handleConfirmStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startTarget || startTarget.activeSession || startTarget.status !== 'Available') {
      setStartTargetId(null);
      return;
    }
    const safeCtrls = startCtrlIds.filter((id) =>
      readyControllers.some((a) => a.id === id)
    );
    const isConsoleStation =
      startTarget.kind === 'PS5' || startTarget.kind === 'PS4' || startTarget.kind === 'Xbox';
    const useControllerPoolBilling = isConsoleStation && safeCtrls.length > 0;
    onStartSession({
      stationId: startTarget.id,
      mode: startMode,
      presetMinutes: startMode === 'preset' ? presetMins : null,
      customerName: startName.trim(),
      customerPhone: startPhone.trim(),
      playerCount: useControllerPoolBilling ? safeCtrls.length : startPlayers,
      controllerAssetIds: safeCtrls,
      controllerPlayerNames: useControllerPoolBilling ? startCtrlNames : undefined,
      useControllerPoolBilling,
    });
    setStartTargetId(null);
  };

  const heroTotalDisplay = todayRevenue + liveFloorTotal;

  // Shared KPI tile renderers for both desktop grid & mobile snap-strip
  const renderHeroCard = (className = '') => (
    <div
      className={`glass-card rounded-[20px] p-4 sm:p-5 flex flex-col justify-between gap-3 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-medium text-ink-muted">Today&apos;s Revenue</div>
          <div className="font-mono tabular-nums text-[28px] sm:text-[34px] font-semibold leading-none tracking-[-0.03em] text-ink">
            {formatMoney(heroTotalDisplay, c)}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-subtle pt-0.5">
            <span>
              Settled{' '}
              <span className="font-mono tabular-nums text-ink font-medium">
                {formatMoney(todayRevenue, c)}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Open tab{' '}
              <span className="font-mono tabular-nums text-ink font-medium">
                {formatMoney(liveFloorTotal, c)}
              </span>
            </span>
          </div>
        </div>
        <span className="badge-running inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0">
          <ArrowUpRight className="w-3 h-3" strokeWidth={2} />
          {activeCount} live
        </span>
      </div>

      <HeroDottedCurve
        values={curveValues}
        calloutLabel={`${formatMoney(liveFloorTotal, c)} tab`}
      />
    </div>
  );

  const renderKpiTile = (
    title: string,
    value: string,
    sub: string,
    visual: React.ReactNode,
    className = ''
  ) => (
    <div
      className={`glass-card rounded-[20px] p-4 flex flex-col justify-between gap-3 ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-ink-muted leading-tight">{title}</div>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono tabular-nums text-2xl font-semibold text-ink leading-none">
            {value}
          </div>
          <div className="text-[11px] text-ink-subtle mt-1.5 truncate">{sub}</div>
        </div>
        <div className="shrink-0">{visual}</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6 reveal-rise">
      {/* Desktop Top Bento Grid: Hero Card + Compact 2x2 KPI Tiles */}
      <section className="hidden lg:grid grid-cols-12 gap-4">
        {renderHeroCard('col-span-6')}
        <div className="col-span-6 grid grid-cols-2 gap-4">
          {renderKpiTile(
            'Occupancy',
            `${occupancyPct}%`,
            `${activeCount}/${stations.length} stations`,
            <MiniBarSparkline values={sparkOcc} />
          )}
          {renderKpiTile(
            'Avg Session',
            avgSessionMins > 0 ? `${avgSessionMins}m` : '—',
            'Settled bills avg',
            <MiniBarSparkline values={sparkDur} />
          )}
          {renderKpiTile(
            'Charging Docks',
            `${chargingAssets.length}/${totalDocks}`,
            `${readyCtrlCount} ${readyCtrlCount === 1 ? 'pad' : 'pads'} ready`,
            <div className="w-20 pb-1">
              <DashedProgressTicks filled={chargingAssets.length} total={Math.min(6, totalDocks)} />
            </div>
          )}
          {renderKpiTile(
            'Active Players',
            String(activePlayers),
            `${repeatCustomers} repeat tokens`,
            <DotMatrixGrid active={activePlayers} total={15} />
          )}
        </div>
      </section>

      {/* Tablet Bento Grid (md to lg: full-width Hero + clean 4-column KPI row) */}
      <section className="hidden md:flex lg:hidden flex-col gap-3.5">
        {renderHeroCard('w-full')}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {renderKpiTile(
            'Occupancy',
            `${occupancyPct}%`,
            `${activeCount}/${stations.length} stations`,
            <MiniBarSparkline values={sparkOcc} />
          )}
          {renderKpiTile(
            'Avg Session',
            avgSessionMins > 0 ? `${avgSessionMins}m` : '—',
            'Settled bills',
            <MiniBarSparkline values={sparkDur} />
          )}
          {renderKpiTile(
            'Charging',
            `${chargingAssets.length}/${totalDocks}`,
            `${readyCtrlCount} ready`,
            <div className="w-16 pb-1">
              <DashedProgressTicks filled={chargingAssets.length} total={Math.min(5, totalDocks)} />
            </div>
          )}
          {renderKpiTile(
            'Players',
            String(activePlayers),
            `${repeatCustomers} repeat`,
            <DotMatrixGrid active={activePlayers} total={15} />
          )}
        </div>
      </section>

      {/* Mobile Horizontal Snap-Scroll Strip (keeps stations visible near the fold) */}
      <div className="md:hidden">
      <section className="snap-strip gap-3 -mx-3 px-3 pb-1" aria-label="Floor metrics">
        {renderHeroCard('w-[84vw] max-w-[330px]')}
        {renderKpiTile(
          'Occupancy',
          `${occupancyPct}%`,
          `${activeCount}/${stations.length} stations`,
          <MiniBarSparkline values={sparkOcc} />,
          'w-[52vw] max-w-[196px]'
        )}
        {renderKpiTile(
          'Active Players',
          String(activePlayers),
          `${repeatCustomers} repeat`,
          <DotMatrixGrid active={activePlayers} total={15} />,
          'w-[52vw] max-w-[196px]'
        )}
        {renderKpiTile(
          'Charging Docks',
          `${chargingAssets.length}/${totalDocks}`,
          `${readyCtrlCount} ready`,
          <div className="w-16 pb-1">
            <DashedProgressTicks filled={chargingAssets.length} total={Math.min(5, totalDocks)} />
          </div>,
          'w-[52vw] max-w-[196px]'
        )}
        {renderKpiTile(
          'Avg Session',
          avgSessionMins > 0 ? `${avgSessionMins}m` : '—',
          'Settled bills',
          <MiniBarSparkline values={sparkDur} />,
          'w-[52vw] max-w-[196px]'
        )}
      </section>
      </div>

      {/* Calm Amber Power Cut Banner */}
      {powerCutActive && (
        <div
          role="status"
          className="rounded-[18px] border border-amber-500/35 bg-amber-50/90 dark:bg-amber-500/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ZapOff className="w-4 h-4" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                Power Cut Active · All Timers Frozen
              </div>
              <div className="text-[11px] text-amber-800/80 dark:text-amber-200/70">
                No outage minutes will be charged. Tap Resume All when power returns.
              </div>
            </div>
          </div>
          {onTogglePowerCut && (
            <button
              type="button"
              onClick={onTogglePowerCut}
              className="press-tactile inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" strokeWidth={2} />
              Resume All
            </button>
          )}
        </div>
      )}

      {/* Global Shared Controller Pool Live Badge */}
      {poolStats.total > 0 && (
        <div className="glass-card rounded-[16px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-ink">
            Controllers ({poolStats.total} Total)
          </span>
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-[11px]">
            <span className="badge-running px-2.5 py-0.5 rounded-full font-medium">
              {poolStats.active} Active
            </span>
            <span className="badge-available px-2.5 py-0.5 rounded-full font-medium">
              {poolStats.available} Available
            </span>
            <span className="badge-paused px-2.5 py-0.5 rounded-full font-medium">
              {poolStats.charging} Charging
            </span>
          </div>
        </div>
      )}

      {/* Concentric Filter Bar, Power Cut Toggle & Quick Start */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="inline-flex items-center gap-0.5 p-1 rounded-[12px] glass-card"
          role="tablist"
          aria-label="Filter stations"
        >
          {(
            [
              { id: 'all', label: `All ${stations.length}` },
              { id: 'active', label: `Live ${activeCount}` },
              { id: 'available', label: `Open ${availableCount}` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`press-tactile px-3.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {onTogglePowerCut && (activeCount > 0 || powerCutActive) && (
            <button
              type="button"
              onClick={onTogglePowerCut}
              className={`press-tactile inline-flex items-center gap-1.5 h-11 sm:h-9 px-3.5 rounded-full border text-xs font-medium cursor-pointer whitespace-nowrap ${
                powerCutActive
                  ? 'bg-amber-600 text-white border-transparent shadow-xs'
                  : 'border-amber-500/30 bg-amber-50/75 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-500/20'
              }`}
            >
              {powerCutActive ? (
                <>
                  <Zap className="w-3.5 h-3.5" strokeWidth={1.9} />
                  Resume All
                </>
              ) : (
                <>
                  <ZapOff className="w-3.5 h-3.5" strokeWidth={1.9} />
                  Power Cut
                </>
              )}
            </button>
          )}

          {firstOpenStation && (
            <button
              type="button"
              onClick={() => openStartDialog(firstOpenStation)}
              className="press-tactile inline-flex items-center gap-1.5 h-11 sm:h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-medium hover:opacity-92 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              Quick Start {firstOpenStation.name}
            </button>
          )}
        </div>
      </div>

      {/* Scan-First Station Cards: Matte Black Hero Active Card + Frosted Glass Cards */}
      {stations.length === 0 ? (
        <div className="glass-card rounded-[24px] p-10 sm:p-14 text-center space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-ink">Welcome to your fresh lounge</h2>
            <p className="text-xs sm:text-sm text-ink-muted max-w-md mx-auto">
              Start at 0 with zero fake data. Add your first TV/station manually or use the Budget Slider in Setup Store to build your floor.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onAddFirstStation && (
              <button
                type="button"
                onClick={onAddFirstStation}
                className="press-tactile inline-flex items-center gap-1.5 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                Add First Station
              </button>
            )}
            {onOpenSetupBuilder && (
              <button
                type="button"
                onClick={onOpenSetupBuilder}
                className="press-tactile h-11 px-5 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer"
              >
                Open Setup Builder
              </button>
            )}
          </div>
        </div>
      ) : filteredStations.length === 0 ? (
        <div className="glass-card rounded-[20px] p-12 text-center space-y-2">
          <p className="text-sm font-medium text-ink">No stations match this view.</p>
          <p className="text-xs text-ink-muted">
            Adjust your filter or launch a setup plan from Setup Store.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredStations.map((station) => {
            const session = station.activeSession;
            const elapsedMs = session ? getElapsedMs(session, nowMs) : 0;
            const remainingMs = session ? getRemainingMs(session, nowMs) : null;
            const displayMs = remainingMs !== null ? remainingMs : elapsedMs;
            const isOvertime = remainingMs !== null && remainingMs < 0;
            const isFeatured = station.id === featuredActiveId && Boolean(session);

            const groupTotals = session
              ? getSessionGroupTotals({
                  session,
                  assets,
                  now: nowMs,
                  billingMode: branding.billingMode,
                  roundingRule: branding.roundingRule,
                  graceMinutes: branding.graceMinutes,
                  minCharge: branding.minCharge,
                })
              : null;
            const liveBill = groupTotals?.grandSubtotal ?? 0;
            const cardRateLabel = groupTotals
              ? groupTotals.isControllerPoolBilling && groupTotals.activeCount > 0
                ? `${groupTotals.activeCount}×${formatMoney(session!.hourlyRateSnapshot, c)} = ${formatMoney(groupTotals.liveRatePerHour, c)}/hr`
                : `${formatMoney(station.hourlyRate, c)}/hr`
              : `${formatMoney(station.hourlyRate, c)}/hr`;

            const badgeClass = isFeatured
              ? 'bg-white/14 text-emerald-300'
              : station.status === 'Running'
                ? 'badge-running'
                : station.status === 'Paused'
                  ? 'badge-paused'
                  : station.status === 'Maintenance'
                    ? 'badge-danger'
                    : 'badge-available';

            const isRunning = station.status === 'Running';
            const totalPresetMs =
              session && session.mode === 'preset' && session.presetMinutes
                ? Math.max(60000, session.presetMinutes * 60000)
                : null;
            const ringProgress = totalPresetMs
              ? Math.min(1, Math.max(0, elapsedMs / totalPresetMs))
              : ((elapsedMs / 60000) % 60) / 60;
            const barPercent = totalPresetMs
              ? Math.min(100, Math.round((elapsedMs / totalPresetMs) * 100))
              : Math.min(100, Math.max(12, Math.round(((elapsedMs / 60000) % 60) * 1.66)));

            return (
              <article
                key={station.id}
                className={`rounded-[20px] p-4 flex flex-col justify-between gap-3.5 ${
                  isFeatured
                    ? 'matte-black-card'
                    : 'glass-card glass-card-hover'
                }`}
              >
                {/* Top Row: Station Title & Pastel Status Badge */}
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setRateDraft(String(station.hourlyRate));
                      setDamageDraft(station.activeSession?.damageFee ? String(station.activeSession.damageFee) : '');
                      setDamageNoteDraft(station.activeSession?.damageNote ?? '');
                      setSwapFeedback('');
                      onSelectStation(station.id);
                    }}
                    className="text-left group cursor-pointer min-w-0"
                  >
                    <h2
                      className={`text-base font-semibold group-hover:underline truncate ${
                        isFeatured ? 'text-white' : 'text-ink'
                      }`}
                    >
                      {station.name}
                    </h2>
                    <p
                      className={`text-xs mt-0.5 truncate ${
                        isFeatured ? 'text-white/65' : 'text-ink-subtle'
                      }`}
                    >
                      {station.kind} ·{' '}
                      <span className="font-mono tabular-nums">
                        {cardRateLabel}
                      </span>
                    </p>
                    {groupTotals && groupTotals.entries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        {groupTotals.entries.map((entry) => (
                          <span
                            key={entry.assetId}
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
                              entry.status === 'frozen'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : isFeatured
                                  ? 'bg-white/14 text-white/90'
                                  : 'bg-ink/[0.06] text-ink-muted'
                            }`}
                          >
                            {entry.tag}{entry.status === 'frozen' ? ' OFF' : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 ${badgeClass}`}
                  >
                    {isRunning && (
                      <span
                        className={`breathe-dot w-1.5 h-1.5 rounded-full ${
                          isFeatured ? 'bg-emerald-300' : 'bg-emerald-600 dark:bg-emerald-400'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    {station.status}
                  </span>
                </div>

                {/* Concentric Recessed Timer Well with Live Animated Ring & Track */}
                <div
                  className={`rounded-[12px] px-3.5 py-3 space-y-2.5 ${
                    isFeatured
                      ? 'bg-white/[0.08] border border-white/10'
                      : 'glass-well'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {session && (
                        <LiveTimerRing
                          progress={ringProgress}
                          isOpenSession={!totalPresetMs}
                          isRunning={isRunning}
                          isOvertime={isOvertime}
                          inverted={isFeatured}
                          size={42}
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`font-mono tabular-nums text-[23px] sm:text-[25px] font-semibold tracking-tight leading-none ${
                            isOvertime
                              ? isFeatured
                                ? 'text-rose-300'
                                : 'text-danger'
                              : isFeatured
                                ? 'text-white'
                                : session
                                  ? 'text-ink'
                                  : 'text-ink-subtle/60'
                          }`}
                        >
                          {session ? formatTimerHMS(displayMs) : '00:00:00'}
                        </div>
                        <p
                          className={`text-[11px] mt-1.5 truncate ${
                            isFeatured ? 'text-white/65' : 'text-ink-subtle'
                          }`}
                        >
                          {session
                            ? `${session.customerName || 'Walk-in'}${
                                session.mode === 'preset' ? ' · Preset' : ' · Open'
                              }${isOvertime ? ' · Overtime' : ''}`
                            : station.zone}
                        </p>
                      </div>
                    </div>

                    {session && (
                      <div className="text-right shrink-0">
                        <div
                          className={`text-[10px] uppercase tracking-wider font-medium ${
                            isFeatured ? 'text-white/55' : 'text-ink-subtle'
                          }`}
                        >
                          Live Bill
                        </div>
                        <div
                          className={`font-mono tabular-nums text-lg font-semibold leading-tight mt-0.5 ${
                            isFeatured ? 'text-white' : 'text-ink'
                          }`}
                        >
                          {formatMoney(liveBill, c)}
                        </div>
                      </div>
                    )}
                  </div>

                  {session && (
                    <LiveProgressTrack
                      percent={barPercent}
                      isRunning={isRunning}
                      isOvertime={isOvertime}
                      inverted={isFeatured}
                    />
                  )}
                </div>

                {/* 3-Second One-Tap Extend & Pause Row for Active Stations */}
                {session && (
                  <div className="flex items-center gap-1.5">
                    {[15, 30, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onExtend(station.id, m)}
                        aria-label={`Extend ${station.name} by ${m} minutes`}
                        className={`press-tactile flex-1 min-h-[38px] sm:min-h-[32px] rounded-full text-[11px] font-mono tabular-nums font-medium cursor-pointer whitespace-nowrap border ${
                          isFeatured
                            ? 'bg-white/[0.08] border-white/12 text-white hover:bg-white/16'
                            : 'bg-surface-subtle border-hairline text-ink hover:border-hairline-strong'
                        }`}
                      >
                        +{m}m
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onTogglePause(station.id)}
                      aria-label={isRunning ? `Pause ${station.name}` : `Resume ${station.name}`}
                      className={`press-tactile min-h-[38px] sm:min-h-[32px] px-3 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer whitespace-nowrap border ${
                        isFeatured
                          ? 'bg-white/[0.12] border-white/16 text-white hover:bg-white/20'
                          : isRunning
                            ? 'bg-surface-subtle border-hairline text-ink-muted hover:text-ink'
                            : 'badge-running border-transparent'
                      }`}
                    >
                      {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}

                {/* Bottom Row: Primary Action Pill */}
                <div className="flex items-center justify-between gap-2">
                  {session ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRateDraft(String(station.hourlyRate));
                          setDamageDraft(station.activeSession?.damageFee ? String(station.activeSession.damageFee) : '');
                          setDamageNoteDraft(station.activeSession?.damageNote ?? '');
                          setSwapFeedback('');
                          onSelectStation(station.id);
                        }}
                        aria-label={`Manage ${station.name}`}
                        className={`press-tactile inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-3.5 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap ${
                          isFeatured
                            ? 'bg-white/12 text-white border border-white/15 hover:bg-white/20'
                            : 'bg-surface-subtle text-ink border border-hairline hover:border-hairline-strong'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.7} />
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCheckout(station.id)}
                        className={`press-tactile flex-1 sm:flex-none inline-flex items-center justify-center h-11 sm:h-9 px-5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          isFeatured
                            ? 'bg-white text-[#141518] hover:bg-white/92 shadow-xs'
                            : 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] hover:opacity-92 shadow-xs'
                        }`}
                      >
                        Checkout
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="text-xs text-ink-subtle font-mono tabular-nums">
                        Ready · {formatMoney(station.hourlyRate, c)}/hr
                      </div>
                      <button
                        type="button"
                        onClick={() => openStartDialog(station)}
                        className="press-tactile inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-5 rounded-full border border-hairline bg-surface-subtle text-ink text-xs font-medium hover:border-hairline-strong hover:bg-white/80 dark:hover:bg-white/12 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" strokeWidth={1.9} />
                        Start
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Start Session Bottom Sheet (Mobile) / Frosted Modal (Desktop) */}
      {startTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Start ${startTarget.name}`}
          onClick={() => setStartTargetId(null)}
        >
          <form
            onSubmit={handleConfirmStart}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-4 sm:p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto mb-1" aria-hidden="true" />

            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-ink">Start {startTarget.name}</h2>
                <p className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                  {startTarget.kind} · {formatMoney(startTarget.hourlyRate, c)}/hr
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStartTargetId(null)}
                aria-label="Close start dialog"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.7} />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Concentric segmented mode toggle (p=4, r=12 -> r=8) */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-[12px] glass-well">
                {(['open', 'preset'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setStartMode(m)}
                    className={`py-2.5 sm:py-2 rounded-[8px] text-xs font-medium cursor-pointer transition-colors ${
                      startMode === m
                        ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {m === 'open' ? 'Open Timer' : 'Preset Duration'}
                  </button>
                ))}
              </div>

              {startMode === 'preset' && (() => {
                const ctrlPreviewCount = Math.max(1, startCtrlIds.length || startPlayers);
                const est = estimatePresetBill({
                  minutes: presetMins,
                  controllerCount: ctrlPreviewCount,
                  hourlyRatePerController: startTarget.hourlyRate,
                  roundingRule: branding.roundingRule,
                });
                const presetChips = [
                  { mins: 30, label: '30m' },
                  { mins: 45, label: '45m' },
                  { mins: 60, label: '1h' },
                  { mins: 90, label: '1.5h' },
                  { mins: 120, label: '2h' },
                ];
                return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {presetChips.map((chip) => (
                        <button
                          key={chip.mins}
                          type="button"
                          onClick={() => {
                            setPresetMins(chip.mins);
                            setCustomPresetOpen(false);
                          }}
                          className={`px-3 py-1.5 rounded-full border text-xs font-mono tabular-nums cursor-pointer whitespace-nowrap shrink-0 ${
                            !customPresetOpen && presetMins === chip.mins
                              ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent'
                              : 'border-hairline bg-surface-subtle text-ink-muted hover:text-ink'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCustomPresetOpen(true)}
                        className={`px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                          customPresetOpen
                            ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent'
                            : 'border-hairline bg-surface-subtle text-ink-muted hover:text-ink'
                        }`}
                      >
                        Custom
                      </button>
                    </div>
                    {customPresetOpen && (
                      <div className="flex items-center gap-2 text-xs">
                        <label htmlFor="st-custom-min" className="text-ink-muted shrink-0">Minutes:</label>
                        <input
                          id="st-custom-min"
                          type="number"
                          inputMode="numeric"
                          min={5}
                          max={480}
                          value={presetMins}
                          onChange={(e) => setPresetMins(Math.max(5, Math.min(480, Number(e.target.value) || 15)))}
                          className="w-24 rounded-full border border-hairline bg-surface-subtle px-3 py-1.5 text-center font-mono tabular-nums text-ink"
                        />
                      </div>
                    )}
                    <div className="glass-well px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-ink-muted font-mono tabular-nums truncate">
                        {est.controllerCount} {est.controllerCount === 1 ? 'Ctrl' : 'Ctrls'} × {est.minutes}m @ {formatMoney(startTarget.hourlyRate, c)}/hr
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-ink shrink-0">
                        ≈ {formatMoney(est.estimatedTotal, c)}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="st-name" className="block text-xs text-ink-subtle mb-1">
                    Player Name
                  </label>
                  <input
                    id="st-name"
                    type="text"
                    value={startName}
                    onChange={(e) => setStartName(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                  />
                </div>
                <div>
                  <label htmlFor="st-phone" className="block text-xs text-ink-subtle mb-1">
                    Phone
                  </label>
                  <input
                    id="st-phone"
                    type="tel"
                    inputMode="numeric"
                    value={startPhone}
                    onChange={(e) => setStartPhone(e.target.value)}
                    placeholder="Token auto-gen"
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono text-ink focus:outline-none focus:border-hairline-strong"
                  />
                </div>
              </div>
              {startPhoneDigits.length >= 4 && (
                <div className="text-xs text-ink-muted glass-well px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Token:{' '}
                    <span className="font-mono font-medium text-ink">
                      {matchedStartPlayer ? matchedStartPlayer.token : generateCustomerToken(startPhone)}
                    </span>
                  </span>
                  {matchedStartPlayer && (
                    <button
                      type="button"
                      onClick={() => {
                        setStartName(matchedStartPlayer.name);
                        setStartPhone(matchedStartPlayer.phone);
                      }}
                      className="badge-running px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                    >
                      Use {matchedStartPlayer.name} · {matchedStartPlayer.visits}v
                      {matchedStartPlayer.freeRewardMinutes > 0
                        ? ` · +${matchedStartPlayer.freeRewardMinutes}m`
                        : ''}
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between text-xs glass-well px-3.5 py-2.5">
                <span className="text-ink-muted font-medium">Players</span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStartPlayers((p) => Math.max(1, p - 1))}
                    aria-label="Decrease players"
                    className="w-9 h-9 sm:w-8 sm:h-8 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums w-6 text-center text-sm font-semibold text-ink">
                    {startPlayers}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStartPlayers((p) => Math.min(8, p + 1))}
                    aria-label="Increase players"
                    className="w-9 h-9 sm:w-8 sm:h-8 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {(startTarget.kind === 'PS5' ||
                startTarget.kind === 'PS4' ||
                startTarget.kind === 'Xbox') &&
                readyControllers.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-ink-muted font-medium">
                        Assign Controllers (Pool Billing)
                      </span>
                      {startCtrlIds.length > 0 && (
                        <span className="badge-running px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-semibold">
                          {startCtrlIds.length} × {formatMoney(startTarget.hourlyRate, c)} = {formatMoney(startCtrlIds.length * startTarget.hourlyRate, c)}/hr
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {readyControllers.map((ctrl) => {
                        const picked = startCtrlIds.includes(ctrl.id);
                        return (
                          <button
                            key={ctrl.id}
                            type="button"
                            onClick={() => {
                              setStartCtrlIds((prev) =>
                                picked ? prev.filter((id) => id !== ctrl.id) : [...prev, ctrl.id]
                              );
                              setStartPlayers((p) => {
                                const nextLen = picked
                                  ? startCtrlIds.length - 1
                                  : startCtrlIds.length + 1;
                                return Math.max(1, nextLen || p);
                              });
                            }}
                            className={`px-3 py-1.5 rounded-full border text-xs font-mono cursor-pointer ${
                              picked
                                ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent'
                                : 'border-hairline bg-surface-subtle text-ink-muted hover:text-ink'
                            }`}
                          >
                            {ctrl.tag} ({ctrl.batteryPercent}%)
                          </button>
                        );
                      })}
                    </div>
                    {startCtrlIds.length > 0 && (
                      <div className="glass-well rounded-[12px] p-2.5 space-y-1.5">
                        {startCtrlIds.map((cid) => {
                          const ctrl = readyControllers.find((a) => a.id === cid);
                          if (!ctrl) return null;
                          return (
                            <div key={cid} className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-ink w-9 shrink-0">
                                {ctrl.tag}
                              </span>
                              <input
                                type="text"
                                placeholder="Player name (optional)"
                                value={startCtrlNames[cid] ?? ''}
                                onChange={(e) =>
                                  setStartCtrlNames((prev) => ({ ...prev, [cid]: e.target.value }))
                                }
                                className="flex-1 min-w-0 rounded-[8px] border border-hairline bg-surface-subtle px-2.5 py-1 text-xs text-ink"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStartTargetId(null)}
                className="flex-1 sm:flex-none h-11 sm:h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile flex-1 h-11 sm:h-10 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                Start Timer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Station Slide-Over Drawer (Desktop) / Bottom Sheet (Mobile) */}
      {selectedStation && (
        <div
          className="fixed inset-0 z-40 flex items-end sm:items-stretch sm:justify-end bg-black/35 backdrop-blur-xs"
          onClick={() => onSelectStation(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedStation.name} controls`}
        >
          <div
            className="drawer-enter glass-sheet w-full sm:max-w-md max-h-[90dvh] sm:max-h-none sm:h-full rounded-t-[24px] sm:rounded-none sm:rounded-l-[24px] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden pt-2.5 flex justify-center shrink-0" aria-hidden="true">
              <div className="w-9 h-1 rounded-full bg-ink/15" />
            </div>

            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-lg font-semibold text-ink">{selectedStation.name}</h2>
                <p className="text-xs text-ink-muted">
                  {selectedStation.kind} · {selectedStation.zone} · {selectedStation.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectStation(null)}
                aria-label="Close station drawer"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.7} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {selectedStation.activeSession ? (
                <>
                  {/* Timer & Pause/Resume */}
                  <section className="glass-well p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-ink-subtle font-medium">Elapsed</div>
                        <div className="font-mono tabular-nums text-2xl font-semibold text-ink">
                          {formatTimerHMS(getElapsedMs(selectedStation.activeSession, nowMs))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onTogglePause(selectedStation.id)}
                        className="press-tactile inline-flex items-center gap-1.5 h-11 sm:h-9 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer"
                      >
                        {selectedStation.status === 'Paused' ? (
                          <>
                            <Play className="w-3.5 h-3.5" /> Resume
                          </>
                        ) : (
                          <>
                            <Pause className="w-3.5 h-3.5" /> Pause
                          </>
                        )}
                      </button>
                    </div>

                    {/* Extend custom / quick minutes */}
                    <div className="space-y-2 pt-2 border-t border-hairline">
                      <div className="text-xs text-ink-muted flex items-center gap-1.5 font-medium">
                        <Clock className="w-3.5 h-3.5" strokeWidth={1.6} /> Extend Session
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {[15, 30, 45, 60].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => onExtend(selectedStation.id, m)}
                            className="press-tactile h-10 sm:h-8 px-3 rounded-full border border-hairline bg-surface-subtle text-xs font-mono tabular-nums text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap shrink-0"
                          >
                            +{m}m
                          </button>
                        ))}
                        <div className="flex items-center gap-1.5 ml-auto shrink-0">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={5}
                            max={240}
                            step={5}
                            aria-label="Custom extend minutes"
                            value={extendCustom}
                            onChange={(e) => setExtendCustom(Math.max(5, Number(e.target.value) || 15))}
                            className="w-16 rounded-full border border-hairline bg-surface-subtle px-2.5 py-1.5 text-center text-xs font-mono tabular-nums text-ink"
                          />
                          <button
                            type="button"
                            onClick={() => onExtend(selectedStation.id, extendCustom)}
                            className="h-10 sm:h-8 px-3.5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-medium cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Attach Tuck-Shop Items */}
                  <section className="space-y-3">
                    <h3 className="text-xs font-semibold text-ink-muted">
                      Attach Drinks &amp; Snacks
                    </h3>
                    <div className="glass-well p-3 space-y-1 max-h-56 overflow-y-auto">
                      {stock.map((item) => {
                        const existing = selectedStation.activeSession?.cart.find(
                          (c) => c.skuId === item.id
                        );
                        const qty = existing?.qty ?? 0;
                        const reservedTotal = reservedBySku[item.id] ?? 0;
                        const reservedElsewhere = Math.max(0, reservedTotal - qty);
                        const remainingForStation = Math.max(0, item.stockQty - reservedElsewhere);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 py-2 border-b border-hairline/60 last:border-b-0"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-ink truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-ink-subtle font-mono tabular-nums">
                                {formatMoney(item.sellPrice, c)} · {Math.max(0, remainingForStation - qty)} avail
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {qty > 0 && (
                                <button
                                  type="button"
                                  aria-label={`Remove one ${item.name}`}
                                  onClick={() => onAddCartItem(selectedStation.id, item, -1)}
                                  className="w-9 h-9 sm:w-8 sm:h-8 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {qty > 0 && (
                                <span className="font-mono tabular-nums text-xs font-semibold w-5 text-center text-ink">
                                  {qty}
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={remainingForStation <= qty}
                                aria-label={`Add ${item.name}`}
                                onClick={() => onAddCartItem(selectedStation.id, item, 1)}
                                className="w-9 h-9 sm:w-8 sm:h-8 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center text-ink hover:border-hairline-strong disabled:opacity-35 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Mid-Session Controller Swap */}
                  <section className="space-y-3 border-t border-hairline pt-4">
                    <h3 className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={1.6} />
                      Mid-Session Controller Swap
                    </h3>
                    <p className="text-xs text-ink-subtle">
                      Swaps hardware cleanly without resetting the running timer.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <select
                        value={swapFromId}
                        onChange={(e) => setSwapFromId(e.target.value)}
                        aria-label="Current controller"
                        className="rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-ink"
                      >
                        <option value="">Attach spare (none out)</option>
                        {selectedStation.activeSession.controllerAssetIds.map((cid) => {
                          const a = assets.find((x) => x.id === cid);
                          return a ? (
                            <option key={cid} value={cid}>
                              {a.tag} ({a.batteryPercent}%)
                            </option>
                          ) : null;
                        })}
                      </select>
                      <select
                        value={swapToId}
                        onChange={(e) => setSwapToId(e.target.value)}
                        aria-label="Replacement controller"
                        className="rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-ink"
                      >
                        <option value="">Pick replacement…</option>
                        {readyControllers.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.tag} · {a.status} ({a.batteryPercent}%)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <input
                        type="text"
                        value={swapReason}
                        onChange={(e) => setSwapReason(e.target.value)}
                        placeholder="Reason"
                        className="col-span-2 rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-ink"
                      />
                      <select
                        value={swapDest}
                        onChange={(e) =>
                          setSwapDest(e.target.value as 'Charging' | 'Maintenance' | 'Ready')
                        }
                        aria-label="Send old controller to"
                        className="rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-ink"
                      >
                        <option value="Charging">Charging</option>
                        <option value="Maintenance">Repair</option>
                        <option value="Ready">Ready</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={!swapToId}
                      onClick={() => {
                        onSwapController({
                          stationId: selectedStation.id,
                          fromAssetId: swapFromId || null,
                          toAssetId: swapToId,
                          reason: swapReason,
                          sendOldTo: swapDest,
                        });
                        setSwapToId('');
                        setSwapFromId('');
                        setSwapFeedback('Swapped cleanly — timer preserved.');
                      }}
                      className="press-tactile h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong disabled:opacity-40 cursor-pointer"
                    >
                      Swap Controller
                    </button>
                    {swapFeedback && (
                      <p className="text-xs text-ok flex items-center gap-1.5 check-morph">
                        <Check className="w-3.5 h-3.5" strokeWidth={2} /> {swapFeedback}
                      </p>
                    )}
                    {selectedStation.activeSession.swapHistory.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {selectedStation.activeSession.swapHistory.map((sw, idx) => (
                          <p key={idx} className="text-[11px] text-ink-subtle font-mono">
                            {sw.fromTag} → {sw.toTag} · {sw.reason}
                          </p>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Mid-Session Players, Early Settle & Spare Controllers */}
                  <section className="space-y-3 border-t border-hairline pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                        <UserMinus className="w-3.5 h-3.5" strokeWidth={1.6} />
                        Players &amp; Controllers
                      </h3>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Remove one player"
                          disabled={selectedStation.activeSession.playerCount <= 1}
                          onClick={() =>
                            onUpdatePlayerCount(
                              selectedStation.id,
                              Math.max(1, selectedStation.activeSession!.playerCount - 1)
                            )
                          }
                          className="w-8 h-8 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono tabular-nums text-xs font-semibold text-ink min-w-[2.5rem] text-center">
                          {selectedStation.activeSession.playerCount}p
                        </span>
                        <button
                          type="button"
                          aria-label="Add one player"
                          disabled={selectedStation.activeSession.playerCount >= 8}
                          onClick={() =>
                            onUpdatePlayerCount(
                              selectedStation.id,
                              Math.min(8, selectedStation.activeSession!.playerCount + 1)
                            )
                          }
                          className="w-8 h-8 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Assigned controller pool rows with live timer, ₹ bill, OFF freeze, Move/Split & Settle Selected */}
                    {(() => {
                      const drawerSession = selectedStation.activeSession!;
                      const drawerTotals = getSessionGroupTotals({
                        session: drawerSession,
                        assets,
                        now: nowMs,
                        billingMode: branding.billingMode,
                        roundingRule: branding.roundingRule,
                        graceMinutes: branding.graceMinutes,
                        minCharge: branding.minCharge,
                      });
                      const otherTvs = orderedStations.filter(
                        (st) => st.id !== selectedStation.id && st.status !== 'Maintenance'
                      );
                      const validSelected = selectedMoveCtrlIds.filter((id) =>
                        drawerTotals.entries.some((e) => e.assetId === id)
                      );

                      return (
                        <div className="space-y-2.5">
                          {drawerTotals.entries.length > 0 && (
                            <div className="glass-well rounded-[14px] p-2.5 space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] px-1">
                                <span className="font-semibold text-ink-muted">
                                  Active &amp; Frozen Pool ({drawerTotals.entries.length})
                                </span>
                                {drawerTotals.isControllerPoolBilling && (
                                  <span className="font-mono tabular-nums text-ok font-semibold">
                                    {formatMoney(drawerTotals.liveRatePerHour, c)}/hr live
                                  </span>
                                )}
                              </div>
                              {drawerTotals.entries.map((entry) => {
                                const checked = validSelected.includes(entry.assetId);
                                const isFrozen = entry.status === 'frozen';
                                return (
                                  <div
                                    key={entry.assetId}
                                    className={`flex items-center justify-between gap-2 rounded-[10px] px-2 py-1.5 border text-xs ${
                                      checked
                                        ? 'border-[#141518]/30 bg-white/80 dark:bg-white/10'
                                        : 'border-transparent bg-surface-subtle/60'
                                    }`}
                                  >
                                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setSelectedMoveCtrlIds((prev) =>
                                            checked
                                              ? prev.filter((id) => id !== entry.assetId)
                                              : [...prev, entry.assetId]
                                          )
                                        }
                                        className="rounded shrink-0"
                                      />
                                      <span className="font-mono font-semibold text-ink shrink-0">
                                        {entry.tag}
                                      </span>
                                      <span className="text-[11px] text-ink-muted truncate">
                                        {entry.playerName || (isFrozen ? 'Frozen OFF' : `${entry.liveMinutes}m`)}
                                      </span>
                                    </label>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span
                                        className={`font-mono tabular-nums text-[11px] font-semibold ${
                                          isFrozen ? 'text-amber-700 dark:text-amber-300' : 'text-ink'
                                        }`}
                                      >
                                        {drawerTotals.isControllerPoolBilling
                                          ? formatMoney(entry.liveCharge, c)
                                          : `${entry.liveMinutes}m`}
                                      </span>
                                      {!isFrozen && (onTurnOffControllers || onFreezeController) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (onTurnOffControllers) {
                                              onTurnOffControllers(selectedStation.id, [entry.assetId], 'Charging');
                                            } else if (onFreezeController) {
                                              onFreezeController(selectedStation.id, entry.assetId);
                                            }
                                          }}
                                          title="Turn OFF controller & freeze its bill"
                                          aria-label={`Freeze controller ${entry.tag} OFF`}
                                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold hover:bg-amber-500/25 cursor-pointer"
                                        >
                                          <BatteryWarning className="w-2.5 h-2.5" />
                                          OFF
                                        </button>
                                      )}
                                      {!isFrozen && !drawerTotals.isControllerPoolBilling && (
                                        <button
                                          type="button"
                                          onClick={() => onRemoveSessionController(selectedStation.id, entry.assetId)}
                                          aria-label={`Return ${entry.tag} to Ready`}
                                          title="Return controller to Ready pool"
                                          className="w-5 h-5 rounded-full hover:bg-ink/[0.08] flex items-center justify-center cursor-pointer"
                                        >
                                          <X className="w-3 h-3 text-ink-subtle" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {/* Move / Split & Per-Controller Checkout bar */}
                              {validSelected.length > 0 && (
                                <div className="pt-2 border-t border-hairline space-y-2">
                                  {onMoveSplitControllers && otherTvs.length > 0 && (
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <select
                                        value={moveTargetStationId}
                                        onChange={(e) => setMoveTargetStationId(e.target.value)}
                                        aria-label="Move selected controllers to TV"
                                        className="flex-1 rounded-[10px] border border-hairline bg-surface-subtle px-2.5 py-1.5 text-ink"
                                      >
                                        <option value="">Move / Split {validSelected.length} to…</option>
                                        {otherTvs.map((tv) => (
                                          <option key={tv.id} value={tv.id}>
                                            {tv.name} ({tv.activeSession ? 'Merge Active' : 'Open'})
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        disabled={!moveTargetStationId}
                                        onClick={() => {
                                          onMoveSplitControllers(
                                            selectedStation.id,
                                            moveTargetStationId,
                                            validSelected
                                          );
                                          setSelectedMoveCtrlIds([]);
                                          setMoveTargetStationId('');
                                        }}
                                        className="h-8 px-3 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-[11px] font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                                      >
                                        Move / Split
                                      </button>
                                    </div>
                                  )}
                                  {drawerTotals.isControllerPoolBilling && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onOpenCheckout(selectedStation.id, validSelected);
                                        setSelectedMoveCtrlIds([]);
                                      }}
                                      className="w-full h-8 px-3 rounded-full border border-hairline bg-surface-subtle text-[11px] font-semibold text-ink hover:border-hairline-strong cursor-pointer"
                                    >
                                      Settle Selected ({validSelected.length})
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {readyControllers.length > 0 && (
                            <div className="inline-flex items-center gap-1.5 w-full pt-1">
                              <select
                                value={addCtrlId}
                                onChange={(e) => setAddCtrlId(e.target.value)}
                                aria-label="Add spare controller"
                                className="flex-1 rounded-[10px] border border-hairline bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
                              >
                                <option value="">+ Add spare controller…</option>
                                {readyControllers
                                  .filter((a) => !selectedStation.activeSession?.controllerAssetIds.includes(a.id))
                                  .map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.tag} ({a.batteryPercent}%)
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={!addCtrlId}
                                onClick={() => {
                                  onAddSessionController(selectedStation.id, addCtrlId);
                                  setAddCtrlId('');
                                }}
                                className="h-8 px-3 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink disabled:opacity-40 cursor-pointer"
                              >
                                Add
                              </button>
                            </div>
                          )}

                          {/* Event-Sourced Session Timeline */}
                          {drawerSession.events && drawerSession.events.length > 0 && (
                            <div className="glass-well rounded-[12px] p-2.5 space-y-1 max-h-36 overflow-y-auto">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle px-1">
                                Session Timeline
                              </div>
                              {[...drawerSession.events].reverse().map((ev, idx) => (
                                <div
                                  key={`${ev.at}-${idx}`}
                                  className="flex items-start justify-between gap-2 text-[11px] px-1 py-0.5"
                                >
                                  <span className="text-ink-muted leading-snug">{ev.detail}</span>
                                  <span className="font-mono text-[10px] text-ink-subtle shrink-0">
                                    {new Date(ev.at).toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Early exit single-player settle */}
                    {selectedStation.activeSession.playerCount > 1 && (() => {
                      const s = selectedStation.activeSession!;
                      const rawCharge = calculateTimeCharge({
                        rawMinutes: getElapsedMs(s, nowMs) / 60000,
                        hourlyRate: s.hourlyRateSnapshot,
                        billingMode: branding.billingMode,
                        roundingRule: branding.roundingRule,
                        minCharge: branding.minCharge,
                        graceMinutes: branding.graceMinutes,
                        rewardMinutesApplied: s.compMinutes ?? 0,
                      }).gamingCharge;
                      const netUnpaid = Math.max(0, rawCharge - (s.partialSettledAmount ?? 0));
                      const share = Math.max(0, Math.round(netUnpaid / s.playerCount));
                      return (
                        <div className="glass-well p-3 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-ink-muted">Settle 1 leaving player</span>
                            <span className="font-mono tabular-nums font-semibold text-ink">
                              {formatMoney(share, c)}
                            </span>
                          </div>
                          {!partialConfirmOpen ? (
                            <button
                              type="button"
                              onClick={() => setPartialConfirmOpen(true)}
                              className="h-8 px-3 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer"
                            >
                              Settle 1 Player Early
                            </button>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              {(['Cash', 'UPI'] as const).map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => setPartialMode(m)}
                                  className={`h-8 px-3 rounded-full text-xs font-medium cursor-pointer border ${
                                    partialMode === m
                                      ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent'
                                      : 'border-hairline bg-surface-subtle text-ink-muted'
                                  }`}
                                >
                                  {m}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  onPartialPlayerSettle({
                                    stationId: selectedStation.id,
                                    amount: share,
                                    mode: partialMode,
                                    note: `1 of ${s.playerCount} players settled early`,
                                  });
                                  setPartialConfirmOpen(false);
                                }}
                                className="h-8 px-3.5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                              >
                                Confirm {formatMoney(share, c)}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPartialConfirmOpen(false)}
                                className="h-8 px-2 text-xs text-ink-muted cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </section>

                  {/* Transfer Active Group */}
                  <section className="space-y-2.5 border-t border-hairline pt-4">
                    <h3 className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                      <MoveRight className="w-3.5 h-3.5" strokeWidth={1.6} />
                      Transfer Group to Open Station
                    </h3>
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        value={transferTargetId}
                        onChange={(e) => setTransferTargetId(e.target.value)}
                        aria-label="Target station for transfer"
                        className="flex-1 rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 text-ink"
                      >
                        <option value="">Select open station…</option>
                        {orderedStations
                          .filter((st) => st.id !== selectedStation.id && st.status === 'Available' && !st.activeSession)
                          .map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} ({st.kind})
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!transferTargetId}
                        onClick={() => {
                          onTransferSession(selectedStation.id, transferTargetId);
                          setTransferTargetId('');
                        }}
                        className="h-10 sm:h-9 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        Transfer
                      </button>
                    </div>
                  </section>

                  {/* Comp Minutes & Damage Fee Controls */}
                  {(onApplyCompMinutes || onUpdateDamageFee) && (
                    <section className="space-y-3 border-t border-hairline pt-4">
                      {onApplyCompMinutes && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-ink-muted inline-flex items-center gap-1.5">
                              <Gift className="w-3.5 h-3.5" strokeWidth={1.6} />
                              Comp / Free Minutes
                            </span>
                            {(selectedStation.activeSession.compMinutes ?? 0) > 0 && (
                              <span className="badge-running px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums">
                                {selectedStation.activeSession.compMinutes}m free
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {[5, 10, 15].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => onApplyCompMinutes(selectedStation.id, m)}
                                className="press-tactile flex-1 h-9 sm:h-8 rounded-full border border-hairline bg-surface-subtle text-xs font-mono tabular-nums text-ink hover:border-hairline-strong cursor-pointer"
                              >
                                +{m}m
                              </button>
                            ))}
                            {(selectedStation.activeSession.compMinutes ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onApplyCompMinutes(
                                    selectedStation.id,
                                    -(selectedStation.activeSession?.compMinutes ?? 0)
                                  )
                                }
                                className="h-9 sm:h-8 px-3 rounded-full text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {onUpdateDamageFee && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-ink-muted inline-flex items-center gap-1.5">
                              <ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.6} />
                              Damage / Breakage Fee
                            </span>
                            {(selectedStation.activeSession.damageFee ?? 0) > 0 && (
                              <span className="badge-danger px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums">
                                +{formatMoney(selectedStation.activeSession.damageFee ?? 0, c)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              placeholder={`Fee (${c})`}
                              value={damageDraft}
                              onChange={(e) => setDamageDraft(e.target.value)}
                              className="w-24 rounded-[10px] border border-hairline bg-surface-subtle px-2.5 py-2 font-mono tabular-nums text-ink"
                            />
                            <input
                              type="text"
                              placeholder="e.g. Broken stick / spilled drink"
                              value={damageNoteDraft}
                              onChange={(e) => setDamageNoteDraft(e.target.value)}
                              className="flex-1 min-w-0 rounded-[10px] border border-hairline bg-surface-subtle px-2.5 py-2 text-ink"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateDamageFee(
                                  selectedStation.id,
                                  Math.max(0, Number(damageDraft) || 0),
                                  damageNoteDraft
                                )
                              }
                              className="h-9 px-3 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer shrink-0"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {/* Walk-Away / Wrong-Tap Cancel (₹0 Void) */}
                  {(() => {
                    const elapsedMinsNow = getElapsedMs(selectedStation.activeSession!, nowMs) / 60000;
                    const inGrace = elapsedMinsNow <= graceVoidMins;
                    return (
                      <section className="space-y-2.5 border-t border-hairline pt-4">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className={inGrace ? 'badge-running px-2 py-0.5 rounded-full font-medium' : 'badge-paused px-2 py-0.5 rounded-full font-medium'}>
                            {inGrace
                              ? `Inside ${graceVoidMins}m grace · ${formatMoney(0, c)} void`
                              : `Past ${graceVoidMins}m grace · Owner PIN`}
                          </span>
                          <span className="font-mono tabular-nums text-ink-subtle">
                            {Math.floor(elapsedMinsNow)}m elapsed
                          </span>
                        </div>
                        {!confirmCancelOpen ? (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelOpen(true)}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-medium text-danger border border-rose-500/20 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Cancel Walk-Away / Wrong Tap ({formatMoney(0, c)})
                          </button>
                        ) : (
                          <div className="glass-well p-3 space-y-2.5 border-rose-500/30">
                            <p className="text-xs font-medium text-danger">
                              Cancel this session at {formatMoney(0, c)} and return controllers to Ready?
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {['Wrong tap', 'Walked out'].map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => setCancelReason(tag)}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                                    cancelReason === tag
                                      ? 'bg-rose-600 text-white border-transparent'
                                      : 'border-hairline bg-surface-subtle text-ink-muted hover:text-ink'
                                  }`}
                                >
                                  {tag}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={cancelReason}
                              onChange={(e) => setCancelReason(e.target.value)}
                              placeholder="Reason (logged in Audit Log)"
                              className="w-full rounded-[10px] border border-hairline bg-surface-subtle px-3 py-2 text-xs text-ink"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onCancelSession(selectedStation.id, cancelReason.trim() || 'Wrong tap');
                                  setConfirmCancelOpen(false);
                                  setCancelReason('Wrong tap');
                                }}
                                className="h-9 px-4 rounded-full bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                Confirm {formatMoney(0, c)} Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelOpen(false)}
                                className="h-9 px-3 text-xs text-ink-muted cursor-pointer"
                              >
                                Keep Running
                              </button>
                            </div>
                          </div>
                        )}
                      </section>
                    );
                  })()}
                </>
              ) : (
                <div className="glass-well p-5 space-y-4">
                  <p className="text-sm text-ink-muted">This station is currently available.</p>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedStation;
                      onSelectStation(null);
                      openStartDialog(target);
                    }}
                    className="press-tactile inline-flex items-center gap-2 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" /> Start Session
                  </button>
                </div>
              )}

              {/* Hourly Rate Override (Owner PIN guarded) */}
              <section className="space-y-2.5 border-t border-hairline pt-4">
                <h3 className="text-xs font-semibold text-ink-muted">Station Hourly Rate</h3>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={10}
                    value={rateDraft}
                    onChange={(e) => setRateDraft(e.target.value)}
                    className="w-28 rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono tabular-nums text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = Number(rateDraft);
                      if (val >= 10) onUpdateRate(selectedStation.id, Math.round(val));
                    }}
                    className="press-tactile h-11 sm:h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer"
                  >
                    Update Rate
                  </button>
                </div>
              </section>
            </div>

            {selectedStation.activeSession && (
              <div className="p-4 border-t border-hairline shrink-0 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-4">
                <button
                  type="button"
                  onClick={() => onOpenCheckout(selectedStation.id)}
                  className="press-tactile w-full inline-flex items-center justify-center gap-2 h-12 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-sm font-semibold cursor-pointer shadow-sm"
                >
                  <ReceiptText className="w-4 h-4" strokeWidth={1.8} />
                  Proceed to Checkout
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
