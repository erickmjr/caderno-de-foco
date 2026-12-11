// Entidades do domínio. Nada aqui sabe que Firebase, React ou OpenCode existem.

export type Energy = 'baixa' | 'media' | 'alta';
export type Effort = 'leve' | 'medio' | 'pesado';
export type Priority = 1 | 2 | 3;

export interface Step {
  text: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  pri: Priority;
  eff: Effort;
  subj: string; // id da matéria, ou '' quando não tem
  date: string; // AAAA-MM-DD, o dia planejado
  done: boolean;
  doneAt: string | null;
  created: number;
  steps?: Step[]; // passos gerados pela IA ou escritos à mão
  /** Tarefas criadas juntas por um intervalo compartilham este id e podem ser editadas/apagadas em série. */
  group?: string;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  goal: number; // horas por semana
}

export interface Exam {
  id: string;
  title: string;
  type: string;
  subj: string;
  date: string;
}

export interface Question {
  q: string;
  a: string;
}

/** Leitura sugerida pela IA, sempre numa das três faixas de tempo. */
export type ReadingLevel = 'curto' | 'medio' | 'longo';

export interface Reading {
  title: string;
  author?: string;
  level: ReadingLevel;
  minutes?: number;
  url?: string;
  note: string;
}

export const READING_LEVELS: ReadingLevel[] = ['curto', 'medio', 'longo'];
export const READING_LABEL: Record<ReadingLevel, string> = { curto: 'Curto', medio: 'Médio', longo: 'Longo' };
export const READING_HINT: Record<ReadingLevel, string> = {
  curto: 'até 15 min',
  medio: '20 a 60 min',
  longo: 'livro, curso ou paper',
};

export interface Topic {
  id: string;
  title: string;
  subj: string;
  studied: string; // dia em que o conteúdo foi estudado
  stage: number; // quantas revisões já foram feitas (0 a 3)
  due: string | null; // próxima revisão; null quando o ciclo terminou
  log: string[]; // dias em que houve revisão
  questions?: Question[];
}

export interface Habit {
  id: string;
  name: string;
  days: string[];
}

export interface Session {
  id: string;
  d: string; // dia da sessão
  m: number; // minutos focados
  s: string; // matéria
  t: string; // tarefa ou conteúdo
  at: number; // timestamp do registro
}

export interface WeekNotes {
  id: string; // a segunda-feira da semana
  ok: string;
  stuck: string;
  next: string;
}

export interface Settings {
  energy?: { d: string; v: Energy };
  ritual?: boolean;
}

export const DURATIONS: Record<Energy, { focus: number; rest: number }> = {
  baixa: { focus: 15, rest: 5 },
  media: { focus: 25, rest: 5 },
  alta: { focus: 45, rest: 10 },
};

export const ENERGY_LABEL: Record<Energy, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };
export const PRIORITY_LABEL: Record<Priority, string> = { 1: 'Alta', 2: 'Média', 3: 'Baixa' };
export const EFFORT_LABEL: Record<Effort, string> = { leve: 'Leve', medio: 'Médio', pesado: 'Pesado' };

export const SUBJECT_COLORS: { value: string; label: string }[] = [
  { value: '#2340c8', label: 'Azul' },
  { value: '#d63a3f', label: 'Vermelho' },
  { value: '#b8287a', label: 'Rosa' },
  { value: '#16784b', label: 'Verde' },
  { value: '#c86a00', label: 'Laranja' },
  { value: '#6542d6', label: 'Roxo' },
];
