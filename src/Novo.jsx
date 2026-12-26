// Telas acrescentadas ao app: Hoje, Captação, Lote, Contagem do caixa e Regras.
import { useState } from "react";
import { valorRetirada, resumoHoje, lote, caixaAtual, podeRetirar, sobra, funil, contatosDaSemana } from "./lib/regras";
import { mudarStatus, comCusto, ETAPAS, ORIGENS, origemCurta } from "./lib/modelo";
import { mensagem, linkWhats } from "./lib/mensagens";
import { hoje, isoLocal } from "./lib/datas";
import { r, isCancelado, isEstoque, aReceber } from "./lib/calculos";

const brl = v => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = v => Number(String(v).replace(",", ".")) || 0;
const VINHO = "#5c1c2d";
const cartao = { background: "#fff", color: "#111", border: "1px solid #e5e7eb", borderRadius: 12, padding: 20, marginBottom: 16 };
const titulo = { fontWeight: 800, fontSize: 15, marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 };
const btn = { padding: "8px 14px", borderRadius: 8, border: `1px solid ${VINHO}`, background: VINHO, color: "#fff", fontWeight: 700, fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap" };
const entrada = { padding: "9px 12px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: 14, minWidth: 0 };
const linha = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0", borderTop: "1px solid #f0f0f0" };
const grade = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginBottom: 16 };
const abrir = (tel, texto) => window.open(linkWhats(tel, texto), "_blank", "noopener");

function Numero({ rotulo, valor, nota, cor }) {
  return <div style={{ ...cartao, marginBottom: 0, borderTop: `4px solid ${cor || "#111"}` }}>
    <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 700, textTransform: "uppercase" }}>{rotulo}</div>
    <div style={{ fontSize: 24, fontWeight: 800 }}>{valor}</div><div style={{ fontSize: 12, color: "#6b7280" }}>{nota}</div></div>;
}

export function PageHoje({ db, setDb, onNavigate }) {
  const h = resumoHoje(db), g = db.regras;
  const [rev, setRev] = useState(null);
  const [adiando, setAdiando] = useState(null);
  const daqui = dias => { const d = new Date(); d.setDate(d.getDate() + dias); return isoLocal(d); };
  const [data, setData] = useState(daqui(30));
  const abrirAdiar = id => { setAdiando(id); setData(daqui(30)); };
  // Cobrança do saldo e entrada de 50% têm datas separadas.
  const CAMPO = { cobranca: "combinadoAte", confirma: "entradaAte" };
  const marcarData = (id, campo, quando) => { setDb(d => ({ ...d, pedidos: d.pedidos.map(p => p.id === id ? { ...p, [campo]: quando } : p) })); setAdiando(null); };
  const depois = d => d > isoLocal(new Date());
  const agendadas = db.pedidos.filter(p => !isCancelado(p) && !isEstoque(p)).flatMap(p => [
    ...(aReceber(p) > 0 && depois(p.combinadoAte) ? [{ p, campo: CAMPO.cobranca, data: p.combinadoAte, rotulo: `saldo de ${brl(aReceber(p))}`, botao: "Cobrar hoje" }] : []),
    ...(p.status === "A Fazer" && depois(p.entradaAte) ? [{ p, campo: CAMPO.confirma, data: p.entradaAte, rotulo: "entrada de 50%", botao: "Confirmar hoje" }] : []),
  ]).sort((a, b) => a.data.localeCompare(b.data));
  const agir = a => {
    if (a.ir === "revisao") return setRev({ vendeu: "", travou: "", proximo: "" });
    if (a.mensagem) {
      const p = db.pedidos.find(x => x.id === a.pedidoId), c = db.clientes.find(x => x.id === p.clienteId);
      abrir(c?.telefone || p.telefone, mensagem(a.mensagem, p));
      if (CAMPO[a.mensagem]) abrirAdiar(p.id + a.mensagem);
      if (a.mensagem === "posvenda") setDb(d => ({ ...d, pedidos: d.pedidos.map(x => x.id === p.id ? { ...x, posVendaEm: hoje() } : x) }));
      return;
    }
    onNavigate({ financeiro: "caixa", clientes: "crm" }[a.ir] || a.ir);
  };
  return <div>
    <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 14, borderLeft: `5px solid ${VINHO}`, paddingLeft: 12 }} role="status">{h.frase}</div>
    <div style={grade}>
      <Numero rotulo="Próximo lote" valor={`${Math.min(h.lote.vagas, g.loteMin)} de ${g.loteMin}`} nota={h.lote.faltam ? `faltam ${h.lote.faltam}` : "pronto para fazer"} />
      <Numero rotulo="Caixa" valor={h.caixa === null ? "—" : brl(h.caixa)} nota={`mínimo ${brl(g.caixaMinimo)}`} cor={h.caixa !== null && h.caixa < g.caixaMinimo ? "#dc2626" : VINHO} />
      <Numero rotulo="Lucro do mês" valor={brl(h.lucro)} />
      <Numero rotulo="A receber vencido" valor={brl(h.totalVencido)} nota={`${h.qtdVencidos} pedido(s)`} cor={h.totalVencido > 0 ? "#dc2626" : "#16a34a"} />
    </div>
    <div style={cartao}><div style={titulo}>O que fazer hoje</div>
      {h.acoes.length === 0 && <p style={{ color: "#6b7280" }}>Nada pendente.</p>}
      {h.acoes.map((a, i) => <div key={i} style={{ ...linha, flexWrap: "wrap", gap: 8 }}><div style={{ flex: 1, minWidth: 180 }}><b>{a.titulo}</b><div style={{ fontSize: 12.5, color: "#6b7280" }}>{a.detalhe}</div></div>
        {CAMPO[a.mensagem] && <button style={{ ...btn, background: "#fff", color: VINHO, border: `1px solid ${VINHO}` }} onClick={() => abrirAdiar(a.pedidoId + a.mensagem)}>{a.mensagem === "cobranca" ? "Cobrar" : "Confirmar"} em outra data</button>}
        <button style={btn} onClick={() => agir(a)}>{a.botao}</button>
        {CAMPO[a.mensagem] && adiando === a.pedidoId + a.mensagem && <div style={{ width: "100%", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 13 }}>Lembrar de novo em</span>
          <input type="date" style={entrada} aria-label="Nova data" min={daqui(1)} value={data} onChange={e => setData(e.target.value)} />
          <button style={btn} onClick={() => data > isoLocal(new Date()) && marcarData(a.pedidoId, CAMPO[a.mensagem], data)}>Guardar data</button></div>}
      </div>)}
      {agendadas.length > 0 && <details style={{ marginTop: 12 }}><summary style={{ cursor: "pointer", fontWeight: 700 }}>Arquivadas com data ({agendadas.length})</summary>
        {agendadas.map(x => <div key={x.p.id + x.campo} style={linha}><div style={{ flex: 1 }}><b>{x.p.cliente}</b> · {x.rotulo}<div style={{ fontSize: 12.5, color: "#6b7280" }}>volta em {x.data.split("-").reverse().join("/")}</div></div>
          <button style={{ ...btn, background: "#fff", color: VINHO, border: `1px solid ${VINHO}` }} onClick={() => marcarData(x.p.id, x.campo, isoLocal(new Date()))}>{x.botao}</button></div>)}
      </details>}
    </div>
    {rev && <div style={cartao}><div style={titulo}>Revisão da semana</div>
      {[["vendeu", "O que vendeu?"], ["travou", "O que travou?"], ["proximo", "Próximo passo"]].map(([k, l]) =>
        <label key={k} style={{ display: "block", marginBottom: 8, fontSize: 13 }}>{l}<textarea style={{ ...entrada, width: "100%" }} value={rev[k]} onChange={e => setRev({ ...rev, [k]: e.target.value })} /></label>)}
      <button style={btn} onClick={() => { setDb(d => ({ ...d, revisoes: [...(d.revisoes || []), { ...rev, data: hoje() }] })); setRev(null); }}>Salvar revisão</button></div>}
  </div>;
}

export function PageCaptacao({ db, setDb }) {
  const [f, setF] = useState({ nome: "", telefone: "", origem: "Grupo" });
  const semana = contatosDaSemana(db), meta = db.regras.contatosSemana;
  const salvar = e => {
    e.preventDefault();
    if (!f.nome.trim()) return;
    setDb(d => {
      const id = d.clientes.reduce((m, c) => Math.max(m, c.id), Number(d.nextId) || 0) + 1;
      return { ...d, nextId: id, clientes: [...d.clientes, { id, nome: f.nome.trim(), telefone: f.telefone, origem: f.origem, status: "Ativo", estagioComercial: "Interessado", cidade: "", instagram: "", observacoes: "", creditoLimite: 0, valorEmAberto: 0, situacaoPagamento: "Neutro", criadoEm: hoje(), timeline: [] }] };
    });
    setF({ nome: "", telefone: "", origem: f.origem });
  };
  const leads = db.clientes.filter(c => ETAPAS.indexOf(funil(db, c)) < 2 && c.estagioComercial !== "Cliente");
  return <div>
    <div style={grade}><Numero rotulo="Contatos na semana" valor={`${semana} de ${meta}`} cor={VINHO} />
      {ETAPAS.map(x => <Numero key={x} rotulo={x} valor={db.clientes.filter(c => funil(db, c) === x).length} />)}</div>
    <div style={cartao}><div style={titulo}>Registrar contato</div>
      <form onSubmit={salvar} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input style={entrada} aria-label="Nome" placeholder="Nome" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} required />
        <input style={entrada} aria-label="WhatsApp" placeholder="WhatsApp com DDD" inputMode="tel" value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} />
        <select style={entrada} aria-label="Origem" value={f.origem} onChange={e => setF({ ...f, origem: e.target.value })}>{ORIGENS.map(o => <option key={o}>{o}</option>)}</select>
        <button style={btn}>Adicionar</button></form></div>
    <div style={cartao}><div style={titulo}>Para conversar</div>
      {leads.length === 0 && <p style={{ color: "#6b7280" }}>Nenhum interessado aberto.</p>}
      {leads.map(c => <div key={c.id} style={linha}><div><b>{c.nome}</b><div style={{ fontSize: 12.5, color: "#6b7280" }}>{funil(db, c)} · {origemCurta(c.origem || "")}</div></div>
        <button style={btn} onClick={() => { abrir(c.telefone, `Oi, ${c.nome.split(" ")[0]}! Qual time e tamanho de camisa você procura?`); setDb(d => ({ ...d, clientes: d.clientes.map(x => x.id === c.id ? { ...x, etapa: ETAPAS[1] } : x) })); }}>Chamar</button></div>)}</div>
    <div style={cartao}><div style={titulo}>Por origem</div>{ORIGENS.map(o => {
      const g = db.clientes.filter(c => origemCurta(c.origem || "") === o);
      return <div key={o} style={linha}><b>{o}</b><span>{g.length} contatos · {g.filter(c => ETAPAS.indexOf(funil(db, c)) >= 2).length} compraram</span></div>;
    })}</div>
  </div>;
}

export function CartaoLote({ db, setDb }) {
  const l = lote(db), tam = db.regras.loteMin;
  const item = p => <div key={p.id} style={linha}><span><b>{p.cliente}</b> · {p.time} {p.tamanho}{(p.qtd || 1) > 1 ? ` · ${p.qtd} un.` : ""}</span>
    <span style={{ fontSize: 12, color: (Number(p.valorRecebido) || 0) >= r((p.precoVenda || 0) * (p.qtd || 1) / 2) ? "#16a34a" : "#b45309" }}>
      {(Number(p.valorRecebido) || 0) >= r((p.precoVenda || 0) * (p.qtd || 1) / 2) ? "entrada paga" : "sem entrada"}</span></div>;
  const fazer = () => {
    const semEntrada = l.grupo.filter(p => (Number(p.valorRecebido) || 0) < r((p.precoVenda || 0) * (p.qtd || 1) / 2)).length;
    if (!window.confirm(`Fazer o lote com ${l.grupo.length} pedido(s)?${semEntrada ? ` Atenção: ${semEntrada} sem entrada de 50%.` : ""} O custo sai do caixa.`)) return;
    const ids = new Set(l.grupo.map(p => p.id)), num_ = l.feitos.length + 1;
    const comprar = p => comCusto(mudarStatus(p, "Em transporte"));
    const custo = r(l.grupo.reduce((a, p) => a + comprar(p).custoProduto * (p.qtd || 1), 0));
    setDb(d => ({ ...d, nextId: d.nextId + 1, pedidos: d.pedidos.map(p => ids.has(p.id) ? { ...comprar(p), loteNum: num_ } : p),
      caixa: [...d.caixa, { id: d.nextId + 1, data: hoje(), registradoEm: new Date().toISOString(), tipo: "Saída", categoria: "Produto / Estoque", descricao: `Compra do Lote ${num_}`, valor: custo, jaNoPedido: true }] }));
  };
  return <div style={{ ...cartao, marginTop: 16 }}>
    <div style={titulo}><span>Próximo lote: {Math.min(l.vagas, tam)} de {tam}</span>
      <button style={{ ...btn, opacity: l.faltam ? 0.4 : 1 }} disabled={l.faltam > 0} onClick={fazer}>Fazer o lote</button></div>
    <div style={{ display: "flex", gap: 6, marginBottom: 8 }} aria-hidden="true">{Array.from({ length: tam }, (_, i) =>
      <div key={i} style={{ flex: 1, height: 10, borderRadius: 6, background: i < l.vagas ? VINHO : "#eee" }} />)}</div>
    {l.grupo.length === 0 ? <p style={{ color: "#6b7280", margin: 0 }}>Os pedidos novos aparecem aqui.</p> : l.grupo.map(item)}
    {l.vagas > tam && <p style={{ fontSize: 12, color: "#6b7280" }}>Os demais pedidos ficam para o lote seguinte.</p>}
    {[...l.feitos].reverse().map(f => <details key={f.num} style={{ marginTop: 12 }}><summary style={{ cursor: "pointer", fontWeight: 700 }}>Lote {f.num} · {f.itens.length} pedido(s)</summary>{f.itens.map(item)}</details>)}
  </div>;
}

export function PageNotas({ db, setDb }) {
  const [texto, setTexto] = useState(""), [tipo, setTipo] = useState("Para fazer");
  const notas = db.notas || [];
  const salvar = e => {
    e.preventDefault();
    if (!texto.trim()) return;
    setDb(d => ({ ...d, nextId: d.nextId + 1, notas: [{ id: d.nextId + 1, tipo, texto: texto.trim(), data: hoje() }, ...(d.notas || [])] }));
    setTexto("");
  };
  const trocar = fn => setDb(d => ({ ...d, notas: fn(d.notas || []) }));
  return <div>
    <form onSubmit={salvar} style={{ ...cartao, display: "flex", gap: 8, flexWrap: "wrap" }}>
      <input style={{ ...entrada, flex: 1, minWidth: 200 }} aria-label="Anotação" placeholder="Escreva uma ideia ou o que precisa fazer" value={texto} onChange={e => setTexto(e.target.value)} />
      <select style={entrada} aria-label="Tipo" value={tipo} onChange={e => setTipo(e.target.value)}><option>Para fazer</option><option>Ideia</option></select>
      <button style={btn}>Guardar</button></form>
    {["Para fazer", "Ideia"].map(t => <div key={t} style={cartao}><div style={titulo}>{t === "Ideia" ? "Ideias" : t}</div>
      {notas.filter(x => x.tipo === t).length === 0 && <p style={{ color: "#6b7280", margin: 0 }}>Nada aqui.</p>}
      {notas.filter(x => x.tipo === t).sort((a, b) => !!a.feito - !!b.feito).map(x => <div key={x.id} style={linha}>
        <label style={{ display: "flex", gap: 10, flex: 1, textDecoration: x.feito ? "line-through" : "none", color: x.feito ? "#9ca3af" : "#111" }}>
          <input type="checkbox" checked={!!x.feito} onChange={() => trocar(l => l.map(y => y.id === x.id ? { ...y, feito: !y.feito } : y))} />{x.texto}</label>
        <button aria-label="Excluir" style={{ ...btn, background: "#fff", color: VINHO }} onClick={() => { if (window.confirm("Excluir anotação?")) trocar(l => l.filter(y => y.id !== x.id)); }}>×</button></div>)}
    </div>)}
  </div>;
}

export function MetaCaixa({ db }) {
  const g = db.regras, cx = caixaAtual(db), alvo = g.retiradaAcima + g.retirada, valor = valorRetirada(db);
  return <div style={cartao}><div style={titulo}><span>Meta do caixa: passar de {brl(g.retiradaAcima)}</span><span>{cx === null ? "conte o caixa" : brl(cx)}</span></div>
    <div style={{ height: 10, background: "#eee", borderRadius: 6 }}><div style={{ height: 10, borderRadius: 6, background: VINHO, width: `${Math.max(0, Math.min(100, (cx || 0) / g.retiradaAcima * 100))}%` }} /></div>
    <div style={{ fontSize: 12.5, color: "#6b7280", marginTop: 8 }}>{cx === null ? "Informe o saldo no Financeiro." : valor > 0 ? `No dia 1 dá para retirar ${brl(valor)}.` : `Faltam ${brl(r(g.retiradaAcima - cx))} para começar a retirar; ${brl(r(alvo - cx))} para a retirada cheia de ${brl(g.retirada)}.`}</div></div>;
}

export function CartaoCaixaReal({ db, setDb }) {
  const [saldo, setSaldo] = useState("");
  const cx = caixaAtual(db), ret = podeRetirar(db);
  return <div style={cartao}><div style={titulo}><span>Caixa real: {cx === null ? "ainda não contado" : brl(cx)}</span>
    <button style={{ ...btn, opacity: ret.pode ? 1 : 0.4 }} disabled={!ret.pode} title={ret.motivo} onClick={() => setDb(d => ({ ...d, nextId: d.nextId + 1, caixa: [...d.caixa, { id: d.nextId + 1, data: hoje(), registradoEm: new Date().toISOString(), tipo: "Saída", categoria: "Outros", descricao: "Retirada do mês", retirada: true, valor: ret.valor, jaNoPedido: true }] }))}>{ret.pode ? `Registrar retirada de ${brl(ret.valor)}` : "Registrar retirada"}</button></div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><input style={entrada} inputMode="decimal" aria-label="Saldo contado" placeholder="Dinheiro contado hoje" value={saldo} onChange={e => setSaldo(e.target.value)} />
      <button style={btn} onClick={() => { if (saldo.trim()) { setDb(d => ({ ...d, caixaConferido: { valor: num(saldo), data: hoje(), registradoEm: new Date().toISOString() } })); setSaldo(""); } }}>Salvar saldo</button></div>
    {cx !== null && <div style={{ marginTop: 10, fontSize: 13 }}>{sobra(db).map(s => <div key={s.nome}>{s.ok ? "✓" : "○"} {s.nome}</div>)}</div>}
    {!ret.pode && <div style={{ fontSize: 12, color: "#6b7280", marginTop: 8 }}>{ret.motivo}</div>}</div>;
}

const CAMPOS = { retirada: "Retirada máxima (dia 1)", retiradaAcima: "Retirar o que passar de", caixaMinimo: "Caixa mínimo", estoqueMaximo: "Estoque máximo", loteMin: "Pedidos por lote", preco: "Preço padrão", custoReferencia: "Custo de referência", contatosSemana: "Contatos por semana" };
export function CartaoRegras({ db, setDb }) {
  const [f, setF] = useState(db.regras);
  return <div style={{ ...cartao, maxWidth: 640 }}><div style={titulo}>Regras do negócio</div>
    <div style={grade}>{Object.entries(CAMPOS).map(([k, l]) => <label key={k} style={{ fontSize: 12, color: "#6b7280" }}>{l}<input style={{ ...entrada, width: "100%" }} inputMode="decimal" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}</div>
    <button style={btn} onClick={() => setDb(d => ({ ...d, regras: { ...d.regras, ...Object.fromEntries(Object.keys(CAMPOS).map(k => [k, num(f[k])])) } }))}>Salvar regras</button>
    <p style={{ fontSize: 12, color: "#6b7280" }}>Volume 2027 (jan–dez): {db.regras.plano2027.join(", ")}.</p></div>;
}

// Quem deve, quanto e quando paga. A data é a mesma usada pela cobrança no Hoje.
export function Devedores({ db, setDb }) {
  const grupos = new Map();
  db.pedidos.filter(p => aReceber(p) > 0).forEach(p => {
    const k = p.clienteId || String(p.cliente).trim().toLowerCase();
    if (!grupos.has(k)) grupos.set(k, { k, nome: String(p.cliente).trim(), itens: [] });
    grupos.get(k).itens.push(p);
  });
  const lista = [...grupos.values()].map(g => ({ ...g, total: r(g.itens.reduce((a, p) => a + aReceber(p), 0)),
    data: g.itens.map(p => p.combinadoAte).filter(Boolean).sort()[0] || "" }))
    .sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999") || b.total - a.total);
  const marcar = (g, data) => { const ids = new Set(g.itens.map(p => p.id)); setDb(d => ({ ...d, pedidos: d.pedidos.map(p => ids.has(p.id) ? { ...p, combinadoAte: data } : p) })); };
  const cobrar = g => {
    const c = db.clientes.find(x => x.id === g.itens[0].clienteId);
    abrir(c?.telefone || g.itens[0].telefone, `Oi, ${g.nome.split(" ")[0]}! Tudo bem? Passando para lembrar do saldo de ${brl(g.total)}. Pode ser por Pix?`);
  };
  if (!lista.length) return <p style={{ color: "#6b7280", margin: "14px 0 0" }}>Ninguém devendo.</p>;
  return <div style={{ marginTop: 14 }}>{lista.map(g => <div key={g.k} style={{ ...linha, flexWrap: "wrap" }}>
    <div style={{ flex: 1, minWidth: 180 }}><b>{g.nome}</b> · <b style={{ color: "#b45309" }}>{brl(g.total)}</b>
      <div style={{ fontSize: 12.5, color: "#6b7280" }}>{g.itens.map(p => `${String(p.time || "pedido").trim()} ${p.tamanho || ""}`.trim()).join(", ")}</div></div>
    <label style={{ fontSize: 12, color: "#6b7280" }}>Paga em <input type="date" style={entrada} value={g.data} onChange={e => marcar(g, e.target.value)} /></label>
    <button style={btn} onClick={() => cobrar(g)}>Cobrar</button></div>)}</div>;
}
