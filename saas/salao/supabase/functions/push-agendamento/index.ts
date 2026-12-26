// =====================================================================
// Função "push-agendamento" (Supabase Edge Function)
// Chamada pelo banco (gatilho agendamento_celular, sql/027) quando o cliente
// agenda pelo link. Manda uma notificação para os celulares do dono que
// ativaram o aviso no painel (Configurações › Aviso no celular).
//
//   POST {agendamento_id}  ->  {ok, enviados, removidos}
//
// Publicar (sem checar o JWT: quem chama é o banco):
//   supabase functions deploy push-agendamento --no-verify-jwt
// Chaves (Dashboard > Edge Functions > Secrets, ou supabase secrets set):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (obrigatórias)
//   VAPID_SUBJECT (opcional): contato de reserva, ex.: mailto:contato@seudominio.com.br.
//     Sem ele, usa https://efcriacoes.com.br. Quando a barbearia tem e-mail em contato.email,
//     esse e-mail é o contato usado no envio.
// Gerar as chaves uma vez: npx web-push generate-vapid-keys
// A chave pública também vai em saas/barbearia/config.js (VAPID_PUBLIC_KEY).
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "content-type": "application/json" } });

const dataBR = (iso: string) => { const [a, m, d] = String(iso).split("-"); return `${d}/${m}`; };
const primeiroNome = (s: string) => String(s || "Cliente").split(" ")[0];

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "METODO" }, 405);
  try {
    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!publicKey || !privateKey) return resp({ erro: "CHAVES_VAPID_FALTAM" }, 500);

    const { agendamento_id } = await req.json().catch(() => ({}));
    if (!agendamento_id || typeof agendamento_id !== "string") return resp({ erro: "ID" }, 400);

    // só avisa agendamento real, vindo do link do cliente
    const { data: ag } = await admin.from("agendamentos")
      .select("id, barbearia_id, cliente, data, hora, servico_nome, origem, status")
      .eq("id", agendamento_id).maybeSingle();
    if (!ag || ag.origem !== "app") return resp({ ok: true, enviados: 0, removidos: 0 });

    // contato do envio: e-mail da barbearia (contato.email) quando existir; senão o padrão da EF
    const { data: loja } = await admin.from("barbearias").select("contato").eq("id", ag.barbearia_id).maybeSingle();
    const emailLoja = String((loja && loja.contato && loja.contato.email) || "").trim();
    const subject = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailLoja)
      ? "mailto:" + emailLoja
      : (Deno.env.get("VAPID_SUBJECT") || "https://efcriacoes.com.br");

    const { data: subs } = await admin.from("push_inscricoes")
      .select("id, endpoint, p256dh, auth").eq("barbearia_id", ag.barbearia_id);
    if (!subs || !subs.length) return resp({ ok: true, enviados: 0, removidos: 0 });

    const sinal = ag.status === "aguardando_sinal" ? " · aguardando o sinal Pix" : "";
    const payload = JSON.stringify({
      titulo: "Novo agendamento",
      corpo: `${primeiroNome(ag.cliente)} · ${dataBR(ag.data)} às ${String(ag.hora).slice(0, 5)} · ${ag.servico_nome}${sinal}`,
      url: "./?ag=" + ag.id
    });

    let enviados = 0;
    const erros: string[] = [];
    const mortos: string[] = [];
    await Promise.all(subs.map(async s => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
          { TTL: 3600, urgency: "high", vapidDetails: { subject, publicKey, privateKey } });
        enviados++;
      } catch (e) {
        // 404/410: o aparelho cancelou o aviso ou removeu o app: apaga a inscrição
        if (e && (e.statusCode === 404 || e.statusCode === 410)) mortos.push(s.id);
        else {
          const msg = `${e && e.statusCode ? e.statusCode + " " : ""}${(e && (e.body || e.message)) || String(e)}`.slice(0, 300);
          console.error("push falhou", msg, e && e.stack ? String(e.stack).slice(0, 400) : "");
          erros.push(msg);
        }
      }
    }));
    if (mortos.length) await admin.from("push_inscricoes").delete().in("id", mortos);
    return resp({ ok: true, enviados, removidos: mortos.length, erros });
  } catch (e) {
    console.error(e);
    return resp({ erro: "FALHA" }, 500);
  }
});
