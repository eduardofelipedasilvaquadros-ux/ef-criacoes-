/* 10 logos de teste da limpeza (marca.js). Cada caso desenha a logo (tinta) numa camada
   separada do fundo: assim o teste sabe exatamente o que é logo e o que é fundo. */
(function () {
  "use strict";
  let semente = 7;
  const rnd = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  const ouro = (c, y0, y1) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, "#f7d77a"); g.addColorStop(.5, "#a8701c"); g.addColorStop(1, "#f2c75c"); return g; };
  const brilho = (c, cor, b) => { c.shadowColor = cor; c.shadowBlur = b; };
  const txt = (c, t, x, y, fonte, cor, esp) => { c.font = fonte; c.fillStyle = cor; c.textAlign = "center"; c.textBaseline = "middle";
    if (esp) { try { c.letterSpacing = esp + "px"; } catch (e) {} } c.fillText(t, x, y); try { c.letterSpacing = "0px"; } catch (e) {} };
  const liso = cor => (c, w, h) => { c.fillStyle = cor; c.fillRect(0, 0, w, h); };

  window.CASOS = [
    { nome: "1. Dourado no preto (tipo Dom Cruz), JPG", w: 760, h: 420, jpeg: .82, fundo: liso("#030203"),
      tinta(c, w, h) { brilho(c, "rgba(255,190,80,.45)", 6);
        c.strokeStyle = ouro(c, 0, h); c.lineWidth = 9; c.beginPath(); c.arc(w / 2, h / 2 + 10, 300, 0, Math.PI * 2); c.stroke();
        txt(c, "DC", w / 2, 95, "700 150px Georgia, serif", ouro(c, 20, 170));
        c.fillStyle = ouro(c, 180, 190); c.fillRect(170, 190, 160, 3); c.fillRect(430, 190, 160, 3);
        txt(c, "BARBEARIA DOM", w / 2, 270, "700 52px Georgia, serif", ouro(c, 240, 300));
        txt(c, "C R U Z", w / 2, 330, "600 34px Georgia, serif", ouro(c, 310, 350), 6); } },
    { nome: "2. Preto no branco, texto fino, JPG", w: 900, h: 360, jpeg: .75, fundo: liso("#ffffff"),
      tinta(c, w) { txt(c, "MECÂNICA SILVA", w / 2, 140, "800 84px Arial, sans-serif", "#1b1b1b");
        txt(c, "desde 1998 · funilaria · pintura", w / 2, 250, "300 26px Arial, sans-serif", "#9a6a12", 3); } },
    { nome: "3. Branco e dourado no azul-marinho", w: 800, h: 500, jpeg: .85, fundo: liso("#10264b"),
      tinta(c, w) { c.strokeStyle = "#f2f2f2"; c.lineWidth = 7; c.beginPath(); c.arc(w / 2, 190, 150, 0, Math.PI * 2); c.stroke();
        txt(c, "AZ", w / 2, 195, "700 110px Georgia, serif", "#ffffff"); txt(c, "BARBEARIA AZUL", w / 2, 420, "500 40px Arial, sans-serif", "#e2c35a", 4); } },
    { nome: "4. Faixa preta no vermelho (oficina)", w: 600, h: 600, fundo: liso("#c81e28"),
      tinta(c) { c.fillStyle = "#141414"; c.fillRect(90, 210, 420, 180); txt(c, "OFICINA", 300, 300, "700 60px Arial, sans-serif", "#ffffff");
        txt(c, "auto center", 300, 470, "400 30px Arial, sans-serif", "#ffffff", 2); } },
    { nome: "5. Degradê escuro (vinheta), letras com miolo", w: 700, h: 500, jpeg: .8,
      fundo(c, w, h) { const g = c.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, 420); g.addColorStop(0, "#2a2a2a"); g.addColorStop(1, "#050505"); c.fillStyle = g; c.fillRect(0, 0, w, h); },
      tinta(c, w) { txt(c, "BOB'S", w / 2, 210, "900 140px Georgia, serif", "#e8e8e8"); txt(c, "BARBER SHOP", w / 2, 340, "600 44px Arial, sans-serif", "#d4a84a", 6); } },
    { nome: "6. Fundo creme, logo vertical colorida", w: 420, h: 760, jpeg: .8, ruido: 6, fundo: liso("#f4efe6"),
      tinta(c, w) { c.fillStyle = "#1f6b3a"; c.beginPath(); c.arc(w / 2, 230, 150, 0, Math.PI * 2); c.fill();
        c.globalCompositeOperation = "destination-out"; txt(c, "V", w / 2, 240, "900 170px Georgia, serif", "#000"); c.globalCompositeOperation = "source-over";
        txt(c, "VERDE", w / 2, 500, "800 72px Arial, sans-serif", "#1f6b3a"); txt(c, "barbearia · desde 2020", w / 2, 580, "400 24px Arial, sans-serif", "#5a5a5a"); } },
    { nome: "7. PNG transparente (selo)", w: 500, h: 500, png: true, fundo: null,
      tinta(c) { c.fillStyle = "#d4af5f"; c.beginPath(); c.arc(250, 250, 230, 0, Math.PI * 2); c.fill(); txt(c, "BX", 250, 255, "700 170px Georgia, serif", "#111"); } },
    { nome: "8. Print do Instagram (foto redonda)", w: 750, h: 1000, jpeg: .85, print: true,
      fundo(c, w, h) { c.fillStyle = "#121212"; c.fillRect(0, 0, w, h); txt(c, "9:41      instagram", 200, 50, "400 28px Arial, sans-serif", "#eee");
        c.fillStyle = "#78787d"; c.fillRect(75, 150, 600, 600); txt(c, "jb_barber  •  Seguir", 220, 820, "400 28px Arial, sans-serif", "#eee"); },
      tinta(c) { c.fillStyle = "#fafafa"; c.beginPath(); c.arc(375, 450, 250, 0, Math.PI * 2); c.fill(); c.fillStyle = "#1e3c8c"; c.beginPath(); c.arc(375, 450, 200, 0, Math.PI * 2); c.fill();
        txt(c, "JB", 375, 455, "700 150px Georgia, serif", "#ffffff"); } },
    { nome: "9. Tinta escura no preto + texto encostando na borda", w: 820, h: 300, jpeg: .85, ruido: 5, fundo: liso("#000000"),
      tinta(c, w) { txt(c, "RUBRO", w / 2, 120, "900 150px Arial, sans-serif", "#7a1418"); txt(c, "garage", w / 2, 270, "italic 400 70px Georgia, serif", "#c9c9c9"); } },
    { nome: "10. Cinza médio, logo laranja horizontal fina", w: 980, h: 260, jpeg: .8, fundo: liso("#7d7f84"),
      tinta(c, w) { c.strokeStyle = "#ff7a00"; c.lineWidth = 3; c.strokeRect(30, 40, 180, 180); txt(c, "T", 120, 135, "700 120px Arial, sans-serif", "#ff7a00");
        txt(c, "TURBO PEÇAS", 600, 110, "800 80px Arial, sans-serif", "#ffffff"); txt(c, "auto peças e serviços", 600, 195, "300 30px Arial, sans-serif", "#ffb366", 2); } }
  ];

  // monta a imagem (fundo + tinta, com ruído e JPG) e a camada da tinta (o gabarito)
  window.montarCaso = async function (caso) {
    const { w, h } = caso, tela = () => Object.assign(document.createElement("canvas"), { width: w, height: h });
    const tinta = tela(), ti = tinta.getContext("2d"); caso.tinta(ti, w, h);
    const img = tela(), c = img.getContext("2d");
    if (caso.fundo) caso.fundo(c, w, h);
    if (caso.ruido) { const d = c.getImageData(0, 0, w, h), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const n = (rnd() - .5) * 2 * caso.ruido; p[i] += n; p[i + 1] += n; p[i + 2] += n; } c.putImageData(d, 0, 0); }
    c.drawImage(tinta, 0, 0);
    const url = caso.jpeg ? img.toDataURL("image/jpeg", caso.jpeg) : img.toDataURL("image/png");
    const el = new Image(); el.src = url; await el.decode();
    return { img: el, url, gab: ti.getImageData(0, 0, w, h).data };
  };
})();
