// =====================================================================
// wpp-enviar · montagem das mensagens (sem rede, sem banco: dá para testar sozinho)
// Os três modelos precisam estar APROVADOS na Meta com estes nomes, idioma pt_BR,
// categoria "Utilidade" (texto em saas/barbearia/WHATSAPP-AUTOMATICO.md).
// =====================================================================
export const MODELOS: Record<string, string> = {
  confirmacao: "ef_confirmacao_horario",
  lembrete: "ef_lembrete_horario",
  cancelamento: "ef_horario_cancelado"
};

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// a Meta recusa variável vazia, com quebra de linha, tab ou mais de 4 espaços seguidos
export function limpo(t: unknown, max = 60, vazio = "-"): string {
  const s = String(t ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, max).trim();
  return s || vazio;
}

// "hoje" / "amanhã" / "sábado, 13/12"
export function quando(data: string, hoje: string): string {
  const d = new Date(String(data) + "T12:00:00Z"), h = new Date(String(hoje) + "T12:00:00Z");
  if (isNaN(+d)) return limpo(data);
  const dif = Math.round((+d - +h) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  const [, m, dd] = String(data).split("-");
  return `${DIAS[d.getUTCDay()]}, ${dd}/${m}`;
}

// telefone já vem do banco como 55 + DDD + número
export const foneOk = (t: string) => /^55[0-9]{10,11}$/.test(String(t || ""));

// o que vai depois da base do botão: ?b=loja&c=codigo (abre o horário para confirmar, remarcar ou cancelar)
export function sufixoLink(x: any, comCodigo: boolean): string {
  const q = new URLSearchParams();
  q.set("b", String(x.slug || ""));
  if (comCodigo && /^[0-9a-f]{20}$/.test(String(x.link_codigo || ""))) q.set("c", String(x.link_codigo));
  return "?" + q.toString();
}

// corpo do POST /{phone_number_id}/messages
export function montar(x: any): Record<string, unknown> {
  const modelo = MODELOS[x.tipo];
  if (!modelo) throw new Error("TIPO_INVALIDO");
  const txt = (v: string) => ({ type: "text", text: v });
  const oque = limpo(x.servico, 40) + (x.barbeiro ? " com " + limpo(x.barbeiro, 30) : "");
  const base = [limpo(x.cliente, 30, "cliente"), limpo(x.loja, 60), quando(x.data, x.hoje), limpo(x.hora, 5)];
  const corpo = x.tipo === "cancelamento" ? base : base.concat(limpo(oque, 80));
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: String(x.telefone),
    type: "template",
    template: {
      name: modelo,
      language: { code: "pt_BR" },
      components: [
        { type: "body", parameters: corpo.map(txt) },
        { type: "button", sub_type: "url", index: "0", parameters: [txt(sufixoLink(x, x.tipo !== "cancelamento"))] }
      ]
    }
  };
}

// como tratar o erro da Meta: "esperar" = volta para a fila sem gastar tentativa;
// "definitivo" = não adianta repetir (número sem WhatsApp, modelo errado);
// "parar" = problema da conta/chave: para o lote todo.
export function tipoErro(codigo: number): "esperar" | "definitivo" | "parar" | "repetir" {
  if ([130429, 131048, 131056, 80007, 4, 80008].includes(codigo)) return "esperar";
  if ([190, 10, 200, 100, 131031, 131042, 133010].includes(codigo)) return "parar";
  if (codigo === 131026 || codigo === 131051 || codigo === 131030 || codigo === 131008 || codigo === 131009 || (codigo >= 132000 && codigo < 133000)) return "definitivo";
  return "repetir";
}
