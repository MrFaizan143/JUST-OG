import React, { useState, useEffect, useRef } from 'react';
import { Lock, X, ShieldCheck, Fingerprint } from 'lucide-react';
import { verifyOwnerPin } from '../domain/ownerAuth';
import { checkBiometricSupport, verifyBiometricLock } from '../domain/webauthn';

interface PinGateModalProps {
  open: boolean;
  title?: string;
  description?: string;
  ownerPinHash: string;
  isDefaultPin: boolean;
  biometricCredentialId?: string | null;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  onClose: () => void;
  onVerified: (reason: string) => void;
}

export const PinGateModal: React.FC<PinGateModalProps> = ({
  open,
  title = 'Owner PIN required',
  description = 'Verify with Fingerprint / Face ID or Owner PIN to continue.',
  ownerPinHash,
  isDefaultPin,
  biometricCredentialId = null,
  requireReason = false,
  reasonPlaceholder = 'Reason recorded in immutable Audit Log',
  onClose,
  onVerified,
}) => {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPin('');
    setReason('');
    setError('');
    setChecking(false);
    let alive = true;
    if (biometricCredentialId) {
      checkBiometricSupport().then((info) => {
        if (alive) setBioReady(info.supported);
      });
    } else {
      setBioReady(false);
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, biometricCredentialId]);

  if (!open) return null;

  const handleBiometricVerify = async () => {
    if (!biometricCredentialId || checking) return;
    setError('');
    if (requireReason && reason.trim().length < 3) {
      setError('Enter a clear reason (at least 3 characters) before unlocking.');
      return;
    }
    setChecking(true);
    try {
      const res = await verifyBiometricLock(biometricCredentialId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onVerified(reason.trim());
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (requireReason && reason.trim().length < 3) {
      setError('Enter a clear reason (at least 3 characters) for the audit log.');
      return;
    }

    setChecking(true);
    try {
      const ok = await verifyOwnerPin(pin, ownerPinHash);
      if (!ok) {
        setError('Incorrect Owner PIN. Try again.');
        return;
      }
      onVerified(reason.trim());
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/38 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-enter glass-sheet w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] p-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-5 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-9 h-1 rounded-full bg-ink/15 mx-auto mb-3" aria-hidden="true" />

        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full glass-well flex items-center justify-center text-ink shrink-0">
              <Lock className="w-4 h-4" strokeWidth={1.7} />
            </div>
            <div>
              <h2 id="pin-modal-title" className="text-lg font-semibold text-ink">
                {title}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN dialog"
            className="press-tactile w-9 h-9 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.7} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {requireReason && (
            <div>
              <label htmlFor="audit-reason-input" className="block text-xs font-medium text-ink-muted mb-1.5">
                Override Reason (Required)
              </label>
              <input
                id="audit-reason-input"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-hairline-strong"
              />
            </div>
          )}

          {bioReady && biometricCredentialId && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleBiometricVerify()}
              className="press-tactile w-full h-11 rounded-full border border-hairline bg-surface-subtle text-ink text-xs font-semibold flex items-center justify-center gap-2 hover:border-hairline-strong cursor-pointer disabled:opacity-50"
            >
              <Fingerprint className="w-4 h-4" strokeWidth={1.8} />
              <span>Use Fingerprint / Face ID</span>
            </button>
          )}

          <div>
            <label htmlFor="owner-pin-input" className="block text-xs font-medium text-ink-muted mb-1.5">
              Owner PIN
            </label>
            <input
              ref={inputRef}
              id="owner-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 4–6 digit PIN"
              className="w-full rounded-[12px] border border-hairline bg-surface-subtle px-3.5 py-2.5 text-sm font-mono tabular-nums tracking-[0.25em] text-ink placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-hairline-strong"
            />
            {isDefaultPin && (
              <p className="text-xs text-ink-subtle mt-2 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                Demo default PIN is <span className="font-mono font-semibold text-ink">1234</span>. Change it in Settings → Security.
              </p>
            )}
          </div>

          {error && (
            <p className="text-xs badge-danger rounded-[12px] px-3 py-2 font-medium" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="press-tactile h-11 px-4 text-xs font-medium rounded-full border border-hairline bg-surface-subtle text-ink-muted hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking || !pin}
              className="press-tactile flex-1 h-11 px-5 text-xs font-semibold rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#141518] hover:opacity-92 disabled:opacity-40 cursor-pointer"
            >
              {checking ? 'Verifying…' : 'Confirm with PIN'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
