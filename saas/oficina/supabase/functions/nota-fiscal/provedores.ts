// =====================================================================
// Provedores de nota fiscal. Toda conversa com a API de notas fica AQUI.
// Trocar de provedor (ex.: Notaas -> Focus NFe) = escrever outro objeto
// com as mesmas 3 funções e registrar em PROVEDORES. O resto do sistema
// (banco, painel, contagem de 100 notas/mês) não muda.
// =====================================================================

export type StatusNota = "processando" | "autorizada" | "erro" | "cancelada";

export interface PedidoNFSe {
  referencia: string;                 // id da nota no nosso banco (idempotência)
  tomador: { cpf?: string; cnpj?: string; nome?: string; email?: string; telefone?: string };
  servico: { descricao: string; codigo?: string };
  valores: { total: number; aliquotaIss: number; issRetido?: boolean };
  competencia?: string;               // YYYY-MM
}

export interface RespostaNota {
  externo_id?: string;
  status: StatusNota;
  numero?: string | null;
  chave?: string | null;
  pdf_url?: string | null;
  xml_url?: string | null;
  ambiente?: string;
  erro?: string | null;
}

export interface Provedor {
  nome: string;
  emitirNFSe(chave: string, p: PedidoNFSe): Promise<RespostaNota>;
  consultar(chave: string, externoId: string): Promise<RespostaNota>;
  cancelar(chave: string, externoId: string, motivo: string): Promise<RespostaNota | null>;
}

export class ErroProvedor extends Error {
  constructor(msg: string, public status = 0) { super(msg); }
}

// ------------------------------------------------------------------
// Notaas (https://docs.notaas.com.br) · 1 projeto (e 1 chave) por CNPJ
// ------------------------------------------------------------------
const NOTAAS_URL = (Deno.env.get("NOTAAS_URL") || "https://platform.notaas.com.br/api/v1").replace(/\/+$/, "");

function mapaStatusNotaas(s: string): StatusNota {
  const x = String(s || "").toLowerCase();
  if (["issued", "authorized", "autorizada", "emitida"].includes(x)) return "autorizada";
  if (["cancelled", "canceled", "cancelada"].includes(x)) return "cancelada";
  if (["error", "failed", "rejected", "denied", "erro", "rejeitada"].includes(x)) return "erro";
  return "processando";                // queued, processing, pending...
}

async function chamarNotaas(chave: string, metodo: string, caminho: string, corpo?: unknown, idem?: string) {
  const h: Record<string, string> = { "x-api-key": chave, "accept": "application/json" };
  if (corpo !== undefined) h["content-type"] = "application/json";
  if (idem) h["Idempotency-Key"] = idem;
  const r = await fetch(NOTAAS_URL + caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const txt = await r.text();
  let j: any = null; try { j = txt ? JSON.parse(txt) : null; } catch { j = { mensagem: txt.slice(0, 300) }; }
  if (!r.ok) {
    const msg = j && (j.message || j.error?.message || j.error || j.mensagem || j.detail) || ("HTTP " + r.status);
    throw new ErroProvedor(typeof msg === "string" ? msg : JSON.stringify(msg).slice(0, 300), r.status);
  }
  return j || {};
}

function numeroDaChave(ch?: string | null, num?: string | null): string | null {
  // no padrão nacional (chNFSe com 50 posições) o número curto fica nas posições 24 a 36
  if (ch && /^\w{50}$/.test(ch)) { const n = ch.slice(23, 36).replace(/^0+/, ""); if (n) return n; }
  return num || null;
}

function respNotaas(j: any): RespostaNota {
  return {
    externo_id: j.invoiceId || j.id,
    status: mapaStatusNotaas(j.status),
    chave: j.chNFSe || j.chave || j.chaveAcesso || null,
    numero: numeroDaChave(j.chNFSe, j.numero || j.numeroNfse || j.numeroNfe),
    pdf_url: j.pdfUrl || null,
    xml_url: j.xmlUrl || null,
    ambiente: j.ambiente,
    erro: j.error?.message || j.errorMessage || j.motivo || (Array.isArray(j.errors) ? j.errors.map((e: any) => e.message || e).join("; ") : null)
  };
}

export const notaas: Provedor = {
  nome: "notaas",
  async emitirNFSe(chave, p) {
    const j = await chamarNotaas(chave, "POST", "/emitir", p, "ef-" + p.referencia);
    return respNotaas(j);
  },
  async consultar(chave, id) {
    return respNotaas(await chamarNotaas(chave, "GET", "/invoices/" + encodeURIComponent(id) + "/status"));
  },
  async cancelar(chave, id, motivo) {
    await chamarNotaas(chave, "POST", "/cancelar", { invoiceId: id, motivo });
    return null;                       // cancelamento é assíncrono: a consulta/webhook traz o "cancelada"
  }
};

// ------------------------------------------------------------------
// Simulado: para testar o fluxo inteiro sem conta e sem certificado.
// Só é usado quando o segredo NOTA_MODO = "simulado" e a oficina não tem chave.
// ------------------------------------------------------------------
export const simulado: Provedor = {
  nome: "simulado",
  async emitirNFSe(_c, p) {
    return { externo_id: "sim_" + p.referencia, status: "autorizada", numero: String(Math.floor(Date.now() / 1000) % 100000),
      chave: null, pdf_url: null, xml_url: null, ambiente: "simulado" };
  },
  async consultar(_c, id) { return { externo_id: id, status: "autorizada", ambiente: "simulado" }; },
  async cancelar(_c, id) { return { externo_id: id, status: "cancelada", ambiente: "simulado" }; }
};

export const PROVEDORES: Record<string, Provedor> = { notaas, simulado };
