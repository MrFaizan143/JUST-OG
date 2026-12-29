import React, { useState, useEffect, useRef } from 'react';
import { Lock, Fingerprint, ShieldCheck, ZapOff } from 'lucide-react';
import { calculateTimeCharge } from '../domain/billing';
import { formatMoney } from '../domain/brand';
import { verifyOwnerPin } from '../domain/ownerAuth';
import { formatTimerHMS, getElapsedMs } from '../domain/stations';
import { checkBiometricSupport, verifyBiometricLock } from '../domain/webauthn';
import type { BrandingConfig, Station } from '../domain/types';

interface CounterLockOverlayProps {
  open: boolean;
  stations: Station[];
  branding: BrandingConfig;
  nowMs: number;
  onUnlock: (method: 'biometric' | 'pin') => void;
}

export const CounterLockOverlay: React.FC<CounterLockOverlayProps> = ({
  open,
  stations,
  branding,
  nowMs,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPin('');
    setError('');
    setBusy(false);
    let alive = true;
    if (branding.biometricCredentialId) {
      checkBiometricSupport().then((info) => {
        if (alive) setBioReady(info.supported);
      });
    } else {
      setBioReady(false);
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, branding.biometricCredentialId]);

  if (!open) return null;

  const activeStations = stations.filter((s) => s.activeSession !== null);

  const handleBiometric = async () => {
    if (!branding.biometricCredentialId || busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await verifyBiometricLock(branding.biometricCredentialId);
      if (res.ok) {
        onUnlock('biometric');
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || busy) return;
    setError('');
    setBusy(true);
    try {
      const ok = await verifyOwnerPin(pin, branding.ownerPinHash);
      if (!ok) {
        setError('Incorrect PIN. Counter remains locked.');
        setPin('');
        return;
      }
      onUnlock('pin');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center p-4 sm:p-6 bg-white/55 dark:bg-[#0B0C10]/68 backdrop-blur-xl overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Counter Guard Locked"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="w-full max-w-lg glass-sheet rounded-[28px] p-5 sm:p-6 space-y-5 shadow-2xl border border-white/80 dark:border-white/12">
        {/* Lock header */}
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-[16px] matte-black-card flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-white" strokeWidth={1.9} />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink leading-tight">
              Locked · Touch Fingerprint or PIN
            </h2>
            <p className="text-xs text-ink-muted mt-0.5 truncate">
              {branding.loungeName} · Counter Guard active
            </p>
          </div>
        </div>

        {branding.powerCutActive && (
          <div className="rounded-[14px] badge-paused px-3.5 py-2.5 text-xs font-medium flex items-center gap-2">
            <ZapOff className="w-4 h-4 shrink-0" strokeWidth={1.8} />
            <span>Power Cut Active · All running timers are frozen</span>
          </div>
        )}

        {/* Glanceable live timers & running ₹ bills while locked */}
        <div className="glass-well rounded-[16px] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-ink-subtle px-0.5">
            <span>Live Floor Glance ({activeStations.length} active)</span>
            <span>Read-only while locked</span>
          </div>
          {activeStations.length === 0 ? (
            <div className="text-xs text-ink-muted py-2 text-center">
              All stations currently available
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
              {activeStations.map((st) => {
                const ses = st.activeSession!;
                const elapsedMs = getElapsedMs(ses, nowMs);
                const rawMin = elapsedMs / 60000;
                const compMin = ses.compMinutes ?? 0;
                const gaming = calculateTimeCharge({
                  rawMinutes: rawMin,
                  hourlyRate: ses.hourlyRateSnapshot,
                  billingMode: branding.billingMode,
                  roundingRule: branding.roundingRule,
                  minCharge: branding.minCharge,
                  graceMinutes: branding.graceMinutes,
                  rewardMinutesApplied: compMin,
                }).gamingCharge;
                const snacks = ses.cart.reduce((sum, i) => sum + i.qty * i.unitSellPrice, 0);
                const damage = ses.damageFee ?? 0;
                const partial = ses.partialSettledAmount ?? 0;
                const liveTotal = Math.max(0, gaming - partial) + snacks + damage;
                return (
                  <div
                    key={st.id}
                    className="rounded-[12px] border border-hairline bg-white/70 dark:bg-white/[0.04] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-ink truncate">{st.name}</span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            st.status === 'Running' ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-ink-muted mt-0.5">
                        {formatTimerHMS(elapsedMs)}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-xs font-semibold text-ink shrink-0">
                      {formatMoney(liveTotal, branding.currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* One-tap Biometric button */}
        {bioReady && branding.biometricCredentialId && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBiometric()}
            className="press-tactile w-full h-12 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Fingerprint className="w-5 h-5" strokeWidth={1.8} />
            <span>{busy ? 'Checking biometric…' : 'Unlock with Fingerprint / Face ID'}</span>
          </button>
        )}

        {/* Numeric PIN Fallback */}
        <form onSubmit={handlePinSubmit} className="space-y-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 4–6 digit Owner PIN"
              aria-label="Owner PIN to unlock counter"
              className="flex-1 h-11 rounded-full border border-hairline bg-surface-subtle px-4 text-sm font-mono tabular-nums tracking-[0.22em] text-ink placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-hairline-strong"
            />
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="press-tactile h-11 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
            >
              Unlock
            </button>
          </div>
          {branding.ownerPinIsDefault && (
            <p className="text-[11px] text-ink-subtle flex items-center gap-1.5 px-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
              Default demo PIN is <span className="font-mono font-semibold text-ink">1234</span>. Change it in Settings → Security.
            </p>
          )}
          {error && (
            <p className="text-xs badge-danger rounded-[12px] px-3 py-2 font-medium" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
};
