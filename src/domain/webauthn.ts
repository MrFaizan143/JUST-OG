/**
 * Local platform WebAuthn helper (Fingerprint / Face ID / Windows Hello).
 * Works strictly client-side on HTTPS or localhost without any backend server.
 */

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): Uint8Array<ArrayBuffer> {
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function randomChallenge(len = 32): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(len));
  globalThis.crypto.getRandomValues(buf);
  return buf;
}

export interface BiometricSupportInfo {
  supported: boolean;
  reason?: string;
}

export async function checkBiometricSupport(): Promise<BiometricSupportInfo> {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Browser environment unavailable.' };
  }
  if (!window.isSecureContext) {
    return { supported: false, reason: 'Biometrics require HTTPS or localhost.' };
  }
  if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) {
    return { supported: false, reason: 'WebAuthn is not supported on this browser.' };
  }
  try {
    const avail = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!avail) {
      return {
        supported: false,
        reason: 'No built-in fingerprint or Face ID sensor detected on this device.',
      };
    }
    return { supported: true };
  } catch {
    return { supported: false, reason: 'Could not query device biometric sensor.' };
  }
}

export async function enrollBiometricLock(label = 'Owner Device'): Promise<
  { ok: true; credentialId: string; label: string } | { ok: false; error: string }
> {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    return { ok: false, error: support.reason ?? 'Biometrics unavailable on this device.' };
  }

  try {
    const rpId = window.location.hostname || undefined;
    const userId = randomChallenge(16);
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(32),
        rp: {
          name: 'JUST×OG Lounge OS',
          ...(rpId && rpId !== 'localhost' ? { id: rpId } : {}),
        },
        user: {
          id: userId,
          name: 'owner@justog.local',
          displayName: label.trim() || 'Lounge Owner',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Enrollment cancelled.' };
    }
    return {
      ok: true,
      credentialId: toBase64Url(credential.rawId),
      label: label.trim() || 'Owner Device',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Biometric enrollment failed.';
    if (/cancel|abort|notallowed/i.test(msg)) {
      return { ok: false, error: 'Biometric prompt was cancelled or timed out.' };
    }
    return { ok: false, error: 'Could not enroll fingerprint/Face ID. Use PIN fallback.' };
  }
}

export async function verifyBiometricLock(credentialId: string): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!credentialId) {
    return { ok: false, error: 'No biometric credential enrolled yet.' };
  }
  const support = await checkBiometricSupport();
  if (!support.supported) {
    return { ok: false, error: support.reason ?? 'Biometrics unavailable.' };
  }

  try {
    const rpId = window.location.hostname || undefined;
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(32),
        ...(rpId && rpId !== 'localhost' ? { rpId } : {}),
        allowCredentials: [
          {
            type: 'public-key',
            id: fromBase64Url(credentialId),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 45_000,
      },
    });
    if (!assertion) {
      return { ok: false, error: 'Biometric verification cancelled.' };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/cancel|abort|notallowed/i.test(msg)) {
      return { ok: false, error: 'Verification cancelled. Use Owner PIN instead.' };
    }
    return { ok: false, error: 'Biometric check failed. Use Owner PIN instead.' };
  }
}
