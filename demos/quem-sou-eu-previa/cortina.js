/* A cortina de veludo: desenhada pela placa de vídeo do celular, quadro a quadro. */
(function (raiz) {
  const VERTICE = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const COR = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;      // tamanho da tela
uniform float T;     // tempo
uniform float A;     // abertura 0..1
uniform float V;     // refletores procurando 0..1
uniform float F;     // clarão da revelação 0..1
uniform float TOPO;  // altura do bandô

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ruido(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}

// relevo das pregas do veludo
float prega(float u,float y,float lado){
  float q=u*6.2832+lado*1.7;
  q+=.55*sin(y*2.1+lado*2.)+.22*sin(y*5.3-T*.55+lado)+.12*sin(y*11.+T*.4);
  float larga=.5+.5*sin(q+.75*sin(q*.5+1.3+lado));
  float fina=.5+.5*sin(q*2.7+2.*ruido(vec2(u*.8,y*1.4))*3.);
  return larga*.84+fina*.16*(.4+.6*larga);
}

vec3 palco(vec2 p,float asp){
  float d=length((p-vec2(0.,.56))*vec2(1.15,1.));
  vec3 c=mix(vec3(.030,.310,.345),vec3(.004,.060,.085),smoothstep(.0,.80,d));
  // facho que desce do teto
  float larg=.05+(1.-p.y)*.40;
  float facho=smoothstep(larg,larg*.30,abs(p.x))*smoothstep(1.05,.35,p.y+.25);
  c+=vec3(1.,.80,.48)*facho*.13;
  // raios do clarão, girando devagar
  vec2 q=p-vec2(0.,.56);float ang=atan(q.y,q.x);
  float raio=smoothstep(.15,.85,.5+.5*sin(ang*14.+T*.16));
  float longe=smoothstep(.02,.22,length(q))*smoothstep(1.15,.15,length(q));
  c+=vec3(1.,.70,.28)*raio*longe*(.055+.60*F);
  c+=vec3(1.,.86,.60)*F*exp(-length(q)*4.)*1.1;
  // poeira na luz
  for(int k=0;k<3;k++){
    float fk=float(k);float g=9.+fk*6.;
    vec2 s=p*g+vec2(sin(T*.11+fk)*.8,-T*(.12+.05*fk));
    vec2 id=floor(s);vec2 f=fract(s)-.5;
    float h=hash(id+fk*17.);
    vec2 o=vec2(hash(id+3.1),hash(id+7.7))-.5;
    float br=smoothstep(.075,.0,length(f-o*.7))*step(.62,h)*(.5+.5*sin(T*1.3+h*40.));
    c+=vec3(1.,.86,.62)*br*(.10+.35*facho);
  }
  // chão de madeira com a poça de luz
  float chao=smoothstep(.135,.130,p.y);
  float prof=(.135-p.y)/.135;
  float tab=abs(fract(p.x/(.10+prof*.10))-.5);
  vec3 mad=vec3(.20,.085,.040)*(.75+.35*ruido(vec2(p.x*60.,prof*5.)))*(.55+.45*smoothstep(.0,.04,tab));
  mad+=vec3(1.,.72,.40)*.34*smoothstep(.42,.0,length(vec2(p.x,(p.y-.075)*3.4)));
  return mix(c,mad,chao);
}

void main(){
  vec2 px=gl_FragCoord.xy;float asp=R.x/R.y;
  vec2 p=vec2((px.x-.5*R.x)/R.y,px.y/R.y);
  float W=asp*.5,s=abs(p.x),lado=p.x<0.?0.:1.;
  vec3 c=vec3(0.);
  float a=A;
  // a barra de baixo chega depois da de cima, como pano pesado
  float atraso=a*(1.-a)*4.;
  float ab=clamp(a-(1.-p.y)*.16*atraso,0.,1.);
  float borda=ab*W*.875+.016*atraso*sin(p.y*13.-T*9.)-.012*(1.-a);
  float dentro=smoothstep(borda-.0015,borda+.0015,s);
  if(dentro<1.) {
    c=palco(p,asp);
    c*=.12+.88*smoothstep(0.,.55,a);
    c*=1.-.65*smoothstep(borda-.10,borda,s); // sombra da cortina no palco
  }
  if(dentro>0.){
    float n=max(3.,floor(W/.047+.5));
    float vao=max(W-borda,.001);
    float e=.0016;
    float u=(s-borda)/vao*n;
    float h=prega(u,p.y,lado);
    float hx=prega(u+e/vao*n,p.y,lado);
    float hy=prega(u,p.y+.006,lado);
    float aperto=.030*(1.+.7*a);
    vec3 nor=normalize(vec3(-(hx-h)/e*aperto*(p.x<0.?-1.:1.),-(hy-h)/.006*.02,1.));
    vec3 luz=normalize(vec3(-p.x*1.1+.18,(1.05-p.y)*.9,.85));
    float dif=max(dot(nor,luz),0.);
    float pelo=pow(1.-nor.z,1.5); // brilho rasante do veludo
    float fibra=.90+.20*hash(floor(px*.75))-.06*ruido(px*.04);
    float vale=mix(.10,1.,smoothstep(.02,.80,h));
    vec3 base=vec3(.430,.012,.062);
    // poças de luz: uma parada, duas procurando
    vec2 f0=vec2(p.x*.95,(p.y-.56)*.80);
    float poca=exp(-dot(f0,f0)*7.5);
    vec2 c1=vec2(sin(T*3.1)*W*.75,.56+.22*sin(T*4.3));
    vec2 c2=vec2(sin(T*2.7+2.4)*W*.75,.56+.22*cos(T*3.9));
    float r1=smoothstep(.17,.135,length(p-c1)),r2=smoothstep(.17,.135,length(p-c2));
    float clar=mix(.26+.98*poca,.13+1.35*max(r1,r2)+.25*r1*r2,V);
    c=mix(c,vec3(0.),dentro);
    vec3 pano=base*(.16+1.30*dif)*vale*clar;
    pano+=vec3(1.,.20,.23)*pelo*vale*clar*.46;
    pano+=vec3(1.,.42,.14)*exp(-p.y*6.5)*vale*(.10+.30*dif); // ribalta
    pano+=vec3(1.,.62,.34)*F*.35*exp(-(s-borda)*7.)*vale;
    pano*=fibra;
    // barra dourada
    float pe=.052+.010*(h-.5);
    float galao=smoothstep(pe+.030,pe+.027,p.y)*smoothstep(pe+.012,pe+.014,p.y);
    pano=mix(pano,vec3(.86,.55,.17)*(.25+.95*dif)*vale*(.8+.4*sin(px.x*.9)),galao*.9);
    pano*=1.-.55*smoothstep(.30,.0,abs(s-borda)/.03)*(1.-a);
    if(p.y<pe){ // chão do proscênio
      float pr=(pe-p.y)/pe;
      pano=vec3(.150,.060,.030)*(.5+.6*ruido(vec2(p.x*70.,pr*4.)))*(.45+.7*pr);
      pano+=vec3(1.,.40,.16)*.12*exp(-pow(abs(p.x)/W,2.)*2.)*pr;
    }
    c+=pano*dentro;
  }
  // bandô: ondas de tecido com franja
  float nv=max(2.,floor(asp/.23+.5));
  float vx=(p.x+W)/asp*nv;float cx=fract(vx)-.5;
  float barriga=(.25-cx*cx)*4.;
  float fim=1.-TOPO-.036*barriga;
  float franja=.017;
  c*=1.-.62*smoothstep(fim-.085,fim-.005,p.y)*step(p.y,fim);
  if(p.y>fim){
    float k=(p.y-fim)/(1.-fim);
    float o=sin((k*4.2+barriga*.75*(1.-k))*6.2832*.72+cx*1.2);
    float re=.5+.5*o;
    float canto=smoothstep(.5,.40,abs(cx));
    vec3 v=vec3(.40,.010,.055)*(.12+.95*re)*(.35+.65*canto);
    v+=vec3(1.,.22,.22)*pow(re,5.)*.13*canto;
    v*=(.45+.75*exp(-p.x*p.x*5.))*(.9+.2*hash(floor(px*.75)));
    c=v*(1.-.45*k);
    c+=vec3(1.,.55,.25)*F*.12;
  }
  float ff=(p.y-(fim-franja))/franja;
  if(ff>0.&&ff<1.15){
    float fio=.55+.45*sin(px.x*2.0943/max(1.,R.y/900.));
    vec3 ouro=mix(vec3(.55,.30,.07),vec3(1.,.78,.36),fio)*(.40+.75*exp(-p.x*p.x*6.));
    ouro*=ff>.86?1.25:(.55+.45*ff);
    c=mix(c,ouro,smoothstep(0.,.12,ff-.10*fio));
  }
  // vinheta e curva de filme
  c*=1.-.32*dot(vec2(p.x/W,p.y*2.-1.)*.72,vec2(p.x/W,p.y*2.-1.)*.72);
  c=c*(1.+c*.35)/(1.+c*.75);
  c=pow(max(c,0.),vec3(.80));
  gl_FragColor=vec4(c,1.);
}`;

  function preparar(gl) {
    const faz = (tipo, texto) => {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, texto);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, faz(gl.VERTEX_SHADER, VERTICE));
    gl.attachShader(p, faz(gl.FRAGMENT_SHADER, COR));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('A cortina não carregou.');
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const u = {};
    for (const n of ['R', 'T', 'A', 'V', 'F', 'TOPO']) u[n] = gl.getUniformLocation(p, n);
    return (larg, alt, e) => {
      gl.viewport(0, 0, larg, alt);
      gl.uniform2f(u.R, larg, alt);
      gl.uniform1f(u.T, e.t);
      gl.uniform1f(u.A, e.abertura);
      gl.uniform1f(u.V, e.busca);
      gl.uniform1f(u.F, e.clarao);
      gl.uniform1f(u.TOPO, e.topo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  const suave = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

  function criar(tela) {
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let gl = null, pintar = null;
    const ligar = () => {
      try {
        gl = tela.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
        pintar = gl ? preparar(gl) : null;
      } catch (e) { console.warn(e); pintar = null; }
      document.documentElement.classList.toggle('sem-video', !pintar);
    };
    ligar();
    tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pintar = null; });
    tela.addEventListener('webglcontextrestored', () => { ligar(); sujo = true; });

    const e = { t: 4, abertura: 0, busca: 0, clarao: 0, topo: 0.075 };
    let anim = [], ultimo = 0, sujo = true, escala = 1, lentos = 0;

    function medir() {
      const d = Math.min(window.devicePixelRatio || 1, 1.6) * escala;
      const cx = tela.getBoundingClientRect();
      const l = Math.max(2, Math.round(cx.width * d)), a = Math.max(2, Math.round(cx.height * d));
      if (tela.width !== l || tela.height !== a) { tela.width = l; tela.height = a; sujo = true; }
    }

    function quadro(agora) {
      requestAnimationFrame(quadro);
      const mexendo = anim.length > 0 || e.busca > 0.01 || e.clarao > 0.01;
      // parada, a cortina só respira: poucos quadros para não gastar bateria
      if (!mexendo && !sujo && (parado || agora - ultimo < 48)) return;
      const dt = Math.min(0.1, (agora - ultimo) / 1000 || 0);
      if (mexendo && dt > 0.034 && ++lentos > 12 && escala > 0.5) { escala *= 0.8; lentos = 0; }
      ultimo = agora;
      e.t += parado ? 0 : dt;
      anim = anim.filter((x) => {
        const k = Math.min(1, Math.max(0, (agora - x.ini) / x.dur));
        if (agora >= x.ini) { if (x.de === undefined) x.de = e[x.que]; e[x.que] = x.de + (x.ate - x.de) * x.curva(k); }
        if (k >= 1) { x.fim(); return false; }
        return true;
      });
      medir();
      if (pintar) pintar(tela.width, tela.height, e);
      document.documentElement.style.setProperty('--abertura', e.abertura.toFixed(3));
      sujo = false;
    }
    requestAnimationFrame(quadro);

    const animar = (que, ate, dur, curva = suave) => new Promise((fim) => {
      anim.filter((x) => x.que === que).forEach((x) => x.fim());
      anim = anim.filter((x) => x.que !== que);
      if (parado) dur = 1;
      anim.push({ que, ate, dur, curva, fim, ini: performance.now() });
    });

    return {
      estado: e,
      abrir: (ms = 1500) => animar('abertura', 1, ms),
      fechar: (ms = 800) => animar('abertura', 0, ms),
      procurar: (sim) => animar('busca', sim ? 1 : 0, 350),
      clarao: () => { e.clarao = parado ? 0 : 1; return animar('clarao', 0, 2600, (k) => 1 - Math.pow(1 - k, 2.4)); },
      parado,
    };
  }

  raiz.Cortina = { criar, preparar };
})(typeof window === 'undefined' ? module.exports : window);
