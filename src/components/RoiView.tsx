import React, { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { computeAnalytics } from '../domain/analytics';
import { formatMoney } from '../domain/brand';
import type { LoungeDatabase } from '../domain/types';
import { PastelProgressBar } from './MicroCharts';

interface RoiViewProps {
  db: LoungeDatabase;
  isOwnerMode?: boolean;
  onUnlockNetProfit?: () => void;
}

export const RoiView: React.FC<RoiViewProps> = ({
  db,
  isOwnerMode = true,
  onUnlockNetProfit,
}) => {
  const c = db.branding.currency;
  const stats = useMemo(
    () =>
      computeAnalytics({
        stations: db.stations,
        assets: db.assets,
        stock: db.stock,
        customers: db.customers,
        transactions: db.transactions,
        expenses: db.expenses,
      }),
    [db]
  );

  const maxDaily = Math.max(1, ...stats.dailySeries.map((d) => d.total));
  const peakIndex = useMemo(() => {
    let best = stats.dailySeries.length - 1;
    let bestVal = -1;
    stats.dailySeries.forEach((d, i) => {
      if (d.total >= bestVal) {
        bestVal = d.total;
        best = i;
      }
    });
    return best;
  }, [stats.dailySeries]);

  const [focusedDayIdx, setFocusedDayIdx] = useState<number | null>(null);
  const activeDayIdx = focusedDayIdx ?? peakIndex;
  const gamingShare =
    stats.grossRevenue > 0 ? Math.round((stats.gamingRevenue / stats.grossRevenue) * 100) : 0;

  const kpiCards = [
    {
      title: 'Gross Revenue',
      value: formatMoney(stats.grossRevenue, c),
      sub: `Net ${formatMoney(stats.netRevenue, c)}`,
      accent: 'text-ink',
    },
    {
      title: 'Gaming / Snacks Split',
      value: `${gamingShare}% / ${100 - gamingShare}%`,
      sub: `${formatMoney(stats.gamingRevenue, c)} · ${formatMoney(stats.snackRevenue, c)}`,
      accent: 'text-ink',
    },
    {
      title: 'COGS & True Margin',
      value: formatMoney(stats.snackMargin, c),
      sub: `COGS ${formatMoney(stats.cogsTotal, c)} · Disc ${formatMoney(stats.discountsTotal, c)}`,
      accent: 'text-ok',
    },
    {
      title: 'Operating Net Profit',
      value: isOwnerMode ? formatMoney(stats.netProfit, c) : '••••',
      sub: isOwnerMode
        ? `Fixed/mo ${formatMoney(stats.fixedMonthlyCosts, c)}`
        : 'Owner lock · Tap to reveal',
      accent: !isOwnerMode
        ? 'text-ink-subtle'
        : stats.netProfit >= 0
          ? 'text-ok'
          : 'text-danger',
      locked: !isOwnerMode,
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6 reveal-rise">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink">ROI &amp; Analytics</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="glass-well px-2.5 py-1 rounded-full">
              Occupancy <span className="font-mono tabular-nums font-semibold text-ink">{stats.occupancyPercent}%</span>
            </span>
            <span className="glass-well px-2.5 py-1 rounded-full">
              Repeat <span className="font-mono tabular-nums font-semibold text-ink">{stats.repeatPlayersCount}/{stats.totalCustomers}</span>
            </span>
            <span className="badge-paused px-2.5 py-1 rounded-full">
              Udhaar <span className="font-mono tabular-nums font-semibold">{formatMoney(stats.pendingUdhaar, c)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Desktop KPI Grid / Mobile Horizontal Snap Strip */}
      <section className="hidden sm:grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((k) => (
          <div key={k.title} className="glass-card rounded-[20px] p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-ink-muted">{k.title}</div>
              {'locked' in k && k.locked && onUnlockNetProfit && (
                <button
                  type="button"
                  onClick={onUnlockNetProfit}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-subtle border border-hairline text-[10px] font-medium text-ink hover:border-hairline-strong cursor-pointer"
                >
                  <Lock className="w-2.5 h-2.5" strokeWidth={2} />
                  Unlock
                </button>
              )}
            </div>
            <div className={`font-mono tabular-nums text-2xl font-semibold ${k.accent}`}>
              {k.value}
            </div>
            <div className="text-[11px] text-ink-subtle font-mono tabular-nums truncate">
              {k.sub}
            </div>
          </div>
        ))}
      </section>

      <div className="sm:hidden">
      <section className="snap-strip gap-3 -mx-3 px-3 pb-1" aria-label="ROI KPIs">
        {kpiCards.map((k) => (
          <div key={k.title} className="glass-card rounded-[20px] p-4 w-[66vw] max-w-[240px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-ink-muted">{k.title}</div>
              {'locked' in k && k.locked && onUnlockNetProfit && (
                <button
                  type="button"
                  onClick={onUnlockNetProfit}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-subtle border border-hairline text-[10px] font-medium text-ink cursor-pointer"
                >
                  <Lock className="w-2.5 h-2.5" strokeWidth={2} />
                  Unlock
                </button>
              )}
            </div>
            <div className={`font-mono tabular-nums text-xl font-semibold ${k.accent}`}>
              {k.value}
            </div>
            <div className="text-[11px] text-ink-subtle font-mono tabular-nums truncate">
              {k.sub}
            </div>
          </div>
        ))}
      </section>
      </div>

      {/* 7-Day Revenue Rounded Pill Bars + CapEx Payback */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 glass-card rounded-[20px] p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">7-Day Revenue</h2>
              <p className="text-[11px] text-ink-subtle mt-0.5">
                Tap any pill bar to inspect gaming vs. snack revenue
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#141518] dark:bg-white inline-block" />
                Peak / Selected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-ink/15 inline-block" />
                Daily
              </span>
            </div>
          </div>

          <div className="h-56 w-full flex items-end justify-between gap-2.5 sm:gap-4 pt-10 px-1">
            {stats.dailySeries.map((day, i) => {
              const heightPct = day.total > 0 ? Math.max(14, Math.round((day.total / maxDaily) * 100)) : 8;
              const isHighlighted = i === activeDayIdx;
              return (
                <button
                  key={day.label}
                  type="button"
                  onClick={() => setFocusedDayIdx(i)}
                  className="flex-1 flex flex-col items-center gap-2.5 h-full justify-end group cursor-pointer relative"
                >
                  {/* Floating matte-black tooltip pill above active bar */}
                  {isHighlighted && (
                    <div
                      className={`absolute -top-9 z-10 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] px-2.5 py-1 text-[10px] font-mono font-semibold tabular-nums shadow-md whitespace-nowrap ${
                        i === 0
                          ? 'left-0'
                          : i === stats.dailySeries.length - 1
                            ? 'right-0'
                            : 'left-1/2 -translate-x-1/2'
                      }`}
                    >
                      {formatMoney(day.total, c)}
                      <span className="hidden sm:inline opacity-70 font-normal ml-1">
                        ({formatMoney(day.gaming, c)} + {formatMoney(day.snacks, c)})
                      </span>
                    </div>
                  )}

                  {/* Rounded vertical pill bar */}
                  <div className="w-full max-w-[38px] flex-1 flex items-end justify-center">
                    <div
                      className={`w-full rounded-full transition-all duration-500 ease-out ${
                        isHighlighted
                          ? 'bg-[#141518] dark:bg-white shadow-sm'
                          : 'bg-ink/12 group-hover:bg-ink/25'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <div
                    className={`text-[11px] font-medium ${
                      isHighlighted ? 'text-ink font-semibold' : 'text-ink-subtle'
                    }`}
                  >
                    {day.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 sm:p-5 flex flex-col justify-between gap-5">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-ink">CapEx Payback Progress</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Live lifetime revenue attributed across all registered consoles, rigs, and tables.
            </p>
          </div>
          <div className="glass-well p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono tabular-nums text-4xl font-semibold text-ink leading-none">
                {stats.paybackProgressPercent}%
              </span>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {formatMoney(stats.totalCapex, c)}
              </span>
            </div>
            <PastelProgressBar percent={stats.paybackProgressPercent} tone="mint" height="md" />
            <div className="flex items-center justify-between text-[11px] text-ink-subtle">
              <span>Recovered</span>
              <span className="font-mono tabular-nums text-ink font-medium">
                {formatMoney(Math.round((stats.totalCapex * stats.paybackProgressPercent) / 100), c)}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="glass-well p-3">
              <div className="text-ink-subtle text-[11px]">Ad-hoc Expenses</div>
              <div className="font-mono tabular-nums text-ink font-semibold mt-0.5">
                {formatMoney(stats.adHocExpenses, c)}
              </div>
            </div>
            <div className="glass-well p-3">
              <div className="text-ink-subtle text-[11px]">GST Collected</div>
              <div className="font-mono tabular-nums text-ink font-semibold mt-0.5">
                {formatMoney(stats.gstTotal, c)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Peak-Hour Heatmap */}
      <section className="glass-card rounded-[20px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Peak-Hour Heatmap</h2>
          <span className="text-xs text-ink-subtle">09:00 – 00:00 by revenue intensity</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-16 gap-2">
          {stats.peakHourHeatmap.map((slot) => (
            <div
              key={slot.hour}
              className="space-y-1.5 text-center"
              title={`${slot.label}: ${formatMoney(slot.revenue, c)} (${slot.count} bills)`}
            >
              <div
                className="h-11 rounded-[10px] border border-hairline transition-colors"
                style={{
                  backgroundColor:
                    slot.intensity === 0
                      ? 'rgba(15, 23, 42, 0.03)'
                      : `color-mix(in srgb, var(--text-primary) ${Math.round(14 + slot.intensity * 78)}%, transparent)`,
                }}
              />
              <div className="text-[10px] font-mono tabular-nums text-ink-subtle">
                {slot.label.slice(0, 2)}h
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Top Margin SKUs & Controller Usage */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-[20px] overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline">
            <h2 className="text-sm font-semibold text-ink">Top-Margin SKUs</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-hairline text-ink-subtle">
                  <th className="py-2.5 px-5 font-medium">Item</th>
                  <th className="py-2.5 px-4 font-medium text-right">Sold</th>
                  <th className="py-2.5 px-4 font-medium text-right">Margin</th>
                  <th className="py-2.5 px-5 font-medium text-right">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {stats.topMarginSkus.map((sku) => (
                  <tr key={sku.id} className="hover:bg-ink/[0.02]">
                    <td className="py-3 px-5 font-medium text-ink">{sku.name}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-ink-muted">
                      {sku.soldQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-ink-muted">
                      {sku.marginPct}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-ok font-semibold">
                      {formatMoney(sku.profitTotal, c)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-card rounded-[20px] overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline">
            <h2 className="text-sm font-semibold text-ink">Controller Usage</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-hairline text-ink-subtle">
                  <th className="py-2.5 px-5 font-medium">Tag</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-5 font-medium text-right">Hours Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {stats.controllerUsage.map((ctrl) => (
                  <tr key={ctrl.id} className="hover:bg-ink/[0.02]">
                    <td className="py-3 px-5">
                      <span className="font-mono font-semibold text-ink">{ctrl.tag}</span>
                      <span className="text-ink-subtle ml-2">{ctrl.name}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          ctrl.status === 'Ready'
                            ? 'badge-available'
                            : ctrl.status === 'In Session'
                              ? 'badge-running'
                              : ctrl.status === 'Charging'
                                ? 'badge-paused'
                                : 'badge-danger'
                        }`}
                      >
                        {ctrl.status}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-ink">
                      {ctrl.usageHours}h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
