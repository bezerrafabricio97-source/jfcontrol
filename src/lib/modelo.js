// Modelo de dados v3. A migração só ACRESCENTA: nenhum campo ou coleção antiga é apagado.
import { hoje, diasDesde, mesAtual } from "./datas";
import { r, isEstoque } from "./calculos";

export const STATUS = ["A Fazer", "Em transporte", "Entregue"];
// Custo base de uma camisa comprada; só entra depois da compra.
export const CUSTO_CAMISA = 46, TAXA_CAMISA = 34;
// Status das versões anteriores. "Cancelado" fica como está para não reativar pedido.
const SIMPLES = { "Reservado": "A Fazer", "Confirmado": "A Fazer", "Lista de Espera": "A Fazer", "Atrasado": "A Fazer",
  "Comprado": "Em transporte", "Chegou": "Em transporte", "Pedido Feito": "Em transporte", "Em Transporte": "Em transporte" };
const simplificar = db => ({ ...db, pedidos: db.pedidos.map(p => SIMPLES[p.status] ? { ...p, status: SIMPLES[p.status] } : p) });
export const comCusto = p => (p.status === "A Fazer" || p.status === "Cancelado" || Number(p.custoProduto) > 0) ? p
  : { ...p, custoProduto: CUSTO_CAMISA, custoTaxa: Number(p.custoTaxa) || TAXA_CAMISA };
export const ORIGENS = ["Grupo", "Futebol", "Indicação", "Outro"];
export const ETAPAS = ["Interessado", "Conversando no privado", "Comprou", "Recomprou"];
export const TAMANHOS = ["P", "M", "G", "GG", "XGG"];
export const REGRAS = {
  retirada: 200, retiradaAcima: 1000, caixaMinimo: 460, caixaAlvo: 828, estoqueMaximo: 4, loteMin: 5, loteMax: 9,
  diaFecha: 10, diaCompra: 12, diaExtensao: 15, preco: 159.97, precoSobMedida: 180,
  precoRevenda: 120, revendaMinimo: 3, custoReferencia: 92, despesaReferencia: 60,
  contatosSemana: 5, plano2027: [5, 5, 6, 6, 8, 8, 10, 10, 10, 12, 12, 12],
};
const chave = s => String(s || "").trim().toLowerCase();
export const novoId = db => { db.nextId = (Number(db.nextId) || 1000) + 1; return db.nextId; };
export const dbVazio = () => ({ pedidos: [], produtos: [], caixa: [], clientes: [], nextId: 100 });

export const origemCurta = o => /grupo/i.test(o) ? "Grupo" : /futebol/i.test(o) ? "Futebol" : /indica/i.test(o) ? "Indicação" : "Outro";

export function migrar(entrada) {
  const db = { ...dbVazio(), ...entrada };
  db.regras = { ...REGRAS, ...(db.regras || {}) };
  if (db.modelo === 3) return simplificar(db);
  db.clientes = db.clientes.map(c => ({ ...c }));
  const porNome = new Map(db.clientes.map(c => [chave(c.nome), c]));
  db.pedidos = db.pedidos.map(p => {
    const n = { ...p, statusAntigo: p.status, status: SIMPLES[p.status] || (STATUS.includes(p.status) || p.status === "Cancelado" ? p.status : "A Fazer") };
    if (!isEstoque(p) && chave(p.cliente)) {
      let c = porNome.get(chave(p.cliente));
      if (!c) {
        c = { id: novoId(db), nome: String(p.cliente).trim(), telefone: p.telefone || "", origem: origemCurta(p.captacao) };
        db.clientes.push(c); porNome.set(chave(c.nome), c);
      }
      n.clienteId = c.id;
    }
    // A data real do recebimento não era registrada: assume a do pedido e marca como estimada.
    n.pagamentos = p.pagamentos || (Number(p.valorRecebido) > 0
      ? [{ valor: r(p.valorRecebido), data: p.data, dataEstimada: true }] : []);
    if (!isEstoque(p) && !p.loteId) n.loteId = n.status === "A Fazer" ? mesAtual() : String(p.data || "").slice(0, 7);
    return n;
  });
  db.modelo = 3;
  return db;
}

// Mudança de status com histórico.
export function mudarStatus(p, status, data = hoje()) {
  if (p.status === status) return p;
  return { ...p, status, historico: [...(p.historico || []), { data, texto: `${p.status} → ${status}` }],
    ...(status === "Entregue" ? { entregueEm: data } : {}) };
}
export function pagar(p, valor, data = hoje()) {
  const pagamentos = [...(p.pagamentos || []), { valor: r(valor), data }];
  const valorRecebido = r(pagamentos.reduce((a, x) => a + x.valor, 0));
  const novo = { ...p, pagamentos, valorRecebido };
  return novo;
}
export const diasNoStatus = p => diasDesde(p.historico?.at(-1)?.data || p.data) ?? 0;

// Mantém cliente, lote, pagamentos e histórico em dia quando um pedido é salvo pelas telas.
export function aoSalvar(antes, p, data = hoje()) {
  let n = { ...p };
  if (isEstoque(n)) return n;
  if (!antes) {
    n.loteId = String(n.data || data).slice(0, 7);
    n.pagamentos = Number(n.valorRecebido) > 0 ? [{ valor: r(n.valorRecebido), data }] : [];
    return comCusto(n);
  }
  const dif = r((Number(n.valorRecebido) || 0) - (Number(antes.valorRecebido) || 0));
  if (dif) n.pagamentos = [...(antes.pagamentos || []), { valor: dif, data }];
  if (antes.status !== n.status) n = { ...mudarStatus({ ...n, status: antes.status }, n.status, data) };
  return antes.status !== n.status ? comCusto(n) : n;
}
