/* =========================================================
   Orçamentos de serviços · página que o CLIENTE abre pelo link
   Sem login. Confere sozinha se o prestador mudou alguma coisa.
   ========================================================= */
window.ORC_VER = function (raiz, token, meu) {
  "use strict";
  const O = window.ORC, { esc, brl, num, dados } = O, $ = s => document.querySelector(s);
  let d = null, tempo = null, vivo = true, acabou = "";
  const SUG = () => [d.orc.areas.some(a => a === "eletrica" || a === "encanamento") ? "Quero mais um ponto" : "Incluir mais um serviço", "Tirar um item", "Trocar o material", "Outro prazo", "Outra forma de pagamento", "Rever o valor"];
  const aviso = (t, p, b) => { raiz.innerHTML = `<div class="sozinha"><h1>${t}</h1><p>${p}</p>${b || ""}</div>`; };
  const primeiro = n => String(n || "").trim().split(/\s+/)[0] || "";
  async function buscar(sil) {
    let n; try { if (dados.erroConfig) throw new Error(dados.erroConfig); n = token ? await dados.abrir(token, meu) : null; } catch (e) { if (!sil) { aviso("Não abriu", esc(O.erro(e)), `<button class="bt" id="dn">Tentar de novo</button>`); $("#dn").onclick = () => buscar(); } return; }
    if (!vivo) return;
    if (!n) return aviso("Link não encontrado", "Confira se o endereço veio inteiro ou peça o link de novo para quem mandou.");
    O.aplicarVisual(n.loja.visual);
    if (n.rascunho) { d = null; return aviso("Este orçamento ainda não está pronto", `${esc(n.loja.nome)} ainda está montando. Peça o link de novo mais tarde.`); }
    const antes = d; d = n; const k = x => x && x.orc.versao + x.orc.status + x.orc.respondido_em;
    if (sil && k(antes) === k(d)) return;
    const mudou = sil && antes && antes.orc.versao !== d.orc.versao; if (mudou) { O.fecharFolha(); acabou = ""; }
    if (sil && document.getElementById("folha")) return;
    pinta(); if (mudou) O.toast("O orçamento foi atualizado agora.");
  }
  const zapAviso = () => { const o = d.orc, t = { aprovado: `Olá! Aprovei o orçamento "${o.titulo}", no valor de ${brl(o.total)}. Pode combinar o início comigo?`, mudanca: `Olá! Vi o orçamento "${o.titulo}" e pedi uma mudança: ${o.mensagem}`, recusado: `Olá! Vi o orçamento "${o.titulo}" e desta vez não vou seguir.${o.mensagem ? " " + o.mensagem : ""}` }[o.status];
    return O.foneZap(d.loja.whatsapp).length >= 12 ? `<a class="bt zap" target="_blank" rel="noopener" href="${esc(O.linkZap(d.loja.whatsapp, t))}">Avisar ${esc(d.loja.nome)} no WhatsApp</a>` : ""; };
  function pinta() {
    const o = d.orc, l = d.loja, aberto = ["enviado", "mudanca"].includes(o.status) && !o.vencido, a = o.areas[0] || "obra", pre = d.meu;
    const itens = O.grupos(o.itens).map(g => `<section class="grupo"><h3><span>${esc(g.nome)}</span><b>${brl(g.total)}</b></h3>${g.itens.map(i => `<div class="item"><span>${esc(i.descricao)}<small>${i.unidade === "vb" && +i.qtd === 1 ? "" : `${i.unidade === "vb" ? num(i.qtd) : esc(O.medida(i.qtd, i.unidade))} × ${brl(i.valor)} · `}${i.tipo === "material" ? "material" : "mão de obra"}</small></span><b>${brl(O.totalItem(i))}</b></div>`).join("")}</section>`).join("");
    const resposta = { aprovado: `<div class="fecho bom" id="fecho"><h2>Orçamento aprovado</h2><p>${esc(o.respondido_por)} aprovou ${brl(o.total)} ${O.quando(o.respondido_em)}.</p>${zapAviso()}<p class="nota">Toque para avisar ${esc(l.nome)} e combinar o início.</p></div>`,
      concluido: `<div class="fecho bom"><h2>Serviço concluído</h2><p>Aprovado por ${esc(o.respondido_por)}.</p></div>`,
      mudanca: `<div class="fecho" id="fecho"><h2>Mudança pedida</h2><q>${esc(o.mensagem)}</q>${zapAviso()}<p class="nota">Toque para avisar ${esc(l.nome)}. Quando o orçamento mudar, a versão nova aparece neste mesmo link.</p></div>`,
      recusado: `<div class="fecho" id="fecho"><h2>Orçamento não aprovado</h2><p>Sua resposta ficou registrada.</p>${zapAviso()}</div>` }[o.status] || "";
    raiz.innerHTML = `${pre ? `<p class="faixa previa">${o.status === "rascunho" ? "Rascunho: só você vê. " : "Você está vendo como o cliente. "}${window.ORC_UMA_PAGINA ? `<a href="#" id="voltaP">Voltar ao painel</a>` : ""}</p>` : ""}<main class="tela cliente ${aberto && !(pre && o.status === "rascunho") ? "com-pe" : ""}">
      <header class="abre alta" style="--foto:url('${O.foto(a)}')"><div class="quem">${l.logo_url ? `<img src="${esc(l.logo_url)}" alt="">` : ""}<span>${esc(l.nome)}</span></div><h1>${esc(o.titulo)}</h1>
        <p>Para ${esc(o.cliente || "você")}${o.endereco ? "<br>" + esc(o.endereco) : ""}</p><strong class="grande">${brl(o.total)}</strong>
        ${O.trena([{ nome: "Mão de obra", v: o.total_mao, c: "cheio" }, { nome: "Material", v: o.total_material, c: "ponto" }])}
        <div class="legenda">${o.total_mao ? `<span><i class="cheio"></i>Mão de obra ${brl(o.total_mao)}</span>` : ""}${o.total_material ? `<span><i class="ponto"></i>Material ${brl(o.total_material)}</span>` : ""}</div></header>
      ${resposta}${o.vencido ? `<div class="fecho"><h2>A validade passou</h2><p>Este orçamento valia até ${O.dataTela(o.validade)}. Peça a atualização para ${esc(l.nome)}.</p>${O.foneZap(l.whatsapp).length >= 12 ? `<a class="bt zap" target="_blank" rel="noopener" href="${esc(O.linkZap(l.whatsapp, `Olá! O orçamento "${o.titulo}" venceu. Pode atualizar para mim?`))}">Pedir atualização no WhatsApp</a>` : ""}</div>` : ""}
      ${o.versao > 1 && o.status === "enviado" ? `<p class="faixa">Versão ${o.versao}, atualizada ${O.quando(o.enviado_em)}.</p>` : ""}
      <h2 class="tit">O que está incluído</h2>${itens}
      ${+o.desconto ? `<div class="item soma"><span>Desconto</span><b>− ${brl(o.desconto)}</b></div>` : ""}<div class="item soma total"><span>Total</span><b>${brl(o.total)}</b></div>
      ${[["Prazo", o.prazo], ["Pagamento", o.pagamento], ["Recado", o.obs], ["Válido até", O.dataTela(o.validade)]].filter(x => x[1]).map(x => `<div class="cond"><small>${x[0]}</small><p>${esc(x[1])}</p></div>`).join("")}
      <p class="rodape">Orçamento ${o.numero}${l.cidade ? " · " + esc(l.cidade) : ""}${window.ORC_UMA_PAGINA ? "" : `<br><button class="bt liso" id="imp">Salvar em PDF ou imprimir</button>`}<br>Sistema desenvolvido por Fenrir Digital</p></main>
      ${aberto && !(pre && o.status === "rascunho") ? `<footer class="pe"><button class="bt" id="ap">Aprovar ${brl(o.total)}</button><div class="dupla"><button class="bt vazado" id="mu">Pedir mudança</button><button class="bt liso" id="nao">Não quero</button></div></footer>` : ""}`;
    if ($("#imp")) $("#imp").onclick = () => print(); if ($("#voltaP")) $("#voltaP").onclick = e => { e.preventDefault(); history.back(); };
    if ($("#ap")) { $("#ap").onclick = () => pedir("aprovar"); $("#mu").onclick = () => pedir("mudanca"); $("#nao").onclick = () => pedir("recusar"); }
    if (acabou) { const f = $("#fecho"); acabou = ""; if (f) { f.classList.add("agora"); scrollTo(0, 0); f.scrollIntoView({ block: "center" }); } }
  }
  function pedir(acao) {
    const o = d.orc, marc = new Set();
    let nome = o.respondido_por || o.cliente || ""; try { nome = localStorage.getItem("orc-nome") || nome; } catch (e) { }
    O.folha(`<h2>${{ aprovar: "Aprovar o orçamento", mudanca: "O que você quer mudar?", recusar: "Não vai seguir?" }[acao]}</h2><form id="fr" class="form">
      ${acao === "aprovar" ? `<div class="soma"><span>${esc(o.titulo)}</span><strong>${brl(o.total)}</strong></div>` : ""}
      ${acao === "mudanca" ? `<div class="fichas solta" id="sug">${SUG().map(s => `<button type="button" aria-pressed="false">${s}</button>`).join("")}</div>` : ""}
      ${acao !== "aprovar" ? `<label>${acao === "mudanca" ? "Explique do seu jeito" : "Quer dizer o motivo? Não é obrigatório"}<textarea id="rM" rows="3" maxlength="800"></textarea></label>` : ""}
      <label>Seu nome<input id="rN" autocomplete="name" maxlength="100" required value="${esc(nome)}"></label><p class="nota erro" id="rE" role="alert"></p>
      <button class="bt">${{ aprovar: "Confirmar aprovação", mudanca: "Mandar pedido", recusar: "Confirmar" }[acao]}</button></form>`);
    if ($("#sug")) $("#sug").onclick = e => { const b = e.target.closest("button"); if (!b) return; const t = b.textContent; marc.has(t) ? marc.delete(t) : marc.add(t); b.setAttribute("aria-pressed", marc.has(t)); };
    $("#fr").onsubmit = async e => { e.preventDefault(); const n = $("#rN").value.trim(), livre = $("#rM") ? $("#rM").value.trim() : "", msg = [...marc].map(s => s + ".").concat(livre || []).join(" ");
      const av = t => $("#rE").textContent = t; if (n.length < 2) return av("Escreva seu nome."); if (acao === "mudanca" && !msg) return av("Toque em uma opção ou escreva o que quer mudar.");
      const b = $("#fr > .bt"); b.disabled = true;
      try { const r = await dados.responder(token, acao, o.versao, +o.total, n, msg); try { localStorage.setItem("orc-nome", n); } catch (x) { } d = Object.assign(r, { meu: d.meu }); acabou = acao; O.fecharFolha(); pinta(); }
      catch (er) { b.disabled = false; if (/ORCAMENTO_MUDOU|JA_RESPONDIDO|VENCIDO/.test(er.message)) { O.fecharFolha(); O.toast(O.erro(er)); d = null; buscar(); } else av(O.erro(er)); } };
  }
  const volta = () => { if (!document.hidden && vivo) buscar(true); };
  buscar(); tempo = setInterval(volta, 15000); document.addEventListener("visibilitychange", volta); dados.aoVivo && O.DEMO && dados.aoVivo(volta);
  return { parar() { vivo = false; clearInterval(tempo); document.removeEventListener("visibilitychange", volta); O.fecharFolha(); } };
};
