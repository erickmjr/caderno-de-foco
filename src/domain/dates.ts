// Datas sempre como texto AAAA-MM-DD no fuso local.
// Nunca use toISOString para "hoje": ela converte para UTC e vira o dia seguinte às 21h na Bahia.

const pad = (n: number) => String(n).padStart(2, '0');

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const today = () => ymd(new Date());

export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

/** Dias de a até b (b - a). Arredonda para não sofrer com horário de verão. */
export const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);

/** A segunda-feira da semana que contém o dia s. */
export const monday = (s: string) => {
  const d = parse(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
};

export const formatDay = (s: string) =>
  parse(s).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');

export const formatMinutes = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r} min`;
  const h = Math.floor(r / 60);
  const rest = r % 60;
  return rest ? `${h}h${pad(rest)}` : `${h}h`;
};

export const countdown = (n: number) => {
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  if (n < 0) return `há ${-n} dias`;
  return `em ${n} dias`;
};

export const clock = (seconds: number) => `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
