// =====================================================================
// Função "ef-convite" (Supabase Edge Function)
// Dá acesso ao dono de um cliente novo SEM abrir o painel do Supabase:
// cria (ou acha) a conta pelo e-mail, vincula como dono da loja e devolve
// o link para ele criar a senha. A área da EF põe esse link na mensagem
// de boas-vindas do WhatsApp. Só conta da EF (tabela ef_admins) pode chamar.
//
//   POST {loja_id, email, redirect}   ->  {ok, link, novo}
//
// Publicar:  supabase functions deploy ef-convite
// (a chave secreta do servidor já vem no ambiente da função; nada a configurar)
// O endereço em "redirect" precisa estar em Authentication > URL Configuration > Redirect URLs.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "content-type": "application/json" } });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "METODO" }, 405);
  try {
    // 1. quem chama é da EF?
    const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return resp({ erro: "SEM_LOGIN" }, 401);
    const { data: ef } = await admin.from("ef_admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
    if (!ef) return resp({ erro: "SEM_PERMISSAO" }, 403);

    // 2. dados
    const { loja_id, email, redirect } = await req.json();
    const mail = String(email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return resp({ erro: "EMAIL_INVALIDO" }, 400);
    const { data: loja } = await admin.from("barbearias").select("id").eq("id", loja_id).maybeSingle();
    if (!loja) return resp({ erro: "LOJA_NAO_ENCONTRADA" }, 404);
    const para = /^https:\/\//.test(String(redirect || "")) ? String(redirect) : undefined;

    // 3. conta nova = link de convite; conta que já existe = link para (re)criar a senha
    let novo = true;
    let r = await admin.auth.admin.generateLink({ type: "invite", email: mail, options: { redirectTo: para } });
    if (r.error) {
      novo = false;
      r = await admin.auth.admin.generateLink({ type: "recovery", email: mail, options: { redirectTo: para } });
      if (r.error) return resp({ erro: "CONVITE_FALHOU", detalhe: r.error.message }, 400);
    }
    const userId = r.data.user?.id;
    if (!userId) return resp({ erro: "CONVITE_FALHOU" }, 400);

    // 4. vincula como dono da loja
    const { error: e2 } = await admin.from("membros").upsert({ barbearia_id: loja.id, user_id: userId, papel: "dono" }, { onConflict: "barbearia_id,user_id" });
    if (e2) return resp({ erro: "VINCULO_FALHOU", detalhe: e2.message }, 400);

    return resp({ ok: true, link: r.data.properties?.action_link, novo });
  } catch (e) {
    console.error(e);
    return resp({ erro: "FALHA" }, 500);
  }
});
