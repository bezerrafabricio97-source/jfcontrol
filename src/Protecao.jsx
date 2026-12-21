import { useState } from "react";
import { baixar, gerarBackup, lerBackup, sha256 } from "./lib/backup";
import { COPIA_ANTES_ATUALIZACAO, COPIA_ANTES_IMPORTACAO, DB_KEY } from "./lib/armazenamento";
import { totais, estoque } from "./lib/calculos";
import { hoje } from "./lib/datas";

const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const caixa = { background: "#fff", color: "#111", border: "1px solid #e5e7eb", borderRadius: 12, padding: 20, marginBottom: 16, maxWidth: 640 };
const botao = { padding: "10px 16px", borderRadius: 8, border: "1px solid #111", background: "#111", color: "#fff", fontWeight: 700, cursor: "pointer" };
const campo = { width: "100%", padding: 10, borderRadius: 8, border: "1px solid #d1d5db", marginBottom: 10, boxSizing: "border-box" };
const CHAVE_ULTIMO = "t11_ultimo_backup";

export function ultimoBackup() { try { return localStorage.getItem(CHAVE_ULTIMO); } catch { return null; } }

export function PaginaBackup() {
  const [msg, setMsg] = useState("");
  const [pendente, setPendente] = useState(null);
  const exportar = async (chave, sufixo = "") => {
    const bruto = localStorage.getItem(chave);
    if (!bruto) return setMsg("Não há dados para exportar.");
    const nome = `t11sports-backup-${hoje()}${sufixo}.json`;
    baixar(nome, await gerarBackup(bruto));
    if (chave === DB_KEY) localStorage.setItem(CHAVE_ULTIMO, hoje());
    setMsg(`Arquivo ${nome} enviado para a pasta de downloads.`);
  };
  const escolher = async e => {
    const arq = e.target.files[0]; e.target.value = "";
    if (!arq) return;
    try { setPendente(await lerBackup(await arq.text())); setMsg(""); }
    catch (err) { setPendente(null); setMsg(err.message); }
  };
  const restaurar = () => {
    try {
      const atual = localStorage.getItem(DB_KEY);
      if (atual) localStorage.setItem(COPIA_ANTES_IMPORTACAO, atual);
      localStorage.setItem(DB_KEY, pendente.bruto);
      location.reload();
    } catch { setMsg("Não foi possível gravar. Nada foi alterado."); }
  };
  const t = pendente && totais(pendente.db.pedidos, pendente.db.caixa);
  return (
    <div>
      <div style={caixa}>
        <h3 style={{ marginTop: 0 }}>Exportar</h3>
        <p>Último backup neste aparelho: {ultimoBackup() || "nunca"}. O arquivo tem dados de clientes: guarde em local só seu.</p>
        <button style={botao} onClick={() => exportar(DB_KEY)}>Baixar backup agora</button>{" "}
        {localStorage.getItem(COPIA_ANTES_ATUALIZACAO) &&
          <button style={botao} onClick={() => exportar(COPIA_ANTES_ATUALIZACAO, "-antes-da-atualizacao")}>Baixar cópia de antes da atualização</button>}
        {localStorage.getItem(COPIA_ANTES_IMPORTACAO) &&
          <button style={{ ...botao, marginTop: 8 }} onClick={() => exportar(COPIA_ANTES_IMPORTACAO, "-antes-da-importacao")}>Baixar dados de antes da última importação</button>}
      </div>
      <div style={caixa}>
        <h3 style={{ marginTop: 0 }}>Importar</h3>
        <p>Substitui os dados deste aparelho. Uma cópia do que está aqui é guardada antes.</p>
        <input type="file" accept="application/json,.json" onChange={escolher} />
        {t && <div style={{ marginTop: 12 }}>
          <p>Arquivo de {new Date(pendente.exportadoEm).toLocaleString("pt-BR")}: <b>{t.pedidos} pedidos</b>, vendido {brl(t.vendido)},
            recebido {brl(t.recebido)}, {pendente.db.clientes.length} clientes, estoque {estoque(pendente.db.produtos).pecas} peças.</p>
          <button style={botao} onClick={restaurar}>Substituir pelos dados do arquivo</button>{" "}
          <button style={{ ...botao, background: "#fff", color: "#111" }} onClick={() => setPendente(null)}>Cancelar</button>
        </div>}
      </div>
      {msg && <div role="status" style={caixa}>{msg}</div>}
    </div>
  );
}

export function TelaErroDados({ erro }) {
  return (
    <div style={{ height: "100vh", overflow: "auto", padding: 24, background: "#F5F6FA" }}>
      <div style={caixa}><h2 style={{ marginTop: 0 }}>Não consegui ler os dados</h2>
        <p>Nada foi apagado nem substituído. Baixe o conteúdo bruto antes de qualquer coisa. Detalhe: {erro}</p>
        <button style={botao} onClick={() => baixar(`t11sports-dados-brutos-${hoje()}.json`, localStorage.getItem(DB_KEY) || "")}>Baixar dados brutos</button>
      </div>
      <PaginaBackup />
    </div>
  );
}

// Trava de tela. A senha não fica no código; só um resumo dela neste aparelho.
// Segurança de verdade depende do servidor (fase 2).
const CHAVE_ACESSO = "t11_acesso";
export const temSenha = () => { try { return !!localStorage.getItem(CHAVE_ACESSO); } catch { return false; } };
export function TelaAcesso({ onEntrar, logo }) {
  const [novo, setNovo] = useState(!temSenha());
  const [senha, setSenha] = useState(""); const [rep, setRep] = useState(""); const [erro, setErro] = useState("");
  const enviar = async e => {
    e.preventDefault();
    if (novo) {
      if (senha.length < 8) return setErro("Use pelo menos 8 caracteres.");
      if (senha !== rep) return setErro("As senhas não são iguais.");
      const sal = crypto.randomUUID();
      localStorage.setItem(CHAVE_ACESSO, JSON.stringify({ sal, hash: await sha256(sal + senha) }));
      return onEntrar();
    }
    const { sal, hash } = JSON.parse(localStorage.getItem(CHAVE_ACESSO));
    if (await sha256(sal + senha) === hash) onEntrar(); else setErro("Senha incorreta.");
  };
  const redefinir = () => {
    if (!window.confirm("Criar uma nova senha neste aparelho? Os dados não são apagados.")) return;
    localStorage.removeItem(CHAVE_ACESSO); setNovo(true); setSenha(""); setErro("");
  };
  return (
    <div style={{ minHeight: "100vh", background: "#0d0d0d", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form onSubmit={enviar} style={{ ...caixa, width: 340, textAlign: "center" }}>
        {logo && <img src={logo} alt="T11 Sports" style={{ width: 160 }} />}
        <h2>{novo ? "Crie uma senha" : "Entrar"}</h2>
        {novo && <p style={{ fontSize: 13 }}>Use uma senha nova, diferente da antiga.</p>}
        <input style={campo} type="password" aria-label="Senha" placeholder="Senha" value={senha} onChange={e => setSenha(e.target.value)} autoFocus />
        {novo && <input style={campo} type="password" aria-label="Repita a senha" placeholder="Repita a senha" value={rep} onChange={e => setRep(e.target.value)} />}
        {erro && <p style={{ color: "#b91c1c" }}>{erro}</p>}
        <button style={{ ...botao, width: "100%" }}>{novo ? "Salvar e entrar" : "Entrar"}</button>
        {!novo && <p><button type="button" onClick={redefinir} style={{ background: "none", border: "none", color: "#6b7280", cursor: "pointer" }}>Esqueci a senha</button></p>}
      </form>
    </div>
  );
}
