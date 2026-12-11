import { useState, type FormEvent } from 'react';
import { useServices } from './state';

/** A capa do caderno. A etiqueta branca é o formulário de entrada. */
export function Login({ configured }: { configured: boolean }) {
  const { auth } = useServices();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setInfo(''); setBusy(true);
    try { await auth.signIn(email, password); } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível entrar.'); }
    finally { setBusy(false); }
  };

  const reset = async () => {
    setError(''); setInfo('');
    if (!email) { setError('Digite seu e-mail no campo acima para receber o link.'); return; }
    try { await auth.sendReset(email); setInfo('Se o e-mail estiver cadastrado, o link para criar uma nova senha chega em instantes.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível enviar o link.'); }
  };

  return (
    <main className="cover">
      <div className="cover-spiral" aria-hidden="true" />
      <form className="label-card" onSubmit={submit} aria-labelledby="cover-h">
        <h1 id="cover-h">Caderno de foco</h1>
        {!configured && (
          <p className="form-error" role="alert">Falta configurar o Firebase. Copie o arquivo .env.example para .env e preencha com os dados do seu projeto.</p>
        )}
        <label className="label-line">
          <span>Nome</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu e-mail" required disabled={!configured} />
        </label>
        <label className="label-line">
          <span>Senha</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={!configured} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {info && <p className="form-info" role="status">{info}</p>}
        <div className="row-actions">
          <button className="primary" disabled={busy || !configured}>{busy ? 'Abrindo…' : 'Abrir o caderno'}</button>
          <button type="button" className="text" onClick={reset} disabled={!configured}>Esqueci a senha</button>
        </div>
      </form>
    </main>
  );
}
