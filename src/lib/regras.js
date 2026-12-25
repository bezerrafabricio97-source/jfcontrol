// Regras do negócio: caixa, lote, metas e "o que fazer hoje". Funções puras e testadas.
import { r, isEstoque, isCancelado, valorVenda, aReceber, totaisDoMes, estoque } from "./calculos";
import { isoLocal, deIso, diasDesde, mesAtual, semIni, semFim } from "./datas";

const soma = (l, f) => r(l.reduce((a, x) => a + (Number(f(x)) || 0), 0));
const vendas = db => db.pedidos.filter(p => !isEstoque(p));

// Caixa real = saldo contado por você + tudo que entrou e saiu depois da contagem.
export function caixaAtual(db) {
  const c = db.caixaConferido;
  if (!c) return null;
  const depois = x => (x.data > c.data) || (x.data === c.data && (x.registradoEm || "") > c.registradoEm);
  const receb = soma(vendas(db).flatMap(p => p.pagamentos || []).filter(depois), x => x.valor);
  const mov = db.caixa.filter(depois);
  return r(c.valor + receb + soma(mov.filter(m => m.tipo === "Entrada"), m => m.valor) - soma(mov.filter(m => m.tipo === "Saída"), m => m.valor));
}

// Pedidos anteriores a esta data não entram na fila (em 21/12 não havia pedido a fazer).
const LOTE_DESDE = "2026-12-21";
// Fila do próximo lote: pedidos novos ainda não comprados. O lote fecha com "loteMin" peças.
export function lote(db) {
  const tam = db.regras.loteMin;
  const fila = vendas(db).filter(p => ["Reservado", "Confirmado"].includes(p.status) && String(p.data) >= (db.regras.loteDesde || LOTE_DESDE))
    .sort((a, b) => String(a.data).localeCompare(String(b.data)) || a.id - b.id);
  const grupo = [];
  let vagas = 0;
  for (const p of fila) { if (vagas < tam) grupo.push(p); vagas += Number(p.qtd) || 1; }
  const nums = [...new Set(db.pedidos.map(p => p.loteNum).filter(Boolean))].sort((a, b) => a - b);
  const feitos = nums.map(num => ({ num, itens: db.pedidos.filter(p => p.loteNum === num) }));
  return { fila, grupo, vagas, feitos, faltam: Math.max(0, tam - vagas) };
}

export const metaDoMes = (db, mes) => {
  if (db.metaManual?.[mes]) return db.metaManual[mes];
  return mes.startsWith("2027-") ? db.regras.plano2027[Number(mes.slice(5, 7)) - 1] : db.regras.loteMin;
};

export const retiradaFeita = (db, mes) => db.caixa.some(c => (c.retirada || c.categoria === "Retirada") && c.data?.startsWith(mes));
// Retira o que passar de "retiradaAcima", até o teto "retirada".
export const valorRetirada = db => Math.max(0, r(Math.min(db.regras.retirada, (caixaAtual(db) ?? 0) - db.regras.retiradaAcima)));
export function podeRetirar(db, hoje = new Date()) {
  const g = db.regras, cx = caixaAtual(db);
  if (retiradaFeita(db, mesAtual(hoje))) return { pode: false, motivo: "A retirada deste mês já foi feita." };
  if (cx === null) return { pode: false, motivo: "Conte o caixa antes." };
  if (hoje.getDate() !== 1) return { pode: false, motivo: "A retirada é no dia 1." };
  const valor = valorRetirada(db);
  if (!valor) return { pode: false, motivo: `Só há retirada com mais de R$ ${g.retiradaAcima} no caixa.` };
  return { pode: true, motivo: "", valor };
}

export const vencido = (p, hoje = new Date()) => {
  if (isCancelado(p) || isEstoque(p) || aReceber(p) <= 0) return false;
  // Com data combinada, só volta a cobrar no próprio dia.
  if (p.combinadoAte) return p.combinadoAte <= isoLocal(hoje);
  return p.status === "Entregue";
};

// Reserva sem os 50%: com data combinada, só volta a lembrar no próprio dia.
export const entradaPendente = (p, hoje = new Date()) =>
  p.status === "Reservado" && !(p.entradaAte > isoLocal(hoje));

export function funil(db, c) {
  const n = db.pedidos.filter(p => p.clienteId === c.id && !isCancelado(p)).length;
  return n > 1 ? "Recomprou" : n === 1 ? "Comprou" : c.etapa === "Conversando no privado" ? c.etapa : "Interessado";
}
export const contatosDaSemana = (db, hoje = new Date()) =>
  db.clientes.filter(c => c.criadoEm >= semIni(hoje) && c.criadoEm <= semFim(hoje)).length;

export function resumoHoje(db, hoje = new Date()) {
  const mes = mesAtual(hoje), g = db.regras;
  const l = lote(db), cx = caixaAtual(db), lucro = totaisDoMes(db, mes).lucroRecebido;
  const atrasadas = vendas(db).filter(p => vencido(p, hoje));
  const totalVencido = soma(atrasadas, aReceber);
  const acoes = [];
  const add = (prioridade, titulo, detalhe, botao, ir, extra) => acoes.push({ prioridade, titulo, detalhe, botao, ir, ...extra });
  if (cx === null) add(0, "Conte o dinheiro do caixa", "Sem isso o app não sabe o seu saldo real.", "Informar saldo", "financeiro");
  atrasadas.forEach(p => add(1, `Cobrar ${p.cliente}`, `Falta receber ${aReceber(p).toFixed(2).replace(".", ",")} (${p.time || "pedido"}).`, "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "cobranca" }));
  vendas(db).filter(p => p.status === "Chegou").forEach(p => add(2, `Entregar para ${p.cliente}`, "A camisa chegou.", "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "chegou" }));
  const ret = podeRetirar(db, hoje);
  if (ret.pode) add(1, `Retirar R$ ${ret.valor}`, "Hoje é dia 1.", "Ir ao caixa", "financeiro");
  if (!l.faltam) add(2, "Fazer o lote", `${g.loteMin} pedidos prontos.`, "Ver lote", "pedidos");
  vendas(db).filter(p => entradaPendente(p, hoje)).forEach(p => add(3, `Confirmar entrada de ${p.cliente}`, `Reserva sem 50% pago (${p.time || "pedido"}).`, "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "confirma" }));
  vendas(db).filter(p => p.status === "Entregue" && p.entregueEm && !p.posVendaEm && diasDesde(p.entregueEm, hoje) >= 3 && diasDesde(p.entregueEm, hoje) <= 30)
    .forEach(p => add(4, `Pós-venda: ${p.cliente}`, "Pergunte se serviu e peça indicação.", "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "posvenda" }));
  vendas(db).filter(p => ["Comprado", "Em transporte"].includes(p.status) && diasDesde(p.data, hoje) > 60)
    .forEach(p => add(2, `Prazo estourado: ${p.cliente}`, "Passou de 60 dias. Avise o cliente.", "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "atraso" }));
  if (!db.revisoes?.some(x => x.data >= semIni(hoje))) add(6, "Revisão da semana (2 minutos)", "O que vendeu, o que travou e o próximo passo.", "Fazer revisão", "revisao");
  acoes.sort((a, b) => a.prioridade - b.prioridade);

  const meta = metaDoMes(db, mes);
  let frase;
  if (cx === null) frase = "Falta contar o caixa para saber como estamos.";
  else if (cx < g.caixaMinimo) frase = "Atenção: caixa abaixo do mínimo. Priorize receber antes de gastar.";
  else if (atrasadas.length) frase = "Há dinheiro atrasado para receber.";
  else if (l.faltam) frase = `Caixa em ordem. Faltam ${l.faltam} para fechar o lote.`;
  else frase = "Em dia. Foco em vender o próximo lote.";
  return { mes, lote: l, caixa: cx, lucro, totalVencido, qtdVencidos: atrasadas.length, meta, frase, acoes: acoes.slice(0, 5), estoque: estoque(db.produtos) };
}

// Onde colocar o dinheiro que sobra, na ordem definida por você.
export function sobra(db, hoje = new Date()) {
  const g = db.regras, cx = caixaAtual(db);
  if (cx === null) return [];
  const faltaPecas = Math.max(0, g.estoqueMaximo - estoque(db.produtos).pecas);
  const itens = [
    { nome: `Caixa mínimo (${g.caixaMinimo})`, ok: cx >= g.caixaMinimo },
    { nome: `Estoque até ${g.estoqueMaximo} peças`, ok: faltaPecas === 0 },
    { nome: `Caixa acima de ${g.retiradaAcima} (meta)`, ok: cx > g.retiradaAcima },
    { nome: retiradaFeita(db, mesAtual(hoje)) ? "Retirada do mês feita" : `Retirada no dia 1: R$ ${valorRetirada(db)}`, ok: retiradaFeita(db, mesAtual(hoje)) },
  ];
  return itens;
}
export const amanha = d => { const x = deIso(d); x.setDate(x.getDate() + 1); return isoLocal(x); };
