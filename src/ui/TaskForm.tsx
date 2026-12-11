import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { addDays, today } from '../domain/dates';
import {
  daysInRange, MAX_RANGE_TASKS, rangeLabel, WEEKDAY_LABEL, WEEKDAY_ORDER, WEEKDAY_SHORT, WEEKDAYS,
} from '../domain/calendar';
import { type Effort, type Priority, type Task } from '../domain/types';
import { SubjectSelect } from './components/common';
import { newId, useData, useToast } from './state';

type Mode = 'single' | 'range';

interface Props {
  /** Tarefa em edição. Sem ela, o formulário cria uma tarefa nova. */
  editing?: Task | null;
  /** Dia e intervalo iniciais, usados pelo calendário ao clicar num dia. */
  initial?: { date?: string; end?: string; range?: boolean };
  /** No calendário, quem escolhe entre um dia e vários é a própria agenda. */
  lockMode?: boolean;
  onDone?: () => void;
}

const keyOf = (t: Task) => `${t.date}|${t.title.trim().toLowerCase()}|${t.subj}`;

export function TaskForm({ editing, initial, lockMode = false, onDone }: Props) {
  const { tasks, gw } = useData();
  const toast = useToast();
  const d = today();
  const [title, setTitle] = useState('');
  const [pri, setPri] = useState<Priority>(2);
  const [eff, setEff] = useState<Effort>('medio');
  const [subj, setSubj] = useState('');
  const [mode, setMode] = useState<Mode>('single');
  const [date, setDate] = useState(d);
  const [end, setEnd] = useState(addDays(d, 6));
  const [weekdays, setWeekdays] = useState<number[]>([...WEEKDAY_ORDER]);
  const [applySeries, setApplySeries] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // Carrega a tarefa em edição ou o dia escolhido no calendário.
  useEffect(() => {
    setTitle(editing?.title ?? '');
    setPri(editing?.pri ?? 2);
    setEff(editing?.eff ?? 'medio');
    setSubj(editing?.subj ?? '');
    setDate(editing?.date ?? initial?.date ?? d);
    setMode(editing ? 'single' : initial?.range || (initial?.end && initial.end !== initial.date) ? 'range' : 'single');
    setEnd(initial?.end ?? addDays(initial?.date ?? d, 6));
    setWeekdays([...WEEKDAY_ORDER]);
    setApplySeries(true);
    setError(null);
    if (editing) requestAnimationFrame(() => titleRef.current?.focus());
    // editing?.id muda ao trocar de tarefa; initial muda ao abrir o calendário noutro dia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id, initial?.date, initial?.end]);

  const dates = useMemo(() => {
    if (editing) return [date || d];
    if (mode === 'single') return [date || d];
    return daysInRange(date || d, end || d, weekdays);
  }, [editing, mode, date, end, weekdays, d]);

  const series = editing?.group ? tasks.filter((t) => t.group === editing.group) : [];

  const toggleWeekday = (day: number) => {
    setWeekdays((current) => (current.includes(day) ? current.filter((x) => x !== day) : [...current, day]));
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || busy) return;

    if (editing) {
      const updated: Task = { ...editing, title: clean, pri, eff, subj, date: date || d };
      setBusy(true);
      try {
        if (editing.group && applySeries && series.length > 1) {
          // Título, prioridade, esforço e matéria valem para a série inteira.
          // O dia muda só nesta ocorrência, para não colapsar o intervalo.
          await Promise.all(series.map((t) => gw.tasks.save({
            ...t, title: clean, pri, eff, subj, ...(t.id === editing.id ? { date: updated.date } : {}),
          })));
          toast({ text: `Tarefa atualizada nos ${series.length} dias da série.` });
        } else {
          await gw.tasks.save(updated);
          toast({ text: 'Tarefa atualizada.' });
        }
        onDone?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível salvar a tarefa.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'range') {
      if (!weekdays.length) { setError('Escolha pelo menos um dia da semana.'); return; }
      if (!dates.length) { setError('Nenhum dia do intervalo cai nos dias escolhidos.'); return; }
      if (dates.length > MAX_RANGE_TASKS) {
        setError(`Esse intervalo gera ${dates.length} tarefas. O limite é ${MAX_RANGE_TASKS} por vez.`);
        return;
      }
    }

    // Num intervalo, não repete uma tarefa que já está aberta no mesmo dia.
    const open = new Set(tasks.filter((t) => !t.done).map(keyOf));
    const fresh = mode === 'range' ? dates.filter((day) => !open.has(`${day}|${clean.toLowerCase()}|${subj}`)) : dates;
    if (!fresh.length) { setError('Esses dias já têm essa tarefa em aberto.'); return; }

    setBusy(true);
    try {
      const group = fresh.length > 1 ? newId() : undefined;
      const stamp = Date.now();
      const created: Task[] = fresh.map((day, i) => ({
        id: newId(),
        title: clean,
        pri,
        eff,
        subj,
        date: day,
        done: false,
        doneAt: null,
        created: stamp + i,
        ...(group ? { group } : {}),
      }));
      await Promise.all(created.map((t) => gw.tasks.save(t)));
      const skipped = dates.length - fresh.length;
      const what = fresh.length === 1 ? 'Tarefa adicionada.' : `${fresh.length} tarefas criadas em ${rangeLabel(fresh[0], fresh[fresh.length - 1])}.`;
      toast({
        text: skipped ? `${what} ${skipped} ${skipped === 1 ? 'dia já tinha' : 'dias já tinham'} essa tarefa.` : what,
        undo: () => void Promise.all(created.map((t) => gw.tasks.remove(t.id))),
      });
      setTitle('');
      setError(null);
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a tarefa.');
    } finally {
      setBusy(false);
    }
  };

  const rangeBad = mode === 'range' && dates.length > MAX_RANGE_TASKS;
  const summary = mode === 'range' && !editing && dates.length
    ? `${dates.length} ${dates.length === 1 ? 'tarefa' : 'tarefas'} · ${rangeLabel(dates[0], dates[dates.length - 1])}`
    : '';

  return (
    <form onSubmit={submit} className="task-form">
      <input
        ref={titleRef}
        id="t-title"
        value={title}
        onChange={(e) => { setTitle(e.target.value); setError(null); }}
        placeholder={editing ? 'Editar a tarefa' : 'O que precisa ser feito?'}
        aria-label="Tarefa"
        maxLength={140}
        required
      />

      {editing?.group && series.length > 1 && (
        <p className="form-hint">
          Esta tarefa faz parte de uma série de {series.length} dias. O dia muda só nesta ocorrência.
        </p>
      )}

      <div className="fields">
        <label className="field">Prioridade
          <select value={pri} onChange={(e) => setPri(Number(e.target.value) as Priority)}>
            <option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
          </select>
        </label>
        <label className="field">Esforço
          <select value={eff} onChange={(e) => setEff(e.target.value as Effort)}>
            <option value="leve">Leve</option><option value="medio">Médio</option><option value="pesado">Pesado</option>
          </select>
        </label>
        <label className="field">Matéria<SubjectSelect id="t-subj" value={subj} onChange={setSubj} /></label>
      </div>

      {!editing && !lockMode && (
        <div className="segmented" role="group" aria-label="Quando">
          <button type="button" className={mode === 'single' ? 'on' : ''} aria-pressed={mode === 'single'} onClick={() => setMode('single')}>Um dia</button>
          <button type="button" className={mode === 'range' ? 'on' : ''} aria-pressed={mode === 'range'} onClick={() => setMode('range')}>Vários dias</button>
        </div>
      )}

      {editing || mode === 'single' ? (
        <div className="fields">
          <label className="field">Dia
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
      ) : (
        <>
          <div className="fields">
            <label className="field">De
              <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setError(null); }} />
            </label>
            <label className="field">Até
              <input type="date" value={end} onChange={(e) => { setEnd(e.target.value); setError(null); }} min={date} />
            </label>
          </div>

          <div className="weekday-row">
            <div className="weekday-picker" role="group" aria-label="Dias da semana">
              {WEEKDAY_ORDER.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={weekdays.includes(w) ? 'on' : ''}
                  aria-pressed={weekdays.includes(w)}
                  aria-label={WEEKDAY_LABEL[w]}
                  title={WEEKDAY_LABEL[w]}
                  onClick={() => toggleWeekday(w)}
                >
                  {WEEKDAY_SHORT[w]}
                </button>
              ))}
            </div>
            <div className="row-actions">
              <button type="button" className="text small" onClick={() => setWeekdays([...WEEKDAYS])}>Dias úteis</button>
              <button type="button" className="text small" onClick={() => setWeekdays([...WEEKDAY_ORDER])}>Todos</button>
            </div>
          </div>

          <p className={rangeBad ? 'form-hint danger' : 'form-hint'} role="status">
            {summary || 'Escolha o intervalo e os dias da semana.'}
          </p>
        </>
      )}

      {editing?.group && series.length > 1 && (
        <label className="check small series-check">
          <input type="checkbox" checked={applySeries} onChange={(e) => setApplySeries(e.target.checked)} />
          <span>Aplicar título, prioridade, esforço e matéria aos {series.length} dias da série</span>
        </label>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="row-actions">
        <button className="primary" disabled={busy || rangeBad}>
          {busy ? 'Salvando…' : editing ? 'Salvar alterações' : mode === 'range' ? `Adicionar ${dates.length} ${dates.length === 1 ? 'tarefa' : 'tarefas'}` : 'Adicionar tarefa'}
        </button>
        {editing && <button type="button" className="text" onClick={onDone}>Cancelar edição</button>}
      </div>
    </form>
  );
}
