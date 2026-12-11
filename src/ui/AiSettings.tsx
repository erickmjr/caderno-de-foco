import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAi } from './state';

const STATUS_TEXT = {
  checking: 'Procurando o OpenCode…',
  ready: 'IA ligada',
  offline: 'IA desligada',
  unauthorized: 'Senha da IA incorreta',
  disabled: 'IA desativada',
} as const;

export function AiButton() {
  const ai = useAi();
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={`ai-chip ${ai.status}`} onClick={() => ref.current?.showModal()}>
        <i aria-hidden="true" />{STATUS_TEXT[ai.status]}
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby="ai-h">
        <AiForm onClose={() => ref.current?.close()} />
      </dialog>
    </>
  );
}

function AiForm({ onClose }: { onClose: () => void }) {
  const ai = useAi();
  const [cfg, setCfg] = useState(ai.config);
  useEffect(() => setCfg(ai.config), [ai.config]);
  const origin = window.location.origin;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ai.setConfig({ ...cfg, baseUrl: cfg.baseUrl.trim(), model: cfg.model.trim() });
  };

  return (
    <form onSubmit={submit}>
      <h2 id="ai-h">IA local com OpenCode</h2>
      <p className="lead">
        A IA só funciona no computador onde o OpenCode está rodando (versão 1.x ou 2.x). No celular, ou com o OpenCode fechado, o app segue normal, só sem os blocos de IA.
      </p>
      <p className={`ai-state ${ai.status}`} role="status">{STATUS_TEXT[ai.status]}</p>
      <label className="field">Endereço do servidor
        <input value={cfg.baseUrl} onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })} placeholder="http://127.0.0.1:4096" />
      </label>
      <label className="field">Senha (a mesma de OPENCODE_SERVER_PASSWORD)
        <input type="password" autoComplete="off" value={cfg.password} onChange={(e) => setCfg({ ...cfg, password: e.target.value })} />
      </label>
      <label className="field">Modelo, opcional
        <input value={cfg.model} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} placeholder="provedor/modelo, por exemplo opencode/big-pickle" />
      </label>
      <p className="small muted">
        A senha fica guardada só neste navegador. Para o OpenCode aceitar este app, inicie o servidor com <code>--cors {origin}</code>. Na versão 2.x, as leituras usam a busca da web do próprio servidor.
      </p>
      <div className="row-actions">
        <button className="primary">Salvar e testar</button>
        <button type="button" onClick={ai.recheck}>Testar de novo</button>
        <button type="button" className="text" onClick={onClose}>Fechar</button>
      </div>
    </form>
  );
}
