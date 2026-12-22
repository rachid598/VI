import type { UserProfile } from '@/types';
import { createDefaultProfile, SCHEMA_VERSION } from './profile';

/** Persistance du profil élève dans le LocalStorage (aucun backend). */

export const STORAGE_KEY = 'vi.profile';

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

// Si le stockage est bloqué ou plein, garder une copie pour cette page.
let temporary: UserProfile | undefined;

export function isTemporary(): boolean {
  return temporary !== undefined;
}

function readStorage(): StorageBackend | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Complète un profil chargé avec les valeurs par défaut manquantes
 * (nouveaux réglages, nouveaux badges…) sans perdre les données existantes.
 * Sert aussi de migration : le schéma est ramené à la version courante.
 */
function withDefaults(data: UserProfile): UserProfile {
  const def = createDefaultProfile(data.createdAt ?? Date.now());
  return {
    ...def,
    ...data,
    schemaVersion: SCHEMA_VERSION,
    streak: { ...def.streak, ...data.streak },
    stats: { ...def.stats, ...data.stats },
    settings: { ...def.settings, ...data.settings },
    badges: { ...def.badges, ...data.badges },
  };
}

/** Charge le profil (ou en crée un neuf si absent/corrompu). */
export function loadProfile(backend?: StorageBackend): UserProfile {
  if (!backend && temporary) return temporary;
  let raw: string | null;
  try {
    raw = (backend ?? readStorage())?.getItem(STORAGE_KEY) ?? null;
  } catch {
    // Une lecture interdite ne doit jamais provoquer l'écrasement du profil.
    return (temporary ??= createDefaultProfile());
  }
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return withDefaults(parsed);
    } catch {
      // Profil illisible.
    }
  }
  return createDefaultProfile();
}

export function saveProfile(profile: UserProfile, backend?: StorageBackend): void {
  if (!backend && temporary) {
    temporary = profile;
    return;
  }
  const store = backend ?? readStorage();
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(profile));
      return;
    } catch {
      // Quota dépassé : on conserve la dernière copie lisible.
    }
  }
  temporary = profile;
}

export function clearProfile(backend?: StorageBackend): void {
  (backend ?? readStorage())?.removeItem(STORAGE_KEY);
  if (!backend) temporary = undefined;
}

/**
 * Relire sous verrou, puis appliquer uniquement l'action locale. Les onglets
 * sans Web Locks gardent la relecture synchrone juste avant l'écriture.
 */
export function updateProfile(
  change: (latest: UserProfile) => UserProfile,
  publish: (result: UserProfile) => void,
  backend?: StorageBackend,
): void {
  const commit = () => {
    const next = change(loadProfile(backend));
    saveProfile(next, backend);
    publish(next);
  };
  // Un contexte privé peut interdire l'accès aux verrous ou au stockage.
  try {
    if (typeof navigator !== 'undefined' && navigator.locks) {
      let entered = false;
      void navigator.locks.request(STORAGE_KEY, () => {
        entered = true;
        commit();
      }).catch((error: unknown) => {
        if (entered) throw error;
        commit();
      });
      return;
    }
  } catch {
    // Même relecture si l'accès à navigator.locks est refusé.
  }
  commit();
}
