import { useState, type FormEvent } from 'react';
import { countdown, diffDays, formatDay, formatMinutes, monday, addDays, today } from '../domain/dates';
import { completeReview, forgotReview, newTopic } from '../domain/spaced';
import { minutesBySubject } from '../domain/stats';
import { SUBJECT_COLORS, type Exam, type Subject, type Topic } from '../domain/types';
import { Dot, Empty, More, Stage, SubjectSelect, useSubjects } from './components/common';
import { newId, useAi, useData, useToast } from './state';

export function Study() {
  return (
    <div className="study">
      <Reviews />
      <Subjects />
      <Exams />
    </div>
  );
}

/* ---------- Revisões ---------- */

function Reviews() {
  const { topics, gw } = useData();
  const { map } = useSubjects();
  const ai = useAi();
  const toast = useToast();
  const d = today();
  const [draft, setDraft] = useState({ id: '', title: '', subj: '', studied: d });
  const [busy, setBusy] = useState<string | null>(null);

  const due = topics.filter((t) => t.due && t.due <= d).sort((a, b) => a.due!.localeCompare(b.due!));
  const upcoming = topics.filter((t) => t.due && t.due > d).sort((a, b) => a.due!.localeCompare(b.due!));
  const done = topics.filter((t) => !t.due);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.title.trim();
    if (!title) return;
    const old = topics.find((t) => t.id === draft.id);
    void gw.topics.save(old ? { ...old, title, subj: draft.subj } : newTopic({ id: newId(), title, subj: draft.subj, studied: draft.studied || d }, d));
    setDraft({ id: '', title: '', subj: draft.subj, studied: d });
    if (!old) toast({ text: 'Revisões agendadas para daqui a 1, 7 e 30 dias.' });
  };

  const ask = async (t: Topic) => {
    setBusy(t.id);
    try {
      const questions = await ai.provider.reviewQuestions({ topic: t.title, subject: map.get(t.subj)?.name });
      await gw.topics.save({ ...t, questions });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'A IA não respondeu.' });
    } finally {
      setBusy(null);
    }
  };

  const menu = (t: Topic) => (
    <More label={`Ações para ${t.title}`} items={[
      { label: t.questions?.length ? 'Gerar novas perguntas com IA' : 'Gerar perguntas com IA', hidden: ai.status !== 'ready', onSelect: () => void ask(t) },
      { label: 'Editar', onSelect: () => { setDraft({ id: t.id, title: t.title, subj: t.subj, studied: t.studied }); document.getElementById('r-title')?.focus(); } },
      { label: 'Apagar', danger: true, onSelect: () => { void gw.topics.remove(t.id); toast({ text: 'Conteúdo apagado.', undo: () => void gw.topics.save(t) }); } },
    ]} />
  );

  const sub = (t: Topic) => {
    const s = map.get(t.subj);
    return s ? <><Dot color={s.color} />{s.name}, </> : null;
  };

  const questions = (t: Topic) =>
    busy === t.id ? <p className="ai-busy">A IA está escrevendo perguntas…</p>
      : t.questions?.length ? (
        <details className="quiz">
          <summary>Teste-se antes de reler, {t.questions.length} perguntas</summary>
          <ol>
            {t.questions.map((q, i) => (
              <li key={i}>
                <p>{q.q}</p>
                <details><summary>Ver resposta</summary><p className="answer">{q.a}</p></details>
              </li>
            ))}
          </ol>
        </details>
      ) : null;

  return (
    <section aria-labelledby="rev-h">
      <h2 id="rev-h">Revisões</h2>
      <p className="lead">Cada conteúdo volta 1, 7 e 30 dias depois de estudado. Responder antes de reler é o que fixa.</p>

      <h3 className="group">Para hoje, {due.length}</h3>
      {due.length ? (
        <ul className="list">
          {due.map((t) => (
            <li key={t.id} className="topic">
              <div className="topic-line">
                <div className="grow">
                  <p className="topic-title">{t.title} <Stage n={t.stage} /></p>
                  <p className="task-meta">{sub(t)}{t.due! < d ? `atrasada desde ${formatDay(t.due!)}` : `revisão ${t.stage + 1} de 3`}</p>
                </div>
                {menu(t)}
              </div>
              {questions(t)}
              <div className="row-actions">
                <button type="button" className="primary" onClick={() => { void gw.topics.save(completeReview(t, d)); toast({ text: 'Revisão registrada.' }); }}>Revisei</button>
                <button type="button" onClick={() => { void gw.topics.save(forgotReview(t, d)); toast({ text: 'Sem problema. Volta amanhã para fixar.' }); }}>Esqueci</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty>Nenhuma revisão para hoje.</Empty>}

      {upcoming.length > 0 && (
        <>
          <h3 className="group">Próximas</h3>
          <ul className="list">
            {upcoming.slice(0, 6).map((t) => (
              <li key={t.id} className="topic">
                <div className="topic-line">
                  <div className="grow">
                    <p className="topic-title">{t.title} <Stage n={t.stage} /></p>
                    <p className="task-meta">{sub(t)}{countdown(diffDays(d, t.due!))}</p>
                  </div>
                  {menu(t)}
                </div>
                {questions(t)}
              </li>
            ))}
          </ul>
        </>
      )}
      {(done.length > 0 || upcoming.length > 6) && (
        <details className="fold">
          <summary>Todos os conteúdos, {topics.length}</summary>
          <ul className="list">
            {[...topics].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')).map((t) => (
              <li key={t.id} className="topic-line">
                <div className="grow">
                  <p className="topic-title">{t.title} <Stage n={t.stage} /></p>
                  <p className="task-meta">{sub(t)}{t.due ? `próxima em ${formatDay(t.due)}` : 'ciclo completo'}</p>
                </div>
                {menu(t)}
              </li>
            ))}
          </ul>
        </details>
      )}

      <form onSubmit={submit} className="sub-form">
        <h3>{draft.id ? 'Editar conteúdo' : 'Estudei hoje'}</h3>
        <input id="r-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Conteúdo, por exemplo Normalização 1FN a 3FN" aria-label="Conteúdo estudado" maxLength={140} required />
        <div className="fields">
          <label className="field">Matéria<SubjectSelect id="r-subj" value={draft.subj} onChange={(v) => setDraft({ ...draft, subj: v })} /></label>
          {!draft.id && <label className="field">Estudado em<input type="date" value={draft.studied} onChange={(e) => setDraft({ ...draft, studied: e.target.value })} /></label>}
        </div>
        <div className="row-actions">
          <button className="primary">{draft.id ? 'Salvar alterações' : 'Agendar revisões'}</button>
          {draft.id && <button type="button" className="text" onClick={() => setDraft({ id: '', title: '', subj: '', studied: d })}>Cancelar edição</button>}
        </div>
      </form>
    </section>
  );
}

/* ---------- Matérias ---------- */

function Subjects() {
  const { subjects, sessions, gw } = useData();
  const { sorted } = useSubjects();
  const toast = useToast();
  const d = today();
  const mon = monday(d);
  const mins = minutesBySubject(sessions, mon, addDays(mon, 6));
  const blank = () => ({ id: '', name: '', color: SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length].value, goal: '4' });
  const [draft, setDraft] = useState(blank);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    const s: Subject = { id: draft.id || newId(), name, color: draft.color, goal: Math.max(0, Number(draft.goal) || 0) };
    void gw.subjects.save(s);
    setDraft({ id: '', name: '', color: SUBJECT_COLORS[(subjects.length + 1) % SUBJECT_COLORS.length].value, goal: '4' });
  };

  return (
    <section aria-labelledby="sub-h">
      <h2 id="sub-h">Matérias</h2>
      <p className="lead">Meta de horas da semana, contada pelo timer.</p>
      {sorted.length ? (
        <ul className="list">
          {sorted.map((s) => {
            const m = mins[s.id] ?? 0;
            const g = s.goal * 60;
            const pct = g ? Math.min(100, (m / g) * 100) : 0;
            return (
              <li key={s.id} className="subject">
                <div className="grow">
                  <div className="subject-head">
                    <span className="subject-name"><Dot color={s.color} />{s.name}</span>
                    <span className={g && m >= g ? 'num hit' : 'num'}>{formatMinutes(m)}{g ? ` de ${formatMinutes(g)}` : ''}</span>
                  </div>
                  <div className="bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso em ${s.name}`}>
                    <i style={{ width: `${pct}%`, background: s.color }} />
                  </div>
                </div>
                <More label={`Ações para ${s.name}`} items={[
                  { label: 'Editar', onSelect: () => setDraft({ id: s.id, name: s.name, color: s.color, goal: String(s.goal) }) },
                  { label: 'Apagar', danger: true, onSelect: () => { void gw.subjects.remove(s.id); toast({ text: 'Matéria apagada.', undo: () => void gw.subjects.save(s) }); } },
                ]} />
              </li>
            );
          })}
        </ul>
      ) : <Empty>Cadastre suas matérias para ver quanto tempo cada uma recebe.</Empty>}

      <form onSubmit={submit} className="sub-form">
        <h3>{draft.id ? 'Editar matéria' : 'Nova matéria'}</h3>
        <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nome da matéria" aria-label="Nome da matéria" maxLength={60} required />
        <div className="fields">
          <label className="field">Cor
            <select value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })}>
              {SUBJECT_COLORS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          <label className="field">Meta, horas por semana<input type="number" min={0} max={80} step={0.5} value={draft.goal} onChange={(e) => setDraft({ ...draft, goal: e.target.value })} /></label>
        </div>
        <div className="row-actions">
          <button className="primary">{draft.id ? 'Salvar alterações' : 'Adicionar matéria'}</button>
          {draft.id && <button type="button" className="text" onClick={() => setDraft(blank())}>Cancelar edição</button>}
        </div>
      </form>
    </section>
  );
}

/* ---------- Provas e prazos ---------- */

function Exams() {
  const { exams, gw } = useData();
  const { map } = useSubjects();
  const toast = useToast();
  const d = today();
  const [draft, setDraft] = useState({ id: '', title: '', type: 'Prova', subj: '', date: '' });
  const sorted = [...exams].sort((a, b) => a.date.localeCompare(b.date));
  const coming = sorted.filter((x) => x.date >= d);
  const past = sorted.filter((x) => x.date < d).reverse();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.date) return;
    const x: Exam = { id: draft.id || newId(), title: draft.title.trim(), type: draft.type, subj: draft.subj, date: draft.date };
    void gw.exams.save(x);
    setDraft({ id: '', title: '', type: draft.type, subj: '', date: '' });
  };

  const row = (x: Exam) => {
    const s = map.get(x.subj);
    const n = diffDays(d, x.date);
    return (
      <li key={x.id} className="exam">
        <div className="grow">
          <p className="topic-title">{x.title}</p>
          <p className="task-meta">{s && <><Dot color={s.color} />{s.name}, </>}{x.type.toLowerCase()} em {formatDay(x.date)}</p>
        </div>
        <span className={n >= 0 && n <= 3 ? 'count soon' : 'count'}>{countdown(n)}</span>
        <More label={`Ações para ${x.title}`} items={[
          { label: 'Editar', onSelect: () => setDraft({ id: x.id, title: x.title, type: x.type, subj: x.subj, date: x.date }) },
          { label: 'Apagar', danger: true, onSelect: () => { void gw.exams.remove(x.id); toast({ text: 'Prazo apagado.', undo: () => void gw.exams.save(x) }); } },
        ]} />
      </li>
    );
  };

  return (
    <section aria-labelledby="ex-h">
      <h2 id="ex-h">Provas e prazos</h2>
      <p className="lead">O que está chegando, contado em dias.</p>
      {coming.length ? <ul className="list">{coming.map(row)}</ul> : <Empty>Nada marcado. Adicione provas e entregas para ver a contagem.</Empty>}
      {past.length > 0 && (
        <details className="fold"><summary>Já passaram, {past.length}</summary><ul className="list">{past.map(row)}</ul></details>
      )}
      <form onSubmit={submit} className="sub-form">
        <h3>{draft.id ? 'Editar prazo' : 'Novo prazo'}</h3>
        <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Por exemplo, Prova de Estatística" aria-label="Prova ou prazo" maxLength={120} required />
        <div className="fields">
          <label className="field">Tipo
            <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
              <option>Prova</option><option>Entrega</option><option>Apresentação</option><option>Prazo processual</option>
            </select>
          </label>
          <label className="field">Matéria<SubjectSelect id="e-subj" value={draft.subj} onChange={(v) => setDraft({ ...draft, subj: v })} /></label>
          <label className="field">Data<input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} required /></label>
        </div>
        <div className="row-actions">
          <button className="primary">{draft.id ? 'Salvar alterações' : 'Adicionar prazo'}</button>
          {draft.id && <button type="button" className="text" onClick={() => setDraft({ id: '', title: '', type: 'Prova', subj: '', date: '' })}>Cancelar edição</button>}
        </div>
      </form>
    </section>
  );
}
