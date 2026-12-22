import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { UserProfile, UserSettings, Verb } from '@/types';
import { activeVerbs } from '@/data/curriculum';
import {
  applyAnswer,
  skipAnswer,
  recordBossActivity,
  completeSession as completeSessionFn,
  createDefaultProfile,
  decayStreak,
  recordBossScore as recordBossScoreFn,
} from '@/lib/profile';
import { isTemporary, loadProfile, STORAGE_KEY, updateProfile } from '@/lib/storage';

function readCurrent(loaded: UserProfile = loadProfile()): UserProfile {
  const streak = decayStreak(loaded.streak, Date.now());
  return streak === loaded.streak ? loaded : { ...loaded, streak };
}

interface ProfileContextValue {
  profile: UserProfile;
  answer: (verb: Verb, correct: boolean | null) => void;
  startBossActivity: () => void;
  completeSession: (perfect: boolean) => void;
  recordBossScore: (score: number, bestCombo: number) => void;
  updateSettings: (settings: Partial<UserSettings>) => void;
  reset: () => void;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile>(() => readCurrent());

  // Une lecture ne déclenche jamais de réécriture, même au réveil d'un onglet.
  useEffect(() => {
    function refresh() {
      setProfile(readCurrent());
    }
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) refresh();
    }
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const answer = useCallback((verb: Verb, correct: boolean | null) => {
    const now = Date.now();
    updateProfile((latest) => correct == null
      ? skipAnswer(latest, verb, now)
      : applyAnswer(latest, verb, correct, activeVerbs, now), setProfile);
  }, []);

  const completeSession = useCallback((perfect: boolean) => {
    if (perfect) updateProfile((p) => completeSessionFn(p, true, activeVerbs, Date.now()), setProfile);
  }, []);

  const startBossActivity = useCallback(() => {
    const now = Date.now();
    updateProfile((p) => recordBossActivity(p, activeVerbs, now), setProfile);
  }, []);

  const recordBossScore = useCallback((score: number, bestCombo: number) => {
    if (score > 0) {
      updateProfile((p) => recordBossScoreFn(p, score, bestCombo, activeVerbs, Date.now()), setProfile);
    }
  }, []);

  const updateSettings = useCallback((settings: Partial<UserSettings>) => {
    updateProfile((p) => ({ ...readCurrent(p), settings: { ...p.settings, ...settings } }), setProfile);
  }, []);

  const reset = useCallback(() => {
    updateProfile(() => createDefaultProfile(), setProfile);
  }, []);

  const value = useMemo<ProfileContextValue>(
    () => ({ profile, answer, completeSession, startBossActivity, recordBossScore, updateSettings, reset }),
    [profile, answer, completeSession, startBossActivity, recordBossScore, updateSettings, reset],
  );

  return (
    <ProfileContext.Provider value={value}>
      {isTemporary() && (
        <p role="alert" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
          Stockage indisponible. Les nouveaux progrès seront perdus à la fermeture de cet onglet.
        </p>
      )}
      {children}
    </ProfileContext.Provider>
  );
}

/** Hook d'accès au profil et aux actions. */
export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile doit être utilisé à l’intérieur de <ProfileProvider>.');
  return ctx;
}
