import React, { useState, useMemo, useRef } from 'react';
import {
  Download,
  Upload,
  Lock,
  Unlock,
  Plus,
  Ban,
  Check,
  ReceiptText,
} from 'lucide-react';
import { formatMoney, getBackupFilename, getZReportFilename, todayIsoDate } from '../domain/brand';
import { serializeBackupJson, triggerJsonDownload, validateBackupJson } from '../domain/db';
import { calculateZReport, summarizeMonthlyBurn } from '../domain/finance';
import type {
  AuditLogEntry,
  ExpenseKind,
  ExpensePaymentMethod,
  ExpenseRecord,
  LoungeDatabase,
  TransactionRecord,
  UdhaarSettlement,
  ZReportRecord,
} from '../domain/types';

interface LedgerViewProps {
  db: LoungeDatabase;
  isOwnerMode: boolean;
  onUnlockOwner: () => void;
  onLockOwner: () => void;
  onAddExpense: (params: {
    title: string;
    category: string;
    kind: ExpenseKind;
    amount: number;
    paymentMethod: ExpensePaymentMethod;
    isMonthlyTemplate: boolean;
  }) => void;
  onVoidReceipt: (txId: string) => void;
  onEditPaymentMode: (txId: string, nextMode: 'Cash' | 'UPI' | 'Card') => void;
  onVoidExpense: (expenseId: string) => void;
  onViewReceipt: (tx: TransactionRecord) => void;
  onUpdateOpeningFloat: (amount: number) => void;
  onCloseZReport: (countedCash: number, notes: string) => void;
  onRestoreBackup: (parsedData: unknown, version: number) => void;
  onRequireOwner: (actionLabel: string, cb: (reason: string) => void) => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  db,
  isOwnerMode,
  onUnlockOwner,
  onLockOwner,
  onAddExpense,
  onVoidReceipt,
  onEditPaymentMode,
  onVoidExpense,
  onViewReceipt,
  onUpdateOpeningFloat,
  onCloseZReport,
  onRestoreBackup,
  onRequireOwner,
}) => {
  const [subTab, setSubTab] = useState<'zreport' | 'expenses' | 'receipts' | 'audit' | 'data'>(
    'zreport'
  );
  const [countedCash, setCountedCash] = useState<string>(String(db.dailyOpeningFloat));
  const [zNotes, setZNotes] = useState('');
  const [zClosedMsg, setZClosedMsg] = useState('');

  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState('Supplies');
  const [expKind, setExpKind] = useState<ExpenseKind>('Ad-Hoc');
  const [expAmt, setExpAmt] = useState(0);
  const [expMethod, setExpMethod] = useState<ExpensePaymentMethod>('Cash');
  const [backupMsg, setBackupMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const c = db.branding.currency;
  const today = todayIsoDate();

  const zPreview = useMemo(
    () =>
      calculateZReport({
        date: today,
        openingFloat: db.dailyOpeningFloat,
        countedDrawerCash: Number(countedCash) || 0,
        transactions: db.transactions,
        settlements: db.settlements as UdhaarSettlement[],
        expenses: db.expenses,
      }),
    [today, db.dailyOpeningFloat, countedCash, db.transactions, db.settlements, db.expenses]
  );

  const monthlyBurn = useMemo(() => summarizeMonthlyBurn(db.expenses), [db.expenses]);

  const handleExportBackup = () => {
    const run = () => {
      triggerJsonDownload(getBackupFilename(), serializeBackupJson(db));
      setBackupMsg(`Exported ${getBackupFilename()}`);
    };
    if (!isOwnerMode) {
      onRequireOwner('Export JSON backup', () => run());
      return;
    }
    run();
  };

  const handleExportZReport = (record: ZReportRecord | typeof zPreview) => {
    const run = () => {
      triggerJsonDownload(getZReportFilename(record.date), JSON.stringify(record, null, 2));
    };
    if (!isOwnerMode) {
      onRequireOwner('Export Z-Report JSON', () => run());
      return;
    }
    run();
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const check = validateBackupJson(text);
      if (!check.ok) {
        setBackupMsg(check.error);
        return;
      }
      const applyRestore = () => {
        onRestoreBackup(check.data, check.version);
        setBackupMsg(`Restored backup (schema v${check.version}) successfully.`);
      };
      if (!isOwnerMode) {
        onRequireOwner('Restore JSON backup (overwrites data)', () => applyRestore());
        return;
      }
      applyRestore();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5 sm:space-y-6 reveal-rise">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink">Ledger &amp; Z-Report</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className={`px-2.5 py-1 rounded-full font-medium ${isOwnerMode ? 'badge-running' : 'glass-well'}`}>
              {isOwnerMode ? 'Owner Unlocked' : 'Staff Mode'}
            </span>
            <span className="glass-well px-2.5 py-1 rounded-full">
              Fixed Burn <span className="font-mono tabular-nums font-semibold text-ink">{formatMoney(monthlyBurn, c)}</span>
            </span>
            <span className="glass-well px-2.5 py-1 rounded-full">
              <span className="font-mono tabular-nums font-semibold text-ink">{db.auditLog.length}</span> audit logs
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={isOwnerMode ? onLockOwner : onUnlockOwner}
          className="press-tactile inline-flex items-center gap-1.5 h-11 sm:h-9 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          {isOwnerMode ? (
            <Lock className="w-3.5 h-3.5" strokeWidth={1.7} />
          ) : (
            <Unlock className="w-3.5 h-3.5" strokeWidth={1.7} />
          )}
          {isOwnerMode ? 'Lock to Staff Mode' : 'Unlock Owner PIN'}
        </button>
      </div>

      {/* Concentric Sub-tabs */}
      <div className="inline-flex items-center gap-0.5 p-1 rounded-[12px] glass-card overflow-x-auto max-w-full">
        {(
          [
            { id: 'zreport', label: 'Z-Report' },
            { id: 'expenses', label: 'Expenses' },
            { id: 'receipts', label: 'Receipts & Voids' },
            { id: 'audit', label: 'Audit Log' },
            { id: 'data', label: 'Backup & Restore' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3 py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Z-Report */}
      {subTab === 'zreport' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <section className="lg:col-span-3 glass-card rounded-[20px] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">Day-End Drawer Reconciliation</h2>
                <p className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                  {today} · {zPreview.transactionCount} bills · {zPreview.voidCount} voids
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExportZReport(zPreview)}
                className="press-tactile inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.6} /> Export JSON
              </button>
            </div>

            <div className="glass-well p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="z-float" className="text-ink-muted">
                  Opening Float
                </label>
                <input
                  id="z-float"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={db.dailyOpeningFloat}
                  onChange={(e) => onUpdateOpeningFloat(Math.max(0, Number(e.target.value) || 0))}
                  className="w-28 rounded-full border border-hairline bg-surface-subtle px-3 py-1.5 text-right font-mono tabular-nums text-sm text-ink"
                />
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">+ Cash Sales</span>
                <span className="font-mono tabular-nums text-ink">
                  {formatMoney(zPreview.cashSales, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">+ Udhaar Collected (Cash)</span>
                <span className="font-mono tabular-nums text-ink">
                  {formatMoney(zPreview.udhaarCollectedCash, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">− Cash Expenses</span>
                <span className="font-mono tabular-nums text-danger font-medium">
                  -{formatMoney(zPreview.cashExpenses, c)}
                </span>
              </div>
              <div className="flex justify-between border-t border-hairline pt-3 font-semibold">
                <span className="text-ink">Expected Drawer Cash</span>
                <span className="font-mono tabular-nums text-lg text-ink">
                  {formatMoney(zPreview.expectedDrawerCash, c)}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1 text-xs text-ink-muted">
                  <span>Manual Counted Cash ({c})</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={countedCash}
                    onChange={(e) => setCountedCash(e.target.value)}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono tabular-nums text-ink"
                  />
                </label>
                <div className="glass-well px-4 py-2.5 space-y-0.5 text-xs">
                  <span className="text-ink-muted">Drawer Variance</span>
                  <div
                    className={`font-mono tabular-nums text-xl font-semibold ${
                      zPreview.variance === 0
                        ? 'text-ok'
                        : zPreview.variance < 0
                          ? 'text-danger'
                          : 'text-warn'
                    }`}
                  >
                    {zPreview.variance >= 0 ? '+' : ''}
                    {formatMoney(zPreview.variance, c)}
                  </div>
                </div>
              </div>
              <input
                type="text"
                value={zNotes}
                onChange={(e) => setZNotes(e.target.value)}
                placeholder="Shift close notes (optional)"
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-xs text-ink"
              />
              <button
                type="button"
                onClick={() => {
                  const finalize = (reason?: string) => {
                    onCloseZReport(Number(countedCash) || 0, zNotes || reason || 'Closed day shift');
                    setZClosedMsg('Z-Report closed and saved to history.');
                    setTimeout(() => setZClosedMsg(''), 3000);
                  };
                  if (!isOwnerMode) {
                    onRequireOwner('Close Day-End Z-Report', (reason) => finalize(reason));
                  } else {
                    finalize();
                  }
                }}
                className="press-tactile inline-flex items-center gap-2 h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                Close Z-Report (Owner PIN)
              </button>
              {zClosedMsg && <p className="text-xs text-ok check-morph">{zClosedMsg}</p>}
            </div>
          </section>

          <aside className="lg:col-span-2 space-y-4">
            <div className="glass-card rounded-[20px] p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-ink">Today&apos;s Non-Cash &amp; Summary</h3>
              <div className="flex justify-between">
                <span className="text-ink-muted">UPI Sales</span>
                <span className="font-mono tabular-nums text-ink font-medium">
                  {formatMoney(zPreview.upiSales, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Card Sales</span>
                <span className="font-mono tabular-nums text-ink font-medium">
                  {formatMoney(zPreview.cardSales, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Prepaid Redeemed</span>
                <span className="font-mono tabular-nums text-ink font-medium">
                  {formatMoney(zPreview.prepaidValue, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Udhaar Issued</span>
                <span className="font-mono tabular-nums text-warn font-medium">
                  {formatMoney(zPreview.udhaarIssued, c)}
                </span>
              </div>
              <div className="flex justify-between border-t border-hairline pt-2.5">
                <span className="text-ink-muted">Gross Sales</span>
                <span className="font-mono tabular-nums text-ink font-semibold">
                  {formatMoney(zPreview.grossSales, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Discounts</span>
                <span className="font-mono tabular-nums text-ink-subtle">
                  -{formatMoney(zPreview.discounts, c)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">COGS</span>
                <span className="font-mono tabular-nums text-ink-subtle">
                  {formatMoney(zPreview.cogs, c)}
                </span>
              </div>
            </div>

            {db.zReports.length > 0 && (
              <div className="glass-card rounded-[20px] p-5 space-y-2">
                <h3 className="text-sm font-semibold text-ink">Closed Z-Reports</h3>
                {db.zReports.slice(0, 5).map((zr) => (
                  <div
                    key={zr.id}
                    className="flex items-center justify-between text-xs py-2 border-b border-hairline/60 last:border-b-0"
                  >
                    <div>
                      <div className="font-mono font-medium text-ink">{zr.date}</div>
                      <div className="text-ink-subtle font-mono tabular-nums">
                        Var {formatMoney(zr.variance, c)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleExportZReport(zr)}
                      className="px-3 py-1 rounded-full border border-hairline bg-surface-subtle text-ink hover:border-hairline-strong cursor-pointer"
                    >
                      JSON
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Expenses */}
      {subTab === 'expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 glass-card rounded-[20px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[540px]">
                <thead>
                  <tr className="border-b border-hairline text-xs text-ink-subtle">
                    <th className="py-3 px-4 font-medium">Expense</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">Method</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {db.expenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-ink-muted">
                        No expenses logged yet.
                      </td>
                    </tr>
                  ) : (
                    db.expenses.map((exp: ExpenseRecord) => (
                      <tr key={exp.id} className="hover:bg-ink/[0.02]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-ink">{exp.title}</div>
                          <div className="text-[11px] text-ink-subtle">
                            {exp.category} · {exp.date}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="glass-well px-2.5 py-0.5 rounded-full text-[11px] text-ink-muted">
                            {exp.isMonthlyTemplate ? 'Fixed / mo' : exp.kind}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">{exp.paymentMethod}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-ink">
                          {formatMoney(exp.amount, c)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onVoidExpense(exp.id)}
                            aria-label={`Void expense ${exp.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs text-danger hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
                          >
                            <Ban className="w-3 h-3" /> Void
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!expTitle.trim() || expAmt <= 0) return;
              onAddExpense({
                title: expTitle.trim(),
                category: expCat,
                kind: expKind,
                amount: expAmt,
                paymentMethod: expMethod,
                isMonthlyTemplate: expKind === 'Fixed',
              });
              setExpTitle('');
              setExpAmt(0);
            }}
            className="glass-card rounded-[20px] p-5 space-y-3.5"
          >
            <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-ink-muted" /> Log Expense
            </h2>
            <input
              required
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="Expense title (e.g. Electricity)"
              className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-xs text-ink"
            />
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <select
                value={expKind}
                onChange={(e) => setExpKind(e.target.value as ExpenseKind)}
                className="rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-ink"
              >
                <option value="Ad-Hoc">Ad-Hoc</option>
                <option value="Fixed">Fixed Monthly</option>
                <option value="Maintenance">Maintenance</option>
              </select>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-ink"
              >
                <option>Supplies</option>
                <option>Electricity</option>
                <option>Wi-Fi / Internet</option>
                <option>Rent</option>
                <option>Staff</option>
                <option>Repairs</option>
                <option>Hygiene</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <input
                required
                type="number"
                inputMode="numeric"
                min={1}
                value={expAmt || ''}
                onChange={(e) => setExpAmt(Number(e.target.value) || 0)}
                placeholder={`Amount (${c})`}
                className="rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 font-mono tabular-nums text-ink"
              />
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as ExpensePaymentMethod)}
                className="rounded-[12px] border border-hairline bg-surface-subtle px-2.5 py-2.5 text-ink"
              >
                <option>Cash</option>
                <option>UPI</option>
                <option>Card</option>
                <option>Bank</option>
              </select>
            </div>
            <button
              type="submit"
              className="press-tactile w-full h-11 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
            >
              Save Expense
            </button>
          </form>
        </div>
      )}

      {/* Receipts & Voids */}
      {subTab === 'receipts' && (
        <div className="glass-card rounded-[20px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[680px]">
              <thead>
                <tr className="border-b border-hairline text-xs text-ink-subtle">
                  <th className="py-3 px-4 font-medium">Receipt</th>
                  <th className="py-3 px-4 font-medium">Station / Customer</th>
                  <th className="py-3 px-4 font-medium">Mode</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {db.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-xs text-ink-muted">
                      No receipts yet. Complete a session or walk-in sale to record your first bill.
                    </td>
                  </tr>
                ) : db.transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`hover:bg-ink/[0.02] ${tx.status === 'Voided' ? 'opacity-55' : ''}`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold text-ink">
                        {tx.receiptNo}
                      </div>
                      <div className="text-[11px] text-ink-subtle font-mono">
                        {new Date(tx.createdAt).toLocaleString('en-IN', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="text-ink font-medium">{tx.stationName}</div>
                      <div className="text-ink-subtle">
                        {tx.customerName || 'Walk-in'}{' '}
                        {tx.customerToken ? `· ${tx.customerToken}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {tx.status === 'Voided' ? (
                        <span className="badge-danger px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                          Voided
                        </span>
                      ) : (
                        <span className="badge-available px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                          {tx.payment.mode}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-ink">
                      {formatMoney(tx.grandTotal, c)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {tx.status === 'Completed' &&
                          (tx.payment.mode === 'Cash' ||
                            tx.payment.mode === 'UPI' ||
                            tx.payment.mode === 'Card') && (
                            <select
                              aria-label={`Edit payment mode for ${tx.receiptNo}`}
                              value={tx.payment.mode}
                              onChange={(e) => {
                                const next = e.target.value as 'Cash' | 'UPI' | 'Card';
                                if (next !== tx.payment.mode) onEditPaymentMode(tx.id, next);
                              }}
                              className="rounded-full border border-hairline bg-surface-subtle px-2.5 py-1 text-[11px] text-ink cursor-pointer"
                            >
                              <option value="Cash">Cash</option>
                              <option value="UPI">UPI</option>
                              <option value="Card">Card</option>
                            </select>
                          )}
                        <button
                          type="button"
                          onClick={() => onViewReceipt(tx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-hairline bg-surface-subtle text-xs text-ink hover:border-hairline-strong cursor-pointer"
                        >
                          <ReceiptText className="w-3.5 h-3.5" /> Receipt
                        </button>
                        {tx.status === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => onVoidReceipt(tx.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs text-danger hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" /> Void
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Immutable Audit Log */}
      {subTab === 'audit' && (
        <div className="glass-card rounded-[20px] divide-y divide-hairline overflow-hidden">
          {db.auditLog.length === 0 ? (
            <p className="p-8 text-center text-xs text-ink-muted">
              No overrides or protected actions recorded yet.
            </p>
          ) : (
            db.auditLog.map((entry: AuditLogEntry) => (
              <div
                key={entry.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-ink">
                    {entry.action.replace(/_/g, ' ')} ·{' '}
                    <span className="font-mono font-medium">{entry.target}</span>
                  </div>
                  <div className="text-ink-muted">
                    Reason: {entry.reason} · {entry.detail}
                  </div>
                </div>
                <div className="text-ink-subtle font-mono tabular-nums shrink-0">
                  {entry.actor} ·{' '}
                  {new Date(entry.at).toLocaleString('en-IN', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Backup & Restore */}
      {subTab === 'data' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="glass-card rounded-[20px] p-5 space-y-4">
            <h2 className="text-base font-semibold text-ink">Local-First IndexedDB Backup</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Export your complete lounge state (schema v{db.schemaVersion}) to a dated JSON file.
              Restore verifies schema version and required tables before replacing data.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportBackup}
                className="press-tactile inline-flex items-center gap-2 h-11 sm:h-10 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
                Export JSON Backup
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="press-tactile inline-flex items-center gap-2 h-11 sm:h-10 px-5 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-hairline-strong cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.8} />
                Restore JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                onChange={handleFileImport}
                className="hidden"
              />
            </div>
            {backupMsg && <p className="text-xs text-ink-muted glass-well px-3 py-2">{backupMsg}</p>}
          </div>

          <div className="glass-card rounded-[20px] p-5 space-y-3">
            <h2 className="text-base font-semibold text-ink">Honest Offline v1 Boundaries</h2>
            <ul className="text-xs text-ink-muted space-y-2 list-disc pl-4 leading-relaxed">
              <li>Manual timers and receipts — no OS-level Windows or PS5 lock agents.</li>
              <li>UPI UTR references are entered manually — no automated bank webhooks.</li>
              <li>
                Single-browser IndexedDB store — use JSON Backup &amp; Restore to move between
                devices.
              </li>
              <li>Local SHA-256 Owner PIN lock — no cloud multi-tenant authentication.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
