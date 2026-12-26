/* =========================================================
   Painel do salão · Trabalhos (galeria_trabalhos, sql/052)
   As fotos publicadas aqui são a frente do app da cliente.
   Só publica com a autorização da cliente marcada: o banco também trava.
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB || !window.PainelExtra) return;
  const P = window.PainelExtra, { cfg, U } = BB, esc = U.esc, sb = BB.sb, $ = s => document.querySelector(s);
  let lista = [], lojaId = null, pronta = false, falhou = false, buscando = null;
  const T = () => sb.from("galeria_trabalhos");
  const foto = g => BB.urlArq(g.foto_url);
  const publicadas = () => lista.filter(g => g.publicada);
  const paradas = () => lista.filter(g => !g.publicada);

  function carregar() {
    if (buscando) return buscando;
    lojaId = BB.loja.id;
    buscando = T().select("*").eq("barbearia_id", lojaId).order("ordem").order("criado_em", { ascending: false }).range(0, 199)
      .then(({ data, error }) => { falhou = !!error; if (error) console.error(error); lista = data || []; pronta = true; buscando = null; });
    return buscando;
  }
  // o Início e a ficha da cliente também usam a lista: carrega uma vez e redesenha quando chegar
  function garantir() { if (BB.loja && (!pronta || lojaId !== BB.loja.id)) { pronta = false; carregar().then(() => { if (["inicio", "trabalhos", "divulgacao"].includes(P.view) && !$("#modal") && !P.digitando()) P.render(); }); } }

  async function mudar(id, campos, msg) {
    return P.tentar(async () => {
      const { error } = await T().update(campos).eq("id", id); if (error) throw error;
      const g = lista.find(x => x.id === id); if (g) Object.assign(g, campos);
      return true;
    }, msg);
  }
  function publicar(id) {
    const g = lista.find(x => x.id === id); if (!g) return;
    const vai = async () => { if (await mudar(id, { autorizacao_confirmada: true, publicada: true }, "Publicada: já aparece no app.")) P.render(); };
    if (g.autorizacao_confirmada) return vai();
    P.modal(`<h2>A cliente autorizou?</h2><p class="muted">A foto vai aparecer no app para qualquer pessoa, e pode entrar nas artes de divulgação. Só publique se ela disse que pode.</p>
      <div class="fim"><button class="btn ghost" data-fechar>Ainda não</button><button class="btn prim" id="tbSim">Ela autorizou, publicar</button></div>`, () => { $("#tbSim").onclick = () => { P.fecharModal(); vai(); }; });
  }

  /* ---------- foto nova ou editar ---------- */
  function editar(g, arquivo) {
    const nova = !g; g = g || { legenda: "", servico_nome: "", autorizacao_confirmada: false, publicada: false };
    const url = arquivo ? URL.createObjectURL(arquivo) : foto(g);
    P.modal(`<h2>${nova ? "Foto nova" : "Editar trabalho"}</h2><img class="tb-pre" src="${esc(url)}" alt=""><div class="campos">
      <div><label for="tbLeg">Nome do trabalho</label><input id="tbLeg" maxlength="60" value="${esc(g.legenda)}" placeholder="Ex.: Cobre acetinado"></div>
      <div><label for="tbServ">Serviço (é o que a cliente agenda ao tocar em “Quero esse”)</label><select id="tbServ"><option value="">Nenhum</option>${cfg.servicos().map(s => `<option ${s.nome === g.servico_nome ? "selected" : ""}>${esc(s.nome)}</option>`).join("")}</select></div>
      <label class="chk"><input type="checkbox" id="tbAut" ${g.autorizacao_confirmada ? "checked" : ""}> A cliente autorizou aparecer no app e nas artes do salão</label></div>
      <div class="fim">${nova ? `<button class="btn ghost" data-fechar>Cancelar</button>` : `<button class="btn bad" id="tbApagar">Apagar</button>`}<button class="btn prim" id="tbOk"></button></div>`, () => {
      const ok = $("#tbOk"), aut = $("#tbAut"), rot = () => { ok.textContent = aut.checked && (nova || g.publicada) ? (nova ? "Publicar" : "Salvar") : nova ? "Guardar sem publicar" : "Salvar"; };
      aut.onchange = rot; rot();
      ok.onclick = async () => {
        ok.disabled = true; ok.textContent = "Salvando";
        const c = { legenda: $("#tbLeg").value.trim(), servico_nome: $("#tbServ").value, autorizacao_confirmada: aut.checked, publicada: aut.checked && (nova || g.publicada) };
        const r = nova ? await P.tentar(async () => {
          const foto_url = await BB.enviarFotoProduto(arquivo, "trabalho");
          const { data, error } = await T().insert(Object.assign({ barbearia_id: lojaId, foto_url, ordem: Math.min(0, ...lista.map(g => +g.ordem || 0)) - 1 }, c)).select().single(); if (error) throw error;
          lista.unshift(data); return true;
        }, c.publicada ? "Publicada: já aparece no app." : "Guardada. Publique quando a cliente autorizar.") : await mudar(g.id, c, "Salvo.");
        if (r) { P.fecharModal(); P.render(); } else { ok.disabled = false; rot(); }
      };
      const ap = $("#tbApagar"); if (ap) ap.onclick = async () => {
        if (!confirm("Apagar este trabalho? A foto sai do app.")) return;
        if (await P.tentar(async () => { const { error } = await T().delete().eq("id", g.id); if (error) throw error; lista = lista.filter(x => x.id !== g.id); return true; }, "Trabalho apagado.")) { P.fecharModal(); P.render(); }
      };
    });
  }
  const escolher = i => { const f = i.files[0]; i.value = ""; if (f) editar(null, f); };

  /* ---------- tela ---------- */
  function render() {
    garantir();
    const pub = publicadas(), par = paradas();
    const cartao = g => `<figure class="tb-i"><button data-ed="${esc(g.id)}" aria-label="Editar ${esc(g.legenda || "trabalho")}"><img src="${esc(foto(g))}" alt="" loading="lazy"></button><figcaption><b>${esc(g.legenda || "Sem nome")}</b><span>${esc(g.servico_nome || "Sem serviço")}</span></figcaption>
      ${g.publicada ? `<button class="lk" data-tirar="${esc(g.id)}">Tirar do app</button>` : `<button class="btn mini" data-pub="${esc(g.id)}">${g.autorizacao_confirmada ? "Publicar" : "Falta autorizar"}</button>`}</figure>`;
    $("#main").innerHTML = P.topo("Trabalhos", `<label class="btn prim">Adicionar foto<input type="file" id="tbArq" accept="image/*" hidden></label>`) +
      (!pronta ? `<div class="tb-l">${'<div class="sk" style="height:260px"></div>'.repeat(4)}</div>` : falhou ? `<div class="tudo-ok">Não deu para carregar as fotos. Confira a internet e abra a tela de novo.</div>` :
        (par.length ? `<h2 class="sec">Esperando você publicar</h2><div class="tb-l">${par.map(cartao).join("")}</div>` : "") +
        `<h2 class="sec">No app agora</h2>${pub.length ? `<p class="muted">As cinco primeiras abrem o app da cliente. O resto aparece na aba Trabalhos.</p><div class="tb-l">${pub.map(cartao).join("")}</div>`
          : `<div class="tudo-ok">Nenhuma foto publicada. Enquanto isso, o app abre com a foto escolhida em Configurações. Adicione a primeira foto de um trabalho seu.</div>`}`);
    const a = $("#tbArq"); if (a) a.onchange = () => escolher(a);
    ligar($("#main"));
  }
  function ligar(m) {
    m.querySelectorAll("[data-pub]").forEach(b => b.onclick = () => publicar(b.dataset.pub));
    m.querySelectorAll("[data-tirar]").forEach(b => b.onclick = async () => { if (await mudar(b.dataset.tirar, { publicada: false }, "Saiu do app.")) P.render(); });
    m.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => editar(lista.find(g => g.id === b.dataset.ed)));
  }

  /* ---------- faixa no Início ---------- */
  function blocoInicio() {
    garantir(); const l = paradas().slice(0, 4); if (!l.length) return "";
    return `<h2 class="sec">Fotos para a vitrine</h2><div class="tb-f">${l.map(g => `<div><img src="${esc(foto(g))}" alt="" class="${g.autorizacao_confirmada ? "" : "nao"}"><p><b>${esc(g.legenda || "Sem nome")}</b>${g.autorizacao_confirmada ? "Autorizou" : "Falta autorizar"}</p><button class="lk" data-pub="${esc(g.id)}">${g.autorizacao_confirmada ? "Publicar" : "Ela já autorizou"}</button></div>`).join("")}</div>`;
  }
  const ICONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M4 18l5.5-5 3.5 3 3-2.5 5 4.5"/></svg>`;
  P.registrar("trabalhos", { rotulo: "Trabalhos", icone: ICONE, render, antesDe: "equipe" });
  window.PainelTrabalhos = { publicadas, blocoInicio, ligarInicio: ligar, fotoDe: i => { const l = publicadas(); return l.length ? foto(l[i % l.length]) : ""; }, garantir };
})();
