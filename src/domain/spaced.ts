import { addDays } from './dates';
import type { Topic } from './types';

/** Revisões 1, 7 e 30 dias depois do estudo. */
export const INTERVALS = [1, 7, 30] as const;

export function newTopic(input: { id: string; title: string; subj: string; studied: string }, now: string): Topic {
  let due = addDays(input.studied, INTERVALS[0]);
  if (due < now) due = now; // registrou um estudo antigo: a primeira revisão é hoje
  return { ...input, stage: 0, due, log: [] };
}

/**
 * Marca uma revisão como feita.
 * A próxima data é contada a partir do estudo original. Se a revisão atrasou e essa data
 * já passou, conta a distância entre os intervalos a partir de hoje, para não empilhar revisões.
 */
export function completeReview(t: Topic, now: string): Topic {
  const stage = t.stage + 1;
  const log = [...t.log, now];
  if (stage >= INTERVALS.length) return { ...t, stage: INTERVALS.length, due: null, log };
  let due = addDays(t.studied, INTERVALS[stage]);
  if (due <= now) due = addDays(now, INTERVALS[stage] - INTERVALS[stage - 1]);
  return { ...t, stage, due, log };
}

/** Esqueceu o conteúdo: o ciclo recomeça com o estudo de hoje. */
export function forgotReview(t: Topic, now: string): Topic {
  return { ...t, stage: 0, studied: now, due: addDays(now, INTERVALS[0]), log: [...t.log, now] };
}
