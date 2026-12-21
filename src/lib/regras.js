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

export function lote(db, hoje = new Date()) {
  const mes = mesAtual(hoje), g = db.regras;
  const itens = vendas(db).filter(p => p.loteId === mes && !isCancelado(p));
  const pagos = itens.filter(p => (Number(p.valorRecebido) || 0) >= r(valorVenda(p) / 2) && p.status !== "Reservado");
  const vagas = soma(pagos, p => p.qtd || 1);
  const comprado = itens.length > 0 && itens.every(p => !["Reservado", "Confirmado"].includes(p.status));
  return { mes, itens, pagos, vagas, comprado, faltam: Math.max(0, g.loteMin - vagas), excedente: Math.max(0, vagas - g.loteMax) };
}

export const metaDoMes = (db, mes) => {
  if (db.metaManual?.[mes]) return db.metaManual[mes];
  return mes.startsWith("2027-") ? db.regras.plano2027[Number(mes.slice(5, 7)) - 1] : db.regras.loteMin;
};

export const retiradaFeita = (db, mes) => db.caixa.some(c => c.categoria === "Retirada" && c.data?.startsWith(mes));
export function podeRetirar(db, hoje = new Date()) {
  const g = db.regras, cx = caixaAtual(db);
  if (retiradaFeita(db, mesAtual(hoje))) return { pode: false, motivo: "A retirada deste mês já foi feita." };
  if (cx === null) return { pode: false, motivo: "Conte o caixa antes." };
  if (r(cx - g.retirada) < g.caixaMinimo) return { pode: false, motivo: "O caixa ficaria abaixo do mínimo." };
  return { pode: true, motivo: "" };
}

export const vencido = (p, hoje = new Date()) => {
  if (isCancelado(p) || isEstoque(p) || aReceber(p) <= 0) return false;
  if (p.combinadoAte) return p.combinadoAte < isoLocal(hoje);
  return p.status === "Entregue";
};

export function funil(db, c) {
  const n = db.pedidos.filter(p => p.clienteId === c.id && !isCancelado(p)).length;
  return n > 1 ? "Recomprou" : n === 1 ? "Comprou" : c.etapa === "Conversando no privado" ? c.etapa : "Interessado";
}
export const contatosDaSemana = (db, hoje = new Date()) =>
  db.clientes.filter(c => c.criadoEm >= semIni(hoje) && c.criadoEm <= semFim(hoje)).length;

export function resumoHoje(db, hoje = new Date()) {
  const mes = mesAtual(hoje), g = db.regras, iso = isoLocal(hoje), dia = hoje.getDate();
  const l = lote(db, hoje), cx = caixaAtual(db), lucro = totaisDoMes(db, mes).lucroRecebido;
  const atrasadas = vendas(db).filter(p => vencido(p, hoje));
  const totalVencido = soma(atrasadas, aReceber);
  const acoes = [];
  const add = (prioridade, titulo, detalhe, botao, ir, extra) => acoes.push({ prioridade, titulo, detalhe, botao, ir, ...extra });
  if (cx === null) add(0, "Conte o dinheiro do caixa", "Sem isso o app não sabe o seu saldo real.", "Informar saldo", "financeiro");
  atrasadas.forEach(p => add(1, `Cobrar ${p.cliente}`, `Falta receber ${aReceber(p).toFixed(2).replace(".", ",")} (${p.time || "pedido"}).`, "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "cobranca" }));
  vendas(db).filter(p => p.status === "Chegou").forEach(p => add(2, `Entregar para ${p.cliente}`, "A camisa chegou.", "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "chegou" }));
  if (!l.comprado && l.vagas > 0 && dia >= g.diaFecha && dia <= g.diaExtensao)
    add(2, l.faltam ? "Decidir o lote: está abaixo do mínimo" : "Comprar o lote",
      l.faltam ? (cx !== null && cx > g.caixaMinimo ? `Faltam ${l.faltam}. O caixa permite completar com peça para estoque.` : `Faltam ${l.faltam}. Estenda até o dia ${g.diaExtensao}.`) : `${l.vagas} vagas pagas. Compre até o dia ${g.diaCompra}.`, "Ver lote", "pedidos");
  if (dia >= 8 && dia <= g.diaFecha && l.faltam > 0) add(3, "Fazer a promoção do lote", `2 por R$ 299,90. Faltam ${l.faltam} vagas.`, "Ver clientes", "clientes");
  vendas(db).filter(p => p.status === "Reservado").forEach(p => add(3, `Confirmar entrada de ${p.cliente}`, "Reserva sem 50% pago.", "Ver pedido", "pedidos", { pedidoId: p.id }));
  vendas(db).filter(p => p.status === "Entregue" && p.entregueEm && !p.posVendaEm && diasDesde(p.entregueEm, hoje) >= 3 && diasDesde(p.entregueEm, hoje) <= 30)
    .forEach(p => add(4, `Pós-venda: ${p.cliente}`, "Pergunte se serviu e peça indicação.", "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "posvenda" }));
  vendas(db).filter(p => ["Comprado", "Em transporte"].includes(p.status) && diasDesde(p.data, hoje) > 60)
    .forEach(p => add(2, `Prazo estourado: ${p.cliente}`, "Passou de 60 dias. Avise o cliente.", "Abrir mensagem", "pedidos", { pedidoId: p.id, mensagem: "atraso" }));
  const contatos = contatosDaSemana(db, hoje);
  if (contatos < g.contatosSemana) add(5, "Captar contatos", `${contatos} de ${g.contatosSemana} nesta semana.`, "Registrar contato", "captacao");
  if (!db.revisoes?.some(x => x.data >= semIni(hoje))) add(6, "Revisão da semana (2 minutos)", "O que vendeu, o que travou e o próximo passo.", "Fazer revisão", "revisao");
  acoes.sort((a, b) => a.prioridade - b.prioridade);

  const meta = metaDoMes(db, mes);
  let frase;
  if (cx === null) frase = "Falta contar o caixa para saber como estamos.";
  else if (cx < g.caixaMinimo) frase = "Atenção: caixa abaixo do mínimo. Priorize receber antes de gastar.";
  else if (atrasadas.length) frase = "Há dinheiro atrasado para receber.";
  else if (l.faltam && !l.comprado && dia <= g.diaExtensao) frase = `Caixa em ordem. Faltam ${l.faltam} vagas para fechar o lote.`;
  else frase = "Em dia. Foco em vender o próximo lote.";
  return { mes, lote: l, caixa: cx, lucro, totalVencido, qtdVencidos: atrasadas.length, meta, frase, acoes: acoes.slice(0, 5), estoque: estoque(db.produtos) };
}

// Onde colocar o dinheiro que sobra, na ordem definida por você.
export function sobra(db, hoje = new Date()) {
  const g = db.regras, cx = caixaAtual(db);
  if (cx === null) return [];
  let resto = r(cx - g.caixaMinimo);
  const itens = [{ nome: `Caixa mínimo (${g.caixaMinimo})`, ok: resto >= 0 }];
  const ret = retiradaFeita(db, mesAtual(hoje));
  itens.push({ nome: "Retirada do mês", ok: ret || resto >= g.retirada });
  if (!ret) resto = r(resto - g.retirada);
  const faltaPecas = Math.max(0, g.estoqueMaximo - estoque(db.produtos).pecas);
  itens.push({ nome: `Estoque até ${g.estoqueMaximo} peças`, ok: faltaPecas === 0 || resto >= faltaPecas * g.custoReferencia });
  itens.push({ nome: `Caixa até ${g.caixaAlvo}`, ok: cx >= g.caixaAlvo });
  return itens;
}
export const amanha = d => { const x = deIso(d); x.setDate(x.getDate() + 1); return isoLocal(x); };
