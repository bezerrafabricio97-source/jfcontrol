// O app só prepara o texto e abre o WhatsApp. Quem envia é você.
import { aReceber } from "./calculos";
const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function mensagem(tipo, p) {
  const nome = String(p.cliente || "").split(" ")[0], item = `camisa ${p.time || ""}`.trim();
  return {
    cobranca: `Oi, ${nome}! Tudo bem? Passando para lembrar do saldo de ${brl(aReceber(p))} da sua ${item}. Pode ser por Pix?`,
    chegou: `Oi, ${nome}! Sua ${item} chegou. ${aReceber(p) > 0 ? `O saldo é de ${brl(aReceber(p))}. ` : ""}Como fica melhor para entregar?`,
    posvenda: `Oi, ${nome}! E a ${item}, serviu bem? Se indicar um amigo que compre, você ganha R$ 10.`,
    atraso: `Oi, ${nome}! Sua ${item} está demorando mais que o previsto. Estou acompanhando e te aviso assim que chegar.`,
    confirma: `Oi, ${nome}! Para garantir a sua ${item} no lote, preciso da entrada de 50%. Posso te mandar o Pix?`,
  }[tipo] || `Oi, ${nome}!`;
}
export function linkWhats(telefone, texto) {
  let n = String(telefone || "").replace(/\D/g, "");
  if (n.length >= 10 && n.length <= 11) n = "55" + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}
