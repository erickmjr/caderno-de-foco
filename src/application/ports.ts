// Portas: o que a aplicação precisa do mundo de fora, sem dizer como.
// Firebase e OpenCode são só uma das formas de cumprir esses contratos (ver src/infrastructure).

import type { Exam, Habit, Question, Reading, Session, Settings, Subject, Task, Topic, WeekNotes } from '../domain/types';

export interface AppUser {
  uid: string;
  email: string;
  name: string;
}

export interface AuthService {
  onChange(cb: (user: AppUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  sendReset(email: string): Promise<void>;
  signOut(): Promise<void>;
}

export interface Snapshot<T> {
  items: T[];
  fromCache: boolean;
}

export interface Collection<T extends { id: string }> {
  subscribe(onData: (s: Snapshot<T>) => void, onError: (e: Error) => void): () => void;
  save(item: T): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SingleDoc<T> {
  subscribe(onData: (value: T | null, fromCache: boolean) => void, onError: (e: Error) => void): () => void;
  save(value: T): Promise<void>;
}

export interface DataGateway {
  tasks: Collection<Task>;
  subjects: Collection<Subject>;
  exams: Collection<Exam>;
  topics: Collection<Topic>;
  habits: Collection<Habit>;
  /** Só as sessões a partir de `from`, para não ler o histórico inteiro a cada abertura. */
  sessions(from: string): Collection<Session>;
  weeks: Collection<WeekNotes>;
  settings: SingleDoc<Settings>;
}

export type AiStatus = 'checking' | 'ready' | 'offline' | 'unauthorized' | 'disabled';

export interface AiProvider {
  status(): Promise<AiStatus>;
  breakTask(input: { title: string; subject?: string; effort: string; minutes: number }): Promise<string[]>;
  reviewQuestions(input: { topic: string; subject?: string }): Promise<Question[]>;
  recommendReadings(input: { topic: string; subject?: string; context?: string; upcoming?: string[] }): Promise<Reading[]>;
}
