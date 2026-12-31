'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const cena = $('#cena'), mesaEl = $('#mesa'), mesaDentro = $('#mesa-dentro'), palco = $('#palco'), aviso = $('#aviso');
  const CONFIG = window.QUEM_SOU_EU;
  const sala = (location.hash.match(/sala=([\w-]+)/) || [])[1] || '';
  const chave = (location.hash.match(/painel=([\w-]+)/) || [])[1] || '';
  addEventListener('hashchange', () => location.reload());
  const ehPainel = !!chave;
  document.body.classList.toggle('painel', ehPainel);

  const guarda = {
    ler: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    pôr: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* aba anônima */ } },
  };
  let ficha = guarda.ler('quemsoueu.ficha.' + sala) || '';
  let estado = null, nomes = null, digitando = false, aberta = false, mesaAberta = false, emCena = false, turno = 0;
  let escolhido = ''; // nome tocado, esperando o "sim"
  let rascunho = '', trocando = false; // personagem que este celular está escrevendo
  let confirmar = '', relogioConfirmar = 0, enderecos = [], qual = 0, ocupado = false, falhas = 0, semSala = false, motivo = '';
  const cortina = Cortina.criar($('#cortina'));
  const bonecos = window.Bonecos && $('#bonecos') ? Bonecos.criar($('#bonecos'), palco, 'bonecos/') : null;
  // reserva o lugar do boneco; quem desenha e anima é o bonecos.js
  const boneco = (b, humor, ch, alto) => (bonecos && b ? `<div class="boneco" data-boneco="${esc(b)}" data-humor="${humor}" data-chave="${esc(ch)}" style="--alto:${alto};--img:url(bonecos/${esc(b)}.webp)"></div>` : '');
  const fila = (lista, alto) => (lista.length ? `<div class="fila-bonecos">${lista.join('')}</div>` : '');
  const espera = (ms) => new Promise((r) => setTimeout(r, cortina.parado ? Math.min(ms, 300) : ms));
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- conversa com o banco ----------

  // tudo passa por uma função só no banco; é ela que decide o que esta tela pode ver
  async function pedir(op, extra) {
    const parar = new AbortController();
    const limite = setTimeout(() => parar.abort(), 9000);
    try {
      const r = await fetch(CONFIG.url, {
        method: 'POST', cache: 'no-store', signal: parar.signal,
        headers: { 'Content-Type': 'application/json', apikey: CONFIG.chave },
        body: JSON.stringify({ p: { op, sala, ...(ehPainel ? { painel: chave } : ficha ? { ficha } : {}), ...extra } }),
      });
      const d = await r.json();
      if (r.status >= 500 || (r.status !== 200 && d.code !== 'P0001')) throw new Error(d.message || r.status);
      falhas = 0;
      if (r.status !== 200) return { erro: d.message };
      return d;
    } finally { clearTimeout(limite); }
  }

  let pedido = 0;
  async function atualizar() {
    if (!sala) return desenhar();
    const n = ++pedido;
    try {
      if (!ehPainel && !ficha) {
        const d = await pedir('nomes');
        if (n === pedido && !ficha) { semSala = !!d.semSala; if (!nomes && d.nomes) setTimeout(() => bonecos?.preparar(d.nomes.map((x) => x.boneco || 'b0')), 600); nomes = d.nomes || null; estado = null; desenhar(); }
        return;
      }
      const d = await pedir('estado', estado ? { v: estado.v } : {});
      if (n === pedido && !d.igual) receber(d); else if (n === pedido) desenhar();
    } catch { if (++falhas === 3) desenhar(); }
  }
  function receber(d) {
    if (d.semSala) { semSala = true; estado = null; return desenhar(); }
    if (d.fora) {
      if (ehPainel) { motivo = 'painel'; estado = null; return desenhar(); }
      if (d.fora !== 'desconhecido') guarda.pôr('quemsoueu.nome.' + sala, null);
      const antigo = guarda.ler('quemsoueu.nome.' + sala);
      ficha = ''; guarda.pôr('quemsoueu.ficha.' + sala, null); estado = null; mesaAberta = false; aberta = false;
      motivo = d.fora;
      // a sala foi refeita: entra de novo com o mesmo nome
      if (d.fora === 'desconhecido' && antigo) return entrar(antigo);
      cortina.fechar(500);
      return atualizar();
    }
    const antes = estado;
    estado = d; motivo = '';
    if (!d.escrita?.minha || antes?.escrita?.minha && antes.escrita.minha.alvo !== d.escrita.minha.alvo) { rascunho = ''; trocando = false; }
    if (d.escrita && !antes?.escrita) mesaAberta = false;
    if (antes && antes.fase !== d.fase || antes && antes.rodada !== d.rodada) mudouFase(antes, d);
    else if (!antes && d.fase === 'fim') { aberta = true; cortina.abrir(900); }
    desenhar();
  }
  async function agir(tipo, extra) {
    if (ocupado) return;
    ocupado = true;
    try {
      const d = await pedir('acao', { acao: { tipo, ...extra } });
      ++pedido; // descarta a resposta que já estava a caminho
      if (d.erro) return avisar(d.erro);
      receber(d);
      return true;
    } catch { avisar('Sem resposta. Confira a internet e tente de novo.'); }
    finally { ocupado = false; }
  }
  async function entrar(nome) {
    try {
      const d = await pedir('entrar', { nome });
      if (d.erro) return avisar(d.erro);
      ficha = d.ficha; digitando = false; escolhido = ''; motivo = '';
      guarda.pôr('quemsoueu.ficha.' + sala, ficha); guarda.pôr('quemsoueu.nome.' + sala, nome);
      await atualizar();
    } catch { avisar('Sem resposta. Confira a internet e tente de novo.'); }
  }
  let relogioAviso;
  function avisar(t) {
    aviso.textContent = t; aviso.hidden = false;
    clearTimeout(relogioAviso); relogioAviso = setTimeout(() => { aviso.hidden = true; }, 4200);
  }

  // ---------- letras ----------

  const regua = document.createElement('canvas').getContext?.('2d');
  function largura(palavra) { // em "em"
    if (regua) { regua.font = '100px "Bowlby One"'; const m = regua.measureText(palavra); if (m && m.width) return m.width / 100; }
    return palavra.length * 0.8;
  }
  const pw = () => palco.clientWidth || 390, ph = () => palco.clientHeight || 844;
  function corpo(nome, quantos, metade) {
    const maior = Math.max(...nome.split(/[\s-]+/).map(largura));
    const util = (pw() * (pw() < 700 ? 0.80 : 0.72)) / (metade ? 2.1 : 1);
    const linhas = Math.max(1, Math.ceil(largura(nome) / Math.max(maior, 3.4)));
    const teto = (ph() * (quantos === 1 ? 0.30 : quantos === 2 ? (metade ? 0.24 : 0.15) : 0.085)) / Math.min(linhas, 3);
    return Math.max(Math.min(24, util / maior), Math.min(util / maior, teto * 1.15, quantos === 1 ? 190 : quantos > 3 ? 46 : 120)).toFixed(1);
  }
  function letras(nome) {
    let n = 0;
    return nome.split(' ').map((p) => `<span class="palavra" aria-hidden="true">${[...p].map((c) => `<span class="letra" style="--n:${n++};--g:${(n * 37) % 50 - 25}deg">${esc(c)}</span>`).join('')}</span>`).join(' ');
  }
  const cartaz = (x, quantos, metade) => `<h1 class="nome-personagem" aria-label="${esc(x.personagem)}" style="font-size:${corpo(x.personagem, quantos, metade)}px">${letras(x.personagem)}</h1>`;
  const juntar = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]);

  function confirmavel(id, tipo, dados, texto, certeza, classe) {
    const sim = confirmar === id;
    return `<button class="${classe}${sim ? ' certeza' : ''}" data-confirma="${esc(id)}" data-agir="${tipo}" data-dados="${esc(JSON.stringify(dados))}">${esc(sim ? certeza : texto)}</button>`;
  }

  // ---------- cenas ----------

  function cenaEntrada() {
    const recado = { removido: 'Quem comanda a sala liberou o seu nome. Escolha de novo.', outro: 'Seu nome foi aberto em outro aparelho.' }[motivo];
    const titulo = '<h1 class="cartaz titulo"><span>Quem</span><span>sou eu?</span></h1>';
    if (escolhido) {
      const usado = nomes?.some((n) => n.emUso && n.nome === escolhido);
      const meu = nomes?.find((n) => n.nome === escolhido);
      return `<div class="meio"><p class="frase">Você é</p><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .13), 84px);margin:6px 0 0">${esc(escolhido)}?</h1>
        ${boneco(meu?.boneco || 'b0', 'entra', 'eu', .40)}
        <p class="frase">${usado ? 'Esse nome já entrou em outro celular. Se é você, quem comanda a sala precisa confirmar.' : 'Depois de entrar, o nome não muda mais.'}</p>
        <div class="pilha"><button class="botao largo" data-local="sou-eu">${usado ? 'Pedir para confirmar' : 'Sim, entrar'}</button><button class="discreto" data-local="nao-sou">Não, voltar</button></div></div>`;
    }
    if (digitando || (nomes && !nomes.length)) {
      return `<div class="meio">${titulo}<form class="pilha" id="form-nome">
        <label class="frase" for="nome">Escreva o seu nome</label>
        <input class="campo" id="nome" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="go" required>
        <button class="botao largo">Continuar</button>
        ${nomes?.length ? '<button type="button" class="discreto" data-local="lista">Ver a lista de nomes</button>' : ''}</form></div>`;
    }
    if (!nomes) return `<div class="meio">${titulo}</div>`;
    return `<div class="meio">${titulo}
      <p class="frase" style="margin-top:18px">${esc(recado || 'Toque no seu nome para entrar')}</p>
      <ul class="ingressos">${nomes.map((n) => `<li><button class="ingresso${n.emUso ? ' usado' : ''}" data-nome="${esc(n.nome)}">${esc(n.nome)}${n.emUso ? '<small>já entrou</small>' : ''}</button></li>`).join('')}</ul>
      <button class="discreto" data-local="digitar" style="margin-top:10px">Meu nome não está aqui</button></div>`;
  }

  function cenaSala(e) {
    const eu = e.eu;
    const [forte, texto] = eu.confirmando
      ? [`${eu.nome} já está na sala`, 'Se é você em outro aparelho, peça para quem comanda confirmar.']
      : { joga: ['Você vai jogar', 'Quando a rodada começar, esta cortina guarda o personagem do adversário.'],
          assiste: ['Você vai assistir', 'Você vai ver o personagem de todo mundo. Não conte para ninguém.'],
          espera: ['Você entrou', 'Agora quem comanda a sala escolhe se você joga ou assiste.'] }[eu.papel];
    return `<div class="meio"><p class="frase">${esc(eu.nome)}</p>
      <h1 class="cartaz" style="font-size:min(calc(var(--pw) * .14), 84px);margin:6px 0 4px">${esc(forte)}</h1>
      ${boneco(eu.boneco, eu.confirmando || eu.papel === 'espera' ? 'pensa' : 'parado', 'eu', .34)}
      <p class="frase">${esc(texto)}</p>
      <div class="placa frase">${e.jogam.length ? `<p><b>Jogam:</b> ${esc(juntar(e.jogam))}</p>` : ''}${e.assistem.length ? `<p><b>Assistem:</b> ${esc(juntar(e.assistem))}</p>` : ''}</div></div>
      ${rodapeCelular(e)}`;
  }

  // cada jogador escreve o personagem do seguinte; o nome escrito fica escondido depois de enviado
  const andamento = (e) => `<div class="placa frase envios">${e.escrita.pessoas.map((p) => `<p class="${p.enviou ? 'foi' : ''}"><b>${esc(p.nome)}</b> ${p.enviou ? 'já enviou' : 'está escrevendo'}</p>`).join('')}</div>`;
  function cenaEscrita(e) {
    const m = e.escrita.minha;
    if (!m) {
      return `<div class="meio"><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .13), 80px);margin-bottom:8px">Personagens a caminho</h1>
        ${boneco(e.eu.boneco, 'pensa', 'eu', .30)}
        <p class="frase">Os jogadores estão escrevendo em segredo.</p>${andamento(e)}</div>${rodapeCelular(e)}`;
    }
    if (m.texto && !trocando) {
      return `<div class="meio"><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .14), 84px);margin-bottom:8px">Enviado!</h1>
        ${boneco(e.eu.boneco, 'parado', 'eu', .30)}
        <p class="frase">A rodada começa quando todos enviarem.</p>${andamento(e)}
        <button class="discreto" data-local="trocar" style="margin-top:14px">Ver ou trocar o que escrevi</button></div>${rodapeCelular(e)}`;
    }
    return `<div class="meio"><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .125), 80px)">Quem ${esc(m.nome)} vai ser?</h1>
      ${boneco(m.boneco, 'pensa', 'j' + m.alvo, .26)}
      <form class="pilha" id="form-personagem" style="margin-top:6px">
        <label class="frase" for="personagem">Escreva um personagem ou famoso para ${esc(m.nome)} adivinhar</label>
        <input class="campo" id="personagem" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="send" required>
        <button class="botao largo">Enviar</button>
        <p class="frase">Não deixe ${esc(m.nome)} ver a sua tela.</p></form></div>${rodapeCelular(e)}`;
  }

  function rodapeCelular(e) {
    const itens = [];
    if (e.eu.controle) itens.push('<button class="botao largo" data-local="mesa">Comandar a sala</button>');
    if (e.eu.confirmando) itens.push('<button class="discreto" data-agir="desistir" data-dados="{}">Escolher outro nome</button>');
    return itens.length ? `<div class="pilha">${itens.join('')}</div>` : '';
  }

  const faixaEu = (e) => (e.eu.noPalco ? `<div class="eu-faixa"><strong>E você, quem é?</strong>${e.eu.dica ? `Dica: ${esc(e.eu.dica)}` : 'Pergunte e descubra.'}</div>` : '');

  function cenaRodada(e) {
    const visiveis = e.elenco.filter((x) => x.personagem);
    if (!visiveis.length) {
      return `<div class="meio"><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .13), 80px);margin-bottom:18px">Rodada em andamento</h1>
        ${boneco(e.eu.boneco, 'pensa', 'eu', .34)}
        <p class="frase">${e.eu.confirmando ? 'Peça para quem comanda confirmar que é você.' : 'Quem comanda a sala ainda vai escolher se você joga ou assiste.'}</p></div>${rodapeCelular(e)}`;
    }
    if (!aberta) {
      const quem = visiveis.length === 1 ? `Quem é ${visiveis[0].nome}?` : 'Quem é quem?';
      return `<div class="meio"><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .135), 84px)">${esc(quem)}</h1>
        ${visiveis.length <= 3 ? fila(visiveis.map((x) => boneco(x.boneco, 'pensa', 'j' + x.id, visiveis.length === 1 ? .32 : .22))) : ''}
        <div class="pilha"><button class="botao" data-local="abrir">Abrir a cortina</button>
        <p class="frase">${e.eu.noPalco ? 'Não deixe ninguém do outro lado ver a sua tela.' : 'Quem está jogando não pode ver a sua tela.'}</p></div></div>
        ${faixaEu(e)}${rodapeCelular(e)}`;
    }
    const n = visiveis.length;
    return `<div class="meio elenco${n > 3 ? ' muitos' : ''}">${visiveis.map((x) => `<section>
        <p class="de-quem">${esc(x.nome)} é</p>${cartaz(x, n)}<p class="sobre">${esc(x.sobre || x.categoria)}</p>
        ${e.podeMarcar ? confirmavel('acertou-' + x.id, 'acertou', { id: x.id }, `${x.nome} acertou`, `Confirmar: ${x.nome} acertou`, 'marcar') : ''}</section>`).join('')}</div>
      ${faixaEu(e)}<div class="pilha" style="margin-top:8px"><button class="discreto" data-local="fechar">Fechar a cortina</button></div>${rodapeCelular(e)}`;
  }

  // quem é a estrela da revelação em cada tela: no celular de quem jogou, o próprio personagem
  function estrela(e) {
    return e.elenco.find((x) => e.eu && x.id === e.eu.id) || e.elenco.find((x) => x.venceu) || null;
  }
  const legenda = (e, x) => {
    const eu = e.eu && x.id === e.eu.id;
    if (x.venceu) return eu ? 'Você acertou! Você é' : `${x.nome} acertou e era`;
    return eu ? 'Você era' : `${x.nome} era`;
  };
  function cenaFim(e, estreia) {
    const s = estrela(e);
    const resto = e.elenco.filter((x) => x !== s);
    const venceu = e.elenco.find((x) => x.venceu);
    const atraso = s ? (s.personagem.length * 0.042 + 0.7).toFixed(2) : 0;
    const dupla = ehPainel && resto.length === 2 && !s;
    let h = `<div class="meio elenco${estreia ? ' estreia' : ''}${!s && resto.length > 3 ? ' muitos' : ''}${dupla ? ' dupla' : ''}" style="--d:${atraso}s">`;
    if (s) {
      h += `<section><p class="de-quem">${esc(legenda(e, s))}</p>${cartaz(s, 1)}<p class="sobre depois">${esc(s.sobre || s.categoria)}</p></section>`;
      h += `<div class="depois frase">${venceu && venceu !== s ? `<p style="margin-bottom:8px"><b style="color:var(--ouro)">${esc(venceu.nome)} acertou primeiro.</b></p>` : ''}${resto.map((x) => `<p>${esc(x.nome)} era <b>${esc(x.personagem)}</b></p>`).join('')}</div>`;
    } else {
      h += resto.map((x) => `<section><p class="de-quem">${esc(legenda(e, x))}</p>${cartaz(x, resto.length, dupla)}<p class="sobre depois">${esc(x.sobre || x.categoria)}</p></section>`).join('');
    }
    const festa = s ? s : e.elenco.length <= 3 && !e.painel ? null : undefined;
    if (e.painel) h += fila(e.elenco.slice(0, 8).map((x) => boneco(x.boneco, x.venceu ? 'festeja' : 'triste', 'j' + x.id, s ? .30 : .26)));
    else if (festa) h += boneco(s.boneco, s.venceu ? 'festeja' : 'triste', 'j' + s.id, .30);
    else h += fila(e.elenco.slice(0, 4).map((x) => boneco(x.boneco, 'triste', 'j' + x.id, .18)));
    return h + `</div>${e.painel ? '' : `<div class="depois">${rodapeCelular(e)}</div>`}`;
  }

  function cenaPainel(e) {
    if (e.fase === 'fim') return cenaFim(e);
    if (e.fase === 'rodada') {
      const n = e.elenco.length, lutam = e.elenco.slice(0, 8).map((x) => boneco(x.boneco, 'duelo', 'j' + x.id, n === 2 ? .38 : n <= 4 ? .36 : .28));
      return `<div class="meio">${fila(lutam)}<h1 class="cartaz duelo${e.elenco.length > 2 ? ' turma' : ''}">${e.elenco.map((x) => `<span>${esc(x.nome)}</span>`).join(e.elenco.length === 2 ? '<span class="contra">x</span>' : '')}</h1>
        <p class="frase-forte" style="margin-top:22px">Quem descobre primeiro?</p>
        <p class="frase" style="margin-top:12px">Um pergunta, o outro responde só sim ou não.</p></div>`;
    }
    if (e.escrita) {
      const p = e.escrita.pessoas, n = p.length;
      return `<div class="meio">${fila(p.slice(0, 8).map((x) => boneco(x.boneco, x.enviou ? 'parado' : 'pensa', 'j' + x.id, n === 2 ? .36 : n <= 4 ? .32 : .26)))}
        <h1 class="cartaz duelo turma">Escrevendo em segredo</h1>
        <p class="frase" style="margin-top:14px">Cada um escolhe quem o outro vai ser.</p>${andamento(e)}</div>`;
    }
    const end = enderecos[qual];
    return `<div class="meio convite"><h1 class="cartaz titulo"><span>Quem</span><span>sou</span><span>eu?</span></h1>
      <div class="bilhete">${end ? `<svg viewBox="-1 -1 ${end.qr.lado + 2} ${end.qr.lado + 2}" role="img" aria-label="QR Code do link da sala" shape-rendering="crispEdges"><path fill="#2a0209" d="${end.qr.desenho}"/></svg>
        <p>Aponte a câmera para entrar</p>
        <button class="botao" data-local="convidar">Mandar o link</button>`
        : ''}</div>${fila(e.mesa.pessoas.filter((p) => p.entrou && !p.volta).slice(0, 10).map((p) => boneco(p.boneco, 'entra', 'j' + p.id, .25)))}</div>`;
  }

  // ---------- mesa de comando ----------

  function mesaHtml(e) {
    const m = e.mesa, rodada = e.fase === 'rodada';
    const jogam = m.pessoas.filter((p) => p.papel === 'joga');
    const semCelular = jogam.filter((p) => !p.entrou);
    const ligadas = m.categorias.filter((c) => c.ligada);
    let h = m.completa ? '' : '<div class="topo-mesa"><h2>Comando</h2><button class="mini" data-local="mesa">Voltar para a cortina</button></div>';

    if (rodada) {
      h += `<h2>Quem acertou?</h2><p>Toque em quem descobriu o próprio personagem.</p><div class="acertos">${e.elenco.filter((x) => !e.eu || x.id !== e.eu.id).map((x) => confirmavel('acertou-' + x.id, 'acertou', { id: x.id }, x.nome, `Confirmar ${x.nome}`, 'marcar')).join('')}</div>`;
    }
    if (e.escrita) {
      const faltam = e.escrita.pessoas.filter((p) => !p.enviou).map((p) => p.nome);
      h += `<h2>Escrevendo os personagens</h2><p>${faltam.length ? `Falta ${esc(juntar(faltam))}. ` : ''}A rodada começa sozinha quando todos enviarem.</p>`;
    }
    h += `<h2>Quem está na sala</h2><p>${rodada || e.escrita ? 'Quem você escolher para jogar entra na próxima rodada.' : 'Escolha quem joga e quem assiste.'}</p><ul class="gente">`;
    for (const p of m.pessoas) {
      const sinal = !p.entrou ? '<small>não entrou</small>' : p.online ? '<small class="ok">na sala</small>' : '<small>tela apagada</small>';
      const placar = p.vitorias ? `<small>${p.vitorias} ${p.vitorias === 1 ? 'vitória' : 'vitórias'}</small>` : '';
      if (p.volta) {
        h += `<li><div class="linha"><span class="quem">${esc(p.nome)}</span></div><div class="volta">Outro aparelho entrou com esse nome. É a mesma pessoa?
          <button class="marcar" data-agir="volta" data-dados="${esc(JSON.stringify({ id: p.id }))}">Sim, trocar de aparelho</button>${confirmavel('rem-' + p.id, 'remover', { id: p.id }, 'Não, tirar da sala', 'Toque de novo para tirar', 'mini')}</div></li>`;
        continue;
      }
      h += `<li><div class="linha"><span class="quem">${esc(p.nome)}${sinal}${placar}</span><span class="extra">`;
      if (m.completa && p.entrou) h += `<button class="mini" aria-pressed="${p.controle}" data-agir="controle" data-dados="${esc(JSON.stringify({ id: p.id, liga: !p.controle }))}">${p.controle ? 'Tirar comando' : 'Dar comando'}</button>`;
      if (p.entrou || !p.fixo) h += (p.fixo ? confirmavel('rem-' + p.id, 'remover', { id: p.id }, 'Liberar nome', 'Liberar mesmo?', 'mini') : confirmavel('rem-' + p.id, 'remover', { id: p.id }, 'Tirar', 'Tirar mesmo?', 'mini'));
      h += `</span></div><div class="papeis" role="group" aria-label="${esc(p.nome)}">${[['joga', 'Joga'], ['assiste', 'Assiste'], ['espera', 'Fora']].map(([v, t]) => `<button class="${v}" aria-pressed="${p.papel === v}" data-agir="papel" data-dados="${esc(JSON.stringify({ id: p.id, papel: v }))}">${t}</button>`).join('')}</div></li>`;
    }
    h += `</ul><h2>Categorias</h2><p>O sorteio usa as que estão acesas.</p><div class="cats">${m.categorias.map((c) => `<button class="cat" aria-pressed="${c.ligada}" data-agir="categoria" data-dados="${esc(JSON.stringify({ nome: c.nome, liga: !c.ligada }))}">${esc(c.nome)}</button>`).join('')}</div>
      <button class="mini" data-agir="categorias" data-dados='{"liga":${ligadas.length < m.categorias.length}}'>${ligadas.length < m.categorias.length ? 'Acender todas' : 'Apagar todas'}</button>
      <button class="chave" aria-pressed="${m.dica}" data-agir="dica" data-dados='{"liga":${!m.dica}}'><i></i><span>No sorteio, mostrar ao jogador a categoria do personagem dele</span></button>`;
    h += '<div class="rodape-mesa">';
    if (m.pessoas.some((p) => p.vitorias)) h += confirmavel('zerar', 'zerar', {}, 'Zerar vitórias', 'Zerar mesmo?', 'mini');
    if (m.pessoas.some((p) => p.entrou) && !rodada) h += confirmavel('liberar-todos', 'liberar-todos', {}, 'Liberar todos os nomes', 'Liberar todos mesmo?', 'mini');
    if (m.completa) h += `<button class="mini" data-local="som">${som.ligado ? 'Desligar o som' : 'Ligar o som'}</button>`;
    h += '</div><div class="agir">';
    if (rodada) h += confirmavel('revelar', 'revelar', {}, 'Ninguém acertou, revelar todos', 'Toque de novo para revelar', 'segundo inteiro');
    else if (e.escrita) h += confirmavel('fechar-escrita', 'fechar-escrita', {}, 'Cancelar esta rodada', 'Toque de novo para cancelar', 'segundo inteiro');
    else {
      const poucos = jogam.length < 2, nomesFora = esc(juntar(semCelular.map((p) => p.nome)));
      h += `<p>${poucos ? 'Escolha pelo menos duas pessoas em “Joga”.' : semCelular.length ? `${nomesFora} ainda não ${semCelular.length > 1 ? 'entraram' : 'entrou'} pelo celular para escrever.` : jogam.length === 2 ? 'Cada um escreve o personagem do outro no celular.' : 'Cada um escreve o personagem do próximo da lista.'}</p>
        <button class="botao" data-agir="abrir-escrita" data-dados="{}"${poucos || semCelular.length ? ' disabled' : ''}>${e.fase === 'fim' ? 'Começar outra rodada' : 'Começar a rodada'}</button>
        <div class="fila baixa">${e.fase === 'fim' && m.completa ? '<button class="segundo" data-agir="sala" data-dados="{}">Mostrar o QR Code</button>' : ''}<button class="segundo" data-agir="sortear" data-dados="{}"${poucos || !ligadas.length ? ' disabled' : ''}>Sortear da lista</button></div>`;
    }
    return h + '</div>';
  }

  // ---------- desenhar ----------

  const pintado = new WeakMap();
  function por(el, html) {
    if (pintado.get(el) === html) return;
    const foco = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
    const marca = foco && (foco.id ? '#' + foco.id : foco.dataset.confirma ? `[data-confirma="${foco.dataset.confirma}"]` : foco.dataset.dados ? `[data-agir="${foco.dataset.agir}"][data-dados='${foco.dataset.dados}']` : '');
    const valor = foco && foco.value;
    pintado.set(el, html);
    el.innerHTML = html;
    const campo = el.querySelector('#personagem'); if (campo) campo.value = rascunho;
    if (marca) { let novo = null; try { novo = el.querySelector(marca); } catch { /* nome com aspas */ } if (novo) { if (valor) novo.value = valor; novo.focus({ preventScroll: true }); } }
  }
  function desenhar() {
    const mostraMesa = !!estado?.mesa && (ehPainel || mesaAberta);
    if (mostraMesa) por(mesaDentro, mesaHtml(estado));
    mesaEl.hidden = !mostraMesa;
    if (emCena) return;
    let h;
    if (!sala || semSala) h = '<div class="meio"><h1 class="cartaz titulo" style="margin-bottom:20px"><span>Quem</span><span>sou eu?</span></h1><p class="frase">Para entrar, abra o link da sala que você recebeu.</p></div>';
    else if (motivo === 'painel') h = '<div class="meio"><h1 class="cartaz" style="font-size:60px;margin-bottom:16px">Este painel não abre</h1><p class="frase">O link do painel está incompleto. Abra de novo o link que você recebeu.</p></div>';
    else if (falhas >= 3) h = '<div class="meio"><h1 class="cartaz" style="font-size:min(calc(var(--pw) * .13), 80px);margin-bottom:16px">Sem internet</h1><p class="frase">Confira a conexão deste aparelho. A sala volta sozinha.</p></div>';
    else if (!estado) h = ehPainel ? '' : cenaEntrada();
    else if (ehPainel) h = cenaPainel(estado);
    else h = estado.escrita ? cenaEscrita(estado) : estado.fase === 'sala' ? cenaSala(estado) : estado.fase === 'rodada' ? cenaRodada(estado) : cenaFim(estado);
    por(cena, h);
  }

  // ---------- a revelação ----------

  async function mudouFase(antes, agora) {
    confirmar = '';
    turno++; emCena = false; // interrompe qualquer cena que estivesse correndo
    if (agora.fase === 'fim' && antes.fase === 'rodada') return revelar(agora);
    aberta = false;
    if (agora.fase === 'rodada') mesaAberta = false;
    papel.parar();
    cortina.procurar(false);
    cortina.fechar(700);
    cena.scrollTop = 0;
  }
  async function revelar(e) {
    const t = ++turno;
    emCena = true; mesaAberta = false; aberta = true;
    try {
      por(cena, '');
      cena.scrollTop = 0;
      const jaFechada = cortina.estado.abertura < 0.05;
      await cortina.fechar(jaFechada ? 1 : 650);
      if (t !== turno) return;
      const s = estrela(e);
      const frase = !s ? 'E eles eram…' : e.eu && s.id === e.eu.id ? 'Você é…' : `${s.nome} é…`;
      por(cena, `<div class="meio suspense"><p class="frase-forte">${esc(frase)}</p></div>`);
      cortina.procurar(true);
      som.rufar(2.3);
      await espera(2300);
      if (t !== turno) return;
      por(cena, '');
      cortina.procurar(false);
      cortina.clarao();
      som.estourar();
      cortina.abrir(620);
      await espera(170);
      if (t !== turno) return;
      por(cena, cenaFim(estado && estado.fase === 'fim' ? estado : e, true));
      papel.soltar();
      try { navigator.vibrate?.([60, 40, 160]); } catch { /* iPhone não vibra */ }
      await espera(3200);
    } finally {
      if (t === turno) { emCena = false; desenhar(); }
    }
  }
  function mover(abrir) { // o celular abre ou fecha a própria cortina
    const t = ++turno;
    aberta = abrir; emCena = true;
    por(cena, '');
    if (abrir) cortina.abrir(1300); else cortina.fechar(700);
    setTimeout(() => { if (t === turno) { emCena = false; desenhar(); } }, cortina.parado ? 0 : abrir ? 520 : 480);
  }

  // papel picado
  const papel = (() => {
    const c = $('#papel');
    let x = null, pecas = [], rodando = false, ultimo = 0;
    const cores = [[255, 198, 92], [255, 240, 210], [255, 214, 130], [226, 44, 66], [77, 196, 196]];
    function quadro(t) {
      const dt = Math.min(0.04, (t - ultimo) / 1000 || 0.016); ultimo = t;
      const L = c.width, A = c.height;
      x.clearRect(0, 0, L, A);
      for (const p of pecas) {
        p.vy += 900 * p.e * dt; p.vx *= 1 - 1.5 * dt; p.vy *= 1 - (p.vy > 0 ? 3.4 : 1.1) * dt;
        p.x += (p.vx + Math.sin(t / 260 + p.f) * 46 * p.e) * dt; p.y += p.vy * dt; p.g += p.vg * dt; p.v += p.vv * dt;
        const face = Math.cos(p.v), luz = 0.55 + 0.45 * Math.abs(face) + (face > 0.93 ? 0.5 : 0);
        x.save(); x.translate(p.x, p.y); x.rotate(p.g); x.scale(1, face);
        x.fillStyle = `rgb(${p.c.map((k) => Math.min(255, k * luz) | 0).join()})`;
        x.fillRect(-p.l / 2, -p.a / 2, p.l, p.a); x.restore();
      }
      pecas = pecas.filter((p) => p.y < A + 40);
      if (pecas.length) requestAnimationFrame(quadro); else { rodando = false; x.clearRect(0, 0, L, A); }
    }
    return {
      parar() { pecas = []; },
      soltar() {
        if (cortina.parado || !(x = x || c.getContext?.('2d'))) return;
        const e = Math.min(devicePixelRatio || 1, 2);
        c.width = pw() * e; c.height = ph() * e;
        const n = pw() > 700 ? 240 : 130;
        for (let i = 0; i < n; i++) {
          const lado = i % 2 ? 1 : -1, forca = 0.5 + Math.random() * 0.75;
          pecas.push({ e, x: c.width / 2 + lado * c.width * 0.46, y: c.height * (0.72 + Math.random() * 0.1), vx: -lado * forca * c.width * (0.5 + Math.random() * 1.1), vy: -forca * c.height * 1.55, g: Math.random() * 6, vg: (Math.random() - 0.5) * 9, v: Math.random() * 6, vv: 5 + Math.random() * 11, f: Math.random() * 6, l: (6 + Math.random() * 7) * e, a: (10 + Math.random() * 9) * e, c: cores[(Math.random() * cores.length) | 0] });
        }
        if (!rodando) { rodando = true; ultimo = performance.now(); requestAnimationFrame(quadro); }
      },
    };
  })();

  // rufar e estouro: só no painel, para os celulares não tocarem fora de compasso
  const som = {
    ligado: guarda.ler('quemsoueu.som') !== 'nao', ctx: null,
    pronto() {
      if (!ehPainel || !this.ligado) return null;
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      this.ctx = this.ctx || new C();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    chiado(c, dur) { const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; },
    rufar(seg) {
      const c = this.pronto(); if (!c) return;
      const t0 = c.currentTime + 0.02;
      for (let t = 0, i = 0; t < seg; t += 0.036 + (i % 2) * 0.004, i++) {
        const s = this.chiado(c, 0.06), f = c.createBiquadFilter(), g = c.createGain();
        f.type = 'bandpass'; f.frequency.value = 260 + (i % 2) * 90 + (t / seg) * 240; f.Q.value = 0.8;
        g.gain.setValueAtTime(0.05 + 0.42 * Math.pow(t / seg, 1.6), t0 + t); g.gain.exponentialRampToValueAtTime(0.001, t0 + t + 0.055);
        s.connect(f).connect(g).connect(c.destination); s.start(t0 + t);
      }
    },
    estourar() {
      const c = this.pronto(); if (!c) return;
      const t = c.currentTime + 0.01;
      const prato = this.chiado(c, 2.4), f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'highpass'; f.frequency.value = 3800; g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2.3);
      prato.connect(f).connect(g).connect(c.destination); prato.start(t);
      const b = c.createOscillator(), gb = c.createGain(); b.frequency.setValueAtTime(130, t); b.frequency.exponentialRampToValueAtTime(42, t + 0.35);
      gb.gain.setValueAtTime(0.8, t); gb.gain.exponentialRampToValueAtTime(0.001, t + 0.6); b.connect(gb).connect(c.destination); b.start(t); b.stop(t + 0.7);
      [[0, [392, 494, 587]], [0.16, [392, 494, 587]], [0.32, [523, 659, 784, 1047]]].forEach(([a, notas], i) => notas.forEach((n) => {
        const o = c.createOscillator(), h = c.createBiquadFilter(), v = c.createGain(), d = i < 2 ? 0.13 : 1.3;
        o.type = 'sawtooth'; o.frequency.value = n; h.type = 'lowpass'; h.frequency.setValueAtTime(900, t + a); h.frequency.linearRampToValueAtTime(3200, t + a + 0.06);
        v.gain.setValueAtTime(0.0001, t + a); v.gain.linearRampToValueAtTime(0.085, t + a + 0.03); v.gain.exponentialRampToValueAtTime(0.0005, t + a + d);
        o.connect(h).connect(v).connect(c.destination); o.start(t + a); o.stop(t + a + d + 0.05);
      }));
    },
  };

  // ---------- toques ----------

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    if (ehPainel) som.pronto();
    if (b.dataset.confirma && confirmar !== b.dataset.confirma) {
      confirmar = b.dataset.confirma;
      clearTimeout(relogioConfirmar);
      relogioConfirmar = setTimeout(() => { confirmar = ''; desenhar(); }, 3500);
      return desenhar();
    }
    if (b.dataset.confirma) { confirmar = ''; clearTimeout(relogioConfirmar); }
    if (b.dataset.agir) return agir(b.dataset.agir, JSON.parse(b.dataset.dados));
    if (b.dataset.nome) { escolhido = b.dataset.nome; return desenhar(); }
    switch (b.dataset.local) {
      case 'digitar': digitando = true; desenhar(); $('#nome')?.focus(); return;
      case 'lista': digitando = false; return desenhar();
      case 'sou-eu': b.disabled = true; return void entrar(escolhido).finally(() => { b.disabled = false; });
      case 'nao-sou': escolhido = ''; return desenhar();
      case 'trocar': rascunho = estado?.escrita?.minha?.texto || ''; trocando = true; return desenhar();
      case 'abrir': return mover(true);
      case 'fechar': return mover(false);
      case 'mesa': mesaAberta = !mesaAberta; desenhar(); mesaEl.scrollTop = 0; return;
      case 'convidar': return void convidar();
      case 'som': som.ligado = !som.ligado; guarda.pôr('quemsoueu.som', som.ligado ? null : 'nao'); return desenhar();
    }
  });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'personagem') rascunho = ev.target.value; });
  document.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.id === 'form-personagem') {
      const campo = $('#personagem'); rascunho = campo.value; campo.blur();
      return void agir('escrever', { texto: rascunho }).then((foi) => { if (foi) { trocando = false; desenhar(); } });
    }
    const v = $('#nome').value.trim(); if (v) { escolhido = v; $('#nome').blur(); desenhar(); }
  });

  function medir() {
    document.documentElement.style.setProperty('--pw', pw() + 'px');
    document.documentElement.style.setProperty('--ph', ph() + 'px');
  }
  addEventListener('resize', () => { medir(); if (!digitando && document.activeElement?.tagName !== 'INPUT') { pintado.delete(cena); desenhar(); } });
  medir();
  document.fonts?.load?.('20px "Bowlby One"').then(() => { if (!digitando && !emCena && document.activeElement?.tagName !== 'INPUT') { pintado.delete(cena); desenhar(); } }).catch(() => {});

  if (ehPainel && sala) {
    const link = location.href.split('#')[0] + '#sala=' + sala, q = qrcode(0, 'M');
    q.addData(link); q.make();
    let desenho = ''; const lado = q.getModuleCount();
    for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) if (q.isDark(y, x)) desenho += `M${x} ${y}h1v1h-1z`;
    enderecos = [{ link, qr: { lado, desenho } }];
  }
  async function convidar() {
    const { link } = enderecos[0];
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'Quem sou eu?', text: 'Entre na sala do Quem sou eu?', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(link); avisar('Link copiado. Cole na conversa da turma.'); } catch { avisar(link); }
  }
  (async function repetir() { await atualizar(); setTimeout(repetir, document.hidden ? 6000 : 1400); })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(); });
})();
