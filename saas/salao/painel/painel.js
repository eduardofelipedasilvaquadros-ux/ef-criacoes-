/* =========================================================
   Painel do salão (SaaS Fenrir Digital)
   Segurança: quem decide o que pode é o BANCO (regras RLS).
   Esta tela só facilita.
   ========================================================= */
(function(){
"use strict";
if (window.top !== window.self && !(window.EF_DEMO && EF_DEMO.quadroPermitido())) { document.body.textContent = ""; return; }   // contra clickjacking

const {C,cfg,util:U}=BB;
const sb=BB.sb;
const $=s=>document.querySelector(s), esc=U.esc;
const TELAS=["Carregando","Login","Senha","Lojas","App","Barbeiro"];
const mostrar=t=>TELAS.forEach(x=>$("#tela"+x).hidden=x!==t);
const NOME_ST={aguardando_sinal:"Aguardando sinal",agendado:"Agendado",chegou:"Chegou",atendendo:"Em atendimento",concluido:"Concluído",falta:"Faltou",cancelado:"Cancelado"};
const FORMAS={pix:"Pix",dinheiro:"Dinheiro",debito:"Débito",credito:"Crédito"};
const ini=n=>(n||"?").trim().charAt(0).toUpperCase();
const clone=o=>JSON.parse(JSON.stringify(o));
// produtos que a cliente pediu junto com o horário (carrinho do app)
const prodsAg=a=>(a&&a.produtos)||[];
const totalAg=a=>a.preco+prodsAg(a).reduce((s,i)=>s+i.preco*i.qtd,0);
const txtProds=a=>prodsAg(a).map(i=>i.qtd+"x "+i.nome).join(", ");
// sinal por Pix (painel/sinal.js): o que já foi pago antes é descontado na cobrança
const SN=window.EFSinalPainel||null;
const sinalPago=a=>SN?SN.pago(a):0;
const restaAg=a=>Math.max(0,Math.round((totalAg(a)-sinalPago(a))*100)/100);
// fiado: atendimento concluído que a cliente ainda deve (agendamentos.fiado_em, sql/032)
const fiados=()=>BB.agendamentos().filter(a=>a.fiadoEm&&!a.pago&&a.status==="concluido").sort((x,y)=>(x.data+x.hora).localeCompare(y.data+y.hora));
const totalFiado=()=>fiados().reduce((s,a)=>s+restaAg(a),0);
const diasDe=d=>Math.max(0,Math.round((Date.parse(U.hoje()+"T00:00:00")-Date.parse(d+"T00:00:00"))/864e5));
const TXT_FIADO="Oi {cliente}, tudo bem? Passando para lembrar do valor em aberto de {valor}, referente ao atendimento de {data} ({servico}). Quando puder, me avisa ou manda o Pix. Obrigado! {loja}";
const textoFiado=a=>BB.preencher(TXT_FIADO,a,{valor:U.brl(restaAg(a))});
const qs=new URLSearchParams(location.search);
let view="inicio", dia=U.hoje(), modoAgenda="dia", periodo="hoje", destaque=new Set();
let conta={lojas:[],efAdmin:false,email:""};
let comanda=novaComanda();
function novaComanda(){return{itens:[],cliente:"",barbeiroId:(cfg.barbeiros()[0]||{}).id,desconto:0,descTipo:"r",forma:"pix",recebido:"",agendamentoId:null,sinal:0};}
const M=()=>cfg.modulos();
const ico=(p,w)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w||2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I={mais:ico('<path d="M12 5v14M5 12h14"/>'),v:ico('<path d="M5 12.5l4.5 4.5L19 7.5"/>',2.4),esq:ico('<path d="M15 5l-7 7 7 7"/>'),dir:ico('<path d="M9 5l7 7-7 7"/>'),baixo:ico('<path d="M6 9l6 6 6-6"/>'),cal:ico('<rect x="4" y="5.5" width="16" height="14.500" rx="2.500"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',1.8)};
const semCent=v=>U.brl(v).replace(/,00$/,"");

if(BB.configErro){ document.body.innerHTML=`<div class="carregando"><div><h2>Falta configurar</h2><p class="muted">${esc(BB.configErro)}</p></div></div>`; return; }

/* =========================================================
   ENTRADA: login, convite, recuperação de senha, escolha da loja
   ========================================================= */
const hash=new URLSearchParams(location.hash.slice(1));
let modoSenha=["invite","recovery"].includes(hash.get("type"));
const erroLink=hash.get("error_description");

// convite/recuperação que a EF manda no WhatsApp: ?convite=<token>&tipo=invite|recovery.
// O código só é usado quando a pessoa toca em "Salvar senha" (a prévia do WhatsApp ou o antivírus do e-mail
// abrem o link antes e queimariam um link de uso único do Supabase).
let conviteTH=qs.get("convite"), conviteTipo=qs.get("tipo")==="recovery"?"recovery":qs.get("tipo")==="magiclink"?"magiclink":"invite";
async function roteiro(sessao){
  if(conviteTH){ $("#senhaTit").textContent=conviteTipo==="recovery"?"Nova senha":"Crie sua senha"; mostrar("Senha"); return; }
  if(!sessao||!sessao.user){ mostrar("Login"); return; }
  if(modoSenha){ $("#senhaTit").textContent=hash.get("type")==="invite"?"Crie sua senha":"Nova senha"; mostrar("Senha"); return; }
  if(BB.loja&&!$("#telaApp").hidden)return;
  try{ conta=await BB.minhasLojas(); }catch(e){ console.error(e); mostrar("Login"); $("#loginMsg").textContent="Não foi possível carregar sua conta. Tente de novo."; return; }
  const ativas=conta.lojas;
  if(!ativas.length){
    // login do barbeiro (sql/041): só a agenda dele e a comissão
    let pb=null; try{ pb=await BB.painelBarbeiro(qs.get("loja")); }catch(e){ console.error(e); }
    if(pb&&window.EFBarbeiro){ EFBarbeiro.abrir(pb); mostrar("Barbeiro"); return; }
    await sb.auth.signOut(); mostrar("Login"); $("#loginMsg").textContent="Esta conta ainda não tem salão vinculado. Fale com a Fenrir Digital."; return; }
  const pedida=qs.get("loja")||localStorage.getItem("ef_painel_loja");
  const achou=ativas.find(l=>l.id===pedida||l.slug===pedida);
  if(achou) return abrirLoja(achou.id);
  if(ativas.length===1) return abrirLoja(ativas[0].id);
  $("#listaLojas").innerHTML=ativas.map(l=>`<button class="btn" data-loja="${l.id}" style="justify-content:space-between;padding:14px 16px"><span>${esc(l.nome)}</span><span class="muted" style="font-size:14.5px">${l.ativo?esc(l.slug):"desativada"}</span></button>`).join("");
  $("#listaLojas").onclick=e=>{const b=e.target.closest("[data-loja]");if(b)abrirLoja(b.dataset.loja);};
  mostrar("Lojas");
}
async function abrirLoja(id){
  mostrar("Carregando");
  try{ await BB.iniciarPainel(id); }
  catch(e){ console.error(e); toast(BB.erroAmigavel(e)); mostrar("Login"); return; }
  try{localStorage.setItem("ef_painel_loja",id)}catch(e){}
  const pv=qs.get("v"); if(pv&&VIEWS[pv])view=pv;
  conhecidos=new Set(BB.agendamentos().map(a=>a.id));
  mostrar("App"); marca(); render();
}
sb.auth.onAuthStateChange((ev,s)=>{
  if(ev==="PASSWORD_RECOVERY")modoSenha=true;
  if(ev==="SIGNED_OUT"){ location.replace(location.pathname); return; }
  setTimeout(()=>roteiro(s),0);
});
{const m=BBErroLink(); if(m){ modoSenha=false; $("#loginMsg").textContent=m; }}

$("#formLogin").onsubmit=async e=>{
  e.preventDefault(); const err=$("#loginErro"); err.hidden=true;
  const {error}=await sb.auth.signInWithPassword({email:$("#lEmail").value.trim(),password:$("#lSenha").value});
  if(error){ err.textContent=error.status===429?"Muitas tentativas. Aguarde alguns minutos.":"E-mail ou senha incorretos. Esqueceu ou nunca criou senha? Toque em “Esqueci minha senha”."; err.hidden=false; }
};
$("#btnEsqueci").onclick=async()=>{
  const email=$("#lEmail").value.trim(); if(!email){ $("#loginErro").textContent="Digite seu e-mail acima."; $("#loginErro").hidden=false; return; }
  const bt=$("#btnEsqueci");bt.disabled=true;$("#loginErro").hidden=true;
  const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});bt.disabled=false;
  if(error){$("#loginErro").textContent=error.status===429?"Já enviamos um link há pouco. Aguarde 1 minuto e tente de novo.":"Não deu para enviar: "+(error.message||"tente de novo.");$("#loginErro").hidden=false;return;}
  $("#loginMsg").textContent="Pronto: se o e-mail tiver conta, chega um link para criar uma senha nova (olhe também o Spam).";
};
$("#formSenha").onsubmit=async e=>{
  e.preventDefault(); const a=$("#nSenha").value, b=$("#nSenha2").value, err=$("#senhaErro"); err.hidden=true;
  if(a!==b){err.textContent="As senhas não conferem.";err.hidden=false;return;}
  if(conviteTH){
    const {error:ev}=await sb.auth.verifyOtp({token_hash:conviteTH,type:conviteTipo});
    if(ev){err.textContent="Esse convite já foi usado ou venceu. Peça um novo para a EF (ou use “Esqueci minha senha”).";err.hidden=false;
      conviteTH=null; history.replaceState(null,"",location.pathname); return;}
    conviteTH=null;
  }
  const {error}=await sb.auth.updateUser({password:a});
  if(error){err.textContent="Não deu certo: "+(error.message||"tente de novo.");err.hidden=false;return;}
  modoSenha=false; history.replaceState(null,"",location.pathname); toast("Senha salva.");
  const {data}=await sb.auth.getSession(); roteiro(data.session);
};
$("#btnSairLojas").onclick=()=>sb.auth.signOut();

/* =========================================================
   NAVEGAÇÃO
   ========================================================= */
function marca(){
  $("#asideLogo").src=C.logo; $("#asideNome").textContent=C.nome; document.title=C.nome+" · Painel";
  $("#lnkCliente").href="../?b="+encodeURIComponent(C.id); $("#rodapeQuem").textContent=conta.email||"";
  document.querySelectorAll("aside [data-mod]").forEach(b=>b.hidden=!M()[b.dataset.mod]);
  if(document.querySelector(`aside [data-v="${view}"]`).hidden)view="inicio";
  // quem tem mais de um salão (a EF, por exemplo) troca sem ir até Configurações
  const tl=$("#btnTrocarLoja"); if(tl){ tl.hidden=conta.lojas.length<2; tl.onclick=()=>{try{localStorage.removeItem("ef_painel_loja")}catch(e){} location.replace(location.pathname);}; }
}
document.querySelectorAll("aside .nav").forEach(b=>b.onclick=()=>{view=b.dataset.v;render();window.scrollTo(0,0);});
const VIEWS={inicio,agenda,caixa,financeiro,vendas,produtos,equipe,horarios,config};
// animações (anima.js): listas, números e entradas a cada vez que a tela redesenha
if(window.EFA)EFA.observar($("#main"),()=>view==="agenda"?"agenda:"+dia+":"+modoAgenda:view);
function render(){
  document.querySelectorAll("aside .nav").forEach(b=>b.classList.toggle("on",b.dataset.v===view));
  // janela baixa: o item escolhido nunca fica escondido atrás do Configurações, que é fixo no pé do menu
  const as=$("#telaApp aside"), nv=as&&as.querySelector(".nav.on"); if(nv&&nv.dataset.v!=="config"&&as.scrollHeight>as.clientHeight){const f=nv.offsetTop+nv.offsetHeight+50-as.clientHeight; if(as.scrollTop<f)as.scrollTop=f; else if(as.scrollTop>nv.offsetTop-10)as.scrollTop=nv.offsetTop-10;}
  document.body.dataset.v=view; if(view!=="caixa")document.body.classList.remove("tem-comanda");
  badges(); VIEWS[view]();
}
function badges(){
  const h=BB.agendamentos().filter(a=>a.data===U.hoje()&&["agendado","chegou","atendendo"].includes(a.status)).length;
  const p=pendentes().length, pi=listaPendencias().reduce((s,g)=>s+g.itens.length,0);
  const set=(id,n)=>{$(id).textContent=n||"";$(id).hidden=!n;};
  set("#bdgHoje",h); set("#bdgPend",p); set("#bdgInicio",pi);
  document.title=(pi?"("+pi+") ":"")+C.nome+" · Painel";
}
function topo(t,extra){return `<div class="topo"><h1>${t}</h1><span class="relogio">${U.dataLonga(U.hoje())} · <span id="relogio">${U.hhmm(U.agoraMin())}</span></span>${extra||""}</div>`;}
async function tentar(fn,ok){ try{ const r=await fn(); if(ok)toast(ok); return r; }catch(e){ console.error(e); toast(BB.erroAmigavel(e)); render(); return null; } }

/* =========================================================
   WHATSAPP (botão que abre a conversa com a mensagem pronta)
   ========================================================= */
// link só deste horário: a cliente abre e confirma, remarca ou cancela (sql/026)
function linkConfirmar(a){
  if(!a||!a.linkCodigo||!cfg.avisos().link_confirmacao)return "";
  const u=new URL(linkCliente()); u.searchParams.set("c",a.linkCodigo); return u.href;
}
function msgZap(a,tipo){
  const T=cfg.textos();
  if(tipo==="cancelamento")return BB.preencher(T.msg_cancelamento||"",a,{link:M().app_cliente?linkCliente():""});
  const modelo=tipo==="lembrete"?T.msg_lembrete:T.msg_confirmacao, link=tipo==="lembrete"?linkConfirmar(a):"";
  let t=BB.preencher(modelo,a,{link});
  if(link&&!/\{link\}/.test(modelo))t+="\nConfirme sua presença (ou remarque) por aqui: "+link;   // modelo antigo, sem {link}
  return t;
}
function abrirZap(a,tipo){
  if(!a.telefone){toast("Esse cliente não tem WhatsApp cadastrado.");return;}
  if(tipo==="fiado"){window.open(BB.linkZap(a.telefone,textoFiado(a)),"_blank","noopener");return;}
  window.open(BB.linkZap(a.telefone,msgZap(a,tipo)),"_blank","noopener");
  if(tipo==="cancelamento")return;
  BB.atualizarAgendamento(a.id,tipo==="lembrete"?{lembreteEm:new Date().toISOString()}:{confirmadoEm:new Date().toISOString()}).then(()=>render()).catch(()=>{});
}

/* =========================================================
   INÍCIO: o que precisa de você agora (padrão do painel EF Vendas)
   ========================================================= */
function listaPendencias(){
  const ag=BB.agendamentos(), hj=U.hoje(), am=U.addDias(hj,1), agora=U.agoraMin();
  const g=[];
  if(SN)g.push(SN.pendencias());
  if(M().lembretes){
    const lemb=lembreteLigado();
    g.push({id:"novos",tit:"Novos agendamentos pelo link",dica:"envie a confirmação no WhatsApp",
      itens:ag.filter(a=>a.origem==="app"&&a.status==="agendado"&&!a.confirmadoEm&&!(lemb&&a.data===am)&&(a.data>hj||(a.data===hj&&U.min(a.hora)>=agora-30))).sort(ordem)});
    if(lemb)g.push({id:"lembrete",tit:"Lembretes para amanhã",dica:"um toque e a mensagem sai pronta",
      itens:ag.filter(a=>a.data===am&&a.status==="agendado"&&!a.lembreteEm&&!a.lembreteAuto&&a.telefone).sort(ordem)});
  }
  g.push({id:"baixa",tit:"Horários de hoje sem baixa",dica:"marque se veio ou faltou",
    itens:ag.filter(a=>a.data===hj&&["agendado","chegou"].includes(a.status)&&U.min(a.hora)+a.duracao<agora).sort(ordem)});
  if(M().caixa&&fiados().length) g.push({id:"fiado",tit:"Fiado em aberto · "+U.brl(totalFiado()),dica:"a cliente ainda deve",itens:fiados()});
  if(M().caixa) g.push({id:"cobrar",tit:"Concluídos sem pagamento",dica:"registre no caixa",itens:pendentes().sort(ordem)});
  g.push({id:"cancel",tit:"Cancelados pela cliente",dica:"o horário já voltou para a agenda",
    itens:ag.filter(a=>a.status==="cancelado"&&a.canceladoPeloCliente&&a.data>=hj&&!vistos.has(a.id)).sort(ordem)});
  return g;
}
const ordem=(x,y)=>(x.data+x.hora).localeCompare(y.data+y.hora);
const lembreteLigado=()=>!!(M().lembretes&&cfg.avisos().lembrete);
let vistos=new Set(); try{vistos=new Set(JSON.parse(localStorage.getItem("ef_cancel_vistos")||"[]"))}catch(e){}
function inicio(){
  const ag=BB.agendamentos(), hj=U.hoje();
  const doDia=ag.filter(a=>a.data===hj&&a.status!=="cancelado");
  const fila=doDia.filter(a=>["agendado","chegou","atendendo"].includes(a.status)).sort(ordem);
  const fat=BB.movimentos().filter(m=>m.data===hj&&m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0);
  const prox=fila.find(a=>U.min(a.hora)+a.duracao>=U.agoraMin());
  const grupos=listaPendencias().filter(x=>x.itens.length);
  const previsto=doDia.filter(a=>a.status!=="falta").reduce((s,a)=>s+totalAg(a),0), total=Math.max(previsto,fat), marcados=doDia.filter(a=>a.status!=="falta").length, pelo=doDia.filter(a=>a.status!=="falta"&&a.origem==="app").length;
  let html=`<div class="topo inicio-t"><h1>Hoje<small>${U.dataLonga(hj)}</small></h1><button class="btn prim" id="btnNovoAt" aria-label="Atendimento sem agendamento">${I.mais}<span>Atendimento sem agendamento</span></button></div>`;
  if(!BB.loja.whatsapp)html+=`<div class="alerta">Falta o WhatsApp do salão: sem ele, os botões de WhatsApp somem no app da cliente. Preencha em Configurações › WhatsApp.</div>`;
  html+=htmlCadeiras(doDia)+htmlDica(doDia);
  const assinPend=window.EFAssin?EFAssin.blocoInicio():"";   // assinaturas (painel/assinaturas.js)
  html+=`<div class="abre"><div><h2 class="sec">Precisa de você</h2>`+(grupos.length||assinPend?`<div class="pends">${assinPend}${grupos.map(g=>`<div class="pend-g"><h3>${g.tit} <span class="n">${g.itens.length}</span><small>${g.dica}</small>${g.id==="lembrete"&&g.itens.length>1?`<button class="btn mini zap" data-todos="1">Enviar todos (${g.itens.length})</button>`:""}</h3>
    ${g.itens.slice(0,30).map(a=>itemPend(g.id,a)).join("")}</div>`).join("")}</div>`
    :`<div class="tudo-ok">Tudo em dia por aqui. Quando alguém agendar pelo link, aparece aqui na hora.</div>`)+`</div>
    <div><div class="dinh"><h2 class="sec">Recebido hoje</h2><div class="num" data-conta="i-fat" data-v="${fat}">${U.brl(fat)}</div>
    <div class="tubo"><i style="width:${total?Math.min(100,fat/total*100):0}%"></i></div><p class="muted">${previsto>fat?`A agenda de hoje fecha em ${semCent(previsto)}. `:""}${marcados?`${pelo} de ${marcados} ${marcados===1?"veio":"vieram"} pelo link.`:"Nenhum atendimento marcado ainda."}</p></div>
    ${resumoDia(doDia,cfg.barbeiros())}${window.PainelTrabalhos?PainelTrabalhos.blocoInicio():""}</div></div>`;
  html+=cardAmanha();
  const vem=fila.filter(a=>a.status!=="atendendo");
  html+=`<div class="card fila"><h3>Próximas de hoje</h3>${vem.length?vem.map(a=>`<button class="fl" data-cad="${a.id}"><time>${a.hora}</time><span><b>${esc(a.cliente)}</b>${esc(a.servicoNome)} com ${esc(nomeB(a.barbeiroId).split(" ")[0])}${prodsAg(a).length?", "+esc(txtProds(a)):""}</span><em class="${a.clienteConfirmouEm||a.status==="chegou"?"":"n"}">${a.status==="chegou"?"Chegou":a.clienteConfirmouEm?"Confirmou":NOME_ST[a.status]}</em></button>`).join(""):`<div class="livre">Ninguém na fila agora.</div>`}</div>`;
  $("#main").innerHTML=html;
  ligarAcoes($("#main"));
  if(window.EFAssin)EFAssin.ligarInicio($("#main")); if(window.PainelTrabalhos)PainelTrabalhos.ligarInicio($("#main"));
  $("#btnNovoAt").onclick=()=>modalAtendimento(); ligarCadeiras($("#main"));
  $("#main").querySelectorAll("[data-cad]").forEach(b=>b.onclick=()=>{ if(b.dataset.cad)return fichaAt(b.dataset.cad); view="agenda";modoAgenda="dia";dia=U.hoje();render();window.scrollTo(0,0); });
  $("#main").querySelectorAll("[data-todos]").forEach(b=>b.onclick=()=>filaLembretes());
  const va=$("#btnVerAmanha"); if(va)va.onclick=()=>{view="agenda";modoAgenda="dia";dia=U.addDias(U.hoje(),1);render();window.scrollTo(0,0);};
  $("#main").querySelectorAll("[data-visto]").forEach(b=>b.onclick=()=>{vistos.add(b.dataset.visto);try{localStorage.setItem("ef_cancel_vistos",JSON.stringify([...vistos].slice(-200)))}catch(e){}render();});
}
const nomeB=id=>(BB.barbeiro(id)||{}).nome||"";
const emTempo=m=>m<60?`${m}<small>min</small>`:`${Math.floor(m/60)}<small>h</small>${m%60?U.pad(m%60):""}`;
// pausa da química acontecendo agora ou a próxima de hoje: a profissional fica livre enquanto o produto age
function pausasDe(a){ const s=BB.trechosDe(BB.servico(a.servicoId),U.min(a.hora),a.duracao||30); return s.slice(1).map((g,k)=>[s[k][1],g[0]]); }
/* quem está sendo atendida agora: a foto da profissional e o tempo que falta */
function htmlCadeiras(doDia){
  const hj=U.hoje(), ag=U.agoraMin(), bs=cfg.barbeiros(); if(!bs.length)return "";
  return `<div class="tira" style="--n:${bs.length}">${bs.map((b,i)=>{
    const l=doDia.filter(a=>a.barbeiroId===b.id).sort(ordem), at=l.find(a=>a.status==="atendendo"), n=l.find(a=>a.status==="chegou")||l.find(a=>a.status==="agendado"&&U.min(a.hora)+a.duracao>ag), trab=BB.barbeiroTrabalha(b,hj)&&BB.horarioDoDia(hj).aberto;
    const pa=at&&pausasDe(at).find(p=>ag>=p[0]&&ag<p[1]), fim=trab&&U.min(BB.horarioDoDia(hj).fecha)<=ag, nome=esc(b.nome.split(" ")[0]);
    let gr, tit, txt;
    if(at){ const falta=(pa?pa[1]:U.min(at.hora)+at.duracao)-ag; gr=falta>=0?emTempo(falta):"+"+emTempo(-falta); tit=esc(at.cliente.split(" ")[0]); txt=pa?`Cor agindo, ${nome} livre`:falta<0?`Passou do horário, ${nome}`:`${esc(at.servicoNome)}, ${nome}`; }
    else if(n){ const em=U.min(n.hora)-ag; gr=n.status==="chegou"?`<i>Já chegou</i>`:em>0?emTempo(em):`<i>Era ${n.hora}</i>`; tit=esc(n.cliente.split(" ")[0]); txt=`${n.status==="chegou"?"Esperando":em>0?"Chega às "+n.hora:"Sem baixa"}, ${nome}`; }
    else { gr=`<i>${!trab?"Folga":fim?"Encerrado":"Livre"}</i>`; tit=nome; txt=trab&&!fim?"Sem próximas hoje":trab?"Até amanhã":"Não trabalha hoje"; }
    const src=b.foto?BB.urlArq(b.foto):window.PainelTrabalhos&&PainelTrabalhos.fotoDe(i)||BB.fotoCasa(BB.FOTOS[i%BB.FOTOS.length][0]);
    return `<button class="tq ${/<small>h/.test(gr)?"hh":""} ${at?"on":""} ${pa?"pausa":""} ${trab?"":"fg"}" data-cad="${esc(at?at.id:n?n.id:"")}"><span class="fq"><img src="${esc(src)}" alt=""><b>${gr}</b></span><strong>${tit}</strong><small>${txt}</small></button>`;}).join("")}</div>`;
}
// a pausa da química vira horário vendável: mostra a próxima de hoje em que ainda cabe um serviço
function htmlDica(doDia){
  const ag=U.agoraMin(); let m=null;
  doDia.filter(a=>["agendado","chegou","atendendo"].includes(a.status)).forEach(a=>pausasDe(a).forEach(([i,f])=>{
    const passo=C.intervaloMin||30, de=Math.max(i,Math.ceil((ag+1)/5)*5), livre=doDia.some(x=>x.id!==a.id&&x.barbeiroId===a.barbeiroId&&!["falta","cancelado"].includes(x.status)&&U.min(x.hora)<f&&U.min(x.hora)+x.duracao>de);
    if(livre||f-de<passo||(m&&m.de<=de))return;
    const s=cfg.servicos().filter(x=>x.duracao<=f-de&&BB.fazServico(BB.barbeiro(a.barbeiroId),x.id)).sort((x,y)=>y.duracao-x.duracao)[0]; if(s)m={a,de,f,s};
  }));
  if(!m)return "";
  return `<div class="dica"><b class="hr">${U.hhmm(m.de)}</b><p><b>${esc(nomeB(m.a.barbeiroId).split(" ")[0])} fica livre por ${m.f-m.de} min</b> enquanto o produto age no cabelo de ${esc(m.a.cliente.split(" ")[0])}. Cabe: ${esc(m.s.nome.toLowerCase())}.</p><button class="btn ok" data-vaga="${esc(m.a.barbeiroId)}|${U.hhmm(m.de)}|${U.hoje()}|${esc(m.s.id)}">Encaixar</button></div>`;
}

/* resumo do dia: quantos clientes, a linha do expediente e os horários livres.
   Um barbeiro só: ocupa o resto do cartão da cadeira. Dois ou mais: um cartão da loja inteira, com uma linha por barbeiro. */
function vagas(bs){   // próximas vagas, pelo serviço mais curto de cada um; sem vaga hoje, procura nos próximos 7 dias
  const curto=b=>cfg.servicos().filter(x=>BB.fazServico(b,x.id)).sort((x,y)=>x.duracao-y.duracao)[0];
  for(let k=0;k<8;k++){
    const data=U.addDias(U.hoje(),k), m={};
    bs.forEach(b=>{const sv=curto(b); if(sv)BB.horariosLivres(data,sv.id,b.id).forEach(x=>{(m[x.hora]=m[x.hora]||[]).push(b);});});
    const hs=Object.keys(m).sort(); if(hs.length)return{k,data,hs:hs.map(h=>[h,m[h]])};
  }
  return null;
}
function linhaDia(b,l,h){   // expediente em escala: feitos claros, marcados cheios, pausa listrada e o agora
  const abre=U.min(h.abre), fecha=U.min(h.fecha), pI=U.min(h.pausaIni), pF=U.min(h.pausaFim), ag=U.agoraMin();
  const pc=x=>(Math.max(abre,Math.min(fecha,x))-abre)/(fecha-abre)*100, em=(i,f)=>`left:${pc(i).toFixed(2)}%;width:${(pc(f)-pc(i)).toFixed(2)}%`;
  const fora=!BB.barbeiroTrabalha(b,U.hoje());
  return `<div class="rg ${fora?"fg":""}" aria-hidden="true">${pI!=null&&pF>pI?`<i class="ps" style="${em(pI,pF)}"></i>`:""}${l.filter(a=>a.barbeiroId===b.id&&a.status!=="falta").map(a=>{const i=U.min(a.hora), cls=a.status==="concluido"?"ft":a.status==="atendendo"?"at":"mk", segs=BB.trechosDe(BB.servico(a.servicoId),i,a.duracao||30);
  // trechos de trabalho em cor cheia; a pausa livre entre eles fica listrada (sql/053)
  return segs.map((g,k)=>`<i class="${cls}" style="${em(g[0],g[1])}"></i>`+(k<segs.length-1?`<i class="pl" title="Pausa livre: profissional livre" style="${em(g[1],segs[k+1][0])};"></i>`:"")).join("");}).join("")}${ag>abre&&ag<fecha?`<b style="left:${pc(ag).toFixed(2)}%"></b>`:""}</div>`;
}
function resumoDia(doDia,bs){
  const hj=U.hoje(), h=BB.horarioDoDia(hj), so=bs.length===1, l=doDia.filter(a=>bs.some(b=>b.id===a.barbeiroId)), q=(...x)=>l.filter(a=>x.includes(a.status)).length;
  const ok=q("concluido"), na=q("atendendo"), vem=q("agendado","chegou"), falta=q("falta"), n=ok+na+vem, v=vagas(bs);
  const det=n||falta?[ok&&`${ok} ${ok===1?"atendido":"atendidos"}`,na&&`${na} em atendimento`,vem&&`${vem} por vir`,falta&&`${falta} ${falta===1?"faltou":"faltaram"}`].filter(Boolean).join(", "):"Ninguém marcado ainda";
  let horas="",linhas="";
  if(h.aberto){
    const abre=U.min(h.abre), fecha=U.min(h.fecha), passo=fecha-abre>480?120:60;
    for(let t=Math.ceil(abre/60)*60;t<=fecha;t+=passo)horas+=`<span style="left:${((t-abre)/(fecha-abre)*100).toFixed(2)}%">${Math.floor(t/60)}h</span>`;
    linhas=`<div class="rd-l">${bs.map(b=>`<div>${so?"":`<span>${esc(b.nome)}</span>`}${linhaDia(b,l,h)}</div>`).join("")}<div class="rd-h" aria-hidden="true">${so?"":"<span></span>"}<div>${horas}</div></div></div>`;
  }
  const cabe=8, sobra=v?v.hs.length-cabe:0, quando=!v?"":v.k===0?"Horários livres":v.k===1?"Livres amanhã":"Livres em "+U.dataCurta(v.data);
  return `<div class="rd ${so?"so":"card"}">
    <div class="rd-n"><b data-conta="i-cli" data-v="${n}" data-fmt="n">${n}</b><span>${n===1?"cliente hoje":"clientes hoje"}<small>${det}</small></span></div>${linhas}
    ${v?`<div class="rd-v"><p><b>${quando}</b>${window.PainelExtra&&VIEWS.divulgacao?`<button data-divulgar="1">Divulgar</button>`:""}</p><div>${v.hs.slice(0,sobra>0?cabe-1:cabe).map(([x,q])=>`<button data-vaga="${esc(q[0].id)}|${x}|${v.data}" aria-label="Marcar às ${x}, ${esc(q.map(b=>b.nome).join(", "))}">${x}${so?"":`<small>${q.length>1?q.length+" livres":esc(q[0].nome)}</small>`}</button>`).join("")}${sobra>0?`<button class="ma" data-veragenda="${v.data}">mais ${sobra+1}</button>`:""}</div></div>`:`<p class="rd-0">Sem horário livre nos próximos dias.</p>`}</div>`;
}
function ligarCadeiras(m){
  const vai=d=>{view="agenda";modoAgenda="dia";dia=d;render();window.scrollTo(0,0);};
  m.querySelectorAll("[data-vaga]").forEach(b=>b.onclick=()=>{const [barbeiroId,hora,data,servicoId]=b.dataset.vaga.split("|");modalAtendimento({barbeiroId,hora,data,servicoId});});
  m.querySelectorAll("[data-veragenda]").forEach(b=>b.onclick=()=>vai(b.dataset.veragenda));
  m.querySelectorAll("[data-divulgar]").forEach(b=>b.onclick=()=>{const n=document.querySelector('aside .nav[data-v="divulgacao"]');if(n)n.click();});
}

/* ---------- AMANHÃ: todos os horários do dia seguinte e quem já confirmou ---------- */
function sitConf(a){
  if(a.status==="cancelado")return["cancelou",a.canceladoPeloCliente?"Cancelou":"Cancelado"];
  if(a.status!=="agendado")return["ok",NOME_ST[a.status]];
  if(a.clienteConfirmouEm)return["confirmou","✓ Confirmou"];
  if(a.lembreteEm)return["aguarda",a.lembreteAuto?"Lembrete no celular enviado":"Lembrete enviado · aguardando"];
  if(a.lembreteAuto)return["aguarda","Lembrete automático"];
  if(!a.telefone)return["semfone","Sem WhatsApp"];
  return["pendente","Lembrete não enviado"];
}
function cardAmanha(){
  if(!lembreteLigado())return "";
  const am=U.addDias(U.hoje(),1);
  const l=BB.agendamentos().filter(a=>a.data===am&&a.status!=="falta").sort(ordem);
  const ativos=l.filter(a=>a.status==="agendado");
  const conf=ativos.filter(a=>a.clienteConfirmouEm).length, agu=ativos.filter(a=>!a.clienteConfirmouEm&&a.lembreteEm).length,
    falta=ativos.filter(a=>!a.lembreteEm&&!a.lembreteAuto&&a.telefone).length, canc=l.filter(a=>a.status==="cancelado").length;
  let h=`<div class="card amanha" id="cardAmanha"><div class="am-topo"><h3>Amanhã <span class="muted">· ${U.dataLonga(am)}</span></h3>
    <div class="am-bts">${falta?`<button class="btn mini zap" data-todos="1">Enviar lembretes (${falta})</button>`:""}<button class="btn mini" id="btnVerAmanha">Ver na agenda</button></div></div>`;
  if(!l.length)return h+`<div class="livre">Nenhum horário marcado para amanhã.</div></div>`;
  h+=`<div class="am-res"><span class="cf confirmou">${conf} confirmaram</span><span class="cf aguarda">${agu} aguardando</span><span class="cf pendente">${falta} sem lembrete</span>${canc?`<span class="cf cancelou">${canc} cancelaram</span>`:""}</div>`;
  h+=`<div class="am-lista">${l.map(a=>{const [k,t]=sitConf(a);
    const bt=a.status==="agendado"&&a.telefone&&!(a.lembreteAuto&&!a.lembreteEm)?`<button class="btn mini ${a.lembreteEm?"ghost":"zap"}" data-zap="lembrete" data-id="${a.id}">${a.lembreteEm?"Reenviar":"Enviar"}</button>`:"";
    return `<div class="am-i ${destaque.has(a.id)?"novo":""}"><b class="h">${a.hora}</b><div class="txt"><b>${esc(a.cliente)}</b><div>${esc(a.servicoNome)} · ${esc(nomeB(a.barbeiroId))}</div></div><span class="cf ${k}">${esc(t)}</span>${bt}</div>`;}).join("")}</div>`;
  return h+`</div>`;
}
// "Enviar todos": um cliente por vez, mensagem editável, um toque abre o WhatsApp e já prepara o próximo
function filaLembretes(){
  const am=U.addDias(U.hoje(),1);
  const fila=BB.agendamentos().filter(a=>a.data===am&&a.status==="agendado"&&!a.lembreteEm&&!a.lembreteAuto&&a.telefone).sort(ordem).map(a=>a.id);
  if(!fila.length){toast("Todos os lembretes de amanhã já foram enviados.");return;}
  let i=0, enviados=0;
  const passo=()=>{
    if(i>=fila.length){fecharModal();toast(enviados?`Pronto: ${enviados} lembrete(s) enviado(s).`:"Fila encerrada.");render();return;}
    const a=BB.agendamentos().find(x=>x.id===fila[i]);
    if(!a||a.status!=="agendado"||!a.telefone){i++;passo();return;}
    modal(`<h2>Enviar lembretes <span class="muted" style="font-size:14px;font-weight:500">${i+1} de ${fila.length}</span></h2>
      <div class="fila-bar"><i style="width:${Math.round(i/fila.length*100)}%"></i></div>
      <div class="fila-cli"><div class="av">${esc(ini(a.cliente))}</div><div><b>${esc(a.cliente)}</b><div class="muted" style="font-size:14.5px">${a.hora} · ${esc(a.servicoNome)} · ${esc(nomeB(a.barbeiroId))} · ${esc(a.telefone)}</div></div></div>
      <label for="fMsg">Mensagem (pode mudar antes de abrir)</label><textarea id="fMsg" rows="6" maxlength="900">${esc(msgZap(a,"lembrete"))}</textarea>
      <p class="muted" style="font-size:14.5px;margin:8px 0 0">Toque em Abrir WhatsApp, aperte enviar lá e volte para esta tela: a próxima cliente já fica pronta.</p>
      <div class="fim"><button class="btn ghost" data-fechar>Parar</button><button class="btn" id="fPular">Pular</button><button class="btn zap" id="fAbrir">Abrir WhatsApp</button></div>`,()=>{
        $("#fAbrir").onclick=()=>{
          window.open(BB.linkZap(a.telefone,$("#fMsg").value),"_blank","noopener");
          BB.atualizarAgendamento(a.id,{lembreteEm:new Date().toISOString()}).catch(e=>console.error(e));
          enviados++; i++; setTimeout(passo,300);
        };
        $("#fPular").onclick=()=>{i++;passo();};
      });
  };
  passo();
}
function itemPend(g,a){
  if(g==="fiado")return `<div class="pend-i" data-k="p-fiado-${a.id}"><div class="av">${esc(ini(a.cliente))}</div><div class="txt"><b>${esc(a.cliente)}</b><div>Atendimento de ${U.dataCurta(a.data)} · ${esc(a.servicoNome)} · há ${diasDe(a.data)} ${diasDe(a.data)===1?"dia":"dias"}</div></div><div class="acts"><b>${U.brl(restaAg(a))}</b>${a.telefone?`<button class="btn mini zap" data-zap="fiado" data-id="${a.id}">Cobrar no WhatsApp</button>`:""}<button class="btn mini prim" data-acao="recebido" data-id="${a.id}">Recebido</button></div></div>`;
  const quando=(a.data===U.hoje()?"Hoje":U.dataLonga(a.data))+" às "+a.hora;
  let acts="";
  if(g==="novos")acts=`<button class="btn mini zap" data-zap="confirmacao" data-id="${a.id}">Enviar confirmação</button><button class="btn mini ghost" data-acao="dispensar" data-id="${a.id}">Já avisei</button>`;
  if(g==="lembrete")acts=`<button class="btn mini zap" data-zap="lembrete" data-id="${a.id}">Enviar lembrete</button><button class="btn mini ghost" data-acao="semlembrete" data-id="${a.id}">Pular</button>`;
  if(g==="baixa")acts=`<button class="btn mini ok" data-acao="concluido" data-id="${a.id}">Atendido</button><button class="btn mini bad" data-acao="falta" data-id="${a.id}">Faltou</button>`;
  if(g==="cobrar")acts=`<button class="btn mini prim" data-acao="cobrar" data-id="${a.id}">Cobrar ${U.brl(restaAg(a))}</button>`;
  if(g==="sinal"&&SN)acts=SN.acoes(a);
  if(g==="cancel")acts=`${a.telefone?`<a class="btn mini" target="_blank" rel="noopener" href="${esc(BB.linkZap(a.telefone,"Olá, "+a.cliente.split(" ")[0]+"! Vimos que você cancelou seu horário na "+C.nome+". Quer remarcar?"))}">Oferecer outro horário</a>`:""}<button class="btn mini ghost" data-visto="${a.id}">Ok</button>`;
  return `<div class="pend-i ${destaque.has(a.id)?"novo":""}"><div class="av">${esc(ini(a.cliente))}</div><div class="txt"><b>${esc(a.cliente)}</b><div>${quando} · ${esc(a.servicoNome)} · ${esc(nomeB(a.barbeiroId))}${a.telefone?" · "+esc(a.telefone):""}</div>${prodsAg(a).length?`<div>Separar: ${esc(txtProds(a))}</div>`:""}${g==="sinal"&&SN?SN.infoSinal(a):""}</div><div class="acts">${acts}</div></div>`;
}
function ligarAcoes(raiz){
  raiz.querySelectorAll("[data-acao]").forEach(b=>b.onclick=()=>acao(b.dataset.id,b.dataset.acao));
  raiz.querySelectorAll("[data-zap]").forEach(b=>b.onclick=()=>{const a=BB.agendamentos().find(x=>x.id===b.dataset.id);if(a)abrirZap(a,b.dataset.zap);});
  if(SN)SN.ligar(raiz);
}

/* =========================================================
   AGENDA
   ========================================================= */
function agenda(){
  const ag=BB.agendamentos(), hj=ag.filter(a=>a.data===dia);
  const ativos=hj.filter(a=>a.status!=="cancelado");
  const fat=BB.movimentos().filter(m=>m.data===dia&&m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0);
  const h=BB.horarioDoDia(dia);
  const prev=ativos.filter(a=>a.status!=="falta").reduce((s,a)=>s+totalAg(a),0), nA=ativos.filter(a=>a.status!=="falta").length, nC=hj.filter(a=>a.status==="concluido").length, ehHoje=dia===U.hoje();
  const nomeDia=ehHoje?"Hoje":dia===U.addDias(U.hoje(),1)?"Amanhã":U.DIAS[U.parse(dia).getDay()];
  let html=`<div class="topo ag-t"><h1>${modoAgenda==="31"?"Agenda":nomeDia}</h1>${modoAgenda==="dia"&&!ehHoje?`<button class="btn" id="btnHoje">Hoje</button>`:""}<button class="btn prim" id="btnNovoAt" aria-label="Atendimento sem agendamento">${I.mais}<span>Atendimento sem agendamento</span></button></div>`;
  html+=`<div class="barra ag-b"><div class="seg"><button data-modo="dia" class="${modoAgenda==="dia"?"on":""}">Dia</button><button data-modo="31" class="${modoAgenda==="31"?"on":""}">31 dias</button></div>`;
  if(modoAgenda==="dia") html+=`<div class="data-nav"><button data-mv="-1" aria-label="Dia anterior">${I.esq}</button><label class="dt">${U.DIAS_C[U.parse(dia).getDay()]}, ${U.dataCurta(dia)}<input type="date" id="inDia" value="${dia}" aria-label="Escolher a data"></label><button data-mv="1" aria-label="Próximo dia">${I.dir}</button></div>
`;
  html+=`</div>`;
  if(modoAgenda==="dia") html+=`<div class="ag-res"><p class="muted">${h.aberto?"":`<b class="neg">${esc(h.motivo)}.</b> `}${nA?`${nA} ${nA===1?"atendimento":"atendimentos"}, ${nC} ${nC===1?"concluído":"concluídos"}. ${fat?semCent(fat)+" recebidos de "+semCent(Math.max(prev,fat)):"Previsto "+semCent(prev)}.`:h.aberto?"Nenhum horário marcado neste dia.":""}${h.especial?" "+esc(h.especial)+".":""} <button class="lk" id="btnProx">Ver a próxima data marcada</button></p>${nA?`<div class="tubo"><i style="width:${Math.max(prev,fat)?Math.min(100,fat/Math.max(prev,fat)*100):0}%"></i></div>`:""}</div>`;
  if(modoAgenda==="31"){
    const bs=cfg.barbeiros(), linhas=[];
    for(let i=0;i<31;i++){const d=U.addDias(U.hoje(),i);const l=ag.filter(a=>a.data===d&&a.status!=="cancelado");const hd=BB.horarioDoDia(d);
      linhas.push(`<tr class="click" data-dia="${d}"><td>${U.dataCurta(d)}</td><td>${U.DIAS[U.parse(d).getDay()]}</td><td>${hd.aberto?esc(hd.abre)+"–"+esc(hd.fecha):`<span class="neg">${esc(hd.motivo)}</span>`}</td>
      <td class="num">${l.length}</td>${bs.map(b=>`<td class="num">${l.filter(a=>a.barbeiroId===b.id).length||"–"}</td>`).join("")}<td class="num">${U.brl(l.reduce((s,a)=>s+a.preco,0))}</td></tr>`);}
    html+=`<div class="card scroll-x"><table class="t tl t-31"><thead><tr><th>Data</th><th>Dia</th><th>Expediente</th><th class="num">Agendados</th>${bs.map(b=>`<th class="num">${esc(b.nome)}</th>`).join("")}<th class="num">Previsto</th></tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
  } else {
    html+=htmlRegua(hj,h);
  }
  $("#main").innerHTML=html;
  const m=$("#main");
  m.querySelectorAll("[data-modo]").forEach(b=>b.onclick=()=>{modoAgenda=b.dataset.modo;agenda();});
  m.querySelectorAll("[data-mv]").forEach(b=>b.onclick=()=>{dia=U.addDias(dia,+b.dataset.mv);agenda();});
  m.querySelectorAll("[data-dia]").forEach(r=>r.onclick=()=>{dia=r.dataset.dia;modoAgenda="dia";agenda();});
  const inD=$("#inDia"); if(inD)inD.onchange=()=>{if(inD.value){dia=inD.value;agenda();}};
  const bh=$("#btnHoje"); if(bh)bh.onclick=()=>{dia=U.hoje();agenda();};
  const bp=$("#btnProx"); if(bp)bp.onclick=()=>{const d=ag.filter(a=>a.data>dia&&a.status==="agendado").map(a=>a.data).sort()[0];if(d){dia=d;agenda();}else toast("Nenhum agendamento depois desta data.");};
  $("#btnNovoAt").onclick=()=>modalAtendimento();
  ligarAcoes(m);
  m.querySelectorAll("[data-ab]").forEach(b=>b.onclick=()=>fichaAt(b.dataset.ab));
  m.querySelectorAll("[data-vago]").forEach(b=>b.onclick=()=>{const [bb,hr]=b.dataset.vago.split("|");modalAtendimento({barbeiroId:bb,hora:hr});});
  const rs=m.querySelector(".rg-s"); if(rs){ rs.scrollLeft=reguaX; const h=m.querySelector(".rg-h"), par=()=>{reguaX=rs.scrollLeft;h.scrollLeft=reguaX;}; par(); rs.addEventListener("scroll",par,{passive:true}); }   // com muitas cadeiras, os nomes andam junto
  const rg=m.querySelector(".regua"), chave=dia+"|"+modoAgenda;
  if(rg&&reguaVista!==chave){ reguaVista=chave;   // ao abrir o dia de hoje, a tela já desce até a hora de agora
    const ag=rg.querySelector(".agora"); if(ag)requestAnimationFrame(()=>window.scrollTo(0,Math.max(0,ag.getBoundingClientRect().top+scrollY-innerHeight*.36))); }
}
let reguaVista="", reguaX=0;
/* A régua do dia: uma coluna por cadeira, a altura é a duração, a linha acesa é a hora de agora. */
const PX=2.3;   // pixels por minuto
function htmlRegua(hj,h){
  const ids=new Set(cfg.barbeiros().map(b=>b.id)); hj.forEach(a=>ids.add(a.barbeiroId));
  const bs=[...ids].map(id=>BB.barbeiro(id)||{id,nome:"(removido)",dias:[]});
  const NAO=["cancelado","falta"], blocos=hj.filter(a=>!NAO.includes(a.status)), fora=hj.filter(a=>NAO.includes(a.status)).sort(ordem);
  const fim=a=>U.min(a.hora)+(a.duracao||30), ag=U.agoraMin(), ehHoje=dia===U.hoje();
  let html="";
  if(h.aberto||blocos.length){
    const de=Math.floor(Math.min(h.aberto?U.min(h.abre):1440,...blocos.map(a=>U.min(a.hora)))/60)*60, ate=Math.ceil(Math.max(h.aberto?U.min(h.fecha):0,...blocos.map(fim))/30)*30;
    const y=m=>Math.round((m-de)*PX), horas=[]; for(let t=de;t<=ate;t+=60)horas.push(t);
    const pI=h.aberto&&h.pausaIni?U.min(h.pausaIni):null, pF=h.aberto&&h.pausaFim?U.min(h.pausaFim):null, passo=C.intervaloMin||30, vivo=ehHoje&&ag>=de&&ag<=ate;
    html+=`<div class="regua ${bs.length>3?"larga":""}" style="--n:${bs.length};--alt:${y(ate)}px"><div class="rg-h"><span></span>${bs.map(b=>{const n=blocos.filter(a=>a.barbeiroId===b.id).length, on=ehHoje&&blocos.some(a=>a.barbeiroId===b.id&&a.status==="atendendo");
        return `<div class="${on?"on":""}"><b>${esc(b.nome.split(" ")[0])}<span class="sbn">${esc(b.nome.split(" ").slice(1).join(" "))}</span></b><small>${BB.barbeiroTrabalha(b,dia)?(n?n+(n===1?" cliente":" clientes"):"livre"):n?n+" fora da escala":"folga"}</small></div>`;}).join("")}</div>
      <div class="rg-s"><div class="rg-c"><div class="rg-r">${horas.map(t=>`<time style="top:${y(t)}px">${U.hhmm(t).slice(0,2)}</time>`).join("")}${vivo?`<span class="ag-h" style="top:${y(ag)}px">${U.hhmm(ag)}</span>`:""}</div>${horas.map(t=>`<i class="ln" style="top:${y(t)}px"></i>`).join("")}
      ${bs.map(b=>{
        const l=blocos.filter(a=>a.barbeiroId===b.id).sort(ordem), trab=h.aberto&&BB.barbeiroTrabalha(b,dia);
        const ini=trab?Math.max(U.min(h.abre),U.min(b.inicio)||0):ate, sai=trab?Math.min(U.min(h.fecha),U.min(b.fim)||1440):ate;
        let vagos=""; if(trab&&dia>=U.hoje())for(let t=ini;t+passo<=sai;t+=passo){ if(ehHoje&&t+passo/2<ag)continue; if(pI!=null&&pF!=null&&t<pF&&t+passo>pI)continue; if(l.some(a=>BB.trechosDe(BB.servico(a.servicoId),U.min(a.hora),a.duracao||30).some(([i,f])=>t<f&&t+passo>i)))continue;
          vagos+=`<button class="vago" data-vago="${esc(b.id)}|${U.hhmm(t)}" style="top:${y(t)}px;height:${passo*PX}px" aria-label="Encaixar às ${U.hhmm(t)} com ${esc(b.nome)}">${I.mais}</button>`; }
        const sombra=(a,z,t)=>z>a?`<i class="sm" style="top:${y(a)}px;height:${y(z)-y(a)}px">${t||""}</i>`:"";
        return `<div class="rg-b">${trab?sombra(de,ini)+sombra(sai,ate)+(pI!=null&&pF!=null?sombra(pI,pF,"intervalo"):""):sombra(de,ate)}${l.map(a=>blocoAt(a,y,fim,ag,ehHoje)).join("")}${vagos}</div>`;
      }).join("")}
      ${vivo?`<div class="agora" style="top:${y(ag)}px"></div>`:""}</div></div></div>`;
  } else html+=`<div class="tudo-ok">${esc(h.motivo||"Fechado")}. Nada marcado neste dia.</div>`;
  if(fora.length)html+=`<h2 class="sec">Faltas e cancelados</h2><div class="fora">${fora.map(cardAt).join("")}</div>`;
  return html;
}
// nos blocos curtos o sobrenome vira inicial, para caber sem cortar
const nomeCurto=n=>{const p=String(n||"").trim().split(/\s+/);return p.length<2?esc(n):`${esc(p[0])}<s> ${esc(p.slice(1).join(" "))}</s><q> ${esc(p[p.length-1][0])}.</q>`;};
function blocoAt(a,y,fim,ag,ehHoje){
  // com pausa de química, o bloco vira dois e o miolo listrado fica livre para outra cliente
  const i=U.min(a.hora), segs=BB.trechosDe(BB.servico(a.servicoId),i,a.duracao||30), f1=segs[0][1], alt=y(f1)-y(i)-3, feito=a.status==="atendendo"&&ehHoje?Math.max(0,Math.min(100,(ag-i)/(f1-i)*100)):0;
  const resto=segs.slice(1).map((g,k)=>`<button class="pausa" data-vago="${esc(a.barbeiroId)}|${U.hhmm(ehHoje&&ag>segs[k][1]?Math.ceil(ag/5)*5:segs[k][1])}" ${a.data<U.hoje()||(ehHoje&&ag>=g[0])?"disabled":""} style="top:${y(segs[k][1])}px;height:${y(g[0])-y(segs[k][1])}px" aria-label="Produto agindo: encaixar outra cliente às ${U.hhmm(segs[k][1])}"><span>Agindo</span></button><button class="bl p volta ${a.status}" data-ab="${a.id}" style="top:${y(g[0])+1}px;height:${Math.max(22,y(g[1])-y(g[0])-3)}px;--p:0%" aria-label="${esc(a.cliente)}, finalização às ${U.hhmm(g[0])}"><b>${esc(a.cliente.split(" ")[0])}<s>, finalizar</s></b></button>`).join("");
  const devendo=a.status==="concluido"&&!a.pago&&M().caixa&&!(a.assinaturaId&&restaAg(a)===0), atras=ehHoje&&["agendado","chegou"].includes(a.status)&&fim(a)<ag;
  const sinal=a.status==="agendado"?(a.clienteConfirmouEm?`<em class="ok" title="Confirmou">${I.v}</em>`:`<em title="Ainda não confirmou"></em>`):a.status==="chegou"?`<em class="ch">chegou</em>`:"";
  const rot=atras?"sem baixa":devendo?(a.fiadoEm?"fiado":"a cobrar"):a.status==="aguardando_sinal"?"aguarda sinal":"";
  return `<button class="bl ${a.status} ${alt<34?"p":alt<60?"m":alt<84?"c":""} ${devendo?"dv":""} ${atras?"atr":""} ${destaque.has(a.id)?"novo":""}" data-ab="${a.id}" data-k="at-${a.id}" style="top:${y(i)+1}px;height:${Math.max(24,alt)}px;--p:${feito}%"
    aria-label="${a.hora}, ${esc(a.cliente)}, ${esc(a.servicoNome)}, ${NOME_ST[a.status]}"><span class="h">${a.hora}</span><b>${alt<84?nomeCurto(a.cliente):esc(a.cliente)}</b><small>${esc(a.servicoNome)}${prodsAg(a).length?" + produto":""}</small>${rot?`<u>${rot}</u>`:sinal}</button>${resto}`;
}
// toque num horário: a ficha dele sobe com tudo o que dá para fazer
function fichaAt(id){
  const a=BB.agendamentos().find(x=>x.id===id); if(!a)return;
  modal(`<div class="ficha-at"><p class="muted">${a.data===U.hoje()?"Hoje":U.dataLonga(a.data)}, com ${esc(nomeB(a.barbeiroId))}</p>${cardAt(a)}<button class="btn ghost" data-fechar>Fechar</button></div>`,()=>{
    const m=$("#modal");
    m.querySelectorAll("[data-acao],[data-zap]").forEach(b=>b.addEventListener("click",()=>fecharModal(),true));   // fecha a ficha antes de agir
    ligarAcoes(m);
  });
}
function cardAt(a){
  const pago=a.pago?`<span class="origem">✓ pago${a.forma?" · "+FORMAS[a.forma]:""}</span>`:"";
  let ac="";
  if(a.status==="agendado")ac=`<button class="btn mini" data-acao="chegou" data-id="${a.id}">Chegou</button><button class="btn mini" data-acao="atendendo" data-id="${a.id}">Iniciar</button><button class="btn mini bad" data-acao="falta" data-id="${a.id}">Falta</button>`;
  else if(a.status==="chegou")ac=`<button class="btn mini prim" data-acao="atendendo" data-id="${a.id}">Iniciar</button><button class="btn mini bad" data-acao="falta" data-id="${a.id}">Falta</button>`;
  else if(a.status==="atendendo")ac=`<button class="btn mini ok" data-acao="concluido" data-id="${a.id}">${M().caixa?"Concluir e cobrar":"Concluir"}</button>`;
  else if(a.status==="concluido"&&!a.pago&&M().caixa)ac=`<button class="btn mini prim" data-acao="cobrar" data-id="${a.id}">Cobrar ${U.brl(restaAg(a))}</button>`+(a.fiadoEm?`<button class="btn mini" data-acao="recebido" data-id="${a.id}">Recebido</button>`:`<button class="btn mini" data-acao="fiado" data-id="${a.id}">Fiado</button>`);
  else if(a.status==="aguardando_sinal"&&SN)ac=SN.acoes(a);
  else if(a.status==="cancelado"&&SN&&SN.acoes(a))ac=SN.acoes(a);
  else if(a.status==="falta"||a.status==="cancelado")ac=`<button class="btn mini ghost" data-acao="agendado" data-id="${a.id}">Desfazer</button>`;
  // WhatsApp da própria loja: cada botão abre a conversa com a mensagem pronta (nada é enviado sozinho)
  if(a.telefone&&a.status==="agendado"&&M().lembretes)ac+=`<button class="btn mini zap" data-zap="confirmacao" data-id="${a.id}" title="Abre o WhatsApp com a confirmação pronta">Confirmar${a.confirmadoEm?" ✓":""}</button><button class="btn mini zap" data-zap="lembrete" data-id="${a.id}" title="Abre o WhatsApp com o lembrete pronto">Lembrete${a.lembreteEm?" ✓":""}</button>`;
  if(a.status==="agendado")ac+=`<button class="btn mini ghost" data-acao="cancelar" data-id="${a.id}" title="Cancela o horário e abre o WhatsApp com o aviso pronto">Cancelar</button>`;
  if(a.telefone&&a.status==="cancelado"&&!a.canceladoPeloCliente)ac+=`<button class="btn mini zap" data-zap="cancelamento" data-id="${a.id}" title="Abre o WhatsApp com o aviso de cancelamento pronto">Avisar cancelamento</button>`;
  return `<div class="at ${a.status} ${destaque.has(a.id)?"novo":""}" data-k="at-${a.id}"><div class="l1"><span class="h">${a.hora}</span><span class="st ${a.status}">${NOME_ST[a.status]}${a.canceladoPeloCliente&&a.status==="cancelado"?" pela cliente":""}</span></div>
    <div class="cli">${esc(a.cliente)}</div><div class="sv">${esc(a.servicoNome)} · ${a.assinaturaId?"no plano":U.brl(a.preco)}</div>
    ${prodsAg(a).length?`<div class="sv prods-ag">Levar: ${esc(txtProds(a))} · ${U.brl(totalAg(a)-a.preco)}</div>`:""}
    <div class="origem">${a.origem==="app"?"Agendado pelo link":"Balcão"}${a.telefone?" · "+esc(a.telefone):""} ${pago}</div>
    ${SN?SN.infoSinal(a):""}
    ${a.status==="agendado"&&a.data>=U.hoje()&&M().lembretes&&(a.clienteConfirmouEm||a.lembreteEm)?`<div class="conf-l"><span class="cf ${sitConf(a)[0]}">${sitConf(a)[1]}</span></div>`:""}
    ${ac?`<div class="acoes">${ac}</div>`:""}</div>`;
}
async function acao(id,ac){
  if(ac==="cobrar"){abrirCobranca(id);return;}
  if(ac==="fiado"){await tentar(()=>BB.atualizarAgendamento(id,{fiadoEm:new Date().toISOString()}),"Anotado como fiado: aparece em Fiado em aberto.");render();return;}
  if(ac==="recebido"){abrirRecebido(id);return;}
  if(ac==="dispensar"){await tentar(()=>BB.atualizarAgendamento(id,{confirmadoEm:new Date().toISOString()}));render();return;}
  if(ac==="semlembrete"){await tentar(()=>BB.atualizarAgendamento(id,{lembreteEm:new Date().toISOString()}));render();return;}
  if(ac==="cancelar"){
    const a=BB.agendamentos().find(x=>x.id===id); if(!a)return;
    if(!confirm(`Cancelar o horário de ${a.cliente} (${U.dataCurta(a.data)} às ${a.hora})?`+(a.telefone?"\nO WhatsApp abre com o aviso pronto para você mandar.":"")))return;
    if(a.telefone)window.open(BB.linkZap(a.telefone,msgZap(a,"cancelamento")),"_blank","noopener");   // abre antes do await: o navegador não bloqueia
    await tentar(()=>BB.atualizarAgendamento(id,{status:"cancelado"}),"Horário cancelado."); render(); return;}
  const r=await tentar(()=>BB.atualizarAgendamento(id,{status:ac}));
  if(!r)return;
  if(ac==="concluido"&&M().caixa){
    // horário pelo plano sem nada a cobrar: já fica pago (a mensalidade entra no caixa pela aba Assinaturas)
    const a=BB.agendamentos().find(x=>x.id===id);
    if(a&&a.assinaturaId&&restaAg(a)===0){await tentar(()=>BB.atualizarAgendamento(id,{pago:true}));toast("Concluído pelo plano de assinatura.");render();return;}
    abrirCobranca(id);return;}
  toast(ac==="agendado"?"Status desfeito.":"Marcado como: "+NOME_ST[ac]); render();
}
function abrirRecebido(id){
  const a=BB.agendamentos().find(x=>x.id===id); if(!a)return;
  modal(`<h3>Recebeu ${U.brl(restaAg(a))} de ${esc(a.cliente)}?</h3><p class="muted">Como foi o pagamento? Entra no caixa de hoje.</p>
    <div class="formas">${Object.entries(FORMAS).map(([k,v])=>`<button data-rf="${k}">${v}</button>`).join("")}</div>
    <div style="margin-top:14px"><button class="btn ghost" data-fechar>Cancelar</button></div>`,()=>{
    document.querySelectorAll("[data-rf]").forEach(b=>b.onclick=async()=>{
      const forma=b.dataset.rf, v=restaAg(a); fecharModal();
      const m=await tentar(()=>BB.addMovimento({manual:true,data:U.hoje(),hora:U.hhmm(U.agoraMin()),tipo:"entrada",categoria:"Fiado recebido",descricao:"Fiado recebido · "+a.cliente+" ("+a.servicoNome+")",valor:v,forma,interno:false}));
      if(!m)return;
      await tentar(()=>BB.atualizarAgendamento(id,{pago:true,forma,fiadoEm:null}),"Fiado recebido: lançado no caixa.");
      render();
    });
  });
}
function abrirCobranca(id){
  const a=BB.agendamentos().find(x=>x.id===id); if(!a)return;
  comanda=novaComanda(); comanda.cliente=a.cliente; comanda.barbeiroId=a.barbeiroId; comanda.agendamentoId=a.id;
  comanda.itens=[{tipo:"servico",id:a.servicoId,nome:a.servicoNome,preco:a.preco,qtd:1}].concat(prodsAg(a).map(i=>({tipo:"produto",id:i.id,nome:i.nome,preco:i.preco,qtd:i.qtd})));
  comanda.sinal=sinalPago(a);
  view="caixa"; render();
}
function modalAtendimento(em){
  em=em||{}; const agoraH=U.hhmm(Math.floor(U.agoraMin()/5)*5%1440), h0=em.hora||agoraH, jaVai=!em.hora&&(view!=="agenda"||dia===U.hoje());
  const bs=cfg.barbeiros(), ss=cfg.servicos();
  const d0=em.data||(view==="agenda"?dia:U.hoje());
  modal(`<h2>${em.hora?"Encaixar às "+em.hora:"Atendimento sem agendamento"}</h2><div class="campos">
    <div class="grid2"><div><label>Cliente</label><input id="mCli" placeholder="Nome da cliente" maxlength="80"></div><div><label>WhatsApp (opcional)</label><input id="mFone" inputmode="tel" placeholder="(42) 9 0000-0000"></div></div>
    <div class="grid2"><div><label>Serviço</label><select id="mServ">${ss.map(s=>`<option value="${esc(s.id)}" ${s.id===em.servicoId?"selected":""}>${esc(s.nome)}, ${semCent(s.preco)}</option>`).join("")}</select></div>
    <div><label>Profissional</label><select id="mBarb">${bs.map(b=>`<option value="${esc(b.id)}" ${b.id===em.barbeiroId?"selected":""}>${esc(b.nome)}</option>`).join("")}</select></div></div>
    <div class="grid2"><div><label>Data</label><input type="date" id="mData" value="${d0}"></div><div><label>Horário</label><input type="time" id="mHora" value="${h0}" step="300"></div></div>
    <label class="chk"><input type="checkbox" id="mJa" ${jaVai?"checked":""}> Já iniciar o atendimento</label>
  </div><div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="mOk">Adicionar</button></div>`,()=>{
    $("#mOk").onclick=async()=>{
      $("#mOk").disabled=true;
      const a=await tentar(()=>BB.criarAgendamentoBalcao({cliente:$("#mCli").value.trim()||"Cliente balcão",telefone:$("#mFone").value.trim(),servicoId:$("#mServ").value,barbeiroId:$("#mBarb").value,data:$("#mData").value,hora:$("#mHora").value,status:$("#mJa").checked?"atendendo":"agendado"}));
      if(!a){$("#mOk").disabled=false;return;}
      conhecidos.add(a.id); fecharModal(); dia=a.data; view="agenda"; modoAgenda="dia"; toast("Atendimento adicionado."); render();
    };
  });
}

/* =========================================================
   CAIXA
   ========================================================= */
function pendentes(){return BB.agendamentos().filter(a=>a.status==="concluido"&&!a.pago&&!a.fiadoEm&&!(a.assinaturaId&&restaAg(a)===0)&&a.data<=U.hoje()&&a.data>=U.addDias(U.hoje(),-7));}
function caixa(){
  const pend=pendentes(), movH=BB.movimentos().filter(m=>m.data===U.hoje());
  const porForma=Object.keys(FORMAS).map(f=>[f,movH.filter(m=>m.tipo==="entrada"&&!m.interno&&m.forma===f).reduce((s,m)=>s+m.valor,0)]);
  const dinheiroCaixa=movH.filter(m=>m.forma==="dinheiro").reduce((s,m)=>s+(m.tipo==="entrada"?m.valor:-m.valor),0);
  const tot=porForma.reduce((s,x)=>s+x[1],0);
  const mx=Math.max(1,...porForma.map(x=>x[1]));
  let html=`<div class="topo"><h1>Caixa</h1></div><div class="cx-h"><div><p class="tot" data-conta="c-tot" data-v="${tot}">${U.brl(tot)}</p><p class="muted">recebidos hoje até agora</p></div>
  <div class="br">${porForma.map(([f,v])=>`<div><span>${FORMAS[f]}</span><i style="width:${(v/mx*100).toFixed(1)}%"></i><b>${semCent(v)}</b></div>`).join("")}</div></div>`;
  html+=`<div class="pdv"><div>
    ${pend.length?`<h2 class="sec">Falta receber</h2><div class="lst">${pend.map(a=>`<div class="pend"><div class="tx"><b>${esc(a.cliente)}</b><small>${a.data===U.hoje()?"":U.dataCurta(a.data)+", "}${a.hora}, ${esc(a.servicoNome)}${prodsAg(a).length?" + "+esc(txtProds(a)):""}, ${esc(nomeB(a.barbeiroId))}</small></div><button class="btn ${comanda.agendamentoId===a.id?"prim":""}" data-cobrar="${a.id}">Cobrar ${semCent(restaAg(a))}</button></div>`).join("")}</div>`:""}
    <h2 class="sec">Serviços</h2><div class="catalogo">${cfg.servicos().map(s=>`<button class="item-b" data-add="servico:${esc(s.id)}"><b>${esc(s.nome)}</b><span>${U.brl(s.preco)}</span></button>`).join("")}</div>
    ${M().produtos?`<h2 class="sec">Produtos e bebidas</h2><div class="catalogo">${cfg.produtos().map(p=>`<button class="item-b" data-add="produto:${esc(p.id)}"><b>${esc(p.nome)}</b><span>${U.brl(p.preco)}</span></button>`).join("")||`<div class="livre">Cadastre produtos em Configurações.</div>`}</div>`:""}
    <h2 class="sec">Gaveta</h2><div class="gaveta"><div><b>${U.brl(dinheiroCaixa)}</b><small>Troco inicial, mais vendas em dinheiro, menos as sangrias de hoje.</small></div><button class="btn" id="btnSangria">Sangria ou retirada</button><button class="btn" id="btnSupr">Suprimento</button></div>
  </div><div class="comanda" id="comanda"></div></div>`;
  $("#main").innerHTML=html;
  $("#main").querySelectorAll("[data-cobrar]").forEach(b=>b.onclick=()=>abrirCobranca(b.dataset.cobrar));
  $("#main").querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{const [t,id]=b.dataset.add.split(":");const it=(t==="servico"?cfg.servicos():cfg.produtos()).find(x=>x.id===id);
    const ex=comanda.itens.find(x=>x.id===id&&x.tipo===t); if(ex)ex.qtd++; else comanda.itens.push({tipo:t,id,nome:it.nome,preco:t==="servico"?BB.precoServico(it,comanda.barbeiroId):it.preco,qtd:1}); renderComanda();});
  $("#btnSangria").onclick=()=>modalMov("saida","Sangria");
  $("#btnSupr").onclick=()=>modalMov("entrada","Suprimento");
  renderComanda();
}
function totais(){const sub=comanda.itens.reduce((s,i)=>s+i.preco*i.qtd,0);const d=Math.min(sub,comanda.descTipo==="p"?sub*(+comanda.desconto||0)/100:(+comanda.desconto||0));
  const sn=Math.min(Math.max(0,sub-d),+comanda.sinal||0);   // sinal por Pix já recebido (entrou no caixa antes)
  return{sub,desc:Math.round(d*100)/100,sinal:Math.round(sn*100)/100,total:Math.round((sub-d-sn)*100)/100};}
let comandaAberta=false;   // no celular a comanda fica resumida; o toque abre os detalhes
function renderComanda(){
  const el=$("#comanda"); if(!el)return; const t=totais();
  const vazia=!comanda.itens.length; el.classList.toggle("vazia",vazia); el.classList.toggle("aberta",comandaAberta); document.body.classList.toggle("tem-comanda",view==="caixa"&&!vazia);
  // quantas vezes cada item do catálogo está na comanda
  document.querySelectorAll("#main [data-add]").forEach(b=>{const [t,id]=b.dataset.add.split(":"), x=comanda.itens.find(i=>i.tipo===t&&i.id===id); b.classList.toggle("on",!!x); let e=b.querySelector("em"); if(x){if(!e){e=document.createElement("em");b.appendChild(e);} if(e.textContent!==String(x.qtd)){e.textContent=x.qtd;e.style.animation="none";void e.offsetWidth;e.style.animation="";}} else if(e)e.remove();});
  el.innerHTML=`<button class="c-topo" id="cAbre" aria-expanded="${comandaAberta}"><span class="res"><b>${comanda.cliente?esc(comanda.cliente):comanda.agendamentoId?"Do agendamento":"Comanda"}</b><small>${vazia?"Toque em um serviço ou produto para adicionar.":esc(comanda.itens.map(i=>(i.qtd>1?i.qtd+" ":"")+i.nome).join(", "))}</small></span><span class="tt">${semCent(t.total)}</span><i class="seta">${I.baixo}</i></button>
  <div class="c-det">
  <div style="margin-top:4px">${comanda.itens.map((i,k)=>`<div class="linha-item"><span class="n">${esc(i.nome)}</span><span class="qtd"><button data-q="${k}:-1" aria-label="Tirar um">−</button><span>${i.qtd}</span><button data-q="${k}:1" aria-label="Mais um">+</button></span><span style="min-width:78px;text-align:right">${U.brl(i.preco*i.qtd)}</span></div>`).join("")}</div>
  <div class="grid2" style="margin-top:12px"><div><label>Cliente</label><input id="cCli" value="${esc(comanda.cliente)}" placeholder="Opcional" maxlength="80"></div>
  <div><label>Profissional</label><select id="cBarb">${cfg.barbeiros().map(b=>`<option value="${esc(b.id)}" ${b.id===comanda.barbeiroId?"selected":""}>${esc(b.nome)}</option>`).join("")}</select></div></div>
  <div class="grid2" style="margin-top:12px"><div><label>Desconto</label><input id="cDesc" inputmode="decimal" value="${comanda.desconto||""}" placeholder="0"></div>
  <div><label>&nbsp;</label><div class="seg" style="width:100%"><button data-dt="r" class="${comanda.descTipo==="r"?"on":""}" style="flex:1">R$</button><button data-dt="p" class="${comanda.descTipo==="p"?"on":""}" style="flex:1">%</button></div></div></div>
  <div class="muted c-l"><span>Subtotal</span><span>${U.brl(t.sub)}</span></div>
  ${t.desc?`<div class="muted c-l"><span>Desconto</span><span>− ${U.brl(t.desc)}</span></div>`:""}
  ${t.sinal?`<div class="muted c-l"><span>Sinal já pago (Pix)</span><span>− ${U.brl(t.sinal)}</span></div>`:""}
  <button class="btn ghost" id="cLimpar">Limpar comanda</button>
  </div>
  <div class="formas">${Object.entries(FORMAS).map(([k,v])=>`<button data-f="${k}" class="${comanda.forma===k?"on":""}">${v}</button>`).join("")}</div>
  ${comanda.forma==="dinheiro"&&!vazia?`<div class="troco"><input id="cRec" inputmode="decimal" value="${esc(comanda.recebido)}" placeholder="Valor recebido" aria-label="Valor recebido em dinheiro"><span>Troco <b id="cTroco"></b></span></div>`:""}
  <button class="btn prim cta" id="cFinal" ${vazia?"disabled":""}>Receber ${vazia?"":semCent(t.total)}</button>`;
  $("#cAbre").onclick=()=>{comandaAberta=!comandaAberta;el.classList.toggle("aberta",comandaAberta);$("#cAbre").setAttribute("aria-expanded",comandaAberta);};
  const troco=()=>{const r=parseFloat(String(comanda.recebido).replace(",","."))||0;const tr=$("#cTroco");if(tr)tr.textContent=r?U.brl(Math.max(0,r-totais().total)):"—";};troco();
  $("#cCli").oninput=e=>comanda.cliente=e.target.value;
  $("#cBarb").onchange=e=>comanda.barbeiroId=e.target.value;
  $("#cDesc").onchange=e=>{comanda.desconto=parseFloat(e.target.value.replace(",","."))||0;renderComanda();};
  const rec=$("#cRec"); if(rec)rec.oninput=e=>{comanda.recebido=e.target.value;troco();};
  el.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{const [k,d]=b.dataset.q.split(":").map(Number);comanda.itens[k].qtd+=d;if(comanda.itens[k].qtd<1)comanda.itens.splice(k,1);renderComanda();});
  el.querySelectorAll("[data-dt]").forEach(b=>b.onclick=()=>{comanda.descTipo=b.dataset.dt;renderComanda();});
  el.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{comanda.forma=b.dataset.f;renderComanda();});
  $("#cLimpar").onclick=()=>{comanda=novaComanda();renderComanda();};
  $("#cFinal").onclick=finalizar;
  if(t.sinal&&!t.total)$("#cFinal").textContent="Fechar (sinal cobriu tudo)";
}
async function finalizar(){
  const t=totais(); $("#cFinal").disabled=true;
  const mv={data:U.hoje(),hora:U.hhmm(U.agoraMin()),tipo:"entrada",categoria:comanda.itens.some(i=>i.tipo==="servico")?"Atendimento":"Venda de produto",
    descricao:(comanda.itens.map(i=>(i.qtd>1?i.qtd+"x ":"")+i.nome).join(", ")+(comanda.cliente?" - "+comanda.cliente:"")+(t.sinal?" (sinal de "+U.brl(t.sinal)+" já pago)":"")).slice(0,300),cliente:comanda.cliente.slice(0,80),barbeiroId:comanda.barbeiroId,
    agendamentoId:comanda.agendamentoId,itens:comanda.itens,subtotal:t.sub,desconto:t.desc,valor:t.total,forma:comanda.forma};
  const ok=await tentar(()=>BB.addMovimento(mv));
  if(!ok){return;}
  if(comanda.agendamentoId)await tentar(()=>BB.atualizarAgendamento(comanda.agendamentoId,{pago:true,forma:comanda.forma,status:"concluido"}));
  toast(`Pagamento de ${U.brl(t.total)} registrado (${FORMAS[comanda.forma]}).`);
  comanda=novaComanda(); comandaAberta=false; render();
}
function modalMov(tipo,cat){
  modal(`<h2>${tipo==="saida"?"Saída":"Entrada"} manual</h2><div class="campos">
   <div class="grid2"><div><label>Tipo</label><select id="mTipo"><option value="entrada" ${tipo==="entrada"?"selected":""}>Entrada</option><option value="saida" ${tipo==="saida"?"selected":""}>Saída</option></select></div>
   <div><label>Categoria</label><select id="mCat">${["Sangria","Suprimento","Compras","Contas","Aluguel","Comissão","Outros"].map(c=>`<option ${c===cat?"selected":""}>${c}</option>`).join("")}</select></div></div>
   <div><label>Descrição</label><input id="mDesc" maxlength="300" placeholder="Ex.: retirada para depósito"></div>
   <div class="grid2"><div><label>Valor (R$)</label><input id="mVal" inputmode="decimal" placeholder="0,00"></div>
   <div><label>Forma</label><select id="mForma">${Object.entries(FORMAS).map(([k,v])=>`<option value="${k}" ${k==="dinheiro"?"selected":""}>${v}</option>`).join("")}</select></div></div>
   </div><div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="mOk">Lançar</button></div>`,()=>{
    $("#mOk").onclick=async()=>{const v=parseFloat($("#mVal").value.replace(",","."));if(!v||v<0){toast("Informe o valor.");return;}
      const c=$("#mCat").value, tp=$("#mTipo").value; $("#mOk").disabled=true;
      const r=await tentar(()=>BB.addMovimento({manual:true,data:U.hoje(),hora:U.hhmm(U.agoraMin()),tipo:$("#mTipo").value,categoria:c,descricao:$("#mDesc").value.trim()||c,valor:v,forma:$("#mForma").value,interno:c==="Suprimento"}));
      if(r){fecharModal();render();if(window.EFA)EFA.feito(tp==="saida"?"Saída lançada":"Entrada lançada",U.brl(v)+" · "+c);else toast("Lançamento registrado.");} else $("#mOk").disabled=false;};
  });
}

/* =========================================================
   FINANCEIRO e VENDAS
   ========================================================= */
function noPeriodo(d){const h=U.hoje();if(periodo==="ano")return d.slice(0,4)===h.slice(0,4)&&d<=h;if(periodo==="hoje")return d===h;if(periodo==="7")return d>U.addDias(h,-7)&&d<=h;if(periodo==="mes")return d.slice(0,7)===h.slice(0,7)&&d<=h;return d>U.addDias(h,-90)&&d<=h;}
const segPeriodo=()=>`<div class="seg">${[["hoje","Hoje"],["7","7 dias"],["mes","Este mês"],["90","90 dias"],["ano","Este ano"]].map(([k,v])=>`<button data-p="${k}" class="${periodo===k?"on":""}">${v}</button>`).join("")}</div>`;
function financeiro(){
  const ms=BB.movimentos().filter(m=>noPeriodo(m.data)).sort((a,b)=>(b.data+b.hora).localeCompare(a.data+a.hora));
  const ent=ms.filter(m=>m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0), sai=ms.filter(m=>m.tipo==="saida"&&m.categoria!=="Sangria").reduce((s,m)=>s+m.valor,0);
  const din=BB.movimentos().filter(m=>m.data===U.hoje()&&m.forma==="dinheiro").reduce((s,m)=>s+(m.tipo==="entrada"?m.valor:-m.valor),0);
  const dias=[];for(let i=6;i>=0;i--){const d=U.addDias(U.hoje(),-i);dias.push([d,BB.movimentos().filter(m=>m.data===d&&m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0)]);}
  const mx=Math.max(1,...dias.map(x=>x[1]));
  const dono=conta.efAdmin||(conta.lojas.find(l=>l.id===C.uuid)||{}).papel==="dono";
  let html=topo("Financeiro",`<button class="btn prim" id="btnLanc">+ Lançamento manual</button>`);
  html+=`<div class="barra">${segPeriodo()}</div>
  <div class="kpis"><div class="kpi"><small>Entradas</small><b class="pos" data-conta="f-ent" data-v="${ent}">${U.brl(ent)}</b></div><div class="kpi"><small>Saídas</small><b class="neg" data-conta="f-sai" data-v="${sai}">${U.brl(sai)}</b></div>
  <div class="kpi"><small>Saldo</small><b data-conta="f-saldo" data-v="${ent-sai}">${U.brl(ent-sai)}</b></div><div class="kpi"><small>Dinheiro em caixa (hoje)</small><b data-conta="f-din" data-v="${din}">${U.brl(din)}</b></div></div>
  <div class="card" style="margin-bottom:16px"><h3>Faturamento dos últimos 7 dias</h3>
   <div style="display:flex;align-items:flex-end;gap:10px;height:150px;padding-top:10px">${dias.map(([d,v])=>`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end">
   <span style="font-size:14px;color:var(--muted)">${v?Math.round(v):""}</span><div title="${U.brl(v)}" style="width:100%;max-width:46px;height:${Math.max(2,v/mx*100)}%;background:${d===U.hoje()?"var(--tinta)":"var(--a55)"};border-radius:0 10px 0 10px"></div>
   <span style="font-size:14.5px;color:var(--muted)">${U.DIAS_C[U.parse(d).getDay()]}</span></div>`).join("")}</div></div>
  <div class="card scroll-x"><h3>Lançamentos (${ms.length})</h3><table class="t tl t-lan"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Forma</th><th class="num">Valor</th><th></th></tr></thead><tbody>
  ${ms.slice(0,200).map(m=>`<tr data-k="m-${m.id}"><td>${U.dataCurta(m.data)} ${m.hora}</td><td>${esc(m.descricao)}</td><td>${esc(m.categoria)}</td><td>${FORMAS[m.forma]||""}</td>
   <td class="num ${m.tipo==="entrada"?"pos":"neg"}">${m.tipo==="entrada"?"+":"−"} ${U.brl(m.valor)}</td><td>${m.manual&&dono?`<button class="btn mini ghost" data-del="${m.id}">Excluir</button>`:""}</td></tr>`).join("")||`<tr><td colspan="6" class="livre">Sem lançamentos no período.</td></tr>`}</tbody></table></div>`;
  $("#main").innerHTML=html;
  $("#main").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{periodo=b.dataset.p;financeiro();});
  $("#main").querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("Excluir este lançamento?")){if(window.EFA)await EFA.sair(b.closest("tr"));await tentar(()=>BB.delMovimento(b.dataset.del));financeiro();}});
  $("#btnLanc").onclick=()=>modalMov("saida","Compras");
}
let filtroBarb="todos";
function vendas(){
  const vs=BB.movimentos().filter(m=>m.tipo==="entrada"&&m.itens&&noPeriodo(m.data)&&(filtroBarb==="todos"||m.barbeiroId===filtroBarb)).sort((a,b)=>(b.data+b.hora).localeCompare(a.data+a.hora));
  const tot=vs.reduce((s,m)=>s+m.valor,0), com=M().comissao;
  let html=topo("Vendas",`<button class="btn prim" id="btnCSV">Exportar planilha (CSV)</button>`);
  html+=`<div class="barra">${segPeriodo()}<select id="fBarb" style="width:auto"><option value="todos">Todas as profissionais</option>${BB.loja.barbeiros.map(b=>`<option value="${esc(b.id)}" ${filtroBarb===b.id?"selected":""}>${esc(b.nome)}</option>`).join("")}</select></div>
  <div class="kpis"><div class="kpi"><small>Vendas</small><b>${vs.length}</b></div><div class="kpi"><small>Total</small><b>${U.brl(tot)}</b></div>
  <div class="kpi"><small>Ticket médio</small><b>${U.brl(vs.length?tot/vs.length:0)}</b></div><div class="kpi"><small>Descontos dados</small><b>${U.brl(vs.reduce((s,m)=>s+(m.desconto||0),0))}</b></div></div>
  <div class="card scroll-x" style="margin-bottom:16px"><h3>Por profissional</h3><table class="t tl t-pb"><thead><tr><th>Profissional</th><th class="num">Atendimentos</th><th class="num">Serviços</th><th class="num">Produtos</th>${com?`<th class="num">Comissão</th><th class="num">A pagar</th>`:""}</tr></thead><tbody>
  ${BB.loja.barbeiros.map(b=>{const l=vs.filter(m=>m.barbeiroId===b.id);if(!l.length&&b.ativo===false)return"";const sv=l.reduce((s,m)=>s+m.itens.filter(i=>i.tipo==="servico").reduce((x,i)=>x+i.preco*i.qtd,0)-(m.desconto||0),0);
    const pr=l.reduce((s,m)=>s+m.itens.filter(i=>i.tipo==="produto").reduce((x,i)=>x+i.preco*i.qtd,0),0);
    return `<tr><td>${esc(b.nome)}</td><td class="num">${l.length}</td><td class="num">${U.brl(sv)}</td><td class="num">${U.brl(pr)}</td>${com?`<td class="num">${b.comissao||0}%</td><td class="num"><b>${U.brl(sv*(b.comissao||0)/100)}</b></td>`:""}</tr>`}).join("")}</tbody></table></div>
  <div class="card scroll-x"><h3>Todas as vendas</h3><table class="t tl t-ven"><thead><tr><th>Data</th><th>Cliente</th><th>Itens</th><th>Profissional</th><th>Forma</th><th class="num">Desc.</th><th class="num">Total</th></tr></thead><tbody>
  ${vs.slice(0,300).map(m=>`<tr><td>${U.dataCurta(m.data)} ${m.hora}</td><td>${esc(m.cliente||"—")}</td><td>${esc(m.itens.map(i=>(i.qtd>1?i.qtd+"x ":"")+i.nome).join(", "))}</td><td>${esc(nomeB(m.barbeiroId))}</td><td>${FORMAS[m.forma]}</td><td class="num">${m.desconto?U.brl(m.desconto):`<span class="nd">—</span>`}</td><td class="num">${U.brl(m.valor)}</td></tr>`).join("")||`<tr><td colspan="7" class="livre">Sem vendas no período.</td></tr>`}</tbody></table></div>`;
  $("#main").innerHTML=html;
  $("#main").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{periodo=b.dataset.p;vendas();});
  $("#fBarb").onchange=e=>{filtroBarb=e.target.value;vendas();};
  $("#btnCSV").onclick=()=>{
    const q=v=>{let s=String(v==null?"":v);if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const linhas=[["Data","Hora","Cliente","Itens","Profissional","Forma","Subtotal","Desconto","Total"].join(";")].concat(vs.map(m=>[U.dataCurta(m.data)+"/"+m.data.slice(0,4),m.hora,m.cliente||"",m.itens.map(i=>i.qtd+"x "+i.nome).join(" + "),nomeB(m.barbeiroId),FORMAS[m.forma],(m.subtotal||m.valor).toFixed(2).replace(".",","),(m.desconto||0).toFixed(2).replace(".",","),m.valor.toFixed(2).replace(".",",")].map(q).join(";")));
    const blob=new Blob(["﻿"+linhas.join("\r\n")],{type:"text/csv;charset=utf-8"});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="vendas-"+C.id+"-"+U.hoje()+".csv";document.body.appendChild(a);a.click();a.remove();
    toast("Planilha baixada.");
  };
}

/* =========================================================
   EQUIPE e HORÁRIOS (salvam na hora; o link da cliente muda junto)
   ========================================================= */
async function salvar(campos,msg){ await tentar(()=>BB.salvarLoja(campos),msg); postarPrevia(); }
const precosAbertos=new Set();
function equipe(){
  const bs=BB.loja.barbeiros.filter(b=>b.ativo!==false), ss=cfg.servicos(), fs=cfg.folgas().filter(f=>f.data>=U.hoje()).sort((a,b)=>a.data.localeCompare(b.data));
  let html=topo("Equipe",`<button class="btn prim" id="btnAddB">+ Cadastrar profissional</button>`);
  html+=`<div class="cards">${bs.map((b,i)=>`<div class="card"><div style="display:flex;gap:10px;align-items:center;margin-bottom:12px"><div class="av">${esc(ini(b.nome))}</div>
    <div style="flex:1"><input value="${esc(b.nome)}" data-campo="${esc(b.id)}:nome" class="nm" maxlength="40" aria-label="Nome"><input value="${esc(b.especialidade||"")}" data-campo="${esc(b.id)}:especialidade" placeholder="Especialidade" class="esp" maxlength="60" aria-label="Especialidade"></div>
    <button class="btn mini ghost" data-up="${i}" ${i?"":"disabled"} title="Subir">↑</button><button class="btn mini ghost" data-down="${i}" ${i<bs.length-1?"":"disabled"} title="Descer">↓</button></div>
    <label>Dias de trabalho (escala)</label><div class="chips" style="margin-bottom:12px">${[1,2,3,4,5,6,0].map(d=>`<button class="chip ${b.dias.includes(d)?"on":""}" data-dia="${esc(b.id)}:${d}">${U.DIAS_C[d]}</button>`).join("")}</div>
    <div class="grid3 g-hor"><div><label>Entra</label><input type="time" value="${esc(b.inicio||"")}" data-campo="${esc(b.id)}:inicio"></div><div><label>Sai</label><input type="time" value="${esc(b.fim||"")}" data-campo="${esc(b.id)}:fim"></div>
    ${M().comissao?`<div><label>Comissão %</label><input inputmode="numeric" value="${b.comissao||0}" data-campo="${esc(b.id)}:comissao"></div>`:""}</div>
    <p class="muted" style="font-size:14.5px;margin:8px 0 12px">Entrada e saída em branco seguem o horário do salão.</p>
    ${ss.length>1?`<label>Serviços que faz</label><div class="chips" style="margin-bottom:6px">${ss.map(s=>`<button class="chip ${BB.fazServico(b,s.id)?"on":""}" data-sv="${esc(b.id)}:${esc(s.id)}">${esc(s.nome)}</button>`).join("")}</div>
    <p class="muted" style="font-size:14.5px;margin:0 0 12px">${Array.isArray(b.servicos)&&b.servicos.length?"No link da cliente, "+esc(b.nome.split(" ")[0])+" só aparece para esses serviços.":"Faz todos os serviços, inclusive os que você cadastrar depois."}</p>`:""}
    ${(()=>{const fz=ss.filter(s=>BB.fazServico(b,s.id)),n=fz.filter(s=>b.precos&&+b.precos[s.id]>0).length;
      return `<details class="precos-b" data-det="${esc(b.id)}" ${precosAbertos.has(b.id)?"open":""}><summary>Preços de ${esc(b.nome.split(" ")[0])}${n?` · ${n} diferente${n>1?"s":""}`:""}</summary>
      <div class="pl-b">${fz.map(s=>`<span>${esc(s.nome)}</span><label class="pin-b ${b.precos&&+b.precos[s.id]>0?"dif":""}">R$<input inputmode="decimal" data-pr="${esc(b.id)}:${esc(s.id)}" placeholder="${String(s.preco).replace(".",",")}" value="${b.precos&&+b.precos[s.id]>0?String(b.precos[s.id]).replace(".",","):""}" aria-label="Preço de ${esc(s.nome)} com ${esc(b.nome)}"></label>`).join("")}</div>
      <p class="muted" style="font-size:14.5px;margin:6px 0 0">Em branco, ${esc(b.nome.split(" ")[0])} cobra o preço normal do salão.</p></details>`;})()}
    <div class="acesso-b" data-acesso="${esc(b.id)}"><span class="muted">Acesso ao app: verificando…</span></div>
    <button class="btn mini bad" data-rem="${esc(b.id)}">Tirar da equipe</button></div>`).join("")}</div>
  <div class="card" style="margin-top:16px"><h3>Folgas e exceções por data</h3>
   <div class="lin lin-f"><div><label>Profissional</label><select id="fgB">${bs.map(b=>`<option value="${esc(b.id)}">${esc(b.nome)}</option>`).join("")}</select></div>
   <div><label>Data</label><input type="date" id="fgD" value="${U.addDias(U.hoje(),1)}"></div><div><label>Motivo</label><input id="fgM" placeholder="Ex.: consulta médica" maxlength="80"></div><button class="btn prim" id="fgOk">Adicionar folga</button></div>
   <table class="t" style="margin-top:12px"><tbody>${fs.map(f=>`<tr><td>${U.dataLonga(f.data)}</td><td>${esc(nomeB(f.barbeiroId))}</td><td class="muted">${esc(f.motivo||"")}</td><td class="num"><button class="btn mini ghost" data-delf="${esc(f.id)}">Remover</button></td></tr>`).join("")||`<tr><td class="livre">Nenhuma folga marcada.</td></tr>`}</tbody></table></div>`;
  $("#main").innerHTML=html;
  const todos=()=>clone(BB.loja.barbeiros);
  const salvarB=async(l,msg)=>{await salvar({barbeiros:l},msg);equipe();};
  const m=$("#main");
  m.querySelectorAll("[data-dia]").forEach(b=>b.onclick=()=>{const [id,d]=b.dataset.dia.split(":");const l=todos();const x=l.find(y=>y.id===id);const s=new Set(x.dias);s.has(+d)?s.delete(+d):s.add(+d);x.dias=[...s].sort();salvarB(l);});
  m.querySelectorAll("[data-sv]").forEach(b=>b.onclick=()=>{const [id,sv]=b.dataset.sv.split(":");const l=todos();const x=l.find(y=>y.id===id);
    const ids=ss.map(s=>s.id), on=new Set(Array.isArray(x.servicos)&&x.servicos.length?x.servicos.filter(v=>ids.includes(v)):ids);
    on.has(sv)?on.delete(sv):on.add(sv);
    if(!on.size){toast("Cada profissional precisa fazer pelo menos 1 serviço.");return;}
    if(on.size===ids.length)delete x.servicos; else x.servicos=ids.filter(v=>on.has(v));
    if(x.precos){Object.keys(x.precos).forEach(k=>{if(!on.has(k))delete x.precos[k];});if(!Object.keys(x.precos).length)delete x.precos;}
    salvarB(l,"Serviços de "+x.nome.split(" ")[0]+" salvos. O link da cliente já mostra assim.");});
  m.querySelectorAll("[data-det]").forEach(d=>d.ontoggle=()=>{d.open?precosAbertos.add(d.dataset.det):precosAbertos.delete(d.dataset.det);});
  m.querySelectorAll("[data-pr]").forEach(inp=>inp.onchange=()=>{const [id,sv]=inp.dataset.pr.split(":");const l=todos();const x=l.find(y=>y.id===id);const s=ss.find(y=>y.id===sv);if(!x||!s)return;
    const v=Math.round(Number(String(inp.value).replace(/[^\d,.]/g,"").replace(",","."))*100)/100;
    x.precos=Object.assign({},x.precos); if(v>0&&v!==+s.preco)x.precos[sv]=v; else delete x.precos[sv]; if(!Object.keys(x.precos).length)delete x.precos;
    salvarB(l,x.precos&&x.precos[sv]?s.nome+" com "+x.nome.split(" ")[0]+": "+U.brl(v)+". O link da cliente já mostra.":x.nome.split(" ")[0]+" volta a cobrar o preço normal em "+s.nome.toLowerCase()+".");});
  m.querySelectorAll("[data-campo]").forEach(inp=>inp.onchange=()=>{const [id,c]=inp.dataset.campo.split(":");const l=todos();const x=l.find(y=>y.id===id);x[c]=c==="comissao"?Math.max(0,Math.min(100,+inp.value||0)):inp.value.trim();salvar({barbeiros:l},"Salvo.");});
  m.querySelectorAll("[data-up],[data-down]").forEach(b=>b.onclick=()=>{const i=+(b.dataset.up??b.dataset.down),j=b.dataset.up!=null?i-1:i+1;const l=todos(), at=l.filter(x=>x.ativo!==false);
    const a=l.indexOf(l.find(x=>x.id===at[i].id)), z=l.indexOf(l.find(x=>x.id===at[j].id));[l[a],l[z]]=[l[z],l[a]];salvarB(l);});
  m.querySelectorAll("[data-rem]").forEach(b=>b.onclick=()=>{if(bs.length<2){toast("A equipe precisa de pelo menos 1 barbeiro.");return;}const l=todos();const x=l.find(y=>y.id===b.dataset.rem);
    if(confirm("Tirar "+x.nome+" da equipe? O histórico de atendimentos continua no financeiro.")){x.ativo=false;salvarB(l,x.nome+" saiu da equipe e do link da cliente.");}});
  $("#fgOk").onclick=()=>{const f=clone(cfg.folgas()).filter(x=>x.data>=U.addDias(U.hoje(),-60));f.push({id:U.uid(),barbeiroId:$("#fgB").value,data:$("#fgD").value,motivo:$("#fgM").value.trim()});
    salvar({folgas:f},"Folga adicionada. Esses horários somem do link da cliente nesse dia.").then(equipe);};
  m.querySelectorAll("[data-delf]").forEach(b=>b.onclick=()=>salvar({folgas:cfg.folgas().filter(f=>f.id!==b.dataset.delf)}).then(equipe));
  acessosEquipe(bs);
  $("#btnAddB").onclick=()=>modal(`<h2>Cadastrar profissional</h2><div class="campos"><div><label>Nome</label><input id="nbN" maxlength="40"></div><div><label>Especialidade</label><input id="nbE" placeholder="Ex.: degradê, barba" maxlength="60"></div>
    ${M().comissao?`<div><label>Comissão %</label><input id="nbC" value="50" inputmode="numeric"></div>`:""}</div><div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="nbOk">Cadastrar</button></div>`,()=>{
    $("#nbOk").onclick=()=>{const n=$("#nbN").value.trim();if(!n)return;const l=todos();
      l.push({id:"b"+U.uid(),nome:n,especialidade:$("#nbE").value.trim(),dias:[2,3,4,5,6],inicio:"",fim:"",comissao:$("#nbC")?(+$("#nbC").value||0):0});
      fecharModal();salvarB(l,n+" entrou na equipe e já aparece no link da cliente.");};});
}
/* acesso do barbeiro ao app (sql/041 + função ef-convite): ele entra com e-mail e senha
   e vê só a agenda dele e a comissão do dia e do mês */
async function acessosEquipe(bs){
  const lista=await BB.acessosBarbeiros().catch(()=>[]);
  bs.forEach(b=>{
    const el=document.querySelector(`[data-acesso="${CSS.escape(b.id)}"]`); if(!el)return;
    const a=lista.find(x=>x.barbeiro_id===b.id);
    el.innerHTML=a?`<span>Entra no app com <b>${esc(a.email)}</b></span><button class="btn mini ghost" data-tira="${esc(b.id)}">Tirar acesso</button>`
      :`<span class="muted">Ainda não entra no app</span><button class="btn mini" data-da="${esc(b.id)}">Dar acesso ao app</button>`;
  });
  $("#main").querySelectorAll("[data-tira]").forEach(x=>x.onclick=async()=>{const b=bs.find(y=>y.id===x.dataset.tira);
    if(!confirm("Tirar o acesso de "+b.nome+" ao app? Essa pessoa deixa de ver a agenda na hora."))return;
    await tentar(()=>BB.removerAcessoBarbeiro(b.id),"Acesso de "+b.nome+" removido."); acessosEquipe(bs);});
  $("#main").querySelectorAll("[data-da]").forEach(x=>x.onclick=()=>modalAcesso(bs.find(y=>y.id===x.dataset.da),bs));
}
function modalAcesso(b,bs){
  const painel=location.origin+location.pathname;
  modal(`<h2>Acesso de ${esc(b.nome)} ao app</h2>
    <p class="muted" style="font-size:14.5px;margin-top:0">${esc(b.nome)} vai ver só a própria agenda${M().comissao?" e a comissão do dia e do mês":""}. Não vê o caixa, o financeiro, as clientes nem as configurações.</p>
    <div class="campos"><div><label>E-mail de ${esc(b.nome)}</label><input id="acE" type="email" inputmode="email" autocomplete="off" placeholder="nome@gmail.com"></div></div>
    <p class="neg" id="acErro" style="font-size:14.5px" hidden></p>
    <div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="acOk">Criar acesso</button></div>`,()=>{
    $("#acOk").onclick=async()=>{
      const email=$("#acE").value.trim().toLowerCase(), erro=$("#acErro");
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){erro.textContent="Confira o e-mail.";erro.hidden=false;return;}
      $("#acOk").disabled=true; erro.hidden=true;
      let r; try{ r=await BB.darAcessoBarbeiro(b.id,email,painel); }
      catch(e){ $("#acOk").disabled=false;
        const M2={EMAIL_DO_DONO:"Esse é o seu e-mail. Use o e-mail da profissional.",JA_E_DA_LOJA:"Esse e-mail já é de quem cuida do painel da loja.",BARBEIRO_NAO_ENCONTRADO:"Essa profissional não está mais na equipe.",SEM_PERMISSAO:"Só o dono do salão pode dar acesso."};
        erro.textContent=M2[e.message]||"Não deu para criar o acesso agora. Tente de novo em instantes."; erro.hidden=false; return; }
      let link=r.link||"";
      try{ if(link){const u=new URL(link),th=u.searchParams.get("token"),tp=u.searchParams.get("type"); if(th)link=painel+"?convite="+encodeURIComponent(th)+"&tipo="+encodeURIComponent(tp||"invite");} }catch(e){}
      const txt=link?`Oi, ${b.nome}! Agora você vê a sua agenda da ${C.nome} no celular. Toque no link, crie sua senha e depois entre com o e-mail ${email}:\n${link}`
        :`Oi, ${b.nome}! Agora você vê a sua agenda da ${C.nome} no celular. Entre em ${painel} com o e-mail ${email} e a senha que você já usa.`;
      $("#modal .modal").innerHTML=`<h2>Acesso pronto</h2><p class="muted" style="font-size:14.5px">Mande para ${esc(b.nome)}:</p>
        <textarea readonly style="min-height:130px;font-size:14.5px">${esc(txt)}</textarea>
        <div class="fim"><button class="btn ghost" id="acCopiar">Copiar</button><a class="btn zap" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(txt)}" data-fechar>Enviar no WhatsApp</a></div>`;
      $("#acCopiar").onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(txt).then(()=>toast("Copiado."));};
      acessosEquipe(bs);
    };});
}
function horarios(){
  const ex=cfg.expediente(), es=cfg.especiais().slice().sort((a,b)=>a.data.localeCompare(b.data));
  let html=topo("Horários");
  html+=`<div class="card scroll-x" style="margin-bottom:16px"><h3>Expediente semanal</h3><table class="t tl t-exp"><thead><tr><th>Dia</th><th>Aberto</th><th>Abre</th><th>Fecha</th><th>Pausa de</th><th>até</th></tr></thead><tbody>
  ${[1,2,3,4,5,6,0].map(d=>{const e=ex[d];return `<tr class="${e.aberto?"":"fech"}"><td><b>${U.DIAS[d]}</b></td><td><button class="chip ${e.aberto?"on":""}" data-ab="${d}">${e.aberto?"Aberto":"Fechado"}</button></td>
   ${["abre","fecha","pausaIni","pausaFim"].map(c=>`<td><input type="time" value="${esc(e[c]||"")}" data-ex="${d}:${c}" ${e.aberto?"":"disabled"} style="min-width:110px"></td>`).join("")}</tr>`}).join("")}</tbody></table></div>
  <div class="card" style="margin-bottom:16px"><h3>Regras do link da cliente</h3><div class="grid3 g-1">
   <div><label>Grade de horários</label><select id="rInt">${[10,15,20,30,45,60].map(v=>`<option value="${v}" ${C.intervaloMin===v?"selected":""}>de ${v} em ${v} min</option>`).join("")}</select></div>
   <div><label>Agenda aberta até</label><select id="rDias">${[7,14,21,30,45,60,90].map(v=>`<option value="${v}" ${C.diasAgenda===v?"selected":""}>${v} dias à frente</option>`).join("")}</select></div>
   <div><label>Antecedência mínima</label><select id="rAnt">${[0,15,30,60,120,240].map(v=>`<option value="${v}" ${C.antecedencia===v?"selected":""}>${v?v<60?v+" min":v/60+" h":"nenhuma"}</option>`).join("")}</select></div></div></div>
  <div class="card"><h3>Datas especiais (feriados, horário diferente)</h3>
   <div class="lin lin-e"><div><label>Data</label><input type="date" id="eD" value="${U.addDias(U.hoje(),7)}"></div>
   <div><label>Tipo</label><select id="eT"><option value="fechado">Fechado</option><option value="horario">Horário especial</option></select></div>
   <div><label>Abre</label><input type="time" id="eA" value="09:00"></div><div><label>Fecha</label><input type="time" id="eF" value="14:00"></div>
   <div><label>Nome</label><input id="eN" placeholder="Ex.: Natal" maxlength="40"></div><button class="btn prim" id="eOk">Adicionar</button></div>
   <table class="t" style="margin-top:12px"><tbody>${es.filter(e=>e.data>=U.hoje()).map(e=>`<tr><td>${U.dataLonga(e.data)}</td><td>${esc(e.nome||"")}</td><td>${e.tipo==="fechado"?'<span class="neg">Fechado</span>':esc(e.abre)+" às "+esc(e.fecha)}</td><td class="num"><button class="btn mini ghost" data-dele="${esc(e.id)}">Remover</button></td></tr>`).join("")||`<tr><td class="livre">Nenhuma data especial.</td></tr>`}</tbody></table></div>`;
  $("#main").innerHTML=html;
  const m=$("#main");
  m.querySelectorAll("[data-ab]").forEach(b=>b.onclick=()=>{const l=clone(cfg.expediente());l[+b.dataset.ab].aberto=!l[+b.dataset.ab].aberto;salvar({expediente:l}).then(horarios);});
  m.querySelectorAll("[data-ex]").forEach(i=>i.onchange=()=>{const [d,c]=i.dataset.ex.split(":");const l=clone(cfg.expediente());l[+d][c]=i.value;salvar({expediente:l},"Horário salvo. O link da cliente já usa o novo horário.");});
  $("#rInt").onchange=e=>salvar({intervalo_min:+e.target.value},"Salvo.");
  $("#rDias").onchange=e=>salvar({dias_agenda:+e.target.value},"Salvo.");
  $("#rAnt").onchange=e=>salvar({antecedencia_min:+e.target.value},"Salvo.");
  $("#eOk").onclick=()=>{const l=clone(cfg.especiais()).filter(e=>e.data!==$("#eD").value&&e.data>=U.addDias(U.hoje(),-30));l.push({id:U.uid(),data:$("#eD").value,tipo:$("#eT").value,abre:$("#eA").value,fecha:$("#eF").value,nome:$("#eN").value.trim()});salvar({especiais:l}).then(horarios);};
  m.querySelectorAll("[data-dele]").forEach(b=>b.onclick=()=>salvar({especiais:cfg.especiais().filter(e=>e.id!==b.dataset.dele)}).then(horarios));
}

/* =========================================================
   PRODUTOS: o que o salão vende (aparece no caixa e, com
   "Vende produtos" ligado, no botão Produtos do app da cliente).
   Feito para o celular: lista grande, toque para editar.
   ========================================================= */
const SIT_PROD={"":["venda","À venda"],esgotado:["esg","Esgotado"],caixa:["cx","Só no caixa"]};
function produtos(){
  const L=BB.loja, l=L.produtos, vende=!!M().vende_produtos;
  const lnk=new URL("../?b="+encodeURIComponent(C.id)+"&v=produtos",location.href).href;
  let html=topo("Produtos");
  html+=vende?`<div class="prod-info on"><div><b>Aparece no app da cliente</b>No botão “Produtos”, com foto e preço. Mudou aqui, muda lá na hora. A cliente pede pelo WhatsApp e retira aqui.</div><a class="btn" target="_blank" rel="noopener" href="${esc(lnk)}">Ver como a cliente vê ↗</a></div>`
    :`<div class="prod-info"><div><b>Por enquanto, só no caixa</b>${conta.efAdmin?"Ligue “Vende produtos” para o botão Produtos aparecer no app da cliente.":"Quer mostrar seus produtos no app da cliente, com foto e preço? Peça para a Fenrir Digital ligar o botão Produtos."}</div>${conta.efAdmin?`<button class="btn prim" id="btnLigarVitrine">Ligar “Vende produtos”</button>`:""}</div>`;
  html+=`<div class="prod-topo"><button class="btn prim" id="btnNovoProd">+ Adicionar produto</button><span class="muted" style="font-size:14.5px">${l.length?l.length+" produto(s). Toque em um para editar.":""}</span></div>`;
  html+=l.length?`<div class="prod-lista">${l.map((p,i)=>{const st=SIT_PROD[p.situacao||""]||SIT_PROD[""];
    return `<button class="prod-i ${p.situacao==="esgotado"?"esgotado":""}" data-prod="${i}"><span class="ft">${p.foto?`<img src="${esc(BB.urlArq(p.foto))}" alt="" loading="lazy">`:esc((p.nome||"?").charAt(0).toUpperCase())}</span>
      <span class="tx"><b>${esc(p.nome)}</b><small><span class="chip ${st[0]}">${st[1]}</span>${esc(p.desc||"")}</small></span><span class="pr">${U.brl(p.preco)}</span></button>`;}).join("")}</div>`
    :`<div class="livre" style="padding:26px;text-align:center">Nenhum produto ainda. Toque em “Adicionar produto”: nome, preço e uma foto do celular.</div>`;
  $("#main").innerHTML=html;
  $("#btnNovoProd").onclick=()=>editarProduto(-1);
  $("#main").querySelectorAll("[data-prod]").forEach(b=>b.onclick=()=>editarProduto(+b.dataset.prod));
  const bl=$("#btnLigarVitrine"); if(bl)bl.onclick=async()=>{
    const r=await tentar(async()=>{const {error}=await sb.rpc("ef_salvar_barbearia",{p:{id:L.id,modulos:Object.assign({},L.modulos,{vende_produtos:true,produtos:true})}});if(error)throw error;return true;},"Pronto: o botão Produtos já aparece no app da cliente.");
    if(r){await BB.iniciarPainel(L.id);BB.avisarClientes();marca();render();}
  };
}
function editarProduto(i){
  const novo=i<0, p=novo?{id:"p"+U.uid(),nome:"",preco:0,desc:"",foto:"",situacao:""}:clone(BB.loja.produtos[i]);
  let foto=p.foto||"", arquivo=null, sit=p.situacao||"";
  modal(`<h2>${novo?"Novo produto":"Editar produto"}</h2><div class="campos">
    <div class="foto-ed"><div class="ft" id="peFt"></div><div class="bts"><label class="btn" style="margin:0">${foto?"Trocar foto":"Pôr foto"}<input type="file" id="peArq" accept="image/*" hidden></label><button type="button" class="btn ghost" id="peSemFoto">Remover foto</button></div></div>
    <div><label>Nome</label><input id="peNome" maxlength="60" placeholder="Máscara reparadora" value="${esc(p.nome)}"></div>
    <div><label>Preço (R$)</label><input id="pePreco" inputmode="decimal" placeholder="35,00" value="${p.preco?String(p.preco).replace(".",","):""}"></div>
    <div><label>Descrição curta (opcional)</label><textarea id="peDesc" rows="2" maxlength="140" placeholder="Fixação média, efeito seco.">${esc(p.desc||"")}</textarea></div>
    <div><label>Situação</label><div class="seg" id="peSit">${Object.entries(SIT_PROD).map(([k,[c,t]])=>`<button type="button" data-s="${k}">${t}</button>`).join("")}</div>
      <small class="muted" id="peSitTxt" style="display:block;margin-top:6px;font-size:14.5px"></small></div>
  </div>
  <div class="rodape-ed">${novo?"":`<button type="button" class="btn bad" id="peRemover">Remover</button>`}<button type="button" class="btn ghost" data-fechar>Cancelar</button><button type="button" class="btn prim" id="peSalvar">Salvar</button></div>`,()=>{
    $("#modal .modal").classList.add("prod-ed");
    const pintaFoto=()=>{$("#peFt").innerHTML=foto?`<img src="${esc(foto.startsWith("blob:")?foto:BB.urlArq(foto))}" alt="">`:"Sem foto";$("#peSemFoto").hidden=!foto;};
    const pintaSit=()=>{document.querySelectorAll("#peSit button").forEach(b=>b.classList.toggle("on",b.dataset.s===sit));
      $("#peSitTxt").textContent=sit==="esgotado"?"Continua no app com o aviso “Esgotado” (a cliente pode pedir para avisar quando chegar).":sit==="caixa"?"Não aparece no app da cliente, só no caixa (bom para bebidas).":"Aparece no app da cliente e no caixa.";};
    pintaFoto(); pintaSit();
    $("#peSit").onclick=e=>{const b=e.target.closest("[data-s]");if(b){sit=b.dataset.s;pintaSit();}};
    $("#peArq").onchange=e=>{const f=e.target.files[0];e.target.value="";if(!f)return;if(!/^image\//.test(f.type)&&!/\.(heic|heif)$/i.test(f.name)){toast("Escolha uma imagem.");return;}arquivo=f;foto=URL.createObjectURL(f);pintaFoto();};
    $("#peSemFoto").onclick=()=>{foto="";arquivo=null;pintaFoto();};
    const rm=$("#peRemover"); if(rm)rm.onclick=async()=>{ if(!confirm("Remover “"+p.nome+"”? Ele sai do app e do caixa.")) return;
      const l=clone(BB.loja.produtos); l.splice(i,1); await salvar({produtos:l},"Produto removido."); fecharModal(); render(); };
    $("#peSalvar").onclick=async()=>{
      const nome=$("#peNome").value.trim(), preco=Math.max(0,parseFloat($("#pePreco").value.replace(/[^\d,.-]/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",","."))||0);
      if(nome.length<2){toast("Digite o nome do produto.");$("#peNome").focus();return;}
      const bt=$("#peSalvar"); bt.disabled=true; bt.textContent=arquivo?"Enviando foto…":"Salvando…";
      try{
        if(arquivo) foto=await BB.enviarFotoProduto(arquivo,p.id);
        const it=Object.assign({},p,{nome,preco,desc:$("#peDesc").value.trim(),foto,situacao:sit});
        const l=clone(BB.loja.produtos); if(novo)l.push(it); else { const k=l.findIndex(x=>x.id===p.id); if(k<0)l.push(it); else l[k]=it; }
        await BB.salvarLoja({produtos:l}); toast(novo?"Produto adicionado.":"Produto salvo."); fecharModal(); render();
      }catch(err){ console.error(err); toast(err.message&&!err.code?err.message:BB.erroAmigavel(err)); bt.disabled=false; bt.textContent="Salvar"; }
    };
  });
  if(novo)setTimeout(()=>$("#peNome").focus(),30);
}

/* =========================================================
   CONFIGURAÇÕES = FICHA DO CLIENTE (com prévia ao vivo do link)
   Tudo aqui é por formulário: logo, cores, textos, serviços.
   A Fenrir Digital vê também endereço, domínio, ativo e módulos.
   ========================================================= */
let previaPronta=false;
function postarPrevia(){ const f=$("#ifPrevia"); if(f&&previaPronta&&f.contentWindow)f.contentWindow.postMessage({tipo:"ef-previa",loja:BB.loja},location.origin); }
window.addEventListener("message",e=>{ if(e.origin===location.origin&&e.data&&e.data.tipo==="ef-previa-pronta"){previaPronta=true;postarPrevia();} });
function linkCliente(){
  const base=(window.EF_SAAS||{}).DOMINIO_BASE;
  if(BB.loja.dominio)return "https://"+BB.loja.dominio+"/";
  if(base)return "https://"+C.id+"."+base+"/";
  return new URL("../?b="+encodeURIComponent(C.id),location.href).href;
}
function cartaoContatoBarbeiro(){
  const c=BB.loja.contato||{};
  return `<div class="card"><h3>Contato do profissional</h3><p class="muted" style="font-size:14.5px;margin:0 0 12px">E-mail e celular do barbeiro. O e-mail é usado no aviso de agendamento. Pode deixar vazio.</p>
    <div class="campo-linha"><div><label>E-mail</label><input id="ctEmail" type="email" value="${esc(c.email||"")}" maxlength="120"></div>
    <div><label>Celular (com DDD)</label><input id="ctFone" inputmode="numeric" value="${esc(c.whatsapp||"")}" maxlength="15"></div></div>
    <div style="margin-top:12px"><button class="btn prim" id="ctSalvar">Salvar contato</button></div></div>`;
}
document.addEventListener("click",async e=>{
  if(e.target.id!=="ctSalvar")return;
  const btn=e.target; btn.disabled=true;
  const r=await tentar(async()=>{const {error}=await sb.rpc("barbeiro_salvar_contato",{p_barbearia:BB.loja.id,p_email:$("#ctEmail").value,p_celular:$("#ctFone").value});if(error){if(String(error.message).includes("EMAIL_INVALIDO"))throw new Error("Confira o e-mail.");if(String(error.message).includes("CELULAR_INVALIDO"))throw new Error("Confira o celular, com DDD.");throw error;}await BB.iniciarPainel(BB.loja.id);return true;},"Contato salvo.");
  btn.disabled=false; if(r)render();
});
// miniatura do painel nas cores do tema (menu, fundo, cartão e botão)
const miniTema=(k,estilo)=>`<span class="mt" ${k?`data-tema="${k}"`:""} style="${estilo||""}" aria-hidden="true"><i></i><b></b><u></u><s></s></span>`;
// Pausa livre por serviço: trechos = [{min: antes}, {pausa}, {min: depois}] (sql/053). Sem pausa, o serviço não tem trechos.
const trechoDe=s=>{const t=Array.isArray(s.trechos)?s.trechos:[];const p=t.find(x=>x.pausa>0);return {antes:((t.find(x=>x.min>0))||{}).min||0,pausa:p?p.pausa:0};};
function setTrecho(s,antes,pausa,guardar){
  if(!pausa&&!guardar){ delete s.trechos; return; }
  antes=Math.max(1,Math.round(antes)||1); pausa=Math.max(1,Math.round(pausa));
  const dur=Math.max(Math.round(s.duracao)||0, antes+pausa+1), depois=dur-antes-pausa;
  s.duracao=dur; s.trechos=[{min:antes},{pausa:pausa},{min:depois}];
}
function config(){
  const L=BB.loja, t=L.tema, T=L.textos;
  const tabela=(tipo,l)=>`<table class="t tl t-${tipo}"><thead><tr><th>Nome</th>${tipo==="servicos"?"<th>Min</th><th title=\"Minutos de trabalho antes da pausa\">Antes da pausa</th><th title=\"Pausa livre: a profissional fica livre\">Pausa livre</th>":""}<th>Preço (R$)</th>${tipo==="servicos"?"<th>Descrição</th>":""}<th></th></tr></thead><tbody>
    ${l.map((s,i)=>`<tr><td><input value="${esc(s.nome)}" data-ed="${tipo}:${i}:nome" maxlength="50" style="min-width:150px"></td>${tipo==="servicos"?`<td><input value="${s.duracao}" inputmode="numeric" data-ed="${tipo}:${i}:duracao" style="min-width:64px;max-width:70px"></td><td><input value="${trechoDe(s).antes||""}" inputmode="numeric" data-ed="${tipo}:${i}:antes" style="max-width:70px" placeholder="sem"></td><td><input value="${trechoDe(s).pausa||""}" inputmode="numeric" data-ed="${tipo}:${i}:pausa" style="max-width:70px" placeholder="0"></td>`:""}
    <td><input value="${s.preco}" inputmode="decimal" data-ed="${tipo}:${i}:preco" style="max-width:100px"></td>${tipo==="servicos"?`<td><input value="${esc(s.desc||"")}" data-ed="${tipo}:${i}:desc" maxlength="120"></td>`:""}<td class="num"><button class="btn mini ghost" data-rm="${tipo}:${i}">Remover</button></td></tr>`).join("")}</tbody></table>
    <button class="btn mini" data-novo="${tipo}" style="margin-top:10px">+ Adicionar</button>`;
  const campo=(k,rot,ph,max)=>`<div><label>${rot}</label><input data-loja="${k}" value="${esc(L[k]||"")}" placeholder="${esc(ph||"")}" maxlength="${max||120}"></div>`;
  const texto=(k,rot,area)=>`<div><label>${rot}</label>${area?`<textarea data-texto="${k}" rows="3" maxlength="500">${esc(T[k]||"")}</textarea>`:`<input data-texto="${k}" value="${esc(T[k]||"")}" maxlength="120">`}</div>`;
  let html=topo("Configurações");
  html+=`<div class="ficha"><div style="display:grid;gap:16px;min-width:0">
  <div class="card"><h3>Link da cliente</h3><div class="linkbox"><input id="lnkTxt" readonly value="${esc(linkCliente())}"><button class="btn" id="btnCopiar">Copiar</button><a class="btn" target="_blank" rel="noopener" href="${esc(linkCliente())}">Abrir</a>
    <a class="btn zap" target="_blank" rel="noopener" href="${esc("https://wa.me/?text="+encodeURIComponent("Agende seu horário: "+C.nome+" por aqui: "+linkCliente()))}">Divulgar no WhatsApp</a></div>
    <p class="muted" style="font-size:14.5px;margin:8px 0 0">Funciona no navegador, sem baixar nada. Quem quiser pode adicionar à tela inicial.</p></div>

  ${BB.FOTOS?`<div class="card"><h3>Foto da casa</h3><p class="muted" style="font-size:14.5px;margin:0 0 12px">Aparece no app enquanto não há trabalhos publicados, e nos serviços sem foto. Suas fotos ficam em Trabalhos.</p>
    <div class="fotos">${BB.FOTOS.map(([k,n])=>`<button type="button" data-foto="${k}" class="${BB.fotoDoTema(t)===k?"on":""}" aria-pressed="${BB.fotoDoTema(t)===k}"><img src="../visual/mini-${k}.webp" alt="" loading="lazy">${n}</button>`).join("")}</div></div>
`:""}
  <div class="card"><h3>Visual (logo, cores e fonte)</h3>
    <div class="unica"><div><b>Logo única: monta tudo sozinho</b><span class="muted">Envie a logo como veio do salão (PNG, JPG ou print). O sistema tira o fundo, recorta, gera o ícone, a capa para fundo claro e escuro, escolhe o tema e as cores legíveis.</span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn prim" style="margin:0">Enviar logo<input type="file" id="upUnica" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label><button class="btn" id="btnLimparAtual" type="button">Limpar a logo atual</button></div></div>
    <div class="logo-box"><div class="img">${C.logo?`<img src="${esc(C.logo)}" alt="">`:"Logo"}</div><div style="display:grid;gap:6px">
      <label style="margin:0">Logo redonda (ícone, 512×512)</label><input type="file" id="upLogo" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="max-width:280px"></div>
      <div class="img">${C.logoArte?`<img src="${esc(C.logoArte)}" alt="">`:"Arte"}</div><div style="display:grid;gap:6px">
      <label style="margin:0">Logo grande (capa do link, fundo transparente)${t.modo==="claro"?" · no fundo claro use a versão escura":""}</label><input type="file" id="upArte" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="max-width:280px"></div></div>
    <label style="margin-top:16px">Tema base</label>
    <div class="swatch temas">${BB.usaMarca(Object.assign({},t,{usar:"marca"}))?`<button data-usar-marca class="${BB.usaMarca(t)?"on":""}" aria-pressed="${BB.usaMarca(t)}">${miniTema("",Object.entries(BB.tonsDaMarca(t)||{}).map(([k,v])=>`--${k}:${v}`).join(";"))}Cores da sua logo</button>`:""}${BB.PRESETS.map(([k,n])=>{const on=t.preset===k&&!BB.usaMarca(t);return `<button data-preset="${k}" class="${on?"on":""}" aria-pressed="${on}">${miniTema(k)}${n}</button>`;}).join("")}</div>
    <div class="grid3" style="margin-top:14px">
      <div><label>Fundo</label><div class="seg" style="width:100%"><button data-modo="escuro" class="${t.modo!=="claro"?"on":""}" style="flex:1">Escuro</button><button data-modo="claro" class="${t.modo==="claro"?"on":""}" style="flex:1">Claro</button></div></div>
      <div><label>Fonte dos títulos</label><select id="selFonte">${[["classica","Clássica (serifada)"],["moderna","Moderna"],["forte","Forte (condensada)"]].map(([k,v])=>`<option value="${k}" ${(t.fonte||"classica")===k?"selected":""}>${v}</option>`).join("")}</select></div>
      <div></div></div>
    <label style="margin-top:14px">Cores da sua logo (opcional: pintam o app inteiro no lugar do tema)</label>
    <div class="cores"><div><label>Principal</label><input type="color" id="cor1" value="${HEXok(t.cor1)?t.cor1:"#d4af5f"}"></div><div><label>Secundária</label><input type="color" id="cor2" value="${HEXok(t.cor2)?t.cor2:"#a8853c"}"></div>
      <button class="btn" id="btnCorAplicar">Usar estas cores</button><button class="btn" id="btnCorLogo">Pegar da logo</button>${BB.usaMarca(t)?`<button class="btn ghost" id="btnCorLimpar">Voltar às cores do tema</button>`:""}</div>
    </div>

  <div class="card"><h3>Dados do salão</h3><div class="campo-linha">
    ${campo("nome","Nome","",80)}${campo("slogan","Frase de efeito","Ex.: cor, corte e cuidado no seu tempo",160)}${campo("cidade","Cidade","Ponta Grossa-PR",80)}
    ${campo("endereco","Endereço","Rua, número - bairro",200)}${campo("telefone","Telefone (como aparece)","(42) 99999-9999",30)}
    <div><label>WhatsApp (só números, com DDD)</label><input data-loja="whatsapp" value="${esc(L.whatsapp||"")}" inputmode="numeric" placeholder="5542999999999" maxlength="15"></div>
    ${campo("instagram","Instagram (sem @)","",30)}${campo("mapa","Link do Google Maps (opcional)","https://...",300)}</div></div>

  ${cartaoContatoBarbeiro()}
  ${window.PainelPush?PainelPush.cartao():""}
  ${SN&&M().app_cliente?SN.card():""}

  <div class="card"><h3>Textos do link e mensagens do WhatsApp</h3><div class="campo-linha">
    ${texto("hero_titulo","Título da capa")}${texto("botao_agendar","Texto do botão")}${texto("aviso_topo","Faixa de aviso no topo (vazio = sem faixa)")}
    ${texto("titulo_servicos","Título da lista de serviços")}${texto("titulo_equipe","Título da equipe")}${texto("rodape","Rodapé")}</div>
    <div style="display:grid;gap:12px;margin-top:12px">${texto("msg_confirmacao","Mensagem de confirmação",1)}${texto("msg_lembrete","Mensagem de lembrete (dia anterior)",1)}${texto("msg_cancelamento","Mensagem de cancelamento (quando o salão cancela)",1)}${texto("msg_cliente_avisa","Mensagem que a cliente manda para o salão",1)}</div>
    <p class="muted" style="font-size:14.5px;margin:8px 0 0">Use {cliente}, {servico}, {barbeiro}, {data}, {hora}, {valor} e {loja}: o sistema troca pelos dados de cada agendamento. No lembrete, {link} vira o link para a cliente confirmar. No cancelamento, {link} vira o link para escolher outro horário.</p></div>

  ${M().lembretes?`<div class="card"><h3>Lembrete do dia anterior</h3>
    <div style="display:grid;gap:10px">
      <label class="chk"><input type="checkbox" data-aviso="lembrete" ${L.avisos.lembrete?"checked":""}> Mostrar no Início os horários de amanhã com o botão “Enviar lembrete”</label>
      <label class="chk"><input type="checkbox" data-aviso="link_confirmacao" ${L.avisos.link_confirmacao?"checked":""}> Mandar junto o link para a cliente confirmar, remarcar ou cancelar (a resposta aparece aqui na hora)</label></div>
    <p class="muted" style="font-size:14.5px;margin:10px 0 0">O texto da mensagem fica em “Mensagem de lembrete”, logo acima. O envio é pelo seu WhatsApp: um toque por cliente, sem custo.</p></div>
  ${window.PainelWpp?PainelWpp.cartao():""}
  <div class="card"><h3>Lembretes automáticos</h3>
    <label class="chave"><input type="checkbox" data-aviso="lembrete_auto" ${L.avisos.lembrete_auto?"checked":""}><i></i><span>Oferecer à cliente um lembrete no celular dela</span></label>
    <div style="display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap"><label for="fLembH" style="margin:0">Avisar</label>
      <select id="fLembH" data-aviso-num="lembrete_horas" style="width:auto" ${L.avisos.lembrete_auto?"":"disabled"}>${[1,2,3,4,6,12,24].map(h=>`<option value="${h}" ${(+L.avisos.lembrete_horas||2)===h?"selected":""}>${h===1?"1 hora":h+" horas"} antes</option>`).join("")}</select></div>
    <p class="muted" style="font-size:14.5px;margin:10px 0 0">Depois de agendar pelo link, a cliente vê “Quer um lembrete antes do horário?”. Quem tocar em Sim recebe o aviso sozinho, sem você mandar nada, e sai da lista “Lembretes para amanhã”. No iPhone, só funciona para quem adicionou o site à Tela de Início; os outros continuam na lista do WhatsApp.</p></div>`:""}

  <div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr))"><div class="card scroll-x"><h3>Serviços e preços</h3>${tabela("servicos",L.servicos)}</div>
  ${M().produtos?`<div class="card"><h3>Produtos e bebidas</h3><p class="muted" style="font-size:14.5px;margin:0 0 12px">${L.produtos.length} cadastrado(s)${M().vende_produtos?", aparecem no botão Produtos do app":""}. Foto, preço, esgotado e remover ficam na tela Produtos.</p><button class="btn" id="btnIrProdutos">Abrir Produtos</button></div>`:""}</div>

  ${conta.efAdmin?fichaEF(L):""}

  ${window.EFEntrarRosto?EFEntrarRosto.cartao():""}
  <div class="card"><h3>Sua conta</h3><p class="muted" style="font-size:14.5px;margin:0 0 12px">Entrou como ${esc(conta.email)}.</p>
   <button class="btn" id="btnTrocaSenha">Trocar senha</button> ${conta.lojas.length>1?`<button class="btn" id="btnOutraLoja">Trocar de salão</button>`:""} <button class="btn ghost" id="btnSair">Sair</button></div>
  </div>
  <div class="previa"><div class="muted" style="font-size:14.5px;margin:0 0 8px;text-align:center">Prévia do link da cliente (muda na hora)</div><div class="tel"><iframe id="ifPrevia" title="Prévia" src="../?b=${encodeURIComponent(C.id)}&previa=1"></iframe></div></div>
  </div>`;
  previaPronta=false;
  $("#main").innerHTML=html;
  const m=$("#main");
  $("#btnCopiar").onclick=()=>{navigator.clipboard.writeText($("#lnkTxt").value).then(()=>toast("Link copiado."));};
  m.querySelectorAll("[data-preset]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{preset:b.dataset.preset,usar:"tema"})}).then(config));
  m.querySelectorAll("[data-usar-marca]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{usar:"marca"})}).then(config));
  m.querySelectorAll("[data-modo]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{modo:b.dataset.modo})}).then(config));
  m.querySelectorAll("[data-foto]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{foto:b.dataset.foto})},"Foto trocada.").then(config));
  $("#selFonte").onchange=e=>salvar({tema:Object.assign({},t,{fonte:e.target.value})}).then(config);
  $("#btnCorAplicar").onclick=()=>{const n=Object.assign({},t,{cor1:$("#cor1").value,cor2:$("#cor2").value,usar:"marca"});delete n.cores;salvar({tema:n},"Cores aplicadas.").then(config);};
  const bl=$("#btnCorLimpar"); if(bl)bl.onclick=()=>{salvar({tema:Object.assign({},t,{usar:"tema"})}).then(config);};
  $("#btnCorLogo").onclick=()=>{const src=C.logoArte||C.logo; if(!src){toast("Envie a logo primeiro.");return;}
    EFMarca.carregar(src).then(img=>{const a=EFMarca.analisar(img);if(!a.cor1){toast("A logo é de uma cor só (preto/branco): o tema escolhido já combina.");return;}
      const n=Object.assign({},t,EFMarca.temaDaLogo(a,"barbearia",t.modo));salvar({tema:n},"Cores da logo aplicadas (versão para fundo claro e escuro).").then(config);}).catch(()=>toast("Não deu para abrir a logo."));};
  // logo única: arquivo novo OU a logo que já está salva (tira o fundo de logos enviadas antes da limpeza automática)
  const unica=async fonte=>{
    let aj;try{aj=await EFMarca.ajustar(await EFMarca.carregar(fonte));}catch(err){toast(err.message||"Não deu para abrir a logo.");return;} if(!aj)return; toast("Montando o visual pela logo…");
    try{const r=await EFMarca.montarPelaLogo(aj.file,{limpar:false,fundoLogo:aj.info&&aj.info.corFundo,nicho:"barbearia",temaAtual:t,enviar:(f,nome)=>BB.enviarLogo(f,nome)});
      await salvar({tema:r.tema,logo_url:r.logo_url,logo_arte_url:r.logo_arte_url},"Pronto: ícone, capa e cores saíram da logo.");marca();config();}
    catch(err){toast(err.message&&!err.code?err.message:BB.erroAmigavel(err));}};
  $("#upUnica").onchange=e=>{const fl=e.target.files[0];e.target.value="";if(fl)unica(fl);};
  $("#btnLimparAtual").onclick=()=>{const src=C.logoArte||C.logo;if(!src){toast("Ainda não tem logo: use Enviar logo.");return;}unica(src);};
  const subir=(inp,campo)=>{ $(inp).onchange=async e=>{const f=e.target.files[0];if(!f)return;toast("Enviando…");
    try{const url=await BB.enviarLogo(f,campo==="logo_url"?"logo":"arte");await salvar({[campo]:url},"Logo atualizada.");config();}catch(err){toast(err.message&&!err.code?err.message:BB.erroAmigavel(err));}};};
  subir("#upLogo","logo_url"); subir("#upArte","logo_arte_url");
  m.querySelectorAll("[data-loja]").forEach(i=>i.onchange=()=>{let v=i.value.trim();const k=i.dataset.loja;
    if(k==="whatsapp")v=v.replace(/\D/g,""); if(k==="instagram")v=v.replace(/^@/,"");
    if(k==="mapa"&&v&&!/^https:\/\//.test(v)){toast("O link do mapa precisa começar com https://");return;}
    if(k==="nome"&&v.length<2){toast("Nome muito curto.");return;}
    salvar({[k]:v},"Salvo.").then(()=>{if(k==="nome")marca();});});
  m.querySelectorAll("[data-aviso]").forEach(c=>c.onchange=()=>{const n=Object.assign({},BB.loja.avisos,{[c.dataset.aviso]:c.checked});salvar({avisos:n},c.dataset.aviso==="lembrete_auto"?(c.checked?"Lembretes automáticos ligados.":"Lembretes automáticos desligados."):"Salvo.");});
  m.querySelectorAll("[data-aviso-num]").forEach(c=>c.onchange=()=>{const n=Object.assign({},BB.loja.avisos,{[c.dataset.avisoNum]:Math.max(1,Math.min(24,parseInt(c.value,10)||2))});salvar({avisos:n},"Salvo.");});
  m.querySelectorAll("[data-texto]").forEach(i=>i.onchange=()=>{const n=Object.assign({},BB.loja.textos);n[i.dataset.texto]=i.value;
    const so={};Object.keys(n).forEach(k=>{if(n[k]!==BB.TEXTOS_PADRAO[k])so[k]=n[k];});salvar({textos:so},"Salvo.");});
  m.querySelectorAll("[data-ed]").forEach(i=>i.onchange=()=>{const [tp,k,c]=i.dataset.ed.split(":");const l=clone(BB.loja[tp]);
    if(tp==="servicos"&&(c==="antes"||c==="pausa")){const sv=l[+k],cur=trechoDe(sv),v=Math.max(0,Math.round(parseFloat(i.value.replace(",","."))||0));
      if(c==="antes") setTrecho(sv,v,cur.pausa,true); else setTrecho(sv,cur.antes||Math.round(sv.duracao/2),v,false);
      salvar({servicos:l},"Salvo.").then(config); return;}
    l[+k][c]=(c==="nome"||c==="desc")?i.value.trim():Math.max(0,parseFloat(i.value.replace(",","."))||0);
    if(c==="duracao")l[+k][c]=Math.max(5,Math.min(600,Math.round(l[+k][c])));
    if(tp==="servicos"&&c==="duracao"&&trechoDe(l[+k]).pausa){const cur=trechoDe(l[+k]);setTrecho(l[+k],cur.antes,cur.pausa);}
    salvar({[tp]:l},"Salvo.");});
  m.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{const [tp,k]=b.dataset.rm.split(":");const l=clone(BB.loja[tp]);if(tp==="servicos"&&l.length<2)return;l.splice(+k,1);salvar({[tp]:l}).then(config);});
  m.querySelectorAll("[data-novo]").forEach(b=>b.onclick=()=>{const tp=b.dataset.novo;const l=clone(BB.loja[tp]);l.push(tp==="servicos"?{id:"s"+U.uid(),nome:"Novo serviço",duracao:30,preco:0,desc:""}:{id:"p"+U.uid(),nome:"Novo produto",preco:0});salvar({[tp]:l}).then(config);});
  const bip_=$("#btnIrProdutos"); if(bip_)bip_.onclick=()=>{view="produtos";render();window.scrollTo(0,0);};
  if(window.EFEntrarRosto)EFEntrarRosto.montar($("#cardRosto"));
  $("#btnSair").onclick=()=>sb.auth.signOut();
  $("#btnTrocaSenha").onclick=()=>{modoSenha=true;$("#senhaTit").textContent="Nova senha";mostrar("Senha");};
  const bo=$("#btnOutraLoja"); if(bo)bo.onclick=()=>{try{localStorage.removeItem("ef_painel_loja")}catch(e){} location.replace(location.pathname);};
  if(conta.efAdmin)ligarFichaEF();
  if(SN&&$("#cardSinal"))SN.ligarConfig(salvar);
}
const HEXok=c=>/^#[0-9a-fA-F]{6}$/.test(c||"");
/* --- só para a Fenrir Digital: endereço, domínio, ativo e módulos --- */
const NOMES_MOD={app_cliente:"Link de agendamento da cliente",precos_no_app:"Mostrar preços no link",equipe_no_app:"Mostrar equipe no link",escolher_barbeiro:"Cliente escolhe o barbeiro",
  caixa:"Caixa / comanda",financeiro:"Financeiro",vendas:"Vendas",produtos:"Produtos e bebidas",comissao:"Comissão da equipe",lembretes:"Confirmação e lembrete no WhatsApp",
  vende_produtos:"Vende produtos (botão “Produtos” no app da cliente)"};
function fichaEF(L){
  return `<div class="card ef-card"><h3>Somente Fenrir Digital</h3><div class="campo-linha">
    <div><label>Endereço curto (slug)</label><input id="efSlug" value="${esc(L.slug)}" pattern="[a-z0-9-]+" maxlength="40"></div>
    <div><label>Domínio próprio (opcional)</label><input id="efDom" value="${esc(L.dominio||"")}" placeholder="agenda.barbearia.com.br"></div>
    <div><label>Situação</label><select id="efAtivo"><option value="1" ${L.ativo?"selected":""}>Ativa</option><option value="0" ${L.ativo?"":"selected"}>Desativada (link e painel param)</option></select></div></div>
    <label style="margin-top:14px">Módulos ligados</label><div class="campo-linha">${Object.keys(NOMES_MOD).map(k=>`<label class="chk"><input type="checkbox" data-mod="${k}" ${L.modulos[k]?"checked":""}> ${NOMES_MOD[k]}</label>`).join("")}</div>
    <div class="grid2" style="margin-top:14px;align-items:end"><div><label>Dar acesso ao painel (e-mail já convidado no Supabase)</label><input id="efEmail" type="email" placeholder="dono@barbearia.com"></div><button class="btn" id="efVinc">Vincular como dono</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn prim" id="efSalvar">Salvar dados da EF</button><button class="btn" id="efExport">Exportar ficha (.json)</button><a class="btn ghost" href="../ef/">Todos os clientes ↗</a></div></div>`;
}
function ligarFichaEF(){
  $("#efSalvar").onclick=async()=>{
    const mod={};document.querySelectorAll("[data-mod]").forEach(c=>{if(c.closest(".ef-card"))mod[c.dataset.mod]=c.checked;});
    const p={id:BB.loja.id,slug:$("#efSlug").value.trim().toLowerCase(),dominio:$("#efDom").value.trim().toLowerCase(),ativo:$("#efAtivo").value==="1",modulos:mod};
    const r=await tentar(async()=>{const {error}=await sb.rpc("ef_salvar_barbearia",{p});if(error)throw error;return true;},"Dados da EF salvos.");
    if(r){await BB.iniciarPainel(BB.loja.id);marca();render();}
  };
  $("#efVinc").onclick=async()=>{const email=$("#efEmail").value.trim();if(!email)return;
    await tentar(async()=>{const {error}=await sb.rpc("ef_vincular_dono",{p_barbearia:BB.loja.id,p_email:email,p_papel:"dono"});if(error){if(String(error.message).includes("USUARIO_NAO_ENCONTRADO"))throw new Error("Esse e-mail ainda não foi convidado no Supabase (Authentication > Users > Invite user).");throw error;}return true;},email+" agora acessa este painel.");};
  $("#efExport").onclick=()=>{
    const L=BB.loja, f={}; ["nome","slogan","cidade","endereco","mapa","telefone","whatsapp","instagram","logo_url","logo_arte_url","tema","textos","modulos","intervalo_min","dias_agenda","servicos","produtos","barbeiros","expediente"].forEach(k=>f[k]=L[k]);
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(f,null,2)],{type:"application/json"}));a.download="ficha-"+L.slug+".json";document.body.appendChild(a);a.click();a.remove();
  };
}

/* =========================================================
   TELAS EXTRAS: arquivos separados (fidelidade.js, ...) entram no menu
   sem mexer neste arquivo. Ex.: PainelExtra.registrar("clientes",{rotulo,icone,render})
   ========================================================= */
window.PainelExtra={
  registrar(id,o){
    if(VIEWS[id])return; VIEWS[id]=()=>o.render();
    const b=document.createElement("button"); b.className="nav"; b.dataset.v=id;
    b.innerHTML=(o.icone||"")+esc(o.rotulo)+(o.badge?`<span class="badge" id="${esc(o.badge)}" hidden></span>`:"");
    b.onclick=()=>{view=id;render();window.scrollTo(0,0);};
    const antes=document.querySelector(`aside .nav[data-v="${o.antesDe||"config"}"]`); antes.parentNode.insertBefore(b,antes);
  },
  get view(){return view;}, ir(v){view=v;render();window.scrollTo(0,0);}, render:()=>render(),
  topo, tentar, modal, fecharModal, toast, digitando:()=>digitando(), conta:()=>conta
};

/* =========================================================
   UTILITÁRIOS
   ========================================================= */
function modal(html,depois){fecharModal();const d=document.createElement("div");d.className="modal-bg";d.id="modal";d.innerHTML=`<div class="modal">${html}</div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest("[data-fechar]"))fecharModal();};document.body.appendChild(d);depois&&depois();const f=d.querySelector("input");f&&f.focus();}
let renderPendente=false;   // chegou mudança do banco com janela aberta: redesenha ao fechar
function fecharModal(){const m=$("#modal");m&&m.remove();if(m&&renderPendente)setTimeout(()=>{if(!$("#modal")&&renderPendente){renderPendente=false;render();}},0);}
function toast(t){if(window.EFA)return EFA.toast(t,3800);document.querySelectorAll(".toast").forEach(x=>x.remove());const d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),3800);}
// som do aviso: um só contexto de áudio, liberado no primeiro toque (o navegador bloqueia som sem toque)
let SOM=null;
function somAtivo(){ try{ const AC=window.AudioContext||window.webkitAudioContext; if(!AC)return null; if(!SOM)SOM=new AC(); if(SOM.state==="suspended")SOM.resume().catch(()=>{}); return SOM; }catch(e){ return null; } }
function avisoSom(){
  let b=document.getElementById("somAviso");
  const a=somAtivo();
  const liberado=!!a&&a.state==="running";
  if(liberado){ if(b)b.remove(); return; }
  if(b)return;
  b=document.createElement("button"); b.id="somAviso"; b.className="btn prim";
  b.style.cssText="position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:60;box-shadow:0 6px 24px rgba(0,0,0,.35)";
  b.textContent="Toque aqui para ouvir o aviso de agendamento";
  b.onclick=()=>{ somAtivo(); setTimeout(()=>{ if(SOM&&SOM.state==="running"){ b.remove(); bip(true); } }, 150); };
  document.body.appendChild(b);
}
document.addEventListener("pointerdown",()=>{ somAtivo(); setTimeout(()=>{ const b=document.getElementById("somAviso"); if(b&&SOM&&SOM.state==="running")b.remove(); },150); },{passive:true});
function bip(teste){
  const a=somAtivo();
  if(!a||a.state!=="running"){ if(!teste)avisoSom(); return; }
  try{ const o=a.createOscillator(),g=a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value=880; g.gain.setValueAtTime(.12,a.currentTime); g.gain.exponentialRampToValueAtTime(.001,a.currentTime+.5); o.start(); o.stop(a.currentTime+.5); }catch(e){}
}

if(SN)SN.init({modal,fecharModal,toast,bip,render:()=>{badges();if(!$("#telaApp").hidden&&!$("#modal"))render();}});

/* =========================================================
   TEMPO REAL: o que chega do banco atualiza a tela sozinho
   ========================================================= */
let conhecidos=new Set();
const digitando=()=>{const a=document.activeElement;return a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&$("#main").contains(a);};
let redesenhar=null;
function pedirRender(){
  clearTimeout(redesenhar);
  redesenhar=setTimeout(()=>{ badges(); if($("#modal")||digitando()){renderPendente=true;return;} if(["inicio","agenda","financeiro","vendas"].includes(view))render(); else if(view==="caixa"&&!comanda.itens.length)render(); },150);
}
BB.on("agendamento",ev=>{
  if(ev.tipo==="novo"&&!conhecidos.has(ev.ag.id)){
    conhecidos.add(ev.ag.id);
    if(ev.ag.origem==="app"){
      const a=ev.ag; destaque.add(a.id); bip();
      if(view==="agenda"&&modoAgenda==="dia")dia=a.data;
      toast(`Novo agendamento: ${a.cliente}, ${U.dataCurta(a.data)} às ${a.hora} (${a.servicoNome}${prodsAg(a).length?" + "+txtProds(a):""})${a.status==="aguardando_sinal"?` · aguardando sinal de ${U.brl(a.sinalValor)}`:""}`);
      setTimeout(()=>{destaque.delete(a.id);pedirRender();},9000);
    }
  }
  if(ev.tipo==="mudou"&&ev.antes&&!ev.antes.clienteConfirmouEm&&ev.ag.clienteConfirmouEm&&ev.ag.status==="agendado"){
    toast(`${ev.ag.cliente} confirmou o horário de ${ev.ag.data===U.addDias(U.hoje(),1)?"amanhã":U.dataCurta(ev.ag.data)} às ${ev.ag.hora}.`); bip();
    destaque.add(ev.ag.id); setTimeout(()=>{destaque.delete(ev.ag.id);pedirRender();},9000);
  }
  if(ev.tipo==="mudou"&&ev.antes&&ev.antes.status!=="cancelado"&&ev.ag.status==="cancelado"&&ev.ag.canceladoPeloCliente){
    toast(`${ev.ag.cliente} cancelou o horário de ${U.dataCurta(ev.ag.data)} às ${ev.ag.hora}.`); bip();
  }
  pedirRender();
});
BB.on("movimento",pedirRender);
BB.on("recarregou",pedirRender);
BB.on("loja",()=>{ if(!$("#telaApp").hidden){ $("#asideLogo").src=C.logo; $("#asideNome").textContent=C.nome; } });
BB.on("aovivo",v=>{const el=$("#asideVivo");el.classList.toggle("on",v);el.querySelector("span").textContent=v?"ao vivo":"reconectando…";});
setInterval(()=>{const r=$("#relogio");if(r)r.textContent=U.hhmm(U.agoraMin());},15000);
setInterval(()=>{ if(!$("#telaApp").hidden&&view==="inicio"&&!digitando()&&!$("#modal"))render(); },60000);   // pendências que vencem com o relógio
})();
