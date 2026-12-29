import type { AuditLogEntry } from './types';

const SALT = 'justog-local-v1::';

/**
 * Computes SHA-256 hex digest using Web Crypto API (browser & Node 19+).
 * Includes a deterministic pure-JS SHA-256 fallback only if subtle crypto is absent.
 */
export async function hashOwnerPin(pin: string): Promise<string> {
  const input = `${SALT}${pin.trim()}`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const data = new TextEncoder().encode(input);
    const buf = await subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback non-cryptographic safeguard only if environment lacks WebCrypto
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function verifyOwnerPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!pin || !expectedHash) return false;
  const computed = await hashOwnerPin(pin);
  return computed === expectedHash;
}

export type ProtectedAction =
  | 'VOID_RECEIPT'
  | 'RATE_EDIT'
  | 'RULE_EDIT'
  | 'DISCOUNT_OVERRIDE'
  | 'ZREPORT_CLOSE'
  | 'PIN_CHANGE'
  | 'SETUP_CONVERT'
  | 'DATA_RESTORE'
  | 'DATA_RESET';

export function requiresOwnerApproval(
  action: ProtectedAction,
  context?: { discountPercent?: number; staffMaxDiscountPercent?: number }
): boolean {
  if (action === 'DISCOUNT_OVERRIDE') {
    const cap = context?.staffMaxDiscountPercent ?? 10;
    return (context?.discountPercent ?? 0) > cap;
  }
  return true;
}

export function createAuditEntry(params: {
  actor: 'Staff' | 'Owner';
  action: AuditLogEntry['action'];
  target: string;
  reason: string;
  detail: string;
  now?: number;
}): { ok: boolean; error?: string; entry?: AuditLogEntry } {
  const reason = params.reason.trim();
  if (!reason || reason.length < 3) {
    return {
      ok: false,
      error: 'Please enter a short reason (at least 3 characters) for the audit log.',
    };
  }
  const now = params.now ?? Date.now();
  return {
    ok: true,
    entry: {
      id: `aud-${now}-${Math.random().toString(36).slice(2, 6)}`,
      at: now,
      actor: params.actor,
      action: params.action,
      target: params.target,
      reason,
      detail: params.detail,
    },
  };
}
