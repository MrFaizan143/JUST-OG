import React, { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import {
  MonitorPlay,
  Compass,
  Gamepad2,
  Package,
  Tag,
  ReceiptText,
  TrendingUp,
  Search,
  Lock,
  Unlock,
  Settings,
  MoreHorizontal,
  X,
  Sun,
  Moon,
  Plus,
  Undo2,
  Play,
  Coffee,
  Wallet,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { ThemeToggle } from './components/ThemeToggle';
import { SkeletonView } from './components/SkeletonView';
import { FloorView } from './components/FloorView';
import { CounterLockOverlay } from './components/CounterLockOverlay';
import type { CheckoutCompletionPayload } from './components/CheckoutDrawer';

const SetupView = lazy(() => import('./components/SetupView').then((m) => ({ default: m.SetupView })));
const GearView = lazy(() => import('./components/GearView').then((m) => ({ default: m.GearView })));
const StockView = lazy(() => import('./components/StockView').then((m) => ({ default: m.StockView })));
const OffersView = lazy(() => import('./components/OffersView').then((m) => ({ default: m.OffersView })));
const LedgerView = lazy(() => import('./components/LedgerView').then((m) => ({ default: m.LedgerView })));
const RoiView = lazy(() => import('./components/RoiView').then((m) => ({ default: m.RoiView })));
const CheckoutDrawer = lazy(() => import('./components/CheckoutDrawer').then((m) => ({ default: m.CheckoutDrawer })));
const ReceiptModal = lazy(() => import('./components/ReceiptModal').then((m) => ({ default: m.ReceiptModal })));
const CommandPalette = lazy(() => import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })));
const OnboardingModal = lazy(() => import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal })));
const PinGateModal = lazy(() => import('./components/PinGateModal').then((m) => ({ default: m.PinGateModal })));
import {
  generateCustomerToken,
  normalizePhone,
  resolveEffectiveHourlyRate,
  validateAndBuildPayment,
} from './domain/billing';
import { BRAND_DISPLAY, formatMoney, todayIsoDate } from './domain/brand';
import { loadDatabase, migrateDatabase, saveDatabase } from './domain/db';
import { buildZReportRecord, calculateZReport } from './domain/finance';
import { applyWastageToStock, deductStockForCart, restoreStockForItems } from './domain/inventory';
import { evaluateCampaignProgress } from './domain/offers';
import { createAuditEntry } from './domain/ownerAuth';
import { createSeedDatabase } from './domain/seed';
import { buildLiveLoungeFromSetup } from './domain/setupPlanner';
import {
  addSessionController,
  applyCompMinutes,
  cancelStationSession,
  extendStationSession,
  freezeAllStationsForPowerCut,
  freezeSessionController,
  getControllerSessionMinutes,
  getElapsedMs,
  getSessionGroupTotals,
  moveControllersToStation,
  removeSessionController,
  resumeAllStationsFromPowerCut,
  settleSelectedControllers,
  startStationSession,
  swapSessionController,
  togglePauseStation,
  transferStationSession,
  turnOffControllers,
  updateDamageFee,
} from './domain/stations';
import type {
  Asset,
  AssetStatus,
  BrandingConfig,
  Customer,
  ExpenseKind,
  ExpensePaymentMethod,
  LoungeDatabase,
  MembershipTier,
  NavTab,
  PaymentMode,
  SessionCartItem,
  SessionMode,
  SetupPlannerState,
  Station,
  StockItem,
  TransactionRecord,
} from './domain/types';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
  { id: 'floor', label: 'Floor', icon: MonitorPlay },
  { id: 'setup', label: 'Setup', icon: Compass },
  { id: 'gear', label: 'Gear', icon: Gamepad2 },
  { id: 'stock', label: 'Stock', icon: Package },
  { id: 'offers', label: 'Offers', icon: Tag },
  { id: 'ledger', label: 'Ledger', icon: ReceiptText },
  { id: 'roi', label: 'ROI', icon: TrendingUp },
];

const MOBILE_PRIMARY_NAV: NavTab[] = ['floor', 'setup', 'gear', 'ledger', 'roi'];

interface PinRequest {
  title: string;
  description: string;
  requireReason: boolean;
  onApproved: (reason: string) => void;
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function App() {
  const [db, setDb] = useState<LoungeDatabase | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('floor');
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isOwnerMode, setIsOwnerMode] = useState(false);
  const [counterLocked, setCounterLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('justog-counter-locked') === '1';
    } catch {
      return false;
    }
  });

  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [checkoutStationId, setCheckoutStationId] = useState<string | null>(null);
  const [checkoutSelectedCtrlIds, setCheckoutSelectedCtrlIds] = useState<string[] | undefined>(undefined);
  const [receiptTx, setReceiptTx] = useState<TransactionRecord | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [quickStartTrigger, setQuickStartTrigger] = useState(0);
  const [pinRequest, setPinRequest] = useState<PinRequest | null>(null);
  const [showAddFirstStation, setShowAddFirstStation] = useState(false);
  const [newStationName, setNewStationName] = useState('TV 1');
  const [newStationKind, setNewStationKind] = useState<Station['kind']>('PS5');
  const [newStationRate, setNewStationRate] = useState(50);
  const [newStationPoolCount, setNewStationPoolCount] = useState(4);
  const [toast, setToast] = useState<{ message: string; canUndo: boolean } | null>(null);

  const toastTimer = useRef<number | null>(null);
  const undoDbRef = useRef<LoungeDatabase | null>(null);
  const dbRef = useRef<LoungeDatabase | null>(null);
  const checkoutInFlightRef = useRef(false);
  const walkInInFlightRef = useRef(false);
  dbRef.current = db;

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const showToast = useCallback((message: string, undoSnapshot: LoungeDatabase | null = null) => {
    undoDbRef.current = undoSnapshot;
    setToast({ message, canUndo: Boolean(undoSnapshot) });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      undoDbRef.current = null;
    }, undoSnapshot ? 4000 : 2600);
  }, []);

  const handleUndo = useCallback(() => {
    const snap = undoDbRef.current;
    if (!snap) return;
    undoDbRef.current = null;
    setDb(snap);
    void saveDatabase(snap);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ message: 'Action undone', canUndo: false });
    toastTimer.current = window.setTimeout(() => setToast(null), 1800);
  }, []);

  // Pause continuous decorative CSS animations when tab is hidden
  useEffect(() => {
    const syncVisibility = () => {
      if (document.visibilityState === 'hidden') {
        document.documentElement.setAttribute('data-page-hidden', 'true');
      } else {
        document.documentElement.removeAttribute('data-page-hidden');
      }
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  // Load IndexedDB on boot and preserve counter lock state across refreshes
  useEffect(() => {
    let active = true;
    loadDatabase().then((loaded) => {
      if (!active) return;
      setDb(loaded);
      let storedLocked = false;
      try {
        storedLocked = localStorage.getItem('justog-counter-locked') === '1';
      } catch {
        // ignore
      }
      if (loaded.branding.counterLocked || storedLocked) {
        setCounterLocked(true);
        try {
          localStorage.setItem('justog-counter-locked', '1');
        } catch {
          // ignore
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 1s live timer tick for tabular-nums station timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Global Ctrl/Cmd+K shortcut (blocked when Counter Guard is locked)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (counterLocked) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [counterLocked]);

  // Commit state updates + persist to IndexedDB
  const commit = useCallback((updater: (prev: LoungeDatabase) => LoungeDatabase) => {
    setDb((prev) => {
      if (!prev) return prev;
      const next = { ...updater(prev), updatedAt: Date.now() };
      void saveDatabase(next);
      return next;
    });
  }, []);

  const requireOwner = useCallback(
    (actionLabel: string, cb: (reason: string) => void, requireReason = true) => {
      setPinRequest({
        title: actionLabel,
        description: requireReason
          ? 'Enter Owner PIN and reason to record in the immutable Audit Log.'
          : 'Enter Owner PIN to unlock protected owner controls.',
        requireReason,
        onApproved: (reason) => {
          setPinRequest(null);
          setIsOwnerMode(true);
          cb(reason);
        },
      });
    },
    []
  );

  const handleLockCounterNow = useCallback(() => {
    setCounterLocked(true);
    setIsOwnerMode(false);
    setPaletteOpen(false);
    setSettingsOpen(false);
    setMoreSheetOpen(false);
    setQuickSheetOpen(false);
    setPinRequest(null);
    setCheckoutStationId(null);
    setSelectedStationId(null);
    try {
      localStorage.setItem('justog-counter-locked', '1');
    } catch {
      // ignore
    }
    commit((prev) => {
      const audit = createAuditEntry({
        actor: 'Staff',
        action: 'COUNTER_LOCK',
        target: 'Counter Guard',
        reason: 'Screen locked',
        detail: 'Controls locked behind Counter Guard overlay.',
      });
      return {
        ...prev,
        branding: { ...prev.branding, counterLocked: true },
        auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
      };
    });
  }, [commit]);

  const handleUnlockCounter = useCallback(
    (method: 'biometric' | 'pin') => {
      setCounterLocked(false);
      setIsOwnerMode(true);
      try {
        localStorage.removeItem('justog-counter-locked');
      } catch {
        // ignore
      }
      commit((prev) => {
        const audit = createAuditEntry({
          actor: 'Owner',
          action: 'COUNTER_UNLOCK',
          target: 'Counter Guard',
          reason: method === 'biometric' ? 'Fingerprint / Face ID' : 'Owner PIN',
          detail: 'Counter Guard unlocked.',
        });
        return {
          ...prev,
          branding: { ...prev.branding, counterLocked: false },
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast(method === 'biometric' ? 'Unlocked with Biometrics' : 'Unlocked with PIN');
    },
    [commit, showToast]
  );

  // Inactivity Auto-Lock timer
  useEffect(() => {
    const secs = db?.branding.autoLockSeconds ?? 0;
    if (!db || secs <= 0 || counterLocked) return;
    let timer = window.setTimeout(handleLockCounterNow, secs * 1000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(handleLockCounterNow, secs * 1000);
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [db, db?.branding.autoLockSeconds, counterLocked, handleLockCounterNow]);

  const handleToggleOwnerLock = useCallback(() => {
    if (isOwnerMode) {
      setIsOwnerMode(false);
      showToast('Locked to Staff Mode');
    } else {
      requireOwner('Unlock Owner Mode', () => showToast('Owner Mode unlocked'), false);
    }
  }, [isOwnerMode, requireOwner, showToast]);

  const triggerThemeToggle = useCallback(() => {
    const next: 'light' | 'dark' = theme === 'dark' ? 'light' : 'dark';
    if (next === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    try {
      localStorage.setItem('justog-theme', next);
    } catch {
      // ignore
    }
    setTheme(next);
  }, [theme]);

  // Cross-station stock reservations held inside active session carts
  const reservedBySku = useMemo(() => {
    const map: Record<string, number> = {};
    if (!db) return map;
    for (const st of db.stations) {
      if (!st.activeSession) continue;
      for (const item of st.activeSession.cart) {
        map[item.skuId] = (map[item.skuId] ?? 0) + item.qty;
      }
    }
    return map;
  }, [db]);

  // Live Open Tab total for mobile compact header
  const liveOpenTab = useMemo(() => {
    if (!db) return 0;
    return db.stations.reduce((sum, st) => {
      if (!st.activeSession) return sum;
      const totals = getSessionGroupTotals({
        session: st.activeSession,
        assets: db.assets,
        now: nowMs,
        billingMode: db.branding.billingMode,
        roundingRule: db.branding.roundingRule,
        graceMinutes: db.branding.graceMinutes,
        minCharge: db.branding.minCharge,
      });
      return sum + totals.grandSubtotal;
    }, 0);
  }, [db, nowMs]);

  // --- Floor & Session Handlers ---
  const handleStartSession = useCallback(
    (params: {
      stationId: string;
      mode: SessionMode;
      presetMinutes: number | null;
      customerName: string;
      customerPhone: string;
      playerCount: number;
      controllerAssetIds: string[];
      controllerPlayerNames?: Record<string, string>;
      useControllerPoolBilling?: boolean;
    }) => {
      const snap = dbRef.current;
      const preCheck = snap?.stations.find((s) => s.id === params.stationId);
      if (!preCheck || preCheck.activeSession || preCheck.status !== 'Available') {
        showToast('Station is already occupied');
        return;
      }
      commit((prev) => {
        const station = prev.stations.find((s) => s.id === params.stationId);
        if (!station || station.activeSession || station.status !== 'Available') return prev;
        const allowedControllerIds = params.controllerAssetIds.filter((cid) => {
          const asset = prev.assets.find((a) => a.id === cid);
          return asset && asset.category === 'Controller' && (asset.status === 'Ready' || asset.status === 'Charging');
        });
        const controllerTagsById: Record<string, string> = {};
        for (const cid of allowedControllerIds) {
          const asset = prev.assets.find((a) => a.id === cid);
          if (asset) controllerTagsById[cid] = asset.tag;
        }
        const poolMode = Boolean(params.useControllerPoolBilling && allowedControllerIds.length > 0);
        const baseRate = poolMode
          ? prev.branding.perControllerHourlyRate ?? station.hourlyRate
          : station.hourlyRate;
        const { effectiveRate } = resolveEffectiveHourlyRate(baseRate, prev.branding);
        const normPhone = normalizePhone(params.customerPhone);
        const matched = normPhone
          ? prev.customers.find((c) => normalizePhone(c.phone) === normPhone)
          : undefined;
        const token = normPhone ? generateCustomerToken(normPhone) : '';

        const updatedStation = startStationSession({
          station,
          mode: params.mode,
          presetMinutes: params.presetMinutes,
          hourlyRateSnapshot: effectiveRate,
          customerName: params.customerName || matched?.name || '',
          customerPhone: normPhone,
          customerToken: token,
          customerId: matched?.id ?? null,
          playerCount: params.playerCount,
          controllerAssetIds: allowedControllerIds,
          controllerPlayerNames: params.controllerPlayerNames,
          controllerTagsById,
          useControllerPoolBilling: poolMode,
        });

        const nextAssets = prev.assets.map((a) =>
          allowedControllerIds.includes(a.id)
            ? { ...a, status: 'In Session' as const, stationId: station.id, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0 }
            : a
        );

        return {
          ...prev,
          stations: prev.stations.map((s) => (s.id === station.id ? updatedStation : s)),
          assets: nextAssets,
        };
      });
      showToast('Session started', snap);
    },
    [commit, showToast]
  );

  const handleTogglePause = useCallback(
    (stationId: string) => {
      const snap = dbRef.current;
      const target = snap?.stations.find((s) => s.id === stationId);
      const wasRunning = target?.status === 'Running';
      const execute = () => {
        commit((prev) => ({
          ...prev,
          stations: prev.stations.map((s) => (s.id === stationId ? togglePauseStation(s) : s)),
        }));
        showToast(wasRunning ? 'Session paused' : 'Session resumed', snap);
      };
      if (snap?.branding.requirePinForTimerStop && !isOwnerMode) {
        requireOwner(
          wasRunning ? `Pause ${target?.name ?? 'session'}` : `Resume ${target?.name ?? 'session'}`,
          execute,
          false
        );
      } else {
        execute();
      }
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  const handleTogglePowerCut = useCallback(() => {
    const snap = dbRef.current;
    if (!snap) return;
    const isActive = Boolean(snap.branding.powerCutActive);
    const now = Date.now();
    if (!isActive) {
      commit((prev) => {
        const { stations, frozenIds } = freezeAllStationsForPowerCut(prev.stations, now);
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'POWER_CUT_FREEZE',
          target: 'All Running Stations',
          reason: 'Power cut outage',
          detail: `Froze ${frozenIds.length} running station(s) simultaneously.`,
        });
        return {
          ...prev,
          stations,
          branding: {
            ...prev.branding,
            powerCutActive: true,
            powerCutAt: now,
            powerCutStationIds: frozenIds,
          },
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast('Power Cut: All running timers frozen');
    } else {
      commit((prev) => {
        const frozenIds = prev.branding.powerCutStationIds ?? [];
        const stations = resumeAllStationsFromPowerCut(prev.stations, frozenIds, now);
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'POWER_CUT_RESUME',
          target: 'Frozen Stations',
          reason: 'Power restored',
          detail: `Resumed ${frozenIds.length || 'paused'} station(s) without charging outage duration.`,
        });
        return {
          ...prev,
          stations,
          branding: {
            ...prev.branding,
            powerCutActive: false,
            powerCutAt: null,
            powerCutStationIds: [],
          },
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast('Power restored: Timers resumed');
    }
  }, [commit, isOwnerMode, showToast]);

  const handleFreezeController = useCallback(
    (stationId: string, assetId: string) => {
      let tag = assetId;
      commit((prev) => {
        const st = prev.stations.find((s) => s.id === stationId);
        if (!st) return prev;
        tag = prev.assets.find((a) => a.id === assetId)?.tag ?? assetId;
        const res = freezeSessionController({ station: st, assets: prev.assets, assetId });
        if (!res.ok) return prev;
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'CONTROLLER_FREEZE',
          target: `${st.name} · ${tag}`,
          reason: 'Low battery — frozen OFF',
          detail: `Moved ${tag} to Charging dock without resetting station timer.`,
        });
        return {
          ...prev,
          stations: prev.stations.map((s) => (s.id === stationId ? res.station : s)),
          assets: res.assets,
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast(`${tag} turned OFF → Charging`);
    },
    [commit, isOwnerMode, showToast]
  );

  const handleTurnOffControllers = useCallback(
    (stationId: string, assetIds: string[], sendTo: 'Charging' | 'Ready') => {
      if (assetIds.length === 0) return;
      const snap = dbRef.current;
      const target = snap?.stations.find((s) => s.id === stationId);
      const execute = () => {
        let frozenTotal = 0;
        let tags: string[] = [];
        commit((prev) => {
          const st = prev.stations.find((s) => s.id === stationId);
          if (!st || !st.activeSession) return prev;
          tags = assetIds.map((id) => prev.assets.find((a) => a.id === id)?.tag ?? id);
          const res = turnOffControllers({
            station: st,
            assets: prev.assets,
            assetIds,
            sendTo,
            billingMode: prev.branding.billingMode,
            roundingRule: prev.branding.roundingRule,
          });
          if (!res.ok) return prev;
          frozenTotal = res.frozenTotal;
          const audit = createAuditEntry({
            actor: isOwnerMode ? 'Owner' : 'Staff',
            action: 'CONTROLLER_OFF',
            target: `${st.name} · ${tags.join(', ')}`,
            reason: `Turned OFF → ${sendTo}`,
            detail: `Frozen exact bill ${formatMoney(res.frozenTotal, prev.branding.currency)}. Remaining controllers stay live.`,
          });
          return {
            ...prev,
            stations: prev.stations.map((s) => (s.id === stationId ? res.station : s)),
            assets: res.assets,
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast(
          tags.length === 1
            ? `${tags[0]} OFF (${formatMoney(frozenTotal, snap?.branding.currency ?? '₹')})`
            : `${assetIds.length} controllers OFF (${formatMoney(frozenTotal, snap?.branding.currency ?? '₹')})`
        );
      };

      if (snap?.branding.requirePinForTimerStop && !isOwnerMode) {
        requireOwner(`Turn off ${assetIds.length} controller(s) on ${target?.name ?? 'TV'}`, execute, false);
      } else {
        execute();
      }
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  const handleMoveSplitControllers = useCallback(
    (fromStationId: string, toStationId: string, assetIds: string[]) => {
      if (assetIds.length === 0) return;
      const snap = dbRef.current;
      const fromSt = snap?.stations.find((s) => s.id === fromStationId);
      const toSt = snap?.stations.find((s) => s.id === toStationId);
      if (!fromSt?.activeSession || !toSt || toSt.status === 'Maintenance') {
        showToast('Choose an available or active TV');
        return;
      }
      let movedTags: string[] = [];
      let sourceEmptied = false;
      commit((prev) => {
        const from = prev.stations.find((s) => s.id === fromStationId);
        const to = prev.stations.find((s) => s.id === toStationId);
        if (!from || !to) return prev;
        const res = moveControllersToStation({
          fromStation: from,
          toStation: to,
          assets: prev.assets,
          assetIds,
          defaultHourlyRate: prev.branding.perControllerHourlyRate ?? to.hourlyRate,
        });
        if (!res.ok) {
          showToast(res.error ?? 'Could not move controllers');
          return prev;
        }
        movedTags = res.movedTags;
        sourceEmptied = !res.fromStation.activeSession;
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'CONTROLLERS_MOVE',
          target: `${from.name} → ${to.name}`,
          reason: 'Move / Split controllers',
          detail: `Moved ${res.movedTags.join(', ')} preserving exact timers & accrued bills.`,
        });
        return {
          ...prev,
          stations: prev.stations.map((s) =>
            s.id === fromStationId ? res.fromStation : s.id === toStationId ? res.toStation : s
          ),
          assets: res.assets,
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      if (sourceEmptied) setSelectedStationId(toStationId);
      showToast(`Moved ${movedTags.join(', ')} → ${toSt.name}`);
    },
    [commit, isOwnerMode, showToast]
  );

  const handleApplyCompMinutes = useCallback(
    (stationId: string, addMinutes: number) => {
      const execute = (reason: string) => {
        commit((prev) => {
          const st = prev.stations.find((s) => s.id === stationId);
          if (!st || !st.activeSession) return prev;
          const updated = applyCompMinutes(st, addMinutes);
          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'COMP_MINUTES',
            target: st.name,
            reason: reason || (addMinutes >= 0 ? `Granted +${addMinutes}m comp time` : 'Cleared comp minutes'),
            detail: `Comp balance: ${updated.activeSession?.compMinutes ?? 0}m`,
          });
          return {
            ...prev,
            stations: prev.stations.map((s) => (s.id === stationId ? updated : s)),
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast(addMinutes >= 0 ? `Added +${addMinutes}m free comp` : 'Comp minutes cleared');
      };
      if (!isOwnerMode) requireOwner(addMinutes >= 0 ? `Grant +${addMinutes}m comp time` : 'Clear comp minutes', execute, true);
      else execute(addMinutes >= 0 ? `Owner added +${addMinutes}m comp time` : 'Owner cleared comp minutes');
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  const handleUpdateDamageFee = useCallback(
    (stationId: string, amount: number, note: string) => {
      const execute = (reason: string) => {
        commit((prev) => {
          const st = prev.stations.find((s) => s.id === stationId);
          if (!st || !st.activeSession) return prev;
          const updated = updateDamageFee(st, amount, note);
          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'DAMAGE_FEE',
            target: st.name,
            reason: reason || note || 'Damage / breakage fee',
            detail: `Set damage fee to ${formatMoney(amount, prev.branding.currency)}`,
          });
          return {
            ...prev,
            stations: prev.stations.map((s) => (s.id === stationId ? updated : s)),
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast(amount > 0 ? 'Damage fee saved' : 'Damage fee cleared');
      };
      if (!isOwnerMode) requireOwner('Set damage / breakage fee', execute, true);
      else execute(note || 'Owner updated damage fee');
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  const handleExtend = useCallback(
    (stationId: string, minutes: number) => {
      const snap = dbRef.current;
      commit((prev) => ({
        ...prev,
        stations: prev.stations.map((s) => (s.id === stationId ? extendStationSession(s, minutes) : s)),
      }));
      showToast(`Extended +${minutes}m`, snap);
    },
    [commit, showToast]
  );

  const handleAddCartItem = useCallback(
    (stationId: string, sku: StockItem, delta: number) => {
      commit((prev) => {
        const liveSku = prev.stock.find((i) => i.id === sku.id);
        if (!liveSku) return prev;
        const reservedElsewhere = prev.stations.reduce((sum, st) => {
          if (st.id === stationId || !st.activeSession) return sum;
          const match = st.activeSession.cart.find((c) => c.skuId === sku.id);
          return sum + (match?.qty ?? 0);
        }, 0);
        const maxForStation = Math.max(0, liveSku.stockQty - reservedElsewhere);

        return {
          ...prev,
          stations: prev.stations.map((s) => {
            if (s.id !== stationId || !s.activeSession) return s;
            const cart = [...s.activeSession.cart];
            const idx = cart.findIndex((i) => i.skuId === sku.id);
            if (idx === -1) {
              if (delta <= 0 || maxForStation <= 0) return s;
              cart.push({
                skuId: liveSku.id,
                name: liveSku.name,
                qty: 1,
                unitSellPrice: liveSku.sellPrice,
                unitCostPrice: liveSku.costPrice,
              });
            } else {
              const nextQty = Math.min(maxForStation, cart[idx].qty + delta);
              if (nextQty <= 0) cart.splice(idx, 1);
              else cart[idx] = { ...cart[idx], qty: nextQty };
            }
            return { ...s, activeSession: { ...s.activeSession, cart } };
          }),
        };
      });
    },
    [commit]
  );

  const handleCancelSession = useCallback(
    (stationId: string, reason: string) => {
      const snap = dbRef.current;
      const target = snap?.stations.find((s) => s.id === stationId);
      if (!target || !target.activeSession) return;
      const elapsedMins = getElapsedMs(target.activeSession) / 60000;
      const graceMins = Math.max(0, snap?.branding.voidGraceMinutes ?? 3);
      const execute = (auditReason: string) => {
        commit((prev) => {
          const st = prev.stations.find((s) => s.id === stationId);
          if (!st || !st.activeSession) return prev;
          const cancelled = cancelStationSession(st, prev.assets);
          if (!cancelled.ok) return prev;
          const audit = createAuditEntry({
            actor: isOwnerMode || elapsedMins > graceMins ? 'Owner' : 'Staff',
            action: 'SESSION_CANCEL',
            target: st.name,
            reason: auditReason.trim() || reason.trim() || 'Wrong tap',
            detail: `Cancelled active session (${Math.floor(elapsedMins)}m) at ₹0. Controllers returned to Ready.`,
          });
          return {
            ...prev,
            stations: prev.stations.map((s) => (s.id === stationId ? cancelled.station : s)),
            assets: cancelled.assets,
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        setSelectedStationId((cur) => (cur === stationId ? null : cur));
        showToast('Session cancelled (₹0)');
      };

      const needsOwner =
        !isOwnerMode && (elapsedMins > graceMins || Boolean(snap?.branding.requirePinForTimerStop));
      if (needsOwner) {
        requireOwner(`Void ${target.name} session (₹0)`, (r) => execute(r || reason), true);
      } else {
        execute(reason);
      }
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  const handleTransferSession = useCallback(
    (fromStationId: string, toStationId: string) => {
      const snap = dbRef.current;
      const fromSt = snap?.stations.find((s) => s.id === fromStationId);
      const toSt = snap?.stations.find((s) => s.id === toStationId);
      if (!fromSt?.activeSession || !toSt || toSt.activeSession || toSt.status !== 'Available') {
        showToast('Target station is not available');
        return;
      }
      commit((prev) => {
        const from = prev.stations.find((s) => s.id === fromStationId);
        const to = prev.stations.find((s) => s.id === toStationId);
        if (!from || !to) return prev;
        const moved = transferStationSession({ fromStation: from, toStation: to, assets: prev.assets });
        if (!moved.ok) return prev;
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'STATION_TRANSFER',
          target: `${from.name} → ${to.name}`,
          reason: 'Group moved mid-session',
          detail: `Transferred elapsed timer, paused time, controllers, and ${from.activeSession?.cart.length ?? 0} cart line(s).`,
        });
        return {
          ...prev,
          stations: prev.stations.map((s) =>
            s.id === fromStationId ? moved.fromStation : s.id === toStationId ? moved.toStation : s
          ),
          assets: moved.assets,
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      setSelectedStationId(toStationId);
      showToast(`Moved to ${toSt.name}`);
    },
    [commit, isOwnerMode, showToast]
  );

  const handleAddSessionController = useCallback(
    (stationId: string, assetId: string) => {
      let errorMsg: string | null = null;
      commit((prev) => {
        const st = prev.stations.find((s) => s.id === stationId);
        if (!st) return prev;
        const res = addSessionController({ station: st, assets: prev.assets, assetId });
        if (!res.ok) {
          errorMsg = res.error ?? 'Could not add controller';
          return prev;
        }
        return {
          ...prev,
          stations: prev.stations.map((s) => (s.id === stationId ? res.station : s)),
          assets: res.assets,
        };
      });
      if (errorMsg) showToast(errorMsg);
      else showToast('Controller added');
    },
    [commit, showToast]
  );

  const handleRemoveSessionController = useCallback(
    (stationId: string, assetId: string) => {
      let errorMsg: string | null = null;
      commit((prev) => {
        const st = prev.stations.find((s) => s.id === stationId);
        if (!st) return prev;
        const res = removeSessionController({ station: st, assets: prev.assets, assetId, sendTo: 'Ready' });
        if (!res.ok) {
          errorMsg = res.error ?? 'Could not remove controller';
          return prev;
        }
        return {
          ...prev,
          stations: prev.stations.map((s) => (s.id === stationId ? res.station : s)),
          assets: res.assets,
        };
      });
      if (errorMsg) showToast(errorMsg);
      else showToast('Controller returned to Ready');
    },
    [commit, showToast]
  );

  const handleUpdatePlayerCount = useCallback(
    (stationId: string, nextCount: number) => {
      const safeCount = Math.max(1, Math.min(12, Math.round(nextCount)));
      commit((prev) => ({
        ...prev,
        stations: prev.stations.map((s) =>
          s.id === stationId && s.activeSession
            ? { ...s, activeSession: { ...s.activeSession, playerCount: safeCount } }
            : s
        ),
      }));
    },
    [commit]
  );

  const handlePartialPlayerSettle = useCallback(
    (params: { stationId: string; amount: number; mode: 'Cash' | 'UPI'; note: string }) => {
      const safeAmt = Number.isFinite(params.amount) ? Math.max(0, Math.round(params.amount)) : 0;
      if (safeAmt <= 0) return;
      const now = Date.now();
      const rand = Math.random().toString(36).slice(2, 5);
      commit((prev) => {
        const st = prev.stations.find((s) => s.id === params.stationId);
        if (!st || !st.activeSession) return prev;
        const pay = validateAndBuildPayment({
          mode: params.mode,
          grandTotal: safeAmt,
          cashInput: params.mode === 'Cash' ? safeAmt : 0,
          upiInput: params.mode === 'UPI' ? safeAmt : 0,
          utrRef: '',
          availablePrepaidMinutes: 0,
          hourlyRate: 0,
          billableMinutes: 0,
        }).payment;
        const receiptNo = `JOG-${prev.receiptSequence}`;
        const tx: TransactionRecord = {
          id: `tx-ps-${now}-${rand}`,
          receiptNo,
          createdAt: now,
          type: 'session',
          stationId: st.id,
          stationName: `${st.name} (Partial)`,
          customerId: null,
          customerName: params.note.trim() || 'Leaving Player',
          customerPhone: '',
          customerToken: '',
          durationMinutes: 0,
          billableMinutes: 0,
          rewardMinutesApplied: 0,
          hourlyRate: st.activeSession.hourlyRateSnapshot,
          gamingSubtotal: safeAmt,
          stockSubtotal: 0,
          cogsTotal: 0,
          discountPercent: 0,
          discountAmount: 0,
          discountReason: '',
          gstAmount: 0,
          grandTotal: safeAmt,
          payment: pay,
          items: [
            {
              label: `Early settle — 1 player (${st.name})`,
              qty: 1,
              unitPrice: safeAmt,
              unitCost: 0,
              total: safeAmt,
              type: 'gaming',
            },
          ],
          status: 'Completed',
          voidReason: '',
          voidedAt: null,
          handledBy: isOwnerMode ? 'Owner' : 'Staff',
        };
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'PARTIAL_SETTLE',
          target: `${st.name} (${receiptNo})`,
          reason: params.note.trim() || 'One player left early',
          detail: `Collected ${formatMoney(safeAmt, prev.branding.currency)} via ${params.mode}`,
        });
        return {
          ...prev,
          stations: prev.stations.map((s) =>
            s.id === params.stationId && s.activeSession
              ? {
                  ...s,
                  activeSession: {
                    ...s.activeSession,
                    partialSettledAmount: (s.activeSession.partialSettledAmount ?? 0) + safeAmt,
                    partialSettledPlayers: (s.activeSession.partialSettledPlayers ?? 0) + 1,
                    playerCount: Math.max(1, s.activeSession.playerCount - 1),
                  },
                }
              : s
          ),
          transactions: [tx, ...prev.transactions],
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          receiptSequence: prev.receiptSequence + 1,
        };
      });
      showToast(`Settled ${formatMoney(safeAmt, dbRef.current?.branding.currency ?? '₹')} (${params.mode})`);
    },
    [commit, isOwnerMode, showToast]
  );

  const handleSwapController = useCallback(
    (params: {
      stationId: string;
      fromAssetId: string | null;
      toAssetId: string;
      reason: string;
      sendOldTo: 'Charging' | 'Maintenance' | 'Ready';
    }) => {
      commit((prev) => {
        const station = prev.stations.find((s) => s.id === params.stationId);
        if (!station) return prev;
        const swapped = swapSessionController({
          station,
          assets: prev.assets,
          fromAssetId: params.fromAssetId,
          toAssetId: params.toAssetId,
          reason: params.reason,
          sendOldTo: params.sendOldTo,
        });
        if (!swapped.ok) return prev;

        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'CONTROLLER_SWAP',
          target: station.name,
          reason: params.reason || 'Mid-session swap',
          detail: `Swapped to ${prev.assets.find((a) => a.id === params.toAssetId)?.tag ?? params.toAssetId} without resetting timer.`,
        });

        return {
          ...prev,
          stations: prev.stations.map((s) => (s.id === station.id ? swapped.station : s)),
          assets: swapped.assets,
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
    },
    [commit, isOwnerMode]
  );

  const handleUpdateRate = useCallback(
    (stationId: string, newRate: number) => {
      const execute = (reason: string) => {
        commit((prev) => {
          const st = prev.stations.find((s) => s.id === stationId);
          if (!st) return prev;
          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'RATE_EDIT',
            target: st.name,
            reason,
            detail: `${prev.branding.currency}${st.hourlyRate}/hr → ${prev.branding.currency}${newRate}/hr`,
          });
          return {
            ...prev,
            stations: prev.stations.map((s) => (s.id === stationId ? { ...s, hourlyRate: newRate } : s)),
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast('Hourly rate updated');
      };

      if (!isOwnerMode) requireOwner('Edit station hourly rate', execute, true);
      else execute('Owner adjusted station rate');
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  const handleCompleteCheckout = useCallback(
    (payload: CheckoutCompletionPayload): TransactionRecord | null => {
      if (checkoutInFlightRef.current) return null;
      const latest = dbRef.current;
      if (!latest) return null;
      const station = latest.stations.find((s) => s.id === payload.stationId);
      if (!station || !station.activeSession) return null;

      checkoutInFlightRef.current = true;
      try {
        const session = station.activeSession;
        const matched = payload.matchedCustomerId
          ? latest.customers.find((c) => c.id === payload.matchedCustomerId) ?? null
          : null;

        const paymentCheck = validateAndBuildPayment({
          mode: payload.paymentMode,
          grandTotal: payload.grandTotal,
          cashInput: payload.cashInput,
          upiInput: payload.upiInput,
          udhaarInput: payload.udhaarInput,
          prepaidInput: payload.prepaidInput,
          utrRef: payload.utrRef,
          availablePrepaidMinutes: matched?.prepaidMinutes ?? 0,
          hourlyRate: session.hourlyRateSnapshot,
          billableMinutes: payload.billableMinutes,
        });
        if (!paymentCheck.ok) {
          showToast(paymentCheck.error ?? 'Payment check failed');
          return null;
        }

        const now = Date.now();
        const rand = Math.random().toString(36).slice(2, 5);
        const receiptNo = `JOG-${latest.receiptSequence}`;
        const isPartialCtrl = Boolean(payload.selectedControllerIds && payload.selectedControllerIds.length > 0);
        const ctrlLines = payload.controllerLineItems ?? [];
        const txItems =
          ctrlLines.length > 0
            ? [
                ...ctrlLines.map((cl) => ({
                  label: `${cl.label} (${cl.minutes}m @ ${formatMoney(cl.hourlyRate, latest.branding.currency)}/hr)`,
                  qty: 1,
                  unitPrice: cl.charge,
                  unitCost: 0,
                  total: cl.charge,
                  type: 'gaming' as const,
                })),
                ...(!isPartialCtrl && (payload.damageFee ?? 0) > 0
                  ? [
                      {
                        label: `Damage Fee${payload.damageNote ? ` · ${payload.damageNote}` : ''}`,
                        qty: 1,
                        unitPrice: payload.damageFee ?? 0,
                        unitCost: 0,
                        total: payload.damageFee ?? 0,
                        type: 'gaming' as const,
                      },
                    ]
                  : []),
                ...(!isPartialCtrl
                  ? session.cart.map((item) => ({
                      label: item.name,
                      qty: item.qty,
                      unitPrice: item.unitSellPrice,
                      unitCost: item.unitCostPrice,
                      total: item.qty * item.unitSellPrice,
                      type: 'stock' as const,
                      skuId: item.skuId,
                    }))
                  : []),
              ]
            : [
                {
                  label: `${station.name} (${payload.billableMinutes}m @ ${formatMoney(session.hourlyRateSnapshot, latest.branding.currency)}/hr)${(payload.compMinutesApplied ?? 0) > 0 ? ` · -${payload.compMinutesApplied}m comp` : ''}`,
                  qty: 1,
                  unitPrice: payload.gamingSubtotal,
                  unitCost: 0,
                  total: payload.gamingSubtotal,
                  type: 'gaming' as const,
                },
                ...((payload.damageFee ?? 0) > 0
                  ? [
                      {
                        label: `Damage Fee${payload.damageNote ? ` · ${payload.damageNote}` : ''}`,
                        qty: 1,
                        unitPrice: payload.damageFee ?? 0,
                        unitCost: 0,
                        total: payload.damageFee ?? 0,
                        type: 'gaming' as const,
                      },
                    ]
                  : []),
                ...session.cart.map((item) => ({
                  label: item.name,
                  qty: item.qty,
                  unitPrice: item.unitSellPrice,
                  unitCost: item.unitCostPrice,
                  total: item.qty * item.unitSellPrice,
                  type: 'stock' as const,
                  skuId: item.skuId,
                })),
              ];

        const tx: TransactionRecord = {
          id: `tx-${now}-${rand}`,
          receiptNo,
          createdAt: now,
          type: 'session',
          stationId: station.id,
          stationName: isPartialCtrl
            ? `${station.name} (${ctrlLines.map((c) => c.tag).join(', ')})`
            : station.name,
          customerId: matched?.id ?? (payload.customerPhone ? `cust-${now}-${rand}` : null),
          customerName: payload.customerName,
          customerPhone: payload.customerPhone,
          customerToken: payload.customerToken,
          durationMinutes: payload.rawMinutes,
          billableMinutes: payload.billableMinutes,
          rewardMinutesApplied: payload.rewardMinutesApplied,
          hourlyRate: session.hourlyRateSnapshot,
          gamingSubtotal: payload.gamingSubtotal,
          stockSubtotal: payload.stockSubtotal,
          cogsTotal: payload.cogsTotal,
          discountPercent: payload.discountPercent,
          discountAmount: payload.discountAmount,
          discountReason: payload.discountReason,
          gstAmount: payload.gstAmount,
          grandTotal: payload.grandTotal,
          payment: paymentCheck.payment,
          items: txItems,
          status: 'Completed',
          voidReason: '',
          voidedAt: null,
          handledBy: isOwnerMode ? 'Owner' : 'Staff',
        };

        let stationFreed = false;
        commit((prev) => {
          const liveStation = prev.stations.find((s) => s.id === payload.stationId);
          if (!liveStation || !liveStation.activeSession || liveStation.activeSession.id !== session.id) {
            return prev;
          }
          const activeCampaign = prev.campaigns.find((c) => c.active) ?? null;
          let nextCustomers = [...prev.customers];
          let nextCampaigns = [...prev.campaigns];

          if (payload.customerPhone) {
            const existingIdx = nextCustomers.findIndex(
              (c) => normalizePhone(c.phone) === payload.customerPhone
            );
            const baseCustomer: Customer =
              existingIdx >= 0
                ? nextCustomers[existingIdx]
                : {
                    id: tx.customerId ?? `cust-${now}-${rand}`,
                    token: payload.customerToken,
                    name: payload.customerName,
                    phone: payload.customerPhone,
                    membershipTierId: null,
                    lifetimeMinutes: 0,
                    lifetimeSpend: 0,
                    visits: 0,
                    campaignProgressMinutes: 0,
                    freeRewardMinutes: 0,
                    prepaidMinutes: 0,
                    udhaarBalance: 0,
                    lastVisitAt: now,
                    createdAt: now,
                  };

            const campEval = evaluateCampaignProgress(baseCustomer, payload.rawMinutes, activeCampaign);
            const unlockedMins = campEval?.unlockedMinutesTotal ?? 0;

            const updatedCustomer: Customer = {
              ...baseCustomer,
              name: payload.customerName || baseCustomer.name,
              lifetimeMinutes: baseCustomer.lifetimeMinutes + payload.rawMinutes,
              lifetimeSpend: baseCustomer.lifetimeSpend + payload.grandTotal,
              visits: baseCustomer.visits + 1,
              campaignProgressMinutes: campEval ? campEval.newProgressMinutes : baseCustomer.campaignProgressMinutes,
              freeRewardMinutes: Math.max(0, baseCustomer.freeRewardMinutes - payload.rewardMinutesApplied) + unlockedMins,
              prepaidMinutes: Math.max(0, baseCustomer.prepaidMinutes - paymentCheck.payment.prepaidMinutesUsed),
              udhaarBalance: baseCustomer.udhaarBalance + paymentCheck.payment.udhaarAmount,
              lastVisitAt: now,
            };

            if (campEval && campEval.unlockedRewardsCount > 0 && activeCampaign) {
              nextCampaigns = nextCampaigns.map((c) =>
                c.id === activeCampaign.id ? { ...c, redemptions: c.redemptions + campEval.unlockedRewardsCount } : c
              );
            }

            if (existingIdx >= 0) nextCustomers[existingIdx] = updatedCustomer;
            else nextCustomers = [updatedCustomer, ...nextCustomers];
          }

          let nextStock = prev.stock;
          let nextAssets = prev.assets;
          let nextStations = prev.stations;

          if (isPartialCtrl && payload.selectedControllerIds) {
            const settled = settleSelectedControllers({
              station: liveStation,
              assets: prev.assets,
              assetIds: payload.selectedControllerIds,
              sendTo: 'Ready',
              billingMode: prev.branding.billingMode,
              roundingRule: prev.branding.roundingRule,
              now,
            });
            stationFreed = !settled.station.activeSession;
            nextAssets = settled.assets;
            nextStations = prev.stations.map((s) => (s.id === liveStation.id ? settled.station : s));
          } else {
            stationFreed = true;
            nextStock = deductStockForCart(prev.stock, liveStation.activeSession.cart);
            const linkedIds = liveStation.linkedAssetIds;
            const ctrlMap = liveStation.activeSession.controllers;
            const activeCtrlIds = liveStation.activeSession.controllerAssetIds;
            const frozenIds = Object.keys(liveStation.activeSession.frozenControllers ?? {});
            const perCtrlShare =
              activeCtrlIds.length > 0 ? Math.round(payload.gamingSubtotal / activeCtrlIds.length) : 0;

            nextAssets = prev.assets.map((a) => {
              const entry = ctrlMap?.[a.id];
              if (entry && entry.status !== 'settled') {
                const ctrlMinutes =
                  entry.status === 'frozen'
                    ? Math.max(0, Math.round(entry.minutesPlayed))
                    : getControllerSessionMinutes(liveStation.activeSession!, a.id, now);
                const ctrlRev =
                  entry.status === 'frozen'
                    ? Math.max(0, Math.round(entry.accruedCharge))
                    : Math.round((ctrlMinutes / 60) * entry.hourlyRateSnapshot);
                // Keep already-frozen units in Charging if they were sent there earlier
                const keepCharging = frozenIds.includes(a.id) && a.status === 'Charging';
                return {
                  ...a,
                  status: keepCharging ? ('Charging' as const) : ('Ready' as const),
                  stationId: null,
                  continuousMinutes: 0,
                  totalUsageMinutes: a.totalUsageMinutes + (entry.status === 'frozen' ? 0 : ctrlMinutes),
                  totalAttributedRevenue: a.totalAttributedRevenue + ctrlRev,
                };
              }
              if (activeCtrlIds.includes(a.id)) {
                const ctrlMinutes = getControllerSessionMinutes(liveStation.activeSession!, a.id, now);
                return {
                  ...a,
                  status: 'Ready' as const,
                  stationId: null,
                  continuousMinutes: 0,
                  totalUsageMinutes: a.totalUsageMinutes + ctrlMinutes,
                  totalAttributedRevenue: a.totalAttributedRevenue + perCtrlShare,
                };
              }
              if (linkedIds.includes(a.id)) {
                return {
                  ...a,
                  status: 'Ready' as const,
                  totalUsageMinutes: a.totalUsageMinutes + payload.rawMinutes,
                  totalAttributedRevenue: a.totalAttributedRevenue + payload.gamingSubtotal,
                };
              }
              return a;
            });

            nextStations = prev.stations.map((s) =>
              s.id === liveStation.id
                ? {
                    ...s,
                    status: 'Available' as const,
                    activeSession: null,
                    lifetimeMinutes: s.lifetimeMinutes + payload.rawMinutes,
                    lifetimeRevenue: s.lifetimeRevenue + payload.gamingSubtotal,
                  }
                : s
            );
          }

          let nextAudit = prev.auditLog;
          if (payload.overrideAuditReason) {
            const entry = createAuditEntry({
              actor: 'Owner',
              action: 'DISCOUNT_OVERRIDE',
              target: receiptNo,
              reason: payload.overrideAuditReason,
              detail: `Applied ${payload.discountPercent}% discount (${formatMoney(payload.discountAmount, prev.branding.currency)})`,
            });
            if (entry.entry) nextAudit = [entry.entry, ...nextAudit];
          }

          return {
            ...prev,
            stations: nextStations,
            assets: nextAssets,
            stock: nextStock,
            customers: nextCustomers,
            campaigns: nextCampaigns,
            transactions: [tx, ...prev.transactions],
            auditLog: nextAudit,
            receiptSequence: prev.receiptSequence + 1,
          };
        });

        setCheckoutStationId(null);
        setCheckoutSelectedCtrlIds(undefined);
        if (stationFreed) setSelectedStationId(null);
        setReceiptTx(tx);
        return tx;
      } finally {
        checkoutInFlightRef.current = false;
      }
    },
    [commit, isOwnerMode, showToast]
  );

  // --- Gear Handlers ---
  const handleUpdateAssetStatus = useCallback(
    (assetId: string, status: AssetStatus, dockSlot: number | null = null) => {
      const current = dbRef.current?.assets.find((a) => a.id === assetId);
      if (current?.status === 'In Session' && status !== 'In Session') {
        showToast('Swap or remove this unit from Floor first');
        return;
      }
      commit((prev) => ({
        ...prev,
        assets: prev.assets.map((a) => {
          if (a.id !== assetId) return a;
          if (a.status === 'In Session' && status !== 'In Session') return a;
          return {
            ...a,
            status,
            dockSlot: status === 'Charging' ? dockSlot : null,
            chargingStartedAt: status === 'Charging' ? Date.now() : null,
            batteryPercent: status === 'Ready' ? 100 : a.batteryPercent,
          };
        }),
      }));
    },
    [commit, showToast]
  );

  const handleCreateAsset = useCallback(
    (asset: Omit<Asset, 'id' | 'totalUsageMinutes' | 'totalAttributedRevenue' | 'continuousMinutes'>) => {
      const rand = Math.random().toString(36).slice(2, 5);
      commit((prev) => ({
        ...prev,
        assets: [
          ...prev.assets,
          { ...asset, id: `as-${Date.now()}-${rand}`, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0 },
        ],
      }));
      showToast('Asset registered');
    },
    [commit, showToast]
  );

  const handleCreateTicket = useCallback(
    (params: { assetId: string; issue: string; estimatedCost: number }) => {
      commit((prev) => {
        const asset = prev.assets.find((a) => a.id === params.assetId);
        if (!asset) return prev;
        const now = Date.now();
        const rand = Math.random().toString(36).slice(2, 5);
        const expId = params.estimatedCost > 0 ? `exp-tkt-${now}-${rand}` : null;
        const ticketId = `tkt-${now}-${rand}`;
        const nextExpenses = expId
          ? [
              {
                id: expId,
                title: `Repair: ${asset.tag} — ${params.issue}`,
                category: 'Repairs',
                kind: 'Maintenance' as const,
                amount: params.estimatedCost,
                paymentMethod: 'UPI' as const,
                date: todayIsoDate(),
                notes: `Linked to ${ticketId}`,
                createdAt: now,
              },
              ...prev.expenses,
            ]
          : prev.expenses;

        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'TICKET_LOG',
          target: asset.tag,
          reason: params.issue,
          detail: `Moved to Maintenance. Est cost ${formatMoney(params.estimatedCost, prev.branding.currency)}.`,
        });

        return {
          ...prev,
          assets: prev.assets.map((a) =>
            a.id === asset.id ? { ...a, status: 'Maintenance', dockSlot: null, chargingStartedAt: null } : a
          ),
          tickets: [
            {
              id: ticketId,
              assetId: asset.id,
              assetTag: asset.tag,
              issue: params.issue,
              status: 'Open',
              estimatedCost: params.estimatedCost,
              actualCost: params.estimatedCost,
              expenseId: expId,
              createdAt: now,
              resolvedAt: null,
            },
            ...prev.tickets,
          ],
          expenses: nextExpenses,
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast('Repair ticket & expense logged');
    },
    [commit, isOwnerMode, showToast]
  );

  const handleResolveTicket = useCallback(
    (ticketId: string, actualCost: number) => {
      commit((prev) => {
        const tkt = prev.tickets.find((t) => t.id === ticketId);
        if (!tkt) return prev;
        return {
          ...prev,
          tickets: prev.tickets.map((t) =>
            t.id === ticketId ? { ...t, status: 'Resolved', actualCost, resolvedAt: Date.now() } : t
          ),
          assets: prev.assets.map((a) =>
            a.id === tkt.assetId ? { ...a, status: 'Ready' } : a
          ),
        };
      });
      showToast('Asset returned to Ready');
    },
    [commit, showToast]
  );

  // --- Stock Handlers ---
  const handleAddSku = useCallback(
    (item: Omit<StockItem, 'id' | 'soldQty'>) => {
      const rand = Math.random().toString(36).slice(2, 5);
      commit((prev) => ({
        ...prev,
        stock: [...prev.stock, { ...item, id: `sku-${Date.now()}-${rand}`, soldQty: 0 }],
      }));
      showToast('SKU added');
    },
    [commit, showToast]
  );

  const handleUpdateSkuPhoto = useCallback(
    (skuId: string, photoUrl: string | null) => {
      commit((prev) => ({
        ...prev,
        stock: prev.stock.map((s) => (s.id === skuId ? { ...s, photoUrl } : s)),
      }));
      showToast(photoUrl ? 'Product photo saved' : 'Product photo removed');
    },
    [commit, showToast]
  );

  const handleRestock = useCallback(
    (skuId: string, addQty: number) => {
      const snap = dbRef.current;
      commit((prev) => ({
        ...prev,
        stock: prev.stock.map((s) => (s.id === skuId ? { ...s, stockQty: s.stockQty + addQty } : s)),
      }));
      showToast(`Restocked +${addQty}`, snap);
    },
    [commit, showToast]
  );

  const handleLogWastage = useCallback(
    (skuId: string, qty: number, reason: string) => {
      const snap = dbRef.current;
      commit((prev) => {
        const res = applyWastageToStock(prev.stock, skuId, qty, reason);
        if (!res.log) return prev;
        const expId = `exp-wst-${Date.now()}`;
        const audit = createAuditEntry({
          actor: isOwnerMode ? 'Owner' : 'Staff',
          action: 'WASTAGE_LOG',
          target: res.log.skuName,
          reason,
          detail: `Qty ${res.log.qty} (${formatMoney(res.log.costValue, prev.branding.currency)} cost)`,
        });
        return {
          ...prev,
          stock: res.stock,
          wastage: [{ ...res.log, expenseId: expId }, ...prev.wastage],
          expenses: [
            {
              id: expId,
              title: `Wastage: ${res.log.skuName} ×${res.log.qty}`,
              category: 'Wastage',
              kind: 'Wastage',
              amount: res.log.costValue,
              paymentMethod: 'Cash',
              date: todayIsoDate(),
              notes: reason,
              createdAt: Date.now(),
            },
            ...prev.expenses,
          ],
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast('Wastage logged', snap);
    },
    [commit, isOwnerMode, showToast]
  );

  const handleWalkInSale = useCallback(
    (params: { cart: SessionCartItem[]; mode: PaymentMode; customerName: string; utrRef: string }) => {
      if (walkInInFlightRef.current) return;
      const latest = dbRef.current;
      if (!latest || params.cart.length === 0) return;

      for (const line of params.cart) {
        const liveSku = latest.stock.find((s) => s.id === line.skuId);
        if (!liveSku) return;
        const heldOnFloor = latest.stations.reduce((sum, st) => {
          if (!st.activeSession) return sum;
          return sum + (st.activeSession.cart.find((c) => c.skuId === line.skuId)?.qty ?? 0);
        }, 0);
        const avail = Math.max(0, liveSku.stockQty - heldOnFloor);
        if (line.qty > avail) {
          showToast(`Only ${avail} ${liveSku.name} free (${heldOnFloor} on floor)`);
          return;
        }
      }

      walkInInFlightRef.current = true;
      try {
        const total = params.cart.reduce((s, i) => s + i.qty * i.unitSellPrice, 0);
        const cogs = params.cart.reduce((s, i) => s + i.qty * i.unitCostPrice, 0);
        const now = Date.now();
        const rand = Math.random().toString(36).slice(2, 5);
        const pay = validateAndBuildPayment({
          mode: params.mode,
          grandTotal: total,
          cashInput: params.mode === 'Cash' ? total : 0,
          upiInput: params.mode === 'UPI' ? total : 0,
          utrRef: params.utrRef,
          availablePrepaidMinutes: 0,
          hourlyRate: 0,
          billableMinutes: 0,
        }).payment;

        const tx: TransactionRecord = {
          id: `tx-wi-${now}-${rand}`,
          receiptNo: `JOG-${latest.receiptSequence}`,
          createdAt: now,
          type: 'walkin',
          stationId: null,
          stationName: 'Tuck-Shop Counter',
          customerId: null,
          customerName: params.customerName,
          customerPhone: '',
          customerToken: '',
          durationMinutes: 0,
          billableMinutes: 0,
          rewardMinutesApplied: 0,
          hourlyRate: 0,
          gamingSubtotal: 0,
          stockSubtotal: total,
          cogsTotal: cogs,
          discountPercent: 0,
          discountAmount: 0,
          discountReason: '',
          gstAmount: 0,
          grandTotal: total,
          payment: pay,
          items: params.cart.map((i) => ({
            label: i.name,
            qty: i.qty,
            unitPrice: i.unitSellPrice,
            unitCost: i.unitCostPrice,
            total: i.qty * i.unitSellPrice,
            type: 'stock',
            skuId: i.skuId,
          })),
          status: 'Completed',
          voidReason: '',
          voidedAt: null,
          handledBy: isOwnerMode ? 'Owner' : 'Staff',
        };

        commit((prev) => ({
          ...prev,
          stock: deductStockForCart(prev.stock, params.cart),
          transactions: [tx, ...prev.transactions],
          receiptSequence: prev.receiptSequence + 1,
        }));
        setReceiptTx(tx);
      } finally {
        walkInInFlightRef.current = false;
      }
    },
    [commit, isOwnerMode, showToast]
  );

  // --- Setup Converter ---
  const handleConvertSetup = useCallback(
    (planner: SetupPlannerState) => {
      const execute = (reason: string) => {
        const { stations, assets } = buildLiveLoungeFromSetup(planner, todayIsoDate());
        const perCtrlRate = Math.max(10, Math.round(planner.controllerHourlyRate ?? 50));
        commit((prev) => {
          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'SETUP_CONVERT',
            target: `${planner.selectedTier.toUpperCase()} tier`,
            reason,
            detail: `Created ${stations.length} stations and ${assets.length} hardware assets @ ₹${perCtrlRate}/pad/hr.`,
          });
          return {
            ...prev,
            branding: { ...prev.branding, perControllerHourlyRate: perCtrlRate },
            setupPlanner: planner,
            stations,
            assets,
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        setActiveTab('floor');
        showToast(`Floor rebuilt with ${stations.length} stations`);
      };

      if (!isOwnerMode) requireOwner('Convert Setup Plan to Live Lounge', execute, true);
      else execute('Converted virtual store plan to live floor');
    },
    [commit, isOwnerMode, requireOwner, showToast]
  );

  // --- Quick Add First Station (and optional shared controllers pool) ---
  const handleAddQuickStation = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const name = newStationName.trim() || `TV ${(dbRef.current?.stations.length ?? 0) + 1}`;
      const rate = Math.max(10, Math.round(Number(newStationRate) || 50));
      const poolCount = Math.max(0, Math.min(24, Math.round(Number(newStationPoolCount) || 0)));
      const now = Date.now();
      const today = todayIsoDate();

      commit((prev) => {
        const sid = `st-q-${now}`;
        const aid = `as-q-${now}`;
        const existingCtrlCount = prev.assets.filter((a) => a.category === 'Controller').length;
        const newStation: Station = {
          id: sid,
          name,
          kind: newStationKind,
          hourlyRate: rate,
          status: 'Available',
          activeSession: null,
          linkedAssetIds: [aid],
          capexCost: newStationKind === 'Gaming PC' ? 88000 : newStationKind === 'Pool Table' ? 85000 : 50000,
          lifetimeMinutes: 0,
          lifetimeRevenue: 0,
          zone: newStationKind === 'Gaming PC' ? 'Esports Bay' : newStationKind === 'Pool Table' ? 'Social Deck' : 'Console Lounge',
          sortOrder: prev.stations.length + 1,
        };
        const mainAsset: Asset = {
          id: aid,
          tag: name.replace(/\s+/g, '-').toUpperCase(),
          serial: `SN-${now.toString().slice(-5)}`,
          name: `${newStationKind} — ${name}`,
          category: newStationKind === 'Gaming PC' ? 'PC Rig' : newStationKind === 'Pool Table' ? 'Table' : newStationKind === 'VR Pod' ? 'VR Headset' : 'Console',
          stationId: sid,
          capexCost: newStation.capexCost,
          purchasedAt: today,
          warrantyUntil: today,
          amcUntil: today,
          status: 'Ready',
          batteryPercent: 100,
          dockSlot: null,
          chargingStartedAt: null,
          continuousMinutes: 0,
          totalUsageMinutes: 0,
          totalAttributedRevenue: 0,
          notes: '',
        };
        const poolAssets: Asset[] = [];
        for (let i = 1; i <= poolCount; i++) {
          const num = existingCtrlCount + i;
          poolAssets.push({
            id: `ctrl-q-${now}-${i}`,
            tag: `C${num}`,
            serial: `PAD-${num}`,
            name: `Controller ${num}`,
            category: 'Controller',
            stationId: null,
            capexCost: 5990,
            purchasedAt: today,
            warrantyUntil: today,
            amcUntil: today,
            status: 'Ready',
            batteryPercent: 100,
            dockSlot: null,
            chargingStartedAt: null,
            continuousMinutes: 0,
            totalUsageMinutes: 0,
            totalAttributedRevenue: 0,
            notes: '',
          });
        }
        return {
          ...prev,
          stations: [...prev.stations, newStation],
          assets: [...prev.assets, mainAsset, ...poolAssets],
        };
      });

      setShowAddFirstStation(false);
      setNewStationName(`TV ${(dbRef.current?.stations.length ?? 0) + 2}`);
      setNewStationPoolCount(0);
      showToast(poolCount > 0 ? `Added ${name} + ${poolCount} controllers` : `Added ${name}`);
    },
    [commit, newStationKind, newStationName, newStationPoolCount, newStationRate, showToast]
  );

  // --- Ledger / Void / Payment Edit / Expense Void / Z-Report ---
  const handleVoidReceipt = useCallback(
    (txId: string) => {
      const execute = (reason: string) => {
        commit((prev) => {
          const tx = prev.transactions.find((t) => t.id === txId);
          if (!tx || tx.status === 'Voided') return prev;

          const nextStock = restoreStockForItems(prev.stock, tx.items);
          const nextCustomers = tx.customerId
            ? prev.customers.map((c) => {
                if (c.id !== tx.customerId) return c;
                return {
                  ...c,
                  udhaarBalance: Math.max(0, c.udhaarBalance - tx.payment.udhaarAmount),
                  prepaidMinutes: Math.max(0, c.prepaidMinutes + tx.payment.prepaidMinutesUsed),
                  lifetimeSpend: Math.max(0, c.lifetimeSpend - tx.grandTotal),
                  lifetimeMinutes:
                    tx.type === 'session' ? Math.max(0, c.lifetimeMinutes - tx.durationMinutes) : c.lifetimeMinutes,
                  visits: tx.type === 'session' && tx.durationMinutes > 0 ? Math.max(0, c.visits - 1) : c.visits,
                };
              })
            : prev.customers;

          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'VOID_RECEIPT',
            target: tx.receiptNo,
            reason,
            detail: `Voided ${formatMoney(tx.grandTotal, prev.branding.currency)} (${tx.payment.mode}) — stock & customer ledger reversed.`,
          });
          return {
            ...prev,
            stock: nextStock,
            customers: nextCustomers,
            transactions: prev.transactions.map((t) =>
              t.id === txId ? { ...t, status: 'Voided', voidReason: reason, voidedAt: Date.now() } : t
            ),
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast('Receipt voided & reversed');
      };

      requireOwner('Void completed receipt', execute, true);
    },
    [commit, requireOwner, showToast]
  );

  const handleEditPaymentMode = useCallback(
    (txId: string, nextMode: 'Cash' | 'UPI' | 'Card') => {
      const execute = (reason: string) => {
        commit((prev) => {
          const tx = prev.transactions.find((t) => t.id === txId);
          if (
            !tx ||
            tx.status === 'Voided' ||
            tx.payment.mode === nextMode ||
            (tx.payment.mode !== 'Cash' && tx.payment.mode !== 'UPI' && tx.payment.mode !== 'Card')
          ) {
            return prev;
          }
          const prevMode = tx.payment.mode;
          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'PAYMENT_EDIT',
            target: tx.receiptNo,
            reason,
            detail: `${prevMode} → ${nextMode} (${formatMoney(tx.grandTotal, prev.branding.currency)})`,
          });
          return {
            ...prev,
            transactions: prev.transactions.map((t) =>
              t.id === txId
                ? {
                    ...t,
                    payment: {
                      ...t.payment,
                      mode: nextMode,
                      cashAmount: nextMode === 'Cash' ? t.grandTotal : 0,
                      upiAmount: nextMode === 'UPI' ? t.grandTotal : 0,
                      cardAmount: nextMode === 'Card' ? t.grandTotal : 0,
                      prepaidMinutesUsed: 0,
                      prepaidValue: 0,
                      udhaarAmount: 0,
                    },
                  }
                : t
            ),
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast(`Payment updated to ${nextMode}`);
      };

      requireOwner('Change receipt payment mode', execute, true);
    },
    [commit, requireOwner, showToast]
  );

  const handleVoidExpense = useCallback(
    (expenseId: string) => {
      const execute = (reason: string) => {
        commit((prev) => {
          const exp = prev.expenses.find((e) => e.id === expenseId);
          if (!exp) return prev;
          const audit = createAuditEntry({
            actor: 'Owner',
            action: 'EXPENSE_VOID',
            target: exp.title,
            reason,
            detail: `Removed ${formatMoney(exp.amount, prev.branding.currency)} (${exp.paymentMethod}, ${exp.date})`,
          });
          return {
            ...prev,
            expenses: prev.expenses.filter((e) => e.id !== expenseId),
            auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
          };
        });
        showToast('Expense removed & logged');
      };

      requireOwner('Void expense entry', execute, true);
    },
    [commit, requireOwner, showToast]
  );

  const handleCloseZReport = useCallback(
    (countedCash: number, notes: string) => {
      commit((prev) => {
        const preview = calculateZReport({
          date: todayIsoDate(),
          openingFloat: prev.dailyOpeningFloat,
          countedDrawerCash: countedCash,
          transactions: prev.transactions,
          settlements: prev.settlements,
          expenses: prev.expenses,
        });
        const record = buildZReportRecord(preview, notes);
        const audit = createAuditEntry({
          actor: 'Owner',
          action: 'ZREPORT_CLOSE',
          target: record.date,
          reason: notes || 'End of day close',
          detail: `Expected ${formatMoney(record.expectedDrawerCash, prev.branding.currency)}, Counted ${formatMoney(record.countedDrawerCash, prev.branding.currency)}, Var ${formatMoney(record.variance, prev.branding.currency)}`,
        });
        return {
          ...prev,
          zReports: [record, ...prev.zReports],
          auditLog: audit.entry ? [audit.entry, ...prev.auditLog] : prev.auditLog,
        };
      });
    },
    [commit]
  );

  const handleRestoreBackup = useCallback(
    async (parsedData: unknown, version: number) => {
      const migrated = await migrateDatabase(parsedData);
      const audit = createAuditEntry({
        actor: 'Owner',
        action: 'DATA_RESTORE',
        target: `Schema v${version}`,
        reason: 'Restored JSON backup file',
        detail: `${migrated.stations.length} stations, ${migrated.transactions.length} receipts.`,
      });
      const next = { ...migrated, auditLog: audit.entry ? [audit.entry, ...migrated.auditLog] : migrated.auditLog };
      setDb(next);
      await saveDatabase(next);
      showToast('Backup restored');
    },
    [showToast]
  );

  const handleSaveBranding = useCallback(
    (nextBranding: BrandingConfig, auditReason?: string) => {
      commit((prev) => {
        let auditLog = prev.auditLog;
        if (auditReason) {
          const entry = createAuditEntry({
            actor: 'Owner',
            action: auditReason.toLowerCase().includes('pin') ? 'PIN_CHANGE' : 'RULE_EDIT',
            target: nextBranding.loungeName,
            reason: auditReason,
            detail: `Billing mode: ${nextBranding.billingMode}, minCharge: ${nextBranding.minCharge}`,
          });
          if (entry.entry) auditLog = [entry.entry, ...auditLog];
        }
        return { ...prev, branding: nextBranding, auditLog };
      });
      showToast('Branding & rules saved');
    },
    [commit, showToast]
  );

  const handleResetDemo = useCallback(async () => {
    const fresh = await createSeedDatabase({ blank: false });
    setDb(fresh);
    await saveDatabase(fresh);
    setActiveTab('floor');
    showToast('Demo data restored');
  }, [showToast]);

  const handleStartBlankLounge = useCallback(
    async (cfg: { loungeName: string; cityAddress: string; currency: string; ps5Count: number; pcCount: number; poolCount: number }) => {
      const blank = await createSeedDatabase({ blank: true });
      const stations: Station[] = [];
      const assets: Asset[] = [];
      const today = todayIsoDate();
      let idx = 1;
      const addGroup = (count: number, kind: Station['kind'], prefix: string, rate: number, capex: number, zone: string, cat: Asset['category']) => {
        for (let i = 1; i <= count; i++) {
          const sid = `st-new-${prefix.toLowerCase()}-${i}`;
          const aid = `as-new-${prefix.toLowerCase()}-${i}`;
          stations.push({ id: sid, name: `${prefix} ${String(i).padStart(2, '0')}`, kind, hourlyRate: rate, status: 'Available', activeSession: null, linkedAssetIds: [aid], capexCost: capex, lifetimeMinutes: 0, lifetimeRevenue: 0, zone, sortOrder: idx++ });
          assets.push({ id: aid, tag: `${prefix}-${i}`, serial: `SN-${prefix}-${i}`, name: `${kind} ${i}`, category: cat, stationId: sid, capexCost: capex, purchasedAt: today, warrantyUntil: today, amcUntil: today, status: 'Ready', batteryPercent: 100, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' });
        }
      };
      addGroup(cfg.ps5Count, 'PS5', 'PS5', 90, 48000, 'Console Lounge', 'Console');
      addGroup(cfg.pcCount, 'Gaming PC', 'PC', 60, 88000, 'Esports Bay', 'PC Rig');
      addGroup(cfg.poolCount, 'Pool Table', 'POOL', 160, 85000, 'Social Deck', 'Table');
      const next: LoungeDatabase = {
        ...blank,
        branding: { ...blank.branding, loungeName: cfg.loungeName, cityAddress: cfg.cityAddress, currency: cfg.currency, onboardingComplete: true },
        stations,
        assets,
      };
      setDb(next);
      await saveDatabase(next);
      setActiveTab('floor');
      showToast('Blank lounge created');
    },
    [showToast]
  );

  const checkoutStation = db?.stations.find((s) => s.id === checkoutStationId) ?? null;
  const activeCampaign = db?.campaigns.find((c) => c.active) ?? null;
  const isMoreActive = activeTab === 'stock' || activeTab === 'offers';

  return (
    <div className="min-h-screen relative text-ink">
      {/* Iridescent pastel radial gradient canvas + 3 drifting GPU aurora orbs + subtle film grain */}
      <div className="ambient-pastel-canvas overflow-hidden" aria-hidden="true">
        <div className="aurora-orb aurora-orb-a" />
        <div className="aurora-orb aurora-orb-b" />
        <div className="aurora-orb aurora-orb-c" />
      </div>

      {/* Desktop centered floating glass shell wrapper */}
      <div className="relative z-10 min-h-screen lg:p-5 flex justify-center">
        <div className="w-full max-w-[1440px] flex gap-4 lg:glass-shell lg:rounded-[32px] lg:p-4 min-h-screen lg:min-h-[calc(100vh-40px)]">
          {/* Desktop Slim Floating Icon Rail (56px, concentric r=20px inside 32px/16px shell) */}
          <aside className="hidden lg:flex flex-col items-center justify-between w-[56px] shrink-0 glass-card rounded-[20px] py-3 px-1.5 sticky top-4 h-[calc(100vh-72px)]">
            <div className="flex flex-col items-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setActiveTab('floor')}
                aria-label={BRAND_DISPLAY}
                title={BRAND_DISPLAY}
                className="press-tactile w-10 h-10 rounded-[12px] flex items-center justify-center bg-surface-subtle border border-hairline cursor-pointer"
              >
                <BrandMark logoUrl={db?.branding.logoSvgOrDataUrl} size={22} />
              </button>

              <div className="w-6 h-px bg-hairline" aria-hidden="true" />

              <nav className="flex flex-col items-center gap-1.5 w-full" aria-label="Icon rail navigation">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      aria-label={item.label}
                      title={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`press-tactile w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-sm'
                          : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 1.9 : 1.6} />
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Branding & Rules"
                title="Branding & Rules"
                className="press-tactile w-10 h-10 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <Settings className="w-[18px] h-[18px]" strokeWidth={1.6} />
              </button>
              <ThemeToggle theme={theme} onToggle={setTheme} />
            </div>
          </aside>

          {/* Main Workspace Column */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Desktop Clean Top Header */}
            <header className="hidden lg:flex items-center justify-between gap-4 pb-4 px-1">
              <div className="flex items-center gap-4 xl:gap-5 min-w-0">
                <div className="min-w-0 shrink-0">
                  <div className="text-[11px] font-medium text-ink-subtle leading-none mb-1 whitespace-nowrap">
                    {db?.branding.loungeName ?? 'Local-first OS'}
                  </div>
                  <div className="text-lg font-semibold tracking-[-0.025em] text-ink leading-tight whitespace-nowrap">
                    {getGreeting()}, <span className="font-bold">{BRAND_DISPLAY}</span>
                  </div>
                </div>

                {/* Concentric horizontal tab navigation (shown at xl+ where left icon rail + greeting + tabs all breathe without truncation) */}
                <nav
                  aria-label="Primary navigation"
                  className="hidden xl:inline-flex items-center gap-0.5 p-1 rounded-[12px] border border-hairline bg-surface-subtle shrink-0"
                >
                  {NAV_ITEMS.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`press-tactile px-3 py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Open command palette"
                  className="press-tactile inline-flex items-center justify-center gap-2.5 h-10 w-10 xl:w-auto xl:px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted hover:text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Search className="w-4 h-4 xl:w-3.5 xl:h-3.5" strokeWidth={1.7} />
                  <span className="hidden xl:inline">Search…</span>
                  <kbd className="hidden xl:inline font-mono text-[10px] text-ink-subtle bg-ink/[0.06] px-1.5 py-0.5 rounded-[6px]">⌘K</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => setQuickSheetOpen(true)}
                  aria-label="Quick actions"
                  className="press-tactile inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                  <span>Quick</span>
                </button>

                <button
                  type="button"
                  onClick={handleLockCounterNow}
                  aria-label="Lock Counter Guard"
                  title="Lock Counter Guard"
                  className="press-tactile inline-flex items-center justify-center w-10 h-10 rounded-full border border-hairline bg-surface-subtle text-ink hover:border-hairline-strong cursor-pointer shrink-0"
                >
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.8} />
                </button>

                <button
                  type="button"
                  onClick={handleToggleOwnerLock}
                  aria-label={isOwnerMode ? 'Lock to Staff Mode' : 'Unlock Owner Mode'}
                  className={`press-tactile inline-flex items-center gap-1.5 h-10 px-4 rounded-full border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    isOwnerMode
                      ? 'badge-running border-transparent'
                      : 'border-hairline bg-surface-subtle text-ink hover:border-hairline-strong'
                  }`}
                >
                  {isOwnerMode ? <Unlock className="w-3.5 h-3.5" strokeWidth={1.8} /> : <Lock className="w-3.5 h-3.5" strokeWidth={1.8} />}
                  <span>{isOwnerMode ? 'Owner' : 'Staff'}</span>
                </button>
              </div>
            </header>

            {/* Mobile Compact Frosted Header (JUSTメOG, Open Tab ₹, Search, Staff/Owner Lock) */}
            <header className="lg:hidden sticky top-0 z-30 px-3 pt-[calc(10px+env(safe-area-inset-top))] pb-2">
              <div className="glass-card rounded-full px-2.5 py-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 pl-1">
                  <BrandMark logoUrl={db?.branding.logoSvgOrDataUrl} size={20} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold tracking-tight text-ink leading-none whitespace-nowrap">
                      {BRAND_DISPLAY}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-ink-muted leading-tight mt-0.5">
                      Tab {formatMoney(liveOpenTab, db?.branding.currency ?? '₹')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPaletteOpen(true)}
                    aria-label="Open search"
                    className="press-tactile inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-subtle border border-hairline text-ink cursor-pointer"
                  >
                    <Search className="w-4 h-4" strokeWidth={1.7} />
                  </button>
                  <button
                    type="button"
                    onClick={handleLockCounterNow}
                    aria-label="Lock Counter Guard"
                    title="Lock Counter Guard"
                    className="press-tactile inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-subtle border border-hairline text-ink cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" strokeWidth={1.8} />
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleOwnerLock}
                    aria-label={isOwnerMode ? 'Lock to Staff Mode' : 'Unlock Owner Mode'}
                    className={`press-tactile inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap ${
                      isOwnerMode
                        ? 'badge-running'
                        : 'bg-[#141518] dark:bg-white text-white dark:text-[#141518]'
                    }`}
                  >
                    {isOwnerMode ? <Unlock className="w-3.5 h-3.5" strokeWidth={1.8} /> : <Lock className="w-3.5 h-3.5" strokeWidth={1.8} />}
                    <span>{isOwnerMode ? 'Owner' : 'Staff'}</span>
                  </button>
                </div>
              </div>
            </header>

            {/* Main Viewport Content */}
            <main className="flex-1 w-full px-3 sm:px-4 lg:px-1 pt-2 lg:pt-0 pb-dock-safe lg:pb-2">
              {!db ? (
                <SkeletonView />
              ) : (
                <Suspense fallback={<SkeletonView />}>
                  {activeTab === 'floor' && (
                    <FloorView
                      stations={db.stations}
                      assets={db.assets}
                      stock={db.stock}
                      transactions={db.transactions}
                      customers={db.customers}
                      branding={db.branding}
                      nowMs={nowMs}
                      selectedStationId={selectedStationId}
                      reservedBySku={reservedBySku}
                      onSelectStation={setSelectedStationId}
                      onStartSession={handleStartSession}
                      onTogglePause={handleTogglePause}
                      onExtend={handleExtend}
                      onAddCartItem={handleAddCartItem}
                      onSwapController={handleSwapController}
                      onUpdateRate={handleUpdateRate}
                      onCancelSession={handleCancelSession}
                      onTransferSession={handleTransferSession}
                      onAddSessionController={handleAddSessionController}
                      onRemoveSessionController={handleRemoveSessionController}
                      onUpdatePlayerCount={handleUpdatePlayerCount}
                      onPartialPlayerSettle={handlePartialPlayerSettle}
                      onTogglePowerCut={handleTogglePowerCut}
                      onFreezeController={handleFreezeController}
                      onApplyCompMinutes={handleApplyCompMinutes}
                      onUpdateDamageFee={handleUpdateDamageFee}
                      onTurnOffControllers={handleTurnOffControllers}
                      onMoveSplitControllers={handleMoveSplitControllers}
                      onAddFirstStation={() => {
                        setNewStationName(`TV ${db.stations.length + 1}`);
                        setNewStationRate(db.branding.perControllerHourlyRate ?? 50);
                        setNewStationPoolCount(db.assets.some((a) => a.category === 'Controller') ? 0 : 4);
                        setShowAddFirstStation(true);
                      }}
                      onOpenSetupBuilder={() => setActiveTab('setup')}
                      onOpenCheckout={(id, ctrlIds) => {
                        setCheckoutStationId(id);
                        setCheckoutSelectedCtrlIds(ctrlIds);
                      }}
                      quickStartTrigger={quickStartTrigger}
                    />
                  )}
                  {activeTab === 'setup' && (
                    <SetupView
                      planner={db.setupPlanner}
                      currency={db.branding.currency}
                      onChangePlanner={(next) => commit((prev) => ({ ...prev, setupPlanner: next }))}
                      onConvertToLive={handleConvertSetup}
                    />
                  )}
                  {activeTab === 'gear' && (
                    <GearView
                      assets={db.assets}
                      stations={db.stations}
                      tickets={db.tickets}
                      currency={db.branding.currency}
                      nowMs={nowMs}
                      onUpdateAssetStatus={handleUpdateAssetStatus}
                      onCreateAsset={handleCreateAsset}
                      onCreateTicket={handleCreateTicket}
                      onResolveTicket={handleResolveTicket}
                      onOpenSetupBuilder={() => setActiveTab('setup')}
                    />
                  )}
                  {activeTab === 'stock' && (
                    <StockView
                      stock={db.stock}
                      wastage={db.wastage}
                      currency={db.branding.currency}
                      reservedBySku={reservedBySku}
                      onAddSku={handleAddSku}
                      onUpdateSkuPhoto={handleUpdateSkuPhoto}
                      onRestock={handleRestock}
                      onLogWastage={handleLogWastage}
                      onWalkInSale={handleWalkInSale}
                    />
                  )}
                  {activeTab === 'offers' && (
                    <OffersView
                      campaigns={db.campaigns}
                      memberships={db.memberships}
                      customers={db.customers}
                      currency={db.branding.currency}
                      onToggleCampaign={(id) =>
                        commit((prev) => ({
                          ...prev,
                          campaigns: prev.campaigns.map((c) => (c.id === id ? { ...c, active: !c.active } : c)),
                        }))
                      }
                      onCreateCampaign={(cmp) => {
                        const rand = Math.random().toString(36).slice(2, 5);
                        commit((prev) => ({
                          ...prev,
                          campaigns: [{ id: `cmp-${Date.now()}-${rand}`, ...cmp, active: true, redemptions: 0 }, ...prev.campaigns],
                        }))
                        showToast('Campaign created');
                      }}
                      onUpdateTier={(tierId, discountPercent) =>
                        commit((prev) => ({
                          ...prev,
                          memberships: prev.memberships.map((m) => (m.id === tierId ? { ...m, discountPercent } : m)),
                        }))
                      }
                      onAssignTier={(customerId, tierId) =>
                        commit((prev) => ({
                          ...prev,
                          customers: prev.customers.map((c) => (c.id === customerId ? { ...c, membershipTierId: tierId } : c)),
                        }))
                      }
                      onSellPrepaidPack={({ customerId, tier, method }: { customerId: string; tier: MembershipTier; method: 'Cash' | 'UPI' | 'Card' }) => {
                        const now = Date.now();
                        const rand = Math.random().toString(36).slice(2, 5);
                        commit((prev) => {
                          const cust = prev.customers.find((c) => c.id === customerId);
                          if (!cust) return prev;
                          const pay = validateAndBuildPayment({
                            mode: method,
                            grandTotal: tier.packPrice,
                            cashInput: method === 'Cash' ? tier.packPrice : 0,
                            upiInput: method === 'UPI' ? tier.packPrice : 0,
                            utrRef: '',
                            availablePrepaidMinutes: 0,
                            hourlyRate: 0,
                            billableMinutes: 0,
                          }).payment;
                          const tx: TransactionRecord = {
                            id: `tx-pk-${now}-${rand}`,
                            receiptNo: `JOG-${prev.receiptSequence}`,
                            createdAt: now,
                            type: 'pack',
                            stationId: null,
                            stationName: 'Prepaid Pack',
                            customerId: cust.id,
                            customerName: cust.name,
                            customerPhone: cust.phone,
                            customerToken: cust.token,
                            durationMinutes: 0,
                            billableMinutes: 0,
                            rewardMinutesApplied: 0,
                            hourlyRate: 0,
                            gamingSubtotal: tier.packPrice,
                            stockSubtotal: 0,
                            cogsTotal: 0,
                            discountPercent: 0,
                            discountAmount: 0,
                            discountReason: '',
                            gstAmount: 0,
                            grandTotal: tier.packPrice,
                            payment: pay,
                            items: [{ label: `${tier.name} ${tier.packHours}h Hour Pack`, qty: 1, unitPrice: tier.packPrice, unitCost: 0, total: tier.packPrice, type: 'gaming' }],
                            status: 'Completed',
                            voidReason: '',
                            voidedAt: null,
                            handledBy: isOwnerMode ? 'Owner' : 'Staff',
                          };
                          return {
                            ...prev,
                            customers: prev.customers.map((c) =>
                              c.id === customerId
                                ? { ...c, prepaidMinutes: c.prepaidMinutes + tier.packHours * 60, membershipTierId: c.membershipTierId ?? tier.id }
                                : c
                            ),
                            transactions: [tx, ...prev.transactions],
                            receiptSequence: prev.receiptSequence + 1,
                          };
                        });
                        showToast(`Added ${tier.packHours}h prepaid pack`);
                      }}
                      onSettleUdhaar={({ customerId, amount, method, utrNote }) => {
                        const now = Date.now();
                        const rand = Math.random().toString(36).slice(2, 5);
                        commit((prev) => {
                          const cust = prev.customers.find((c) => c.id === customerId);
                          if (!cust) return prev;
                          return {
                            ...prev,
                            customers: prev.customers.map((c) =>
                              c.id === customerId ? { ...c, udhaarBalance: Math.max(0, c.udhaarBalance - amount) } : c
                            ),
                            settlements: [
                              {
                                id: `set-${now}-${rand}`,
                                customerId: cust.id,
                                customerName: cust.name,
                                customerToken: cust.token,
                                amount,
                                paymentMethod: method,
                                utrNote,
                                at: now,
                                recordedBy: isOwnerMode ? 'Owner' : 'Staff',
                              },
                              ...prev.settlements,
                            ],
                          };
                        });
                        showToast(`Settled ${formatMoney(amount, db.branding.currency)}`);
                      }}
                      onAddCustomer={({ name, phone }) => {
                        const norm = normalizePhone(phone);
                        const rand = Math.random().toString(36).slice(2, 5);
                        commit((prev) => {
                          if (prev.customers.some((c) => normalizePhone(c.phone) === norm)) return prev;
                          const now = Date.now();
                          return {
                            ...prev,
                            customers: [
                              {
                                id: `cust-${now}-${rand}`,
                                token: generateCustomerToken(norm),
                                name,
                                phone: norm,
                                membershipTierId: null,
                                lifetimeMinutes: 0,
                                lifetimeSpend: 0,
                                visits: 0,
                                campaignProgressMinutes: 0,
                                freeRewardMinutes: 0,
                                prepaidMinutes: 0,
                                udhaarBalance: 0,
                                lastVisitAt: now,
                                createdAt: now,
                              },
                              ...prev.customers,
                            ],
                          };
                        });
                        showToast('Player registered');
                      }}
                    />
                  )}
                  {activeTab === 'ledger' && (
                    <LedgerView
                      db={db}
                      isOwnerMode={isOwnerMode}
                      onUnlockOwner={() => handleToggleOwnerLock()}
                      onLockOwner={() => {
                        setIsOwnerMode(false);
                        showToast('Locked to Staff Mode');
                      }}
                      onAddExpense={(params: { title: string; category: string; kind: ExpenseKind; amount: number; paymentMethod: ExpensePaymentMethod; isMonthlyTemplate: boolean }) => {
                        const snap = dbRef.current;
                        const rand = Math.random().toString(36).slice(2, 5);
                        commit((prev) => ({
                          ...prev,
                          expenses: [
                            {
                              id: `exp-${Date.now()}-${rand}`,
                              ...params,
                              date: todayIsoDate(),
                              notes: '',
                              createdAt: Date.now(),
                            },
                            ...prev.expenses,
                          ],
                        }));
                        showToast('Expense logged', snap);
                      }}
                      onVoidReceipt={handleVoidReceipt}
                      onEditPaymentMode={handleEditPaymentMode}
                      onVoidExpense={handleVoidExpense}
                      onViewReceipt={(tx) => setReceiptTx(tx)}
                      onUpdateOpeningFloat={(amount) =>
                        commit((prev) => ({ ...prev, dailyOpeningFloat: amount }))
                      }
                      onCloseZReport={handleCloseZReport}
                      onRestoreBackup={(data, ver) => void handleRestoreBackup(data, ver)}
                      onRequireOwner={requireOwner}
                    />
                  )}
                  {activeTab === 'roi' && (
                    <RoiView
                      db={db}
                      isOwnerMode={isOwnerMode}
                      onUnlockNetProfit={() =>
                        requireOwner('Unlock Operating Net Profit', () => showToast('Net profit revealed'), false)
                      }
                    />
                  )}
                </Suspense>
              )}
            </main>
          </div>
        </div>
      </div>

      {/* Floating Mobile Bottom Dock paired with Right-Hand Matte-Black + Quick-Action Button */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed left-3 right-3 z-30 flex items-center justify-center gap-2 pointer-events-none"
        style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="glass-dock pointer-events-auto p-[5px] rounded-full flex items-center gap-0.5 flex-1 max-w-[348px] justify-between">
          {MOBILE_PRIMARY_NAV.map((tabId) => {
            const item = NAV_ITEMS.find((n) => n.id === tabId)!;
            const Icon = item.icon;
            const active = activeTab === tabId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`press-tactile flex-1 min-h-[44px] px-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="w-[17px] h-[17px]" strokeWidth={active ? 1.9 : 1.6} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            aria-label="More modules"
            className={`press-tactile flex-1 min-h-[44px] px-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              isMoreActive
                ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <MoreHorizontal className="w-[17px] h-[17px]" strokeWidth={1.8} />
            <span>More</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setQuickSheetOpen(true)}
          aria-label="Quick actions"
          className="press-tactile pointer-events-auto w-[52px] h-[52px] rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-lg flex items-center justify-center shrink-0 cursor-pointer border border-white/20 dark:border-black/10"
        >
          <Plus className="w-5 h-5" strokeWidth={2.2} />
        </button>
      </nav>

      {/* Quick Actions Frosted Sheet (Walk-in Snack, Start Station, Collect Udhaar, Quick Expense) */}
      {quickSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          onClick={() => setQuickSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Quick actions menu"
        >
          <div
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-4 sm:p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center" aria-hidden="true">
              <div className="w-9 h-1 rounded-full bg-ink/20" />
            </div>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base font-semibold text-ink">Quick Actions</h2>
              <button
                type="button"
                onClick={() => setQuickSheetOpen(false)}
                aria-label="Close quick actions"
                className="w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('floor');
                  setQuickStartTrigger((n) => n + 1);
                  setQuickSheetOpen(false);
                }}
                className="press-tactile flex flex-col items-start gap-2.5 p-4 rounded-[16px] matte-black-card text-left cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full bg-white/14 flex items-center justify-center">
                  <Play className="w-4 h-4 text-emerald-300" strokeWidth={2} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-white">Start Station</div>
                  <div className="text-[11px] text-white/65">Open next free seat</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('stock');
                  setQuickSheetOpen(false);
                }}
                className="press-tactile flex flex-col items-start gap-2.5 p-4 rounded-[16px] glass-well hover:border-hairline-strong text-left cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full badge-available flex items-center justify-center">
                  <Coffee className="w-4 h-4" strokeWidth={1.8} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-ink">Walk-in Snack</div>
                  <div className="text-[11px] text-ink-muted">Counter tuck-shop</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('offers');
                  setQuickSheetOpen(false);
                }}
                className="press-tactile flex flex-col items-start gap-2.5 p-4 rounded-[16px] glass-well hover:border-hairline-strong text-left cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full badge-paused flex items-center justify-center">
                  <Wallet className="w-4 h-4" strokeWidth={1.8} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-ink">Collect Udhaar</div>
                  <div className="text-[11px] text-ink-muted">Remind &amp; settle</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('ledger');
                  setQuickSheetOpen(false);
                }}
                className="press-tactile flex flex-col items-start gap-2.5 p-4 rounded-[16px] glass-well hover:border-hairline-strong text-left cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full badge-running flex items-center justify-center">
                  <ReceiptText className="w-4 h-4" strokeWidth={1.8} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-ink">Quick Expense</div>
                  <div className="text-[11px] text-ink-muted">Log &amp; Z-Report</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile "More" Frosted Bottom Sheet (Stock, Offers, Branding & Rules, Theme) */}
      {moreSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-xs"
          onClick={() => setMoreSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="More workspace options"
        >
          <div
            className="sheet-enter glass-sheet w-full rounded-t-[24px] p-4 pb-[calc(20px+env(safe-area-inset-bottom))] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center" aria-hidden="true">
              <div className="w-9 h-1 rounded-full bg-ink/20" />
            </div>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base font-semibold text-ink">More Modules</h2>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Close more menu"
                className="w-10 h-10 rounded-full flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => { setActiveTab('stock'); setMoreSheetOpen(false); }}
                className={`press-tactile flex items-center gap-3 p-4 rounded-[14px] border text-left cursor-pointer ${
                  activeTab === 'stock' ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent' : 'border-hairline bg-surface-subtle text-ink'
                }`}
              >
                <Package className="w-5 h-5 shrink-0" strokeWidth={1.7} />
                <div>
                  <div className="text-sm font-semibold">Stock</div>
                  <div className="text-[11px] opacity-70">Tuck-shop &amp; COGS</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('offers'); setMoreSheetOpen(false); }}
                className={`press-tactile flex items-center gap-3 p-4 rounded-[14px] border text-left cursor-pointer ${
                  activeTab === 'offers' ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent' : 'border-hairline bg-surface-subtle text-ink'
                }`}
              >
                <Tag className="w-5 h-5 shrink-0" strokeWidth={1.7} />
                <div>
                  <div className="text-sm font-semibold">Offers</div>
                  <div className="text-[11px] opacity-70">Tokens &amp; Udhaar</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => { setSettingsOpen(true); setMoreSheetOpen(false); }}
                className="press-tactile flex items-center gap-3 p-4 rounded-[14px] border border-hairline bg-surface-subtle text-ink text-left cursor-pointer"
              >
                <Settings className="w-5 h-5 shrink-0" strokeWidth={1.7} />
                <div>
                  <div className="text-sm font-semibold">Settings</div>
                  <div className="text-[11px] text-ink-muted">Branding &amp; Rules</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => { triggerThemeToggle(); setMoreSheetOpen(false); }}
                className="press-tactile flex items-center gap-3 p-4 rounded-[14px] border border-hairline bg-surface-subtle text-ink text-left cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-5 h-5 shrink-0" strokeWidth={1.7} /> : <Moon className="w-5 h-5 shrink-0" strokeWidth={1.7} />}
                <div>
                  <div className="text-sm font-semibold">{theme === 'dark' ? 'Light Glass' : 'Dark Glass'}</div>
                  <div className="text-[11px] text-ink-muted">Switch theme</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals & Sheets (mounted lazily only when opened) */}
      {db && (
        <Suspense fallback={null}>
          {checkoutStation && (
            <CheckoutDrawer
              station={checkoutStation}
              assets={db.assets}
              selectedControllerIds={checkoutSelectedCtrlIds}
              branding={db.branding}
              customers={db.customers}
              memberships={db.memberships}
              activeCampaign={activeCampaign}
              isOwnerMode={isOwnerMode}
              onClose={() => {
                setCheckoutStationId(null);
                setCheckoutSelectedCtrlIds(undefined);
              }}
              onComplete={handleCompleteCheckout}
              onRequireOwner={requireOwner}
            />
          )}
          {receiptTx && (
            <ReceiptModal
              transaction={receiptTx}
              branding={db.branding}
              onClose={() => setReceiptTx(null)}
            />
          )}
          {paletteOpen && (
            <CommandPalette
              open={paletteOpen}
              stations={db.stations}
              isOwnerMode={isOwnerMode}
              onClose={() => setPaletteOpen(false)}
              onNavigate={(tab) => setActiveTab(tab)}
              onOpenStation={(id) => setSelectedStationId(id)}
              onToggleTheme={triggerThemeToggle}
              onToggleOwnerLock={handleToggleOwnerLock}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
          {settingsOpen && (
            <OnboardingModal
              open={settingsOpen}
              branding={db.branding}
              isOwnerMode={isOwnerMode}
              onClose={() => setSettingsOpen(false)}
              onSaveBranding={handleSaveBranding}
              onResetDemo={() => void handleResetDemo()}
              onStartBlankLounge={(cfg) => void handleStartBlankLounge(cfg)}
              onRequireOwner={requireOwner}
            />
          )}
          {pinRequest && (
            <PinGateModal
              open={Boolean(pinRequest)}
              title={pinRequest?.title}
              description={pinRequest?.description}
              ownerPinHash={db.branding.ownerPinHash}
              isDefaultPin={db.branding.ownerPinIsDefault}
              biometricCredentialId={db.branding.biometricCredentialId}
              requireReason={pinRequest?.requireReason}
              onClose={() => setPinRequest(null)}
              onVerified={(reason) => pinRequest?.onApproved(reason)}
            />
          )}
        </Suspense>
      )}

      {/* Quick Add First Station Frosted Modal */}
      {showAddFirstStation && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          onClick={() => setShowAddFirstStation(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Add station"
        >
          <form
            onSubmit={handleAddQuickStation}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-ink">Add Station</h2>
                <p className="text-xs text-ink-muted">Create a TV/station and optional shared controllers.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddFirstStation(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="text-[11px] font-medium text-ink-muted">Station name</span>
                <input
                  value={newStationName}
                  onChange={(e) => setNewStationName(e.target.value)}
                  placeholder="TV 1"
                  required
                  className="w-full h-10 px-3 rounded-[12px] glass-well text-sm text-ink focus:outline-none"
                />
              </label>
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="text-[11px] font-medium text-ink-muted">Type</span>
                <select
                  value={newStationKind}
                  onChange={(e) => setNewStationKind(e.target.value as Station['kind'])}
                  className="w-full h-10 px-3 rounded-[12px] glass-well text-sm text-ink focus:outline-none"
                >
                  <option value="PS5">PS5 / Console TV</option>
                  <option value="Gaming PC">Gaming PC</option>
                  <option value="Xbox">Xbox</option>
                  <option value="Pool Table">Pool Table</option>
                  <option value="VR Pod">VR Pod</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Rate ({db?.branding.currency ?? '₹'}/hr)</span>
                <input
                  type="number"
                  min={10}
                  inputMode="numeric"
                  value={newStationRate}
                  onChange={(e) => setNewStationRate(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-[12px] glass-well text-sm font-mono tabular-nums text-ink focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Add shared controllers</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  inputMode="numeric"
                  value={newStationPoolCount}
                  onChange={(e) => setNewStationPoolCount(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-[12px] glass-well text-sm font-mono tabular-nums text-ink focus:outline-none"
                />
              </label>
            </div>
            <button
              type="submit"
              className="press-tactile w-full h-11 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-sm font-semibold cursor-pointer"
            >
              Add to Floor
            </button>
          </form>
        </div>
      )}

      {/* Counter Guard Full-Screen Frosted Lock Overlay */}
      {db && counterLocked && (
        <CounterLockOverlay
          open={counterLocked}
          stations={db.stations}
          branding={db.branding}
          nowMs={nowMs}
          onUnlock={handleUnlockCounter}
        />
      )}

      {/* Subtle Frosted Toast Confirmation with 4-second Undo */}
      {toast && (
        <div
          role="status"
          className="modal-enter fixed bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-8 right-4 lg:right-8 z-50 inline-flex items-center gap-2.5 pl-4 pr-2.5 py-2 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-lg text-xs font-medium"
        >
          <span>{toast.message}</span>
          {toast.canUndo ? (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/18 dark:bg-black/12 text-white dark:text-[#141518] text-[11px] font-semibold hover:bg-white/28 cursor-pointer"
            >
              <Undo2 className="w-3 h-3" strokeWidth={2.2} />
              Undo
            </button>
          ) : (
            <span className="w-1.5" aria-hidden="true" />
          )}
        </div>
      )}
    </div>
  );
}
