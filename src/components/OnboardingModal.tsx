import React, { useState, useEffect } from 'react';
import { X, Upload, RotateCcw, Sparkles, Fingerprint, Trash2 } from 'lucide-react';
import { hashOwnerPin } from '../domain/ownerAuth';
import { checkBiometricSupport, enrollBiometricLock } from '../domain/webauthn';
import type { AutoLockSeconds, BillingMode, BrandingConfig, RoundingRule } from '../domain/types';

interface OnboardingModalProps {
  open: boolean;
  branding: BrandingConfig;
  isOwnerMode: boolean;
  onClose: () => void;
  onSaveBranding: (next: BrandingConfig, auditReason?: string) => void;
  onResetDemo: () => void;
  onStartBlankLounge: (config: { loungeName: string; cityAddress: string; currency: string; ps5Count: number; pcCount: number; poolCount: number }) => void;
  onRequireOwner: (actionLabel: string, cb: (reason: string) => void) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  branding,
  isOwnerMode,
  onClose,
  onSaveBranding,
  onResetDemo,
  onStartBlankLounge,
  onRequireOwner,
}) => {
  const [section, setSection] = useState<'brand' | 'billing' | 'security' | 'wizard'>('brand');
  const [draft, setDraft] = useState<BrandingConfig>(branding);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [bioSupport, setBioSupport] = useState<{ supported: boolean; reason?: string }>({ supported: false });
  const [bioBusy, setBioBusy] = useState(false);
  const [blankName, setBlankName] = useState('My Game Lounge');
  const [blankCity, setBlankCity] = useState('');
  const [ps5Count, setPs5Count] = useState(4);
  const [pcCount, setPcCount] = useState(2);
  const [poolCount, setPoolCount] = useState(1);

  useEffect(() => {
    if (open) {
      setDraft(branding);
      setNewPin('');
      setConfirmPin('');
      setPinMsg('');
      let alive = true;
      checkBiometricSupport().then((info) => {
        if (alive) setBioSupport(info);
      });
      return () => {
        alive = false;
      };
    }
  }, [open, branding]);

  if (!open) return null;

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      setPinMsg('Keep logo file under 400 KB for local storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((prev) => ({ ...prev, logoSvgOrDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const billingChanged =
      draft.billingMode !== branding.billingMode ||
      (draft.roundingRule ?? 'exact') !== (branding.roundingRule ?? 'exact') ||
      (draft.voidGraceMinutes ?? 3) !== (branding.voidGraceMinutes ?? 3) ||
      draft.minCharge !== branding.minCharge ||
      draft.graceMinutes !== branding.graceMinutes ||
      draft.gstEnabled !== branding.gstEnabled ||
      draft.gstPercent !== branding.gstPercent ||
      draft.happyHourEnabled !== branding.happyHourEnabled ||
      draft.happyHourStart !== branding.happyHourStart ||
      draft.happyHourEnd !== branding.happyHourEnd ||
      draft.happyHourDiscountPercent !== branding.happyHourDiscountPercent ||
      draft.peakEnabled !== branding.peakEnabled ||
      draft.peakStart !== branding.peakStart ||
      draft.peakEnd !== branding.peakEnd ||
      draft.peakMultiplier !== branding.peakMultiplier ||
      draft.staffMaxDiscountPercent !== branding.staffMaxDiscountPercent ||
      (draft.autoLockSeconds ?? 0) !== (branding.autoLockSeconds ?? 0) ||
      (draft.requirePinForTimerStop ?? true) !== (branding.requirePinForTimerStop ?? true) ||
      (draft.perControllerHourlyRate ?? 50) !== (branding.perControllerHourlyRate ?? 50);

    if (billingChanged && !isOwnerMode) {
      onRequireOwner('Update billing & security rules', (reason) => {
        onSaveBranding({ ...draft, onboardingComplete: true }, reason);
        onClose();
      });
      return;
    }

    onSaveBranding({ ...draft, onboardingComplete: true }, billingChanged ? 'Updated billing & security rules' : undefined);
    onClose();
  };

  const handleEnrollBiometric = async () => {
    const run = async (reason: string) => {
      setBioBusy(true);
      setPinMsg('');
      try {
        const res = await enrollBiometricLock(draft.loungeName || 'Owner Device');
        if (!res.ok) {
          setPinMsg(res.error);
          return;
        }
        const next: BrandingConfig = {
          ...draft,
          biometricCredentialId: res.credentialId,
          biometricLabel: res.label,
        };
        setDraft(next);
        onSaveBranding(next, reason || 'Enrolled device biometric lock');
        setPinMsg('Fingerprint / Face ID enrolled on this device.');
      } finally {
        setBioBusy(false);
      }
    };
    if (!isOwnerMode) {
      onRequireOwner('Enroll Fingerprint / Face ID', (reason) => {
        void run(reason);
      });
    } else {
      await run('Enrolled device biometric lock');
    }
  };

  const handleRemoveBiometric = () => {
    const run = (reason: string) => {
      const next: BrandingConfig = {
        ...draft,
        biometricCredentialId: null,
        biometricLabel: '',
      };
      setDraft(next);
      onSaveBranding(next, reason || 'Removed biometric lock');
      setPinMsg('Biometric unlock removed. PIN remains active.');
    };
    if (!isOwnerMode) {
      onRequireOwner('Remove biometric lock', run);
    } else {
      run('Removed biometric lock');
    }
  };

  const handleUpdatePin = async () => {
    setPinMsg('');
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinMsg('PIN must be 4 to 6 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinMsg('PIN confirmation does not match.');
      return;
    }
    const doChange = async (reason: string) => {
      const hash = await hashOwnerPin(newPin);
      onSaveBranding(
        { ...draft, ownerPinHash: hash, ownerPinIsDefault: false },
        reason || 'Owner PIN updated'
      );
      setNewPin('');
      setConfirmPin('');
      setPinMsg('Owner PIN updated locally.');
    };
    if (!isOwnerMode) {
      onRequireOwner('Change Owner PIN', (reason) => {
        void doChange(reason);
      });
    } else {
      await doChange('Owner changed PIN from settings');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/38 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Branding, rules and onboarding wizard"
      onClick={onClose}
    >
      <div
        className="modal-enter glass-sheet w-full sm:max-w-2xl rounded-t-[24px] sm:rounded-[24px] max-h-[92dvh] sm:max-h-[88dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-9 h-1 rounded-full bg-ink/15" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-ink">Lounge Branding &amp; Rules</h2>
            <p className="text-xs text-ink-muted mt-0.5">Local-first configuration stored in IndexedDB</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close branding modal"
            className="press-tactile w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.7} />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-hairline shrink-0 overflow-x-auto">
          <div className="inline-flex items-center gap-0.5 p-1 rounded-[12px] glass-well">
            {([
              { id: 'brand', label: 'Identity' },
              { id: 'billing', label: 'Billing & Hours' },
              { id: 'security', label: 'Security & Biometrics' },
              { id: 'wizard', label: 'New Lounge / Reset' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  section === tab.id
                    ? 'bg-[#141518] dark:bg-white text-white dark:text-[#141518] shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto flex-1 space-y-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5">
          {section === 'brand' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cfg-name" className="block text-xs font-medium text-ink-muted mb-1.5">Lounge Name</label>
                  <input
                    id="cfg-name"
                    type="text"
                    required
                    value={draft.loungeName}
                    onChange={(e) => setDraft({ ...draft, loungeName: e.target.value })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-tagline" className="block text-xs font-medium text-ink-muted mb-1.5">Tagline</label>
                  <input
                    id="cfg-tagline"
                    type="text"
                    value={draft.tagline}
                    onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="cfg-city" className="block text-xs font-medium text-ink-muted mb-1.5">City / Address</label>
                  <input
                    id="cfg-city"
                    type="text"
                    value={draft.cityAddress}
                    onChange={(e) => setDraft({ ...draft, cityAddress: e.target.value })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-currency" className="block text-xs font-medium text-ink-muted mb-1.5">Currency</label>
                  <select
                    id="cfg-currency"
                    value={draft.currency}
                    onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                  >
                    <option value="₹">₹ INR</option>
                    <option value="$">$ USD</option>
                    <option value="€">€ EUR</option>
                    <option value="£">£ GBP</option>
                    <option value="AED ">AED</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cfg-hours" className="block text-xs font-medium text-ink-muted mb-1.5">Operating Hours</label>
                  <input
                    id="cfg-hours"
                    type="text"
                    value={draft.operatingHours}
                    onChange={(e) => setDraft({ ...draft, operatingHours: e.target.value })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted mb-1.5">Logo Mark (SVG / PNG)</label>
                  <div className="flex items-center gap-2">
                    <label className="press-tactile inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs text-ink hover:border-hairline-strong cursor-pointer">
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.6} />
                      Upload Mark
                      <input type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                    </label>
                    {draft.logoSvgOrDataUrl && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, logoSvgOrDataUrl: null })}
                        className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                      >
                        Reset default
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="cfg-footer" className="block text-xs font-medium text-ink-muted mb-1.5">Receipt Footer</label>
                <input
                  id="cfg-footer"
                  type="text"
                  value={draft.receiptFooter}
                  onChange={(e) => setDraft({ ...draft, receiptFooter: e.target.value })}
                  className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
                />
              </div>
            </div>
          )}

          {section === 'billing' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label htmlFor="cfg-billmode" className="block text-xs font-medium text-ink-muted mb-1.5">Time Mode</label>
                  <select
                    id="cfg-billmode"
                    value={draft.billingMode}
                    onChange={(e) => setDraft({ ...draft, billingMode: e.target.value as BillingMode })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
                  >
                    <option value="exact">Exact-minute pro-rata</option>
                    <option value="slab30">30-minute slabs</option>
                    <option value="slab60">1-hour slabs</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-rounding" className="block text-xs font-medium text-ink-muted mb-1.5">Rounding Rule</label>
                  <select
                    id="cfg-rounding"
                    value={draft.roundingRule ?? 'exact'}
                    onChange={(e) => setDraft({ ...draft, roundingRule: e.target.value as RoundingRule })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
                  >
                    <option value="exact">Exact min</option>
                    <option value="min5">Nearest 5 min (up)</option>
                    <option value="rs10">{draft.currency}10 slab (up)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-mincharge" className="block text-xs font-medium text-ink-muted mb-1.5">Min Charge ({draft.currency})</label>
                  <input
                    id="cfg-mincharge"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={draft.minCharge}
                    onChange={(e) => setDraft({ ...draft, minCharge: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono tabular-nums text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-voidgrace" className="block text-xs font-medium text-ink-muted mb-1.5">Void Grace (min)</label>
                  <input
                    id="cfg-voidgrace"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={30}
                    value={draft.voidGraceMinutes ?? 3}
                    onChange={(e) => setDraft({ ...draft, voidGraceMinutes: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono tabular-nums text-ink"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                <label className="flex items-center gap-2 shrink-0">
                  <span>Per-controller rate ({draft.currency}/hr):</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={10}
                    max={500}
                    value={draft.perControllerHourlyRate ?? 50}
                    onChange={(e) => setDraft({ ...draft, perControllerHourlyRate: Math.max(10, Number(e.target.value) || 50) })}
                    className="w-20 rounded-[10px] border border-hairline bg-surface-subtle px-2.5 py-1.5 text-sm font-mono tabular-nums text-ink"
                  />
                </label>
                <label htmlFor="cfg-grace" className="flex items-center gap-2 shrink-0">
                  <span>Slab grace (min):</span>
                  <input
                    id="cfg-grace"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={20}
                    value={draft.graceMinutes}
                    onChange={(e) => setDraft({ ...draft, graceMinutes: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
                    className="w-20 rounded-[10px] border border-hairline bg-surface-subtle px-2.5 py-1.5 text-sm font-mono tabular-nums text-ink"
                  />
                </label>
              </div>

              <div className="border-t border-hairline pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  <label className="flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.gstEnabled}
                      onChange={(e) => setDraft({ ...draft, gstEnabled: e.target.checked })}
                      className="rounded"
                    />
                    Apply Tax / GST on Invoices
                  </label>
                  {draft.gstEnabled && (
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={28}
                      value={draft.gstPercent}
                      onChange={(e) => setDraft({ ...draft, gstPercent: Number(e.target.value) || 0 })}
                      className="w-28 rounded-full border border-hairline bg-surface-subtle px-3 py-1.5 text-sm font-mono tabular-nums text-ink"
                    />
                  )}
                </div>
                <div>
                  <label htmlFor="cfg-staffcap" className="block text-xs font-medium text-ink-muted mb-1.5">Staff Discount Cap (%)</label>
                  <input
                    id="cfg-staffcap"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={50}
                    value={draft.staffMaxDiscountPercent}
                    onChange={(e) => setDraft({ ...draft, staffMaxDiscountPercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })}
                    className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono tabular-nums text-ink"
                  />
                </div>
              </div>

              <div className="border-t border-hairline pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.happyHourEnabled}
                      onChange={(e) => setDraft({ ...draft, happyHourEnabled: e.target.checked })}
                    />
                    Happy Hour Discount
                  </label>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input type="time" value={draft.happyHourStart} onChange={(e) => setDraft({ ...draft, happyHourStart: e.target.value })} className="rounded-[10px] border border-hairline bg-surface-subtle px-2 py-1 font-mono text-ink" />
                    <span className="text-ink-subtle">to</span>
                    <input type="time" value={draft.happyHourEnd} onChange={(e) => setDraft({ ...draft, happyHourEnd: e.target.value })} className="rounded-[10px] border border-hairline bg-surface-subtle px-2 py-1 font-mono text-ink" />
                    <input type="number" inputMode="numeric" min={0} max={60} value={draft.happyHourDiscountPercent} onChange={(e) => setDraft({ ...draft, happyHourDiscountPercent: Number(e.target.value) || 0 })} className="w-16 rounded-[10px] border border-hairline bg-surface-subtle px-2 py-1 font-mono tabular-nums text-ink" />
                    <span className="text-ink-subtle">%</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.peakEnabled}
                      onChange={(e) => setDraft({ ...draft, peakEnabled: e.target.checked })}
                    />
                    Peak Hour Multiplier
                  </label>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input type="time" value={draft.peakStart} onChange={(e) => setDraft({ ...draft, peakStart: e.target.value })} className="rounded-[10px] border border-hairline bg-surface-subtle px-2 py-1 font-mono text-ink" />
                    <span className="text-ink-subtle">to</span>
                    <input type="time" value={draft.peakEnd} onChange={(e) => setDraft({ ...draft, peakEnd: e.target.value })} className="rounded-[10px] border border-hairline bg-surface-subtle px-2 py-1 font-mono text-ink" />
                    <input type="number" step="0.05" min={1} max={2} value={draft.peakMultiplier} onChange={(e) => setDraft({ ...draft, peakMultiplier: Number(e.target.value) || 1 })} className="w-16 rounded-[10px] border border-hairline bg-surface-subtle px-2 py-1 font-mono tabular-nums text-ink" />
                    <span className="text-ink-subtle">×</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'security' && (
            <div className="space-y-5">
              {draft.ownerPinIsDefault && (
                <p className="text-xs badge-paused rounded-[12px] px-3.5 py-2.5 font-medium">
                  Default demo PIN (<span className="font-mono font-semibold">1234</span>) is active. Set your own 4–6 digit PIN before opening live.
                </p>
              )}

              {/* Counter Guard & Auto-Lock */}
              <div className="glass-well rounded-[16px] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Counter Guard Auto-Lock</h3>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Locks controls after inactivity while keeping live timers and ₹ bills visible.
                    </p>
                  </div>
                  <select
                    aria-label="Auto-lock timer"
                    value={draft.autoLockSeconds ?? 0}
                    onChange={(e) => setDraft({ ...draft, autoLockSeconds: Number(e.target.value) as AutoLockSeconds })}
                    className="rounded-full border border-hairline bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink"
                  >
                    <option value={0}>Manual only</option>
                    <option value={30}>Auto-lock after 30s</option>
                    <option value={60}>Auto-lock after 1m</option>
                    <option value={120}>Auto-lock after 2m</option>
                  </select>
                </div>
                <label className="flex items-center gap-2.5 text-xs font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.requirePinForTimerStop ?? true}
                    onChange={(e) => setDraft({ ...draft, requirePinForTimerStop: e.target.checked })}
                  />
                  Require Fingerprint / PIN before pausing, freezing, or cancelling running timers
                </label>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="press-tactile h-9 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                  >
                    Save Counter Guard Rules
                  </button>
                </div>
              </div>

              {/* WebAuthn Fingerprint / Face ID */}
              <div className="glass-well rounded-[16px] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Fingerprint className="w-4 h-4 text-ink mt-0.5 shrink-0" strokeWidth={1.8} />
                    <div>
                      <h3 className="text-sm font-semibold text-ink">Fingerprint / Face ID Unlock</h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {draft.biometricCredentialId
                          ? `Enrolled for ${draft.biometricLabel || 'this device'}. One-touch unlock active with PIN fallback.`
                          : bioSupport.supported
                            ? 'Use your device biometric sensor to unlock the counter and protected actions.'
                            : bioSupport.reason || 'Unavailable on this browser — numeric PIN fallback stays active.'}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bioBusy || !bioSupport.supported}
                    onClick={() => void handleEnrollBiometric()}
                    className="press-tactile h-10 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {bioBusy ? 'Enrolling…' : draft.biometricCredentialId ? 'Re-enroll Biometric' : 'Enroll Fingerprint / Face ID'}
                  </button>
                  {draft.biometricCredentialId && (
                    <button
                      type="button"
                      onClick={handleRemoveBiometric}
                      className="press-tactile h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Owner PIN Update */}
              <div className="space-y-3 pt-1">
                <p className="text-xs text-ink-muted">
                  Owner PIN is hashed locally with SHA-256. Always required as fallback and for receipt voids, rate edits, custom discounts above {draft.staffMaxDiscountPercent}%, exports/resets, and net ROI profit.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="pin-new" className="block text-xs font-medium text-ink-muted mb-1.5">New PIN (4–6 digits)</label>
                    <input
                      id="pin-new"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                      className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="pin-confirm" className="block text-xs font-medium text-ink-muted mb-1.5">Confirm PIN</label>
                    <input
                      id="pin-confirm"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                      className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm font-mono text-ink"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUpdatePin()}
                  className="press-tactile h-10 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                >
                  Update Owner PIN
                </button>
              </div>
              {pinMsg && <p className="text-xs text-ink-muted font-medium">{pinMsg}</p>}
            </div>
          )}

          {section === 'wizard' && (
            <div className="space-y-5">
              <div className="glass-well p-4 space-y-3">
                <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <Sparkles className="w-4 h-4" strokeWidth={1.6} />
                  Start a Fresh Blank Lounge
                </h3>
                <p className="text-xs text-ink-muted">
                  Replaces current data with your own lounge identity and initial station counts. Export a JSON backup first if you want to keep demo history.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Lounge name"
                    value={blankName}
                    onChange={(e) => setBlankName(e.target.value)}
                    className="rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
                  />
                  <input
                    type="text"
                    placeholder="City / Address"
                    value={blankCity}
                    onChange={(e) => setBlankCity(e.target.value)}
                    className="rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2.5 text-sm text-ink"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <label className="space-y-1 text-ink-muted">
                    <span>PS5</span>
                    <input type="number" inputMode="numeric" min={0} max={20} value={ps5Count} onChange={(e) => setPs5Count(Number(e.target.value) || 0)} className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink" />
                  </label>
                  <label className="space-y-1 text-ink-muted">
                    <span>PCs</span>
                    <input type="number" inputMode="numeric" min={0} max={30} value={pcCount} onChange={(e) => setPcCount(Number(e.target.value) || 0)} className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink" />
                  </label>
                  <label className="space-y-1 text-ink-muted">
                    <span>Pool</span>
                    <input type="number" inputMode="numeric" min={0} max={10} value={poolCount} onChange={(e) => setPoolCount(Number(e.target.value) || 0)} className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3 py-2 font-mono tabular-nums text-ink" />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const run = () => {
                      onStartBlankLounge({
                        loungeName: blankName.trim() || 'My Game Lounge',
                        cityAddress: blankCity.trim(),
                        currency: draft.currency,
                        ps5Count,
                        pcCount,
                        poolCount,
                      });
                      onClose();
                    };
                    if (!isOwnerMode) onRequireOwner('Launch fresh blank lounge (replaces current data)', run);
                    else run();
                  }}
                  className="press-tactile h-10 px-4 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold cursor-pointer"
                >
                  Launch Blank Lounge
                </button>
              </div>

              <div className="glass-well p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <RotateCcw className="w-4 h-4" strokeWidth={1.6} />
                  Load Sample Demo (Optional Preview)
                </h3>
                <p className="text-xs text-ink-muted">
                  Only use this if you want to preview JUST×OG with sample stations, controllers, snacks, players, and 7-day sales. Fresh installs always start at 0.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const run = () => {
                        onResetDemo();
                        onClose();
                      };
                      if (!isOwnerMode) onRequireOwner('Load Sample Demo (replaces current data)', run);
                      else run();
                    }}
                    className="press-tactile h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-semibold text-ink hover:border-hairline-strong cursor-pointer"
                  >
                    Load Sample Demo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const run = () => {
                        onStartBlankLounge({
                          loungeName: draft.loungeName || 'My Gaming Lounge',
                          cityAddress: draft.cityAddress || '',
                          currency: draft.currency,
                          ps5Count: 0,
                          pcCount: 0,
                          poolCount: 0,
                        });
                        onClose();
                      };
                      if (!isOwnerMode) onRequireOwner('Reset / Start Fresh at 0 (clears all data)', run);
                      else run();
                    }}
                    className="press-tactile h-10 px-4 rounded-full badge-danger text-xs font-semibold cursor-pointer"
                  >
                    Reset / Start Fresh
                  </button>
                </div>
              </div>
            </div>
          )}

          {section !== 'wizard' && section !== 'security' && (
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-hairline">
              <button
                type="button"
                onClick={onClose}
                className="press-tactile h-11 sm:h-10 px-4 rounded-full border border-hairline bg-surface-subtle text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="press-tactile h-11 sm:h-10 px-5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] text-xs font-semibold hover:opacity-92 cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
