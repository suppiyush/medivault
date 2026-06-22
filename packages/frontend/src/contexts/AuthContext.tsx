import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  generateKeyPair, exportPublicKey, deriveKEK, wrapPrivateKey, unwrapPrivateKey,
  generateRecoveryCode, deriveRecoveryKEK, bufToB64, b64ToBuf,
} from '../crypto/crypto';
import { api } from '../api/client';
import type { AuthResponse } from '../api/client';

interface AuthUser {
  id: string;
  email: string;
}

interface AuthProfile {
  id: string;
  name: string;
  dob?: string;
  publicKey: CryptoKey;
  publicKeyB64: string;
}

interface AuthState {
  user: AuthUser | null;
  profile: AuthProfile | null;
  privateKey: CryptoKey | null;
}

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  register: (opts: RegisterOpts) => Promise<string>;
  logout: () => void;
  isAuthenticated: boolean;
  /** True while restoring the session (and silently re-deriving the key) on first load. */
  initializing: boolean;
}

interface RegisterOpts {
  email: string;
  password: string;
  name: string;
  dob?: string;
  height?: number;
  weight?: number;
  conditions?: string[];
}

/** Wrapped private-key material persisted to sessionStorage so the key can be
 *  re-derived after a page refresh. */
interface KeyMaterial {
  encryptedPrivateKey: string;
  privateKeyIV: string;
  keySalt: string;
}

const USER_KEY = 'mv_user';
const KEYMAT_KEY = 'mv_keymat';
const PW_KEY = 'mv_pw';

const AuthContext = createContext<AuthContextValue | null>(null);

async function importPublicKeyB64(b64: string): Promise<CryptoKey> {
  return window.crypto.subtle.importKey(
    'spki',
    b64ToBuf(b64),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['wrapKey'],
  );
}

async function derivePrivateKey(keymat: KeyMaterial, password: string): Promise<CryptoKey> {
  const salt = new Uint8Array(b64ToBuf(keymat.keySalt));
  const kek = await deriveKEK(password, salt);
  return unwrapPrivateKey(
    b64ToBuf(keymat.encryptedPrivateKey),
    new Uint8Array(b64ToBuf(keymat.privateKeyIV)),
    kek,
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    profile: null,
    privateKey: null,
  });
  const [initializing, setInitializing] = useState(true);

  // On refresh: restore the session AND silently re-derive the private key from
  // the password saved in sessionStorage — so the user is never prompted again.
  useEffect(() => {
    const saved = sessionStorage.getItem(USER_KEY);
    if (!saved) { setInitializing(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const parsed = JSON.parse(saved) as {
          user: AuthUser; profileId: string; profileName: string;
          profileDob?: string; publicKeyB64: string;
        };
        const publicKey = await importPublicKeyB64(parsed.publicKeyB64);

        let privateKey: CryptoKey | null = null;
        try {
          const rawKeymat = sessionStorage.getItem(KEYMAT_KEY);
          const pw = sessionStorage.getItem(PW_KEY);
          if (rawKeymat && pw) {
            privateKey = await derivePrivateKey(JSON.parse(rawKeymat) as KeyMaterial, pw);
          }
        } catch { /* silent — page still works for non-crypto actions */ }

        if (cancelled) return;
        setState({
          user: parsed.user,
          profile: {
            id: parsed.profileId,
            name: parsed.profileName,
            dob: parsed.profileDob,
            publicKey,
            publicKeyB64: parsed.publicKeyB64,
          },
          privateKey,
        });
      } catch { /* ignore corrupt storage */ }
      finally { if (!cancelled) setInitializing(false); }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleAuthResponse = useCallback(
    async (res: AuthResponse, privateKeyUnlocked: CryptoKey, password: string) => {
      api.setToken(res.token);

      const publicKey = await importPublicKeyB64(res.profile.publicKey);

      const profile: AuthProfile = {
        id: res.profile.id,
        name: res.profile.name,
        dob: res.profile.dob,
        publicKey,
        publicKeyB64: res.profile.publicKey,
      };

      sessionStorage.setItem(
        USER_KEY,
        JSON.stringify({
          user: res.user,
          profileId: res.profile.id,
          profileName: res.profile.name,
          profileDob: res.profile.dob,
          publicKeyB64: res.profile.publicKey,
        }),
      );

      if (res.profile.encryptedPrivateKey && res.profile.privateKeyIV && res.profile.keySalt) {
        sessionStorage.setItem(KEYMAT_KEY, JSON.stringify({
          encryptedPrivateKey: res.profile.encryptedPrivateKey,
          privateKeyIV: res.profile.privateKeyIV,
          keySalt: res.profile.keySalt,
        } satisfies KeyMaterial));
      }
      // Session-scoped password so the key can be silently re-derived on refresh.
      sessionStorage.setItem(PW_KEY, password);

      setState({ user: res.user, profile, privateKey: privateKeyUnlocked });
    },
    [],
  );

  const register = useCallback(async (opts: RegisterOpts): Promise<string> => {
    const salt = window.crypto.getRandomValues(new Uint8Array(32));
    const kek = await deriveKEK(opts.password, salt);
    const keyPair = await generateKeyPair();

    const { blob: encPrivKey, iv: privKeyIV } = await wrapPrivateKey(keyPair.privateKey, kek);
    const pubKeySpki = await exportPublicKey(keyPair.publicKey);

    const { code: recoveryCode } = generateRecoveryCode();
    const recoveryKEK = await deriveRecoveryKEK(recoveryCode);
    const { blob: recEncPrivKey, iv: recPrivKeyIV } = await wrapPrivateKey(keyPair.privateKey, recoveryKEK);

    const res = await api.auth.register({
      email: opts.email,
      password: opts.password,
      name: opts.name,
      dob: opts.dob,
      height: opts.height,
      weight: opts.weight,
      conditions: opts.conditions,
      publicKey: bufToB64(pubKeySpki),
      encryptedPrivateKey: bufToB64(encPrivKey),
      privateKeyIV: bufToB64(privKeyIV),
      keySalt: bufToB64(salt),
      recoveryEncryptedPrivateKey: bufToB64(recEncPrivKey),
      recoveryKeyIV: bufToB64(recPrivKeyIV),
    });

    sessionStorage.setItem(KEYMAT_KEY, JSON.stringify({
      encryptedPrivateKey: bufToB64(encPrivKey),
      privateKeyIV: bufToB64(privKeyIV),
      keySalt: bufToB64(salt),
    } satisfies KeyMaterial));

    // A fresh signup is always a first-time user — ensure the onboarding tour
    // shows even if this browser already saw it for another account.
    localStorage.removeItem('tourCompleted');

    await handleAuthResponse(res, keyPair.privateKey, opts.password);
    return recoveryCode;
  }, [handleAuthResponse]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.auth.login({ email, password });

    if (!res.profile.keySalt || !res.profile.encryptedPrivateKey || !res.profile.privateKeyIV) {
      throw new Error('Profile key data missing');
    }

    const privateKey = await derivePrivateKey({
      encryptedPrivateKey: res.profile.encryptedPrivateKey,
      privateKeyIV: res.profile.privateKeyIV,
      keySalt: res.profile.keySalt,
    }, password);

    await handleAuthResponse(res, privateKey, password);
  }, [handleAuthResponse]);

  const logout = useCallback(() => {
    api.clearToken();
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(KEYMAT_KEY);
    sessionStorage.removeItem(PW_KEY);
    setState({ user: null, profile: null, privateKey: null });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        login, register, logout,
        isAuthenticated: !!state.user,
        initializing,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
