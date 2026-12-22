import { Home, RotateCcw, Trophy } from 'lucide-react';
import { useDailyPlan } from '@/components/DailyReview';

interface SessionSummaryProps {
  perfect: boolean;
  correct: number;
  total: number;
  skipped: number;
  daily: boolean;
  xpGained: number;
  title: string;
  onReplay: () => void;
  onHome: () => void;
}

/** Écran de fin de session d'entraînement (récap + XP gagnée). */
export function SessionSummary({
  perfect,
  correct,
  total,
  skipped,
  daily,
  xpGained,
  title,
  onReplay,
  onHome,
}: SessionSummaryProps) {
  const plan = useDailyPlan();
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center px-6 py-10 text-center">
      <div className="anim-pop text-7xl">{perfect ? '🏆' : total ? '🎉' : '📖'}</div>
      <h1 className="mt-4 text-2xl font-black text-white">
        {perfect ? 'Sans faute !' : total ? 'Bien joué !' : 'Séance terminée'}
      </h1>
      <p className="mt-1 text-sm text-slate-400">{title}</p>

      <div className="mt-8 grid w-full grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
          <div className="text-2xl font-black text-white">{total ? accuracy + '%' : '—'}</div>
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Réussite</div>
        </div>
        <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
          <div className="text-2xl font-black text-white">
            {total ? correct + '/' + total : '—'}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Bonnes</div>
        </div>
        <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
          <div className="flex items-center justify-center gap-1 text-2xl font-black text-amber-300">
            <Trophy size={18} />+{xpGained}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">XP</div>
        </div>
      </div>

      {skipped > 0 && (
        <p className="mt-4 text-center text-sm text-amber-200">
          Questions passées hors score · {skipped}
        </p>
      )}
      {daily && (
        <p className="mt-4 text-center font-semibold text-emerald-200">
          {plan.count ? plan.details : plan.reminder}
        </p>
      )}

      <div className="mt-10 flex w-full flex-col gap-3">
        {(!daily || plan.count > 0) && (
          <button
            type="button"
            onClick={onReplay}
            className="flex items-center justify-center gap-2 rounded-2xl bg-brand-500 py-3.5 text-sm font-black text-white shadow-lg transition-transform active:scale-[0.98]"
          >
            <RotateCcw size={18} /> {daily ? 'Continuer la révision' : 'Rejouer'}
          </button>
        )}
        <button
          type="button"
          onClick={onHome}
          className="flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3.5 text-sm font-black text-white transition-transform active:scale-[0.98]"
        >
          <Home size={18} /> Accueil
        </button>
      </div>
    </div>
  );
}
