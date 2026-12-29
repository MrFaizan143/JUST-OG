import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReceiptPlainText,
  calculateInvoiceTotals,
  calculateTimeCharge,
  estimatePresetBill,
  generateCustomerToken,
  validateAndBuildPayment,
} from './billing';
import {
  BUDGET_PRESETS,
  calculateSetupPlan,
  DEFAULT_SETUP_PLANNER,
  recommendBundleForBudget,
} from './setupPlanner';
import { evaluateCampaignProgress, resolveMembershipDiscount } from './offers';
import { deductStockForCart, getMarginPercent, restoreStockForItems } from './inventory';
import { createAuditEntry, hashOwnerPin, requiresOwnerApproval, verifyOwnerPin } from './ownerAuth';
import { calculateZReport } from './finance';
import { migrateDatabase, serializeBackupJson, validateBackupJson } from './db';
import { createSeedDatabase } from './seed';
import {
  addSessionController,
  applyCompMinutes,
  cancelStationSession,
  freezeAllStationsForPowerCut,
  freezeSessionController,
  getControllerPoolStats,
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
} from './stations';
import { computeAnalytics } from './analytics';
import { formatMoney, formatMoneyExact, formatThermalHeader, todayIsoDate } from './brand';
import type { Asset } from './types';

test('exact-minute pro-rata math: 15m @ ₹50/hr = ₹13 with minCharge = 0', () => {
  const r = calculateTimeCharge({
    rawMinutes: 15,
    hourlyRate: 50,
    billingMode: 'exact',
    minCharge: 0,
    graceMinutes: 5,
  });
  assert.equal(r.billableMinutes, 15);
  assert.equal(r.gamingCharge, 13);

  const zero = calculateTimeCharge({
    rawMinutes: 0,
    hourlyRate: 50,
    billingMode: 'exact',
    minCharge: 0,
  });
  assert.equal(zero.gamingCharge, 0);
});

test('slab30 and slab60 rounding with grace minutes', () => {
  const withinGrace30 = calculateTimeCharge({
    rawMinutes: 34,
    hourlyRate: 60,
    billingMode: 'slab30',
    graceMinutes: 5,
  });
  assert.equal(withinGrace30.billableMinutes, 30);
  assert.equal(withinGrace30.gamingCharge, 30);

  const overGrace30 = calculateTimeCharge({
    rawMinutes: 38,
    hourlyRate: 60,
    billingMode: 'slab30',
    graceMinutes: 5,
  });
  assert.equal(overGrace30.billableMinutes, 60);
  assert.equal(overGrace30.gamingCharge, 60);

  const withinGrace60 = calculateTimeCharge({
    rawMinutes: 65,
    hourlyRate: 100,
    billingMode: 'slab60',
    graceMinutes: 5,
  });
  assert.equal(withinGrace60.billableMinutes, 60);
  assert.equal(withinGrace60.gamingCharge, 100);
});

test('customer unique token is deterministic and tied to phone', () => {
  const t1 = generateCustomerToken('+91 98450-11223');
  const t2 = generateCustomerToken('9845011223');
  const t3 = generateCustomerToken('9900223344');
  assert.equal(t1, t2);
  assert.notEqual(t1, t3);
  assert.match(t1, /^JOG-[A-Z0-9]{2}1223$/);
});

test('split payment, prepaid pack, and udhaar payment validation', () => {
  const badSplit = validateAndBuildPayment({
    mode: 'Split',
    grandTotal: 300,
    cashInput: 100,
    upiInput: 150,
    utrRef: '',
    availablePrepaidMinutes: 0,
    hourlyRate: 90,
    billableMinutes: 60,
  });
  assert.equal(badSplit.ok, false);

  const goodSplit = validateAndBuildPayment({
    mode: 'Split',
    grandTotal: 300,
    cashInput: 120,
    upiInput: 180,
    utrRef: 'UTR123',
    availablePrepaidMinutes: 0,
    hourlyRate: 90,
    billableMinutes: 60,
  });
  assert.equal(goodSplit.ok, true);
  assert.equal(goodSplit.payment.cashAmount, 120);
  assert.equal(goodSplit.payment.upiAmount, 180);

  const prepaid = validateAndBuildPayment({
    mode: 'Prepaid',
    grandTotal: 250,
    cashInput: 0,
    upiInput: 0,
    utrRef: '',
    availablePrepaidMinutes: 120,
    hourlyRate: 90,
    billableMinutes: 60,
  });
  assert.equal(prepaid.ok, true);
  assert.equal(prepaid.payment.prepaidMinutesUsed, 60);
  assert.equal(prepaid.payment.prepaidValue, 90);
  assert.equal(prepaid.payment.cashAmount, 160);

  const udhaar = validateAndBuildPayment({
    mode: 'Udhaar',
    grandTotal: 420,
    cashInput: 0,
    upiInput: 0,
    utrRef: '',
    availablePrepaidMinutes: 0,
    hourlyRate: 90,
    billableMinutes: 60,
  });
  assert.equal(udhaar.payment.udhaarAmount, 420);
});

test('campaign rewards & membership discount calculation', () => {
  const reward = evaluateCampaignProgress(
    { campaignProgressMinutes: 300, freeRewardMinutes: 0 },
    90,
    {
      id: 'cmp-6h',
      name: 'Six-Hour Bonus',
      description: '6h -> 30m free',
      thresholdHours: 6,
      rewardMinutes: 30,
      active: true,
      redemptions: 0,
    }
  );
  assert.ok(reward);
  assert.equal(reward.unlockedRewardsCount, 1);
  assert.equal(reward.unlockedMinutesTotal, 30);
  assert.equal(reward.newProgressMinutes, 30);

  const disc = resolveMembershipDiscount(
    {
      id: 'c1', token: 'JOG-AA1234', name: 'Test', phone: '9999991234', membershipTierId: 'tier-10',
      lifetimeMinutes: 2000, lifetimeSpend: 3000, visits: 10, campaignProgressMinutes: 0,
      freeRewardMinutes: 0, prepaidMinutes: 0, udhaarBalance: 0, lastVisitAt: 0, createdAt: 0,
    },
    [{ id: 'tier-10', name: 'Squad', discountPercent: 10, minLifetimeHours: 25, packHours: 20, packPrice: 1400, description: '' }]
  );
  assert.equal(disc.discountPercent, 10);
});

test('inventory deduction and COGS margin calculation', () => {
  const totals = calculateInvoiceTotals({
    gamingSubtotal: 100,
    cart: [{ skuId: 's1', name: 'Red Bull', qty: 2, unitSellPrice: 140, unitCostPrice: 92 }],
    discountPercent: 10,
    gstEnabled: false,
    gstPercent: 18,
  });
  assert.equal(totals.stockSubtotal, 280);
  assert.equal(totals.cogsTotal, 184);
  assert.equal(totals.discountAmount, 38);
  assert.equal(totals.grandTotal, 342);

  const updated = deductStockForCart(
    [{ id: 's1', sku: 'RB', name: 'Red Bull', category: 'Drinks', costPrice: 92, sellPrice: 140, stockQty: 10, lowStockThreshold: 3, unit: 'can', soldQty: 5 }],
    [{ skuId: 's1', name: 'Red Bull', qty: 2, unitSellPrice: 140, unitCostPrice: 92 }]
  );
  assert.equal(updated[0].stockQty, 8);
  assert.equal(updated[0].soldQty, 7);
  assert.equal(getMarginPercent(updated[0]), 34);
});

test('owner PIN SHA-256 verification and audit log reason requirement', async () => {
  const hash = await hashOwnerPin('4321');
  assert.equal(await verifyOwnerPin('4321', hash), true);
  assert.equal(await verifyOwnerPin('9999', hash), false);
  assert.equal(requiresOwnerApproval('DISCOUNT_OVERRIDE', { discountPercent: 5, staffMaxDiscountPercent: 10 }), false);
  assert.equal(requiresOwnerApproval('DISCOUNT_OVERRIDE', { discountPercent: 20, staffMaxDiscountPercent: 10 }), true);

  const badAudit = createAuditEntry({ actor: 'Owner', action: 'VOID_RECEIPT', target: 'JOG-1001', reason: ' ', detail: '' });
  assert.equal(badAudit.ok, false);
  const okAudit = createAuditEntry({ actor: 'Owner', action: 'VOID_RECEIPT', target: 'JOG-1001', reason: 'Duplicate bill', detail: '₹200 voided' });
  assert.equal(okAudit.ok, true);
  assert.ok(okAudit.entry?.id);
});

test('Z-Report drawer cash formula and variance', () => {
  const today = todayIsoDate();
  const now = Date.now();
  const report = calculateZReport({
    date: today,
    openingFloat: 3000,
    countedDrawerCash: 3450,
    transactions: [
      {
        id: 't1', receiptNo: '1', createdAt: now, type: 'session', stationId: 's1', stationName: 'PS5 01',
        customerId: null, customerName: '', customerPhone: '', customerToken: '', durationMinutes: 60,
        billableMinutes: 60, rewardMinutesApplied: 0, hourlyRate: 100, gamingSubtotal: 500, stockSubtotal: 0,
        cogsTotal: 0, discountPercent: 0, discountAmount: 0, discountReason: '', gstAmount: 0, grandTotal: 500,
        payment: { mode: 'Cash', cashAmount: 500, upiAmount: 0, cardAmount: 0, prepaidMinutesUsed: 0, prepaidValue: 0, udhaarAmount: 0, utrRef: '' },
        items: [], status: 'Completed', voidReason: '', voidedAt: null, handledBy: 'Staff',
      },
    ],
    settlements: [
      { id: 'u1', customerId: 'c1', customerName: 'A', customerToken: 'JOG-AA1234', amount: 200, paymentMethod: 'Cash', utrNote: '', at: now, recordedBy: 'Staff' },
    ],
    expenses: [
      { id: 'e1', title: 'Ice', category: 'Supplies', kind: 'Ad-Hoc', amount: 220, paymentMethod: 'Cash', date: today, notes: '', createdAt: now },
    ],
  });
  // 3000 + 500 + 200 - 220 = 3480
  assert.equal(report.expectedDrawerCash, 3480);
  assert.equal(report.variance, -30);
});

test('mid-session controller swap preserves startedAt timer', () => {
  const start = 1700000000000;
  const station = startStationSession({
    station: {
      id: 'st-1', name: 'PS5 01', kind: 'PS5', hourlyRate: 90, status: 'Available',
      activeSession: null, linkedAssetIds: [], capexCost: 48000, lifetimeMinutes: 0,
      lifetimeRevenue: 0, zone: 'Console', sortOrder: 1,
    },
    mode: 'open',
    presetMinutes: null,
    hourlyRateSnapshot: 90,
    controllerAssetIds: ['c1'],
    now: start,
  });

  const swap = swapSessionController({
    station,
    assets: [
      { id: 'c1', tag: 'DS5-01', serial: '1', name: 'Pad 1', category: 'Controller', stationId: 'st-1', capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'In Session', batteryPercent: 10, dockSlot: null, chargingStartedAt: null, continuousMinutes: 190, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
      { id: 'c2', tag: 'DS5-02', serial: '2', name: 'Pad 2', category: 'Controller', stationId: null, capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'Ready', batteryPercent: 100, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
    ],
    fromAssetId: 'c1',
    toAssetId: 'c2',
    reason: 'Low battery',
    sendOldTo: 'Charging',
    now: start + 25 * 60000,
  });

  assert.equal(swap.ok, true);
  assert.equal(swap.station.activeSession?.startedAt, start);
  assert.deepEqual(swap.station.activeSession?.controllerAssetIds, ['c2']);
  assert.equal(swap.assets.find((a) => a.id === 'c1')?.status, 'Charging');
  assert.equal(swap.assets.find((a) => a.id === 'c2')?.status, 'In Session');
});

test('backup export and schema-version validation', async () => {
  const seed = await createSeedDatabase({ blank: false });
  const json = serializeBackupJson(seed);
  const valid = validateBackupJson(json);
  assert.equal(valid.ok, true);

  const badFuture = JSON.stringify({ schemaVersion: 99, data: seed });
  const rejected = validateBackupJson(badFuture);
  assert.equal(rejected.ok, false);
});

test('setup planner starts at 0 cart and calculates CapEx, monthly burn, and payback months when bundled', () => {
  const zeroRes = calculateSetupPlan(DEFAULT_SETUP_PLANNER);
  assert.equal(zeroRes.totalCapex, 0);
  assert.equal(zeroRes.monthlyBurn, 25000 + 10000 + 2000 + 15000);
  assert.equal(zeroRes.recommendedCashBuffer, zeroRes.monthlyBurn * 2);

  const rec = recommendBundleForBudget(300000, 'medium');
  assert.ok(rec.totalCost > 0);
  assert.ok(rec.totalCost <= 300000);
  const res = calculateSetupPlan({
    ...DEFAULT_SETUP_PLANNER,
    customQtyOverrides: rec.qtyByItemId,
  });
  assert.ok(res.totalCapex > 0);
  assert.ok(res.projectedMonthlyGamingRevenue > 0);
  assert.ok(res.paybackMonths === null || res.paybackMonths > 0);
});

test('thermal header safely replaces katakana glyph and avoids duplication', () => {
  assert.equal(formatThermalHeader('JUSTメOG Indiranagar', false), 'JUST×OG Indiranagar');
  assert.equal(formatThermalHeader('JUSTメOG Indiranagar', true), 'JUST-OG Indiranagar');
  assert.equal(formatThermalHeader('Apex Lounge', false), 'JUST×OG · Apex Lounge');
});

test('3-way split payment (Cash + UPI + Udhaar) validates sum and prints all legs on receipt', async () => {
  const split3 = validateAndBuildPayment({
    mode: 'Split',
    grandTotal: 500,
    cashInput: 150,
    upiInput: 250,
    udhaarInput: 100,
    utrRef: 'UTR9988',
    availablePrepaidMinutes: 0,
    hourlyRate: 100,
    billableMinutes: 120,
  });
  assert.equal(split3.ok, true);
  assert.equal(split3.payment.cashAmount, 150);
  assert.equal(split3.payment.upiAmount, 250);
  assert.equal(split3.payment.udhaarAmount, 100);

  const seed = await createSeedDatabase({ blank: true });
  const text = buildReceiptPlainText(
    {
      id: 'tx-s3',
      receiptNo: 'JOG-9001',
      createdAt: Date.now(),
      type: 'session',
      stationId: 'st-1',
      stationName: 'PS5 01',
      customerId: 'c1',
      customerName: 'Rohan',
      customerPhone: '9876543210',
      customerToken: 'JOG-AB3210',
      durationMinutes: 120,
      billableMinutes: 120,
      rewardMinutesApplied: 0,
      hourlyRate: 250,
      gamingSubtotal: 500,
      stockSubtotal: 0,
      cogsTotal: 0,
      discountPercent: 0,
      discountAmount: 0,
      discountReason: '',
      gstAmount: 0,
      grandTotal: 500,
      payment: split3.payment,
      items: [{ label: 'PS5 01 (120m)', qty: 1, unitPrice: 500, unitCost: 0, total: 500, type: 'gaming' }],
      status: 'Completed',
      voidReason: '',
      voidedAt: null,
      handledBy: 'Staff',
    },
    seed.branding
  );
  assert.match(text, /Cash .*150/);
  assert.match(text, /UPI .*250/);
  assert.match(text, /Udhaar .*100/);
  assert.match(text, /UTR9988/);
});

test('100% reward redemption and non-finite / -0 money formatting stay clean', () => {
  const zeroTime = calculateTimeCharge({
    rawMinutes: 30,
    hourlyRate: 100,
    billingMode: 'exact',
    rewardMinutesApplied: 30,
    minCharge: 20,
  });
  assert.equal(zeroTime.billableMinutes, 0);
  assert.equal(zeroTime.gamingCharge, 0);

  const zeroTotals = calculateInvoiceTotals({
    gamingSubtotal: 0,
    cart: [],
    discountPercent: 100,
    gstEnabled: true,
    gstPercent: 18,
  });
  assert.equal(zeroTotals.grandTotal, 0);
  assert.equal(Object.is(zeroTotals.grandTotal, -0), false);

  assert.equal(formatMoney(Number.NaN, '₹'), '₹0');
  assert.equal(formatMoney(Number.POSITIVE_INFINITY, '₹'), '₹0');
  assert.equal(formatMoney(-0, '₹'), '₹0');
  assert.equal(formatMoneyExact(-0, '₹'), '₹0');
  assert.equal(formatMoneyExact(Number.NaN, '₹'), '₹0');
});

test('setup planner handles 0 stations and invalid numbers without NaN or Infinity', () => {
  const res = calculateSetupPlan({
    ...DEFAULT_SETUP_PLANNER,
    customQtyOverrides: {
      'itm-ps5': 0,
      'itm-xbox': 0,
      'itm-pc': 0,
      'itm-pool': 0,
      'itm-racing': 0,
      'itm-vr': 0,
    },
    includeSuggested: false,
    includeIgnorable: false,
    avgHourlyRate: 0,
    avgDailyHoursPerStation: 0,
    snackAttachRatePercent: Number.NaN,
    snackMarginPercent: Number.NaN,
    monthlyRent: 0,
    monthlyStaff: 0,
    monthlyElectricity: 0,
    monthlyWifi: 0,
  });
  assert.equal(Number.isFinite(res.totalCapex), true);
  assert.equal(Number.isFinite(res.projectedMonthlyNetProfit), true);
  assert.equal(res.paybackMonths, null);
});

test('cancelStationSession and transferStationSession preserve integrity', () => {
  const t0 = 1700000000000;
  const st1 = startStationSession({
    station: {
      id: 'st-1', name: 'PS5 01', kind: 'PS5', hourlyRate: 100, status: 'Available',
      activeSession: null, linkedAssetIds: ['con-1'], capexCost: 48000, lifetimeMinutes: 0,
      lifetimeRevenue: 0, zone: 'Console', sortOrder: 1,
    },
    mode: 'open',
    presetMinutes: null,
    hourlyRateSnapshot: 100,
    controllerAssetIds: ['pad-1'],
    now: t0,
  });
  const paused = togglePauseStation(st1, t0 + 10 * 60000);
  const resumed = {
    ...togglePauseStation(paused, t0 + 15 * 60000),
    activeSession: {
      ...togglePauseStation(paused, t0 + 15 * 60000).activeSession!,
      cart: [{ skuId: 's1', name: 'Coke', qty: 2, unitSellPrice: 60, unitCostPrice: 30 }],
    },
  };
  const st2 = {
    id: 'st-2', name: 'PS5 02', kind: 'PS5' as const, hourlyRate: 100, status: 'Available' as const,
    activeSession: null, linkedAssetIds: ['con-2'], capexCost: 48000, lifetimeMinutes: 0,
    lifetimeRevenue: 0, zone: 'Console', sortOrder: 2,
  };
  const baseAssets = [
    { id: 'con-1', tag: 'CON-1', serial: '1', name: 'PS5 1', category: 'Console' as const, stationId: 'st-1', capexCost: 48000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'In Session' as const, batteryPercent: 100, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
    { id: 'con-2', tag: 'CON-2', serial: '2', name: 'PS5 2', category: 'Console' as const, stationId: 'st-2', capexCost: 48000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'Ready' as const, batteryPercent: 100, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
    { id: 'pad-1', tag: 'DS5-1', serial: '3', name: 'Pad 1', category: 'Controller' as const, stationId: 'st-1', capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'In Session' as const, batteryPercent: 90, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
  ];

  const moved = transferStationSession({ fromStation: resumed, toStation: st2, assets: baseAssets });
  assert.equal(moved.ok, true);
  assert.equal(moved.fromStation.status, 'Available');
  assert.equal(moved.fromStation.activeSession, null);
  assert.equal(moved.toStation.activeSession?.startedAt, t0);
  assert.equal(moved.toStation.activeSession?.totalPausedMs, 5 * 60000);
  assert.equal(moved.toStation.activeSession?.cart.length, 1);
  assert.equal(moved.assets.find((a) => a.id === 'pad-1')?.stationId, 'st-2');

  const cancelled = cancelStationSession(moved.toStation, moved.assets);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.station.status, 'Available');
  assert.equal(cancelled.station.activeSession, null);
  assert.equal(cancelled.assets.find((a) => a.id === 'pad-1')?.status, 'Ready');
  assert.equal(cancelled.assets.find((a) => a.id === 'con-2')?.status, 'Ready');
});

test('controller swap, add, and remove do not double-count usage minutes', () => {
  const t0 = 1700000000000;
  const st = startStationSession({
    station: {
      id: 'st-1', name: 'PS5 01', kind: 'PS5', hourlyRate: 100, status: 'Available',
      activeSession: null, linkedAssetIds: [], capexCost: 48000, lifetimeMinutes: 0,
      lifetimeRevenue: 0, zone: 'Console', sortOrder: 1,
    },
    mode: 'open',
    presetMinutes: null,
    hourlyRateSnapshot: 100,
    controllerAssetIds: ['p1'],
    now: t0,
  });
  const assets = [
    { id: 'p1', tag: 'P1', serial: '1', name: 'Pad 1', category: 'Controller' as const, stationId: 'st-1', capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'In Session' as const, batteryPercent: 20, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
    { id: 'p2', tag: 'P2', serial: '2', name: 'Pad 2', category: 'Controller' as const, stationId: null, capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'Ready' as const, batteryPercent: 100, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
    { id: 'p3', tag: 'P3', serial: '3', name: 'Pad 3', category: 'Controller' as const, stationId: null, capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'Ready' as const, batteryPercent: 100, dockSlot: null, chargingStartedAt: null, continuousMinutes: 0, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
  ];

  // Swap p1 -> p2 at +20m
  const swap = swapSessionController({
    station: st,
    assets,
    fromAssetId: 'p1',
    toAssetId: 'p2',
    reason: 'Low battery',
    sendOldTo: 'Charging',
    now: t0 + 20 * 60000,
  });
  assert.equal(swap.ok, true);
  assert.equal(swap.assets.find((a) => a.id === 'p1')?.totalUsageMinutes, 20);
  // At +60m, p2 should only have 40m (not 60m)
  assert.equal(getControllerSessionMinutes(swap.station.activeSession!, 'p2', t0 + 60 * 60000), 40);

  // Add p3 at +40m, remove p3 at +55m
  const added = addSessionController({ station: swap.station, assets: swap.assets, assetId: 'p3', now: t0 + 40 * 60000 });
  assert.equal(added.ok, true);
  const removed = removeSessionController({ station: added.station, assets: added.assets, assetId: 'p3', now: t0 + 55 * 60000 });
  assert.equal(removed.ok, true);
  assert.equal(removed.assets.find((a) => a.id === 'p3')?.totalUsageMinutes, 15);
});

test('computeAnalytics buckets by local date and handles empty DB cleanly', async () => {
  const blank = await createSeedDatabase({ blank: true });
  const localMidnight = new Date(2026, 11, 20, 0, 15, 0);
  const emptyStats = computeAnalytics({
    stations: blank.stations,
    assets: blank.assets,
    stock: blank.stock,
    customers: blank.customers,
    transactions: blank.transactions,
    expenses: blank.expenses,
    now: localMidnight,
  });
  assert.equal(emptyStats.netRevenue, 0);
  assert.equal(Number.isFinite(emptyStats.occupancyPercent), true);
  assert.equal(emptyStats.dailySeries.length, 7);
  assert.equal(
    emptyStats.dailySeries.at(-1)?.label,
    localMidnight.toLocaleDateString('en-IN', { weekday: 'short' })
  );

  const stats = computeAnalytics({
    stations: blank.stations,
    assets: blank.assets,
    stock: blank.stock,
    customers: blank.customers,
    expenses: blank.expenses,
    now: localMidnight,
    transactions: [
      {
        id: 'tx-local',
        receiptNo: 'JOG-1',
        createdAt: localMidnight.getTime(),
        type: 'walkin' as const,
        stationId: null,
        stationName: 'Counter',
        customerId: null,
        customerName: '',
        customerPhone: '',
        customerToken: '',
        durationMinutes: 0,
        billableMinutes: 0,
        rewardMinutesApplied: 0,
        hourlyRate: 0,
        gamingSubtotal: 0,
        stockSubtotal: 240,
        cogsTotal: 100,
        discountPercent: 0,
        discountAmount: 0,
        discountReason: '',
        gstAmount: 0,
        grandTotal: 240,
        payment: { mode: 'Cash' as const, cashAmount: 240, upiAmount: 0, cardAmount: 0, prepaidMinutesUsed: 0, prepaidValue: 0, udhaarAmount: 0, utrRef: '' },
        items: [],
        status: 'Completed' as const,
        voidReason: '',
        voidedAt: null,
        handledBy: 'Staff' as const,
      },
    ],
  });
  assert.equal(stats.netRevenue, 240);
  assert.equal(stats.dailySeries.at(-1)?.total, 240);
});

test('restoreStockForItems restores stockQty and decrements soldQty on void', () => {
  const stock = [
    { id: 's1', sku: 'RB', name: 'Red Bull', category: 'Drinks' as const, costPrice: 90, sellPrice: 140, stockQty: 8, lowStockThreshold: 3, unit: 'can', soldQty: 7 },
  ];
  const restored = restoreStockForItems(stock, [
    { skuId: 's1', qty: 3, type: 'stock' },
    { qty: 1, type: 'gaming' },
  ]);
  assert.equal(restored[0].stockQty, 11);
  assert.equal(restored[0].soldQty, 4);
});

test('rounding rules (min5, rs10) and estimatePresetBill calculate per-controller previews accurately', () => {
  const min5 = calculateTimeCharge({
    rawMinutes: 12,
    hourlyRate: 60,
    billingMode: 'exact',
    roundingRule: 'min5',
  });
  assert.equal(min5.billableMinutes, 15);
  assert.equal(min5.gamingCharge, 15);

  const rs10 = calculateTimeCharge({
    rawMinutes: 15,
    hourlyRate: 50,
    billingMode: 'exact',
    roundingRule: 'rs10',
  });
  assert.equal(rs10.gamingCharge, 20);

  const est = estimatePresetBill({
    minutes: 30,
    controllerCount: 2,
    hourlyRatePerController: 90,
    roundingRule: 'exact',
  });
  assert.equal(est.rateTotal, 180);
  assert.equal(est.estimatedTotal, 90);
});

test('Power Cut freezes only running stations and Resume All keeps previously paused stations paused', () => {
  const t0 = 1700000000000;
  const s1 = startStationSession({
    station: {
      id: 'st-1', name: 'PS5 01', kind: 'PS5', hourlyRate: 90, status: 'Available',
      activeSession: null, linkedAssetIds: [], capexCost: 48000, lifetimeMinutes: 0,
      lifetimeRevenue: 0, zone: 'Console', sortOrder: 1,
    },
    mode: 'open',
    presetMinutes: null,
    hourlyRateSnapshot: 90,
    now: t0,
  });
  const s2 = togglePauseStation(
    startStationSession({
      station: {
        id: 'st-2', name: 'PS5 02', kind: 'PS5', hourlyRate: 90, status: 'Available',
        activeSession: null, linkedAssetIds: [], capexCost: 48000, lifetimeMinutes: 0,
        lifetimeRevenue: 0, zone: 'Console', sortOrder: 2,
      },
      mode: 'open',
      presetMinutes: null,
      hourlyRateSnapshot: 90,
      now: t0,
    }),
    t0 + 5 * 60000
  );

  const frozen = freezeAllStationsForPowerCut([s1, s2], t0 + 10 * 60000);
  assert.deepEqual(frozen.frozenIds, ['st-1']);
  assert.equal(frozen.stations[0].status, 'Paused');
  assert.equal(frozen.stations[1].status, 'Paused');

  const resumed = resumeAllStationsFromPowerCut(frozen.stations, frozen.frozenIds, t0 + 25 * 60000);
  assert.equal(resumed[0].status, 'Running');
  assert.equal(resumed[1].status, 'Paused');
  assert.equal(getElapsedMs(resumed[0].activeSession!, t0 + 30 * 60000), 15 * 60000);
});

test('freezeSessionController sends dead controller to Charging and comp/damage billing adjusts invoice totals', () => {
  const t0 = 1700000000000;
  const st = startStationSession({
    station: {
      id: 'st-1', name: 'PS5 01', kind: 'PS5', hourlyRate: 90, status: 'Available',
      activeSession: null, linkedAssetIds: [], capexCost: 48000, lifetimeMinutes: 0,
      lifetimeRevenue: 0, zone: 'Console', sortOrder: 1,
    },
    mode: 'open',
    presetMinutes: null,
    hourlyRateSnapshot: 90,
    controllerAssetIds: ['c1'],
    now: t0,
  });
  const frozen = freezeSessionController({
    station: st,
    assets: [
      { id: 'c1', tag: 'DS5-01', serial: '1', name: 'Pad 1', category: 'Controller', stationId: 'st-1', capexCost: 5000, purchasedAt: '2026-01-01', warrantyUntil: '2027-01-01', amcUntil: '2027-01-01', status: 'In Session', batteryPercent: 40, dockSlot: null, chargingStartedAt: null, continuousMinutes: 120, totalUsageMinutes: 0, totalAttributedRevenue: 0, notes: '' },
    ],
    assetId: 'c1',
    now: t0 + 18 * 60000,
  });
  assert.equal(frozen.ok, true);
  assert.equal(frozen.assets[0].status, 'Charging');
  assert.equal(frozen.assets[0].totalUsageMinutes, 18);
  assert.equal(frozen.station.activeSession?.startedAt, t0);
  assert.equal(frozen.station.activeSession?.controllerAssetIds.length, 0);
  assert.ok(frozen.station.activeSession?.frozenControllers?.['c1']);

  const withComp = applyCompMinutes(frozen.station, 10);
  assert.equal(withComp.activeSession?.compMinutes, 10);
  const withDmg = updateDamageFee(withComp, 250, 'Cracked button');
  assert.equal(withDmg.activeSession?.damageFee, 250);
  const totals = calculateInvoiceTotals({
    gamingSubtotal: 100,
    cart: [],
    damageFee: withDmg.activeSession?.damageFee ?? 0,
    discountPercent: 0,
    gstEnabled: false,
    gstPercent: 18,
  });
  assert.equal(totals.damageFee, 250);
  assert.equal(totals.grandTotal, 350);
});

test('4-way split (Cash + UPI + Udhaar + Prepaid Wallet) enforces wallet cap and prints Prepaid line', async () => {
  const overWallet = validateAndBuildPayment({
    mode: 'Split',
    grandTotal: 400,
    cashInput: 100,
    upiInput: 100,
    udhaarInput: 0,
    prepaidInput: 200,
    utrRef: '',
    availablePrepaidMinutes: 60, // @ 100/hr = max 100
    hourlyRate: 100,
    billableMinutes: 120,
  });
  assert.equal(overWallet.ok, false);

  const valid4 = validateAndBuildPayment({
    mode: 'Split',
    grandTotal: 400,
    cashInput: 100,
    upiInput: 150,
    udhaarInput: 50,
    prepaidInput: 100,
    utrRef: 'UTR4WAY',
    availablePrepaidMinutes: 60,
    hourlyRate: 100,
    billableMinutes: 120,
  });
  assert.equal(valid4.ok, true);
  assert.equal(valid4.payment.prepaidValue, 100);
  assert.equal(valid4.payment.prepaidMinutesUsed, 60);

  const seed = await createSeedDatabase({ blank: true });
  const text = buildReceiptPlainText(
    {
      id: 'tx-4w',
      receiptNo: 'JOG-9002',
      createdAt: Date.now(),
      type: 'session',
      stationId: 'st-1',
      stationName: 'PS5 01',
      customerId: 'c1',
      customerName: 'Sam',
      customerPhone: '9876543210',
      customerToken: 'JOG-AB3210',
      durationMinutes: 120,
      billableMinutes: 120,
      rewardMinutesApplied: 0,
      hourlyRate: 100,
      gamingSubtotal: 400,
      stockSubtotal: 0,
      cogsTotal: 0,
      discountPercent: 0,
      discountAmount: 0,
      discountReason: '',
      gstAmount: 0,
      grandTotal: 400,
      payment: valid4.payment,
      items: [{ label: 'PS5 01', qty: 1, unitPrice: 400, unitCost: 0, total: 400, type: 'gaming' }],
      status: 'Completed',
      voidReason: '',
      voidedAt: null,
      handledBy: 'Owner',
    },
    seed.branding
  );
  assert.match(text, /Prepaid .*100/);
  assert.match(text, /UTR4WAY/);
});

test('migrateDatabase preserves counterLocked and sanitizes security/incident fields', async () => {
  const seed = await createSeedDatabase({ blank: true });
  const migrated = await migrateDatabase({
    ...seed,
    branding: {
      ...seed.branding,
      counterLocked: true,
      autoLockSeconds: 60,
      voidGraceMinutes: -5,
      powerCutActive: true,
      powerCutStationIds: ['st-1'],
    },
  });
  assert.equal(migrated.branding.counterLocked, true);
  assert.equal(migrated.branding.autoLockSeconds, 60);
  assert.equal(migrated.branding.voidGraceMinutes, 0);
  assert.equal(migrated.branding.powerCutActive, true);
  assert.deepEqual(migrated.branding.powerCutStationIds, ['st-1']);
});

test('fresh blank seed initializes every operational module to 0', async () => {
  const blank = await createSeedDatabase({ blank: true });
  assert.equal(blank.stations.length, 0);
  assert.equal(blank.assets.length, 0);
  assert.equal(blank.stock.length, 0);
  assert.equal(blank.campaigns.length, 0);
  assert.equal(blank.memberships.length, 0);
  assert.equal(blank.customers.length, 0);
  assert.equal(blank.transactions.length, 0);
  assert.equal(blank.expenses.length, 0);
  assert.equal(blank.auditLog.length, 0);
  assert.equal(blank.zReports.length, 0);
  assert.equal(blank.dailyOpeningFloat, 0);
  assert.equal(blank.branding.perControllerHourlyRate, 50);
  assert.equal(calculateSetupPlan(blank.setupPlanner).totalCapex, 0);
});

test('recommendBundleForBudget strictly fits inside every preset budget', () => {
  for (const budget of BUDGET_PRESETS) {
    const rec = recommendBundleForBudget(budget, 'medium');
    assert.ok(rec.totalCost > 0, `Expected non-empty kit for ₹${budget}`);
    assert.ok(rec.totalCost <= budget, `Kit ₹${rec.totalCost} exceeded budget ₹${budget}`);
    assert.ok(rec.remainingBudget >= 0);
    assert.ok(rec.stationsCount >= 1);
    assert.ok(rec.controllersCount >= 1);
  }
});

test('shared controller pool: 4 controllers, turn off 1, split 2 to TV 2 without double billing, settle 1', () => {
  const t0 = 1700000000000;
  const makeCtrl = (n: number): Asset => ({
    id: `c${n}`,
    tag: `C${n}`,
    serial: `SN-C${n}`,
    name: `Controller ${n}`,
    category: 'Controller',
    stationId: null,
    capexCost: 5990,
    purchasedAt: '2026-01-01',
    warrantyUntil: '2027-01-01',
    amcUntil: '2027-01-01',
    status: 'Ready',
    batteryPercent: 100,
    dockSlot: null,
    chargingStartedAt: null,
    continuousMinutes: 0,
    totalUsageMinutes: 0,
    totalAttributedRevenue: 0,
    notes: '',
  });
  let assets: Asset[] = [1, 2, 3, 4, 5].map(makeCtrl);
  const poolStatsInitial = getControllerPoolStats(assets);
  assert.equal(poolStatsInitial.total, 5);
  assert.equal(poolStatsInitial.available, 5);
  assert.equal(poolStatsInitial.active, 0);

  const tv1Base = {
    id: 'tv-1', name: 'TV 1', kind: 'PS5' as const, hourlyRate: 50, status: 'Available' as const,
    activeSession: null, linkedAssetIds: [], capexCost: 50000, lifetimeMinutes: 0,
    lifetimeRevenue: 0, zone: 'Console Lounge', sortOrder: 1,
  };
  const tv2Base = {
    id: 'tv-2', name: 'TV 2', kind: 'PS5' as const, hourlyRate: 50, status: 'Available' as const,
    activeSession: null, linkedAssetIds: [], capexCost: 50000, lifetimeMinutes: 0,
    lifetimeRevenue: 0, zone: 'Console Lounge', sortOrder: 2,
  };

  let tv1 = startStationSession({
    station: tv1Base,
    mode: 'open',
    presetMinutes: null,
    hourlyRateSnapshot: 50,
    controllerAssetIds: ['c1', 'c2', 'c3', 'c4'],
    controllerTagsById: { c1: 'C1', c2: 'C2', c3: 'C3', c4: 'C4' },
    controllerPlayerNames: { c1: 'Aarav', c2: 'Vikram' },
    useControllerPoolBilling: true,
    now: t0,
  });
  assets = assets.map((a) =>
    ['c1', 'c2', 'c3', 'c4'].includes(a.id) ? { ...a, status: 'In Session' as const, stationId: 'tv-1' } : a
  );
  const statsRunning = getControllerPoolStats(assets);
  assert.equal(statsRunning.active, 4);
  assert.equal(statsRunning.available, 1);

  const live4 = getSessionGroupTotals({ session: tv1.activeSession!, assets, now: t0 + 30 * 60000 });
  assert.equal(live4.isControllerPoolBilling, true);
  assert.equal(live4.liveRatePerHour, 200); // 4 × ₹50/hr
  assert.equal(live4.gamingSubtotal, 100); // 4 × 30m @ ₹50/hr = 4 × ₹25

  // Turn OFF C1 at +30m -> freezes C1 at 30m / ₹25 while C2-C4 stay live
  const offRes = turnOffControllers({
    station: tv1,
    assets,
    assetIds: ['c1'],
    sendTo: 'Charging',
    now: t0 + 30 * 60000,
  });
  assert.equal(offRes.ok, true);
  assert.equal(offRes.frozenTotal, 25);
  tv1 = offRes.station;
  assets = offRes.assets;
  assert.equal(getControllerPoolStats(assets).charging, 1);

  const liveAfterOff = getSessionGroupTotals({ session: tv1.activeSession!, assets, now: t0 + 60 * 60000 });
  assert.equal(liveAfterOff.liveRatePerHour, 150); // 3 × ₹50/hr
  assert.equal(liveAfterOff.gamingSubtotal, 25 + 150); // C1 frozen ₹25 + (C2,C3,C4 × 60m @ ₹50)

  // Move / Split C3 and C4 from TV 1 -> TV 2 at +60m (no clock reset, no double billing)
  const splitRes = moveControllersToStation({
    fromStation: tv1,
    toStation: tv2Base,
    assets,
    assetIds: ['c3', 'c4'],
    defaultHourlyRate: 50,
    now: t0 + 60 * 60000,
  });
  assert.equal(splitRes.ok, true);
  tv1 = splitRes.fromStation;
  let tv2 = splitRes.toStation;
  assets = splitRes.assets;

  assert.equal(tv1.activeSession?.controllerAssetIds.length, 1);
  assert.deepEqual(tv1.activeSession?.controllerAssetIds, ['c2']);
  assert.deepEqual(tv2.activeSession?.controllerAssetIds.sort(), ['c3', 'c4']);

  const tv1Totals = getSessionGroupTotals({ session: tv1.activeSession!, assets, now: t0 + 60 * 60000 });
  const tv2Totals = getSessionGroupTotals({ session: tv2.activeSession!, assets, now: t0 + 60 * 60000 });
  assert.equal(tv1Totals.gamingSubtotal + tv2Totals.gamingSubtotal, 175); // exact conservation, zero double billing

  // Settle C3 on TV 2 while C4 keeps running
  const settleRes = settleSelectedControllers({
    station: tv2,
    assets,
    assetIds: ['c3'],
    sendTo: 'Ready',
    now: t0 + 60 * 60000,
  });
  assert.equal(settleRes.ok, true);
  assert.equal(settleRes.totalCharge, 50);
  assert.equal(settleRes.totalMinutes, 60);
  assert.ok(settleRes.station.activeSession);
  assert.deepEqual(settleRes.station.activeSession?.controllerAssetIds, ['c4']);

  const eventTypes = new Set((tv1.activeSession?.events ?? []).map((e) => e.type));
  assert.ok(eventTypes.has('START'));
  assert.ok(eventTypes.has('CTRL_OFF'));
  assert.ok(eventTypes.has('CTRL_MOVE_OUT'));
  const tv2EventTypes = new Set((settleRes.station.activeSession?.events ?? []).map((e) => e.type));
  assert.ok(tv2EventTypes.has('CTRL_MOVE_IN'));
  assert.ok(tv2EventTypes.has('CTRL_SETTLE'));
});




