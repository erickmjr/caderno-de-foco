import type { AiProvider, AiStatus } from '../../application/ports';
import type { Question } from '../../domain/types';

// Adapter para o servidor do OpenCode (`opencode serve`), testado com a versão 1.19.6.
// Rotas usadas:
//   GET    /global/health                -> { healthy, version }
//   POST   /session                      -> cria uma sessão com todas as ferramentas negadas
//   POST   /session/{id}/message         -> envia o pedido e espera a resposta (síncrono)
//   DELETE /session/{id}                 -> apaga a sessão para não acumular histórico
// O pedido usa `format: json_schema`, então o modelo devolve JSON validado em `info.structured`.
// Se o modelo não suportar saída estruturada, o texto da resposta é lido como JSON.

export interface OpencodeConfig {
  baseUrl: string;
  username: string;
  password: string;
  /** Opcional: "provedor/modelo", por exemplo "ollama/llama3.2". Vazio usa o modelo padrão do OpenCode. */
  model: string;
}

export const DEFAULT_OPENCODE: OpencodeConfig = {
  baseUrl: 'http://127.0.0.1:4096',
  username: 'opencode',
  password: '',
  model: '',
};

const SYSTEM = [
  'Você é o assistente de estudos de um app de produtividade pessoal.',
  'Responda sempre em português do Brasil, de forma curta e concreta.',
  'Você não tem ferramentas: não leia arquivos, não rode comandos, só responda ao pedido.',
].join(' ');

const STEPS_SCHEMA = {
  type: 'object',
  properties: { steps: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 7 } },
  required: ['steps'],
  additionalProperties: false,
};

const QUESTIONS_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      minItems: 3,
      maxItems: 6,
      items: {
        type: 'object',
        properties: { q: { type: 'string' }, a: { type: 'string' } },
        required: ['q', 'a'],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
};

export class OpencodeProvider implements AiProvider {
  constructor(private cfg: OpencodeConfig) {}

  private headers(json = false): HeadersInit {
    const h: Record<string, string> = {};
    if (this.cfg.password) h.Authorization = 'Basic ' + btoa(`${this.cfg.username || 'opencode'}:${this.cfg.password}`);
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  private url(path: string) {
    return this.cfg.baseUrl.replace(/\/+$/, '') + path;
  }

  async status(): Promise<AiStatus> {
    if (!this.cfg.baseUrl) return 'disabled';
    try {
      const r = await fetch(this.url('/global/health'), { headers: this.headers(), signal: AbortSignal.timeout(3000) });
      if (r.status === 401) return 'unauthorized';
      if (!r.ok) return 'offline';
      const body = (await r.json()) as { healthy?: boolean };
      return body.healthy ? 'ready' : 'offline';
    } catch {
      return 'offline';
    }
  }

  private async ask<T>(prompt: string, schema: object): Promise<T> {
    const created = await fetch(this.url('/session'), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({
        title: 'Caderno de foco',
        // Segunda camada de proteção além do opencode.json: esta sessão não pode usar nenhuma ferramenta.
        permission: [{ permission: '*', pattern: '*', action: 'deny' }],
      }),
    });
    if (created.status === 401) throw new Error('Senha do OpenCode incorreta. Confira em Configurar IA.');
    if (!created.ok) throw new Error(`O OpenCode recusou a sessão (erro ${created.status}).`);
    const session = (await created.json()) as { id: string };

    try {
      const body: Record<string, unknown> = {
        system: SYSTEM,
        parts: [{ type: 'text', text: prompt }],
        format: { type: 'json_schema', schema, retryCount: 1 },
      };
      const [providerID, ...rest] = this.cfg.model.split('/');
      if (providerID && rest.length) body.model = { providerID, modelID: rest.join('/') };

      const r = await fetch(this.url(`/session/${encodeURIComponent(session.id)}/message`), {
        method: 'POST',
        headers: this.headers(true),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error(`O OpenCode não respondeu ao pedido (erro ${r.status}).`);
      const res = (await r.json()) as {
        info?: { structured?: unknown; error?: { name?: string; data?: { message?: string } } };
        parts?: { type: string; text?: string }[];
      };
      if (res.info?.error) throw new Error(res.info.error.data?.message || `O modelo falhou (${res.info.error.name}).`);
      if (res.info?.structured && typeof res.info.structured === 'object') return res.info.structured as T;
      const text = (res.parts ?? []).filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n');
      return parseJson<T>(text);
    } finally {
      fetch(this.url(`/session/${encodeURIComponent(session.id)}`), { method: 'DELETE', headers: this.headers() }).catch(() => {});
    }
  }

  async breakTask(input: { title: string; subject?: string; effort: string; minutes: number }): Promise<string[]> {
    const prompt = [
      `Divida esta tarefa em passos pequenos e concretos: "${input.title}".`,
      input.subject ? `Matéria: ${input.subject}.` : '',
      `Esforço estimado: ${input.effort}. Cada passo deve caber em até ${input.minutes} minutos de foco.`,
      'Comece cada passo com um verbo no infinitivo. O primeiro passo deve ser tão fácil que dê para começar agora.',
      'Devolva só o JSON no formato {"steps": ["..."]}.',
    ].filter(Boolean).join('\n');
    const out = await this.ask<{ steps?: unknown }>(prompt, STEPS_SCHEMA);
    const steps = Array.isArray(out.steps) ? out.steps.map(String).map((s) => s.trim()).filter(Boolean) : [];
    if (!steps.length) throw new Error('A IA não devolveu passos. Tente de novo.');
    return steps.slice(0, 7);
  }

  async reviewQuestions(input: { topic: string; subject?: string }): Promise<Question[]> {
    const prompt = [
      `Crie perguntas de revisão ativa sobre: "${input.topic}".`,
      input.subject ? `Matéria: ${input.subject}.` : '',
      'Misture perguntas de definição, de aplicação e uma que compare conceitos.',
      'Cada resposta deve ter no máximo duas frases.',
      'Devolva só o JSON no formato {"questions": [{"q": "...", "a": "..."}]}.',
    ].filter(Boolean).join('\n');
    const out = await this.ask<{ questions?: unknown }>(prompt, QUESTIONS_SCHEMA);
    const list = Array.isArray(out.questions) ? out.questions : [];
    const qs = list
      .map((x) => (x && typeof x === 'object' ? { q: String((x as Question).q ?? ''), a: String((x as Question).a ?? '') } : null))
      .filter((x): x is Question => !!x && !!x.q);
    if (!qs.length) throw new Error('A IA não devolveu perguntas. Tente de novo.');
    return qs.slice(0, 6);
  }
}

/** Extrai o primeiro objeto JSON de um texto, tolerando blocos ```json. */
export function parseJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('A resposta da IA não veio em JSON.');
  return JSON.parse(raw.slice(start, end + 1)) as T;
}
