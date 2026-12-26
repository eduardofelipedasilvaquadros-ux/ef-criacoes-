/* =========================================================
   Fenrir Digital · Pix "copia e cola" e QR Code (BR Code estático)
   Monta no navegador, sem API paga, o mesmo código que o app do
   banco gera em "Receber > QR Code": chave, valor, nome, cidade e
   um identificador (txid). Padrão EMV do Banco Central (Manual do
   BR Code). O dinheiro cai direto na conta da barbearia.
   Usado pelo app do cliente (sinal) e pelo painel (teste da chave).
   ========================================================= */
(function () {
  "use strict";
  const TIPOS = { telefone: "Celular", cpf: "CPF", cnpj: "CNPJ", email: "E-mail", aleatoria: "Chave aleatória" };

  // tira acento e o que o padrão não aceita (nome e cidade vão em maiúsculas, sem acento)
  function limpo(t, max) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, " ")
      .replace(/\s+/g, " ").trim().toUpperCase().slice(0, max);
  }
  function soDig(t) { return String(t || "").replace(/\D/g, ""); }

  // descobre o tipo quando o barbeiro não escolheu
  function tipoDaChave(chave) {
    const c = String(chave || "").trim();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return "email";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return "aleatoria";
    const d = soDig(c);
    if (/^\+/.test(c) || ((d.length === 10 || d.length === 11) && /^[1-9]{2}9?\d{8}$/.test(d) && !cpfValido(d))) return "telefone";
    if (d.length === 11) return "cpf";
    if (d.length === 14) return "cnpj";
    if (d.length === 12 || d.length === 13) return "telefone";
    return "";
  }
  function cpfValido(d) {
    if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
    const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === +d[9] && dv(10) === +d[10];
  }
  function cnpjValido(d) {
    if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
    const dv = n => { const p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += +d[i] * p[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === +d[12] && dv(13) === +d[13];
  }

  // chave no formato que o Pix exige (celular com +55, CPF/CNPJ só números, e-mail minúsculo)
  // devolve { chave, tipo, erro }
  function normalizarChave(chave, tipo) {
    const bruto = String(chave || "").trim();
    tipo = tipo || tipoDaChave(bruto);
    let c = bruto, erro = "";
    if (!bruto) return { chave: "", tipo, erro: "Digite a chave Pix." };
    if (tipo === "telefone") {
      let d = soDig(bruto);
      if (d.length === 10 || d.length === 11) d = "55" + d;
      c = "+" + d;
      if (!/^\+55[1-9]{2}9?\d{8}$/.test(c)) erro = "Celular inválido. Use DDD + número, ex.: (42) 9 9999-8888.";
    } else if (tipo === "cpf") { c = soDig(bruto); if (!cpfValido(c)) erro = "CPF inválido. Confira os números."; }
    else if (tipo === "cnpj") { c = soDig(bruto); if (!cnpjValido(c)) erro = "CNPJ inválido. Confira os números."; }
    else if (tipo === "email") { c = bruto.toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c) || c.length > 77) erro = "E-mail inválido."; }
    else if (tipo === "aleatoria") { c = bruto.toLowerCase(); if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(c)) erro = "Chave aleatória tem 32 letras e números com tracinhos (copie do app do banco)."; }
    else erro = "Não reconheci o tipo da chave. Escolha o tipo na lista.";
    return { chave: c, tipo, erro };
  }

  const campo = (id, v) => id + String(v.length).padStart(2, "0") + v;
  function crc16(s) {                                   // CRC16-CCITT (0x1021, início 0xFFFF), como pede o BR Code
    let crc = 0xFFFF;
    for (let i = 0; i < s.length; i++) {
      crc ^= s.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  // o = { chave, tipo, nome, cidade, valor, txid }
  function payload(o) {
    const k = normalizarChave(o.chave, o.tipo);
    if (k.erro) throw new Error(k.erro);
    const nome = limpo(o.nome, 25) || "RECEBEDOR";
    const cidade = limpo(o.cidade, 15) || "BRASIL";
    const txid = String(o.txid || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
    const valor = Number(o.valor) > 0 ? (Math.round(Number(o.valor) * 100) / 100).toFixed(2) : "";
    const conta = campo("00", "br.gov.bcb.pix") + campo("01", k.chave);
    let s = campo("00", "01")
      + campo("26", conta)
      + campo("52", "0000")
      + campo("53", "986")
      + (valor ? campo("54", valor) : "")
      + campo("58", "BR")
      + campo("59", nome)
      + campo("60", cidade)
      + campo("62", campo("05", txid))
      + "6304";
    return s + crc16(s);
  }

  // QR Code em SVG (a biblioteca só é baixada quando precisa)
  let libQR = null;
  function carregarQR() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    if (libQR) return libQR;
    libQR = new Promise((ok, falha) => {
      const s = document.createElement("script");
      s.src = (RAIZ || "") + "vendor/qrcode-generator-1.4.4.js";
      s.onload = () => ok(window.qrcode); s.onerror = () => { libQR = null; falha(new Error("QR indisponível")); };
      document.head.appendChild(s);
    });
    return libQR;
  }
  const RAIZ = (document.currentScript && document.currentScript.src || "").replace(/pix\.js.*$/, "");
  async function qrSvg(texto) {
    const q = await carregarQR();
    const qr = q(0, "M"); qr.addData(texto); qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR Code Pix" });
  }

  window.EFPix = { payload, crc16, normalizarChave, tipoDaChave, qrSvg, carregarQR, TIPOS, cpfValido, cnpjValido };
})();
