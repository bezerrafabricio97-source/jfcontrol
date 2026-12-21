export const FORMATO = "jfcontrol-backup-v1";
export async function sha256(texto) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function gerarBackup(bruto) {
  return JSON.stringify({ formato: FORMATO, exportadoEm: new Date().toISOString(), chave: "jfcontrol_db",
    sha256: await sha256(bruto), db_bruto: bruto });
}
// Lança erro em português se o arquivo não for um backup íntegro.
export async function lerBackup(texto) {
  let a;
  try { a = JSON.parse(texto); } catch { throw new Error("O arquivo não é um JSON válido."); }
  if (a?.formato !== FORMATO || typeof a.db_bruto !== "string") throw new Error("Este arquivo não é um backup da T11.");
  if (await sha256(a.db_bruto) !== a.sha256) throw new Error("O arquivo foi alterado ou está incompleto.");
  const db = JSON.parse(a.db_bruto);
  for (const k of ["pedidos", "produtos", "caixa", "clientes"])
    if (!Array.isArray(db[k])) throw new Error(`Backup sem a lista de ${k}.`);
  return { db, bruto: a.db_bruto, exportadoEm: a.exportadoEm };
}
export function baixar(nome, texto) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
  a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
