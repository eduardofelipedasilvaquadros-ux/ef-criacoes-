// =====================================================================
// wpp-enviar · laço de envio (recebe o banco e o fetch de fora: dá para testar com simulação)
// =====================================================================
import { foneOk, montar, tipoErro } from "./mensagens.ts";

export type Cfg = { modo: string; token: string; phoneId: string; versao: string };
type Banco = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: any; error: any }> };

export async function processar(db: Banco, cfg: Cfg, http: typeof fetch) {
  const real = cfg.modo === "real";
  if (real && (!cfg.token || !cfg.phoneId)) return { erro: "CHAVES_WHATSAPP_FALTAM", enviados: 0 };

  const { data: lista, error } = await db.rpc("_wpp_pegar", { p_limite: 50 });
  if (error) throw error;
  const res = { modo: real ? "real" : "simulado", enviados: 0, simulados: 0, falhas: 0, adiados: 0, parou: "" };
  const url = `https://graph.facebook.com/${cfg.versao}/${cfg.phoneId}/messages`;

  for (const x of Array.isArray(lista) ? lista : []) {
    // depois de um erro da conta, o resto volta para a fila sem gastar tentativa
    if (res.parou) { await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "pendente", p_erro: res.parou }); res.adiados++; continue; }
    let corpo: Record<string, unknown>;
    try {
      if (!foneOk(x.telefone)) throw new Error("TELEFONE_INVALIDO");
      corpo = montar(x);
    } catch (e) {
      await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "erro", p_erro: String((e as Error).message), p_definitivo: true });
      res.falhas++; continue;
    }
    if (!real) {
      console.log("simulado", x.tipo, JSON.stringify((corpo as any).template)); // sem o telefone no log
      await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "simulado", p_meta_id: "" });
      res.simulados++; continue;
    }
    try {
      const r = await http(url, {
        method: "POST",
        headers: { "authorization": "Bearer " + cfg.token, "content-type": "application/json" },
        body: JSON.stringify(corpo)
      });
      const j: any = await r.json().catch(() => ({}));
      const wamid = j && j.messages && j.messages[0] && j.messages[0].id;
      if (r.ok && wamid) {
        await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "enviado", p_meta_id: String(wamid) });
        res.enviados++; continue;
      }
      const cod = Number(j && j.error && j.error.code) || r.status;
      const msg = `${cod} ${String((j && j.error && (j.error.error_data && j.error.error_data.details || j.error.message)) || r.statusText || "").slice(0, 200)}`;
      const t = tipoErro(cod);
      if (t === "parar") res.parou = msg;
      if (t === "esperar" || t === "parar") { await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "pendente", p_erro: msg }); res.adiados++; }
      else { await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "erro", p_erro: msg, p_definitivo: t === "definitivo" }); res.falhas++; }
      if (t === "parar") console.error("WhatsApp parou o lote:", msg);
    } catch (e) {
      // rede: volta como erro comum (o cron tenta de novo, até 3 vezes)
      await db.rpc("_wpp_marcar", { p_id: x.id, p_status: "erro", p_erro: "REDE " + String((e as Error).message).slice(0, 150) });
      res.falhas++;
    }
  }
  return res;
}
