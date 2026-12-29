import type { SessionCartItem, StockItem, WastageLog } from './types';

export function getUnitMargin(item: Pick<StockItem, 'costPrice' | 'sellPrice'>): number {
  return Math.round(item.sellPrice - item.costPrice);
}

export function getMarginPercent(item: Pick<StockItem, 'costPrice' | 'sellPrice'>): number {
  if (item.sellPrice <= 0) return 0;
  return Math.round(((item.sellPrice - item.costPrice) / item.sellPrice) * 100);
}

export function isLowStock(item: StockItem): boolean {
  return item.stockQty <= item.lowStockThreshold;
}

export function deductStockForCart(stock: StockItem[], cart: SessionCartItem[]): StockItem[] {
  const qtyBySku = new Map<string, number>();
  for (const line of cart) {
    const q = Number.isFinite(line.qty) ? Math.max(0, Math.floor(line.qty)) : 0;
    if (q > 0) qtyBySku.set(line.skuId, (qtyBySku.get(line.skuId) ?? 0) + q);
  }

  return stock.map((item) => {
    const deducted = qtyBySku.get(item.id) ?? 0;
    if (deducted === 0) return item;
    return {
      ...item,
      stockQty: Math.max(0, item.stockQty - deducted),
      soldQty: Math.max(0, item.soldQty + deducted),
    };
  });
}

export function restoreStockForItems(
  stock: StockItem[],
  items: { skuId?: string; qty: number; type: 'gaming' | 'stock' }[]
): StockItem[] {
  const qtyBySku = new Map<string, number>();
  for (const line of items) {
    if (line.type !== 'stock' || !line.skuId) continue;
    const q = Number.isFinite(line.qty) ? Math.max(0, Math.floor(line.qty)) : 0;
    if (q > 0) qtyBySku.set(line.skuId, (qtyBySku.get(line.skuId) ?? 0) + q);
  }
  if (qtyBySku.size === 0) return stock;
  return stock.map((item) => {
    const restored = qtyBySku.get(item.id) ?? 0;
    if (restored === 0) return item;
    return {
      ...item,
      stockQty: item.stockQty + restored,
      soldQty: Math.max(0, item.soldQty - restored),
    };
  });
}

export function applyWastageToStock(
  stock: StockItem[],
  skuId: string,
  qty: number,
  reason: string,
  now = Date.now()
): { stock: StockItem[]; log: WastageLog | null } {
  const target = stock.find((s) => s.id === skuId);
  if (!target || qty <= 0) return { stock, log: null };

  const safeQty = Math.min(target.stockQty, Math.floor(qty));
  if (safeQty <= 0) return { stock, log: null };

  const updated = stock.map((item) =>
    item.id === skuId ? { ...item, stockQty: item.stockQty - safeQty } : item
  );

  const log: WastageLog = {
    id: `wst-${now}-${Math.random().toString(36).slice(2, 6)}`,
    skuId: target.id,
    skuName: target.name,
    qty: safeQty,
    costValue: Math.round(safeQty * target.costPrice),
    reason: reason.trim() || 'Damaged / expired',
    recordedAt: now,
    expenseId: null,
  };

  return { stock: updated, log };
}

export function summarizeInventoryValue(stock: StockItem[]) {
  let retailValue = 0;
  let costValue = 0;
  let lowStockCount = 0;
  let totalUnits = 0;

  for (const item of stock) {
    retailValue += item.stockQty * item.sellPrice;
    costValue += item.stockQty * item.costPrice;
    totalUnits += item.stockQty;
    if (isLowStock(item)) lowStockCount++;
  }

  return {
    retailValue: Math.round(retailValue),
    costValue: Math.round(costValue),
    potentialProfit: Math.round(retailValue - costValue),
    lowStockCount,
    totalUnits,
  };
}
