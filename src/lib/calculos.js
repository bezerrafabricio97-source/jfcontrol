// Única fonte dos números do app: toda tela deve usar estas funções.
const n = v => Number(v) || 0;
export const r = v => Math.round((n(v) + Number.EPSILON) * 100) / 100;
export const isEstoque = p => !!(p.paraEstoque || p.cliente === "[Estoque]");
export const isCancelado = p => p.status === "Cancelado";
const qtd = p => n(p.qtd) || 1;
export const valorVenda = p => r(n(p.precoVenda) * qtd(p));
export const custoPedido = p => r((n(p.custoProduto) + n(p.custoTaxa)) * qtd(p));
export const lucroPedido = p => r(valorVenda(p) - custoPedido(p));
export const aReceber = p => (isEstoque(p) || isCancelado(p)) ? 0 : r(Math.max(0, valorVenda(p) - n(p.valorRecebido)));
// Lançamento marcado como "já está no custo do pedido" não conta de novo como despesa.
export const isDespesa = c => c.tipo === "Saída" && !c.jaNoPedido;

// Pedidos cancelados: não entram em venda nem custo; dinheiro já recebido continua contado.
// Pedidos para estoque: o custo entra quando a peça é vendida (evita contar duas vezes).
export function totais(pedidos = [], caixa = []) {
  const vendas = pedidos.filter(p => !isEstoque(p));
  const ativos = vendas.filter(p => !isCancelado(p));
  const soma = (l, f) => r(l.reduce((a, x) => a + f(x), 0));
  const vendido = soma(ativos, valorVenda);
  const recebido = soma(vendas, p => n(p.valorRecebido));
  const custoProduto = soma(ativos, p => n(p.custoProduto) * qtd(p));
  const custoTaxa = soma(ativos, p => n(p.custoTaxa) * qtd(p));
  const despesas = soma(caixa.filter(isDespesa), c => n(c.valor));
  return {
    pedidos: ativos.length, vendido, recebido, aReceber: soma(ativos, aReceber),
    custoProduto, custoTaxa, despesas,
    lucroDosPedidos: r(vendido - custoProduto - custoTaxa),
    lucroRecebido: r(recebido - custoProduto - custoTaxa - despesas),
  };
}
export const totaisDoMes = (db, mes) =>
  totais(db.pedidos.filter(p => p.data?.startsWith(mes)), db.caixa.filter(c => c.data?.startsWith(mes)));

export const estoque = (produtos = []) => ({
  pecas: produtos.reduce((a, p) => a + n(p.qtd), 0),
  valor: r(produtos.reduce((a, p) => a + n(p.qtd) * (n(p.custoProduto) + n(p.custoTaxa)), 0)),
});

// Devolve ao estoque a venda antiga e baixa a nova (criar, editar, cancelar, excluir).
export function ajustarEstoque(produtos, antes, depois) {
  const mov = {};
  const usa = p => p && p.vendaEstoque && p.produtoEstoqueId && !isCancelado(p);
  if (usa(antes)) mov[antes.produtoEstoqueId] = (mov[antes.produtoEstoqueId] || 0) + qtd(antes);
  if (usa(depois)) mov[depois.produtoEstoqueId] = (mov[depois.produtoEstoqueId] || 0) - qtd(depois);
  return produtos.map(p => mov[p.id] ? { ...p, qtd: Math.max(0, n(p.qtd) + mov[p.id]) } : p);
}

// Volume planejado para 2027 (jan–dez). Vale enquanto você não digitar uma meta no app.
export const PLANO_2027 = [5, 5, 6, 6, 8, 8, 10, 10, 10, 12, 12, 12];
export const metaPedidos = (meta, mes) =>
  (!meta.manual && mes.startsWith("2027-")) ? PLANO_2027[Number(mes.slice(5, 7)) - 1] : meta.pedidos;
