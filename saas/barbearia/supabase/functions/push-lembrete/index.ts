// =====================================================================
// Função "push-lembrete" (Supabase Edge Function)
// Chamada de 10 em 10 minutos pelo pg_cron (sql/040). Manda o lembrete
// automático para o celular do cliente que tocou em "Sim, me avise"
// depois de agendar, quando falta o tempo que a barbearia escolheu
// (Configurações › Lembretes automáticos, padrão 2 horas antes).
// Quem escolhe quem recebe é o banco (_lembretes_a_enviar), que já marca
// como enviado: rodar duas vezes não avisa duas vezes.
//
//   POST {}  ->  {ok, enviados, removidos}
//
// Publicar (sem checar o JWT: quem chama é o banco):
//   supabase functions deploy push-lembrete --no-verify-jwt
// Usa as mesmas chaves da push-agendamento: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

// abre o link do horário (?c=codigo) na página que o cliente usou para agendar
function linkDoHorario(base: string, codigo: string) {
  try {
    const u = new URL(base);
    if (u.protocol !== "https:") return "";
    u.hash = "";
    if (codigo) u.searchParams.set("c", codigo);
    return u.href;
  } catch (_) { return ""; }
}

Deno.serve(async req => {
  if (req.method !== "POST") return resp({ erro: "METODO" }, 405);
  try {
    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!publicKey || !privateKey) return resp({ erro: "CHAVES_VAPID_FALTAM" }, 500);

    const { data: lista, error } = await admin.rpc("_lembretes_a_enviar");
    if (error) { console.error(error); return resp({ erro: "CONSULTA" }, 500); }

    let enviados = 0;
    const mortos: string[] = [];
    await Promise.all((Array.isArray(lista) ? lista : []).map(async (x: any) => {
      const email = String(x.email || "").trim();
      const subject = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? "mailto:" + email : (Deno.env.get("VAPID_SUBJECT") || "https://efcriacoes.com.br");
      const com = x.barbeiro ? " com " + x.barbeiro : "";
      const payload = JSON.stringify({
        titulo: `Lembrete: ${x.servico} ${x.quando} às ${x.hora}`,
        corpo: `${x.cliente ? x.cliente + ", seu" : "Seu"} horário na ${x.loja} é ${x.quando} às ${x.hora}${com}. Toque para confirmar ou remarcar.`,
        url: linkDoHorario(String(x.url || ""), String(x.link_codigo || "")),
        tag: "lembrete-" + x.agendamento_id
      });
      try {
        await webpush.sendNotification({ endpoint: x.endpoint, keys: { p256dh: x.p256dh, auth: x.auth } }, payload,
          { TTL: 3600, urgency: "high", vapidDetails: { subject, publicKey, privateKey } });
        enviados++;
      } catch (e: any) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) mortos.push(x.agendamento_id);
        else console.error("push falhou", e && e.statusCode, e && e.body);
      }
    }));
    // inscrição que o celular apagou: some da lista (o horário continua normal)
    if (mortos.length) await admin.from("lembrete_push").delete().in("agendamento_id", mortos);
    return resp({ ok: true, enviados, removidos: mortos.length });
  } catch (e) {
    console.error(e);
    return resp({ erro: "FALHA" }, 500);
  }
});
