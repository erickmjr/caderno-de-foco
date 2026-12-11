import { useRef, type ReactNode } from 'react';
import type { Subject } from '../../domain/types';
import { useData } from '../state';

export function Dot({ color }: { color?: string }) {
  return color ? <i className="dot" style={{ background: color }} aria-hidden="true" /> : null;
}

export function useSubjects() {
  const { subjects } = useData();
  const map = new Map<string, Subject>(subjects.map((s) => [s.id, s]));
  const sorted = [...subjects].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return { map, sorted };
}

export function SubjectSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const { sorted } = useSubjects();
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Sem matéria</option>
      {sorted.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

export interface MenuItem { label: string; onSelect: () => void; hidden?: boolean; danger?: boolean }

/** Menu de ações de uma linha. Usa <details>, então funciona com teclado sem JavaScript extra. */
export function More({ label, items }: { label: string; items: MenuItem[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details className="more" ref={ref}>
      <summary aria-label={label}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="10" r="1.8" /><circle cx="10" cy="10" r="1.8" /><circle cx="16" cy="10" r="1.8" /></svg>
      </summary>
      <div className="menu">
        {items.filter((i) => !i.hidden).map((i) => (
          <button key={i.label} type="button" className={i.danger ? 'danger' : ''}
            onClick={() => { if (ref.current) ref.current.open = false; i.onSelect(); }}>
            {i.label}
          </button>
        ))}
      </div>
    </details>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Stage({ n }: { n: number }) {
  return (
    <span className="stage" role="img" aria-label={`${n} de 3 revisões feitas`}>
      {[0, 1, 2].map((i) => <i key={i} className={i < n ? 'on' : ''} />)}
    </span>
  );
}
