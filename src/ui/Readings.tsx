import { useEffect, useMemo, useRef, useState } from 'react';
import { countdown, diffDays, formatDay, today } from '../domain/dates';
import { rankCandidates } from '../domain/nextStep';
import { READING_HINT, READING_LABEL, READING_LEVELS, type Exam, type Reading, type Subject, type Topic } from '../domain/types';
import type { AiProvider } from '../application/ports';
import { Dot } from './components/common';
import { useAi, useData } from './state';
import { useTimer } from './timer';

interface Focus {
  title: string;
  subj: string;
  subjectName?: string;
  color?: string;
  reason: string;
  upcoming: string[];
}

const cache = new Map<string, Reading[]>();
const inflight = new Map<string, Promise<Reading[]>>();
const keyOf = (focus: Focus) => `${focus.title.trim().toLowerCase()}|${focus.subj}`;

function upcomingFor(d: string, topics: Topic[], exams: Exam[], subj: string, title: string): string[] {
  const reviews = topics
    .filter((t) => t.due && t.due > d && t.title !== title)
    .sort((a, b) => a.due!.localeCompare(b.due!))
    .slice(0, 3)
    .map((t) => `${t.title} (${countdown(diffDays(d, t.due!))})`);
  const soon = exams
    .filter((x) => x.date >= d && (!subj || x.subj === subj))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 2)
    .map((x) => `${x.title} em ${formatDay(x.date)}`);
  return [...reviews, ...soon];
}

/** O tema em foco agora ou o próximo da fila de estudos. É a partir dele que a IA busca leituras. */
function useFocus(): Focus | null {
  const { topics, tasks, exams, subjects } = useData();
  const { state, energy } = useTimer();
  return useMemo(() => {
    const d = today();
    const subjectOf = (subj: string): Pick<Focus, 'subjectName' | 'color'> => {
      const s: Subject | undefined = subjects.find((x) => x.id === subj);
      return { subjectName: s?.name, color: s?.color };
    };

    const target = state.target;
    if (target && target.title && target.kind !== 'free') {
      const topic = target.kind === 'review' ? topics.find((t) => t.id === target.id) : undefined;
      const title = topic?.title ?? target.title.replace(/^Revisar\s+/i, '');
      const subj = topic?.subj ?? target.subj;
      return {
        title,
        subj,
        ...subjectOf(subj),
        reason: state.mode === 'rest' ? 'tema da pausa' : state.running ? 'em foco agora' : 'no seu timer',
        upcoming: upcomingFor(d, topics, exams, subj, title),
      };
    }

    const due = topics.filter((t) => t.due && t.due <= d).sort((a, b) => a.due!.localeCompare(b.due!))[0];
    if (due) {
      return {
        title: due.title,
        subj: due.subj,
        ...subjectOf(due.subj),
        reason: due.due! < d ? `revisão atrasada desde ${formatDay(due.due!)}` : 'revisão para hoje',
        upcoming: upcomingFor(d, topics, exams, due.subj, due.title),
      };
    }

    const next = topics.filter((t) => t.due && t.due > d).sort((a, b) => a.due!.localeCompare(b.due!))[0];
    if (next) {
      return {
        title: next.title,
        subj: next.subj,
        ...subjectOf(next.subj),
        reason: `próxima revisão ${countdown(diffDays(d, next.due!))}`,
        upcoming: upcomingFor(d, topics, exams, next.subj, next.title),
      };
    }

    const candidate = rankCandidates(tasks, topics, energy)[0];
    if (candidate) {
      const title = candidate.title.replace(/^Revisar\s+/i, '');
      return {
        title,
        subj: candidate.subj,
        ...subjectOf(candidate.subj),
        reason: 'próximo passo',
        upcoming: upcomingFor(d, topics, exams, candidate.subj, title),
      };
    }

    const recent = [...topics].sort((a, b) => b.studied.localeCompare(a.studied))[0];
    if (recent) {
      return {
        title: recent.title,
        subj: recent.subj,
        ...subjectOf(recent.subj),
        reason: 'estudado recentemente',
        upcoming: upcomingFor(d, topics, exams, recent.subj, recent.title),
      };
    }

    return null;
  }, [topics, tasks, exams, subjects, state.target, state.mode, state.running, energy]);
}

function loadReadings(key: string, nonce: number, input: { topic: string; subject?: string; context?: string; upcoming?: string[] }, provider: AiProvider) {
  const id = `${key}|${nonce}`;
  const running = inflight.get(id);
  if (running) return running;
  const request = provider.recommendReadings(input).finally(() => inflight.delete(id));
  inflight.set(id, request);
  return request;
}

function ReadingCard({ reading, index }: { reading: Reading; index: number }) {
  const meta = [reading.author, reading.minutes ? `~${reading.minutes} min` : ''].filter(Boolean).join(' · ');
  return (
    <article className="reading" style={{ animationDelay: `${index * 45}ms` }}>
      {reading.url ? (
        <a className="reading-title" href={reading.url} target="_blank" rel="noreferrer">{reading.title}</a>
      ) : (
        <p className="reading-title">{reading.title}</p>
      )}
      {meta && <p className="reading-meta">{meta}</p>}
      {reading.note && <p className="reading-note">{reading.note}</p>}
    </article>
  );
}

export function Readings() {
  const ai = useAi();
  const { state } = useTimer();
  const focus = useFocus();
  const [items, setItems] = useState<Reading[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const forcedKey = useRef<string | null>(null);
  const wasRunning = useRef(state.running);
  const req = useRef(0);

  const focusKey = focus ? keyOf(focus) : '';
  const refresh = () => {
    forcedKey.current = focusKey;
    setNonce((n) => n + 1);
  };

  // Cada nova sessão de foco pede uma busca nova, mesmo que o tema se repita.
  useEffect(() => {
    if (state.running && !wasRunning.current && focusKey) {
      forcedKey.current = focusKey;
      setNonce((n) => n + 1);
    }
    wasRunning.current = state.running;
  }, [state.running, focusKey]);

  useEffect(() => {
    if (!focus || !focusKey) {
      setItems(null);
      setBusy(false);
      setError(null);
      return;
    }
    if (ai.status !== 'ready') {
      setBusy(false);
      return;
    }
    // O refresh forçado vale só para o tema em que foi pedido; os outros seguem usando o cache.
    const forced = forcedKey.current === focusKey;
    if (!forced && cache.has(focusKey)) {
      setItems(cache.get(focusKey)!);
      setError(null);
      setBusy(false);
      return;
    }
    forcedKey.current = null;

    const id = ++req.current;
    setBusy(true);
    setError(null);
    setItems(null);
    const input = { topic: focus.title, subject: focus.subjectName, context: focus.reason, upcoming: focus.upcoming };
    loadReadings(focusKey, nonce, input, ai.provider)
      .then((list) => {
        if (req.current !== id) return;
        cache.set(focusKey, list);
        setItems(list);
      })
      .catch((e) => {
        if (req.current !== id) return;
        setError(e instanceof Error ? e.message : 'A IA não respondeu.');
      })
      .finally(() => {
        if (req.current === id) setBusy(false);
      });
    // focusKey resume o tema; o objeto focus é lido no momento em que a busca começa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, nonce, ai.status, ai.provider]);

  if (!focus) return null;

  const ready = ai.status === 'ready';
  const searchFailed = !!error;

  return (
    <section className="readings" aria-labelledby="readings-h">
      <div className="readings-head">
        <div>
          <p className="readings-kicker">Leituras para o tema</p>
          <h2 id="readings-h">{focus.title}</h2>
          <p className="readings-sub">
            {focus.color && <Dot color={focus.color} />}
            {focus.subjectName ? `${focus.subjectName}. ` : ''}
            {focus.reason}.{' '}
            {ready
              ? 'Sugestões do curto ao longo, renovadas a cada sessão de foco.'
              : 'Ligue a IA local para buscar sugestões deste tema.'}
          </p>
        </div>
        {ready && (
          <button type="button" className="text" onClick={refresh} disabled={busy}>
            {busy ? 'Buscando…' : 'Buscar de novo'}
          </button>
        )}
      </div>

      {ready && error && (
        <div className="readings-error" role="status">
          <p>{error}</p>
          <button type="button" onClick={refresh}>Tentar de novo</button>
        </div>
      )}

      <div className="reading-cols" aria-busy={ready && busy}>
        {READING_LEVELS.map((level) => {
          const list = (items ?? []).filter((r) => r.level === level);
          return (
            <section className="reading-col" key={level} aria-labelledby={`readings-${level}`}>
              <h3 id={`readings-${level}`}>
                <span>{READING_LABEL[level]}</span>
                <span className="reading-hint">{READING_HINT[level]}</span>
              </h3>
              {!ready ? (
                <p className="reading-empty" aria-hidden="true">—</p>
              ) : busy && !items ? (
                <div className="reading-skeleton" aria-hidden="true"><i /><i /><i /></div>
              ) : list.length ? (
                list.map((reading, i) => <ReadingCard key={`${reading.url ?? reading.title}-${i}`} reading={reading} index={i} />)
              ) : (
                <p className="reading-empty">
                  {searchFailed ? 'A busca não trouxe nada nesta faixa.' : items ? 'Nada nesta faixa.' : 'Aguardando a busca.'}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
