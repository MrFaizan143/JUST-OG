import React, { useState } from 'react';
import { Check, Copy, MessageCircle, Printer, X } from 'lucide-react';
import { buildReceiptPlainText, buildWhatsAppShareUrl } from '../domain/billing';
import { formatMoney, formatThermalHeader } from '../domain/brand';
import type { BrandingConfig, TransactionRecord } from '../domain/types';

interface ReceiptModalProps {
  transaction: TransactionRecord | null;
  branding: BrandingConfig;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ transaction, branding, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [widthMm, setWidthMm] = useState<58 | 80>(branding.receiptWidthMm);

  if (!transaction) return null;

  const plainText = buildReceiptPlainText(transaction, branding);
  const waUrl = buildWhatsAppShareUrl(transaction, branding);
  const c = branding.currency;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = plainText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handlePrint = () => {
    document.documentElement.style.setProperty('--receipt-width', `${widthMm}mm`);
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Receipt preview"
      onClick={onClose}
    >
      {/* Mobile bottom sheet (24px top radius, 16px pad -> 8px..12px inner) / Desktop rounded modal */}
      <div
        className="ticket-slide glass-sheet w-full max-w-md rounded-t-[24px] sm:rounded-[24px] p-4 sm:p-5 max-h-[92dvh] overflow-y-auto pb-[calc(16px+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="sm:hidden flex justify-center pb-3" aria-hidden="true">
          <div className="w-9 h-1 rounded-full bg-ink/20" />
        </div>

        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="check-morph inline-flex items-center justify-center w-8 h-8 rounded-full badge-running">
              <Check className="w-4 h-4" strokeWidth={2.2} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-ink">Receipt Ready</h2>
              <p className="text-xs text-ink-muted font-mono tabular-nums">{transaction.receiptNo}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="press-tactile w-11 h-11 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.7} />
          </button>
        </div>

        {/* Thermal width toggle — concentric: outer p-1 (4px) r-12px -> inner r-8px */}
        <div className="flex items-center justify-between mb-3 text-xs text-ink-muted">
          <span>Thermal Paper Format</span>
          <div className="inline-flex rounded-[12px] border border-hairline p-1 bg-surface-subtle">
            {([58, 80] as const).map((mm) => (
              <button
                key={mm}
                type="button"
                onClick={() => setWidthMm(mm)}
                className={`px-3 py-1.5 rounded-[8px] font-mono transition-colors cursor-pointer ${
                  widthMm === mm ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518]' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {mm}mm
              </button>
            ))}
          </div>
        </div>

        {/* Printable Thermal Receipt Surface (inner r=12px) */}
        <div
          id="thermal-receipt-print"
          style={{ ['--receipt-width' as string]: `${widthMm}mm` }}
          className={`mx-auto rounded-[12px] border border-hairline bg-white/85 dark:bg-black/35 p-4 font-mono text-xs text-ink space-y-3 ${
            widthMm === 58 ? 'max-w-[270px]' : 'max-w-[360px]'
          }`}
        >
          <div className="text-center space-y-1">
            <div className="text-sm font-semibold tracking-tight">{formatThermalHeader(branding.loungeName, false)}</div>
            {branding.cityAddress && <div className="text-[11px] text-ink-muted">{branding.cityAddress}</div>}
            <div className="text-[11px] text-ink-subtle">{branding.operatingHours}</div>
          </div>

          <div className="border-t border-dashed border-hairline-strong pt-2.5 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-ink-muted">Receipt</span>
              <span className="tabular-nums">{transaction.receiptNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Date</span>
              <span className="tabular-nums">{new Date(transaction.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Station</span>
              <span>{transaction.stationName}</span>
            </div>
            {(transaction.customerName || transaction.customerToken) && (
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Player</span>
                <span className="text-right">{transaction.customerName || 'Walk-in'} · {transaction.customerToken || '—'}</span>
              </div>
            )}
          </div>

          <div className="border-t border-dashed border-hairline-strong pt-2.5 space-y-1.5 text-[11px]">
            {transaction.items.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <span className="truncate">{item.label}{item.qty > 1 ? ` ×${item.qty}` : ''}</span>
                <span className="tabular-nums shrink-0">{formatMoney(item.total, c)}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-dashed border-hairline-strong pt-2.5 space-y-1 text-[11px]">
            {transaction.rewardMinutesApplied > 0 && (
              <div className="flex justify-between text-ok">
                <span>Campaign Free Time</span>
                <span className="tabular-nums">-{transaction.rewardMinutesApplied}m</span>
              </div>
            )}
            {transaction.discountAmount > 0 && (
              <div className="flex justify-between text-ink-muted">
                <span>Discount ({transaction.discountPercent}%)</span>
                <span className="tabular-nums">-{formatMoney(transaction.discountAmount, c)}</span>
              </div>
            )}
            {transaction.gstAmount > 0 && (
              <div className="flex justify-between text-ink-muted">
                <span>GST</span>
                <span className="tabular-nums">{formatMoney(transaction.gstAmount, c)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold pt-1.5">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(transaction.grandTotal, c)}</span>
            </div>
            <div className="flex justify-between text-ink-muted">
              <span>Mode</span>
              <span>{transaction.payment.mode}</span>
            </div>
            {transaction.payment.mode === 'Split' && (
              <div className="flex justify-between gap-2 text-ink-subtle">
                <span>Split</span>
                <span className="tabular-nums text-right">
                  {[
                    transaction.payment.cashAmount > 0 ? `Cash ${formatMoney(transaction.payment.cashAmount, c)}` : null,
                    transaction.payment.upiAmount > 0 ? `UPI ${formatMoney(transaction.payment.upiAmount, c)}` : null,
                    transaction.payment.udhaarAmount > 0 ? `Udhaar ${formatMoney(transaction.payment.udhaarAmount, c)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' + ') || `Cash ${formatMoney(0, c)}`}
                </span>
              </div>
            )}
            {transaction.payment.utrRef && (
              <div className="flex justify-between text-ink-subtle">
                <span>Ref / UTR</span>
                <span>{transaction.payment.utrRef}</span>
              </div>
            )}
          </div>

          {transaction.status === 'Voided' && (
            <div className="border-t border-dashed border-danger pt-2 text-center text-danger font-semibold">
              VOIDED · {transaction.voidReason}
            </div>
          )}

          {branding.receiptFooter && (
            <div className="border-t border-dashed border-hairline-strong pt-2.5 text-center text-[10px] text-ink-subtle">
              {branding.receiptFooter}
            </div>
          )}
        </div>

        {/* Big mobile-first WhatsApp share pill + Print / Copy */}
        <div className="space-y-2.5 mt-4">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="press-tactile w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-sm font-medium whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" strokeWidth={1.8} />
            Share on WhatsApp
          </a>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="press-tactile inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full border border-hairline bg-surface-subtle text-ink text-xs font-medium hover:border-hairline-strong cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" strokeWidth={1.7} />
              Print {widthMm}mm
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="press-tactile inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full border border-hairline bg-surface-subtle text-ink text-xs font-medium hover:border-hairline-strong cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-ok" strokeWidth={2} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.7} />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
