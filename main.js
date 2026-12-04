/* ===== CONFIGURAÇÃO DO CONTATO (troque só aqui) =====
   WHATSAPP: número com DDI e DDD, só números. Ex.: 5542999998888
   WHATSAPP_ATIVO: true = botões abrem o WhatsApp
                   false = WhatsApp fora do ar: os botões viram "Ligar" para o TELEFONE */
const WHATSAPP = "5542991339702";
const WHATSAPP_ATIVO = true;
const TELEFONE = "5542991339702";
const TELEFONE_TEXTO = "(42) 99133-9702";

(function(){
  const base = "https://wa.me/" + WHATSAPP;
  const tel = "tel:+" + TELEFONE;
  const padrao = "Olá, vim pelo site e quero um orçamento.";
  document.querySelectorAll(".num-txt").forEach(e => e.textContent = TELEFONE_TEXTO);
  document.querySelectorAll(".tel-link").forEach(a => a.href = tel);

  if (!WHATSAPP_ATIVO) {
    const troca = [[/Pedir orçamento no WhatsApp/,"Ligar para pedir orçamento"],[/Enviar pelo WhatsApp/,"Ligar agora"],[/Falar no WhatsApp/,"Ligar agora"],[/Orçamento/,"Ligar"],[/Fale comigo/,"Ligar"]];
    document.querySelectorAll(".wa-link").forEach(a => {
      a.href = tel; a.removeAttribute("target");
      a.setAttribute("aria-label", "Ligar para a EF Criações");
      a.childNodes.forEach(n => {
        const alvo = n.nodeType === 3 ? n : (n.tagName === "SPAN" ? n.firstChild : null);
        if (alvo && alvo.nodeType === 3) troca.forEach(([de, para]) => alvo.textContent = alvo.textContent.replace(de, para));
      });
    });
    const dt = document.querySelector(".nap .tel-link")?.closest("div")?.querySelector("dt");
    if (dt) dt.textContent = "Telefone";
    const lead = document.getElementById("contato-lead"); if (lead) lead.textContent = "Ligue e eu te atendo na hora. Respondo no mesmo dia útil.";
    const optin = document.querySelector("label.optin"); if (optin) optin.style.display = "none";
    document.querySelectorAll("form.orc small").forEach(s => s.textContent = "No momento o atendimento é por telefone: " + TELEFONE_TEXTO + ".");
    document.getElementById("orc").addEventListener("submit", e => e.preventDefault());
    return;
  }

  document.querySelectorAll(".wa-link").forEach(a => { if (a.id !== "f-send") a.href = base + "?text=" + encodeURIComponent(padrao); });
  const ids = ["f-nome","f-empresa","f-tipo","f-msg","f-optin"];
  const send = document.getElementById("f-send");
  function build(){
    const v = id => document.getElementById(id).value.trim();
    let t = "Olá! Vim pelo site da EF Criações.";
    if (v("f-nome")) t += "\nNome: " + v("f-nome");
    if (v("f-empresa")) t += "\nEmpresa: " + v("f-empresa");
    t += "\nPreciso de: " + v("f-tipo");
    if (v("f-msg")) t += "\nSobre o projeto: " + v("f-msg");
    if (document.getElementById("f-optin").checked) t += "\n✅ Aceito receber novidades da EF Criações pelo WhatsApp.";
    send.href = base + "?text=" + encodeURIComponent(t);
  }
  ids.forEach(id => { const el = document.getElementById(id); el.addEventListener("input", build); el.addEventListener("change", build); });
  document.getElementById("orc").addEventListener("submit", e => e.preventDefault());
  build();
})();
