// =====================================================================
// Função "wpp-enviar" (Supabase Edge Function) · plano com WhatsApp (sql/044)
// Chamada pelo banco: quando a fila wpp_envios recebe mensagem e de 10 em 10
// minutos pelo pg_cron (lembretes e novas tentativas). Quem decide o que sai é o
// banco (_wpp_pegar), que já marca "enviando": chamar duas vezes não manda duas vezes.
//
//   POST {}  ->  {modo, enviados, simulados, falhas, adiados}
//
// Publicar (sem checar o JWT: quem chama é o banco):
//   supabase functions deploy wpp-enviar --no-verify-jwt
// Segredos (Dashboard > Edge Functions > Secrets). NUNCA no repositório nem no chat:
//   WHATSAPP_TOKEN            token permanente do usuário de sistema (Meta Business)
//   WHATSAPP_PHONE_NUMBER_ID  id do número (WhatsApp Manager > API Setup)
//   WHATSAPP_API_VERSION      opcional, padrão v25.0
//   WPP_MODO                  "real" para mandar de verdade. Qualquer outro valor (ou vazio)
//                             = simulado: monta tudo, marca "simulado" e não chama a Meta.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { processar } from "./processar.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

Deno.serve(async req => {
  if (req.method !== "POST") return resp({ erro: "METODO" }, 405);
  try {
    const r = await processar(admin, {
      modo: (Deno.env.get("WPP_MODO") || "simulado").trim(),
      token: Deno.env.get("WHATSAPP_TOKEN") || "",
      phoneId: Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "",
      versao: Deno.env.get("WHATSAPP_API_VERSION") || "v25.0"
    }, fetch);
    return resp(r, "erro" in r ? 500 : 200);
  } catch (e) {
    console.error(e);
    return resp({ erro: "FALHA" }, 500);
  }
});
