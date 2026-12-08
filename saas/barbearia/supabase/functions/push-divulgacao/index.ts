// =====================================================================
// Função "push-divulgacao" (Supabase Edge Function)
// Chamada de hora em hora pelo pg_cron (sql/034). Para cada barbearia que
// ligou o aviso de divulgação (Configurações › Aviso de divulgação), manda
// para os celulares do dono, na hora escolhida (padrão 8h, horário de SP):
//   "Divulgação de hoje pronta · toque para postar os horários livres"
// Só avisa em dia de funcionamento (expediente e folga de feriado em especiais).
// Não monta a arte aqui: ela sai no navegador, quando o barbeiro abre a tela.
//
//   POST {}  ->  {ok, avisadas, enviados, removidos}
//
// Publicar (sem checar o JWT: quem chama é o banco):
//   supabase functions deploy push-divulgacao --no-verify-jwt
// Usa as mesmas chaves da push-agendamento: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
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

// horário de São Paulo (UTC-3 o ano todo desde 2019; sem horário de verão)
function agoraSP() {
  const d = new Date(Date.now() - 3 * 3600e3);
  return { data: d.toISOString().slice(0, 10), hora: d.getUTCHours(), dow: d.getUTCDay() };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "METODO" }, 405);
  try {
    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!publicKey || !privateKey) return resp({ erro: "CHAVES_VAPID_FALTAM" }, 500);

    const { data: hoje, hora, dow } = agoraSP();
    const { data: lojas, error } = await admin.from("barbearias")
      .select("id, nome, expediente, especiais, contato, aviso_divulgacao, aviso_divulgacao_em")
      .eq("aviso_divulgacao->>ativo", "true")
      .eq("aviso_divulgacao->>hora", String(hora));
    if (error) return resp({ erro: "CONSULTA" }, 500);

    let avisadas = 0, enviados = 0, removidos = 0;
    for (const loja of lojas || []) {
      // já avisou hoje? (o cron roda de hora em hora: uma vez por dia basta)
      if (loja.aviso_divulgacao_em === hoje) continue;
      // dia de funcionamento: expediente do dia da semana e feriado/folga marcado como fechado
      const dia = (Array.isArray(loja.expediente) ? loja.expediente : []).find((e: any) => Number(e.dia) === dow);
      if (!dia || !dia.aberto) continue;
      const fechadoHoje = (Array.isArray(loja.especiais) ? loja.especiais : []).some((e: any) => e.data === hoje && e.tipo === "fechado");
      if (fechadoHoje) continue;

      // marca antes de enviar: se a função rodar duas vezes na mesma hora, não avisa duas vezes
      await admin.from("barbearias").update({ aviso_divulgacao_em: hoje }).eq("id", loja.id);
      avisadas++;

      const { data: subs } = await admin.from("push_inscricoes").select("id, endpoint, p256dh, auth").eq("barbearia_id", loja.id);
      if (!subs || !subs.length) continue;

      const emailLoja = String((loja.contato && loja.contato.email) || "").trim();
      const subject = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailLoja)
        ? "mailto:" + emailLoja
        : (Deno.env.get("VAPID_SUBJECT") || "https://efcriacoes.com.br");
      const payload = JSON.stringify({
        titulo: "Divulgação de hoje pronta",
        corpo: "Toque para postar os horários livres de hoje.",
        url: "./?tela=divulgacao"
      });
      const mortos: string[] = [];
      await Promise.all(subs.map(async (s: any) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
            { TTL: 3600, urgency: "normal", vapidDetails: { subject, publicKey, privateKey } });
          enviados++;
        } catch (e: any) {
          if (e && (e.statusCode === 404 || e.statusCode === 410)) mortos.push(s.id);
          else console.error("push falhou", e && e.statusCode, e && e.body);
        }
      }));
      if (mortos.length) { await admin.from("push_inscricoes").delete().in("id", mortos); removidos += mortos.length; }
    }
    return resp({ ok: true, avisadas, enviados, removidos });
  } catch (e) {
    console.error(e);
    return resp({ erro: "FALHA" }, 500);
  }
});
