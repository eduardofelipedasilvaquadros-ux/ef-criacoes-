// =====================================================================
// Função "ef-aviso" (Supabase Edge Function)
// Chamada pelo banco (gatilho ef_demo_avisa, sql/043) quando um prospect
// mexe na demonstração. Manda uma notificação para os aparelhos da EF que
// ativaram o aviso em Fenrir Clientes › Ajustes › Aviso no celular.
//
//   POST {barbearia_id, evento}  ->  {ok, enviados, removidos}
//   evento: abriu | agendou | aprovou | quero
//
// Publicar (sem checar o JWT: quem chama é o banco):
//   supabase functions deploy ef-aviso --no-verify-jwt
// Usa as chaves que a push-agendamento já usa: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT (opcional). Nada de chave nova.
// Segurança: qualquer um pode chamar a URL, então a função só avisa o que o
// banco mostra que acabou de acontecer (demo aberta ou marco gravado há menos
// de 3 minutos). Não aceita texto de fora: título e corpo saem do banco.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
const RECENTE = 3 * 60 * 1000;
const EVENTOS = ["abriu", "agendou", "aprovou", "quero"];

// texto do aviso (sem dado de cliente final: só o nome da loja do prospect e a cidade)
function textoAviso(evento: string, b: { nome?: string; cidade?: string; demo_visitas?: number; nicho?: string }) {
  const nome = String(b.nome || "Prospect").slice(0, 60);
  const onde = b.cidade ? " · " + String(b.cidade).slice(0, 40) : "";
  const n = Number(b.demo_visitas || 1);
  if (evento === "abriu") return { titulo: "Demo aberta agora", corpo: `${nome}${onde} · ${n === 1 ? "primeira visita" : n + "ª visita"}. Bom momento para chamar.` };
  if (evento === "agendou") return { titulo: `${nome} agendou na demo`, corpo: "Fez um agendamento de teste no celular. Está experimentando agora." };
  if (evento === "aprovou") return { titulo: `${nome} aprovou um orçamento na demo`, corpo: "Está experimentando o link do orçamento agora." };
  return { titulo: `${nome} tocou em “Quero no meu negócio”`, corpo: "Deve te chamar no WhatsApp. Se não chamar, chame você." };
}

Deno.serve(async req => {
  if (req.method !== "POST") return resp({ erro: "METODO" }, 405);
  try {
    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY"), privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!publicKey || !privateKey) return resp({ erro: "CHAVES_VAPID_FALTAM" }, 500);
    const { barbearia_id, evento } = await req.json().catch(() => ({}));
    if (!barbearia_id || typeof barbearia_id !== "string" || !EVENTOS.includes(evento)) return resp({ erro: "DADOS" }, 400);

    const { data: b } = await admin.from("barbearias")
      .select("id, nome, cidade, nicho, situacao, demo_visto_em, demo_visitas, demo_marcos").eq("id", barbearia_id).maybeSingle();
    if (!b || !["lead", "demo", "teste"].includes(b.situacao)) return resp({ ok: true, enviados: 0, removidos: 0 });
    // só avisa o que acabou de acontecer
    const quando = evento === "abriu" ? b.demo_visto_em : (b.demo_marcos || {})[evento];
    if (!quando || Date.now() - Date.parse(quando) > RECENTE) return resp({ ok: true, enviados: 0, removidos: 0 });

    const { data: subs } = await admin.from("ef_push_inscricoes").select("id, endpoint, p256dh, auth, avisos");
    // "agendou" e "aprovou" usam a mesma chave de preferência
    const pref = evento === "aprovou" ? "agendou" : evento;
    const alvo = (subs || []).filter(s => !s.avisos || s.avisos[pref] !== false);
    if (!alvo.length) return resp({ ok: true, enviados: 0, removidos: 0 });

    const t = textoAviso(evento, b);
    const payload = JSON.stringify({ titulo: t.titulo, corpo: t.corpo, url: "./?c=" + b.id, tag: "demo-" + b.id + "-" + evento });
    const subject = Deno.env.get("VAPID_SUBJECT") || "https://efcriacoes.com.br";
    let enviados = 0; const mortos: string[] = []; const erros: string[] = [];
    await Promise.all(alvo.map(async s => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
          { TTL: 1800, urgency: "high", vapidDetails: { subject, publicKey, privateKey } });
        enviados++;
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) mortos.push(s.id);
        else { const m = `${e && e.statusCode ? e.statusCode + " " : ""}${(e && (e.body || e.message)) || String(e)}`.slice(0, 300); console.error("push falhou", m); erros.push(m); }
      }
    }));
    if (mortos.length) await admin.from("ef_push_inscricoes").delete().in("id", mortos);
    return resp({ ok: true, enviados, removidos: mortos.length, erros });
  } catch (e) {
    console.error(e);
    return resp({ erro: "FALHA" }, 500);
  }
});
