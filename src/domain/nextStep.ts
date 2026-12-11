import { diffDays, today as todayFn } from './dates';
import { EFFORT_LABEL, PRIORITY_LABEL, type Effort, type Energy, type Task, type Topic } from './types';

export interface Candidate {
  kind: 'task' | 'review';
  id: string;
  title: string;
  subj: string;
  firstStep?: string;
  reasons: string[];
  score: number;
}

/**
 * Quanto cada esforço "custa" para cada nível de energia. Menor é melhor.
 * Com energia baixa o app puxa tarefas leves; com energia alta, as pesadas.
 */
const EFFORT_COST: Record<Energy, Record<Effort, number>> = {
  baixa: { leve: 0, medio: 3, pesado: 6 },
  media: { medio: 0, leve: 1, pesado: 2 },
  alta: { pesado: 0, medio: 1, leve: 3 },
};

/** Ordena tudo o que pode ser feito hoje. O primeiro da lista é o próximo passo. */
export function rankCandidates(tasks: Task[], topics: Topic[], energy: Energy | null, now = todayFn()): Candidate[] {
  const cost = EFFORT_COST[energy ?? 'media'];
  const list: Candidate[] = [];

  for (const t of tasks) {
    if (t.done || t.date > now) continue;
    const late = t.date < now;
    const fits = cost[t.eff] === 0;
    const firstStep = t.steps?.find((s) => !s.done)?.text;
    list.push({
      kind: 'task',
      id: t.id,
      title: t.title,
      subj: t.subj,
      firstStep,
      score: t.pri * 10 + cost[t.eff] - (late ? 2 : 0),
      reasons: [
        `Prioridade ${PRIORITY_LABEL[t.pri].toLowerCase()}`,
        late ? 'atrasada' : '',
        fits && energy ? 'combina com sua energia' : `esforço ${EFFORT_LABEL[t.eff].toLowerCase()}`,
      ].filter(Boolean),
    });
  }

  for (const r of topics) {
    if (!r.due || r.due > now) continue;
    const lateBy = diffDays(r.due, now);
    list.push({
      kind: 'review',
      id: r.id,
      title: `Revisar ${r.title}`,
      subj: r.subj,
      // revisão atrasada mais de um dia sobe para o nível de prioridade alta
      score: (lateBy > 1 ? 10 : 20) + cost.leve - (lateBy > 0 ? 2 : 0),
      reasons: [
        `Revisão ${r.stage + 1} de 3`,
        lateBy > 0 ? `atrasada ${lateBy === 1 ? '1 dia' : `${lateBy} dias`}` : 'vence hoje',
      ],
    });
  }

  return list.sort((a, b) => a.score - b.score);
}
