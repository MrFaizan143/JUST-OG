import { todayIsoDate } from './brand';
import type {
  Asset,
  Customer,
  ExpenseRecord,
  Station,
  StockItem,
  TransactionRecord,
} from './types';

const safe = (n: number) => (Number.isFinite(n) ? n : 0);

export interface AnalyticsSnapshot {
  grossRevenue: number;
  netRevenue: number;
  gamingRevenue: number;
  snackRevenue: number;
  discountsTotal: number;
  gstTotal: number;
  cogsTotal: number;
  snackMargin: number;
  fixedMonthlyCosts: number;
  adHocExpenses: number;
  totalExpensesForView: number;
  netProfit: number;
  occupancyPercent: number;
  totalCapex: number;
  paybackProgressPercent: number;
  repeatPlayersCount: number;
  totalCustomers: number;
  pendingUdhaar: number;
  topMarginSkus: { id: string; name: string; sku: string; soldQty: number; unitMargin: number; marginPct: number; profitTotal: number }[];
  peakHourHeatmap: { hour: number; label: string; count: number; revenue: number; intensity: number }[];
  controllerUsage: { id: string; tag: string; name: string; usageHours: number; status: string }[];
  dailySeries: { label: string; gaming: number; snacks: number; total: number }[];
}

export function computeAnalytics(params: {
  stations: Station[];
  assets: Asset[];
  stock: StockItem[];
  customers: Customer[];
  transactions: TransactionRecord[];
  expenses: ExpenseRecord[];
  now?: Date;
}): AnalyticsSnapshot {
  const completed = params.transactions.filter((t) => t.status === 'Completed');
  const nowDate = params.now ?? new Date();

  let gamingRevenue = 0;
  let snackRevenue = 0;
  let discountsTotal = 0;
  let gstTotal = 0;
  let cogsTotal = 0;
  let netRevenue = 0;

  const hourBuckets = Array.from({ length: 16 }, (_, idx) => {
    const hour = idx + 9; // 09:00 to 00:00
    return { hour, label: `${String(hour % 24).padStart(2, '0')}:00`, count: 0, revenue: 0, intensity: 0 };
  });

  const dayMap = new Map<string, { label: string; gaming: number; snacks: number; total: number }>();
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(nowDate);
    dt.setDate(dt.getDate() - d);
    const key = todayIsoDate(dt);
    const label = dt.toLocaleDateString('en-IN', { weekday: 'short' });
    dayMap.set(key, { label, gaming: 0, snacks: 0, total: 0 });
  }

  for (const tx of completed) {
    gamingRevenue += safe(tx.gamingSubtotal);
    snackRevenue += safe(tx.stockSubtotal);
    discountsTotal += safe(tx.discountAmount);
    gstTotal += safe(tx.gstAmount);
    cogsTotal += safe(tx.cogsTotal);
    netRevenue += safe(tx.grandTotal);

    const dt = new Date(tx.createdAt);
    const hr = dt.getHours();
    const bucket = hourBuckets.find((b) => b.hour === hr);
    if (bucket) {
      bucket.count += 1;
      bucket.revenue += safe(tx.grandTotal);
    }

    const dayKey = todayIsoDate(dt);
    const entry = dayMap.get(dayKey);
    if (entry) {
      entry.gaming += safe(tx.gamingSubtotal);
      entry.snacks += safe(tx.stockSubtotal);
      entry.total += safe(tx.grandTotal);
    }
  }

  const maxHourRev = Math.max(1, ...hourBuckets.map((b) => b.revenue));
  const peakHourHeatmap = hourBuckets.map((b) => ({
    ...b,
    intensity: b.revenue === 0 ? 0 : Math.min(1, Number((b.revenue / maxHourRev).toFixed(2))),
  }));

  const grossRevenue = gamingRevenue + snackRevenue;
  const snackMargin = snackRevenue - cogsTotal;

  const fixedMonthlyCosts = Math.round(
    params.expenses
      .filter((e) => e.kind === 'Fixed' && e.isMonthlyTemplate)
      .reduce((s, e) => s + safe(e.amount), 0)
  ) || 0;
  const adHocExpenses = Math.round(
    params.expenses
      .filter((e) => !e.isMonthlyTemplate)
      .reduce((s, e) => s + safe(e.amount), 0)
  ) || 0;
  const totalExpensesForView = adHocExpenses;
  const netProfit = Math.round(netRevenue - cogsTotal - totalExpensesForView - gstTotal) || 0;

  const runningStations = params.stations.filter((s) => s.status === 'Running' || s.status === 'Paused').length;
  const occupancyPercent =
    params.stations.length > 0 ? Math.round((runningStations / params.stations.length) * 100) : 0;

  const totalCapex = params.assets.reduce((s, a) => s + Math.max(0, safe(a.capexCost)), 0);
  const totalAttributed = params.assets.reduce((s, a) => s + Math.max(0, safe(a.totalAttributedRevenue)), 0);
  const paybackProgressPercent =
    totalCapex > 0 ? Math.max(0, Math.min(100, Math.round((totalAttributed / totalCapex) * 100))) : 0;

  const repeatPlayersCount = params.customers.filter((c) => safe(c.visits) >= 2).length;
  const pendingUdhaar = Math.round(params.customers.reduce((s, c) => s + Math.max(0, safe(c.udhaarBalance)), 0)) || 0;

  const topMarginSkus = params.stock
    .map((item) => {
      const sell = safe(item.sellPrice);
      const cost = safe(item.costPrice);
      const sold = Math.max(0, safe(item.soldQty));
      const unitMargin = sell - cost;
      const marginPct = sell > 0 ? Math.round((unitMargin / sell) * 100) : 0;
      return {
        id: item.id,
        name: item.name,
        sku: item.sku,
        soldQty: sold,
        unitMargin,
        marginPct,
        profitTotal: Math.round(sold * unitMargin) || 0,
      };
    })
    .sort((a, b) => b.profitTotal - a.profitTotal)
    .slice(0, 6);

  const controllerUsage = params.assets
    .filter((a) => a.category === 'Controller')
    .map((a) => ({
      id: a.id,
      tag: a.tag,
      name: a.name,
      usageHours: Number((Math.max(0, safe(a.totalUsageMinutes)) / 60).toFixed(1)),
      status: a.status,
    }))
    .sort((a, b) => b.usageHours - a.usageHours)
    .slice(0, 8);

  return {
    grossRevenue: Math.round(grossRevenue) || 0,
    netRevenue: Math.round(netRevenue) || 0,
    gamingRevenue: Math.round(gamingRevenue) || 0,
    snackRevenue: Math.round(snackRevenue) || 0,
    discountsTotal: Math.round(discountsTotal) || 0,
    gstTotal: Math.round(gstTotal) || 0,
    cogsTotal: Math.round(cogsTotal) || 0,
    snackMargin: Math.round(snackMargin) || 0,
    fixedMonthlyCosts,
    adHocExpenses,
    totalExpensesForView,
    netProfit,
    occupancyPercent,
    totalCapex,
    paybackProgressPercent,
    repeatPlayersCount,
    totalCustomers: params.customers.length,
    pendingUdhaar,
    topMarginSkus,
    peakHourHeatmap,
    controllerUsage,
    dailySeries: Array.from(dayMap.values()),
  };
}
