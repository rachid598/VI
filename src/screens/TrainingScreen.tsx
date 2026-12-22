import { useEffect, useRef, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import type { FormKey, GradedAnswer, TrainingSession, TrainingSource } from '@/types';
import { activeVerbs, expertPrompt } from '@/data/curriculum';
import { useProfile } from '@/store/profile';
import { useNav } from '@/store/navigation';
import { createSession, currentQuestion, submitAnswer } from '@/lib/session';
import { formsForPrompt } from '@/lib/grading';
import { canSpeak, speak } from '@/lib/speech';
import { ProgressBar } from '@/components/ProgressBar';
import { FormField, type FieldStatus } from '@/components/FormField';
import { FeedbackCard } from '@/components/FeedbackCard';
import { SessionSummary } from '@/screens/SessionSummary';

/** Nombre maximum de verbes dans une session (utile quand beaucoup de verbes sont ouverts). */
const SESSION_SIZE = 15;

// Pas d'exemple en filigrane : « ex. went / gone » révélait la réponse du verbe « go ».
const FIELD: Record<FormKey, { label: string }> = {
  base: { label: 'Infinitif' },
  preterite: { label: 'Prétérit (past simple)' },
  pastParticiple: { label: 'Participe passé' },
};

const emptyAnswers = (): Record<FormKey, string> => ({ base: '', preterite: '', pastParticiple: '' });

interface TrainingScreenProps {
  source: TrainingSource;
}

export function TrainingScreen({ source }: TrainingScreenProps) {
  const { profile, answer, completeSession } = useProfile();
  const { navigate } = useNav();

  const isRevision = source === 'revision';
  // Mode expert : n'afficher que le français, deviner les 3 formes.
  const prompted = profile.settings.guessInfinitive ? 'all' : 'both';
  const isDaily = source === 'daily';
  const title = isDaily ? 'Révision du jour' : isRevision ? 'Révision mélangée' : 'Entraînement';

  // Les élèves ne travaillent que sur les verbes ouverts (data/curriculum.ts).
  const buildSession = () =>
    createSession(source, activeVerbs, {
      prompted,
      progress: profile.progress,
      shuffle: isRevision,
      size: SESSION_SIZE,
    });

  const startXpRef = useRef(profile.xp);
  const finalizedRef = useRef(false);
  const nextSessionRef = useRef<TrainingSession | null>(null);
  const continueBtnRef = useRef<HTMLButtonElement>(null);

  const [session, setSession] = useState<TrainingSession>(buildSession);
  const [inputs, setInputs] = useState<Record<FormKey, string>>(emptyAnswers);
  const [graded, setGraded] = useState<GradedAnswer | null>(null);
  const [missing, setMissing] = useState(false);

  const question = currentQuestion(session);

  // À la fin : bonus « sans-faute » (uniquement pour l'entraînement, pas la révision).
  useEffect(() => {
    if (session.finished && !finalizedRef.current) {
      finalizedRef.current = true;
      if (source === 'training') completeSession(session.perfect);
    }
  }, [session.finished, session.perfect, source, completeSession]);

  // Quand la correction s'affiche, on met le focus sur « Continuer » (Entrée).
  useEffect(() => {
    if (graded) continueBtnRef.current?.focus();
  }, [graded]);

  function restart() {
    startXpRef.current = profile.xp;
    finalizedRef.current = false;
    nextSessionRef.current = null;
    setSession(buildSession());
    setGraded(null);
    setInputs(emptyAnswers());
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (graded) {
      const next = nextSessionRef.current;
      if (!next) return;
      setSession(next);
      setGraded(null);
      setInputs(emptyAnswers());
      nextSessionRef.current = null;
      return;
    }
    if (!question) return;
    const empty = formsForPrompt(question.prompted).findIndex((key) => !inputs[key].trim());
    if (empty >= 0) {
      setMissing(true);
      e.currentTarget.querySelectorAll('input')[empty]?.focus();
      return;
    }
    respond(false);
  }

  function respond(skip: boolean) {
    if (!question || graded || nextSessionRef.current) return;
    setMissing(false);
    const res = submitAnswer(session, skip ? null : inputs);
    nextSessionRef.current = res.session;
    setGraded(res.graded);
    answer(question.verb, skip ? null : res.graded.correct);
  }

  if (session.finished) {
    return (
      <SessionSummary
        perfect={session.perfect}
        correct={session.correctCount}
        total={session.answeredCount}
        skipped={session.skippedCount}
        daily={isDaily}
        xpGained={Math.max(0, profile.xp - startXpRef.current)}
        title={title}
        onReplay={restart}
        onHome={() => navigate({ name: 'home' })}
      />
    );
  }

  if (!question) return null;

  const { verb } = question;
  const askedForms = formsForPrompt(question.prompted);
  const guessBase = question.prompted === 'all';

  const statusFor = (form: FormKey): FieldStatus => {
    if (!graded) return 'idle';
    return graded.forms.find((f) => f.form === form)?.correct ? 'correct' : 'wrong';
  };
  const done = isDaily ? session.position : session.cleared.length + session.skippedCount;
  const progress = session.totalUnique > 0 ? (done / session.totalUnique) * 100 : 0;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-4 pb-8 pt-6">
      {/* En-tête : fermer + progression */}
      <div className="mb-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ name: 'home' })}
          aria-label="Quitter l'entraînement"
          className="rounded-full p-2 text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X size={22} />
        </button>
        <ProgressBar value={progress} />
        <span className="w-12 shrink-0 text-right text-xs font-black text-slate-400">
          {done}/{session.totalUnique}
        </span>
      </div>

      {isDaily && <h1 className="mb-2 text-center text-lg font-black">{title}</h1>}

      {/* Consigne */}
      <p className="mb-4 text-center text-sm font-semibold text-slate-400">
        {guessBase ? (
          <>
            Trouve l'<span className="text-brand-300">infinitif</span>, le{' '}
            <span className="text-brand-300">prétérit</span> et le{' '}
            <span className="text-brand-300">participe passé</span>.
          </>
        ) : (
          <>
            Écris le <span className="text-brand-300">prétérit</span> et le{' '}
            <span className="text-brand-300">participe passé</span>.
          </>
        )}
      </p>

      {/* Carte du verbe */}
      <div className="mb-6 rounded-3xl bg-white/5 p-6 text-center ring-1 ring-white/10">
        {guessBase ? (
          // Mode expert : seulement le français
          <>
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Verbe français
            </div>
            <div className="mt-1 text-3xl font-black text-brand-200">{expertPrompt(verb)}</div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-2">
              <span className="text-3xl font-black text-white">to {verb.base}</span>
              {profile.settings.sound && canSpeak() && (
                <button
                  type="button"
                  onClick={() => speak(verb.base)}
                  aria-label={`Écouter to ${verb.base}`}
                  className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Volume2 size={20} />
                </button>
              )}
            </div>
            {profile.settings.showPhonetics && verb.phonetics?.base && (
              <div className="mt-1 text-sm text-slate-400">{verb.phonetics.base}</div>
            )}
            <div className="mt-2 text-lg font-semibold text-brand-200">{verb.translation}</div>
          </>
        )}
      </div>

      {/* Formulaire : un champ par forme demandée */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        {askedForms.map((form, index) => (
          <FormField
            key={`${form}-${session.position}`}
            label={FIELD[form].label}
            value={inputs[form]}
            onChange={(value) => {
              setMissing(false);
              setInputs((prev) => ({ ...prev, [form]: value }));
            }}
            status={statusFor(form)}
            disabled={graded !== null}
            autoFocus={index === 0}
            last={index === askedForms.length - 1}
          />
        ))}

        {missing && (
          <p role="alert" className="text-center text-sm text-amber-200">
            Complète chaque forme ou choisis « Je ne sais pas ».
          </p>
        )}

        {graded && (
          <FeedbackCard
            verb={verb}
            graded={graded}
            showPhonetics={profile.settings.showPhonetics}
            sound={profile.settings.sound}
          />
        )}

        <button
          ref={continueBtnRef}
          type="submit"
          className="mt-2 rounded-2xl bg-brand-500 py-3.5 text-base font-black text-white shadow-lg transition-transform active:scale-[0.98]"
        >
          {graded ? 'Continuer' : 'Valider'}
        </button>
        {!graded && (
          <button type="button" onClick={() => respond(true)}
            className="rounded-xl py-2 text-sm font-bold text-brand-200 hover:bg-white/5">
            Je ne sais pas
          </button>
        )}
      </form>
    </div>
  );
}
