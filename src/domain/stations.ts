import type { ActiveSession, Asset, SessionMode, Station } from './types';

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
  playerCount?: number;
  now?: number;
}): Station {
  const now = params.now ?? Date.now();
  const controllerAssetIds = Array.from(new Set(params.controllerAssetIds ?? []));
  const controllerAssignedAt: Record<string, number> = {};
  for (const cid of controllerAssetIds) controllerAssignedAt[cid] = now;

  const session: ActiveSession = {
    id: `ses-${now}-${Math.random().toString(36).slice(2, 6)}`,
    stationId: params.station.id,
    mode: params.mode,
    startedAt: now,
    presetMinutes: params.mode === 'preset' ? Math.max(15, params.presetMinutes ?? 60) : null,
    pausedAt: null,
    totalPausedMs: 0,
    extendedMinutes: 0,
    hourlyRateSnapshot: Number.isFinite(params.hourlyRateSnapshot) ? Math.max(0, params.hourlyRateSnapshot) : 0,
    playerCount: Math.max(1, Math.min(12, Math.round(params.playerCount ?? 1))),
    customerId: params.customerId ?? null,
    customerName: params.customerName?.trim() ?? '',
    customerPhone: params.customerPhone?.trim() ?? '',
    customerToken: params.customerToken ?? '',
    controllerAssetIds,
    controllerAssignedAt,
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
    return {
      ...station,
      status: 'Paused',
      activeSession: { ...s, pausedAt: now },
    };
  }

  const pausedDuration = Math.max(0, now - s.pausedAt);
  return {
    ...station,
    status: 'Running',
    activeSession: {
      ...s,
      pausedAt: null,
      totalPausedMs: s.totalPausedMs + pausedDuration,
    },
  };
}

export function extendStationSession(station: Station, addMinutes: number, now = Date.now()): Station {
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
      },
    };
  }

  const nextExt = Math.max(-(s.presetMinutes ?? 0) + 15, s.extendedMinutes + delta);
  return {
    ...station,
    activeSession: { ...s, extendedMinutes: nextExt },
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
  if (targetAsset.status === 'In Session' || targetAsset.status === 'Maintenance' || targetAsset.status === 'Retired') {
    return { station, assets: params.assets, ok: false, error: `${targetAsset.tag} is currently ${targetAsset.status}.` };
  }
  if (station.activeSession.controllerAssetIds.includes(toAssetId)) {
    return { station, assets: params.assets, ok: false, error: `${targetAsset.tag} is already assigned here.` };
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
      swapHistory: [...station.activeSession.swapHistory, nextSwapRecord],
    },
  };

  const freeDockSlot =
    params.sendOldTo === 'Charging'
      ? [1, 2, 3, 4, 5, 6].find(
          (slot) => !params.assets.some((a) => a.id !== oldAsset?.id && a.dockSlot === slot && a.status === 'Charging')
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

  const nextStation: Station = {
    ...station,
    activeSession: {
      ...station.activeSession,
      controllerAssetIds: [...station.activeSession.controllerAssetIds, assetId],
      controllerAssignedAt: {
        ...(station.activeSession.controllerAssignedAt ?? {}),
        [assetId]: now,
      },
    },
  };

  const nextAssets = params.assets.map((a) =>
    a.id === assetId
      ? { ...a, status: 'In Session' as const, stationId: station.id, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0 }
      : a
  );

  return { station: nextStation, assets: nextAssets, ok: true };
}

/**
 * Removes a controller mid-session (e.g., player leaves early), logging only its actual minutes.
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
          batteryPercent: dest === 'Ready' ? a.batteryPercent : a.batteryPercent,
          continuousMinutes: 0,
          totalUsageMinutes: a.totalUsageMinutes + usedMin,
        }
      : a
  );

  return { station: nextStation, assets: nextAssets, ok: true };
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
 * Global Power Cut freeze: pauses every currently Running station at the exact same timestamp
 * and returns the IDs that were newly frozen so previously paused stations stay paused on Resume All.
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
    return {
      ...st,
      status: 'Paused' as const,
      activeSession: {
        ...st.activeSession,
        pausedAt: now,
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
    return {
      ...st,
      status: 'Running' as const,
      activeSession: {
        ...st.activeSession,
        pausedAt: null,
        totalPausedMs: st.activeSession.totalPausedMs + pausedDur,
      },
    };
  });
}

/**
 * Turns off / freezes a low-battery dead controller mid-session without resetting the station timer,
 * records its exact usage minutes, and moves it straight to Charging in Gear.
 */
export function freezeSessionController(params: {
  station: Station;
  assets: Asset[];
  assetId: string;
  now?: number;
}): { station: Station; assets: Asset[]; ok: boolean; error?: string } {
  const now = params.now ?? Date.now();
  const { station, assetId } = params;
  if (!station.activeSession) {
    return { station, assets: params.assets, ok: false, error: 'No active session.' };
  }
  if (!station.activeSession.controllerAssetIds.includes(assetId)) {
    return { station, assets: params.assets, ok: false, error: 'Controller not active on this station.' };
  }
  const usedMin = getControllerSessionMinutes(station.activeSession, assetId, now);
  const nextAssignedAt = { ...(station.activeSession.controllerAssignedAt ?? {}) };
  delete nextAssignedAt[assetId];
  const nextFrozen = {
    ...(station.activeSession.frozenControllers ?? {}),
    [assetId]: now,
  };
  const freeDockSlot =
    [1, 2, 3, 4, 5, 6].find(
      (slot) => !params.assets.some((a) => a.id !== assetId && a.dockSlot === slot && a.status === 'Charging')
    ) ?? null;

  const target = params.assets.find((a) => a.id === assetId);
  const nextStation: Station = {
    ...station,
    activeSession: {
      ...station.activeSession,
      controllerAssetIds: station.activeSession.controllerAssetIds.filter((id) => id !== assetId),
      controllerAssignedAt: nextAssignedAt,
      frozenControllers: nextFrozen,
      swapHistory: [
        ...station.activeSession.swapHistory,
        {
          at: now,
          fromAssetId: assetId,
          fromTag: target?.tag ?? assetId,
          toAssetId: '',
          toTag: 'Charging (OFF)',
          reason: 'Low battery — frozen OFF',
        },
      ],
    },
  };
  const nextAssets = params.assets.map((a) =>
    a.id === assetId
      ? {
          ...a,
          status: 'Charging' as const,
          stationId: null,
          dockSlot: freeDockSlot,
          chargingStartedAt: now,
          batteryPercent: Math.min(a.batteryPercent, 15),
          continuousMinutes: 0,
          totalUsageMinutes: a.totalUsageMinutes + usedMin,
        }
      : a
  );
  return { station: nextStation, assets: nextAssets, ok: true };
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
    },
  };
}

