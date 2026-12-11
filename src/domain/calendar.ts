import { addDays, diffDays, monday, parse } from './dates';

/** Ordem dos dias na semana começando na segunda, como o calendário do app. */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_SHORT: Record<number, string> = { 1: 'S', 2: 'T', 3: 'Q', 4: 'Q', 5: 'S', 6: 'S', 0: 'D' };
export const WEEKDAY_LABEL: Record<number, string> = {
  1: 'segunda', 2: 'terça', 3: 'quarta', 4: 'quinta', 5: 'sexta', 6: 'sábado', 0: 'domingo',
};
export const WEEKDAY_ABBR: Record<number, string> = {
  1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb', 0: 'Dom',
};
export const WEEKDAYS = [1, 2, 3, 4, 5] as const;

/** Teto de tarefas criadas de uma vez por um intervalo. Evita um plano de 10 anos por engano. */
export const MAX_RANGE_TASKS = 120;

/** Todos os dias de from a to, inclusive. Se weekdays vier preenchido, filtra por dia da semana. */
export function daysInRange(from: string, to: string, weekdays?: readonly number[]): string[] {
  if (!from || !to) return [];
  const [a, b] = from <= to ? [from, to] : [to, from];
  const span = diffDays(a, b);
  if (span < 0) return [];
  const only = weekdays && weekdays.length ? new Set(weekdays) : null;
  const days: string[] = [];
  for (let i = 0; i <= span; i++) {
    const day = addDays(a, i);
    if (!only || only.has(parse(day).getDay())) days.push(day);
  }
  return days;
}

/** Primeiro dia do mês de uma data AAAA-MM-DD. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** Soma meses mantendo o dia 1, sem depender de horário de verão. */
export function addMonths(day: string, months: number): string {
  const d = parse(monthStart(day));
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/** Grade de 6 semanas (42 dias) começando na segunda-feira da semana do dia 1. */
export function monthGrid(day: string): string[] {
  const start = monday(monthStart(day));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** Nome do mês em português, com a primeira letra maiúscula. */
export function monthLabel(day: string): string {
  const label = parse(monthStart(day)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Data por extenso curta: "quinta, 11 de dezembro". */
export function longDay(day: string): string {
  return parse(day).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** "11 a 22 de dezembro", "28 de dezembro a 4 de janeiro" ou "11 de dezembro". */
export function rangeLabel(from: string, to: string): string {
  const [a, b] = from <= to ? [from, to] : [to, from];
  if (a === b) return longDay(a);
  const da = parse(a);
  const db = parse(b);
  const sameMonth = da.getMonth() === db.getMonth() && da.getFullYear() === db.getFullYear();
  const first = sameMonth
    ? String(da.getDate())
    : da.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
  const last = db.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
  return `${first} a ${last}`;
}
