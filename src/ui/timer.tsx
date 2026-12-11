import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DURATIONS, type Energy } from '../domain/types';
import { clock, today } from '../domain/dates';
import { newId, useData, useToast } from './state';

// O timer vive acima das abas: trocar de aba não para a contagem.
// A verdade é o horário de término (endAt), não um contador. Assim a aba em segundo plano,
// o celular bloqueado ou um recarregamento não fazem o tempo "andar errado".

export interface Target { kind: 'task' | 'review' | 'free'; id: string; title: string; subj: string }

interface TimerState {
  mode: 'focus' | 'rest';
  total: number; // segundos
  left: number; // segundos restantes quando pausado
  running: boolean;
  endAt: number;
  target: Target | null;
  ritualOk: boolean;
}

interface TimerApi {
  state: TimerState;
  remaining: number;
  energy: Energy | null;
  durations: { focus: number; rest: number };
  ritualOpen: boolean;
  start: () => void;
  confirmRitual: (never: boolean) => void;
  closeRitual: () => void;
  pause: () => void;
  finishNow: () => void;
  reset: () => void;
  focusOn: (t: Target) => void;
}

const Ctx = createContext<TimerApi | null>(null);
export const useTimer = () => {
  const t = useContext(Ctx);
  if (!t) throw new Error('TimerProvider ausente');
  return t;
};

let audio: AudioContext | null = null;
function unlockAudio() {
  try {
    audio = audio ?? new AudioContext();
    void audio.resume();
  } catch { /* sem áudio */ }
}
function chime() {
  if (!audio) return;
  try {
    [0, 0.35, 0.7].forEach((o) => {
      const t0 = audio!.currentTime + o;
      const osc = audio!.createOscillator();
      const g = audio!.createGain();
      osc.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
      osc.connect(g).connect(audio!.destination);
      osc.start(t0);
      osc.stop(t0 + 0.32);
    });
  } catch { /* ignora */ }
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const { user, gw, settings } = useData();
  const toast = useToast();
  const key = `caderno:timer:${user.uid}`;
  const energy = settings.energy && settings.energy.d === today() ? settings.energy.v : null;
  const durations = DURATIONS[energy ?? 'media'];

  const fresh = useCallback((target: Target | null = null): TimerState => {
    const f = durations.focus * 60;
    return { mode: 'focus', total: f, left: f, running: false, endAt: 0, target, ritualOk: false };
  }, [durations.focus]);

  const [state, setState] = useState<TimerState>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (saved && saved.mode) return saved;
    } catch { /* ignora */ }
    return fresh();
  });
  const [now, setNow] = useState(Date.now());
  const [ritualOpen, setRitualOpen] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* ignora */ }
  }, [key, state]);

  const remaining = state.running ? Math.max(0, Math.round((state.endAt - now) / 1000)) : state.left;

  const logSession = useCallback((minutes: number, target: Target | null) => {
    if (minutes < 1) return;
    const d = today();
    void gw.sessions(d).save({ id: newId(), d, m: minutes, s: target?.subj ?? '', t: target?.id ?? '', at: Date.now() });
  }, [gw]);

  const complete = useCallback(() => {
    const s = stateRef.current;
    const left = s.running ? Math.max(0, Math.round((s.endAt - Date.now()) / 1000)) : s.left;
    chime();
    if (s.mode === 'focus') {
      logSession(Math.round((s.total - left) / 60), s.target);
      const r = durations.rest * 60;
      setState({ ...s, mode: 'rest', total: r, left: r, running: true, endAt: Date.now() + r * 1000, ritualOk: false });
      toast({ text: 'Foco registrado. Pausa: levante, beba água, olhe para longe.' });
    } else {
      setState({ ...fresh(s.target) });
      toast({ text: 'Pausa encerrada. Quando quiser, comece o próximo bloco.' });
    }
  }, [durations.rest, fresh, logSession, toast]);

  // Um relógio só, a cada meio segundo, e só enquanto estiver rodando.
  useEffect(() => {
    if (!state.running) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= stateRef.current.endAt) complete();
    }, 500);
    return () => window.clearInterval(id);
  }, [state.running, complete]);

  // Se a energia mudar com o timer parado e intacto, o bloco acompanha.
  useEffect(() => {
    setState((s) => (!s.running && s.mode === 'focus' && s.left === s.total && s.total !== durations.focus * 60 ? fresh(s.target) : s));
  }, [durations.focus, fresh]);

  useEffect(() => {
    document.title = state.running ? `${clock(remaining)} ${state.mode === 'focus' ? 'foco' : 'pausa'}` : 'Caderno de foco';
  }, [remaining, state.running, state.mode]);

  const run = () => setState((s) => ({ ...s, running: true, endAt: Date.now() + s.left * 1000 }));

  const start = () => {
    unlockAudio();
    const s = stateRef.current;
    const ritualOn = settings.ritual !== false;
    if (s.mode === 'focus' && !s.running && s.left === s.total && ritualOn && !s.ritualOk) {
      setRitualOpen(true);
      return;
    }
    setNow(Date.now());
    run();
  };

  const api: TimerApi = {
    state, remaining, energy, durations, ritualOpen,
    start,
    confirmRitual: (never) => {
      setRitualOpen(false);
      if (never) void gw.settings.save({ ...settings, ritual: false });
      setNow(Date.now());
      setState((s) => ({ ...s, ritualOk: true, running: true, endAt: Date.now() + s.left * 1000 }));
    },
    closeRitual: () => setRitualOpen(false),
    pause: () => setState((s) => ({ ...s, running: false, left: Math.max(0, Math.round((s.endAt - Date.now()) / 1000)) })),
    finishNow: () => {
      const s = stateRef.current;
      const left = s.running ? Math.max(0, Math.round((s.endAt - Date.now()) / 1000)) : s.left;
      if (s.mode === 'focus' && s.total - left < 60) {
        toast({ text: 'Menos de um minuto de foco, nada foi registrado.' });
        setState(fresh(s.target));
        return;
      }
      complete();
    },
    reset: () => setState((s) => fresh(s.target)),
    focusOn: (t) => {
      unlockAudio();
      if (window.innerWidth < 900) document.querySelector('.timer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setState((s) => (s.running && s.mode === 'focus' ? { ...s, target: t } : fresh(t)));
      if (!(stateRef.current.running && stateRef.current.mode === 'focus')) {
        queueMicrotask(() => {
          if (settings.ritual !== false) setRitualOpen(true);
          else { setNow(Date.now()); run(); }
        });
      }
    },
  };

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
