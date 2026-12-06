// =====================================================================
// Função "nota-fiscal" (Supabase Edge Function)
// O painel chama com o login do usuário; a chave da API de notas fica
// só aqui no servidor (tabela ofi_nota_chaves, sem acesso pelo navegador).
//
//   POST {acao:"emitir",    os_id}
//   POST {acao:"consultar", nota_id}
//   POST {acao:"cancelar",  nota_id, motivo}
//   POST ?webhook=notaas   (chamado pela Notaas, assinado com HMAC)
//
// Publicar:  supabase functions deploy nota-fiscal --no-verify-jwt
// (a função confere o login ela mesma, porque o webhook não tem login)
// Segredos:  NOTAAS_WEBHOOK_SECRET (opcional), NOTA_MODO=simulado (só para teste)
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { PROVEDORES, ErroProvedor, type PedidoNFSe, type RespostaNota } from "./provedores.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVIDOR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_SB, CHAVE_SERVIDOR, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const resp = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "content-type": "application/json" } });
class Recusa extends Error { constructor(public codigo: string, public status = 400) { super(codigo); } }

async function usuario(req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) throw new Recusa("SEM_LOGIN", 401);
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) throw new Recusa("SEM_LOGIN", 401);
  return data.user;
}
async function exigirMembro(userId: string, lojaId: string, dono = false) {
  const [{ data: ef }, { data: m }] = await Promise.all([
    admin.from("ef_admins").select("user_id").eq("user_id", userId).maybeSingle(),
    admin.from("membros").select("papel").eq("user_id", userId).eq("barbearia_id", lojaId).maybeSingle()
  ]);
  if (ef) return;
  if (!m || (dono && m.papel !== "dono")) throw new Recusa("SEM_PERMISSAO", 403);
}
async function provedorDaLoja(lojaId: string) {
  const { data } = await admin.from("ofi_nota_chaves").select("provedor, api_key").eq("barbearia_id", lojaId).maybeSingle();
  if (data) return { prov: PROVEDORES[data.provedor] || PROVEDORES.notaas, chave: data.api_key as string };
  if (Deno.env.get("NOTA_MODO") === "simulado") return { prov: PROVEDORES.simulado, chave: "" };
  throw new Recusa("NOTA_NAO_CONFIGURADA");
}
async function gravar(notaId: string, r: RespostaNota) {
  const mud: Record<string, unknown> = { status: r.status, atualizado_em: new Date().toISOString() };
  for (const k of ["externo_id", "numero", "chave", "pdf_url", "xml_url", "erro"] as const) if (r[k] != null) mud[k] = r[k];
  if (r.ambiente) mud.ambiente = /prod|^1$/.test(String(r.ambiente)) ? "producao" : String(r.ambiente).includes("simul") ? "simulado" : "homologacao";
  const { data, error } = await admin.from("ofi_notas").update(mud).eq("id", notaId).select().single();
  if (error) throw error;
  return data;
}
const r2 = (v: number) => Math.round(v * 100) / 100;

async function emitir(userId: string, osId: string) {
  const { data: os } = await admin.from("ofi_os").select("*").eq("id", osId).maybeSingle();
  if (!os) throw new Recusa("OS_NAO_ENCONTRADA", 404);
  await exigirMembro(userId, os.barbearia_id);
  const { data: loja } = await admin.from("barbearias").select("id, nome, ativo, nicho, fiscal, modulos").eq("id", os.barbearia_id).single();
  if (!loja.ativo || loja.nicho !== "oficina") throw new Recusa("LOJA_INDISPONIVEL", 403);
  if (loja.modulos && loja.modulos.notas === false) throw new Recusa("NOTA_NAO_CONFIGURADA");
  const f = loja.fiscal || {};
  const aliq = Number(f.aliquota_iss);
  if (!/^\d{14}$/.test(f.cnpj || "") || !/^\d{6}$/.test(f.codigo_servico || "") || f.aliquota_iss === "" || f.aliquota_iss == null || !(aliq >= 0 && aliq <= 5))
    throw new Recusa("FISCAL_INCOMPLETO");
  const { data: ativa } = await admin.from("ofi_notas").select("id").eq("os_id", osId).in("status", ["processando", "autorizada"]).limit(1);
  if (ativa && ativa.length) throw new Recusa("NOTA_JA_EMITIDA");

  // valor da NFS-e = mão de obra, com a parte proporcional do desconto
  const serv = Number(os.total_servicos), pec = Number(os.total_pecas), desc = Number(os.desconto);
  const valor = r2(serv - (serv + pec > 0 ? desc * serv / (serv + pec) : 0));
  if (!(valor > 0)) throw new Recusa("SEM_SERVICO");

  let doc = "", email = "", fone = os.cliente_telefone || "";
  if (os.cliente_id) {
    const { data: c } = await admin.from("ofi_clientes").select("documento, email, telefone").eq("id", os.cliente_id).maybeSingle();
    if (c) { doc = c.documento || ""; email = c.email || ""; fone = c.telefone || fone; }
  }
  const tomador: PedidoNFSe["tomador"] = {};
  if (doc.length === 11) tomador.cpf = doc; else if (doc.length === 14) tomador.cnpj = doc;
  if (doc) tomador.nome = (os.cliente_nome || "Cliente").slice(0, 100);
  if (doc && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) tomador.email = email;
  if (doc && fone.replace(/\D/g, "").length >= 10) tomador.telefone = fone.replace(/\D/g, "");

  const itens = (os.itens || []).filter((i: any) => i.tipo !== "peca").map((i: any) => String(i.descricao)).join("; ");
  const descricao = [f.descricao_padrao || "Serviços de mecânica automotiva", itens ? "(" + itens + ")" : "",
    os.placa ? "Veículo placa " + os.placa : "", "OS " + os.numero].filter(Boolean).join(" · ").slice(0, 1000);

  const { prov, chave } = await provedorDaLoja(loja.id);
  const { data: nota, error } = await admin.from("ofi_notas").insert({
    barbearia_id: loja.id, os_id: os.id, tipo: "nfse", status: "processando", provedor: prov.nome,
    valor, tomador_nome: doc ? os.cliente_nome : "Consumidor", criado_por: userId
  }).select().single();
  if (error) throw error;
  try {
    const r = await prov.emitirNFSe(chave, {
      referencia: nota.id, tomador, servico: { descricao, codigo: f.codigo_servico },
      valores: { total: valor, aliquotaIss: aliq, issRetido: false }
    });
    return await gravar(nota.id, r);
  } catch (e) {
    const msg = e instanceof ErroProvedor ? e.message : "Falha ao falar com o provedor de notas.";
    await gravar(nota.id, { status: "erro", erro: msg.slice(0, 500) });
    throw new Recusa(msg, 502);
  }
}

async function carregarNota(userId: string, notaId: string, dono = false) {
  const { data: n } = await admin.from("ofi_notas").select("*").eq("id", notaId).maybeSingle();
  if (!n) throw new Recusa("NOTA_NAO_ENCONTRADA", 404);
  await exigirMembro(userId, n.barbearia_id, dono);
  if (!n.externo_id) throw new Recusa("NOTA_SEM_RETORNO");
  return n;
}
async function consultar(userId: string, notaId: string) {
  const n = await carregarNota(userId, notaId);
  const { prov, chave } = await provedorPorNota(n);
  return gravar(n.id, await prov.consultar(chave, n.externo_id));
}
async function cancelar(userId: string, notaId: string, motivo: string) {
  const n = await carregarNota(userId, notaId, true);
  if (n.status !== "autorizada") throw new Recusa("NOTA_NAO_AUTORIZADA");
  const m = String(motivo || "").trim();
  if (m.length < 15 || m.length > 255) throw new Recusa("MOTIVO_INVALIDO");
  const { prov, chave } = await provedorPorNota(n);
  const r = await prov.cancelar(chave, n.externo_id, m);
  return r ? gravar(n.id, r) : n;
}
async function provedorPorNota(n: any) {
  if (n.provedor === "simulado") return { prov: PROVEDORES.simulado, chave: "" };
  const x = await provedorDaLoja(n.barbearia_id);
  return x;
}

// Webhook da Notaas: confere a assinatura e busca o status atualizado
async function webhook(req: Request) {
  const segredo = Deno.env.get("NOTAAS_WEBHOOK_SECRET");
  const bruto = await req.text();
  if (!segredo) return resp({ ok: false, erro: "webhook desligado" }, 404);
  const ass = (req.headers.get("x-notaas-signature") || "").replace(/^sha256=/, "");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(bruto)))).map(b => b.toString(16).padStart(2, "0")).join("");
  if (!ass || ass.length !== mac.length || [...mac].reduce((d, c, i) => d | (c.charCodeAt(0) ^ ass.charCodeAt(i)), 0) !== 0) return resp({ ok: false }, 401);
  let j: any = {}; try { j = JSON.parse(bruto); } catch { /* corpo inválido */ }
  const id = j.invoiceId || j.data?.invoiceId || j.invoice?.id || j.data?.id;
  if (!id) return resp({ ok: true, ignorado: true });
  const { data: n } = await admin.from("ofi_notas").select("*").eq("provedor", "notaas").eq("externo_id", id).maybeSingle();
  if (!n) return resp({ ok: true, ignorado: true });
  const { prov, chave } = await provedorDaLoja(n.barbearia_id);
  await gravar(n.id, await prov.consultar(chave, id));
  return resp({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "Use POST" }, 405);
  try {
    if (new URL(req.url).searchParams.get("webhook") === "notaas") return await webhook(req);
    const u = await usuario(req);
    const b = await req.json().catch(() => ({}));
    let nota;
    if (b.acao === "emitir" && typeof b.os_id === "string") nota = await emitir(u.id, b.os_id);
    else if (b.acao === "consultar" && typeof b.nota_id === "string") nota = await consultar(u.id, b.nota_id);
    else if (b.acao === "cancelar" && typeof b.nota_id === "string") nota = await cancelar(u.id, b.nota_id, b.motivo);
    else throw new Recusa("PEDIDO_INVALIDO");
    return resp({ ok: true, nota });
  } catch (e) {
    if (e instanceof Recusa) return resp({ ok: false, erro: e.codigo }, e.status);
    console.error(e);
    return resp({ ok: false, erro: "ERRO_INTERNO" }, 500);
  }
});
