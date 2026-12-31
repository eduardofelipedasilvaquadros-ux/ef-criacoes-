/* Os bonecos da turma: cada imagem ganha um esqueleto e se mexe na placa de vídeo.
   O rosto nunca é deformado: a cabeça só gira e acompanha o corpo. */
(function (raiz) {
  const L = 640, A = 940;
  const VERTICE = `
precision highp float;
attribute vec2 g;
uniform vec2 R;          // tela
uniform vec4 P;          // x, y dos pés, escala, pulo
uniform float camada;    // 0 corpo, 1 braço esq., 2 braço dir., 3 rosto, 4 sombra
uniform vec3 BE, BD;     // ombro, cotovelo, punho de cada braço
uniform vec4 C;          // cabeça, tronco, respiração, agachar
uniform vec4 D;          // balanço, inclinar, queixo, sobe-cabeça
varying vec2 u;
vec2 gira(vec2 p, vec2 c, float a){float s=sin(a),k=cos(a);p-=c;return c+vec2(k*p.x-s*p.y,s*p.x+k*p.y);}
vec2 corpo(vec2 q, vec2 ref){
  // ref diz de que parte do corpo o ponto é carregado
  vec2 p=q;
  float g1=exp(-pow((ref.x-320.)/110.,2.)-pow((ref.y-285.)/95.,2.));
  p.x+=(ref.x-320.)*.020*C.z*g1;
  p.y-=3.6*C.z*smoothstep(430.,240.,ref.y);
  p=gira(p,vec2(320.,470.),C.y*smoothstep(520.,330.,ref.y));
  float k=clamp((ref.y-470.)/340.,0.,1.);
  p.y+=C.w*(1.-k);
  p.x+=sign(ref.x-320.)*C.w*.42*sin(k*3.1416)*step(470.,ref.y)*smoothstep(0.,40.,abs(ref.x-320.));
  p.x+=D.x*smoothstep(850.,470.,ref.y);
  return p;
}
void main(){
  vec2 q=vec2(g.x*${L}.,g.y*${A}.);
  u=g;
  if(camada>3.5){
    vec2 s=(g-.5)*vec2(430.,74.)*(1.-.45*clamp(P.w/260.,0.,1.));
    vec2 t=P.xy+(s+vec2(D.x*.3,-6.))*P.z;
    gl_Position=vec4(t.x/R.x*2.-1.,1.-t.y/R.y*2.,0.,1.);return;
  }
  if(camada>2.5) q=vec2(262.,22.)+g*vec2(120.,150.);
  vec2 p;
  if(camada>.5&&camada<2.5){
    float m=camada<1.5?1.:-1.;
    vec3 b=camada<1.5?BE:BD;
    vec2 o=q;if(m<0.) o.x=${L}.-o.x;
    vec2 S=vec2(248.,236.),E=vec2(193.,345.),W=vec2(167.,450.);
    float we=smoothstep(-40.,40.,dot(o-E,normalize(W-S))),wp=smoothstep(-20.,16.,dot(o-W,normalize(W-E)));
    o=gira(o,W,b.z*wp);o=gira(o,E,b.y*we);o=gira(o,S,b.x);
    if(m<0.){o.x=${L}.-o.x;S.x=${L}.-S.x;}
    p=corpo(S,S)+gira(o,S,C.y)-S;
  } else {
    float w=1.-smoothstep(D.z-4.,D.z+24.,q.y);
    vec2 N=vec2(321.,D.z+6.);
    vec2 h=gira(q,N,C.x*w);h.y-=D.w*w;
    p=corpo(h,mix(q,N,w));
  }
  p=gira(p,vec2(320.,880.),D.y);
  vec2 t=P.xy+(p-vec2(320.,880.))*P.z-vec2(0.,P.w*P.z);
  gl_Position=vec4(t.x/R.x*2.-1.,1.-t.y/R.y*2.,0.,1.);
}`;
  const COR = `
precision highp float;
uniform sampler2D T;uniform float camada;uniform vec2 rosto;uniform float luz;uniform float queixo;
varying vec2 u;
void main(){
  if(camada>3.5){float d=length((u-.5)*2.);float a=.62*pow(max(0.,1.-d),1.5)*luz;gl_FragColor=vec4(0.,0.,0.,a);return;}
  vec2 q=u*vec2(${L}.,${A}.);
  vec4 c;
  if(camada>2.5) c=texture2D(T,vec2((u.x*.992+.004+rosto.x)/8.,u.y));
  else {
    c=texture2D(T,u);
    float x=min(q.x,${L}.-q.x);
    float lim=mix(235.5,205.,smoothstep(375.,425.,q.y));
    float baixo=smoothstep(300.,318.,q.y);
    if(camada<.5){
      float corta=mix(smoothstep(231.,239.,x),step(lim,x),baixo);
      corta=mix(1.,corta,smoothstep(198.,208.,q.y)*(1.-smoothstep(566.,574.,q.y)));
      c*=corta;
      if(rosto.y>.5) c*=smoothstep(159.,166.,q.y);
    } else {
      float lado=camada<1.5?step(q.x,320.):step(320.,q.x);
      float junta=1.-smoothstep(22.,30.,distance(vec2(x,q.y),vec2(238.,232.)));
      float fica=mix(max(junta,1.-smoothstep(229.,236.,x)),1.-smoothstep(lim-4.,lim-2.,x),baixo);
      c*=fica*lado*smoothstep(180.,188.,q.y)*step(q.y,570.);
    }
  }
  if(c.a<.004) discard;
  gl_FragColor=c*vec4(vec3(luz),1.);
}`;

  function motor(gl) {
    const faz = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram();
    gl.attachShader(p, faz(gl.VERTEX_SHADER, VERTICE)); gl.attachShader(p, faz(gl.FRAGMENT_SHADER, COR)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Os bonecos não carregaram.');
    const NX = 32, NY = 47, v = [], ix = [];
    for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) v.push(x / NX, y / NY);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = y * (NX + 1) + x; ix.push(i, i + 1, i + NX + 1, i + 1, i + NX + 2, i + NX + 1); }
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    const g = gl.getAttribLocation(p, 'g'), U = {};
    for (const n of ['R', 'P', 'camada', 'BE', 'BD', 'C', 'D', 'T', 'rosto', 'luz', 'queixo']) U[n] = gl.getUniformLocation(p, n);
    gl.useProgram(p); gl.enableVertexAttribArray(g); gl.vertexAttribPointer(g, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1i(U.T, 0);
    return {
      textura(dado, l, a) {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !l);
        if (l) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, l, a, 0, gl.RGBA, gl.UNSIGNED_BYTE, dado);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dado);
        for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
        return t;
      },
      limpar(l, a) { gl.viewport(0, 0, l, a); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
      desenhar(l, a, b, e) { // b: {x, y, escala, corpo, rostos, queixo, luz}; e: pose
        const manda = (k) => { gl.uniform1f(U.camada, k); gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0); };
        const usaRosto = b.rostos && e.rosto != null;
        gl.uniform2f(U.R, l, a); gl.uniform4f(U.P, b.x, b.y, b.escala, e.pulo);
        gl.uniform3f(U.BE, e.oe, e.ce, e.pe); gl.uniform3f(U.BD, e.od, e.cd, e.pd);
        gl.uniform4f(U.C, e.cabeca, e.tronco, e.ar, e.agacha); gl.uniform4f(U.D, e.balanco, e.inclina, b.queixo, e.sobe);
        gl.uniform2f(U.rosto, usaRosto ? e.rosto : 0, usaRosto ? 1 : 0); gl.uniform1f(U.luz, b.luz);
        gl.bindTexture(gl.TEXTURE_2D, b.corpo);
        manda(4);
        // braço erguido passa por trás do ombro; na frente do peito, passa por cima
        const ta = e.oe > 0.3 && e.ce > -0.6, tb = e.od > 0.3 && e.cd > -0.6;
        if (ta) manda(1); if (tb) manda(2);
        manda(0);
        if (usaRosto) { gl.bindTexture(gl.TEXTURE_2D, b.rostos); manda(3); gl.bindTexture(gl.TEXTURE_2D, b.corpo); }
        if (!ta) manda(1); if (!tb) manda(2);
      },
    };
  }

  // ---------- o jeito de cada momento ----------

  const ROSTO = { neutro: 0, feliz: 1, bravo: 2, surpreso: 3, triste: 4, falando: 5, piscando: 6, pensativo: 7 };
  const { sin, cos, max, min, abs, exp, PI } = Math;
  const liso = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const janela = (x, a, b, c = 0.3) => liso(a, a + c, x) * (1 - liso(b - c, b, x));

  function pose(humor, h, t, f) { // h: tempo neste humor; t: tempo geral; f: jeito próprio de cada um
    const e = { oe: 0, ce: 0, pe: 0, od: 0, cd: 0, pd: 0, cabeca: 0, tronco: 0, ar: 0, agacha: 0, balanco: 0, inclina: 0, sobe: 0, pulo: 0, rosto: 0 };
    const w = t * (1.55 + f * 0.12) + f * 2.1;
    // vida parada: respira, troca o peso de perna, olha em volta
    e.ar = 0.5 + 0.5 * sin(w * 1.25);
    e.balanco = 5 * sin(w * 0.52); e.tronco = 0.014 * sin(w * 0.52 + 0.5); e.cabeca = -0.03 * sin(w * 0.52 + 0.2) + 0.028 * sin(w * 0.31 + f);
    e.oe = 0.05 + 0.03 * sin(w * 1.25 - 0.5); e.od = 0.05 + 0.03 * sin(w * 1.25 - 0.9); e.ce = -0.05 + 0.04 * sin(w * 0.9); e.cd = -0.05 + 0.04 * sin(w * 0.9 + 1);
    e.sobe = 1.2 * e.ar;
    const pisca = (t + f * 1.7) % 3.7; if (pisca < 0.13) e.rosto = ROSTO.piscando;
    const acena = (k, x) => { e.od += k * 1.35; e.cd += k * (1.18 + 0.36 * sin(x * 11)); e.pd += k * 0.22 * sin(x * 11 - 0.8); e.cabeca += k * 0.07; e.tronco -= k * 0.02; };

    if (humor === 'entra') {
      const cai = min(1, h / 0.46), q = h - 0.46;
      if (cai < 1) { e.pulo = 1100 * (1 - cai * cai); e.oe = 1.5; e.od = 1.5; e.ce = 0.5; e.cd = 0.5; e.agacha = -6; e.rosto = ROSTO.surpreso; }
      else {
        const mola = exp(-q * 5.2) * cos(q * 15); e.agacha = 62 * mola * (q < 0.6 ? 1 : 0.4); e.oe += 1.1 * exp(-q * 4.5); e.od += 1.1 * exp(-q * 4.5); e.sobe -= 9 * mola;
        const k = janela(q, 0.42, 2.7, 0.32); acena(k, q); e.rosto = q < 0.25 ? ROSTO.surpreso : q < 3 ? ROSTO.feliz : e.rosto;
      }
    } else if (humor === 'parado') {
      const c = (h + f * 2.3) % 11; const k = janela(c, 4, 6.2, 0.4); acena(k, c); if (k > 0.3) e.rosto = ROSTO.feliz;
      const o = janela(c, 8, 9.6, 0.45); e.cabeca += o * (f % 2 ? 0.13 : -0.13);
    } else if (humor === 'pensa') { // mão no queixo
      const k = liso(0, 0.6, h); e.oe += k * 0.14; e.ce -= k * 2.66; e.pe -= k * 0.2; e.cabeca += k * (0.09 + 0.03 * sin(w * 0.8)); e.od += k * 0.02; e.rosto = ROSTO.pensativo;
    } else if (humor === 'duelo') { // guarda alta, gingando
      const k = liso(0, 0.45, h), b = sin(t * 5.2 + f); e.oe += k * 0.30; e.od += k * 0.30; e.ce -= k * (2.72 + 0.10 * b); e.cd -= k * (2.62 - 0.10 * b); e.pe += k * 0.3; e.pd += k * 0.3; e.agacha += k * (9 + 7 * abs(b)); e.balanco += k * 9 * sin(t * 2.6 + f); e.tronco += k * 0.03 * sin(t * 2.6 + f); e.rosto = ROSTO.bravo;
    } else if (humor === 'festeja') {
      const c = (h * 1.55) % 1, ar = 4 * c * (1 - c), n = 0.5 + 0.5 * sin(h * 9.7);
      e.pulo = 120 * ar; e.agacha = 34 * max(0, 1 - ar * 5); e.oe = 2.05 + 0.18 * n; e.od = 2.05 + 0.18 * (1 - n); e.ce = 0.42; e.cd = 0.42; e.pe = 0.15; e.pd = 0.15; e.cabeca = 0.07 * sin(h * 4.8); e.rosto = (h % 1.3) < 0.7 ? ROSTO.feliz : ROSTO.falando;
    } else if (humor === 'triste') {
      const k = liso(0, 0.8, h); e.cabeca += k * 0.17; e.sobe -= k * 5; e.agacha += k * 7; e.oe -= k * 0.10; e.od -= k * 0.10; e.tronco += k * 0.03; e.ar *= 1.5; e.rosto = ROSTO.triste;
    }
    e.oe = max(-0.12, e.oe); e.od = max(-0.12, e.od);
    return e;
  }
  const NUM = ['oe', 'ce', 'pe', 'od', 'cd', 'pd', 'cabeca', 'tronco', 'ar', 'agacha', 'balanco', 'inclina', 'sobe', 'pulo'];
  const mistura = (a, b, k) => { const r = { ...b }; for (const n of NUM) r[n] = a[n] + (b[n] - a[n]) * k; return r; };

  // ---------- põe na tela os bonecos que a cena pediu ----------

  function criar(tela, palco, pasta) {
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let gl = null, m = null, texturas = {}, vivos = new Map(), ultimo = 0, sujo = false, geral = 3;
    const ligar = () => {
      texturas = {};
      try { gl = tela.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'low-power' }); m = gl ? motor(gl) : null; }
      catch (e) { console.warn(e); m = null; }
      document.documentElement.classList.toggle('sem-bonecos', !m);
    };
    ligar();
    tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); m = null; });
    tela.addEventListener('webglcontextrestored', ligar);
    function pegar(nome) {
      if (texturas[nome]) return texturas[nome].t;
      const i = new Image(), x = (texturas[nome] = { t: null });
      i.onload = () => { if (m) x.t = m.textura(i); };
      i.onerror = () => { setTimeout(() => { delete texturas[nome]; }, 4000); };
      i.src = pasta + nome + '.webp';
      return null;
    }
    function quadro(agora) {
      requestAnimationFrame(quadro);
      if (!m || document.hidden) return;
      const pedidos = palco.querySelectorAll('[data-boneco]');
      if (!pedidos.length && !sujo) { vivos.clear(); return; }
      if (agora - ultimo < 15) return;
      const dt = min(0.05, (agora - ultimo) / 1000); ultimo = agora; geral += parado ? 0 : dt;
      const base = palco.getBoundingClientRect(), d = min(devicePixelRatio || 1, 2);
      const l = max(2, Math.round(base.width * d)), a = max(2, Math.round(base.height * d));
      if (tela.width !== l || tela.height !== a) { tela.width = l; tela.height = a; }
      m.limpar(l, a); sujo = pedidos.length > 0;
      const agoraVivos = new Map();
      pedidos.forEach((el, i) => {
        const nome = el.dataset.boneco, ch = el.dataset.chave || String(i);
        let v = vivos.get(ch);
        if (!v || v.nome !== nome) v = { nome, humor: '', h: 0, visto: 0, f: [...ch].reduce((s, c) => s + c.charCodeAt(0), 0) % 5 };
        agoraVivos.set(ch, v);
        const corpo = pegar(nome), rostos = nome === 'b3' ? pegar('b3e') : null;
        if (!corpo) return;
        let quer = el.dataset.humor || 'parado';
        if (v.quis !== quer) { v.quis = quer; v.de = v.ultima; v.humor = quer; v.h = parado ? 5 : 0; }
        v.h += parado ? 0 : dt;
        if (v.humor === 'entra' && v.h > 3.5) { v.humor = 'parado'; v.h = 0; v.de = v.ultima; }
        let e = pose(v.humor, v.h, geral, v.f);
        if (v.de && v.h < 0.35) e = mistura(v.de, e, liso(0, 0.35, v.h));
        v.ultima = e; v.visto = min(1, v.visto + dt * 6);
        const r = el.getBoundingClientRect();
        m.desenhar(l, a, { x: (r.left - base.left + r.width / 2) * d, y: (r.bottom - base.top - r.height * 0.035) * d, escala: r.height * d / 900, corpo, rostos, queixo: QUEIXO[nome] || 178, luz: 1 }, e);
      });
      vivos = agoraVivos;
    }
    requestAnimationFrame(quadro);
    return { preparar: (nomes) => nomes.forEach((n) => { if (m) { pegar(n); if (n === 'b3') pegar('b3e'); } }) };
  }

  const QUEIXO = { b0: 190, b1: 174, b2: 182, b3: 166, b4: 174, b5: 186, b6: 195 };
  raiz.Bonecos = { criar, motor, pose, mistura, liso, QUEIXO, ROSTO, L, A };
})(typeof window === 'undefined' ? module.exports : window);
