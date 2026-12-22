import { useEffect, useState } from 'react';
import { ArrowRight, CalendarCheck, CheckCircle2 } from 'lucide-react';
import { activeVerbs } from '@/data/curriculum';
import { dailyPlan } from '@/lib/session';
import { toDayKey } from '@/lib/profile';
import { useProfile } from '@/store/profile';

/** Réévaluer à l'échéance, même si l'accueil reste ouvert toute la journée. */
export function useDailyPlan() {
  const { profile } = useProfile();
  const [, refresh] = useState(0);
  const now = Date.now();
  const { due, fresh, nextReview } = dailyPlan(activeVerbs, profile.progress, now);
  useEffect(() => {
    const wake = () => refresh((n) => n + 1);
    // Un intervalle de 30 jours dépasse la capacité de setTimeout.
    const timer = nextReview == null ? undefined : window.setTimeout(
      wake, Math.min(86_400_000, Math.max(0, nextReview - Date.now())),
    );
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [nextReview, now]);
  const count = due.length + fresh.length;
  const details = [
    due.length && `${due.length} à revoir`,
    fresh.length && `${fresh.length} à découvrir`,
  ].filter(Boolean).join(' · ');
  let reminder = 'Aucun verbe ouvert pour le moment.';
  if (nextReview != null) {
    const date = new Date(nextReview);
    const day = toDayKey(date.getTime()) === toDayKey(now)
      ? ''
      : ' le ' + date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    reminder = nextReview - now < 60_000
      ? 'Prochain rappel dans moins d’une minute'
      : `Prochain rappel${day} à ${time}`;
  }
  return { count, details, reminder };
}

export function DailyReview({ onStart }: { onStart: () => void }) {
  const { count, details, reminder } = useDailyPlan();
  const Icon = count ? CalendarCheck : CheckCircle2;
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={!count}
      className="mb-5 flex w-full items-center gap-3 rounded-3xl bg-gradient-to-br from-brand-600 to-[#6935c7] p-5 text-left text-white shadow-xl ring-1 ring-white/15 enabled:active:scale-[0.98] disabled:from-emerald-900 disabled:to-teal-900"
    >
      <Icon aria-hidden size={28} className="shrink-0" />
      <span className="flex-1">
        <span className="block text-lg font-black">Révision du jour</span>
        <span className="block text-sm font-medium text-white/95" aria-live="polite">
          {count ? details : reminder}
        </span>
      </span>
      {count > 0 && <ArrowRight aria-hidden size={22} />}
    </button>
  );
}
