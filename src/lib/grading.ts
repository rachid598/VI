import type { FormAnswer, FormKey, GradedAnswer, GradedForm, Question, Verb } from '@/types';

/**
 * Normalise une saisie pour la comparaison :
 * La particule « to » est facultative à l'infinitif uniquement.
 * Une apostrophe à l'intérieur d'un mot reste une erreur d'orthographe.
 */
export function normalize(input: string, form: FormKey = 'base'): string {
  const value = input.toLowerCase().trim().replace(/\s+/g, ' ');
  return form === 'base' ? value.replace(/^to /, '') : value;
}

/** Réponse canonique d'une forme (ex. "was / were" pour le prétérit de be). */
export function canonicalForm(verb: Verb, form: FormKey): string {
  if (form === 'base') return verb.base;
  return form === 'preterite' ? verb.preterite : verb.pastParticiple;
}

/**
 * Ensemble des réponses acceptées pour une forme : variantes explicites
 * (`verb.accepted`) + formes séparées par « / » ou « , » dans la canonique.
 */
export function acceptedAnswers(verb: Verb, form: FormKey): string[] {
  const canonical = canonicalForm(verb, form);
  const explicit = form === 'base' ? [] : (verb.accepted?.[form] ?? []);
  const derived = canonical
    .split(/[/,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const all = [...explicit, ...derived, canonical].map((s) => normalize(s, form));
  return Array.from(new Set(all));
}

/** Une saisie est-elle correcte pour cette forme ? */
export function isFormCorrect(verb: Verb, form: FormKey, given: string): boolean {
  return acceptedAnswers(verb, form).includes(normalize(given, form));
}

function gradeForm(verb: Verb, form: FormKey, given: string): GradedForm {
  return {
    form,
    given,
    expected: canonicalForm(verb, form),
    correct: isFormCorrect(verb, form, given),
  };
}

/** Formes à saisir selon la consigne. */
export function formsForPrompt(prompted: Question['prompted']): FormKey[] {
  if (prompted === 'all') return ['base', 'preterite', 'pastParticiple'];
  if (prompted === 'both') return ['preterite', 'pastParticiple'];
  return [prompted];
}

/** Corrige une réponse en fonction de la/des forme(s) demandée(s). */
export function gradeAnswer(question: Question, answer: FormAnswer): GradedAnswer {
  const { verb, prompted } = question;
  const forms = formsForPrompt(prompted).map((form) => gradeForm(verb, form, answer[form] ?? ''));
  return {
    verbId: verb.id,
    correct: forms.length > 0 && forms.every((f) => f.correct),
    forms,
  };
}
