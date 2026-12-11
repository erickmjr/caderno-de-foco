import type { AiProvider, AiStatus } from '../../application/ports';
import type { Question, Reading, ReadingLevel } from '../../domain/types';

// Adapter para o servidor do OpenCode (`opencode serve`), compatível com as linhas 1.x e 2.x.
// O modo é detectado no primeiro status():
//   1.x: GET /global/health, POST /session, POST /session/{id}/message, DELETE /session/{id}
//   2.x: GET /api/info, POST /api/experimental/generate/text, POST /api/websearch
// Na 2.x, as leituras saem da busca da web do servidor (fontes reais, sem depender do modelo);
// o resto dos pedidos usa JSON Schema no 1.x e JSON no texto no 2.x.
// As sessões do 1.x negam todas as ferramentas e são apagadas depois de cada resposta.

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

const READINGS_SCHEMA = {
  type: 'object',
  properties: {
    readings: {
      type: 'array',
      minItems: 3,
      maxItems: 9,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          author: { type: 'string' },
          level: { type: 'string', enum: ['curto', 'medio', 'longo'] },
          minutes: { type: 'number' },
          url: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['title', 'level', 'note'],
        additionalProperties: false,
      },
    },
  },
  required: ['readings'],
  additionalProperties: false,
};

const READING_ORDER: ReadingLevel[] = ['curto', 'medio', 'longo'];

function readingLevel(value: unknown): ReadingLevel | null {
  const s = String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (s.startsWith('curt') || s === 'short') return 'curto';
  if (s.startsWith('med') || s === 'medium') return 'medio';
  if (s.startsWith('long') || s === 'book' || s === 'livro') return 'longo';
  return null;
}

function webUrl(value: unknown): string | undefined {
  try {
    const url = new URL(String(value ?? ''));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

type ApiMode = 'v1' | 'v2';

interface SearchHit { url: string; title: string; content: string }

function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_#>`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A busca da web às vezes devolve o endereço no lugar do título: "dominio.com/.../artigo.pdf". */
function looksLikeUrlTitle(title: string): boolean {
  const t = title.trim();
  return /^(https?:\/\/|www\.)/i.test(t)
    || /^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)+(\/|$)/i.test(t)
    || (t.length > 60 && !/\s/.test(t));
}

/** Transforma o fim da URL num título legível: "artigo_-_crime_tentado_.pdf" → "Artigo crime tentado". */
function titleFromUrl(url: string): string {
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, '');
  let last = '';
  try { last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? ''); } catch { /* url com escape inválido */ }
  const base = last
    .replace(/\.(pdf|html?|aspx?|php|txt)$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const label = base.length > 2 ? base : host;
  const text = `${label.charAt(0).toUpperCase()}${label.slice(1)} — ${host}`;
  return text.length > 90 ? `${text.slice(0, 87).trimEnd()}…` : text;
}

/** Título curto e legível, mesmo quando a fonte entrega uma URL crua. */
export function readableTitle(title: string, url?: string): string {
  const t = cleanText(title);
  if (t && !looksLikeUrlTitle(t)) return t.length > 110 ? `${t.slice(0, 107).trimEnd()}…` : t;
  if (url) return titleFromUrl(url);
  if (t) {
    try { return titleFromUrl(`https://${t}`); } catch { return `${t.slice(0, 87).trimEnd()}…`; }
  }
  return url ? new URL(url).hostname.replace(/^www\./, '') : 'Leitura sugerida';
}

async function errorMessage(r: Response): Promise<string | null> {
  try {
    const body = (await r.json()) as { message?: unknown; reason?: unknown };
    if (String(body.reason ?? '') === 'rate_limit') {
      return 'A cota gratuita da IA acabou por agora. Configure outro modelo no OpenCode ou tente de novo mais tarde.';
    }
    return String(body.message ?? '').trim() || String(body.reason ?? '').trim() || null;
  } catch {
    return null;
  }
}

function basicAuth(username: string, password: string): string {
  // btoa só aceita bytes; TextEncoder evita quebrar com senha acentuada.
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return 'Basic ' + btoa(binary);
}

export class OpencodeProvider implements AiProvider {
  private mode: ApiMode | null = null;
  constructor(private cfg: OpencodeConfig) {}

  private headers(json = false): HeadersInit {
    const h: Record<string, string> = {};
    if (this.cfg.password) h.Authorization = basicAuth(this.cfg.username || 'opencode', this.cfg.password);
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  private url(path: string) {
    return this.cfg.baseUrl.replace(/\/+$/, '') + path;
  }

  async status(): Promise<AiStatus> {
    if (!this.cfg.baseUrl) return 'disabled';
    // OpenCode 2.x usa /api/*. A versão 1.x usa /global/health. Testa as duas e lembra a que respondeu.
    try {
      const r = await fetch(this.url('/api/info'), { headers: this.headers(), signal: AbortSignal.timeout(3000) });
      if (r.status === 401) { this.mode = 'v2'; return 'unauthorized'; }
      if (r.ok) {
        const body = (await r.json()) as { version?: string };
        if (body.version) { this.mode = 'v2'; return 'ready'; }
      }
    } catch { /* tenta a v1 */ }
    try {
      const r = await fetch(this.url('/global/health'), { headers: this.headers(), signal: AbortSignal.timeout(3000) });
      if (r.status === 401) return 'unauthorized';
      if (!r.ok) return 'offline';
      const body = (await r.json()) as { healthy?: boolean };
      if (body.healthy) this.mode = 'v1';
      return body.healthy ? 'ready' : 'offline';
    } catch {
      return 'offline';
    }
  }

  private async ensureMode(): Promise<ApiMode> {
    if (this.mode) return this.mode;
    const status = await this.status();
    if (status === 'unauthorized') throw new Error('Senha do OpenCode incorreta. Confira em Configurar IA.');
    if (status !== 'ready' || !this.mode) throw new Error('O OpenCode não está respondendo. Ligue a IA no PC e tente de novo.');
    return this.mode;
  }

  private async ask<T>(prompt: string, schema: object): Promise<T> {
    return (await this.ensureMode()) === 'v2' ? this.askV2<T>(prompt, schema) : this.askV1<T>(prompt, schema);
  }

  private async askV2<T>(prompt: string, schema: object): Promise<T> {
    const body: Record<string, unknown> = {
      prompt: [
        SYSTEM,
        'Responda apenas com um objeto JSON válido, sem texto antes ou depois.',
        prompt,
        `Formato do JSON: ${JSON.stringify(schema)}`,
      ].join('\n\n'),
    };
    const [providerID, ...rest] = this.cfg.model.split('/');
    if (providerID && rest.length) body.model = { providerID, id: rest.join('/') };

    const r = await fetch(this.url('/api/experimental/generate/text'), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (r.status === 401) throw new Error('Senha do OpenCode incorreta. Confira em Configurar IA.');
    if (!r.ok) throw new Error((await errorMessage(r)) ?? `O OpenCode não respondeu ao pedido (erro ${r.status}).`);
    const res = (await r.json()) as { data?: { text?: string } };
    return parseJson<T>(res.data?.text ?? '');
  }

  private async askV1<T>(prompt: string, schema: object): Promise<T> {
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
      if (!r.ok) throw new Error((await errorMessage(r)) ?? `O OpenCode não respondeu ao pedido (erro ${r.status}).`);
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

  private async webSearch(query: string): Promise<SearchHit[]> {
    const r = await fetch(this.url('/api/websearch'), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!r.ok) throw new Error((await errorMessage(r)) ?? `A busca falhou (erro ${r.status}).`);
    const body = (await r.json()) as { data?: { results?: unknown } };
    const list = Array.isArray(body.data?.results) ? body.data.results : [];
    return list
      .map((x): SearchHit | null => {
        if (!x || typeof x !== 'object') return null;
        const raw = x as Record<string, unknown>;
        const url = webUrl(raw.url);
        if (!url) return null;
        return { url, title: cleanText(raw.title), content: cleanText(raw.content) };
      })
      .filter((x): x is SearchHit => x !== null);
  }

  /** Na v2, a própria busca da web separa resultados por faixa de tempo antes de pedir ajuda ao modelo. */
  private async searchReadings(input: { topic: string; subject?: string }): Promise<Reading[]> {
    const base = [input.topic, input.subject].filter(Boolean).join(' ');
    const queries: { level: ReadingLevel; query: string }[] = [
      { level: 'curto', query: `${base} artigo curto` },
      { level: 'medio', query: `${base} capítulo aula` },
      { level: 'longo', query: `${base} livro` },
    ];
    const found = await Promise.allSettled(queries.map((q) => this.webSearch(q.query)));
    const seen = new Set<string>();
    const out: Reading[] = [];
    found.forEach((res, i) => {
      if (res.status !== 'fulfilled') return;
      const level = queries[i].level;
      let count = 0;
      for (const hit of res.value) {
        if (count >= 3) break;
        if (seen.has(hit.url)) continue;
        seen.add(hit.url);
        count += 1;
        const note = hit.content.length > 190 ? `${hit.content.slice(0, 187).trimEnd()}…` : hit.content;
        out.push({
          title: readableTitle(hit.title, hit.url),
          level,
          url: hit.url,
          note: note || 'Resultado de busca para este tema.',
        });
      }
    });
    return out;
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

  async recommendReadings(input: { topic: string; subject?: string; context?: string; upcoming?: string[] }): Promise<Reading[]> {
    let searched: Reading[] = [];
    if ((await this.ensureMode()) === 'v2') {
      searched = await this.searchReadings(input).catch(() => []);
      if (searched.length >= 3) return searched.slice(0, 9);
    }
    const prompt = [
      `Sugira leituras para aprofundar este tema de estudo: "${input.topic}".`,
      input.subject ? `Matéria: ${input.subject}.` : '',
      input.context ? `Momento: ${input.context}.` : '',
      input.upcoming?.length ? `Também está próximo: ${input.upcoming.join('; ')}.` : '',
      'Organize em três faixas: curto (artigo, vídeo ou thread de até 15 minutos), medio (capítulo, ensaio ou aula de 20 a 60 minutos) e longo (livro, curso ou artigo científico).',
      'Inclua pelo menos uma leitura de cada faixa, com no máximo três por faixa.',
      'Prefira fontes reais e reconhecidas. Só inclua "url" quando tiver certeza do endereço; se não tiver, omita o campo.',
      'Em "note", explique em uma frase curta por que essa leitura vale a pena agora.',
      'Devolva só o JSON no formato {"readings": [{"title": "...", "author": "...", "level": "curto|medio|longo", "minutes": 10, "url": "https://...", "note": "..."}]}.',
    ].filter(Boolean).join('\n');
    try {
      const out = await this.ask<{ readings?: unknown }>(prompt, READINGS_SCHEMA);
      const list = Array.isArray(out.readings) ? out.readings : [];
      const seen = new Set<string>();
      const readings = list
        .map((x): Reading | null => {
          if (!x || typeof x !== 'object') return null;
          const raw = x as Record<string, unknown>;
          const level = readingLevel(raw.level);
          const url = webUrl(raw.url);
          const title = readableTitle(String(raw.title ?? ''), url);
          if (!level || !title) return null;
          const key = title.toLowerCase();
          if (seen.has(key)) return null;
          seen.add(key);
          const minutes = Number(raw.minutes);
          return {
            title,
            author: String(raw.author ?? '').trim() || undefined,
            level,
            minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : undefined,
            url,
            note: String(raw.note ?? '').trim(),
          };
        })
        .filter((x): x is Reading => x !== null)
        .sort((a, b) => READING_ORDER.indexOf(a.level) - READING_ORDER.indexOf(b.level) || (a.minutes ?? 999) - (b.minutes ?? 999));
      if (!readings.length) throw new Error('A IA não devolveu leituras. Tente de novo.');
      return readings.slice(0, 9);
    } catch (e) {
      // Se a busca já trouxe fontes reais, elas valem mais do que uma resposta vazia do modelo.
      if (searched.length) return searched;
      throw e;
    }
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
