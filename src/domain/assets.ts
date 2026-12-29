import type { Asset, MaintenanceTicket } from './types';

export const CONTINUOUS_PLAY_WARNING_MINUTES = 180; // 3 hours

export function hasContinuousPlayWarning(asset: Asset): boolean {
  return asset.category === 'Controller' && asset.status === 'In Session' && asset.continuousMinutes >= CONTINUOUS_PLAY_WARNING_MINUTES;
}

export function getAssetRoiPercent(asset: Asset): number {
  const capex = Number.isFinite(asset.capexCost) ? asset.capexCost : 0;
  const rev = Number.isFinite(asset.totalAttributedRevenue) ? asset.totalAttributedRevenue : 0;
  if (capex <= 0) return 0;
  return Math.max(0, Math.round((rev / capex) * 100) || 0);
}

export function getChargingMinutes(asset: Asset, now = Date.now()): number {
  if (asset.status !== 'Charging' || !asset.chargingStartedAt || !Number.isFinite(asset.chargingStartedAt)) return 0;
  return Math.max(0, Math.floor((now - asset.chargingStartedAt) / 60000));
}

export function estimateBatteryWhileCharging(asset: Asset, now = Date.now()): number {
  const base = Number.isFinite(asset.batteryPercent) ? Math.max(0, Math.min(100, asset.batteryPercent)) : 0;
  if (asset.status !== 'Charging' || !asset.chargingStartedAt) return base;
  const elapsedMin = getChargingMinutes(asset, now);
  // Rough 0.9%/min dock charge curve
  return Math.max(0, Math.min(100, Math.round(base + elapsedMin * 0.9)));
}

export function summarizeAssetHealth(assets: Asset[], tickets: MaintenanceTicket[]) {
  const totalCapex = assets.reduce((s, a) => s + (Number.isFinite(a.capexCost) ? a.capexCost : 0), 0);
  const totalAttributedRevenue = assets.reduce(
    (s, a) => s + (Number.isFinite(a.totalAttributedRevenue) ? a.totalAttributedRevenue : 0),
    0
  );
  const ready = assets.filter((a) => a.status === 'Ready').length;
  const inSession = assets.filter((a) => a.status === 'In Session').length;
  const charging = assets.filter((a) => a.status === 'Charging').length;
  const maintenance = assets.filter((a) => a.status === 'Maintenance').length;
  const warnings = assets.filter(hasContinuousPlayWarning);
  const openTickets = tickets.filter((t) => t.status !== 'Resolved').length;
  const paybackPercent = totalCapex > 0 ? Math.max(0, Math.min(100, Math.round((totalAttributedRevenue / totalCapex) * 100))) : 0;

  return {
    totalCapex,
    totalAttributedRevenue,
    paybackPercent,
    ready,
    inSession,
    charging,
    maintenance,
    warnings,
    openTickets,
  };
}

export function isExpiringWithinDays(isoDate: string, days = 45, now = new Date()): boolean {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const target = new Date(`${isoDate}T00:00:00`);
  const diffDays = (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= days;
}
