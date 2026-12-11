// Implementações em memória das portas. Servem para rodar o app sem Firebase
// (npm run dev:demo) e para testes. Também mostram, na prática, o ganho de ter portas:
// a interface inteira roda sem saber que o Firebase existe.

import type { AppUser, AuthService, Collection, DataGateway, SingleDoc, Snapshot } from '../../application/ports';
import type { Settings } from '../../domain/types';

function memCollection<T extends { id: string }>(filter: (t: T) => boolean = () => true, store = new Map<string, T>()): Collection<T> & { store: Map<string, T> } {
  const subs = new Set<(s: Snapshot<T>) => void>();
  const emit = () => subs.forEach((cb) => cb({ items: [...store.values()].filter(filter), fromCache: false }));
  return {
    store,
    subscribe(onData) {
      subs.add(onData);
      queueMicrotask(() => onData({ items: [...store.values()].filter(filter), fromCache: false }));
      return () => subs.delete(onData);
    },
    async save(item) {
      store.set(item.id, structuredClone(item));
      emit();
    },
    async remove(id) {
      store.delete(id);
      emit();
    },
  };
}

export function createMemoryGateway(): DataGateway {
  const sessionStore = new Map();
  let settingsValue: Settings | null = null;
  const settingsSubs = new Set<(v: Settings | null, c: boolean) => void>();
  const settings: SingleDoc<Settings> = {
    subscribe(onData) {
      settingsSubs.add(onData);
      queueMicrotask(() => onData(settingsValue, false));
      return () => settingsSubs.delete(onData);
    },
    async save(v) {
      settingsValue = structuredClone(v);
      settingsSubs.forEach((cb) => cb(settingsValue, false));
    },
  };
  return {
    tasks: memCollection(),
    subjects: memCollection(),
    exams: memCollection(),
    topics: memCollection(),
    habits: memCollection(),
    sessions: (from) => memCollection((s: { d: string }) => s.d >= from, sessionStore),
    weeks: memCollection(),
    settings,
  };
}

export function createMemoryAuth(): AuthService {
  let user: AppUser | null = null;
  const subs = new Set<(u: AppUser | null) => void>();
  return {
    onChange(cb) {
      subs.add(cb);
      queueMicrotask(() => cb(user));
      return () => subs.delete(cb);
    },
    async signIn(email) {
      if (!email.includes('@')) throw new Error('Esse e-mail não está num formato válido.');
      user = { uid: 'demo', email, name: email.split('@')[0] };
      subs.forEach((cb) => cb(user));
    },
    async sendReset() {},
    async signOut() {
      user = null;
      subs.forEach((cb) => cb(user));
    },
  };
}
