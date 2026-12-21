export const DB_KEY = "jfcontrol_db";
export const CHAVES_ANTIGAS = ["t11sports_v6", "t11_db", "jfcontrol"];
export const COPIA_ANTES_ATUALIZACAO = "jfcontrol_db_antes_v2";
export const COPIA_ANTES_IMPORTACAO = "jfcontrol_db_antes_importacao";

// Regra: se existe dado e não deu para ler, devolve erro e NÃO cria base vazia por cima.
export function carregar(storage, vazio, migrar) {
  try {
    for (const k of [DB_KEY, ...CHAVES_ANTIGAS]) {
      const bruto = storage.getItem(k);
      if (bruto == null) continue;
      if (!storage.getItem(COPIA_ANTES_ATUALIZACAO)) storage.setItem(COPIA_ANTES_ATUALIZACAO, bruto);
      const lido = JSON.parse(bruto);
      if (!lido || typeof lido !== "object" || !Array.isArray(lido.pedidos)) throw new Error("formato inesperado");
      return { db: migrar(lido), erro: null };
    }
    return { db: migrar(vazio()), erro: null };
  } catch (e) {
    return { db: null, erro: e.message || String(e) };
  }
}
export function salvar(storage, db) {
  try { storage.setItem(DB_KEY, JSON.stringify(db)); return true; } catch { return false; }
}
