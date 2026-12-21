// Datas sempre no fuso do aparelho. toISOString() usa UTC e, no Brasil,
// depois das 21h devolvia o dia (e às vezes o mês e o ano) seguinte.
const p2 = n => String(n).padStart(2, "0");
export const isoLocal = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const deIso = s => { const [a, m, d] = String(s).split("-").map(Number); return new Date(a, m - 1, d || 1); };
export const hoje = () => isoLocal();
export const mesAtual = (d = new Date()) => isoLocal(d).slice(0, 7);
export const mesPrev = (d = new Date()) => mesAtual(new Date(d.getFullYear(), d.getMonth() - 1, 1));
export const semIni = (d = new Date()) => isoLocal(new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()));
export const semFim = (d = new Date()) => isoLocal(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6 - d.getDay()));
export const diasDesde = (s, agora = new Date()) => {
  if (!s) return null;
  return Math.round((deIso(isoLocal(agora)) - deIso(s)) / 86400000);
};
