import { useEffect, useState } from 'react';
import type { AppUser } from '../application/ports';
import { AiButton } from './AiSettings';
import { Login } from './Login';
import { Study } from './Study';
import { Today } from './Today';
import { Week } from './Week';
import { AiStateProvider, DataProvider, useData, useServices } from './state';
import { TimerProvider } from './timer';

const VIEWS = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'estudos', label: 'Estudos' },
  { id: 'semana', label: 'Hábitos e semana' },
] as const;
type View = (typeof VIEWS)[number]['id'];

const readHash = (): View => {
  const h = window.location.hash.slice(1);
  return (VIEWS.some((v) => v.id === h) ? h : 'hoje') as View;
};

export function App({ configured }: { configured: boolean }) {
  const { auth } = useServices();
  const [user, setUser] = useState<AppUser | null | undefined>(undefined);
  useEffect(() => auth.onChange(setUser), [auth]);

  if (user === undefined) return <div className="splash" aria-busy="true">Abrindo o caderno…</div>;
  if (!user) return <Login configured={configured} />;
  return (
    <DataProvider user={user} key={user.uid}>
      <AiStateProvider>
        <TimerProvider>
          <Shell />
        </TimerProvider>
      </AiStateProvider>
    </DataProvider>
  );
}

function Shell() {
  const { user, ready, offline, error } = useData();
  const { auth } = useServices();
  const [view, setView] = useState<View>(readHash);
  useEffect(() => {
    const on = () => setView(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  return (
    <>
      <header className="top">
        <div className="wrap top-inner">
          <div className="brand">
            <h1>Caderno de foco</h1>
            <p>Caderno de {user.name}</p>
          </div>
          <div className="top-tools">
            <AiButton />
            <button type="button" className="ghost" onClick={() => void auth.signOut()}>Sair</button>
          </div>
          <nav className="tabs" aria-label="Seções">
            {VIEWS.map((v) => (
              <a key={v.id} href={`#${v.id}`} aria-current={view === v.id ? 'page' : undefined}>{v.label}</a>
            ))}
          </nav>
        </div>
      </header>
      {(error || offline) && (
        <div className="notice" role="status"><div className="wrap">{error ?? 'Sem conexão. Você está vendo a última cópia salva neste aparelho, e o que fizer agora sincroniza quando a internet voltar.'}</div></div>
      )}
      <main className="wrap view" aria-busy={!ready}>
        {view === 'hoje' && <Today />}
        {view === 'estudos' && <Study />}
        {view === 'semana' && <Week />}
      </main>
    </>
  );
}
