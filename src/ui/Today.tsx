import { useMemo, useState, type FormEvent } from 'react';
import { addDays, clock, formatDay, formatMinutes, today } from '../domain/dates';
import { rankCandidates, type Candidate } from '../domain/nextStep';
import { completeReview } from '../domain/spaced';
import { DURATIONS, EFFORT_LABEL, ENERGY_LABEL, type Effort, type Energy, type Priority, type Task } from '../domain/types';
import { Dot, Empty, More, SubjectSelect, useSubjects } from './components/common';
import { Readings } from './Readings';
import { newId, useAi, useData, useToast } from './state';
import { useTimer } from './timer';

export function Today() {
  return (
    <div className="today">
      <div className="today-main">
        <EnergyBar />
        <NextStep />
        <TimerCard />
      </div>
      <Tasks />
      <Readings />
    </div>
  );
}

/* ---------- Energia ---------- */

function EnergyBar() {
  const { gw, settings } = useData();
  const { energy } = useTimer();
  const set = (v: Energy) => void gw.settings.save({ ...settings, energy: { d: today(), v } });
  return (
    <div className="energy">
      <p className="energy-q" id="energy-q">{energy ? 'Energia de hoje' : 'Como está sua energia agora?'}</p>
      <div className="energy-opts" role="group" aria-labelledby="energy-q">
        {(['baixa', 'media', 'alta'] as Energy[]).map((k) => (
          <button key={k} type="button" aria-pressed={energy === k} className={energy === k ? 'on' : ''} onClick={() => set(k)}>
            <span>{ENERGY_LABEL[k]}</span>
            <small>{DURATIONS[k].focus} min</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Próximo passo ---------- */

function NextStep() {
  const { tasks, topics, gw } = useData();
  const { energy, focusOn } = useTimer();
  const { map } = useSubjects();
  const toast = useToast();
  const [skip, setSkip] = useState(0);
  const list = useMemo(() => rankCandidates(tasks, topics, energy), [tasks, topics, energy]);

  if (!list.length) {
    return (
      <section className="next" aria-labelledby="next-h">
        <p className="next-label">Próximo passo</p>
        <h2 id="next-h" className="next-title">Nada pendente para hoje.</h2>
        <p className="next-why">Anote uma tarefa ao lado ou registre o que estudou em Estudos para agendar revisões.</p>
      </section>
    );
  }

  const c: Candidate = list[skip % list.length];
  const subject = map.get(c.subj);
  const finish = () => {
    if (c.kind === 'task') {
      const t = tasks.find((x) => x.id === c.id);
      if (t) void gw.tasks.save({ ...t, done: true, doneAt: today() });
    } else {
      const r = topics.find((x) => x.id === c.id);
      if (r) void gw.topics.save(completeReview(r, today()));
    }
    setSkip(0);
    toast({ text: 'Feito. Um passo a menos.' });
  };

  return (
    <section className="next" aria-labelledby="next-h">
      <p className="next-label">Próximo passo{list.length > 1 ? `, opção ${(skip % list.length) + 1} de ${list.length}` : ''}</p>
      <h2 id="next-h" className="next-title"><mark className="sweep">{c.title}</mark></h2>
      {c.firstStep && <p className="next-step">Comece por: {c.firstStep}</p>}
      <p className="next-why">
        {subject && <><Dot color={subject.color} />{subject.name}. </>}
        {c.reasons.join(', ')}.
      </p>
      <div className="row-actions">
        <button type="button" className="primary" onClick={() => focusOn({ kind: c.kind, id: c.id, title: c.title, subj: c.subj })}>Focar nisso</button>
        <button type="button" onClick={finish}>Concluir</button>
        {list.length > 1 && <button type="button" className="text" onClick={() => setSkip((s) => s + 1)}>Outra opção</button>}
      </div>
    </section>
  );
}

/* ---------- Timer ---------- */

const R = 100;
const C = 2 * Math.PI * R;
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = (i / 60) * Math.PI * 2;
  const major = i % 5 === 0;
  const r1 = major ? 81 : 85;
  return { x1: 110 + Math.cos(a) * r1, y1: 110 + Math.sin(a) * r1, x2: 110 + Math.cos(a) * 90, y2: 110 + Math.sin(a) * 90, major };
});

function TimerCard() {
  const t = useTimer();
  const { sessions } = useData();
  const { state, remaining } = t;
  const focus = state.mode === 'focus';
  const progress = state.total ? remaining / state.total : 0;
  const d = today();
  const todays = sessions.filter((s) => s.d === d);
  const mins = todays.reduce((a, s) => a + s.m, 0);
  const pristine = !state.running && state.left === state.total;
  // O mostrador se preenche conforme o bloco avança: risco a risco, como tinta secando.
  const lit = Math.round((1 - progress) * TICKS.length);

  return (
    <section className={`timer${state.running ? ' running' : ''}${focus ? '' : ' rest'}`} aria-label="Timer de foco">
      <div className="dial">
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <defs>
            <linearGradient id="inkFocus" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="ink-0" />
              <stop offset="0.62" className="ink-1" />
              <stop offset="1" className="ink-2" />
            </linearGradient>
            <linearGradient id="inkRest" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="rest-0" />
              <stop offset="1" className="rest-1" />
            </linearGradient>
          </defs>
          {TICKS.map((k, i) => (
            <line key={i} x1={k.x1} y1={k.y1} x2={k.x2} y2={k.y2} className={`${k.major ? 'tick major' : 'tick'}${i < lit ? ' lit' : ''}`} />
          ))}
          <circle cx="110" cy="110" r={R} className="track" />
          <circle cx="110" cy="110" r={R} className={`prog${focus ? '' : ' rest'}`} stroke={focus ? 'url(#inkFocus)' : 'url(#inkRest)'} strokeDasharray={C} strokeDashoffset={C * progress} />
        </svg>
        <div className="face">
          <span className="face-mode">{focus ? (state.running ? 'Focando' : 'Foco') : 'Pausa'}</span>
          <span className="face-time" aria-live="off">{clock(remaining)}</span>
          <span className="face-target">{state.target ? state.target.title : 'Sessão livre'}</span>
        </div>
      </div>
      <div className="timer-actions">
        {state.running
          ? <button type="button" className="primary" onClick={t.pause}>Pausar</button>
          : <button type="button" className="primary" onClick={t.start}>{pristine ? (focus ? 'Começar' : 'Começar pausa') : 'Continuar'}</button>}
        <button type="button" onClick={t.finishNow} disabled={focus && pristine}>{focus ? 'Concluir e registrar' : 'Pular pausa'}</button>
        <button type="button" onClick={t.reset} disabled={pristine}>Zerar</button>
      </div>
      <p className="timer-meta">
        Hoje: {todays.length} {todays.length === 1 ? 'sessão' : 'sessões'}, {formatMinutes(mins)} de foco. Blocos de {t.durations.focus} min com {t.durations.rest} de pausa.
      </p>
      {t.ritualOpen && <Ritual />}
    </section>
  );
}

function Ritual() {
  const t = useTimer();
  const items = ['Celular no silencioso e longe da mão', 'Água e material na mesa', 'Sei qual é o primeiro passo'];
  const [checked, setChecked] = useState<boolean[]>(items.map(() => false));
  const all = checked.every(Boolean);
  return (
    <div className="ritual" role="dialog" aria-modal="false" aria-labelledby="ritual-h">
      <h3 id="ritual-h">Antes de começar</h3>
      {items.map((label, i) => (
        <label key={label} className="check">
          <input type="checkbox" checked={checked[i]} onChange={(e) => setChecked((c) => c.map((v, j) => (j === i ? e.target.checked : v)))} />
          <span>{label}</span>
        </label>
      ))}
      <div className="row-actions">
        <button type="button" className="primary" disabled={!all} onClick={() => t.confirmRitual(false)}>Começar o foco</button>
        <button type="button" onClick={t.closeRitual}>Agora não</button>
      </div>
      <button type="button" className="text small" onClick={() => t.confirmRitual(true)}>Começar e não perguntar mais</button>
    </div>
  );
}

/* ---------- Tarefas ---------- */

interface Draft { id: string; title: string; pri: Priority; eff: Effort; subj: string; date: string }
const emptyDraft = (): Draft => ({ id: '', title: '', pri: 2, eff: 'medio', subj: '', date: today() });

function Tasks() {
  const { tasks, gw } = useData();
  const { focusOn, durations } = useTimer();
  const ai = useAi();
  const { map } = useSubjects();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState<string | null>(null);
  const d = today();

  const order = (a: Task, b: Task) => Number(a.done) - Number(b.done) || a.pri - b.pri || a.created - b.created;
  const late = tasks.filter((t) => !t.done && t.date < d).sort(order);
  const now = tasks.filter((t) => t.date === d || (t.done && t.doneAt === d && t.date < d)).sort(order);
  const later = tasks.filter((t) => !t.done && t.date > d).sort((a, b) => a.date.localeCompare(b.date) || order(a, b));
  const highs = tasks.filter((t) => !t.done && t.date <= d && t.pri === 1).length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.title.trim();
    if (!title) return;
    const old = tasks.find((t) => t.id === draft.id);
    const task: Task = old
      ? { ...old, title, pri: draft.pri, eff: draft.eff, subj: draft.subj, date: draft.date || d }
      : { id: newId(), title, pri: draft.pri, eff: draft.eff, subj: draft.subj, date: draft.date || d, done: false, doneAt: null, created: Date.now() };
    void gw.tasks.save(task);
    setDraft({ ...emptyDraft(), pri: draft.pri, eff: draft.eff, subj: old ? '' : draft.subj });
  };

  const toggle = (t: Task) => void gw.tasks.save({ ...t, done: !t.done, doneAt: t.done ? null : d });
  const remove = (t: Task) => {
    void gw.tasks.remove(t.id);
    toast({ text: 'Tarefa apagada.', undo: () => void gw.tasks.save(t) });
  };
  const split = async (t: Task) => {
    setBusy(t.id);
    try {
      const steps = await ai.provider.breakTask({ title: t.title, subject: map.get(t.subj)?.name, effort: EFFORT_LABEL[t.eff], minutes: durations.focus });
      await gw.tasks.save({ ...t, steps: steps.map((text) => ({ text, done: false })) });
      toast({ text: `${steps.length} passos criados.` });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'A IA não respondeu.' });
    } finally {
      setBusy(null);
    }
  };
  const toggleStep = (t: Task, i: number) =>
    void gw.tasks.save({ ...t, steps: (t.steps ?? []).map((s, j) => (j === i ? { ...s, done: !s.done } : s)) });

  const row = (t: Task) => {
    const s = map.get(t.subj);
    const meta = [t.date !== d ? formatDay(t.date) : '', s?.name ?? '', `esforço ${EFFORT_LABEL[t.eff].toLowerCase()}`].filter(Boolean).join(', ');
    return (
      <li key={t.id} className={t.done ? 'task done' : 'task'}>
        <div className="task-line">
          <label className="check grow">
            <input type="checkbox" checked={t.done} onChange={() => toggle(t)} />
            <span>
              <span className="task-title">{t.pri === 1 && <span className="tag">Alta</span>}{t.title}</span>
              <span className="task-meta"><Dot color={s?.color} />{meta}</span>
            </span>
          </label>
          <More label={`Ações para ${t.title}`} items={[
            { label: 'Focar nisso', hidden: t.done, onSelect: () => focusOn({ kind: 'task', id: t.id, title: t.title, subj: t.subj }) },
            { label: t.steps?.length ? 'Dividir de novo com IA' : 'Dividir em passos com IA', hidden: t.done || ai.status !== 'ready', onSelect: () => void split(t) },
            { label: 'Passar para amanhã', hidden: t.done, onSelect: () => void gw.tasks.save({ ...t, date: addDays(d, 1) }) },
            { label: 'Editar', onSelect: () => { setDraft({ id: t.id, title: t.title, pri: t.pri, eff: t.eff, subj: t.subj, date: t.date }); document.getElementById('t-title')?.focus(); } },
            { label: 'Apagar passos', hidden: !t.steps?.length, onSelect: () => void gw.tasks.save({ ...t, steps: [] }) },
            { label: 'Apagar', danger: true, onSelect: () => remove(t) },
          ]} />
        </div>
        {busy === t.id && <p className="ai-busy">A IA está dividindo a tarefa…</p>}
        {!!t.steps?.length && !t.done && (
          <ol className="steps">
            {t.steps.map((st, i) => (
              <li key={i}>
                <label className="check small">
                  <input type="checkbox" checked={st.done} onChange={() => toggleStep(t, i)} />
                  <span className={st.done ? 'struck' : ''}>{st.text}</span>
                </label>
              </li>
            ))}
          </ol>
        )}
      </li>
    );
  };

  return (
    <section className="tasks" aria-labelledby="tasks-h">
      <h2 id="tasks-h">Tarefas</h2>
      <form onSubmit={submit} className="task-form">
        <input id="t-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="O que precisa ser feito?" aria-label="Tarefa" maxLength={140} required />
        <div className="fields">
          <label className="field">Prioridade
            <select value={draft.pri} onChange={(e) => setDraft({ ...draft, pri: Number(e.target.value) as Priority })}>
              <option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
            </select>
          </label>
          <label className="field">Esforço
            <select value={draft.eff} onChange={(e) => setDraft({ ...draft, eff: e.target.value as Effort })}>
              <option value="leve">Leve</option><option value="medio">Médio</option><option value="pesado">Pesado</option>
            </select>
          </label>
          <label className="field">Matéria<SubjectSelect id="t-subj" value={draft.subj} onChange={(v) => setDraft({ ...draft, subj: v })} /></label>
          <label className="field">Dia<input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
        </div>
        <div className="row-actions">
          <button className="primary">{draft.id ? 'Salvar alterações' : 'Adicionar tarefa'}</button>
          {draft.id && <button type="button" className="text" onClick={() => setDraft(emptyDraft())}>Cancelar edição</button>}
        </div>
      </form>
      {highs > 3 && <p className="warn">Você tem {highs} prioridades altas para hoje. Escolha no máximo três, o resto espera.</p>}

      {late.length > 0 && (<><h3 className="group late">Atrasadas, {late.length}</h3><ul className="list">{late.map(row)}</ul></>)}
      <h3 className="group">Hoje, {now.filter((t) => t.done).length} de {now.length} feitas</h3>
      {now.length ? <ul className="list">{now.map(row)}</ul> : <Empty>Nenhuma tarefa para hoje. Comece pela menor coisa que mova o dia.</Empty>}
      {later.length > 0 && (
        <details className="fold">
          <summary>Próximos dias, {later.length}</summary>
          <ul className="list">{later.map(row)}</ul>
        </details>
      )}
    </section>
  );
}
