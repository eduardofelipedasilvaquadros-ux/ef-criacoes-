/* =========================================================
   Painel do salão · Clientes e cartão fidelidade
   (carregar DEPOIS do painel.js; entra no menu por PainelExtra)

   - Lista de clientes (nasce sozinha pelo WhatsApp de quem agenda):
     atendimentos, último, cartão fidelidade, histórico.
   - Configuração da fidelidade: liga/desliga, quantos atendimentos,
     prêmios que o profissional oferece e quais serviços contam.
   - O ponto soma sozinho ao "Concluir" na agenda (regra no banco,
     sql/024). Resgate e ajuste ficam registrados.
   - Assinante não usa fidelidade (gancho _cliente_assinante no banco).
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB || !window.PainelExtra) return;
  const P = window.PainelExtra, { C, cfg, U } = BB, esc = U.esc, sb = BB.sb;
  const $ = s => document.querySelector(s);
  const DEMO = !!BB.demo;
  const SUGESTOES = ["Corte grátis", "Hidratação grátis", "Sobrancelha grátis", "Cerveja", "Refrigerante", "Produto da loja", "50% no próximo corte"];

  let lista = [], carregado = false, lojaId = null, canal = null, busca = "", filtro = "todos", quantos = 20;

  const css = document.createElement("style");
  css.textContent = `
  .fid-cfg{display:grid;gap:14px}
  .fid-lin{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
  .fid-lin input[type=number]{width:90px}
  .fid-prem{display:flex;gap:6px;flex-wrap:wrap}
  .fid-prem button{border:1px solid var(--line);background:var(--bg2);border-radius:99px;padding:7px 12px;font-size:13.5px;font-weight:600;color:var(--muted)}
  .fid-prem button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
  .fid-prem button .x{margin-left:6px;opacity:.7}
  .fid-cli{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap}
  .fid-cli:last-child{border-bottom:0}
  .fid-cli .av{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:var(--card2);border:1px solid var(--line);font-weight:700;color:var(--accent);flex:none}
  .fid-cli .txt{flex:1;min-width:180px}.fid-cli .txt b{font-size:14.5px}.fid-cli .txt div{color:var(--muted);font-size:12.5px;margin-top:2px}
  .fid-cli .prog{width:150px;flex:none}
  .fid-cli .prog small{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:4px}
  .fid-cli .prog small b{color:var(--text)}
  .fid-cli .barra-p{height:8px;border-radius:9px;background:var(--line);overflow:hidden}.fid-cli .barra-p i{display:block;height:100%;background:var(--accent)}
  .fid-cli.cheio .barra-p i{background:var(--ok)}
  .fid-cli .acts{display:flex;gap:6px;flex-wrap:wrap}
  .fid-tag{font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:99px;background:rgba(76,195,138,.14);color:var(--ok);margin-left:6px}
  .fid-hist{max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:10px}
  .fid-hist div{display:flex;justify-content:space-between;gap:10px;padding:8px 12px;border-bottom:1px solid var(--line);font-size:13.5px}
  .fid-hist div:last-child{border-bottom:0}.fid-hist span{color:var(--muted)}
  @media (max-width:700px){.fid-cli .prog{width:100%}.fid-cli .acts{width:100%}.fid-cli .acts .btn{flex:1}}`;
  document.head.appendChild(css);

  /* ---------- regras ---------- */
  function regras() {
    const f = (BB.loja && BB.loja.fidelidade) || {};
    return { ativo: !!f.ativo, meta: Math.max(2, Math.min(50, +f.meta || 10)), premios: Array.isArray(f.premios) ? f.premios.filter(Boolean) : ["Corte grátis"], servicos: Array.isArray(f.servicos) ? f.servicos : [] };
  }
  const salvarRegras = (n, msg) => P.tentar(() => BB.salvarLoja({ fidelidade: n }), msg || "Fidelidade salva.");

  /* ---------- dados ---------- */
  const digitos = t => String(t || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  const foneBonito = d => d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d;
  // demonstração: monta os clientes a partir da agenda de exemplo (nada vai ao banco)
  function clientesDemo() {
    const m = {}, meta = regras().meta;
    BB.agendamentos().forEach(a => { const f = digitos(a.telefone); if (f.length < 10) return;
      const c = m[f] = m[f] || { id: "demo-" + f, telefone: f, nome: a.cliente, concluidos: 0, ultimo_em: null, fid_pontos: 0, fid_resgates: 0, criado_em: new Date(a.criadoEm).toISOString(), obs: "" };
      if (a.status === "concluido") { c.concluidos++; if (!c.ultimo_em || a.data > c.ultimo_em) c.ultimo_em = a.data; } });
    return Object.values(m).map((c, i) => Object.assign(c, { concluidos: c.concluidos + (i * 3) % 9, fid_pontos: Math.min(meta, (c.concluidos + i * 2) % (meta + 1)) }));
  }
  async function carregar() {
    if (!BB.loja) return;
    lojaId = BB.loja.id;
    if (DEMO) { lista = clientesDemo(); carregado = true; return; }
    const { data, error } = await sb.from("clientes").select("*").eq("barbearia_id", lojaId).order("atualizado_em", { ascending: false }).range(0, 2999);
    if (error) throw error;
    lista = data || []; carregado = true;
    ligarTempoReal();
  }
  function ligarTempoReal() {
    if (DEMO || !sb) return;
    if (canal) sb.removeChannel(canal);
    canal = sb.channel("clientes-" + lojaId + "-" + U.uid())
      .on("postgres_changes", { event: "*", schema: "public", table: "clientes", filter: "barbearia_id=eq." + lojaId }, p => {
        if (p.eventType === "DELETE") return;
        const novo = p.new, i = lista.findIndex(c => c.id === novo.id), antes = i >= 0 ? lista[i] : null;
        if (i >= 0) lista[i] = novo; else lista.unshift(novo);
        const r = regras();
        if (r.ativo && antes && antes.fid_pontos < r.meta && novo.fid_pontos >= r.meta)
          P.toast(`${novo.nome || foneBonito(novo.telefone)} completou o cartão fidelidade (${r.meta}). Resgate em Clientes.`);
        atualizarBadge();
        if (P.view === "clientes" && !$("#modal") && !P.digitando()) render();
      }).subscribe();
  }
  const prontos = () => regras().ativo ? lista.filter(c => c.fid_pontos >= regras().meta) : [];
  function atualizarBadge() { const b = $("#bdgClientes"), n = prontos().length; if (b) { b.textContent = n || ""; b.hidden = !n; } }

  /* ---------- tela ---------- */
  const ICONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.3"/><path d="M5.8 16.5c.6-1.8 1.8-2.7 3.2-2.7s2.6.9 3.2 2.7M14.5 10h4M14.5 13.5h3"/></svg>`;
  function render() {
    const main = $("#main");
    if (!carregado || lojaId !== (BB.loja && BB.loja.id)) {
      main.innerHTML = P.topo("Clientes") + `<div class="kpis">${'<div class="kpi"><div class="sk" style="height:12px;width:60%"></div><div class="sk" style="height:24px;width:40%;margin-top:8px"></div></div>'.repeat(4)}</div>
        <div class="card">${'<div class="sk" style="height:44px;margin-bottom:10px"></div>'.repeat(5)}</div>`;
      carregar().then(render).catch(e => { console.error(e); main.innerHTML = P.topo("Clientes") + `<div class="alerta">Não deu para carregar os clientes. ${String(e && e.message || "").includes("clientes") ? "Falta rodar o SQL 024 no Supabase." : "Confira a internet e tente de novo."}</div>`; });
      return;
    }
    if (DEMO && !lista.length) lista = clientesDemo();          // demonstração: a agenda de exemplo chega depois da loja
    const r = regras(), hoje = U.hoje(), mes = hoje.slice(0, 7);
    const voltaram = lista.filter(c => c.concluidos >= 2).length;
    const sumidos = c => c.ultimo_em && c.ultimo_em < U.addDias(hoje, -35);
    let l = lista.slice();
    if (busca) { const b = busca.toLowerCase(), d = digitos(busca); l = l.filter(c => (c.nome || "").toLowerCase().includes(b) || (d && c.telefone.includes(d))); }
    if (filtro === "premio") l = l.filter(c => r.ativo && c.fid_pontos >= r.meta);
    if (filtro === "sumidos") l = l.filter(sumidos);
    if (filtro === "fieis") l = l.filter(c => c.concluidos >= 5);
    l.sort((a, b) => (b.ultimo_em || "").localeCompare(a.ultimo_em || "") || b.concluidos - a.concluidos);

    let html = P.topo("Clientes", `<button class="btn" id="fidIr">Cartão fidelidade</button>`);
    html += `<div class="kpis">
      <div class="kpi"><small>Clientes cadastrados</small><b>${lista.length}</b><span>${lista.filter(c => (c.criado_em || "").slice(0, 7) === mes).length} novos este mês</span></div>
      <div class="kpi"><small>Voltaram (2+ atendimentos)</small><b>${lista.length ? Math.round(voltaram / lista.length * 100) : 0}%</b><span>${voltaram} clientes</span></div>
      <div class="kpi"><small>Prêmio para entregar</small><b>${prontos().length}</b><span>${r.ativo ? "cartão de " + r.meta : "fidelidade desligada"}</span></div>
      <div class="kpi"><small>Sumidos (35+ dias)</small><b>${lista.filter(sumidos).length}</b><span>chame no WhatsApp</span></div></div>`;

    // lista
    html += `<div class="barra"><input id="fidBusca" placeholder="Buscar por nome ou WhatsApp" value="${esc(busca)}" style="max-width:300px">
      <div class="seg">${[["todos", "Todos"], ["premio", "Com prêmio"], ["fieis", "Fiéis (5+)"], ["sumidos", "Sumidos"]].map(([k, v]) => `<button data-ffil="${k}" class="${filtro === k ? "on" : ""}">${v}</button>`).join("")}</div></div>`;
    html += `<div class="card" style="padding:0">${l.length ? l.slice(0, quantos).map(c => linha(c, r)).join("") :
      `<div class="muted" style="padding:22px;text-align:center;font-size:14.5px">${lista.length ? "Nenhum cliente nesse filtro." : "Os clientes aparecem aqui sozinhos quando agendam pelo link ou no balcão com WhatsApp."}</div>`}</div>
      ${l.length > quantos ? `<button class="btn" id="fidMais" style="width:100%;margin-top:12px">Mostrar mais (${l.length - quantos})</button>` : ""}`;
    // configuração
    const servs = cfg.servicos();
    html += `<div class="card" id="fidCfg" style="margin-top:28px"><h3>Cartão fidelidade ${r.ativo ? `<span class="fid-tag">ligado</span>` : ""}</h3><div class="fid-cfg">
      <p class="muted" style="margin:0;font-size:14.5px">Para quem não é assinante. O cliente vê o cartão no link de agendamento e o ponto soma sozinho quando você toca em <b>Concluir</b> na agenda.</p>
      <div class="fid-lin"><label class="chk"><input type="checkbox" id="fidAtivo" ${r.ativo ? "checked" : ""}> Ligar cartão fidelidade</label>
        <span class="fid-lin" style="gap:8px"><span class="muted" style="font-size:14.5px">A cada</span><input type="number" id="fidMeta" min="2" max="50" value="${r.meta}" inputmode="numeric"><span class="muted" style="font-size:14.5px">atendimentos, ganha um prêmio.</span></span></div>
      <div><label>Prêmios que você oferece (o cliente escolhe um na hora de resgatar)</label>
        <div class="fid-prem" id="fidPrem">${uniq(SUGESTOES.concat(r.premios)).map(p => `<button type="button" data-prem="${esc(p)}" class="${r.premios.includes(p) ? "on" : ""}">${r.premios.includes(p) ? "✓ " : "+ "}${esc(p)}${SUGESTOES.includes(p) ? "" : `<span class="x" data-rmprem="${esc(p)}" title="Remover">✕</span>`}</button>`).join("")}</div>
        <div class="fid-lin" style="margin-top:8px"><input id="fidNovoPrem" maxlength="40" placeholder="Outro prêmio (ex.: Pomada, Hidratação)" style="max-width:320px"><button class="btn mini" id="fidAddPrem" type="button">Adicionar</button></div></div>
      <div><label>Quais serviços contam ponto (nenhum marcado = todos)</label>
        <div class="fid-lin">${servs.map(s => `<label class="chk"><input type="checkbox" data-fserv="${esc(s.id)}" ${r.servicos.includes(s.id) ? "checked" : ""}> ${esc(s.nome)}</label>`).join("")}</div></div>
    </div></div>`;

    $("#main").innerHTML = html;
    ligar(r);
    atualizarBadge();
  }
  const uniq = a => a.filter((x, i) => a.indexOf(x) === i);
  function linha(c, r) {
    const cheio = r.ativo && c.fid_pontos >= r.meta, nome = c.nome || "Sem nome";
    return `<div class="fid-cli ${cheio ? "cheio" : ""}"><div class="av">${esc(nome.trim().charAt(0).toUpperCase() || "?")}</div>
      <div class="txt"><b>${esc(nome)}</b>${cheio ? `<span class="fid-tag">prêmio liberado</span>` : ""}<div>${esc(foneBonito(c.telefone))} · ${c.concluidos} atendimento${c.concluidos === 1 ? "" : "s"}${c.ultimo_em ? " · último " + U.dataCurta(c.ultimo_em) : ""}${c.fid_resgates ? " · " + c.fid_resgates + " prêmio(s)" : ""}</div></div>
      ${r.ativo ? `<div class="prog"><small><span>Cartão</span><b>${Math.min(c.fid_pontos, r.meta)}/${r.meta}</b></small><div class="barra-p"><i style="width:${Math.min(100, c.fid_pontos / r.meta * 100)}%"></i></div></div>` : ""}
      <div class="acts">${cheio ? `<button class="btn mini prim" data-fres="${c.id}">Entregar prêmio</button>` : ""}${window.EFAssin ? `<button class="btn mini" data-fassin="${c.id}">Assinatura</button>` : ""}<button class="btn mini" data-fhist="${c.id}">Histórico</button><a class="btn mini zap" target="_blank" rel="noopener" href="${esc(zap(c, r))}">WhatsApp</a></div></div>`;
  }
  function linkCliente() { return new URL("../?b=" + encodeURIComponent(C.id), location.href).href; }
  function zap(c, r) {
    const n = String(c.nome || "").split(" ")[0] || "tudo bem", premios = r.premios.join(", ");
    let t;
    if (r.ativo && c.fid_pontos >= r.meta) t = `Olá, ${n}! Você completou o cartão fidelidade da ${C.nome} No próximo horário é só escolher: ${premios}. Agende por aqui: ${linkCliente()}`;
    else if (c.ultimo_em && c.ultimo_em < U.addDias(U.hoje(), -35)) t = `Olá, ${n}! Faz tempo que você não passa na ${C.nome}. Bora deixar o visual em dia? Agende por aqui: ${linkCliente()}`;
    else if (r.ativo) t = `Olá, ${n}! Seu cartão fidelidade na ${C.nome} está em ${c.fid_pontos} de ${r.meta}. Faltam ${Math.max(0, r.meta - c.fid_pontos)} para ganhar ${premios}. Agende: ${linkCliente()}`;
    else t = `Olá, ${n}! Aqui é da ${C.nome}. Agende seu horário por aqui: ${linkCliente()}`;
    return BB.linkZap(c.telefone, t);
  }
  function ligar(r) {
    const mais = $("#fidMais"); if (mais) mais.onclick = () => { quantos += 60; const y = scrollY; render(); window.scrollTo(0, y); };
    const ir = $("#fidIr"); if (ir) ir.onclick = () => $("#fidCfg").scrollIntoView({ behavior: "smooth", block: "start" });
    const m = $("#main");
    $("#fidAtivo").onchange = e => salvarRegras(Object.assign({}, r, { ativo: e.target.checked }), e.target.checked ? "Cartão fidelidade ligado: já aparece no link do cliente." : "Cartão fidelidade desligado.").then(render);
    $("#fidMeta").onchange = e => { const v = Math.max(2, Math.min(50, parseInt(e.target.value, 10) || 10)); salvarRegras(Object.assign({}, r, { meta: v })).then(render); };
    m.querySelectorAll("[data-prem]").forEach(b => b.onclick = e => {
      const rm = e.target.closest("[data-rmprem]"), p = b.dataset.prem;
      let l = r.premios.filter(x => x !== p);
      if (!rm && !r.premios.includes(p)) l = r.premios.concat(p);
      if (!l.length) { P.toast("Deixe pelo menos um prêmio."); return; }
      salvarRegras(Object.assign({}, r, { premios: l })).then(render);
    });
    const add = () => { const v = $("#fidNovoPrem").value.trim().slice(0, 40); if (!v) return; salvarRegras(Object.assign({}, r, { premios: uniq(r.premios.concat(v)) })).then(render); };
    $("#fidAddPrem").onclick = add; $("#fidNovoPrem").onkeydown = e => { if (e.key === "Enter") add(); };
    m.querySelectorAll("[data-fserv]").forEach(c => c.onchange = () => {
      const l = [...m.querySelectorAll("[data-fserv]:checked")].map(x => x.dataset.fserv);
      salvarRegras(Object.assign({}, r, { servicos: l }), l.length ? "Só esses serviços contam ponto." : "Todos os serviços contam ponto.");
    });
    let t; $("#fidBusca").oninput = e => { clearTimeout(t); t = setTimeout(() => { busca = e.target.value; render(); const i = $("#fidBusca"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    m.querySelectorAll("[data-ffil]").forEach(b => b.onclick = () => { filtro = b.dataset.ffil; render(); });
    m.querySelectorAll("[data-fres]").forEach(b => b.onclick = () => resgatar(lista.find(c => c.id === b.dataset.fres)));
    m.querySelectorAll("[data-fassin]").forEach(b => b.onclick = () => window.EFAssin && EFAssin.abrirCliente(b.dataset.fassin));
    m.querySelectorAll("[data-fhist]").forEach(b => b.onclick = () => historico(lista.find(c => c.id === b.dataset.fhist)));
  }

  /* ---------- resgate e histórico ---------- */
  function trocar(novo) { const i = lista.findIndex(c => c.id === novo.id); if (i >= 0) lista[i] = Object.assign({}, lista[i], novo); }
  function resgatar(c) {
    if (!c) return; const r = regras();
    P.modal(`<h2>Entregar prêmio</h2><p class="muted" style="font-size:14.5px;margin:0 0 12px">${esc(c.nome || "Cliente")} completou ${r.meta} atendimentos. O que ele levou?</p>
      <div class="campos">${r.premios.map((p, i) => `<label class="chk"><input type="radio" name="fidP" value="${esc(p)}" ${i ? "" : "checked"}> ${esc(p)}</label>`).join("")}</div>
      <p class="muted" style="font-size:14.5px;margin:12px 0 0">O cartão volta para ${Math.max(0, c.fid_pontos - r.meta)}/${r.meta} e o resgate fica no histórico.</p>
      <div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="fidResOk">Confirmar entrega</button></div>`, () => {
      $("#fidResOk").onclick = async () => {
        const premio = (document.querySelector('input[name="fidP"]:checked') || {}).value || "";
        $("#fidResOk").disabled = true;
        const novo = await P.tentar(async () => {
          if (DEMO) return Object.assign({}, c, { fid_pontos: c.fid_pontos - r.meta, fid_resgates: c.fid_resgates + 1 });
          const { data, error } = await sb.rpc("fidelidade_resgatar", { p_cliente: c.id, p_premio: premio }); if (error) throw error; return data;
        }, "Prêmio entregue: " + premio + ".");
        P.fecharModal(); if (novo) trocar(novo); render();
      };
    });
  }
  const hoje_iso = () => new Date().toISOString().slice(0, 10);
  async function historico(c) {
    if (!c) return; const r = regras();
    P.modal(`<h2>${esc(c.nome || "Cliente")}</h2><p class="muted" style="font-size:14.5px;margin:-6px 0 12px">${esc(foneBonito(c.telefone))} · cliente desde ${U.dataCurta(String(c.criado_em).slice(0, 10))}/${String(c.criado_em).slice(2, 4)}</p>
      <div class="campos"><div class="grid2"><div><label>Nome</label><input id="fhNome" maxlength="80" value="${esc(c.nome || "")}"></div>
        ${r.ativo ? `<div><label>Pontos no cartão (ajuste, ex.: cartão de papel)</label><input id="fhPts" type="number" min="0" max="500" value="${c.fid_pontos}"></div>` : ""}</div>
        <div><label>Observação (só a equipe vê)</label><input id="fhObs" maxlength="300" value="${esc(c.obs || "")}" placeholder="Ex.: prefere máquina 2 nas laterais"></div>
        <div><label>Alergias (só a equipe vê)</label><input id="fhAler" maxlength="300" value="${esc(c.alergias || "")}" placeholder="Ex.: fenilenodiamina"></div>
        <div><label>Histórico de química</label><div class="fid-hist" id="fhQuim"><div><span>Carregando…</span></div></div>
          <div class="grid2" style="margin-top:8px"><div><label>Tipo</label><select id="fqTipo"><option value="coloracao">Coloração</option><option value="alisamento">Alisamento</option><option value="descoloracao">Descoloração</option><option value="permanente">Permanente</option><option value="outro">Outro</option></select></div><div><label>Produto e tom</label><input id="fqProd" maxlength="80" placeholder="Ex.: Linha X · 6.3"></div></div>
          <div class="grid2"><div><label>Tempo de pausa (min)</label><input id="fqPausa" type="number" min="0" max="240"></div><div><label>Teste de mecha</label><select id="fqMecha"><option value="nao">Não fez</option><option value="ok">Ok</option><option value="reacao">Reação</option></select></div></div>
          <div><label>Observação da química</label><input id="fqObs" maxlength="300"></div>
          <button class="btn" id="fqSalvar" type="button" style="margin-top:8px">Registrar química</button></div>
        <div><label>Galeria: trabalho pronto desta cliente (link https da foto)</label>
          <div class="grid2"><div><input id="fgUrl" maxlength="400" placeholder="https://…"></div><div><input id="fgLeg" maxlength="120" placeholder="Legenda, ex.: Mechas e tom mel"></div></div>
          <label style="display:flex;gap:10px;align-items:center;margin:10px 0;line-height:1.35"><input type="checkbox" id="fgAut" style="width:18px;height:18px;min-width:18px;margin:0;padding:0;flex:none"> <span>A cliente autorizou aparecer na galeria pública</span></label>
          <button class="btn" id="fgSalvar" type="button">Publicar na galeria</button>
          <p class="muted" style="font-size:13px;margin:6px 0 0">Sem a autorização marcada, a foto fica guardada e não aparece para ninguém.</p></div>
        <div><label>Atendimentos e prêmios</label><div class="fid-hist" id="fhLista"><div><span>Carregando…</span></div></div></div></div>
      <div class="fim">${window.EFAssin ? `<button class="btn" id="fhAssin" style="margin-right:auto">Assinatura</button>` : ""}<button class="btn ghost" data-fechar>Fechar</button><button class="btn prim" id="fhSalvar">Salvar</button></div>`, async () => {
      const ba = $("#fhAssin"); if (ba) ba.onclick = () => { P.fecharModal(); EFAssin.abrirCliente(c.id); };
      $("#fhSalvar").onclick = async () => {
        const nome = $("#fhNome").value.trim(), obs = $("#fhObs").value.trim(), aler = $("#fhAler").value.trim(), pts = $("#fhPts") ? parseInt($("#fhPts").value, 10) : c.fid_pontos;
        $("#fhSalvar").disabled = true;
        const ok = await P.tentar(async () => {
          if (DEMO) { trocar({ id: c.id, nome, obs, alergias: aler, fid_pontos: pts }); return true; }
          if (nome !== (c.nome || "") || obs !== (c.obs || "") || aler !== (c.alergias || "")) { const { error } = await sb.from("clientes").update({ nome, obs, alergias: aler, atualizado_em: new Date().toISOString() }).eq("id", c.id); if (error) throw error; trocar({ id: c.id, nome, obs, alergias: aler }); }
          if (pts !== c.fid_pontos && !isNaN(pts)) { const { data, error } = await sb.rpc("fidelidade_ajustar", { p_cliente: c.id, p_pontos: pts }); if (error) throw error; trocar(data); }
          return true;
        }, "Cliente salvo.");
        if (ok) { P.fecharModal(); render(); } else $("#fhSalvar").disabled = false;
      };
      // 051: histórico de química (só a equipe; a tabela tem RLS de membro)
      const QUIM_TIPO = { coloracao: "Coloração", alisamento: "Alisamento", descoloracao: "Descoloração", permanente: "Permanente", outro: "Outro" }, MECHA = { nao: "não fez", ok: "ok", reacao: "reação" };
      const desenharQuim = lista => { const el = $("#fhQuim"); if (!el) return; el.innerHTML = lista.length ? lista.map(q => `<div><span>${U.dataCurta(String(q.data).slice(0, 10))} · ${esc(QUIM_TIPO[q.tipo] || q.tipo)}${q.produto ? " · " + esc(q.produto) : ""}${q.tempo_pausa_min ? " · pausa " + q.tempo_pausa_min + " min" : ""}</span><b>mecha: ${esc(MECHA[q.teste_mecha] || q.teste_mecha)}</b></div>`).join("") : `<div><span>Nenhum registro ainda.</span></div>`; };
      let quimLista = [];
      if (DEMO) {
        // Demonstração: só algumas clientes têm um registro de exemplo; as outras começam vazias.
        const base = (window.EF_QUIM_DEMO = window.EF_QUIM_DEMO || {});
        const exemplo = [...String(c.id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 4 === 0;
        quimLista = base[c.id] = base[c.id] || (exemplo ? [{ data: hoje_iso(), tipo: "coloracao", produto: "Linha X · 6.3", tempo_pausa_min: 40, teste_mecha: "ok", observacao: "Sem reação" }] : []);
        desenharQuim(quimLista);
      }
      else { try { const q = await sb.from("cliente_quimica").select("*").eq("cliente_id", c.id).order("data", { ascending: false }).range(0, 49); if (q.error) throw q.error; quimLista = q.data || []; desenharQuim(quimLista); } catch (e) { const el = $("#fhQuim"); if (el) el.innerHTML = `<div><span>Não deu para carregar o histórico de química.</span></div>`; } }
      // 052: galeria de trabalhos. Só aparece no link público com autorização confirmada
      $("#fgSalvar").onclick = async () => {
        const url = $("#fgUrl").value.trim(), leg = $("#fgLeg").value.trim(), aut = $("#fgAut").checked;
        if (!/^https:\/\//.test(url)) { P.tentar(async () => { throw new Error("Cole o link da foto que começa com https://"); }, ""); return; }
        const ok = await P.tentar(async () => {
          if (DEMO) { (window.EF_GAL_DEMO = window.EF_GAL_DEMO || []).push({ foto_url: url, legenda: leg, autorizacao_confirmada: aut, publicada: aut }); return true; }
          const { error } = await sb.from("galeria_trabalhos").insert({ barbearia_id: lojaId, foto_url: url, legenda: leg, autorizacao_confirmada: aut, publicada: aut }); if (error) throw error;
          return true;
        }, aut ? "Foto publicada na galeria." : "Foto guardada (sem autorização, não aparece).");
        if (ok) { $("#fgUrl").value = ""; $("#fgLeg").value = ""; $("#fgAut").checked = false; }
      };
      $("#fqSalvar").onclick = async () => {
        const reg = { tipo: $("#fqTipo").value, produto: $("#fqProd").value.trim(), tempo_pausa_min: $("#fqPausa").value ? parseInt($("#fqPausa").value, 10) : null, teste_mecha: $("#fqMecha").value, observacao: $("#fqObs").value.trim() };
        const ok = await P.tentar(async () => {
          if (DEMO) { quimLista.unshift(Object.assign({ data: hoje_iso() }, reg)); return true; }
          const { error } = await sb.from("cliente_quimica").insert(Object.assign({ barbearia_id: lojaId, cliente_id: c.id }, reg)); if (error) throw error;
          const q = await sb.from("cliente_quimica").select("*").eq("cliente_id", c.id).order("data", { ascending: false }).range(0, 49); quimLista = q.data || []; return true;
        }, "Química registrada.");
        if (ok) { desenharQuim(quimLista); $("#fqProd").value = ""; $("#fqPausa").value = ""; $("#fqObs").value = ""; }
      };
      if (DEMO) { $("#fhLista").innerHTML = desenharHist(BB.agendamentos().filter(a => digitos(a.telefone) === c.telefone).map(a => ({ data: a.data, hora: a.hora, servico_nome: a.servicoNome, status: a.status, preco: a.preco })), []); return; }
      try {
        const [ags, evs] = await Promise.all([
          sb.from("agendamentos").select("data,hora,servico_nome,status,preco,fid_contou").eq("cliente_id", c.id).order("data", { ascending: false }).order("hora", { ascending: false }).range(0, 59),
          sb.from("fidelidade_eventos").select("tipo,premio,pontos_antes,pontos_depois,criado_em").eq("cliente_id", c.id).order("criado_em", { ascending: false }).range(0, 29)]);
        if (ags.error) throw ags.error;
        const el = $("#fhLista"); if (el) el.innerHTML = desenharHist(ags.data || [], evs.data || []);
      } catch (e) { const el = $("#fhLista"); if (el) el.innerHTML = `<div><span>Não deu para carregar o histórico.</span></div>`; }
    });
  }
  const NOME_ST = { agendado: "Agendado", chegou: "Chegou", atendendo: "Em atendimento", concluido: "Concluído", falta: "Faltou", cancelado: "Cancelado", aguardando_sinal: "Aguardando sinal" };
  function desenharHist(ags, evs) {
    const itens = ags.map(a => ({ k: a.data + String(a.hora).slice(0, 5), html: `<div><span>${U.dataCurta(a.data)} ${String(a.hora).slice(0, 5)} · ${esc(a.servico_nome)}</span><b>${NOME_ST[a.status] || esc(a.status)}${a.fid_contou ? " · +1 ✓" : ""}</b></div>` }))
      .concat(evs.map(e => ({ k: String(e.criado_em).slice(0, 16).replace("T", ""), html: `<div><span>${U.dataCurta(String(e.criado_em).slice(0, 10))} · ${e.tipo === "resgate" ? "Prêmio: " + esc(e.premio) : "Ajuste de pontos"}</span><b>${e.pontos_antes} → ${e.pontos_depois}</b></div>` })))
      .sort((a, b) => b.k.localeCompare(a.k));
    return itens.length ? itens.map(i => i.html).join("") : `<div><span>Nenhum atendimento ainda.</span></div>`;
  }

  P.registrar("clientes", { rotulo: "Clientes", icone: ICONE, render, antesDe: "equipe", badge: "bdgClientes" });
  // trocou de loja ou mudou a ficha: recarrega na próxima vez que abrir
  BB.on("loja", () => { if (BB.loja && BB.loja.id !== lojaId) { carregado = false; if (canal && sb) { sb.removeChannel(canal); canal = null; } carregar().then(atualizarBadge).catch(() => {}); } else if (P.view === "clientes" && !$("#modal") && !P.digitando()) render(); });
})();
