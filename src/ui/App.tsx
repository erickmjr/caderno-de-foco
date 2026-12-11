import { useEffect, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import type { AppUser } from '../application/ports';
import { AiButton } from './AiSettings';
import { Agenda } from './Agenda';
import { Login } from './Login';
import { Study } from './Study';
import { Today } from './Today';
import { Week } from './Week';
import { AiStateProvider, DataProvider, useData, useServices } from './state';
import { TimerProvider } from './timer';

const VIEWS = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'estudos', label: 'Estudos' },
  { id: 'semana', label: 'Semana' },
] as const;
type View = (typeof VIEWS)[number]['id'];

const readHash = (): View => {
  const h = window.location.hash.slice(1);
  return (VIEWS.some((v) => v.id === h) ? h : 'hoje') as View;
};

// Trocar de aba é folhear: o navegador desenha o estado antigo e o novo com um fade curto.
// A direção acompanha a ordem das abas, então avançar e voltar não parecem a mesma coisa.
// Sem a API (ou com movimento reduzido), a troca é instantânea.
type Fold = 'next' | 'prev';
type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};
const canFold = () =>
  typeof (document as ViewTransitionDocument).startViewTransition === 'function' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Garante que só a transição mais recente apaga a direção guardada no <html>. */
let foldToken = 0;
/** Uma transição por vez: começar outra no meio faz o navegador pular a anterior. */
let activeFold: { finished: Promise<void> } | null = null;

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
    const on = () => {
      // Voltar/avançar do navegador não tem direção previsível: só assenta a página.
      foldToken += 1;
      delete document.documentElement.dataset.fold;
      setView(readHash());
    };
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);

  const go = (next: View) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (next === view) return;
    const apply = () => {
      setView(next);
      window.scrollTo(0, 0);
      window.history.pushState(null, '', `#${next}`);
    };
    const order = (v: View) => VIEWS.findIndex((x) => x.id === v);
    const root = document.documentElement;
    const fold: Fold = order(next) >= order(view) ? 'next' : 'prev';
    const doc = document as ViewTransitionDocument;
    if (canFold() && doc.startViewTransition && !activeFold) {
      root.dataset.fold = fold;
      const token = ++foldToken;
      try {
        const transition = doc.startViewTransition(() => flushSync(apply));
        activeFold = transition;
        const clear = () => {
          if (token === foldToken) delete root.dataset.fold;
          if (activeFold === transition) activeFold = null;
        };
        // Se outra transição começar antes, esta é pulada e a promise rejeita: só limpamos.
        void transition.finished.then(clear, clear);
        // Rede de segurança: em aba oculta a transição pode demorar a terminar.
        window.setTimeout(clear, 900);
      } catch {
        delete root.dataset.fold;
        apply();
      }
    } else {
      apply();
    }
  };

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
              <a key={v.id} href={`#${v.id}`} onClick={go(v.id)} aria-current={view === v.id ? 'page' : undefined}>{v.label}</a>
            ))}
          </nav>
        </div>
      </header>
      {(error || offline) && (
        <div className="notice" role="status"><div className="wrap">{error ?? 'Sem conexão. Você está vendo a última cópia salva neste aparelho, e o que fizer agora sincroniza quando a internet voltar.'}</div></div>
      )}
      <main className="wrap view" aria-busy={!ready}>
        {view === 'hoje' && <Today />}
        {view === 'agenda' && <Agenda />}
        {view === 'estudos' && <Study />}
        {view === 'semana' && <Week />}
      </main>
    </>
  );
}
