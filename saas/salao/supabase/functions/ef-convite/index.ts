// =====================================================================
// Função "ef-convite" (Supabase Edge Function)
// Dá acesso ao dono de um cliente novo SEM abrir o painel do Supabase:
// cria (ou acha) a conta pelo e-mail, vincula como dono da loja e devolve
// o link para ele criar a senha. A área da EF põe esse link na mensagem
// de boas-vindas do WhatsApp. Só conta da EF (tabela ef_admins) pode chamar.
//
//   POST {loja_id, email, redirect}   ->  {ok, link, novo}
//
// Login do barbeiro (sql/041): o DONO da loja (ou a EF) também chama, com
//   POST {loja_id, email, redirect, papel: "barbeiro", barbeiro_id}  ->  {ok, link, novo, existe}
// Segurança: para barbeiro, se o e-mail JÁ tem conta, a função só vincula
// e NÃO gera link de senha (senão o dono poderia entrar na conta de outra
// pessoa). A pessoa entra com a senha que já tem.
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
    // 1. quem chama: conta da EF, ou dono da loja (só para convidar barbeiro)
    const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return resp({ erro: "SEM_LOGIN" }, 401);
    const { data: ef } = await admin.from("ef_admins").select("user_id").eq("user_id", u.user.id).maybeSingle();

    // 2. dados
    const { loja_id, email, redirect, papel, barbeiro_id } = await req.json();
    const ehBarbeiro = papel === "barbeiro";
    const mail = String(email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return resp({ erro: "EMAIL_INVALIDO" }, 400);
    const { data: loja } = await admin.from("barbearias").select("id,barbeiros").eq("id", loja_id).maybeSingle();
    if (!loja) return resp({ erro: "LOJA_NAO_ENCONTRADA" }, 404);
    if (!ef) {
      if (!ehBarbeiro) return resp({ erro: "SEM_PERMISSAO" }, 403);
      const { data: dono } = await admin.from("membros").select("papel").eq("barbearia_id", loja.id).eq("user_id", u.user.id).eq("papel", "dono").maybeSingle();
      if (!dono) return resp({ erro: "SEM_PERMISSAO" }, 403);
    }
    const para = /^https:\/\//.test(String(redirect || "")) ? String(redirect) : undefined;

    if (ehBarbeiro) {
      const b = (Array.isArray(loja.barbeiros) ? loja.barbeiros : []).find((x: any) => x && x.id === barbeiro_id && x.ativo !== false);
      if (!b) return resp({ erro: "BARBEIRO_NAO_ENCONTRADO" }, 404);
      if (mail === String(u.user.email || "").toLowerCase()) return resp({ erro: "EMAIL_DO_DONO" }, 400);
      // conta nova = link de convite; conta que já existe = só vincula, sem link de senha
      let link: string | null = null, novo = true, userId: string | undefined;
      const r = await admin.auth.admin.generateLink({ type: "invite", email: mail, options: { redirectTo: para } });
      if (!r.error) { userId = r.data.user?.id; link = r.data.properties?.action_link || null; }
      else {
        novo = false;
        const { data: achado } = await admin.rpc("_ef_usuario_por_email", { p_email: mail });
        userId = achado || undefined;
      }
      if (!userId) return resp({ erro: "CONVITE_FALHOU" }, 400);
      // quem já é dono ou gerente da loja não vira barbeiro
      const { data: ja } = await admin.from("membros").select("papel").eq("barbearia_id", loja.id).eq("user_id", userId).maybeSingle();
      if (ja && ja.papel !== "barbeiro") return resp({ erro: "JA_E_DA_LOJA" }, 400);
      // um acesso por barbeiro: troca o e-mail se já tinha outro
      await admin.from("membros").delete().eq("barbearia_id", loja.id).eq("papel", "barbeiro").eq("barbeiro_id", b.id).neq("user_id", userId);
      const { error: e3 } = await admin.from("membros").upsert({ barbearia_id: loja.id, user_id: userId, papel: "barbeiro", barbeiro_id: b.id }, { onConflict: "barbearia_id,user_id" });
      if (e3) return resp({ erro: "VINCULO_FALHOU", detalhe: e3.message }, 400);
      return resp({ ok: true, link, novo, existe: !novo });
    }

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
