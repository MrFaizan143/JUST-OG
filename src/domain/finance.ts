import { todayIsoDate } from './brand';
import type { ExpenseRecord, TransactionRecord, UdhaarSettlement, ZReportRecord } from './types';

export interface ZReportPreview {
  date: string;
  openingFloat: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  prepaidValue: number;
  udhaarIssued: number;
  udhaarCollectedCash: number;
  udhaarCollectedOther: number;
  cashExpenses: number;
  expectedDrawerCash: number;
  countedDrawerCash: number;
  variance: number;
  grossSales: number;
  netSales: number;
  discounts: number;
  cogs: number;
  transactionCount: number;
  voidCount: number;
}

export function isSameLocalDate(timestamp: number, isoDate: string): boolean {
  return todayIsoDate(new Date(timestamp)) === isoDate;
}

/**
 * Day-End Z-Report drawer formula:
 * Opening Float + Cash Sales + Udhaar Collected (Cash) − Cash Expenses = Expected Drawer Cash
 */
export function calculateZReport(params: {
  date: string;
  openingFloat: number;
  countedDrawerCash: number;
  transactions: TransactionRecord[];
  settlements: UdhaarSettlement[];
  expenses: ExpenseRecord[];
}): ZReportPreview {
  const dayTx = params.transactions.filter((t) => isSameLocalDate(t.createdAt, params.date));
  const completed = dayTx.filter((t) => t.status === 'Completed');
  const voidCount = dayTx.filter((t) => t.status === 'Voided').length;

  let cashSales = 0;
  let upiSales = 0;
  let cardSales = 0;
  let prepaidValue = 0;
  let udhaarIssued = 0;
  let grossSales = 0;
  let netSales = 0;
  let discounts = 0;
  let cogs = 0;

const safeNum = (n: number) => (Number.isFinite(n) ? n : 0);

  for (const tx of completed) {
    cashSales += safeNum(tx.payment.cashAmount);
    upiSales += safeNum(tx.payment.upiAmount);
    cardSales += safeNum(tx.payment.cardAmount);
    prepaidValue += safeNum(tx.payment.prepaidValue);
    udhaarIssued += safeNum(tx.payment.udhaarAmount);
    grossSales += safeNum(tx.gamingSubtotal) + safeNum(tx.stockSubtotal);
    netSales += safeNum(tx.grandTotal);
    discounts += safeNum(tx.discountAmount);
    cogs += safeNum(tx.cogsTotal);
  }

  const daySettlements = params.settlements.filter((s) => isSameLocalDate(s.at, params.date));
  const udhaarCollectedCash = daySettlements
    .filter((s) => s.paymentMethod === 'Cash')
    .reduce((sum, s) => sum + safeNum(s.amount), 0);
  const udhaarCollectedOther = daySettlements
    .filter((s) => s.paymentMethod !== 'Cash')
    .reduce((sum, s) => sum + safeNum(s.amount), 0);

  const dayExpenses = params.expenses.filter((e) => e.date === params.date && !e.isMonthlyTemplate);
  const cashExpenses = dayExpenses
    .filter((e) => e.paymentMethod === 'Cash')
    .reduce((sum, e) => sum + safeNum(e.amount), 0);

  const openingFloat = Math.max(0, Math.round(safeNum(params.openingFloat))) || 0;
  const expectedDrawerCash = Math.round(openingFloat + cashSales + udhaarCollectedCash - cashExpenses) || 0;
  const countedDrawerCash = Math.max(0, Math.round(safeNum(params.countedDrawerCash))) || 0;
  const variance = (countedDrawerCash - expectedDrawerCash) || 0;

  return {
    date: params.date,
    openingFloat,
    cashSales: Math.round(cashSales) || 0,
    upiSales: Math.round(upiSales) || 0,
    cardSales: Math.round(cardSales) || 0,
    prepaidValue: Math.round(prepaidValue) || 0,
    udhaarIssued: Math.round(udhaarIssued) || 0,
    udhaarCollectedCash: Math.round(udhaarCollectedCash) || 0,
    udhaarCollectedOther: Math.round(udhaarCollectedOther) || 0,
    cashExpenses: Math.round(cashExpenses) || 0,
    expectedDrawerCash,
    countedDrawerCash,
    variance,
    grossSales: Math.round(grossSales) || 0,
    netSales: Math.round(netSales) || 0,
    discounts: Math.round(discounts) || 0,
    cogs: Math.round(cogs) || 0,
    transactionCount: completed.length,
    voidCount,
  };
}

export function buildZReportRecord(
  preview: ZReportPreview,
  notes: string,
  now = Date.now()
): ZReportRecord {
  return {
    id: `zrep-${preview.date}-${now}`,
    ...preview,
    closedAt: now,
    notes: notes.trim(),
    closedBy: 'Owner',
  };
}

export function summarizeMonthlyBurn(expenses: ExpenseRecord[]): number {
  return Math.round(
    expenses
      .filter((e) => e.kind === 'Fixed' && e.isMonthlyTemplate)
      .reduce((sum, e) => sum + e.amount, 0)
  );
}
