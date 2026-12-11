import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  addMonths, longDay, monthGrid, monthLabel, monthStart, rangeLabel, WEEKDAY_ABBR, WEEKDAY_ORDER,
} from '../domain/calendar';
import { addDays, diffDays, formatDay, formatMinutes, monday, parse, today } from '../domain/dates';
import { EFFORT_LABEL, type Effort, type Task } from '../domain/types';
import { Dot, Empty, More, useSubjects } from './components/common';
import { TaskForm } from './TaskForm';
import { useData, useToast } from './state';
import { useTimer } from './timer';

type Mode = 'single' | 'range';
type Phase = 'start' | 'end';

const LOAD_WEIGHT: Record<Effort, number> = { leve: 1, medio: 2, pesado: 3 };

/** Carga de uma lista de tarefas em "pontos" de esforço. Serve só para avisar quando o dia fica cheio. */
const loadOf = (list: Task[]) => list.filter((t) => !t.done).reduce((sum, t) => sum + LOAD_WEIGHT[t.eff], 0);

export function Agenda() {
  const { tasks, sessions, gw } = useData();
  const { map } = useSubjects();
  const { focusOn } = useTimer();
  const toast = useToast();
  const d = today();
  const [month, setMonth] = useState(() => monthStart(d));
  const [mode, setMode] = useState<Mode>('single');
  const [phase, setPhase] = useState<Phase>('start');
  const [start, setStart] = useState(d);
  const [end, setEnd] = useState(d);
  const [editing, setEditing] = useState<Task | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const [from, to] = start <= end ? [start, end] : [end, start];
  const days = diffDays(from, to) + 1;
  const grid = useMemo(() => monthGrid(month), [month]);
  const monthPrefix = month.slice(0, 7);

  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of tasks) {
      const list = m.get(t.date);
      if (list) list.push(t);
      else m.set(t.date, [t]);
    }
    for (const list of m.values()) {
      list.sort((a, b) => Number(a.done) - Number(b.done) || a.pri - b.pri || a.created - b.created);
    }
    return m;
  }, [tasks]);

  const inRange = useMemo(
    () => tasks.filter((t) => t.date >= from && t.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date) || Number(a.done) - Number(b.done) || a.pri - b.pri || a.created - b.created),
    [tasks, from, to],
  );
  const open = inRange.filter((t) => !t.done);
  const done = inRange.filter((t) => t.done);
  const minutes = sessions.filter((s) => s.d >= from && s.d <= to).reduce((sum, s) => sum + s.m, 0);
  const monthTasks = tasks.filter((t) => t.date.startsWith(monthPrefix));
  const monthDone = monthTasks.filter((t) => t.done).length;
  const heavy = days === 1 && loadOf(inRange) >= 9;

  const grouped = useMemo(() => {
    if (days === 1) return null;
    const m = new Map<string, Task[]>();
    for (const t of inRange) {
      const list = m.get(t.date);
      if (list) list.push(t);
      else m.set(t.date, [t]);
    }
    return [...m.entries()];
  }, [inRange, days]);

  const inMonth = (day: string) => day.startsWith(monthPrefix);
  const selected = (day: string) => day >= from && day <= to;

  const focusCell = (day: string) => {
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus();
    });
  };

  const pick = (day: string, extend = false) => {
    setEditing(null);
    setMonth(monthStart(day));
    if (extend) {
      setEnd(day);
      return;
    }
    if (mode === 'single') {
      setStart(day);
      setEnd(day);
      setPhase('start');
      return;
    }
    if (phase === 'end') {
      setEnd(day);
      setPhase('start');
    } else {
      setStart(day);
      setEnd(day);
      setPhase('end');
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next === 'single') {
      setEnd(start);
      setPhase('start');
    } else {
      setPhase('end');
    }
  };

  const goToday = () => {
    setMonth(monthStart(d));
    setStart(d);
    setEnd(d);
    setMode('single');
    setPhase('start');
    focusCell(d);
  };

  const planWeek = () => {
    const mon = monday(d);
    setMonth(monthStart(mon));
    setMode('range');
    setPhase('start');
    setStart(mon);
    setEnd(addDays(mon, 6));
  };

  const jump = (day: string, delta: number, extend: boolean) => {
    const next = addDays(day, delta);
    if (extend) setEnd(next);
    else {
      setStart(next);
      setEnd(next);
    }
    setMonth(monthStart(next));
    focusCell(next);
  };

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const raw = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;
    if (!raw) return;
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in moves) {
      e.preventDefault();
      jump(raw, moves[e.key], e.shiftKey);
    } else if (e.key === 'Home') {
      e.preventDefault();
      jump(raw, -((parse(raw).getDay() + 6) % 7), false);
    } else if (e.key === 'End') {
      e.preventDefault();
      jump(raw, 6 - ((parse(raw).getDay() + 6) % 7), false);
    }
  };

  const toggle = (t: Task) => void gw.tasks.save({ ...t, done: !t.done, doneAt: t.done ? null : d });
  const remove = (t: Task) => {
    void gw.tasks.remove(t.id);
    toast({ text: 'Tarefa apagada.', undo: () => void gw.tasks.save(t) });
  };
  const removeSeries = (t: Task) => {
    const series = tasks.filter((x) => x.group === t.group);
    void Promise.all(series.map((x) => gw.tasks.remove(x.id)));
    toast({
      text: `${series.length} tarefas da série apagadas.`,
      undo: () => void Promise.all(series.map((x) => gw.tasks.save(x))),
    });
  };
  const edit = (t: Task) => {
    setEditing(t);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const row = (t: Task) => {
    const s = map.get(t.subj);
    const series = t.group ? tasks.filter((x) => x.group === t.group).length : 0;
    const meta = [
      days > 1 ? formatDay(t.date) : '',
      s?.name ?? '',
      `esforço ${EFFORT_LABEL[t.eff].toLowerCase()}`,
      series > 1 ? `série de ${series} dias` : '',
    ].filter(Boolean).join(' · ');
    return (
      <li key={t.id} className={t.done ? 'agenda-task done' : 'agenda-task'}>
        <label className="check grow">
          <input type="checkbox" checked={t.done} onChange={() => toggle(t)} />
          <span>
            <span className="task-title">{t.pri === 1 && <span className="tag">Alta</span>}{t.title}</span>
            <span className="task-meta"><Dot color={s?.color} />{meta}</span>
          </span>
        </label>
        <More label={`Ações para ${t.title}`} items={[
          { label: 'Focar nisso', hidden: t.done, onSelect: () => focusOn({ kind: 'task', id: t.id, title: t.title, subj: t.subj }) },
          { label: 'Editar', onSelect: () => edit(t) },
          { label: 'Passar para amanhã', hidden: t.done, onSelect: () => void gw.tasks.save({ ...t, date: addDays(d, 1) }) },
          { label: `Apagar série de ${series} dias`, hidden: series < 2, danger: true, onSelect: () => removeSeries(t) },
          { label: 'Apagar', danger: true, onSelect: () => remove(t) },
        ]} />
      </li>
    );
  };

  const tabDay = inMonth(from) ? from : inMonth(d) ? d : month;

  return (
    <div className="agenda">
      <header className="agenda-head">
        <div>
          <p className="agenda-kicker">Planejar</p>
          <h2>Agenda</h2>
          <p className="lead">Clique num dia para ver e adicionar tarefas. Para um intervalo, escolha “Vários dias” e clique no primeiro e no último dia.</p>
        </div>
        <div className="agenda-head-actions">
          <button type="button" onClick={planWeek}>Planejar esta semana</button>
          <button type="button" className="ghost" onClick={goToday}>Hoje</button>
        </div>
      </header>

      <div className="agenda-cols">
        <section className="agenda-calendar" aria-labelledby="agenda-month">
          <div className="agenda-month-bar">
            <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>←</button>
            <h3 id="agenda-month">{monthLabel(month)}</h3>
            <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}>→</button>
          </div>

          <div className="agenda-weekdays" aria-hidden="true">
            {WEEKDAY_ORDER.map((w) => <span key={w}>{WEEKDAY_ABBR[w]}</span>)}
          </div>

          <div className="agenda-grid" key={month} ref={gridRef} onKeyDown={onGridKey}>
            {grid.map((day, i) => {
              const list = byDay.get(day) ?? [];
              const openCount = list.filter((t) => !t.done).length;
              const dots = list.filter((t) => !t.done).slice(0, 3);
              const weekend = [0, 6].includes(parse(day).getDay());
              const classes = ['agenda-day'];
              if (!inMonth(day)) classes.push('outside');
              if (day === d) classes.push('today');
              if (weekend) classes.push('weekend');
              if (selected(day)) classes.push('selected');
              if (day === from) classes.push('from');
              if (day === to) classes.push('to');
              return (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  className={classes.join(' ')}
                  style={{ animationDelay: `${(i % 7) * 14 + Math.floor(i / 7) * 9}ms` }}
                  tabIndex={day === tabDay ? 0 : -1}
                  aria-pressed={selected(day)}
                  aria-label={`${longDay(day)}${openCount ? `, ${openCount} ${openCount === 1 ? 'tarefa aberta' : 'tarefas abertas'}` : ''}`}
                  onClick={(e) => pick(day, e.shiftKey)}
                >
                  <span className="agenda-num">{Number(day.slice(8))}</span>
                  <span className="agenda-dots" aria-hidden="true">
                    {dots.map((t) => (
                      <i key={t.id} style={{ background: map.get(t.subj)?.color ?? 'var(--muted)' }} />
                    ))}
                    {openCount > 3 && <em>+{openCount - 3}</em>}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="agenda-foot">
            {monthTasks.length
              ? `${monthTasks.length} ${monthTasks.length === 1 ? 'tarefa' : 'tarefas'} no mês, ${monthDone} ${monthDone === 1 ? 'feita' : 'feitas'}.`
              : 'Nenhuma tarefa neste mês ainda.'}
            {days > 1 && ` Intervalo: ${days} dias.`}
          </p>
        </section>

        <div className="agenda-side">
          <section className="agenda-panel" ref={formRef} aria-labelledby="agenda-form-h">
            <div className="agenda-panel-head">
              <div>
                <p className="agenda-kicker">{mode === 'range' ? 'Novo intervalo' : 'Novo dia'}</p>
                <h3 id="agenda-form-h">{mode === 'range' ? rangeLabel(from, to) : longDay(from)}</h3>
              </div>
              <div className="segmented" role="group" aria-label="Como escolher os dias">
                <button type="button" className={mode === 'single' ? 'on' : ''} aria-pressed={mode === 'single'} onClick={() => switchMode('single')}>Um dia</button>
                <button type="button" className={mode === 'range' ? 'on' : ''} aria-pressed={mode === 'range'} onClick={() => switchMode('range')}>Vários dias</button>
              </div>
            </div>
            {mode === 'range' && phase === 'end' && (
              <p className="form-hint">Agora clique no último dia do intervalo. Segure Shift para ajustar.</p>
            )}
            <TaskForm
              key={`${editing?.id ?? 'new'}-${from}-${to}-${mode}`}
              editing={editing}
              initial={{ date: from, end: to, range: mode === 'range' }}
              lockMode
              onDone={() => setEditing(null)}
            />
          </section>

          <section className="agenda-panel" aria-labelledby="agenda-list-h">
            <div className="agenda-panel-head">
              <div>
                <p className="agenda-kicker">{days > 1 ? 'No intervalo' : 'No dia'}</p>
                <h3 id="agenda-list-h">{days > 1 ? rangeLabel(from, to) : longDay(from)}</h3>
              </div>
              <p className="agenda-stats">
                {open.length} em aberto · {done.length} {done.length === 1 ? 'feita' : 'feitas'}
                {minutes > 0 && ` · ${formatMinutes(minutes)} de foco`}
              </p>
            </div>
            {heavy && <p className="warn">Dia cheio. Considere mover uma tarefa pesada para outro dia.</p>}

            {!inRange.length && <Empty>Nada planejado aqui. Use o formulário acima para começar.</Empty>}

            {grouped
              ? grouped.map(([day, list]) => (
                <div key={day} className="agenda-group">
                  <h4 className="group">{formatDay(day)}{day === d ? ' · hoje' : ''}</h4>
                  <ul className="list">{list.map(row)}</ul>
                </div>
              ))
              : <ul className="list">{inRange.map(row)}</ul>}
          </section>
        </div>
      </div>
    </div>
  );
}
