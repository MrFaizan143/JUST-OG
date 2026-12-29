import { calculateTimeCharge } from './billing';
import type {
  ActiveSession,
  Asset,
  BillingMode,
  ControllerSessionEntry,
  RoundingRule,
  SessionEvent,
  SessionMode,
  Station,
} from './types';

export interface ControllerPoolStats {
  total: number;
  active: number;
  available: number;
  charging: number;
  maintenance: number;
}

export function getControllerPoolStats(assets: Asset[]): ControllerPoolStats {
  const controllers = assets.filter((a) => a.category === 'Controller' && a.status !== 'Retired');
  return {
    total: controllers.length,
    active: controllers.filter((a) => a.status === 'In Session').length,
    available: controllers.filter((a) => a.status === 'Ready').length,
    charging: controllers.filter((a) => a.status === 'Charging').length,
    maintenance: controllers.filter((a) => a.status === 'Maintenance').length,
  };
}

function appendEvent(session: ActiveSession, event: SessionEvent): SessionEvent[] {
  const existing = Array.isArray(session.events) ? session.events : [];
  return [...existing, event];
}

export function getElapsedMs(session: ActiveSession, now = Date.now()): number {
  const effectiveEnd = session.pausedAt ?? now;
  return Math.max(0, effectiveEnd - session.startedAt - session.totalPausedMs);
}

export function getElapsedMinutes(session: ActiveSession, now = Date.now()): number {
  return getElapsedMs(session, now) / 60000;
}

export function getRemainingMs(session: ActiveSession, now = Date.now()): number | null {
  if (session.mode !== 'preset' || session.presetMinutes === null) return null;
  const targetMs = (session.presetMinutes + session.extendedMinutes) * 60000;
  return targetMs - getElapsedMs(session, now);
}

export function formatTimerHMS(ms: number): string {
  const neg = ms < 0;
  const totalSec = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const core = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return neg ? `-${core}` : core;
}

export function getControllerEntryElapsedMs(
  entry: ControllerSessionEntry,
  now = Date.now()
): number {
  if (entry.status !== 'active') {
    return Math.max(0, Math.round(entry.minutesPlayed * 60000));
  }
  const effectiveEnd = entry.pausedAt ?? now;
  return Math.max(0, effectiveEnd - entry.startedAt - entry.totalPausedMs);
}

export function getControllerEntryMinutes(
  entry: ControllerSessionEntry,
  now = Date.now()
): number {
  if (entry.status !== 'active') {
    return Math.max(0, entry.minutesPlayed);
  }
  return getControllerEntryElapsedMs(entry, now) / 60000;
}

export function calculateControllerEntryCharge(params: {
  entry: ControllerSessionEntry;
  now?: number;
  billingMode?: BillingMode;
  roundingRule?: RoundingRule;
  graceMinutes?: number;
  minCharge?: number;
}): { minutes: number; charge: number } {
  const now = params.now ?? Date.now();
  const { entry } = params;
  if (entry.status === 'frozen') {
    return {
      minutes: Math.max(0, Math.round(entry.minutesPlayed)),
      charge: Math.max(0, Math.round(entry.accruedCharge)),
    };
  }
  if (entry.status === 'settled') {
    return { minutes: 0, charge: 0 };
  }
  const rawMinutes = Math.max(0, Math.floor(getControllerEntryMinutes(entry, now)));
  const res = calculateTimeCharge({
    rawMinutes,
    hourlyRate: entry.hourlyRateSnapshot,
    billingMode: params.billingMode ?? 'exact',
    roundingRule: params.roundingRule ?? 'exact',
    graceMinutes: params.graceMinutes ?? 0,
    minCharge: params.minCharge ?? 0,
  });
  return { minutes: res.billableMinutes, charge: res.gamingCharge };
}

/**
 * Returns normalized per-controller entries for both modern `session.controllers` sessions
 * and legacy `session.controllerAssetIds` sessions seamlessly.
 */
export function getSessionControllerEntries(
  session: ActiveSession,
  assets: Asset[]
): ControllerSessionEntry[] {
  if (session.controllers && Object.keys(session.controllers).length > 0) {
    return Object.values(session.controllers).filter((e) => e.status !== 'settled');
  }
  return session.controllerAssetIds.map((id) => {
    const asset = assets.find((a) => a.id === id);
    const startedAt = session.controllerAssignedAt?.[id] ?? session.startedAt;
    const isFrozen = Boolean(session.frozenControllers?.[id]);
    return {
      assetId: id,
      tag: asset?.tag ?? id,
      playerName: '',
      startedAt,
      pausedAt: session.pausedAt,
      totalPausedMs: session.totalPausedMs,
      frozenAt: session.frozenControllers?.[id] ?? null,
      hourlyRateSnapshot: session.hourlyRateSnapshot,
      accruedCharge: 0,
      minutesPlayed: 0,
      status: isFrozen ? 'frozen' : 'active',
    };
  });
}

export interface SessionGroupTotals {
  isControllerPoolBilling: boolean;
  liveRatePerHour: number;
  activeCount: number;
  frozenCount: number;
  activeMinutes: number;
  gamingSubtotal: number;
  stockSubtotal: number;
  damageFee: number;
  grandSubtotal: number;
  entries: (ControllerSessionEntry & { liveMinutes: number; liveCharge: number })[];
}

/**
 * Calculates live combined rate, individual controller charges, frozen charges,
 * snacks, and damage fee for a station's active session.
 */
export function getSessionGroupTotals(params: {
  session: ActiveSession;
  assets: Asset[];
  now?: number;
  billingMode?: BillingMode;
  roundingRule?: RoundingRule;
  graceMinutes?: number;
  minCharge?: number;
  compMinutes?: number;
}): SessionGroupTotals {
  const now = params.now ?? Date.now();
  const { session } = params;
  const stockSubtotal = session.cart.reduce((s, i) => s + i.qty * i.unitSellPrice, 0);
  const damageFee = Math.max(0, Math.round(session.damageFee ?? 0));

  const hasExplicitControllerMap =
    Boolean(session.controllers && Object.keys(session.controllers).length > 0);

  if (hasExplicitControllerMap) {
    const rawEntries = Object.values(session.controllers!).filter((e) => e.status !== 'settled');
    let liveRatePerHour = 0;
    let activeCount = 0;
    let frozenCount = 0;
    let gamingSubtotal = 0;
    let maxActiveMinutes = 0;

    const entries = rawEntries.map((entry) => {
      const calc = calculateControllerEntryCharge({
        entry,
        now,
        billingMode: params.billingMode,
        roundingRule: params.roundingRule,
        graceMinutes: params.graceMinutes,
        minCharge: params.minCharge,
      });
      if (entry.status === 'active') {
        activeCount++;
        liveRatePerHour += entry.hourlyRateSnapshot;
        maxActiveMinutes = Math.max(maxActiveMinutes, calc.minutes);
      } else if (entry.status === 'frozen') {
        frozenCount++;
      }
      gamingSubtotal += calc.charge;
      return { ...entry, liveMinutes: calc.minutes, liveCharge: calc.charge };
    });

    // Apply comp minutes against active live rate fairly
    const compMins = Math.max(0, params.compMinutes ?? session.compMinutes ?? 0);
    if (compMins > 0 && liveRatePerHour > 0) {
      const compDeduction = Math.round((compMins / 60) * session.hourlyRateSnapshot);
      gamingSubtotal = Math.max(0, gamingSubtotal - compDeduction);
    }

    const partialOffset = Math.max(0, Math.round(session.partialSettledAmount ?? 0));
    gamingSubtotal = Math.max(0, gamingSubtotal - partialOffset);

    return {
      isControllerPoolBilling: true,
      liveRatePerHour: Math.round(liveRatePerHour),
      activeCount,
      frozenCount,
      activeMinutes: maxActiveMinutes,
      gamingSubtotal: Math.round(gamingSubtotal),
      stockSubtotal: Math.round(stockSubtotal),
      damageFee,
      grandSubtotal: Math.round(gamingSubtotal + stockSubtotal + damageFee),
      entries,
    };
  }

  // Fallback for legacy flat-station sessions (PC, Pool, VR, or demo seeds)
  const rawMinutes = Math.max(0, Math.floor(getElapsedMinutes(session, now)));
  const compMins = Math.max(0, params.compMinutes ?? session.compMinutes ?? 0);
  const charge = calculateTimeCharge({
    rawMinutes,
    hourlyRate: session.hourlyRateSnapshot,
    billingMode: params.billingMode ?? 'exact',
    roundingRule: params.roundingRule ?? 'exact',
    graceMinutes: params.graceMinutes ?? 0,
    minCharge: params.minCharge ?? 0,
    rewardMinutesApplied: compMins,
  });
  const partialOffset = Math.max(0, Math.round(session.partialSettledAmount ?? 0));
  const gamingSubtotal = Math.max(0, charge.gamingCharge - partialOffset);
  const entries = getSessionControllerEntries(session, params.assets).map((entry) => ({
    ...entry,
    liveMinutes: charge.billableMinutes,
    liveCharge: 0,
  }));

  return {
    isControllerPoolBilling: false,
    liveRatePerHour: Math.round(session.hourlyRateSnapshot),
    activeCount: session.controllerAssetIds.length,
    frozenCount: Object.keys(session.frozenControllers ?? {}).length,
    activeMinutes: charge.billableMinutes,
    gamingSubtotal: Math.round(gamingSubtotal),
    stockSubtotal: Math.round(stockSubtotal),
    damageFee,
    grandSubtotal: Math.round(gamingSubtotal + stockSubtotal + damageFee),
    entries,
  };
}

export function startStationSession(params: {
  station: Station;
  mode: SessionMode;
  presetMinutes: number | null;
  hourlyRateSnapshot: number;
  customerName?: string;
  customerPhone?: string;
  customerToken?: string;
  customerId?: string | null;
  controllerAssetIds?: string[];
  controllerPlayerNames?: Record<string, string>;
  controllerTagsById?: Record<string, string>;
  useControllerPoolBilling?: boolean;
  playerCount?: number;
  now?: number;
}): Station {
  const now = params.now ?? Date.now();
  const controllerAssetIds = Array.from(new Set(params.controllerAssetIds ?? []));
  const controllerAssignedAt: Record<string, number> = {};
  const controllers: Record<string, ControllerSessionEntry> = {};

  for (const cid of controllerAssetIds) {
    controllerAssignedAt[cid] = now;
    if (params.useControllerPoolBilling) {
      controllers[cid] = {
        assetId: cid,
        tag: params.controllerTagsById?.[cid] ?? cid,
        playerName: params.controllerPlayerNames?.[cid]?.trim() ?? '',
        startedAt: now,
        pausedAt: null,
        totalPausedMs: 0,
        frozenAt: null,
        hourlyRateSnapshot: Number.isFinite(params.hourlyRateSnapshot)
          ? Math.max(0, params.hourlyRateSnapshot)
          : 50,
        accruedCharge: 0,
        minutesPlayed: 0,
        status: 'active',
      };
    }
  }

  const tagsSummary = controllerAssetIds
    .map((id) => params.controllerTagsById?.[id] ?? id)
    .join(', ');

  const session: ActiveSession = {
    id: `ses-${now}-${Math.random().toString(36).slice(2, 6)}`,
    stationId: params.station.id,
    mode: params.mode,
    startedAt: now,
    presetMinutes: params.mode === 'preset' ? Math.max(15, params.presetMinutes ?? 60) : null,
    pausedAt: null,
    totalPausedMs: 0,
    extendedMinutes: 0,
    hourlyRateSnapshot: Number.isFinite(params.hourlyRateSnapshot)
      ? Math.max(0, params.hourlyRateSnapshot)
      : 0,
    playerCount: Math.max(
      1,
      Math.min(12, Math.round(params.playerCount ?? (controllerAssetIds.length || 1)))
    ),
    customerId: params.customerId ?? null,
    customerName: params.customerName?.trim() ?? '',
    customerPhone: params.customerPhone?.trim() ?? '',
    customerToken: params.customerToken ?? '',
    controllerAssetIds,
    controllerAssignedAt,
    controllers: params.useControllerPoolBilling ? controllers : undefined,
    settledControllerCharge: 0,
    settledControllerMinutes: 0,
    events: [
      {
        at: now,
        type: 'START',
        detail: tagsSummary
          ? `Started ${params.station.name} with ${tagsSummary} (${controllerAssetIds.length} × ₹${params.hourlyRateSnapshot}/hr)`
          : `Started ${params.station.name} at ₹${params.hourlyRateSnapshot}/hr`,
      },
    ],
    partialSettledAmount: 0,
    partialSettledPlayers: 0,
    swapHistory: [],
    cart: [],
    notes: '',
  };

  return {
    ...params.station,
    status: 'Running',
    activeSession: session,
  };
}

export function togglePauseStation(station: Station, now = Date.now()): Station {
  if (!station.activeSession) return station;
  const s = station.activeSession;

  if (s.pausedAt === null) {
    const nextControllers = s.controllers
      ? Object.fromEntries(
          Object.entries(s.controllers).map(([id, entry]) => [
            id,
            entry.status === 'active' && entry.pausedAt === null
              ? { ...entry, pausedAt: now }
              : entry,
          ])
        )
      : undefined;

    return {
      ...station,
      status: 'Paused',
      activeSession: {
        ...s,
        pausedAt: now,
        controllers: nextControllers,
        events: appendEvent(s, { at: now, type: 'PAUSE', detail: `Paused ${station.name}` }),
      },
    };
  }

  const pausedDuration = Math.max(0, now - s.pausedAt);
  const nextControllers = s.controllers
    ? Object.fromEntries(
        Object.entries(s.controllers).map(([id, entry]) => {
          if (entry.status !== 'active' || entry.pausedAt === null) return [id, entry];
          const dur = Math.max(0, now - entry.pausedAt);
          return [id, { ...entry, pausedAt: null, totalPausedMs: entry.totalPausedMs + dur }];
        })
      )
    : undefined;

  return {
    ...station,
    status: 'Running',
    activeSession: {
      ...s,
      pausedAt: null,
      totalPausedMs: s.totalPausedMs + pausedDuration,
      controllers: nextControllers,
      events: appendEvent(s, { at: now, type: 'RESUME', detail: `Resumed ${station.name}` }),
    },
  };
}

export function extendStationSession(
  station: Station,
  addMinutes: number,
  now = Date.now()
): Station {
  if (!station.activeSession) return station;
  const delta = Math.round(Number.isFinite(addMinutes) ? addMinutes : 0);
  if (delta === 0) return station;

  const s = station.activeSession;
  if (s.mode === 'open') {
    if (delta < 0) return station;
    return {
      ...station,
      activeSession: {
        ...s,
        mode: 'preset',
        presetMinutes: Math.max(15, Math.ceil(getElapsedMinutes(s, now) / 15) * 15),
        extendedMinutes: delta,
        events: appendEvent(s, { at: now, type: 'EXTEND', detail: `Extended +${delta} min` }),
      },
    };
  }

  const nextExt = Math.max(-(s.presetMinutes ?? 0) + 15, s.extendedMinutes + delta);
  return {
    ...station,
    activeSession: {
      ...s,
      extendedMinutes: nextExt,
      events: appendEvent(s, {
        at: now,
        type: 'EXTEND',
        detail: delta > 0 ? `Extended +${delta} min` : `Adjusted ${delta} min`,
      }),
    },
  };
}

/**
 * Computes minutes a specific controller actually ran inside an active session
 * so mid-session swaps never double-count elapsed time.
 */
export function getControllerSessionMinutes(
  session: ActiveSession,
  assetId: string,
  now = Date.now()
): number {
  const entry = session.controllers?.[assetId];
  if (entry) return Math.max(0, Math.round(getControllerEntryMinutes(entry, now)));
  const assignedAt = session.controllerAssignedAt?.[assetId];
  if (typeof assignedAt === 'number' && Number.isFinite(assignedAt)) {
    const effectiveEnd = session.pausedAt ?? now;
    return Math.max(0, Math.round((effectiveEnd - Math.max(assignedAt, session.startedAt)) / 60000));
  }
  return Math.max(0, Math.round(getElapsedMinutes(session, now)));
}

/**
 * Swaps a controller on an active session WITHOUT resetting startedAt, totalPausedMs, or cart.
 */
export function swapSessionController(params: {
  station: Station;
  assets: Asset[];
  fromAssetId: string | null;
  toAssetId: string;
  reason: string;
  sendOldTo: 'Charging' | 'Maintenance' | 'Ready';
  now?: number;
}): { station: Station; assets: Asset[]; ok: boolean; error?: string } {
  const now = params.now ?? Date.now();
  const { station, fromAssetId, toAssetId } = params;
  if (!station.activeSession) {
    return { station, assets: params.assets, ok: false, error: 'Station has no active session.' };
  }
  if (fromAssetId && fromAssetId === toAssetId) {
    return { station, assets: params.assets, ok: false, error: 'Pick a different replacement controller.' };
  }

  const targetAsset = params.assets.find((a) => a.id === toAssetId);
  if (!targetAsset) {
    return { station, assets: params.assets, ok: false, error: 'Replacement controller not found.' };
  }
  if (
    targetAsset.status === 'In Session' ||
    targetAsset.status === 'Maintenance' ||
    targetAsset.status === 'Retired'
  ) {
    return {
      station,
      assets: params.assets,
      ok: false,
      error: `${targetAsset.tag} is currently ${targetAsset.status}.`,
    };
  }
  if (station.activeSession.controllerAssetIds.includes(toAssetId)) {
    return {
      station,
      assets: params.assets,
      ok: false,
      error: `${targetAsset.tag} is already assigned here.`,
    };
  }

  const oldAsset = fromAssetId ? params.assets.find((a) => a.id === fromAssetId) ?? null : null;
  const oldElapsedMin = oldAsset
    ? getControllerSessionMinutes(station.activeSession, oldAsset.id, now)
    : 0;

  const nextControllerIds = oldAsset
    ? station.activeSession.controllerAssetIds.map((id) => (id === oldAsset.id ? toAssetId : id))
    : [...station.activeSession.controllerAssetIds, toAssetId];

  const nextAssignedAt: Record<string, number> = {
    ...(station.activeSession.controllerAssignedAt ?? {}),
    [toAssetId]: now,
  };
  if (oldAsset) delete nextAssignedAt[oldAsset.id];

  // Preserve exact continuous clock on swap when using controller-pool billing
  let nextControllers = station.activeSession.controllers
    ? { ...station.activeSession.controllers }
    : undefined;
  if (nextControllers) {
    const prevEntry = oldAsset ? nextControllers[oldAsset.id] : undefined;
    if (oldAsset) delete nextControllers[oldAsset.id];
    nextControllers[toAssetId] = prevEntry
      ? { ...prevEntry, assetId: toAssetId, tag: targetAsset.tag }
      : {
          assetId: toAssetId,
          tag: targetAsset.tag,
          playerName: '',
          startedAt: now,
          pausedAt: station.activeSession.pausedAt,
          totalPausedMs: 0,
          frozenAt: null,
          hourlyRateSnapshot: station.activeSession.hourlyRateSnapshot,
          accruedCharge: 0,
          minutesPlayed: 0,
          status: 'active',
        };
  }

  const nextSwapRecord = {
    at: now,
    fromAssetId: oldAsset?.id ?? null,
    fromTag: oldAsset?.tag ?? 'None',
    toAssetId: targetAsset.id,
    toTag: targetAsset.tag,
    reason: params.reason.trim() || 'Battery / stick-drift swap',
  };

  const nextStation: Station = {
    ...station,
    activeSession: {
      ...station.activeSession,
      controllerAssetIds: Array.from(new Set(nextControllerIds)),
      controllerAssignedAt: nextAssignedAt,
      controllers: nextControllers,
      swapHistory: [...station.activeSession.swapHistory, nextSwapRecord],
      events: appendEvent(station.activeSession, {
        at: now,
        type: 'CTRL_SWAP',
        controllerTag: targetAsset.tag,
        detail: `Swapped ${oldAsset?.tag ?? 'None'} → ${targetAsset.tag} (${nextSwapRecord.reason})`,
      }),
    },
  };

  const freeDockSlot =
    params.sendOldTo === 'Charging'
      ? [1, 2, 3, 4, 5, 6].find(
          (slot) =>
            !params.assets.some(
              (a) => a.id !== oldAsset?.id && a.dockSlot === slot && a.status === 'Charging'
            )
        ) ?? null
      : null;

  const nextAssets = params.assets.map((a) => {
    if (oldAsset && a.id === oldAsset.id) {
      return {
        ...a,
        status: params.sendOldTo,
        stationId: null,
        dockSlot: freeDockSlot,
        chargingStartedAt: params.sendOldTo === 'Charging' ? now : null,
        continuousMinutes: 0,
        totalUsageMinutes: a.totalUsageMinutes + oldElapsedMin,
      };
    }
    if (a.id === targetAsset.id) {
      return {
        ...a,
        status: 'In Session' as const,
        stationId: station.id,
        dockSlot: null,
        chargingStartedAt: null,
        continuousMinutes: 0,
      };
    }
    return a;
  });

  return { station: nextStation, assets: nextAssets, ok: true };
}

/**
 * Adds a free controller from the physical pool mid-session without resetting timers.
 */
export function addSessionController(params: {
  station: Station;
  assets: Asset[];
  assetId: string;
  playerName?: string;
  hourlyRate?: number;
  now?: number;
}): { station: Station; assets: Asset[]; ok: boolean; error?: string } {
  const now = params.now ?? Date.now();
  const { station, assetId } = params;
  if (!station.activeSession) {
    return { station, assets: params.assets, ok: false, error: 'No active session.' };
  }
  const target = params.assets.find((a) => a.id === assetId && a.category === 'Controller');
  if (!target) {
    return { station, assets: params.assets, ok: false, error: 'Controller not found.' };
  }
  if (target.status !== 'Ready' && target.status !== 'Charging') {
    return { station, assets: params.assets, ok: false, error: `${target.tag} is ${target.status}.` };
  }
  if (station.activeSession.controllerAssetIds.includes(assetId)) {
    return { station, assets: params.assets, ok: false, error: `${target.tag} is already assigned.` };
  }

  const rate =
    typeof params.hourlyRate === 'number' && Number.isFinite(params.hourlyRate)
      ? Math.max(0, params.hourlyRate)
      : station.activeSession.hourlyRateSnapshot;

  const nextControllers: Record<string, ControllerSessionEntry> = {
    ...(station.activeSession.controllers ?? {}),
    [assetId]: {
      assetId,
      tag: target.tag,
      playerName: params.playerName?.trim() ?? '',
      startedAt: now,
      pausedAt: station.activeSession.pausedAt,
      totalPausedMs: 0,
      frozenAt: null,
      hourlyRateSnapshot: rate,
      accruedCharge: 0,
      minutesPlayed: 0,
      status: 'active',
    },
  };

  // Backfill any previously attached legacy controller ids so billing stays consistent
  if (!station.activeSession.controllers) {
    for (const prevId of station.activeSession.controllerAssetIds) {
      if (!nextControllers[prevId]) {
        const prevAsset = params.assets.find((a) => a.id === prevId);
        nextControllers[prevId] = {
          assetId: prevId,
          tag: prevAsset?.tag ?? prevId,
          playerName: '',
          startedAt: station.activeSession.controllerAssignedAt?.[prevId] ?? station.activeSession.startedAt,
          pausedAt: station.activeSession.pausedAt,
          totalPausedMs: station.activeSession.totalPausedMs,
          frozenAt: null,
          hourlyRateSnapshot: rate,
          accruedCharge: 0,
          minutesPlayed: 0,
          status: 'active',
        };
      }
    }
  }

  const nextStation: Station = {
    ...station,
    activeSession: {
      ...station.activeSession,
      controllerAssetIds: [...station.activeSession.controllerAssetIds, assetId],
      controllerAssignedAt: {
        ...(station.activeSession.controllerAssignedAt ?? {}),
        [assetId]: now,
      },
      controllers: station.activeSession.controllers ? nextControllers : undefined,
      playerCount: Math.max(
        station.activeSession.playerCount,
        station.activeSession.controllerAssetIds.length + 1
      ),
      events: appendEvent(station.activeSession, {
        at: now,
        type: 'CTRL_ON',
        controllerTag: target.tag,
        detail: `${target.tag}${params.playerName?.trim() ? ` (${params.playerName.trim()})` : ''} joined ${station.name}`,
      }),
    },
  };

  const nextAssets = params.assets.map((a) =>
    a.id === assetId
      ? {
          ...a,
          status: 'In Session' as const,
          stationId: station.id,
          dockSlot: null,
          chargingStartedAt: null,
          continuousMinutes: 0,
        }
      : a
  );

  return { station: nextStation, assets: nextAssets, ok: true };
}

/**
 * Turns OFF one or more active controllers mid-session: freezes their exact minutes and ₹ bill
 * inside the session's accrued subtotal immediately, and returns the hardware to Charging or Ready.
 */
export function turnOffControllers(params: {
  station: Station;
  assets: Asset[];
  assetIds: string[];
  sendTo?: 'Charging' | 'Ready';
  billingMode?: BillingMode;
  roundingRule?: RoundingRule;
  now?: number;
}): { station: Station; assets: Asset[]; ok: boolean; frozenTotal: number; error?: string } {
  const now = params.now ?? Date.now();
  const dest = params.sendTo ?? 'Charging';
  const { station, assetIds } = params;
  if (!station.activeSession) {
    return { station, assets: params.assets, ok: false, frozenTotal: 0, error: 'No active session.' };
  }
  const uniqueIds = Array.from(new Set(assetIds)).filter((id) =>
    station.activeSession!.controllerAssetIds.includes(id)
  );
  if (uniqueIds.length === 0) {
    return { station, assets: params.assets, ok: false, frozenTotal: 0, error: 'No matching active controllers selected.' };
  }

  const s = station.activeSession;
  const nextControllers: Record<string, ControllerSessionEntry> = s.controllers
    ? { ...s.controllers }
    : {};
  const nextAssignedAt = { ...(s.controllerAssignedAt ?? {}) };
  const nextFrozen = { ...(s.frozenControllers ?? {}) };
  let nextEvents = Array.isArray(s.events) ? [...s.events] : [];
  let frozenTotal = 0;
  const usageById: Record<string, number> = {};

  for (const id of uniqueIds) {
    const asset = params.assets.find((a) => a.id === id);
    const existingEntry = nextControllers[id];
    const baseEntry: ControllerSessionEntry = existingEntry ?? {
      assetId: id,
      tag: asset?.tag ?? id,
      playerName: '',
      startedAt: nextAssignedAt[id] ?? s.startedAt,
      pausedAt: s.pausedAt,
      totalPausedMs: s.totalPausedMs,
      frozenAt: null,
      hourlyRateSnapshot: s.hourlyRateSnapshot,
      accruedCharge: 0,
      minutesPlayed: 0,
      status: 'active',
    };

    const calc = calculateControllerEntryCharge({
      entry: baseEntry,
      now,
      billingMode: params.billingMode,
      roundingRule: params.roundingRule,
    });

    nextControllers[id] = {
      ...baseEntry,
      frozenAt: now,
      pausedAt: now,
      minutesPlayed: calc.minutes,
      accruedCharge: calc.charge,
      status: 'frozen',
    };
    frozenTotal += calc.charge;
    usageById[id] = calc.minutes;
    nextFrozen[id] = now;
    delete nextAssignedAt[id];

    nextEvents.push({
      at: now,
      type: 'CTRL_OFF',
      controllerTag: baseEntry.tag,
      detail: `${baseEntry.tag} turned OFF → frozen at ${calc.minutes}m (₹${calc.charge}) · sent to ${dest}`,
    });
  }

  // Ensure remaining active controllers are also represented in nextControllers
  const remainingActiveIds = s.controllerAssetIds.filter((id) => !uniqueIds.includes(id));
  if (!s.controllers) {
    for (const id of remainingActiveIds) {
      const asset = params.assets.find((a) => a.id === id);
      nextControllers[id] = {
        assetId: id,
        tag: asset?.tag ?? id,
        playerName: '',
        startedAt: nextAssignedAt[id] ?? s.startedAt,
        pausedAt: s.pausedAt,
        totalPausedMs: s.totalPausedMs,
        frozenAt: null,
        hourlyRateSnapshot: s.hourlyRateSnapshot,
        accruedCharge: 0,
        minutesPlayed: 0,
        status: 'active',
      };
    }
  }

  const assignedDockSlots = new Set<number>();
  params.assets.forEach((a) => {
    if (a.dockSlot && a.status === 'Charging' && !uniqueIds.includes(a.id)) {
      assignedDockSlots.add(a.dockSlot);
    }
  });

  const nextAssets = params.assets.map((a) => {
    if (!uniqueIds.includes(a.id)) return a;
    let slot: number | null = null;
    if (dest === 'Charging') {
      for (let i = 1; i <= 12; i++) {
        if (!assignedDockSlots.has(i)) {
          slot = i;
          assignedDockSlots.add(i);
          break;
        }
      }
    }
    return {
      ...a,
      status: dest,
      stationId: null,
      dockSlot: slot,
      chargingStartedAt: dest === 'Charging' ? now : null,
      continuousMinutes: 0,
      totalUsageMinutes: a.totalUsageMinutes + (usageById[a.id] ?? 0),
    };
  });

  const nextStation: Station = {
    ...station,
    activeSession: {
      ...s,
      controllerAssetIds: remainingActiveIds,
      controllerAssignedAt: nextAssignedAt,
      frozenControllers: nextFrozen,
      controllers: nextControllers,
      events: nextEvents,
    },
  };

  return { station: nextStation, assets: nextAssets, ok: true, frozenTotal };
}

/**
 * Removes a controller mid-session (legacy helper preserved for compatibility).
 */
export function removeSessionController(params: {
  station: Station;
  assets: Asset[];
  assetId: string;
  sendTo?: 'Ready' | 'Charging' | 'Maintenance';
  now?: number;
}): { station: Station; assets: Asset[]; ok: boolean; error?: string } {
  const now = params.now ?? Date.now();
  const dest = params.sendTo ?? 'Ready';
  const { station, assetId } = params;
  if (!station.activeSession) {
    return { station, assets: params.assets, ok: false, error: 'No active session.' };
  }
  if (!station.activeSession.controllerAssetIds.includes(assetId)) {
    return { station, assets: params.assets, ok: false, error: 'Controller not attached to this session.' };
  }

  const usedMin = getControllerSessionMinutes(station.activeSession, assetId, now);
  const nextAssignedAt = { ...(station.activeSession.controllerAssignedAt ?? {}) };
  delete nextAssignedAt[assetId];

  const nextControllers = station.activeSession.controllers
    ? { ...station.activeSession.controllers }
    : undefined;
  if (nextControllers) delete nextControllers[assetId];

  const freeDockSlot =
    dest === 'Charging'
      ? [1, 2, 3, 4, 5, 6].find(
          (slot) => !params.assets.some((a) => a.id !== assetId && a.dockSlot === slot && a.status === 'Charging')
        ) ?? null
      : null;

  const nextStation: Station = {
    ...station,
    activeSession: {
      ...station.activeSession,
      controllerAssetIds: station.activeSession.controllerAssetIds.filter((id) => id !== assetId),
      controllerAssignedAt: nextAssignedAt,
      controllers: nextControllers,
    },
  };

  const nextAssets = params.assets.map((a) =>
    a.id === assetId
      ? {
          ...a,
          status: dest,
          stationId: null,
          dockSlot: freeDockSlot,
          chargingStartedAt: dest === 'Charging' ? now : null,
          continuousMinutes: 0,
          totalUsageMinutes: a.totalUsageMinutes + usedMin,
        }
      : a
  );

  return { station: nextStation, assets: nextAssets, ok: true };
}

/**
 * MOVE / SPLIT across TVs:
 * Transfers 1 or more active (or frozen) controllers from `fromStation` to `toStation`
 * WITHOUT resetting their active clocks or duplicating any bill!
 * If `toStation` is Available, it starts cleanly hosting those controllers.
 * If `toStation` already has a session, those controllers merge cleanly into its pool.
 * If `fromStation` has 0 remaining controllers and 0 unpaid frozen/snack charges, it returns to Available.
 */
export function moveControllersToStation(params: {
  fromStation: Station;
  toStation: Station;
  assets: Asset[];
  assetIds: string[];
  defaultHourlyRate?: number;
  now?: number;
}): {
  fromStation: Station;
  toStation: Station;
  assets: Asset[];
  ok: boolean;
  movedTags: string[];
  error?: string;
} {
  const now = params.now ?? Date.now();
  const { fromStation, toStation } = params;
  if (!fromStation.activeSession) {
    return { fromStation, toStation, assets: params.assets, ok: false, movedTags: [], error: 'Source TV has no active session.' };
  }
  if (fromStation.id === toStation.id) {
    return { fromStation, toStation, assets: params.assets, ok: false, movedTags: [], error: 'Choose a different TV.' };
  }
  if (toStation.status === 'Maintenance') {
    return { fromStation, toStation, assets: params.assets, ok: false, movedTags: [], error: `${toStation.name} is in Maintenance.` };
  }

  const fromSess = fromStation.activeSession;
  const moveIds = Array.from(new Set(params.assetIds)).filter(
    (id) => fromSess.controllerAssetIds.includes(id) || Boolean(fromSess.controllers?.[id] && fromSess.controllers[id].status !== 'settled')
  );
  if (moveIds.length === 0) {
    return { fromStation, toStation, assets: params.assets, ok: false, movedTags: [], error: 'Select at least 1 controller to move.' };
  }

  // Ensure source map contains full controller entries
  const fromControllers: Record<string, ControllerSessionEntry> = {};
  if (fromSess.controllers) {
    Object.assign(fromControllers, fromSess.controllers);
  } else {
    for (const id of fromSess.controllerAssetIds) {
      const asset = params.assets.find((a) => a.id === id);
      fromControllers[id] = {
        assetId: id,
        tag: asset?.tag ?? id,
        playerName: '',
        startedAt: fromSess.controllerAssignedAt?.[id] ?? fromSess.startedAt,
        pausedAt: fromSess.pausedAt,
        totalPausedMs: fromSess.totalPausedMs,
        frozenAt: null,
        hourlyRateSnapshot: fromSess.hourlyRateSnapshot,
        accruedCharge: 0,
        minutesPlayed: 0,
        status: 'active',
      };
    }
  }

  const movedEntries: ControllerSessionEntry[] = [];
  const movedTags: string[] = [];
  const nextFromAssigned = { ...(fromSess.controllerAssignedAt ?? {}) };
  const nextFromFrozen = { ...(fromSess.frozenControllers ?? {}) };

  for (const id of moveIds) {
    const entry = fromControllers[id];
    if (!entry) continue;
    movedEntries.push({ ...entry });
    movedTags.push(entry.tag);
    delete fromControllers[id];
    delete nextFromAssigned[id];
    delete nextFromFrozen[id];
  }

  const movedActiveIds = movedEntries.filter((e) => e.status === 'active').map((e) => e.assetId);
  const nextFromActiveIds = fromSess.controllerAssetIds.filter((id) => !moveIds.includes(id));
  const remainingFromEntries = Object.values(fromControllers).filter((e) => e.status !== 'settled');
  const fromHasUnbilledItems = fromSess.cart.length > 0 || (fromSess.damageFee ?? 0) > 0;

  // Build updated source station
  const nextFromStation: Station =
    remainingFromEntries.length === 0 && !fromHasUnbilledItems
      ? {
          ...fromStation,
          status: 'Available',
          activeSession: null,
        }
      : {
          ...fromStation,
          activeSession: {
            ...fromSess,
            controllerAssetIds: nextFromActiveIds,
            controllerAssignedAt: nextFromAssigned,
            frozenControllers: nextFromFrozen,
            controllers: fromControllers,
            playerCount: Math.max(1, nextFromActiveIds.length),
            events: appendEvent(fromSess, {
              at: now,
              type: 'CTRL_MOVE_OUT',
              detail: `Moved ${movedTags.join(', ')} → ${toStation.name} (clocks preserved)`,
            }),
          },
        };

  // Build updated destination station (start fresh host session OR merge into running session)
  let nextToStation: Station;
  if (!toStation.activeSession) {
    const toControllers: Record<string, ControllerSessionEntry> = {};
    const toAssigned: Record<string, number> = {};
    let earliestStart = now;
    for (const entry of movedEntries) {
      toControllers[entry.assetId] = entry;
      if (entry.status === 'active') {
        toAssigned[entry.assetId] = entry.startedAt;
        earliestStart = Math.min(earliestStart, entry.startedAt);
      }
    }
    const anyPaused = movedEntries.every((e) => e.status !== 'active' || e.pausedAt !== null);
    const firstPausedAt = movedEntries.find((e) => e.pausedAt !== null)?.pausedAt ?? null;

    nextToStation = {
      ...toStation,
      status: anyPaused && movedActiveIds.length > 0 ? 'Paused' : 'Running',
      activeSession: {
        id: `ses-${now}-${Math.random().toString(36).slice(2, 6)}`,
        stationId: toStation.id,
        mode: 'open',
        startedAt: earliestStart,
        presetMinutes: null,
        pausedAt: anyPaused && movedActiveIds.length > 0 ? firstPausedAt : null,
        totalPausedMs: 0,
        extendedMinutes: 0,
        hourlyRateSnapshot:
          movedEntries[0]?.hourlyRateSnapshot ??
          params.defaultHourlyRate ??
          toStation.hourlyRate,
        playerCount: Math.max(1, movedActiveIds.length),
        customerId: null,
        customerName: movedEntries.find((e) => e.playerName)?.playerName ?? '',
        customerPhone: '',
        customerToken: '',
        controllerAssetIds: movedActiveIds,
        controllerAssignedAt: toAssigned,
        controllers: toControllers,
        settledControllerCharge: 0,
        settledControllerMinutes: 0,
        events: [
          {
            at: now,
            type: 'CTRL_MOVE_IN',
            detail: `Moved ${movedTags.join(', ')} from ${fromStation.name} (clocks preserved)`,
          },
        ],
        swapHistory: [],
        cart: [],
        notes: `Split from ${fromStation.name}`,
      },
    };
  } else {
    const toSess = toStation.activeSession;
    const toControllers: Record<string, ControllerSessionEntry> = {};
    if (toSess.controllers) {
      Object.assign(toControllers, toSess.controllers);
    } else {
      for (const id of toSess.controllerAssetIds) {
        const asset = params.assets.find((a) => a.id === id);
        toControllers[id] = {
          assetId: id,
          tag: asset?.tag ?? id,
          playerName: '',
          startedAt: toSess.controllerAssignedAt?.[id] ?? toSess.startedAt,
          pausedAt: toSess.pausedAt,
          totalPausedMs: toSess.totalPausedMs,
          frozenAt: null,
          hourlyRateSnapshot: toSess.hourlyRateSnapshot,
          accruedCharge: 0,
          minutesPlayed: 0,
          status: 'active',
        };
      }
    }
    const toAssigned = { ...(toSess.controllerAssignedAt ?? {}) };
    for (const entry of movedEntries) {
      toControllers[entry.assetId] = entry;
      if (entry.status === 'active') toAssigned[entry.assetId] = entry.startedAt;
    }
    const nextToActiveIds = Array.from(new Set([...toSess.controllerAssetIds, ...movedActiveIds]));

    nextToStation = {
      ...toStation,
      status: toStation.status === 'Paused' ? 'Paused' : 'Running',
      activeSession: {
        ...toSess,
        controllerAssetIds: nextToActiveIds,
        controllerAssignedAt: toAssigned,
        controllers: toControllers,
        playerCount: Math.max(toSess.playerCount, nextToActiveIds.length),
        events: appendEvent(toSess, {
          at: now,
          type: 'CTRL_MOVE_IN',
          detail: `Merged ${movedTags.join(', ')} from ${fromStation.name} (clocks preserved)`,
        }),
      },
    };
  }

  const nextAssets = params.assets.map((a) => {
    if (movedActiveIds.includes(a.id)) {
      return { ...a, status: 'In Session' as const, stationId: toStation.id };
    }
    if (!nextFromStation.activeSession && fromStation.linkedAssetIds.includes(a.id)) {
      return { ...a, status: 'Ready' as const };
    }
    if (toStation.linkedAssetIds.includes(a.id)) {
      return { ...a, status: 'In Session' as const };
    }
    return a;
  });

  return {
    fromStation: nextFromStation,
    toStation: nextToStation,
    assets: nextAssets,
    ok: true,
    movedTags,
  };
}

/**
 * Cancels / voids a walk-away or wrong-tap session cleanly (₹0 bill, controllers returned to Ready).
 */
export function cancelStationSession(
  station: Station,
  assets: Asset[]
): { station: Station; assets: Asset[]; ok: boolean } {
  if (!station.activeSession) {
    return { station, assets, ok: false };
  }
  const ctrlIds = station.activeSession.controllerAssetIds;
  const linkedIds = station.linkedAssetIds;

  const nextAssets = assets.map((a) => {
    if (ctrlIds.includes(a.id)) {
      return {
        ...a,
        status: 'Ready' as const,
        stationId: null,
        continuousMinutes: 0,
      };
    }
    if (linkedIds.includes(a.id)) {
      return { ...a, status: 'Ready' as const };
    }
    return a;
  });

  return {
    station: {
      ...station,
      status: 'Available',
      activeSession: null,
    },
    assets: nextAssets,
    ok: true,
  };
}

/**
 * Transfers an active group to another Available station WITHOUT resetting or duplicating minutes.
 */
export function transferStationSession(params: {
  fromStation: Station;
  toStation: Station;
  assets: Asset[];
}): { fromStation: Station; toStation: Station; assets: Asset[]; ok: boolean; error?: string } {
  const { fromStation, toStation } = params;
  if (!fromStation.activeSession) {
    return { fromStation, toStation, assets: params.assets, ok: false, error: 'Source station has no active session.' };
  }
  if (fromStation.id === toStation.id) {
    return { fromStation, toStation, assets: params.assets, ok: false, error: 'Select a different target station.' };
  }
  if (toStation.activeSession || toStation.status !== 'Available') {
    return { fromStation, toStation, assets: params.assets, ok: false, error: `${toStation.name} is not available.` };
  }

  const movedSession: ActiveSession = {
    ...fromStation.activeSession,
    stationId: toStation.id,
    events: appendEvent(fromStation.activeSession, {
      at: Date.now(),
      type: 'CTRL_MOVE_IN',
      detail: `Transferred entire session from ${fromStation.name} → ${toStation.name}`,
    }),
  };

  const ctrlIds = movedSession.controllerAssetIds;
  const nextAssets = params.assets.map((a) => {
    if (ctrlIds.includes(a.id)) {
      return { ...a, status: 'In Session' as const, stationId: toStation.id };
    }
    if (fromStation.linkedAssetIds.includes(a.id)) {
      return { ...a, status: 'Ready' as const };
    }
    if (toStation.linkedAssetIds.includes(a.id)) {
      return { ...a, status: 'In Session' as const };
    }
    return a;
  });

  return {
    fromStation: {
      ...fromStation,
      status: 'Available',
      activeSession: null,
    },
    toStation: {
      ...toStation,
      status: movedSession.pausedAt ? 'Paused' : 'Running',
      activeSession: movedSession,
    },
    assets: nextAssets,
    ok: true,
  };
}

/**
 * Global Power Cut freeze: pauses every currently Running station & its active controllers at the exact same timestamp.
 */
export function freezeAllStationsForPowerCut(
  stations: Station[],
  now = Date.now()
): { stations: Station[]; frozenIds: string[] } {
  const frozenIds: string[] = [];
  const next = stations.map((st) => {
    if (st.status !== 'Running' || !st.activeSession || st.activeSession.pausedAt !== null) {
      return st;
    }
    frozenIds.push(st.id);
    const nextControllers = st.activeSession.controllers
      ? Object.fromEntries(
          Object.entries(st.activeSession.controllers).map(([id, entry]) => [
            id,
            entry.status === 'active' && entry.pausedAt === null
              ? { ...entry, pausedAt: now }
              : entry,
          ])
        )
      : undefined;
    return {
      ...st,
      status: 'Paused' as const,
      activeSession: {
        ...st.activeSession,
        pausedAt: now,
        controllers: nextControllers,
        events: appendEvent(st.activeSession, {
          at: now,
          type: 'PAUSE',
          detail: 'Power cut — all timers frozen',
        }),
      },
    };
  });
  return { stations: next, frozenIds };
}

/**
 * Resumes only the stations frozen by the Power Cut, adding exact outage duration to totalPausedMs.
 */
export function resumeAllStationsFromPowerCut(
  stations: Station[],
  frozenIds: string[],
  now = Date.now()
): Station[] {
  const set = new Set(frozenIds);
  return stations.map((st) => {
    if (!st.activeSession || st.activeSession.pausedAt === null) return st;
    if (set.size > 0 && !set.has(st.id)) return st;
    const pausedDur = Math.max(0, now - st.activeSession.pausedAt);
    const nextControllers = st.activeSession.controllers
      ? Object.fromEntries(
          Object.entries(st.activeSession.controllers).map(([id, entry]) => {
            if (entry.status !== 'active' || entry.pausedAt === null) return [id, entry];
            const dur = Math.max(0, now - entry.pausedAt);
            return [id, { ...entry, pausedAt: null, totalPausedMs: entry.totalPausedMs + dur }];
          })
        )
      : undefined;
    return {
      ...st,
      status: 'Running' as const,
      activeSession: {
        ...st.activeSession,
        pausedAt: null,
        totalPausedMs: st.activeSession.totalPausedMs + pausedDur,
        controllers: nextControllers,
        events: appendEvent(st.activeSession, {
          at: now,
          type: 'RESUME',
          detail: 'Power restored — timers resumed',
        }),
      },
    };
  });
}

/**
 * Turns off / freezes a low-battery dead controller mid-session without resetting the station timer,
 * records its exact usage minutes & accrued bill, and moves it straight to Charging in Gear.
 */
export function freezeSessionController(params: {
  station: Station;
  assets: Asset[];
  assetId: string;
  now?: number;
}): { station: Station; assets: Asset[]; ok: boolean; error?: string } {
  const res = turnOffControllers({
    station: params.station,
    assets: params.assets,
    assetIds: [params.assetId],
    sendTo: 'Charging',
    now: params.now,
  });
  return { station: res.station, assets: res.assets, ok: res.ok, error: res.error };
}

export function applyCompMinutes(station: Station, addMinutes: number): Station {
  if (!station.activeSession) return station;
  const delta = Math.round(Number.isFinite(addMinutes) ? addMinutes : 0);
  const nextComp = Math.max(0, (station.activeSession.compMinutes ?? 0) + delta);
  return {
    ...station,
    activeSession: {
      ...station.activeSession,
      compMinutes: nextComp,
      events: appendEvent(station.activeSession, {
        at: Date.now(),
        type: 'COMP',
        detail: `Added ${delta >= 0 ? `+${delta}` : delta} comp min (total ${nextComp}m)`,
      }),
    },
  };
}

export function updateDamageFee(station: Station, amount: number, note: string): Station {
  if (!station.activeSession) return station;
  const safeAmt = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return {
    ...station,
    activeSession: {
      ...station.activeSession,
      damageFee: safeAmt,
      damageNote: note.trim(),
      events: appendEvent(station.activeSession, {
        at: Date.now(),
        type: 'DAMAGE',
        detail: `Damage fee set to ₹${safeAmt}${note.trim() ? ` (${note.trim()})` : ''}`,
      }),
    },
  };
}

/**
 * Settles chosen leaving controllers (active or frozen) while remaining controllers keep playing.
 * Returns updated station, updated assets, and the exact settled entries for receipt generation.
 */
export function settleSelectedControllers(params: {
  station: Station;
  assets: Asset[];
  assetIds: string[];
  sendTo?: 'Charging' | 'Ready';
  billingMode?: BillingMode;
  roundingRule?: RoundingRule;
  now?: number;
}): {
  station: Station;
  assets: Asset[];
  settledEntries: { assetId: string; tag: string; playerName: string; minutes: number; charge: number; hourlyRate: number }[];
  totalCharge: number;
  totalMinutes: number;
  ok: boolean;
} {
  const now = params.now ?? Date.now();
  const dest = params.sendTo ?? 'Ready';
  const { station } = params;
  if (!station.activeSession) {
    return { station, assets: params.assets, settledEntries: [], totalCharge: 0, totalMinutes: 0, ok: false };
  }
  const s = station.activeSession;
  const entries = getSessionControllerEntries(s, params.assets);
  const chosen = entries.filter((e) => params.assetIds.includes(e.assetId));
  if (chosen.length === 0) {
    return { station, assets: params.assets, settledEntries: [], totalCharge: 0, totalMinutes: 0, ok: false };
  }

  const nextControllers: Record<string, ControllerSessionEntry> = s.controllers
    ? { ...s.controllers }
    : {};
  const nextAssigned = { ...(s.controllerAssignedAt ?? {}) };
  const nextFrozen = { ...(s.frozenControllers ?? {}) };
  const settledEntries: { assetId: string; tag: string; playerName: string; minutes: number; charge: number; hourlyRate: number }[] = [];
  let totalCharge = 0;
  let totalMinutes = 0;
  const settledIds = chosen.map((e) => e.assetId);

  for (const entry of chosen) {
    const calc = calculateControllerEntryCharge({
      entry,
      now,
      billingMode: params.billingMode,
      roundingRule: params.roundingRule,
    });
    settledEntries.push({
      assetId: entry.assetId,
      tag: entry.tag,
      playerName: entry.playerName,
      minutes: calc.minutes,
      charge: calc.charge,
      hourlyRate: entry.hourlyRateSnapshot,
    });
    totalCharge += calc.charge;
    totalMinutes += calc.minutes;
    nextControllers[entry.assetId] = {
      ...entry,
      minutesPlayed: calc.minutes,
      accruedCharge: calc.charge,
      status: 'settled',
    };
    delete nextAssigned[entry.assetId];
    delete nextFrozen[entry.assetId];
  }

  const remainingActiveIds = s.controllerAssetIds.filter((id) => !settledIds.includes(id));
  const remainingUnsettled = Object.values(nextControllers).filter((e) => e.status !== 'settled');
  const hasItemsLeft = s.cart.length > 0 || (s.damageFee ?? 0) > 0;

  const assignedDockSlots = new Set<number>();
  params.assets.forEach((a) => {
    if (a.dockSlot && a.status === 'Charging') assignedDockSlots.add(a.dockSlot);
  });

  const nextAssets = params.assets.map((a) => {
    const settledMatch = settledEntries.find((se) => se.assetId === a.id);
    if (settledMatch) {
      let slot: number | null = null;
      if (dest === 'Charging') {
        for (let i = 1; i <= 12; i++) {
          if (!assignedDockSlots.has(i)) {
            slot = i;
            assignedDockSlots.add(i);
            break;
          }
        }
      }
      return {
        ...a,
        status: dest,
        stationId: null,
        dockSlot: slot,
        chargingStartedAt: dest === 'Charging' ? now : null,
        continuousMinutes: 0,
        totalUsageMinutes: a.totalUsageMinutes + settledMatch.minutes,
        totalAttributedRevenue: a.totalAttributedRevenue + settledMatch.charge,
      };
    }
    if (remainingUnsettled.length === 0 && !hasItemsLeft && station.linkedAssetIds.includes(a.id)) {
      return { ...a, status: 'Ready' as const };
    }
    return a;
  });

  const nextStation: Station =
    remainingUnsettled.length === 0 && !hasItemsLeft
      ? {
          ...station,
          status: 'Available',
          activeSession: null,
          lifetimeMinutes: station.lifetimeMinutes + totalMinutes,
          lifetimeRevenue: station.lifetimeRevenue + totalCharge,
        }
      : {
          ...station,
          lifetimeMinutes: station.lifetimeMinutes + totalMinutes,
          lifetimeRevenue: station.lifetimeRevenue + totalCharge,
          activeSession: {
            ...s,
            controllerAssetIds: remainingActiveIds,
            controllerAssignedAt: nextAssigned,
            frozenControllers: nextFrozen,
            controllers: nextControllers,
            settledControllerCharge: (s.settledControllerCharge ?? 0) + totalCharge,
            settledControllerMinutes: (s.settledControllerMinutes ?? 0) + totalMinutes,
            playerCount: Math.max(1, remainingActiveIds.length),
            events: appendEvent(s, {
              at: now,
              type: 'CTRL_SETTLE',
              detail: `Settled ${settledEntries.map((e) => e.tag).join(', ')} (${totalMinutes}m · ₹${totalCharge})`,
            }),
          },
        };

  return {
    station: nextStation,
    assets: nextAssets,
    settledEntries,
    totalCharge,
    totalMinutes,
    ok: true,
  };
}
