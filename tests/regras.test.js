import { test, expect } from "vitest";
import { migrar, pagar, mudarStatus, dbVazio, aoSalvar } from "../src/lib/modelo";
import { caixaAtual, lote, podeRetirar, resumoHoje, vencido, metaDoMes, entradaPendente } from "../src/lib/regras";
import { linkWhats } from "../src/lib/mensagens";

const dia = new Date(2027, 0, 9, 12);
const antigo = () => ({ ...dbVazio(), ecossistema: { x: 1 }, tarefas: [1, 2], clientes: [{ id: 1, nome: "Ana" }],
  pedidos: [{ id: 2, cliente: "ana", data: "2026-12-01", status: "A Fazer", precoVenda: 100, valorRecebido: 50 },
    { id: 3, cliente: "Bia", data: "2026-11-01", status: "Entregue", precoVenda: 100, valorRecebido: 40 }] });

test("migração só acrescenta e é estável", () => {
  const d = migrar(antigo());
  expect(d.ecossistema).toEqual({ x: 1 });
  expect(d.tarefas).toEqual([1, 2]);
  expect(d.pedidos.map(p => [p.status, p.statusAntigo])).toEqual([["A Fazer", "A Fazer"], ["Entregue", "Entregue"]]);
  expect(d.pedidos[0].clienteId).toBe(1);
  expect(d.clientes).toHaveLength(2);
  expect(migrar(d).pedidos).toEqual(d.pedidos);
});
test("entrada de 50% confirma a reserva", () => {
  const p = { status: "A Fazer", precoVenda: 159.97, pagamentos: [] };
  expect(pagar(p, 50).status).toBe("A Fazer");
  expect(pagar(p, 79.99).status).toBe("A Fazer");
  expect(mudarStatus(p, "Entregue", "2027-01-02").entregueEm).toBe("2027-01-02");
});
test("caixa parte do saldo contado", () => {
  const d = migrar(dbVazio());
  expect(caixaAtual(d)).toBeNull();
  d.caixaConferido = { valor: 700, data: "2027-01-05", registradoEm: "2027-01-05T10:00:00Z" };
  d.pedidos = [{ pagamentos: [{ valor: 999, data: "2027-01-01" }, { valor: 80, data: "2027-01-06" }] }];
  d.caixa = [{ tipo: "Saída", valor: 30, data: "2027-01-07" }];
  expect(caixaAtual(d)).toBe(750);
  const dia1 = new Date(2027, 1, 1);
  d.caixaConferido.valor = 1070; // saldo vira 1120
  expect(podeRetirar(d, dia1).valor).toBe(120);
  expect(podeRetirar(d, new Date(2027, 1, 2)).pode).toBe(false);
  d.caixaConferido.valor = 5000;
  expect(podeRetirar(d, dia1).valor).toBe(200);
  d.caixaConferido.valor = 600;
  expect(podeRetirar(d, dia1).pode).toBe(false);
});
test("lote conta só quem pagou; vencidos e ações do dia", () => {
  const d = migrar(antigo());
  d.regras.loteDesde = "2000-01-01";
  expect(lote(d).vagas).toBe(1);
  expect(lote(d).faltam).toBe(4);
  const cheio = { ...d, pedidos: Array.from({ length: 7 }, (_, i) => ({ ...d.pedidos[0], id: 10 + i })) };
  expect(lote(cheio).grupo).toHaveLength(5);
  expect(vencido(d.pedidos[1], dia)).toBe(true);
  const h = resumoHoje(d, dia);
  expect(h.acoes.length).toBeLessThanOrEqual(5);
  expect(h.acoes[0].titulo).toContain("caixa");
  expect(h.totalVencido).toBe(60);
  expect(metaDoMes(d, "2027-07")).toBe(10);
});
test("link do WhatsApp com DDI", () => {
  expect(linkWhats("(71) 90000-0000", "oi")).toBe("https://wa.me/5571900000000?text=oi");
});

test("entrada de 50% arquivada só volta na data", () => {
  const dia = new Date(2026, 11, 25);
  expect(entradaPendente({ status: "A Fazer", precoVenda: 100 }, dia)).toBe(true);
  expect(entradaPendente({ status: "A Fazer", precoVenda: 100, entradaAte: "2027-01-05" }, dia)).toBe(false);
  expect(entradaPendente({ status: "A Fazer", precoVenda: 100, entradaAte: "2026-12-25" }, dia)).toBe(true);
  expect(entradaPendente({ status: "Em transporte", precoVenda: 100 }, dia)).toBe(false);
});

test("três status e custo só depois da compra", () => {
  const d = migrar({ ...dbVazio(), modelo: 3, pedidos: ["Confirmado", "Comprado", "Cancelado"].map((status, id) => ({ id, status })) });
  expect(d.pedidos.map(p => p.status)).toEqual(["A Fazer", "Em transporte", "Cancelado"]);
  const novo = aoSalvar(null, { status: "A Fazer", custoProduto: 0, custoTaxa: 0, precoVenda: 160 });
  expect(novo.custoProduto).toBe(0);
  expect(aoSalvar(novo, { ...novo, status: "Em transporte" })).toMatchObject({ custoProduto: 46, custoTaxa: 34 });
});
