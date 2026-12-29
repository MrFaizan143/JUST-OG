import React, { useState, useMemo } from 'react';
import { Plus, Minus, ShoppingBag, Trash2, X, ImagePlus, Package } from 'lucide-react';
import { formatMoney } from '../domain/brand';
import { compressImageToDataUrl, isSafeImageUrl } from '../domain/imageUtils';
import {
  getMarginPercent,
  getUnitMargin,
  isLowStock,
  summarizeInventoryValue,
} from '../domain/inventory';
import type {
  PaymentMode,
  SessionCartItem,
  StockCategory,
  StockItem,
  WastageLog,
} from '../domain/types';

interface StockViewProps {
  stock: StockItem[];
  wastage: WastageLog[];
  currency: string;
  reservedBySku?: Record<string, number>;
  onAddSku: (item: Omit<StockItem, 'id' | 'soldQty'>) => void;
  onUpdateSkuPhoto?: (skuId: string, photoUrl: string | null) => void;
  onRestock: (skuId: string, addQty: number) => void;
  onLogWastage: (skuId: string, qty: number, reason: string) => void;
  onWalkInSale: (params: {
    cart: SessionCartItem[];
    mode: PaymentMode;
    customerName: string;
    utrRef: string;
  }) => void;
}

export const StockView: React.FC<StockViewProps> = ({
  stock,
  wastage,
  currency,
  reservedBySku = {},
  onAddSku,
  onUpdateSkuPhoto,
  onRestock,
  onLogWastage,
  onWalkInSale,
}) => {
  const [catFilter, setCatFilter] = useState<'All' | StockCategory>('All');
  const [cart, setCart] = useState<SessionCartItem[]>([]);
  const [payMode, setPayMode] = useState<PaymentMode>('Cash');
  const [walkInName, setWalkInName] = useState('Walk-in');
  const [showAdd, setShowAdd] = useState(false);
  const [wastageTarget, setWastageTarget] = useState<StockItem | null>(null);
  const [wastageQty, setWastageQty] = useState(1);
  const [wastageReason, setWastageReason] = useState('Damaged / expired');
  const [photoTarget, setPhotoTarget] = useState<StockItem | null>(null);
  const [photoUrlDraft, setPhotoUrlDraft] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

  const [skuCode, setSkuCode] = useState('');
  const [skuName, setSkuName] = useState('');
  const [skuCat, setSkuCat] = useState<StockCategory>('Snacks');
  const [skuPhoto, setSkuPhoto] = useState('');
  const [costPrice, setCostPrice] = useState(25);
  const [sellPrice, setSellPrice] = useState(60);
  const [qty, setQty] = useState(20);
  const [threshold, setThreshold] = useState(5);

  const summary = useMemo(() => summarizeInventoryValue(stock), [stock]);

  const filtered = useMemo(
    () => (catFilter === 'All' ? stock : stock.filter((s) => s.category === catFilter)),
    [stock, catFilter]
  );

  const cartTotal = cart.reduce((s, i) => s + i.qty * i.unitSellPrice, 0);
  const cartCogs = cart.reduce((s, i) => s + i.qty * i.unitCostPrice, 0);

  const getAvailableQty = (item: StockItem) =>
    Math.max(0, item.stockQty - (reservedBySku[item.id] ?? 0));

  const updateCart = (item: StockItem, delta: number) => {
    const avail = getAvailableQty(item);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.skuId === item.id);
      if (idx === -1) {
        if (delta <= 0 || avail <= 0) return prev;
        return [
          ...prev,
          {
            skuId: item.id,
            name: item.name,
            qty: 1,
            unitSellPrice: item.sellPrice,
            unitCostPrice: item.costPrice,
          },
        ];
      }
      const nextQty = Math.min(avail, prev[idx].qty + delta);
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      return prev.map((line, i) => (i === idx ? { ...line, qty: nextQty } : line));
    });
  };

  const handleCreateSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skuName.trim()) return;
    onAddSku({
      sku: skuCode.trim().toUpperCase() || `SKU-${Date.now().toString().slice(-4)}`,
      name: skuName.trim(),
      category: skuCat,
      costPrice: Math.max(0, costPrice),
      sellPrice: Math.max(0, sellPrice),
      stockQty: Math.max(0, qty),
      lowStockThreshold: Math.max(0, threshold),
      unit: 'pcs',
      photoUrl: isSafeImageUrl(skuPhoto) ? skuPhoto.trim() : null,
    });
    setShowAdd(false);
    setSkuCode('');
    setSkuName('');
    setSkuPhoto('');
  };

  const handlePhotoUpload = async (file: File | undefined, target: 'new' | 'edit') => {
    if (!file) return;
    setPhotoError('');
    const result = await compressImageToDataUrl(file);
    if (!result.ok) {
      setPhotoError(result.error);
      return;
    }
    if (target === 'new') setSkuPhoto(result.dataUrl);
    else setPhotoUrlDraft(result.dataUrl);
  };

  return (
    <div className="space-y-5 sm:space-y-6 reveal-rise">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink">Stock &amp; Tuck-Shop</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="glass-well px-2.5 py-1 rounded-full">
              Cost <span className="font-mono tabular-nums font-semibold text-ink">{formatMoney(summary.costValue, currency)}</span>
            </span>
            <span className="badge-running px-2.5 py-1 rounded-full">
              Potential Profit <span className="font-mono tabular-nums font-semibold">{formatMoney(summary.potentialProfit, currency)}</span>
            </span>
            <span className={`px-2.5 py-1 rounded-full ${summary.lowStockCount > 0 ? 'badge-paused' : 'glass-well'}`}>
              <span className="font-mono tabular-nums font-semibold">{summary.lowStockCount}</span> low stock
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="press-tactile inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold self-start sm:self-auto cursor-pointer whitespace-nowrap shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2} />
          Add SKU
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Catalog Table */}
        <div className="lg:col-span-2 space-y-3">
          <div className="inline-flex items-center gap-0.5 p-1 rounded-[12px] glass-card overflow-x-auto max-w-full">
            {(['All', 'Drinks', 'Snacks', 'Cables', 'Accessories', 'Merch'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  catFilter === cat
                    ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {stock.length === 0 ? (
            <div className="glass-card rounded-[24px] p-10 sm:p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-full glass-well mx-auto flex items-center justify-center">
                <Package className="w-5 h-5 text-ink-muted" strokeWidth={1.6} />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-ink">Your tuck-shop is empty</h2>
                <p className="text-xs text-ink-muted max-w-xs mx-auto">
                  Add cold drinks, snacks, or cables with cost &amp; sell prices to track live margins and floor tabs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="press-tactile inline-flex items-center gap-1.5 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                Add Snack SKU
              </button>
            </div>
          ) : (
          <div className="glass-card rounded-[20px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[600px]">
                <thead>
                  <tr className="border-b border-hairline text-xs text-ink-subtle">
                    <th className="py-3 px-4 font-medium">Item / SKU</th>
                    <th className="py-3 px-4 font-medium text-right">Cost</th>
                    <th className="py-3 px-4 font-medium text-right">Sell</th>
                    <th className="py-3 px-4 font-medium text-right">Margin</th>
                    <th className="py-3 px-4 font-medium text-right">Qty</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {filtered.map((item) => {
                    const low = isLowStock(item);
                    const inCart = cart.find((c) => c.skuId === item.id)?.qty ?? 0;
                    const reserved = reservedBySku[item.id] ?? 0;
                    const avail = Math.max(0, item.stockQty - reserved);
                    return (
                      <tr key={item.id} className="hover:bg-ink/[0.02] transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (!onUpdateSkuPhoto) return;
                                setPhotoTarget(item);
                                setPhotoUrlDraft(item.photoUrl ?? '');
                                setPhotoError('');
                              }}
                              title={onUpdateSkuPhoto ? 'Change product photo' : item.name}
                              className="w-9 h-9 rounded-[10px] border border-hairline bg-surface-subtle overflow-hidden flex items-center justify-center shrink-0 cursor-pointer hover:border-hairline-strong"
                            >
                              {item.photoUrl && isSafeImageUrl(item.photoUrl) && !brokenPhotos[item.id] ? (
                                <img
                                  src={item.photoUrl}
                                  alt={item.name}
                                  className="w-full h-full object-cover"
                                  onError={() =>
                                    setBrokenPhotos((prev) => ({ ...prev, [item.id]: true }))
                                  }
                                />
                              ) : (
                                <Package className="w-4 h-4 text-ink-subtle" strokeWidth={1.6} />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="font-medium text-ink truncate">{item.name}</div>
                              <div className="text-[11px] text-ink-subtle font-mono truncate">
                                {item.sku} · {item.category}
                                {reserved > 0 ? ` · ${reserved} held on floor` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink-muted">
                          {formatMoney(item.costPrice, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink font-medium">
                          {formatMoney(item.sellPrice, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ok font-medium">
                          {formatMoney(getUnitMargin(item), currency)} ({getMarginPercent(item)}%)
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full font-mono tabular-nums text-xs font-medium ${
                              low ? 'badge-paused' : 'text-ink'
                            }`}
                          >
                            {item.stockQty}
                            {low ? ' low' : ''}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateCart(item, 1)}
                              disabled={avail <= inCart}
                              className="px-2.5 py-1 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong disabled:opacity-35 cursor-pointer whitespace-nowrap"
                            >
                              +Sale
                            </button>
                            <button
                              type="button"
                              onClick={() => onRestock(item.id, 5)}
                              className="px-2 py-1 rounded-full text-xs text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                              title="Add 5 units"
                            >
                              +5
                            </button>
                            <button
                              type="button"
                              disabled={item.stockQty <= 0}
                              aria-label={`Log wastage for ${item.name}`}
                              onClick={() => {
                                setWastageTarget(item);
                                setWastageQty(1);
                                setWastageReason('Damaged / expired');
                              }}
                              className="p-1.5 rounded-full text-ink-subtle hover:text-danger hover:bg-surface-subtle disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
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
        </div>

        {/* Walk-in Counter Checkout Panel */}
        <aside className="glass-card rounded-[20px] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-ink-muted" strokeWidth={1.7} />
            <h2 className="text-sm font-semibold text-ink">Walk-In Counter Sale</h2>
          </div>

          {cart.length === 0 ? (
            <div className="glass-well p-6 text-center text-xs text-ink-muted">
              Tap <span className="font-mono font-semibold text-ink">+Sale</span> on any SKU to ring up a quick counter sale. Stock &amp; COGS deduct automatically.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="glass-well p-3 space-y-2 max-h-56 overflow-y-auto">
                {cart.map((line) => {
                  const sku = stock.find((s) => s.id === line.skuId);
                  return (
                    <div
                      key={line.skuId}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-hairline/60 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="text-ink font-medium truncate">{line.name}</div>
                        <div className="text-ink-subtle font-mono tabular-nums">
                          {formatMoney(line.unitSellPrice * line.qty, currency)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (sku) updateCart(sku, -1);
                            else setCart((prev) => prev.filter((x) => x.skuId !== line.skuId));
                          }}
                          className="w-7 h-7 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono tabular-nums w-5 text-center font-semibold">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          disabled={!sku || getAvailableQty(sku) <= line.qty}
                          onClick={() => sku && updateCart(sku, 1)}
                          className="w-7 h-7 rounded-full border border-hairline bg-surface-subtle flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 text-xs border-t border-hairline pt-3">
                <div className="flex justify-between text-ink-muted">
                  <span>COGS</span>
                  <span className="font-mono tabular-nums">{formatMoney(cartCogs, currency)}</span>
                </div>
                <div className="flex justify-between text-ok font-medium">
                  <span>Gross Margin</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(cartTotal - cartCogs, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-semibold text-ink pt-1">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatMoney(cartTotal, currency)}</span>
                </div>
              </div>

              <input
                type="text"
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                placeholder="Customer name"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-xs text-ink"
              />

              <div className="grid grid-cols-3 gap-1.5">
                {(['Cash', 'UPI', 'Card'] as PaymentMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMode(m)}
                    className={`h-9 rounded-full border text-xs font-medium cursor-pointer ${
                      payMode === m
                        ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] border-transparent'
                        : 'border-hairline bg-surface-subtle text-ink-muted'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  onWalkInSale({
                    cart,
                    mode: payMode,
                    customerName: walkInName.trim() || 'Walk-in',
                    utrRef: '',
                  });
                  setCart([]);
                }}
                className="press-tactile w-full h-11 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                Complete Sale · {formatMoney(cartTotal, currency)}
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Wastage Log */}
      {wastage.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Wastage &amp; Damage Log</h2>
          <div className="glass-card rounded-[20px] divide-y divide-hairline overflow-hidden">
            {wastage.slice(0, 8).map((w) => (
              <div key={w.id} className="px-4 py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-medium text-ink">{w.skuName}</span>
                  <span className="text-ink-subtle">
                    {' '}
                    ×{w.qty} · {w.reason}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-danger font-semibold">
                  -{formatMoney(w.costValue, currency)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add SKU Bottom Sheet / Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowAdd(false)}
        >
          <form
            onSubmit={handleCreateSku}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-ink">Add Tuck-Shop SKU</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center cursor-pointer text-ink-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 text-ink-muted">
                <span>SKU Code</span>
                <input
                  value={skuCode}
                  onChange={(e) => setSkuCode(e.target.value)}
                  placeholder="SNK-OREOS"
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono text-ink"
                />
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>Category</span>
                <select
                  value={skuCat}
                  onChange={(e) => setSkuCat(e.target.value as StockCategory)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-ink"
                >
                  <option>Drinks</option>
                  <option>Snacks</option>
                  <option>Cables</option>
                  <option>Accessories</option>
                  <option>Merch</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Item Name</span>
              <input
                required
                value={skuName}
                onChange={(e) => setSkuName(e.target.value)}
                placeholder="Peri Peri Fries"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 text-ink-muted">
                <span>Cost Price ({currency})</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={costPrice}
                  onChange={(e) => setCostPrice(Number(e.target.value) || 0)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>Sell Price ({currency})</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={sellPrice}
                  onChange={(e) => setSellPrice(Number(e.target.value) || 0)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>Starting Qty</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={qty}
                  onChange={(e) => setQty(Number(e.target.value) || 0)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-ink-muted">
                <span>Low-Stock Alert</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value) || 0)}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
                />
              </label>
            </div>
            <div className="space-y-1.5 text-xs text-ink-muted">
              <span>Product Photo (optional)</span>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={skuPhoto}
                  onChange={(e) => setSkuPhoto(e.target.value)}
                  placeholder="Paste https:// image URL"
                  className="flex-1 min-w-0 rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 text-xs text-ink"
                />
                <label className="inline-flex items-center gap-1 h-9 px-3 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink cursor-pointer shrink-0">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handlePhotoUpload(e.target.files?.[0], 'new')}
                  />
                </label>
              </div>
              {photoError && <p className="text-[11px] text-danger">{photoError}</p>}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile flex-1 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
              >
                Save SKU
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Wastage Bottom Sheet / Modal */}
      {wastageTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setWastageTarget(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onLogWastage(wastageTarget.id, wastageQty, wastageReason);
              setWastageTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-semibold text-ink">
              Log Wastage · {wastageTarget.name}
            </h3>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Quantity (max {wastageTarget.stockQty})</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={wastageTarget.stockQty}
                value={wastageQty}
                onChange={(e) => setWastageQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
              />
            </label>
            <label className="block space-y-1 text-xs text-ink-muted">
              <span>Reason</span>
              <input
                value={wastageReason}
                onChange={(e) => setWastageReason(e.target.value)}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWastageTarget(null)}
                className="h-11 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 px-4 rounded-full bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                Record Wastage
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit SKU Photo Modal */}
      {photoTarget && onUpdateSkuPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPhotoTarget(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = photoUrlDraft.trim();
              if (clean && !isSafeImageUrl(clean)) {
                setPhotoError('Use an https:// URL or upload an image file.');
                return;
              }
              onUpdateSkuPhoto(photoTarget.id, clean || null);
              setBrokenPhotos((prev) => ({ ...prev, [photoTarget.id]: false }));
              setPhotoTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter glass-sheet w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink truncate">Photo · {photoTarget.name}</h3>
              <button
                type="button"
                onClick={() => setPhotoTarget(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="glass-well rounded-[14px] h-32 flex items-center justify-center overflow-hidden">
              {photoUrlDraft && isSafeImageUrl(photoUrlDraft) ? (
                <img src={photoUrlDraft} alt={photoTarget.name} className="h-full w-full object-contain" />
              ) : (
                <Package className="w-10 h-10 text-ink-subtle" strokeWidth={1.5} />
              )}
            </div>
            <input
              type="url"
              value={photoUrlDraft}
              onChange={(e) => {
                setPhotoUrlDraft(e.target.value);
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
                  onChange={(e) => void handlePhotoUpload(e.target.files?.[0], 'edit')}
                />
              </label>
              {photoUrlDraft && (
                <button
                  type="button"
                  onClick={() => setPhotoUrlDraft('')}
                  className="h-9 px-3 text-xs text-danger cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            {photoError && <p className="text-[11px] text-danger">{photoError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPhotoTarget(null)}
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
        </div>
      )}
    </div>
  );
};
