// =====================================================================
// Função "placa" (Supabase Edge Function)
// O painel da oficina manda a placa com o login do usuário; a função
// devolve marca, modelo, ano, cor e combustível.
//
//   POST {loja_id, placa}
//   -> {ok, encontrado, dados:{marca,modelo,ano,cor,combustivel}, origem:"cache"|"fornecedor", uso:{usadas,incluidas}}
//
// Ordem: 1) cache (placa já consultada por qualquer oficina: sem custo)
//        2) reserva 1 busca no limite do mês da oficina (padrão 300)
//        3) fornecedor (consultadeplaca.net); fora do ar não conta
//
// Publicar:  supabase functions deploy placa
// (com verificação de login normal; não precisa de --no-verify-jwt)
// Segredos:  CDP_API_KEY (chave gerada no painel da consultadeplaca.net)
//            CDP_URL     (endereço da consulta, com {placa}; ver provedores.ts)
//            PLACA_MODO=simulado (só para teste, sem custo)
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { FORNECEDORES, ForaDoAr, type DadosCarro } from "./provedores.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVIDOR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_SB, CHAVE_SERVIDOR, { auth: { persistSession: false } });
const CACHE_DIAS = 365;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const resp = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "content-type": "application/json" } });
class Recusa extends Error { constructor(public codigo: string, public status = 400) { super(codigo); } }

const fornecedor = () => FORNECEDORES[Deno.env.get("PLACA_MODO") === "simulado" ? "simulado" : "consultadeplaca"];
const normPlaca = (p: unknown) => String(p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
const placaOk = (p: string) => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p);

async function usuario(req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) throw new Recusa("SEM_LOGIN", 401);
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) throw new Recusa("SEM_LOGIN", 401);
  return data.user;
}
// dono ou equipe da oficina (barbeiro com acesso limitado não busca), ou admin da EF
async function exigirMembro(userId: string, lojaId: string) {
  const [{ data: ef }, { data: m }] = await Promise.all([
    admin.from("ef_admins").select("user_id").eq("user_id", userId).maybeSingle(),
    admin.from("membros").select("papel").eq("user_id", userId).eq("barbearia_id", lojaId).maybeSingle()
  ]);
  if (ef) return;
  if (!m || m.papel === "barbeiro") throw new Recusa("SEM_PERMISSAO", 403);
}

async function uso(lojaId: string) {
  const mes = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7) + "-01";   // mês em Brasília
  const [{ data: loja }, { count }] = await Promise.all([
    admin.from("barbearias").select("modulos").eq("id", lojaId).single(),
    admin.from("ofi_placa_consultas").select("id", { count: "exact", head: true })
      .eq("barbearia_id", lojaId).eq("mes", mes).in("status", ["cobrada", "reservada"])
  ]);
  return { usadas: count || 0, incluidas: Number(loja?.modulos?.placas_incluidas ?? 300) };
}

async function buscar(userId: string, lojaId: string, placaBruta: unknown) {
  await exigirMembro(userId, lojaId);
  const placa = normPlaca(placaBruta);
  if (!placaOk(placa)) throw new Recusa("PLACA_INVALIDA");

  // 1) cache: não custa nada e não conta no limite
  const { data: c } = await admin.from("ofi_placa_cache").select("*").eq("placa", placa).maybeSingle();
  if (c && Date.now() - new Date(c.consultado_em).getTime() < CACHE_DIAS * 864e5) {
    const { data: loja } = await admin.from("barbearias").select("modulos, ativo, nicho").eq("id", lojaId).single();
    if (!loja?.ativo || loja.nicho !== "oficina") throw new Recusa("LOJA_INDISPONIVEL", 403);
    if (loja.modulos?.busca_placa !== true) throw new Recusa("BUSCA_PLACA_DESLIGADA", 403);
    await admin.from("ofi_placa_consultas").insert({ barbearia_id: lojaId, placa, origem: "cache", status: "gratis", encontrado: c.encontrado, user_id: userId });
    return { encontrado: c.encontrado, dados: c.encontrado ? c.dados as DadosCarro : null, origem: "cache", uso: await uso(lojaId) };
  }

  // 2) reserva uma busca no limite do mês (o banco confere se o adicional está ligado)
  const { data: res, error } = await admin.rpc("_ofi_placa_reservar", { p_loja: lojaId, p_placa: placa, p_user: userId });
  if (error) {
    const m = String(error.message || "");
    for (const k of ["LIMITE_PLACAS", "BUSCA_PLACA_DESLIGADA", "LOJA_INDISPONIVEL"]) if (m.includes(k)) throw new Recusa(k, 403);
    throw error;
  }

  // 3) fornecedor
  const forn = fornecedor();
  let r;
  try {
    r = await forn.consultar(placa);
  } catch (e) {
    await admin.rpc("_ofi_placa_concluir", { p_id: res.id, p_status: "falhou", p_encontrado: null });
    if (e instanceof ForaDoAr) { console.error("placa:", e.message); throw new Recusa("FORNECEDOR_FORA", 502); }
    throw e;
  }
  await admin.rpc("_ofi_placa_concluir", { p_id: res.id, p_status: r.cobrada ? "cobrada" : "gratis", p_encontrado: r.encontrado });
  // guarda no cache (o "não achou" também, para não pagar de novo pela mesma placa digitada errado);
  // placas de teste e modo simulado não entram no cache
  if (forn.nome !== "simulado" && !/^TST000[1-3]$/.test(placa))
    await admin.from("ofi_placa_cache").upsert({ placa, encontrado: r.encontrado, dados: r.dados || {}, provedor: forn.nome, consultado_em: new Date().toISOString() });
  return { encontrado: r.encontrado, dados: r.dados, origem: "fornecedor", uso: await uso(lojaId) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "Use POST" }, 405);
  try {
    const u = await usuario(req);
    const b = await req.json().catch(() => ({}));
    if (typeof b.loja_id !== "string") throw new Recusa("PEDIDO_INVALIDO");
    return resp({ ok: true, ...(await buscar(u.id, b.loja_id, b.placa)) });
  } catch (e) {
    if (e instanceof Recusa) return resp({ ok: false, erro: e.codigo }, e.status);
    console.error(e);
    return resp({ ok: false, erro: "ERRO_INTERNO" }, 500);
  }
});
