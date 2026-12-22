import type {
  FormAnswer,
  GradedAnswer,
  PromptedForm,
  Question,
  TrainingSession,
  TrainingSource,
  Verb,
  VerbProgress,
} from '@/types';
import { formsForPrompt, gradeAnswer } from './grading';
import { isDue } from './srs';
import { SESSION_REQUEUE_GAP } from './constants';

/**
 * Moteur d'une session d'entraînement (couche transitoire, non persistée).
 * Fonctions PURES : chaque action renvoie une nouvelle session.
 */

interface CreateSessionOptions {
  now?: number;
  size?: number;
  prompted?: PromptedForm;
  progress?: Record<string, VerbProgress>;
  /** Ordre aléatoire (mode « révision mélangée ») plutôt que l'ordre du manuel. */
  shuffle?: boolean;
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}

/**
 * Sélectionne les verbes d'une session : ceux « dus » d'abord (répétition
 * espacée), puis les autres — dans l'ordre du manuel, ou mélangés si `random`.
 */
export function selectVerbs(
  verbs: Verb[],
  progress: Record<string, VerbProgress>,
  now: number,
  size: number,
  random = false,
): Verb[] {
  const order = (list: Verb[]) =>
    random
      ? shuffleArray(list)
      : list.slice().sort((a, b) => a.order - b.order);
  const due = order(verbs.filter((v) => isDue(progress[v.id], now)));
  const rest = order(verbs.filter((v) => !isDue(progress[v.id], now)));
  return [...due, ...rest].slice(0, size);
}

/** Les anciens rappels passent avant les nouveautés. */
export function dailyPlan(verbs: Verb[], progress: Record<string, VerbProgress>, now: number) {
  const due: Verb[] = [];
  const fresh: Verb[] = [];
  let nextReview: number | null = null;
  for (const verb of verbs) {
    const state = progress[verb.id];
    if (!state || state.status === 'new') fresh.push(verb);
    else if (isDue(state, now)) due.push(verb);
    else if (nextReview == null || state.nextReview < nextReview) nextReview = state.nextReview;
  }
  due.sort((a, b) => progress[a.id].nextReview - progress[b.id].nextReview || a.order - b.order);
  fresh.sort((a, b) => a.order - b.order);
  return { due, fresh, nextReview };
}

/** Crée une session à partir d'un lot de verbes. */
export function createSession(
  source: TrainingSource,
  verbs: Verb[],
  options: CreateSessionOptions = {},
): TrainingSession {
  const {
    now = Date.now(),
    size = verbs.length,
    prompted = 'both',
    progress = {},
    shuffle = false,
  } = options;
  let chosen: Verb[];
  if (source === 'daily') {
    const { due, fresh } = dailyPlan(verbs, progress, now);
    chosen = [...due, ...fresh].slice(0, size);
  } else {
    chosen = selectVerbs(verbs, progress, now, size, shuffle);
  }
  const queue: Question[] = chosen.map((verb) => ({ verb, prompted }));
  return {
    source,
    queue,
    position: 0,
    answeredCount: 0,
    skippedCount: 0,
    correctCount: 0,
    cleared: [],
    totalUnique: chosen.length,
    perfect: chosen.length > 0,
    finished: chosen.length === 0,
  };
}

/** Question courante (null si la session est terminée). */
export function currentQuestion(session: TrainingSession): Question | null {
  if (session.finished) return null;
  return session.queue[session.position] ?? null;
}

/**
 * Soumet une réponse à la question courante.
 * null = demande explicite de correction. Une saisie incomplète ne fait rien.
 * En révision du jour, chaque verbe passe une fois et le rappel suit son échéance.
 */
export function submitAnswer(
  session: TrainingSession,
  answer: FormAnswer | null,
): { session: TrainingSession; graded: GradedAnswer } {
  const question = currentQuestion(session);
  if (!question || (answer && formsForPrompt(question.prompted).some((key) => !answer[key]?.trim()))) {
    return { session, graded: { verbId: '', correct: false, forms: [] } };
  }

  const skipped = answer === null;
  const graded = { ...gradeAnswer(question, answer ?? {}), skipped };
  const queue = session.queue.slice();
  let perfect = session.perfect;
  let cleared = session.cleared;

  if (graded.correct) {
    // Verbe réussi : il compte pour la progression (une seule fois).
    if (!cleared.includes(question.verb.id)) cleared = [...cleared, question.verb.id];
  } else {
    // Verbe raté : réapparaît un peu plus loin et casse le « sans-faute ».
    perfect = false;
    if (!skipped && session.source !== 'daily') {
      const insertAt = Math.min(session.position + 1 + SESSION_REQUEUE_GAP, queue.length);
      queue.splice(insertAt, 0, question);
    }
  }

  return {
    session: {
      ...session,
      queue,
      position: session.position + 1,
      answeredCount: session.answeredCount + (skipped ? 0 : 1),
      skippedCount: session.skippedCount + (skipped ? 1 : 0),
      correctCount: session.correctCount + (graded.correct ? 1 : 0),
      cleared,
      perfect,
      finished: session.position + 1 >= queue.length,
    },
    graded,
  };
}
