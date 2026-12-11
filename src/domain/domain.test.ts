import { describe, expect, it } from 'vitest';
import { addDays, diffDays, formatMinutes, monday } from './dates';
import { addMonths, daysInRange, monthGrid, monthStart, rangeLabel } from './calendar';
import { completeReview, forgotReview, newTopic } from './spaced';
import { rankCandidates } from './nextStep';
import { streak, weekSummary, heatmap } from './stats';
import type { Task, Topic } from './types';

const NOW = '2026-12-10'; // quinta-feira

describe('datas', () => {
  it('acha a segunda-feira da semana', () => {
    expect(monday(NOW)).toBe('2026-12-07');
    expect(monday('2026-12-13')).toBe('2026-12-07'); // domingo
    expect(monday('2026-12-07')).toBe('2026-12-07');
  });
  it('soma e compara dias atravessando o mês', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(diffDays('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('formata minutos', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(95)).toBe('1h35');
  });
});

describe('calendário', () => {
  it('monta seis semanas começando na segunda-feira', () => {
    const g = monthGrid('2026-12-11');
    expect(g).toHaveLength(42);
    expect(g[0]).toBe('2026-11-30');
    expect(g[41]).toBe('2027-01-10');
  });
  it('lista os dias de um intervalo, inclusive as pontas', () => {
    expect(daysInRange('2026-12-11', '2026-12-13')).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
    expect(daysInRange('2026-12-13', '2026-12-11')).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
  });
  it('filtra pelos dias da semana', () => {
    expect(daysInRange('2026-12-07', '2026-12-13', [1, 2, 3, 4, 5])).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11',
    ]);
  });
  it('anda de mês em mês sem perder o dia 1', () => {
    expect(monthStart('2026-12-11')).toBe('2026-12-01');
    expect(addMonths('2026-12-11', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01');
  });
  it('descreve um dia ou um intervalo', () => {
    expect(rangeLabel('2026-12-11', '2026-12-11')).toBe('sexta-feira, 11 de dezembro');
    expect(rangeLabel('2026-12-11', '2026-12-22')).toBe('11 a 22 de dezembro');
    expect(rangeLabel('2026-12-28', '2027-01-04')).toBe('28 de dezembro a 4 de janeiro');
  });
});

describe('revisão espaçada', () => {
  const base = newTopic({ id: 'r1', title: 'Normalização', subj: '', studied: NOW }, NOW);

  it('agenda a primeira revisão para o dia seguinte', () => {
    expect(base.due).toBe('2026-12-11');
    expect(base.stage).toBe(0);
  });
  it('segue 1, 7 e 30 dias contados do estudo quando está em dia', () => {
    const r1 = completeReview(base, '2026-12-11');
    expect(r1.due).toBe('2026-12-17');
    const r2 = completeReview(r1, '2026-12-17');
    expect(r2.due).toBe('2027-01-09');
    const r3 = completeReview(r2, '2027-01-09');
    expect(r3.due).toBeNull();
    expect(r3.log).toHaveLength(3);
  });
  it('não empilha revisões quando atrasa', () => {
    const late = completeReview(base, '2026-12-20'); // 7 dias já passaram
    expect(late.due).toBe('2026-12-26'); // hoje + (7 - 1)
  });
  it('estudo antigo começa a revisar hoje', () => {
    expect(newTopic({ id: 'x', title: 'x', subj: '', studied: '2026-11-01' }, NOW).due).toBe(NOW);
  });
  it('esquecer reinicia o ciclo', () => {
    const f = forgotReview(completeReview(base, '2026-12-11'), '2026-12-17');
    expect(f.stage).toBe(0);
    expect(f.due).toBe('2026-12-18');
  });
});

describe('próximo passo', () => {
  const task = (p: Partial<Task>): Task => ({
    id: Math.random().toString(36), title: 't', pri: 2, eff: 'medio', subj: '', date: NOW,
    done: false, doneAt: null, created: 0, ...p,
  });

  it('com energia baixa prefere a tarefa leve entre prioridades iguais', () => {
    const r = rankCandidates([task({ id: 'pesada', eff: 'pesado' }), task({ id: 'leve', eff: 'leve' })], [], 'baixa', NOW);
    expect(r[0].id).toBe('leve');
  });
  it('com energia alta prefere a pesada', () => {
    const r = rankCandidates([task({ id: 'leve', eff: 'leve' }), task({ id: 'pesada', eff: 'pesado' })], [], 'alta', NOW);
    expect(r[0].id).toBe('pesada');
  });
  it('prioridade alta vence esforço', () => {
    const r = rankCandidates([task({ id: 'b', pri: 3, eff: 'leve' }), task({ id: 'a', pri: 1, eff: 'pesado' })], [], 'baixa', NOW);
    expect(r[0].id).toBe('a');
  });
  it('ignora tarefas feitas e futuras e mostra o primeiro passo pendente', () => {
    const r = rankCandidates([
      task({ id: 'feita', done: true }),
      task({ id: 'futura', date: '2026-12-12' }),
      task({ id: 'ok', steps: [{ text: 'abrir o livro', done: true }, { text: 'ler 5 páginas', done: false }] }),
    ], [], null, NOW);
    expect(r.map((c) => c.id)).toEqual(['ok']);
    expect(r[0].firstStep).toBe('ler 5 páginas');
  });
  it('revisão atrasada sobe na fila', () => {
    const topic: Topic = { id: 'rev', title: 'x', subj: '', studied: '2026-12-01', stage: 0, due: '2026-12-05', log: [] };
    const r = rankCandidates([task({ id: 'media', pri: 2 })], [topic], 'media', NOW);
    expect(r[0].id).toBe('rev');
  });
});

describe('estatísticas', () => {
  it('conta sequência até ontem se hoje está vazio', () => {
    expect(streak(['2026-12-08', '2026-12-09'], NOW)).toBe(2);
    expect(streak(['2026-12-08', '2026-12-10'], NOW)).toBe(1);
    expect(streak([], NOW)).toBe(0);
  });
  it('resume a semana', () => {
    const s = weekSummary('2026-12-07', NOW, {
      sessions: [
        { id: '1', d: '2026-12-08', m: 25, s: '', t: '', at: 0 },
        { id: '2', d: '2026-12-01', m: 25, s: '', t: '', at: 0 },
      ],
      tasks: [],
      topics: [],
      habits: [{ id: 'h', name: 'ler', days: ['2026-12-07', '2026-12-08'] }],
    });
    expect(s.minutes).toBe(25);
    expect(s.sessions).toBe(1);
    expect(s.habitRate).toBeCloseTo(2 / 4);
  });
  it('monta a grade de 12 semanas terminando na semana atual', () => {
    const g = heatmap([], NOW);
    expect(g).toHaveLength(7);
    expect(g[0]).toHaveLength(12);
    expect(g[0][11].day).toBe('2026-12-07');
    expect(g[6][11].future).toBe(true);
  });
});
