import { addDays, diffDays, monday } from './dates';
import type { Habit, Session, Task, Topic } from './types';

export function minutesByDay(sessions: Session[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const s of sessions) r[s.d] = (r[s.d] ?? 0) + s.m;
  return r;
}

export function minutesBySubject(sessions: Session[], from: string, to: string): Record<string, number> {
  const r: Record<string, number> = {};
  for (const s of sessions) if (s.d >= from && s.d <= to) r[s.s] = (r[s.s] ?? 0) + s.m;
  return r;
}

/** Dias seguidos até hoje. Se hoje ainda não tem registro, conta até ontem. */
export function streak(days: Iterable<string>, now: string): number {
  const set = new Set(days);
  let d = set.has(now) ? now : addDays(now, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export interface WeekSummary {
  minutes: number;
  sessions: number;
  tasksDone: number;
  reviews: number;
  habitRate: number | null; // 0 a 1, null se não há hábitos ou a semana não começou
}

export function weekSummary(
  mon: string,
  now: string,
  data: { sessions: Session[]; tasks: Task[]; topics: Topic[]; habits: Habit[] },
): WeekSummary {
  const sun = addDays(mon, 6);
  const inWeek = (d: string) => d >= mon && d <= sun;
  const ss = data.sessions.filter((s) => inWeek(s.d));
  const elapsed = mon > now ? 0 : Math.min(7, diffDays(mon, now) + 1);
  let checks = 0;
  for (const h of data.habits) for (const d of h.days) if (inWeek(d) && d <= now) checks++;
  return {
    minutes: ss.reduce((a, s) => a + s.m, 0),
    sessions: ss.length,
    tasksDone: data.tasks.filter((t) => t.done && t.doneAt && inWeek(t.doneAt)).length,
    reviews: data.topics.reduce((a, t) => a + t.log.filter(inWeek).length, 0),
    habitRate: data.habits.length && elapsed ? checks / (data.habits.length * elapsed) : null,
  };
}

export interface HeatCell {
  day: string;
  minutes: number;
  future: boolean;
}

/** Grade de 12 semanas (colunas) por 7 dias (linhas), começando numa segunda-feira. */
export function heatmap(sessions: Session[], now: string, weeks = 12): HeatCell[][] {
  const byDay = minutesByDay(sessions);
  const start = addDays(monday(now), -7 * (weeks - 1));
  const rows: HeatCell[][] = [];
  for (let d = 0; d < 7; d++) {
    const row: HeatCell[] = [];
    for (let w = 0; w < weeks; w++) {
      const day = addDays(start, w * 7 + d);
      row.push({ day, minutes: byDay[day] ?? 0, future: day > now });
    }
    rows.push(row);
  }
  return rows;
}
