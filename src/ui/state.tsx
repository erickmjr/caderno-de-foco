import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AiProvider, AiStatus, AppUser, AuthService, DataGateway } from '../application/ports';
import type { Exam, Habit, Session, Settings, Subject, Task, Topic, WeekNotes } from '../domain/types';
import { addDays, monday, today } from '../domain/dates';
import { DEFAULT_OPENCODE, OpencodeProvider, type OpencodeConfig } from '../infrastructure/ai/opencodeProvider';

/* ---------- Serviços (raiz de composição injeta em main.tsx) ---------- */

export interface Services {
  auth: AuthService;
  gateway: (uid: string) => DataGateway;
}

const ServicesCtx = createContext<Services | null>(null);
export const ServicesProvider = ({ value, children }: { value: Services; children: ReactNode }) => (
  <ServicesCtx.Provider value={value}>{children}</ServicesCtx.Provider>
);
export const useServices = () => {
  const s = useContext(ServicesCtx);
  if (!s) throw new Error('ServicesProvider ausente');
  return s;
};

/* ---------- Avisos rápidos com desfazer ---------- */

interface Toast { text: string; undo?: () => void }
const ToastCtx = createContext<(t: Toast) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number>();
  const show = useCallback((t: Toast) => {
    setToast(t);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 6000);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={() => { toast.undo!(); setToast(null); }}>Desfazer</button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

/* ---------- Dados do usuário logado ---------- */

export interface Data {
  user: AppUser;
  gw: DataGateway;
  ready: boolean;
  offline: boolean;
  error: string | null;
  tasks: Task[];
  subjects: Subject[];
  exams: Exam[];
  topics: Topic[];
  habits: Habit[];
  sessions: Session[];
  weeks: WeekNotes[];
  settings: Settings;
}

const DataCtx = createContext<Data | null>(null);
export const useData = () => {
  const d = useContext(DataCtx);
  if (!d) throw new Error('DataProvider ausente');
  return d;
};

type Lists = Pick<Data, 'tasks' | 'subjects' | 'exams' | 'topics' | 'habits' | 'sessions' | 'weeks'>;
const KEYS: (keyof Lists)[] = ['tasks', 'subjects', 'exams', 'topics', 'habits', 'sessions', 'weeks'];

export function DataProvider({ user, children }: { user: AppUser; children: ReactNode }) {
  const { gateway } = useServices();
  const gw = useMemo(() => gateway(user.uid), [gateway, user.uid]);
  const [lists, setLists] = useState<Lists>({ tasks: [], subjects: [], exams: [], topics: [], habits: [], sessions: [], weeks: [] });
  const [settings, setSettings] = useState<Settings>({});
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Assina uma vez por usuário. Sessões: só as últimas 12 semanas alimentam as telas.
    const from = addDays(monday(today()), -7 * 11);
    const sources = {
      tasks: gw.tasks, subjects: gw.subjects, exams: gw.exams, topics: gw.topics,
      habits: gw.habits, sessions: gw.sessions(from), weeks: gw.weeks,
    };
    const onError = (e: Error) => setError(e.message.includes('permission') ? 'Sem permissão para ler seus dados. Confira as regras do Firestore.' : 'Não foi possível sincronizar agora.');
    const mark = (k: string, fromCache: boolean) => {
      if (!fromCache) setConfirmed((c) => (c.has(k) ? c : new Set(c).add(k)));
    };
    const unsubs = KEYS.map((k) =>
      (sources[k] as DataGateway['tasks']).subscribe(({ items, fromCache }) => {
        setLists((l) => ({ ...l, [k]: items }));
        mark(k, fromCache);
      }, onError),
    );
    unsubs.push(gw.settings.subscribe((v, fromCache) => { setSettings(v ?? {}); mark('settings', fromCache); }, onError));
    const t = window.setTimeout(() => setOffline(true), 10000);
    return () => { unsubs.forEach((u) => u()); window.clearTimeout(t); };
  }, [gw]);

  const ready = confirmed.size >= KEYS.length + 1;
  useEffect(() => { if (ready) setOffline(false); }, [ready]);

  const value: Data = { user, gw, ready, offline: offline && !ready, error, ...lists, settings };
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

/* ---------- IA local (OpenCode) ---------- */

interface Ai {
  status: AiStatus;
  config: OpencodeConfig;
  provider: AiProvider;
  setConfig: (c: OpencodeConfig) => void;
  recheck: () => void;
}
const AiCtx = createContext<Ai | null>(null);
export const useAi = () => {
  const a = useContext(AiCtx);
  if (!a) throw new Error('AiProvider ausente');
  return a;
};

const AI_KEY = 'caderno:opencode';

/** A configuração (inclusive a senha) fica só no navegador do PC, nunca no código publicado. */
function loadAiConfig(): OpencodeConfig {
  try {
    return { ...DEFAULT_OPENCODE, ...JSON.parse(localStorage.getItem(AI_KEY) || '{}') };
  } catch {
    return DEFAULT_OPENCODE;
  }
}

export function AiStateProvider({ children }: { children: ReactNode }) {
  const [config, setConfigState] = useState<OpencodeConfig>(loadAiConfig);
  const [status, setStatus] = useState<AiStatus>('checking');
  const provider = useMemo(() => new OpencodeProvider(config), [config]);

  const recheck = useCallback(() => {
    setStatus('checking');
    provider.status().then(setStatus);
  }, [provider]);

  useEffect(() => {
    recheck();
    // Volta a checar quando a aba ganha foco: você pode ter ligado o OpenCode depois de abrir o app.
    const onVisible = () => { if (document.visibilityState === 'visible') provider.status().then(setStatus); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [recheck, provider]);

  const setConfig = (c: OpencodeConfig) => {
    try { localStorage.setItem(AI_KEY, JSON.stringify(c)); } catch { /* navegador sem storage */ }
    setConfigState(c);
  };

  return <AiCtx.Provider value={{ status, config, provider, setConfig, recheck }}>{children}</AiCtx.Provider>;
}

/** Gera ids no cliente. Assim o item aparece na hora, antes do servidor confirmar. */
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
