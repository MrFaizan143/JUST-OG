import React, { useState, useMemo } from 'react';
import {
  BatteryCharging,
  Wrench,
  AlertTriangle,
  Plus,
  Check,
  X,
} from 'lucide-react';
import {
  estimateBatteryWhileCharging,
  getAssetRoiPercent,
  getChargingMinutes,
  isExpiringWithinDays,
  summarizeAssetHealth,
} from '../domain/assets';
import { formatMoney, todayIsoDate } from '../domain/brand';
import type { Asset, AssetStatus, MaintenanceTicket, Station } from '../domain/types';
import { ChargingBatteryWave, DashedProgressTicks } from './MicroCharts';

interface GearViewProps {
  assets: Asset[];
  stations: Station[];
  tickets: MaintenanceTicket[];
  currency: string;
  nowMs: number;
  onUpdateAssetStatus: (assetId: string, status: AssetStatus, dockSlot?: number | null) => void;
  onCreateAsset: (asset: Omit<Asset, 'id' | 'totalUsageMinutes' | 'totalAttributedRevenue' | 'continuousMinutes'>) => void;
  onCreateTicket: (params: { assetId: string; issue: string; estimatedCost: number }) => void;
  onResolveTicket: (ticketId: string, actualCost: number) => void;
  onOpenSetupBuilder?: () => void;
}

export const GearView: React.FC<GearViewProps> = ({
  assets,
  stations,
  tickets,
  currency,
  nowMs,
  onUpdateAssetStatus,
  onCreateAsset,
  onCreateTicket,
  onResolveTicket,
  onOpenSetupBuilder,
}) => {
  const [filter, setFilter] = useState<'all' | 'Controller' | 'Charging' | 'Maintenance'>('all');
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [ticketAssetId, setTicketAssetId] = useState<string | null>(null);
  const [ticketIssue, setTicketIssue] = useState('');
  const [ticketCost, setTicketCost] = useState(650);

  const [newTag, setNewTag] = useState('');
  const [newSerial, setNewSerial] = useState('');
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<Asset['category']>('Controller');
  const [newCapex, setNewCapex] = useState(5600);

  const summary = useMemo(() => summarizeAssetHealth(assets, tickets), [assets, tickets]);

  const dockControllers = useMemo(
    () => assets.filter((a) => a.category === 'Controller' && a.status === 'Charging'),
    [assets]
  );

  const filtered = useMemo(() => {
    if (filter === 'Controller') return assets.filter((a) => a.category === 'Controller');
    if (filter === 'Charging') return assets.filter((a) => a.status === 'Charging');
    if (filter === 'Maintenance') return assets.filter((a) => a.status === 'Maintenance');
    return assets;
  }, [assets, filter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTag.trim() || !newName.trim()) return;
    const today = todayIsoDate();
    const nextYr = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
    onCreateAsset({
      tag: newTag.trim().toUpperCase(),
      serial: newSerial.trim() || `SN-${Date.now().toString().slice(-5)}`,
      name: newName.trim(),
      category: newCat,
      stationId: null,
      capexCost: Math.max(0, newCapex),
      purchasedAt: today,
      warrantyUntil: nextYr,
      amcUntil: nextYr,
      status: 'Ready',
      batteryPercent: 100,
      dockSlot: null,
      chargingStartedAt: null,
      notes: '',
    });
    setShowAddAsset(false);
    setNewTag('');
    setNewSerial('');
    setNewName('');
  };

  const handleTicketSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketAssetId || !ticketIssue.trim()) return;
    onCreateTicket({
      assetId: ticketAssetId,
      issue: ticketIssue.trim(),
      estimatedCost: Math.max(0, ticketCost),
    });
    setTicketAssetId(null);
    setTicketIssue('');
  };

  return (
    <div className="space-y-5 sm:space-y-6 reveal-rise">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink">Gear &amp; Charging</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="glass-well px-2.5 py-1 rounded-full">
              CapEx <span className="font-mono tabular-nums font-semibold text-ink">{formatMoney(summary.totalCapex, currency)}</span>
            </span>
            <span className="badge-running px-2.5 py-1 rounded-full">
              Payback <span className="font-mono tabular-nums font-semibold">{summary.paybackPercent}%</span>
            </span>
            <span className="glass-well px-2.5 py-1 rounded-full">
              <span className="font-mono tabular-nums font-semibold text-ink">{summary.charging}</span> charging
            </span>
            <span className="glass-well px-2.5 py-1 rounded-full">
              <span className="font-mono tabular-nums font-semibold text-ink">{summary.openTickets}</span> open repairs
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddAsset(true)}
          className="press-tactile inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold self-start sm:self-auto cursor-pointer whitespace-nowrap shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2} />
          Add Asset
        </button>
      </div>

      {/* Continuous Playtime Warning Banner */}
      {summary.warnings.length > 0 && (
        <div className="glass-card rounded-[20px] border border-warn/30 p-4 flex items-start gap-3">
          <span className="w-9 h-9 rounded-full badge-paused flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" strokeWidth={1.8} />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">Continuous playtime alert</p>
            <p className="text-xs text-ink-muted mt-0.5">
              {summary.warnings.map((w) => `${w.tag} (${w.continuousMinutes}m)`).join(' · ')} — swap to a charged dock controller from Floor.
            </p>
          </div>
        </div>
      )}

      {/* Live Controller Charging Dock Tracker */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
            <BatteryCharging className="w-4 h-4 text-ink-muted" strokeWidth={1.7} />
            Controller Charging Dock
          </h2>
          <div className="flex items-center gap-2.5">
            <div className="w-20">
              <DashedProgressTicks filled={dockControllers.length} total={4} />
            </div>
            <span className="text-xs text-ink-subtle font-mono tabular-nums">
              {dockControllers.length}/4 occupied
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[1, 2, 3, 4].map((slot) => {
            const ctrl = dockControllers.find((a) => a.dockSlot === slot) ?? null;
            const estPct = ctrl ? estimateBatteryWhileCharging(ctrl, nowMs) : 0;
            const mins = ctrl ? getChargingMinutes(ctrl, nowMs) : 0;
            return (
              <div
                key={slot}
                className="glass-card rounded-[20px] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs text-ink-subtle">
                  <span>Slot {slot}</span>
                  {ctrl && (
                    <span className="badge-running px-2 py-0.5 rounded-full font-mono text-[11px] font-medium tabular-nums">
                      {estPct}%
                    </span>
                  )}
                </div>
                {ctrl ? (
                  <>
                    <div>
                      <div className="font-mono text-sm font-semibold text-ink">{ctrl.tag}</div>
                      <div className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                        Charging {mins}m
                      </div>
                    </div>
                    <ChargingBatteryWave percent={estPct} />
                    <button
                      type="button"
                      onClick={() => onUpdateAssetStatus(ctrl.id, 'Ready', null)}
                      className="press-tactile h-9 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer"
                    >
                      Mark Ready
                    </button>
                  </>
                ) : (
                  <div className="glass-well py-5 text-center text-xs text-ink-subtle">
                    Empty dock
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Asset Filter & Table */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-ink">Hardware Registry &amp; Live ROI</h2>
          <div className="inline-flex p-1 rounded-[12px] glass-card self-start sm:self-auto overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'Controller', label: 'Controllers' },
                { id: 'Charging', label: 'Charging' },
                { id: 'Maintenance', label: 'Repairs' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {assets.length === 0 ? (
          <div className="glass-card rounded-[24px] p-10 sm:p-12 text-center space-y-3">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-ink">No hardware registered yet</h3>
              <p className="text-xs text-ink-muted max-w-sm mx-auto">
                Add your DualSense controllers, PS5s, or TVs here — or launch a complete kit from Setup Store.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddAsset(true)}
                className="press-tactile inline-flex items-center gap-1.5 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                Add Controller or TV
              </button>
              {onOpenSetupBuilder && (
                <button
                  type="button"
                  onClick={onOpenSetupBuilder}
                  className="press-tactile h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink cursor-pointer"
                >
                  Open Setup Builder
                </button>
              )}
            </div>
          </div>
        ) : (
        <div className="glass-card rounded-[20px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[740px]">
              <thead>
                <tr className="border-b border-hairline text-xs text-ink-subtle">
                  <th className="py-3 px-4 font-medium">Tag / Asset</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Warranty / AMC</th>
                  <th className="py-3 px-4 font-medium text-right">CapEx</th>
                  <th className="py-3 px-4 font-medium text-right">Earned</th>
                  <th className="py-3 px-4 font-medium text-right">ROI</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filtered.map((asset) => {
                  const roi = getAssetRoiPercent(asset);
                  const stName = asset.stationId
                    ? stations.find((s) => s.id === asset.stationId)?.name
                    : null;
                  const expiring = isExpiringWithinDays(asset.warrantyUntil, 60);
                  const badge =
                    asset.status === 'In Session'
                      ? 'badge-running'
                      : asset.status === 'Charging'
                        ? 'badge-paused'
                        : asset.status === 'Maintenance'
                          ? 'badge-danger'
                          : 'badge-available';

                  return (
                    <tr key={asset.id} className="hover:bg-ink/[0.02] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-semibold text-ink">{asset.tag}</div>
                        <div className="text-xs text-ink-muted">
                          {asset.name} · <span className="font-mono">{asset.serial}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium ${badge}`}>
                          {asset.status}
                        </span>
                        {stName && <span className="text-ink-subtle ml-1.5">{stName}</span>}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-ink-muted">
                        {asset.warrantyUntil}
                        {expiring && <span className="text-warn font-sans ml-1">· Soon</span>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink-muted">
                        {formatMoney(asset.capexCost, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink font-medium">
                        {formatMoney(asset.totalAttributedRevenue, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-ink">
                        {roi}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {asset.category === 'Controller' && asset.status === 'Ready' && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextSlot =
                                  [1, 2, 3, 4].find(
                                    (s) => !dockControllers.some((d) => d.dockSlot === s)
                                  ) ?? 1;
                                onUpdateAssetStatus(asset.id, 'Charging', nextSlot);
                              }}
                              className="px-2.5 py-1 rounded-full border border-hairline bg-surface-subtle text-xs text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap"
                            >
                              Dock
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setTicketAssetId(asset.id);
                              setTicketIssue('');
                              setTicketCost(650);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer whitespace-nowrap"
                          >
                            <Wrench className="w-3.5 h-3.5" strokeWidth={1.6} />
                            Ticket
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </section>

      {/* Maintenance & Stick-Drift Tickets */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Maintenance &amp; Stick-Drift Tickets</h2>
        {tickets.length === 0 ? (
          <div className="glass-card rounded-[20px] p-6 text-xs text-ink-muted">
            No maintenance tickets logged yet.
          </div>
        ) : (
          <div className="glass-card rounded-[20px] divide-y divide-hairline overflow-hidden">
            {tickets.map((tkt) => (
              <div
                key={tkt.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-ink">
                    <span className="font-mono text-xs font-semibold mr-2">{tkt.assetTag}</span>
                    {tkt.issue}
                  </div>
                  <div className="text-xs text-ink-subtle font-mono tabular-nums">
                    {tkt.status} · Cost {formatMoney(tkt.actualCost || tkt.estimatedCost, currency)}{' '}
                    · {new Date(tkt.createdAt).toLocaleDateString('en-IN')}
                  </div>
                </div>
                {tkt.status !== 'Resolved' ? (
                  <button
                    type="button"
                    onClick={() => onResolveTicket(tkt.id, tkt.estimatedCost)}
                    className="press-tactile inline-flex items-center gap-1.5 h-10 sm:h-9 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong self-start sm:self-auto cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5 text-ok" strokeWidth={2} />
                    Mark Resolved
                  </button>
                ) : (
                  <span className="badge-running px-2.5 py-1 rounded-full text-xs font-medium self-start sm:self-auto">
                    Resolved
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Asset Bottom Sheet / Modal */}
      {showAddAsset && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowAddAsset(false)}
        >
          <form
            onSubmit={handleAddSubmit}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-ink">Register Hardware Asset</h3>
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center cursor-pointer text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 text-ink-muted">
                <span>Asset Tag</span>
                <input
                  required
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="DS5-08"
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono text-ink"
                />
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>Serial No.</span>
                <input
                  value={newSerial}
                  onChange={(e) => setNewSerial(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono text-ink"
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Name</span>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="DualSense Edge #8"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 text-ink-muted">
                <span>Category</span>
                <select
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value as Asset['category'])}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-ink"
                >
                  <option>Controller</option>
                  <option>Console</option>
                  <option>PC Rig</option>
                  <option>Display</option>
                  <option>VR Headset</option>
                  <option>Wheel</option>
                  <option>Table</option>
                  <option>Dock</option>
                </select>
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>CapEx Cost ({currency})</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={newCapex}
                  onChange={(e) => setNewCapex(Number(e.target.value) || 0)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile flex-1 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                Save Asset
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Maintenance Ticket Bottom Sheet / Modal */}
      {ticketAssetId && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setTicketAssetId(null)}
        >
          <form
            onSubmit={handleTicketSubmit}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-ink">Log Repair Ticket</h3>
            <p className="text-xs text-ink-muted">
              Moves asset to Maintenance and automatically posts the repair cost into the Ledger expenses.
            </p>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Issue description</span>
              <input
                required
                value={ticketIssue}
                onChange={(e) => setTicketIssue(e.target.value)}
                placeholder="Left stick drift / R2 spring broken"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Estimated Repair Cost ({currency})</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={ticketCost}
                onChange={(e) => setTicketCost(Number(e.target.value) || 0)}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
              />
            </label>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTicketAssetId(null)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile flex-1 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                Log Ticket &amp; Expense
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
