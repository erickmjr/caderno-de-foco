import { useEffect, useState, type FormEvent } from 'react';
import { addDays, formatDay, formatMinutes, monday, parse, today } from '../domain/dates';
import { heatmap, minutesByDay, minutesBySubject, streak, weekSummary } from '../domain/stats';
import type { Habit } from '../domain/types';
import { Dot, Empty, More, useSubjects } from './components/common';
import { newId, useData, useToast } from './state';

const level = (m: number) => (m >= 120 ? 4 : m >= 60 ? 3 : m >= 30 ? 2 : m > 0 ? 1 : 0);
const ROW_LABEL = ['Seg', '', 'Qua', '', 'Sex', '', 'Dom'];

export function Week() {
  const data = useData();
  const d = today();
  const grid = heatmap(data.sessions, d);
  const byDay = minutesByDay(data.sessions);
  const active = Object.keys(byDay).filter((k) => k <= d && byDay[k] > 0);
  const total = active.reduce((a, k) => a + byDay[k], 0);
  const run = streak(active, d);
  const perWeek: Record<string, number> = {};
  active.forEach((k) => { const m = monday(k); perWeek[m] = (perWeek[m] ?? 0) + byDay[k]; });
  const best = Object.keys(perWeek).sort((a, b) => perWeek[b] - perWeek[a])[0];

  const title = !total
    ? 'Seu foco vai aparecer aqui'
    : run ? `${formatMinutes(total)} de foco, ${run} ${run === 1 ? 'dia seguido' : 'dias seguidos'} agora`
      : `${formatMinutes(total)} de foco em 12 semanas`;

  return (
    <div className="week">
      <section aria-labelledby="heat-h" className="heat-band">
        <h2 id="heat-h">{title}</h2>
        <div className="heat-wrap">
          <div className="heat" role="img" aria-label="Minutos de foco por dia nas últimas 12 semanas">
            {grid.map((row, r) => (
              <div className="heat-row" key={r}>
                <span className="heat-label">{ROW_LABEL[r]}</span>
                {row.map((c) => (
                  <i key={c.day} className={`l${level(c.minutes)}${c.future ? ' future' : ''}${c.day === d ? ' today' : ''}`}
                    title={`${formatDay(c.day)}: ${c.minutes ? formatMinutes(c.minutes) : 'sem foco'}`} />
                ))}
              </div>
            ))}
            <p className="heat-legend">Cada quadrado é um dia. Mais escuro, mais tempo. O contorno vermelho é hoje.</p>
          </div>
          <dl className="facts">
            <div><dt>Dias com foco</dt><dd>{active.length}</dd></div>
            <div><dt>Média por dia de estudo</dt><dd>{active.length ? formatMinutes(total / active.length) : 'nenhum'}</dd></div>
            <div><dt>{best ? `Melhor semana, a de ${formatDay(best)}` : 'Melhor semana'}</dt><dd>{best ? formatMinutes(perWeek[best]) : 'nenhuma'}</dd></div>
          </dl>
        </div>
      </section>
      <WeekReview />
    </div>
  );
}

function WeekReview() {
  const data = useData();
  const { sorted } = useSubjects();
  const d = today();
  const [offset, setOffset] = useState(0);
  const mon = addDays(monday(d), -7 * offset);
  const sun = addDays(mon, 6);
  const sum = weekSummary(mon, d, data);
  const bySubj = minutesBySubject(data.sessions, mon, sun);
  const subjects = [...sorted].sort((a, b) => (bySubj[b.id] ?? 0) - (bySubj[a.id] ?? 0));
  const tooOld = offset >= 11; // as sessões carregadas cobrem 12 semanas

  return (
    <section aria-labelledby="wk-h">
      <div className="week-head">
        <h2 id="wk-h">{offset === 0 ? 'Esta semana' : `Semana de ${formatDay(mon)} a ${formatDay(sun)}`}</h2>
        <div className="row-actions">
          <button type="button" onClick={() => setOffset((o) => o + 1)} disabled={tooOld}>Semana anterior</button>
          <button type="button" onClick={() => setOffset((o) => o - 1)} disabled={offset === 0}>Próxima</button>
        </div>
      </div>
      <dl className="figures">
        <div><dd>{formatMinutes(sum.minutes)}</dd><dt>de foco</dt></div>
        <div><dd>{sum.sessions}</dd><dt>{sum.sessions === 1 ? 'sessão' : 'sessões'}</dt></div>
        <div><dd>{sum.tasksDone}</dd><dt>{sum.tasksDone === 1 ? 'tarefa concluída' : 'tarefas concluídas'}</dt></div>
        <div><dd>{sum.reviews}</dd><dt>{sum.reviews === 1 ? 'revisão feita' : 'revisões feitas'}</dt></div>
        <div><dd>{sum.habitRate === null ? 'nenhum' : `${Math.round(sum.habitRate * 100)}%`}</dd><dt>dos hábitos cumpridos</dt></div>
      </dl>
      <div className="week-cols">
        <div>
          <h3>Horas por matéria</h3>
          {subjects.length ? (
            <ul className="list">
              {subjects.map((s) => {
                const m = bySubj[s.id] ?? 0;
                const g = s.goal * 60;
                return (
                  <li key={s.id} className="subject">
                    <div className="grow">
                      <div className="subject-head">
                        <span className="subject-name"><Dot color={s.color} />{s.name}</span>
                        <span className={g && m >= g ? 'num hit' : 'num'}>{formatMinutes(m)}{g ? ` de ${formatMinutes(g)}` : ''}</span>
                      </div>
                      <div className="bar"><i style={{ width: `${g ? Math.min(100, (m / g) * 100) : 0}%`, background: s.color }} /></div>
                    </div>
                  </li>
                );
              })}
              {(bySubj[''] ?? 0) > 0 && (
                <li className="subject"><span className="grow muted">Sem matéria</span><span className="num">{formatMinutes(bySubj[''])}</span></li>
              )}
            </ul>
          ) : <Empty>Cadastre matérias em Estudos para ver as horas de cada uma.</Empty>}
          <Habits />
        </div>
        <Notes mon={mon} />
      </div>
    </section>
  );
}

function Habits() {
  const { habits, gw } = useData();
  const toast = useToast();
  const d = today();
  const [name, setName] = useState('');
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(d, i - 6));
  const letter = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

  const toggle = (h: Habit, day: string) => {
    const set = new Set(h.days);
    if (set.has(day)) set.delete(day); else set.add(day);
    const limit = addDays(d, -400); // guarda pouco mais de um ano
    void gw.habits.save({ ...h, days: [...set].filter((x) => x >= limit).sort() });
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    void gw.habits.save({ id: newId(), name: name.trim(), days: [] });
    setName('');
  };

  return (
    <>
      <h3 className="spaced">Hábitos</h3>
      {habits.length ? (
        <ul className="list">
          {habits.map((h) => {
            const set = new Set(h.days);
            const run = streak(h.days, d);
            return (
              <li key={h.id} className="habit">
                <div className="habit-name">
                  <p className="topic-title">{h.name}</p>
                  <p className="task-meta">{run ? `${run} ${run === 1 ? 'dia seguido' : 'dias seguidos'}` : 'comece hoje'}</p>
                </div>
                <div className="habit-days">
                  {last7.map((day) => (
                    <button key={day} type="button" aria-pressed={set.has(day)} className={set.has(day) ? 'on' : ''}
                      aria-label={`${h.name}, ${formatDay(day)}`} title={formatDay(day)} onClick={() => toggle(h, day)}>
                      {letter[parse(day).getDay()]}
                    </button>
                  ))}
                </div>
                <More label={`Ações para ${h.name}`} items={[
                  { label: 'Apagar', danger: true, onSelect: () => { void gw.habits.remove(h.id); toast({ text: 'Hábito apagado.', undo: () => void gw.habits.save(h) }); } },
                ]} />
              </li>
            );
          })}
        </ul>
      ) : <Empty>Nenhum hábito ainda. Um ou dois bastam para começar.</Empty>}
      <form onSubmit={add} className="inline-form">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Novo hábito, por exemplo Ler 20 páginas" aria-label="Novo hábito" maxLength={60} required />
        <button className="primary">Adicionar</button>
      </form>
    </>
  );
}

function Notes({ mon }: { mon: string }) {
  const { weeks, gw } = useData();
  const saved = weeks.find((w) => w.id === mon);
  const [form, setForm] = useState({ ok: '', stuck: '', next: '' });
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState('');

  // Só sobrescreve o formulário quando você não está editando.
  useEffect(() => { setDirty(false); setStatus(''); }, [mon]);
  useEffect(() => {
    if (!dirty) setForm({ ok: saved?.ok ?? '', stuck: saved?.stuck ?? '', next: saved?.next ?? '' });
  }, [saved, dirty, mon]);

  const edit = (k: keyof typeof form, v: string) => { setForm({ ...form, [k]: v }); setDirty(true); setStatus('Alterações não salvas'); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await gw.weeks.save({ id: mon, ...form });
    setDirty(false);
    setStatus('Revisão salva');
  };

  return (
    <form onSubmit={submit} className="notes">
      <h3>Revisão da semana</h3>
      <label className="field">O que funcionou?<textarea value={form.ok} onChange={(e) => edit('ok', e.target.value)} maxLength={2000} /></label>
      <label className="field">O que me travou?<textarea value={form.stuck} onChange={(e) => edit('stuck', e.target.value)} maxLength={2000} /></label>
      <label className="field">Foco da próxima semana<textarea value={form.next} onChange={(e) => edit('next', e.target.value)} maxLength={2000} /></label>
      <div className="row-actions">
        <button className="primary">Salvar revisão</button>
        <span className="muted small" role="status">{status}</span>
      </div>
    </form>
  );
}
