import { describe, expect, it } from 'vitest';
import { allVerbs, verbsById } from '@/data/verbs';
import type { UserProfile } from '@/types';
import { DAY, MINUTE } from './constants';
import { isFormCorrect } from './grading';
import {
  applyAnswer, createDefaultProfile, recordBossActivity, recordBossScore, skipAnswer,
} from './profile';
import { createSession, dailyPlan, submitAnswer } from './session';
import { createProgress, reviewVerb } from './srs';
import { loadProfile, saveProfile, updateProfile, type StorageBackend } from './storage';

const now = new Date(2026, 8, 8, 12).getTime();
const choose = verbsById['to-choose'];
const go = verbsById['to-go'];
const come = verbsById['to-come'];
const verbs = [choose, come, go];

describe('saisie', () => {
  it('réserve « to » à la base et refuse les apostrophes internes sur tout le manuel', () => {
    for (const verb of allVerbs) {
      expect(isFormCorrect(verb, 'base', '  TO   ' + verb.base)).toBe(true);
      for (const key of ['preterite', 'pastParticiple'] as const) {
        const word = verb[key].split(' / ')[0];
        expect(isFormCorrect(verb, key, ' ' + word.toUpperCase() + ' ')).toBe(true);
        expect(isFormCorrect(verb, key, 'to ' + word)).toBe(false);
        expect(isFormCorrect(verb, key, word[0] + '’' + word.slice(1))).toBe(false);
      }
    }
  });

  it('ignore les tentatives incomplètes, y compris avec des espaces en mode expert', () => {
    const s = createSession('training', verbs, { prompted: 'all' });
    expect(submitAnswer(s, {}).session).toBe(s);
    expect(submitAnswer(s, { base: '   ', preterite: 'chose', pastParticiple: 'chosen' }).session).toBe(s);
  });

  it('termine une séance passée sans bonus ni réponse fictive', () => {
    const s = createSession('training', [choose]);
    const { session, graded } = submitAnswer(s, null);
    expect(graded.forms[0].expected).toBe('chose');
    expect(session).toMatchObject({ perfect: false, finished: true, skippedCount: 1, answeredCount: 0 });
  });

  it('sépare les questions passées de la flamme, des XP et de Marathonien', () => {
    let p = createDefaultProfile(now);
    for (let i = 0; i < 100; i++) p = skipAnswer(p, choose, now);
    expect(p.stats).toMatchObject({ totalAnswers: 0, totalSkipped: 100 });
    expect(p.badges.marathonien).toBeNull();
    expect(p.streak.current).toBe(0);
    expect(p.xp).toBe(0);
    expect(p.progress[choose.id]).toMatchObject({ nextReview: now + MINUTE, totalAttempts: 0 });
  });
});

describe('révision du jour', () => {
  it('présente les rappels les plus anciens avant les nouveautés, sans les autres lots', () => {
    const p = { ...createProgress(go.id), status: 'learning' as const, nextReview: now };
    const progress = {
      [go.id]: p,
      [come.id]: { ...p, verbId: come.id, nextReview: now - DAY },
      'to-be': { ...p, verbId: 'to-be', nextReview: now - DAY },
    };
    const s = createSession('daily', verbs, { progress, now });
    expect(s.queue.map((q) => q.verb)).toEqual([come, go, choose]);
    expect(createSession('daily', verbs, { progress, now, size: 1 }).totalUnique).toBe(1);
  });

  it('ne complète pas avec les verbes en avance et connaît le prochain rappel', () => {
    const p = applyAnswer(createDefaultProfile(now), choose, true, verbs, now);
    const s = createSession('daily', verbs, { progress: p.progress, now });
    expect(s.queue.map((q) => q.verb)).toEqual([come, go]);
    expect(dailyPlan(verbs, p.progress, now).nextReview).toBe(now + 10 * MINUTE);
    expect(createSession('daily', [choose], { progress: p.progress, now })).toMatchObject({
      perfect: false, finished: true, totalUnique: 0,
    });
    expect(dailyPlan(verbs, p.progress, now + 10 * MINUTE).due).toEqual([choose]);
  });

  it('une erreur en révision du jour ne boucle pas dans la séance', () => {
    const s = createSession('daily', [choose], { now });
    const result = submitAnswer(s, { preterite: 'to chose', pastParticiple: 'chosen' });
    expect(result.session).toMatchObject({ finished: true, perfect: false, answeredCount: 1 });
  });

  it('une réussite anticipée compte sans accélérer la maîtrise ni repousser le rappel', () => {
    let p = createProgress(choose.id);
    for (let i = 0; i < 3; i++) p = reviewVerb(p, true, now + i * MINUTE);
    expect(p).toMatchObject({
      status: 'learning', box: 1, correctStreak: 1, nextReview: now + 10 * MINUTE, totalCorrect: 3,
    });
    p = reviewVerb(p, true, p.nextReview);
    p = reviewVerb(p, true, p.nextReview);
    expect(p.status).toBe('mastered');
  });
});

describe('Boss Rush', () => {
  it('ne récompense pas trois parties sans saisie', () => {
    let p = createDefaultProfile(now);
    for (let i = 0; i < 3; i++) p = recordBossScore(p, 0, 0, verbs, now + i * DAY);
    expect(p.streak.current).toBe(0);
    expect(p.badges.perseverant).toBeNull();
  });

  it('valide une activité dès la première vraie tentative, même si le score reste nul', () => {
    const p = recordBossActivity(createDefaultProfile(now), verbs, now);
    expect(recordBossScore(p, 0, 0, verbs, now).streak.current).toBe(1);
  });

  it('distingue record et série et ne régresse jamais', () => {
    let p = recordBossScore(createDefaultProfile(now), 10, 5, verbs, now);
    expect(p.badges.flash).toBeNull();
    p = recordBossScore(p, 2, 2, verbs, now);
    expect(p.stats).toMatchObject({ bestBossScore: 10, bestBossCombo: 5 });
    p = recordBossScore(p, 10, 10, verbs, now);
    expect(p.badges.flash).toBe(now);
  });
});

function storage(): StorageBackend {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_, v) => { value = v; }, removeItem: () => { value = null; } };
}

describe('anciens profils et onglets', () => {
  it('garde les données 1.0.0, les badges acquis et le détail des verbes hors leçon', () => {
    const store = storage();
    const p = applyAnswer(createDefaultProfile(now), go, true, verbs, now);
    const legacy = { ...p, xp: 210, settings: { ...p.settings, sound: false },
      stats: { totalAnswers: 31, totalCorrect: 19, bestBossScore: 16 },
      badges: { ...p.badges, flash: now - DAY } };
    store.setItem('vi.profile', JSON.stringify(legacy));
    const result = loadProfile(store);
    expect(result).toMatchObject(legacy);
    expect(result.stats.bestBossCombo).toBe(0);
    expect(result.stats.totalSkipped).toBe(0);
    saveProfile(result, store);
    expect(loadProfile(store)).toEqual(result);
  });

  it('un réglage depuis un autre onglet conserve le travail et le record', async () => {
    const store = storage();
    const p = recordBossScore(applyAnswer(createDefaultProfile(now), go, true, verbs, now), 10, 10, verbs, now);
    saveProfile(p, store);
    await new Promise<UserProfile>((resolve) => updateProfile((latest) => ({
      ...latest, settings: { ...latest.settings, guessInfinitive: true },
    }), resolve, store));
    expect(loadProfile(store)).toEqual({ ...p, settings: { ...p.settings, guessInfinitive: true } });
  });
});
