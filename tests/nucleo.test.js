import { test, expect } from "vitest";
import { totais, estoque, ajustarEstoque, aReceber, metaPedidos } from "../src/lib/calculos";
import { isoLocal, mesPrev, diasDesde } from "../src/lib/datas";
import { carregar, salvar, DB_KEY, COPIA_ANTES_ATUALIZACAO } from "../src/lib/armazenamento";
import { gerarBackup, lerBackup } from "../src/lib/backup";

const memoria = (ini = {}) => ({ m: { ...ini }, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); } });
const vazio = () => ({ pedidos: [], produtos: [], caixa: [], clientes: [] });
const pedido = { precoVenda: 159.97, valorRecebido: 80, custoProduto: 60, custoTaxa: 30, status: "A Fazer" };

test("despesa marcada como já no pedido não conta em dobro", () => {
  const caixa = [{ tipo: "Saída", valor: 90, jaNoPedido: true }, { tipo: "Saída", valor: 7 }, { tipo: "Entrada", valor: 50 }];
  const t = totais([pedido], caixa);
  expect([t.vendido, t.recebido, t.aReceber, t.despesas, t.lucroRecebido]).toEqual([159.97, 80, 79.97, 7, -17]);
});
test("cancelado e pedido de estoque ficam fora de venda e custo", () => {
  const t = totais([{ ...pedido, status: "Cancelado", valorRecebido: 20 }, { ...pedido, paraEstoque: true }], []);
  expect([t.vendido, t.custoProduto, t.aReceber, t.recebido]).toEqual([0, 0, 0, 20]);
  expect(aReceber({ ...pedido, valorRecebido: 200 })).toBe(0);
});
test("estoque usa produto mais taxa", () => {
  expect(estoque([{ qtd: 2, custoProduto: 41.5, custoTaxa: 20 }])).toEqual({ pecas: 2, valor: 123 });
});
test("estoque volta ao excluir, cancelar ou trocar a peça", () => {
  const p = [{ id: 1, qtd: 0 }, { id: 2, qtd: 1 }];
  const venda = { vendaEstoque: true, produtoEstoqueId: 1, qtd: 1, status: "Entregue" };
  expect(ajustarEstoque(p, venda, null)[0].qtd).toBe(1);
  expect(ajustarEstoque(p, venda, { ...venda, status: "Cancelado" })[0].qtd).toBe(1);
  expect(ajustarEstoque(p, venda, { ...venda, produtoEstoqueId: 2 }).map(x => x.qtd)).toEqual([1, 0]);
  expect(ajustarEstoque(p, venda, venda).map(x => x.qtd)).toEqual([0, 1]);
});
test("datas no fuso local", () => {
  const noite = new Date(2026, 11, 31, 23, 30);
  expect(isoLocal(noite)).toBe("2026-12-31");
  expect(mesPrev(new Date(2027, 2, 31))).toBe("2027-02");
  expect(diasDesde("2026-12-30", noite)).toBe(1);
});
test("dado ilegível nunca é substituído", () => {
  const s = memoria({ [DB_KEY]: "{quebrado" });
  const x = carregar(s, vazio, d => d);
  expect(x.db).toBeNull();
  expect(s.getItem(DB_KEY)).toBe("{quebrado");
  expect(s.getItem(COPIA_ANTES_ATUALIZACAO)).toBe("{quebrado");
});
test("sem dado começa vazio; falha de gravação é avisada", () => {
  expect(carregar(memoria(), vazio, d => d).db.produtos).toEqual([]);
  expect(salvar({ setItem() { throw new Error("cheio"); } }, {})).toBe(false);
});
test("backup vai e volta e recusa arquivo alterado", async () => {
  const bruto = JSON.stringify(vazio());
  const arq = await gerarBackup(bruto);
  expect((await lerBackup(arq)).bruto).toBe(bruto);
  await expect(lerBackup(arq.replace("pedidos", "pedidoz"))).rejects.toThrow("alterado");
});
test("meta de 2027 segue o plano até ser editada", () => {
  expect(metaPedidos({ pedidos: 5 }, "2027-05")).toBe(8);
  expect(metaPedidos({ pedidos: 5 }, "2026-12")).toBe(5);
  expect(metaPedidos({ pedidos: 7, manual: true }, "2027-05")).toBe(7);
});
