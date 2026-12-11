/* =========================================================
   Painel da oficina (SaaS EF Criações)
   Mesma base da barbearia: login, tema por cliente, tempo real,
   caixa e ficha de produção. Quem decide o que pode é o BANCO (RLS).
   ========================================================= */
(function(){
"use strict";
if (window.top !== window.self && !(window.EF_DEMO && EF_DEMO.quadroPermitido())) { document.body.textContent = ""; return; }

const U=OF.U, sb=OF.sb, esc=U.esc;
const $=s=>document.querySelector(s);
const TELAS=["Carregando","Login","Senha","Lojas","App"];
const mostrar=t=>TELAS.forEach(x=>$("#tela"+x).hidden=x!==t);
const FORMAS={pix:"Pix",dinheiro:"Dinheiro",debito:"Débito",credito:"Crédito",boleto:"Boleto",transferencia:"Transferência"};
const clone=o=>JSON.parse(JSON.stringify(o));
const qs=new URLSearchParams(location.search);
const L=()=>OF.loja, M=()=>OF.loja.modulos, T=()=>OF.loja.textos;
const brl=U.brl, r2=v=>Math.round((+v||0)*100)/100;
const dinheiro=v=>{const n=parseFloat(String(v==null?"":v).replace(/\./g,"").replace(",","."));return isFinite(n)?r2(n):0;};
const decimal=v=>{const s=String(v==null?"":v).trim();const n=parseFloat(s.includes(",")?s.replace(/\./g,"").replace(",","."):s);return isFinite(n)?n:0;};
const pill=s=>`<span class="st ${esc(s)}">${esc(OF.STATUS[s]||s)}</span>`;
const dataHora=t=>{if(!t)return"";const d=new Date(t);return U.dataCurta(U.iso(d))+" "+U.pad(d.getHours())+":"+U.pad(d.getMinutes());};
const placaOk=p=>/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p);
const normPlaca=p=>String(p||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,7);
const saldo=o=>r2(o.total-o.pago_valor);
let view=/catalogo/.test(location.hash)?"catalogo":"inicio", osAtual=null, osSujo=false, periodo="mes", busca="", clienteSel=null, verFechadas=false, destaque=new Set();
let conta={lojas:[],efAdmin:false,email:""};

if(BB.configErro){ document.body.innerHTML=`<div class="carregando"><div><h2>Falta configurar</h2><p class="muted">${esc(BB.configErro)}</p></div></div>`; return; }

/* =========================================================
   ENTRADA (igual ao painel da barbearia)
   ========================================================= */
const hash=new URLSearchParams(location.hash.slice(1));
let modoSenha=["invite","recovery"].includes(hash.get("type"));
// convite/recuperação que a EF manda no WhatsApp: ?convite=<token>&tipo=invite|recovery.
// O código só é usado quando a pessoa toca em "Salvar senha" (a prévia do WhatsApp ou o antivírus do e-mail
// abrem o link antes e queimariam um link de uso único do Supabase).
let conviteTH=qs.get("convite"), conviteTipo=qs.get("tipo")==="recovery"?"recovery":qs.get("tipo")==="magiclink"?"magiclink":"invite";
async function roteiro(sessao){
  if(conviteTH){ $("#senhaTit").textContent=conviteTipo==="recovery"?"Nova senha":"Crie sua senha"; mostrar("Senha"); return; }
  if(!sessao||!sessao.user){ mostrar("Login"); return; }
  if(modoSenha){ $("#senhaTit").textContent=hash.get("type")==="invite"?"Crie sua senha":"Nova senha"; mostrar("Senha"); return; }
  if(OF.loja&&!$("#telaApp").hidden)return;
  try{ conta=await BB.minhasLojas(); }catch(e){ console.error(e); mostrar("Login"); $("#loginMsg").textContent="Não foi possível carregar sua conta. Tente de novo."; return; }
  const ativas=conta.lojas;
  if(!ativas.length){
    // o SIGNED_OUT recarrega a página: guarda o aviso para ele aparecer depois do recarregamento
    const aviso=conta.efAdmin?"Ainda não há nenhuma oficina cadastrada. Cadastre uma na área da EF, em Cliente novo › Oficina.":"Esta conta ainda não tem oficina vinculada. Fale com a EF Criações.";
    try{sessionStorage.setItem("ef_aviso_login_oficina",aviso)}catch(e){}
    await sb.auth.signOut(); mostrar("Login"); $("#loginMsg").textContent=aviso; return; }
  const pedida=qs.get("loja")||localStorage.getItem("ef_painel_oficina");
  const achou=ativas.find(l=>l.id===pedida||l.slug===pedida);
  if(achou) return abrirLoja(achou.id);
  if(ativas.length===1) return abrirLoja(ativas[0].id);
  $("#listaLojas").innerHTML=ativas.map(l=>`<button class="btn" data-loja="${l.id}" style="justify-content:space-between;padding:14px 16px"><span>${esc(l.nome)}</span><span class="muted" style="font-size:12.5px">${l.ativo?esc(l.slug):"desativada"}</span></button>`).join("");
  $("#listaLojas").onclick=e=>{const b=e.target.closest("[data-loja]");if(b)abrirLoja(b.dataset.loja);};
  mostrar("Lojas");
}
async function abrirLoja(id){
  mostrar("Carregando");
  try{ await OF.iniciarPainel(id); }
  catch(e){ console.error(e); toast(OF.erroAmigavel(e)); mostrar("Login"); return; }
  try{localStorage.setItem("ef_painel_oficina",id)}catch(e){}
  const pv=qs.get("v"); if(pv&&VIEWS[pv])view=pv;
  const po=qs.get("os"); if(po){const o=OF.D.os.find(x=>x.id===po||String(x.numero)===po);if(o){abrirOS(o.id);}}
  mostrar("App"); marca(); render();
}
sb.auth.onAuthStateChange((ev,s)=>{
  if(ev==="PASSWORD_RECOVERY")modoSenha=true;
  if(ev==="SIGNED_OUT"){ location.replace(location.pathname); return; }
  setTimeout(()=>roteiro(s),0);
});
{const m=BBErroLink(); if(m){ modoSenha=false; $("#loginMsg").textContent=m; }}
{let a=null;try{a=sessionStorage.getItem("ef_aviso_login_oficina");sessionStorage.removeItem("ef_aviso_login_oficina")}catch(e){} if(a){ $("#loginMsg").textContent=a; }}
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
  $("#asideLogo").src=OF.logo(); $("#asideLogo").hidden=!OF.logo(); $("#asideNome").textContent=L().nome; document.title=L().nome+" · Painel";
  $("#rodapeQuem").textContent=conta.email||"";
  document.querySelectorAll("aside [data-mod]").forEach(b=>b.hidden=!M()[b.dataset.mod]);
  const atual=document.querySelector(`aside [data-v="${view}"]`); if(atual&&atual.hidden)view="inicio";
}
document.querySelectorAll("aside .nav").forEach(b=>b.onclick=()=>{
  if(view==="os"&&osSujo&&!confirm("Sair sem salvar a OS?"))return;
  view=b.dataset.v; osAtual=null; osSujo=false; render(); window.scrollTo(0,0);
});
const VIEWS={inicio,balcao,os:editorOS,catalogo,clientes,caixa,financeiro,notas,config};
// animações (anima.js): listas, números e barra de andamento a cada vez que a tela redesenha
if(window.EFA)EFA.observar($("#main"),()=>view==="os"?"os:"+(osAtual&&osAtual.id||"nova"):view);
function render(){
  const v=view==="os"?"balcao":view;
  document.querySelectorAll("aside .nav").forEach(b=>b.classList.toggle("on",b.dataset.v===v));
  badges(); VIEWS[view]();
}
function badges(){
  const set=(id,n)=>{const el=$(id);if(!el)return;el.textContent=n||"";el.hidden=!n;};
  set("#bdgInicio",pendencias().reduce((s,g)=>s+g.itens.length,0));
  set("#bdgAbertas",OF.D.os.filter(o=>OF.ABERTAS.includes(o.status)).length);
  set("#bdgReceber",aReceber().length);
  set("#bdgCarrinho",carrinho.reduce((s,c)=>s+c.qtd,0));
}
function topo(t,extra){return `<div class="topo"><h1>${t}</h1><span class="relogio">${U.dataLonga(U.hoje())} · <span id="relogio">${U.hhmm(U.agoraMin())}</span></span>${extra||""}</div>`;}
async function tentar(fn,ok){ try{ const r=await fn(); if(ok)toast(ok); return r; }catch(e){ console.error(e); toast(OF.erroAmigavel(e)); return null; } }
const ehDono=()=>conta.efAdmin||(conta.lojas.find(l=>l.id===L().id)||{}).papel==="dono";

/* =========================================================
   WHATSAPP (botão wa.me: abre o WhatsApp com a mensagem pronta)
   ========================================================= */
function abrirZapJanela(){ return window.open("about:blank","_blank"); }   // abre já no clique (o navegador bloqueia depois)
function mandarZap(janela,o,modelo){
  const fone=o.cliente_telefone; const url=OF.linkZap(fone,OF.preencher(modelo,o));
  if(!OF.foneZap(fone)){ if(janela)janela.close(); toast("Cadastre o WhatsApp do cliente para enviar."); return false; }
  if(janela){janela.opener=null;janela.location.href=url;} else window.open(url,"_blank","noopener");
  return true;
}
async function enviarOrcamento(o,janela){
  if(!(o.total>0)){ if(janela)janela.close(); toast("Coloque os itens do orçamento antes de enviar."); return; }
  if(!mandarZap(janela,o,T().msg_orcamento))return;
  if(o.status==="orcamento"||o.status==="recusada") await tentar(()=>OF.salvarOS(o.id,{status:"aguardando",enviado_em:new Date().toISOString()}),"Orçamento enviado. A OS foi para “Aguardando cliente”.");
  render();
}
// a OS continua na mesma etapa: o cliente só aprova as mudanças pelo link
function pedirReaprovacao(o,janela){
  if(!mandarZap(janela,o,T().msg_reaprovar||T().msg_orcamento))return;
  toast("Link enviado. A OS #"+o.numero+" fica marcada até o cliente aprovar as mudanças.");
}
async function avisarPronto(o,janela){
  if(!mandarZap(janela,o,T().msg_pronto))return;
  const mud={avisado_pronto_em:new Date().toISOString()}; if(o.status!=="pronto"&&o.status!=="entregue")mud.status="pronto";
  await tentar(()=>OF.salvarOS(o.id,mud),"Aviso de carro pronto enviado."); render();
}

/* =========================================================
   INÍCIO: pendências do dia (como o painel EF Vendas)
   ========================================================= */
function aReceber(){return OF.D.os.filter(o=>["pronto","entregue"].includes(o.status)&&saldo(o)>0.009);}
function pendencias(){
  const os=OF.D.os, agora=Date.now(), hj=U.hoje();
  return [
    {k:"reaprov",tit:"Orçamento mudou: falta nova aprovação",dica:"mande o link para o cliente aprovar de novo",itens:os.filter(o=>o.reaprovar)},
    {k:"aprov",tit:"Cliente aprovou o orçamento",dica:"comece o serviço",itens:os.filter(o=>o.status==="aprovada"&&!o.reaprovar)},
    {k:"recus",tit:"Cliente recusou",dica:"ligue ou ajuste o orçamento",itens:os.filter(o=>o.status==="recusada"&&o.respondido_em&&agora-Date.parse(o.respondido_em)<7*864e5)},
    {k:"enviar",tit:"Orçamentos prontos para enviar",dica:"manda pelo WhatsApp com o link",itens:os.filter(o=>o.status==="orcamento"&&o.total>0)},
    {k:"cobrar",tit:"Sem resposta há mais de 1 dia",dica:"lembre o cliente",itens:os.filter(o=>o.status==="aguardando"&&o.enviado_em&&agora-Date.parse(o.enviado_em)>864e5)},
    {k:"pronto",tit:"Carro pronto, cliente não avisado",dica:"avise no WhatsApp",itens:os.filter(o=>o.status==="pronto"&&!o.avisado_pronto_em)},
    {k:"atraso",tit:"Previsão de entrega vencida",dica:"",itens:os.filter(o=>["aprovada","em_servico","aguardando_peca"].includes(o.status)&&o.previsao&&o.previsao<hj)},
    {k:"receber",tit:"A receber",dica:"pronto ou entregue com saldo",itens:aReceber()}
  ];
}
function inicio(){
  const os=OF.D.os, hj=U.hoje();
  const abertas=os.filter(o=>OF.ABERTAS.includes(o.status)).length, prontas=os.filter(o=>o.status==="pronto").length;
  const fat=OF.D.movimentos.filter(m=>m.data===hj&&m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0);
  const rec=aReceber().reduce((s,o)=>s+saldo(o),0);
  const gs=pendencias().filter(g=>g.itens.length);
  let h=topo("Início",`<button class="btn prim" id="btnNovaOS">+ Nova OS</button>`);
  h+=`<div class="kpis"><div class="kpi"><small>OS abertas</small><b data-conta="i-abertas" data-fmt="n" data-v="${abertas}">${abertas}</b><span>no balcão agora</span></div>
   <div class="kpi"><small>Prontos para retirar</small><b data-conta="i-prontas" data-fmt="n" data-v="${prontas}">${prontas}</b><span>carros na oficina</span></div>
   <div class="kpi"><small>Recebido hoje</small><b data-conta="i-hoje" data-v="${fat}">${brl(fat)}</b><span>no caixa</span></div>
   <div class="kpi"><small>A receber</small><b data-conta="i-receber" data-v="${rec}">${brl(rec)}</b><span>${aReceber().length} OS com saldo</span></div></div>`;
  h+=gs.length?`<div class="pends">${gs.map(g=>`<div class="pend-g"><h3>${esc(g.tit)} <span class="n">${g.itens.length}</span><small>${esc(g.dica)}</small></h3>
    ${g.itens.slice(0,30).map(o=>itemPend(g.k,o)).join("")}</div>`).join("")}</div>`
   :`<div class="card tudo-ok"><h3>Tudo em dia</h3><p class="muted" style="margin:0">Nenhuma pendência agora. As novidades aparecem aqui sozinhas.</p></div>`;
  $("#main").innerHTML=h;
  $("#btnNovaOS").onclick=()=>abrirOS(null);
  ligarAcoes($("#main"));
}
function itemPend(k,o){
  const b={
    reaprov:`<button class="btn mini zap" data-zap="reaprovar:${o.id}">Pedir nova aprovação</button>`,
    aprov:`<button class="btn mini ok" data-st="${o.id}:em_servico">Começar serviço</button><button class="btn mini zap" data-zap="aprovado:${o.id}">Avisar</button>`,
    recus:`<button class="btn mini" data-abre="${o.id}">Ajustar orçamento</button>`,
    enviar:`<button class="btn mini zap" data-zap="orcamento:${o.id}">Enviar orçamento</button>`,
    cobrar:`<button class="btn mini zap" data-zap="orcamento:${o.id}">Lembrar cliente</button>`,
    pronto:`<button class="btn mini zap" data-zap="pronto:${o.id}">Avisar carro pronto</button>`,
    atraso:`<button class="btn mini" data-abre="${o.id}">Abrir</button>`,
    receber:`<button class="btn mini ok" data-receber="${o.id}">Receber ${brl(saldo(o))}</button>`
  }[k];
  const extra=k==="recus"&&o.motivo_recusa?` · “${esc(o.motivo_recusa)}”`:k==="atraso"?` · previsão ${U.dataCurta(o.previsao)}`:"";
  return `<div class="pend-i" data-k="p-${k}-${o.id}"><div class="txt"><b>OS ${o.numero} · ${esc(o.placa||"sem placa")}</b> ${pill(o.status)}<div class="muted">${esc(o.cliente_nome||"Cliente")} · ${esc(o.veiculo_desc||"")} · ${brl(o.total)}${extra}</div></div>
    <div class="acts">${b}${k!=="atraso"&&k!=="recus"?`<button class="btn mini ghost" data-abre="${o.id}">Abrir</button>`:""}</div></div>`;
}
function ligarAcoes(raiz){
  raiz.querySelectorAll("[data-abre]").forEach(b=>b.onclick=e=>{e.stopPropagation();abrirOS(b.dataset.abre);});
  raiz.querySelectorAll("[data-st]").forEach(b=>b.onclick=async e=>{e.stopPropagation();const [id,st]=b.dataset.st.split(":");await tentar(()=>OF.salvarOS(id,{status:st}),"OS em “"+OF.STATUS[st]+"”.");render();});
  raiz.querySelectorAll("[data-zap]").forEach(b=>b.onclick=e=>{e.stopPropagation();const [tp,id]=b.dataset.zap.split(":");const o=OF.D.os.find(x=>x.id===id);if(!o)return;const j=abrirZapJanela();
    if(tp==="orcamento")enviarOrcamento(o,j); else if(tp==="pronto")avisarPronto(o,j); else if(tp==="reaprovar")pedirReaprovacao(o,j); else mandarZap(j,o,T().msg_aprovado);});
  raiz.querySelectorAll("[data-receber]").forEach(b=>b.onclick=e=>{e.stopPropagation();modalReceber(b.dataset.receber);});
}

/* =========================================================
   BALCÃO DE OS (quadro em tempo real)
   ========================================================= */
const COLUNAS=[["orcamento","Orçamento",["orcamento","recusada"]],["aguardando","Aguardando cliente",["aguardando"]],["aprovada","Aprovada",["aprovada"]],
  ["em_servico","Em serviço",["em_servico"]],["aguardando_peca","Aguardando peça",["aguardando_peca"]],["pronto","Pronto",["pronto"]]];
const bate=o=>{if(!busca)return true;const q=busca.toLowerCase(), qp=normPlaca(busca);return (qp&&o.placa.includes(qp))||String(o.numero)===busca.trim()||(o.cliente_nome||"").toLowerCase().includes(q)||(o.veiculo_desc||"").toLowerCase().includes(q);};
function cardOS(o){
  return `<div class="oscard st-${o.status} ${destaque.has(o.id)?"novo":""}" data-abre="${o.id}" data-k="os-${o.id}"><div class="l1"><b>#${o.numero}</b><span class="pl">${esc(o.placa||"—")}</span><span class="vl">${brl(o.total)}</span></div>
    <div>${esc(o.veiculo_desc||"Veículo")}</div><div class="mt">${esc(o.cliente_nome||"")}${o.mecanico?" · "+esc(o.mecanico):""}</div>
    ${o.status==="recusada"?`<div>${pill("recusada")}</div>`:""}${o.reaprovar?`<div><span class="selo-ofi amarelo">Falta nova aprovação</span></div>`:(o.itens_recusados||[]).length&&o.status!=="recusada"?`<div class="mt">${o.itens_recusados.length} item(ns) recusado(s)</div>`:""}${o.previsao?`<div class="mt">Previsão ${U.dataCurta(o.previsao)}${o.previsao<U.hoje()&&o.status!=="pronto"?' <b class="neg">atrasada</b>':""}</div>`:""}
    ${o.status==="pronto"&&saldo(o)>0.009?`<div class="mt">A receber ${brl(saldo(o))}</div>`:""}</div>`;
}
function balcao(){
  const os=OF.D.os.filter(bate);
  let h=topo("Balcão de OS",`<input class="busca" id="inBusca" placeholder="Buscar placa, cliente ou nº" value="${esc(busca)}"><button class="btn prim" id="btnNovaOS">+ Nova OS</button>`);
  h+=`<div class="kanban">${COLUNAS.map(([k,n,sts])=>{const l=os.filter(o=>sts.includes(o.status)).sort((a,b)=>b.atualizado_em.localeCompare(a.atualizado_em));
    return `<div class="kcol"><h3>${n}<span class="n">${l.length}</span></h3><div class="kb">${l.map(cardOS).join("")||'<div class="muted" style="font-size:12.5px;padding:6px">Nenhuma</div>'}</div></div>`;}).join("")}</div>`;
  const fech=os.filter(o=>["entregue","cancelada"].includes(o.status)).sort((a,b)=>b.atualizado_em.localeCompare(a.atualizado_em));
  h+=`<div class="card" style="margin-top:16px"><div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Entregues e canceladas</h3><button class="btn mini ghost" id="btnFech" style="margin-left:auto">${verFechadas?"Esconder":"Mostrar ("+fech.length+")"}</button></div>
    ${verFechadas?`<div class="scroll-x"><table class="t pilha" style="margin-top:10px"><thead><tr><th>OS</th><th>Placa</th><th>Veículo</th><th>Cliente</th><th>Situação</th><th>Entregue</th><th class="num">Total</th><th class="num">Saldo</th></tr></thead><tbody>
    ${fech.slice(0,200).map(o=>`<tr class="click" data-abre="${o.id}" data-k="f-${o.id}"><td>#${o.numero}</td><td>${esc(o.placa)}</td><td>${esc(o.veiculo_desc)}</td><td>${esc(o.cliente_nome)}</td><td>${pill(o.status)}</td><td>${o.entregue_em?dataHora(o.entregue_em):""}</td><td class="num">${brl(o.total)}</td><td class="num ${saldo(o)>0.009&&o.status==="entregue"?"neg":""}">${o.status==="entregue"?brl(saldo(o)):""}</td></tr>`).join("")}</tbody></table></div>`:""}</div>`;
  $("#main").innerHTML=h;
  const ib=$("#inBusca"); ib.oninput=()=>{busca=ib.value;const pos=ib.selectionStart;balcao();const n=$("#inBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#btnNovaOS").onclick=()=>abrirOS(null);
  $("#btnFech").onclick=()=>{verFechadas=!verFechadas;balcao();};
  ligarAcoes($("#main"));
}

/* =========================================================
   ORDEM DE SERVIÇO (abrir, orçar, aprovar, executar, entregar)
   ========================================================= */
function abrirOS(id){
  if(view==="os"&&osSujo&&!confirm("Sair sem salvar a OS atual?"))return;
  const o=id?OF.D.os.find(x=>x.id===id):null;
  osAtual=o?clone(o):{id:null,status:"orcamento",itens:[],desconto:0,cliente_nome:"",cliente_telefone:"",placa:"",veiculo_desc:"",km:null,defeito:"",diagnostico:"",obs_interna:"",mecanico:"",previsao:null,garantia_dias:90,total:0,pago_valor:0};
  const c=osAtual.cliente_id&&OF.D.clientes.find(x=>x.id===osAtual.cliente_id), v=osAtual.veiculo_id&&OF.D.veiculos.find(x=>x.id===osAtual.veiculo_id);
  osAtual._doc=c?c.documento:""; osAtual._email=c?c.email:"";
  osAtual._marca=v?v.marca:""; osAtual._modelo=v?v.modelo:osAtual.veiculo_desc; osAtual._ano=v?v.ano:""; osAtual._cor=v?v.cor:"";
  osSujo=false; view="os"; render(); window.scrollTo(0,0);
}
// chave de cada item igual à do banco: o id, ou a posição para itens antigos
const chaveItem=(i,k)=>i.id||("#"+(k+1));
const recusado=(o,i,k)=>(o.itens_recusados||[]).includes(chaveItem(i,k));
function totaisOS(o){
  let s=0,p=0; o.itens.forEach((i,k)=>{if(recusado(o,i,k))return;const t=(+i.qtd||0)*(+i.valor||0); if(i.tipo==="peca")p+=t; else s+=t;});
  const d=Math.min(+o.desconto||0,s+p); return {serv:r2(s),pecas:r2(p),desc:r2(d),total:r2(s+p-d)};
}
function editorOS(){
  const o=osAtual; if(!o){view="balcao";return balcao();}
  const t=totaisOS(o), salvo=!!o.id, nota=salvo&&OF.D.notas.filter(n=>n.os_id===o.id).sort((a,b)=>b.criado_em.localeCompare(a.criado_em))[0];
  const cat=[...L().servicos.map(s=>["servico",s]),...L().produtos.map(s=>["peca",s])];
  const etapas=["orcamento","aguardando","aprovada","em_servico","aguardando_peca","pronto","entregue"];
  let h=topo(salvo?`OS #${o.numero}`:"Nova OS",`${salvo?pill(o.status):""}<button class="btn ghost" id="btnVoltar">← Balcão</button>`);
  h+=`<div class="osed"><div style="display:grid;gap:16px;min-width:0">
  <div class="card"><h3>Cliente e veículo</h3><div class="campo-linha">
    <div class="sug"><label>Placa</label><input id="fPlaca" value="${esc(o.placa)}" maxlength="8" placeholder="ABC1D23" style="text-transform:uppercase;font-family:ui-monospace,monospace;font-weight:700;letter-spacing:1px"><div class="lista" id="sugPlaca" hidden></div></div>
    <div><label>Marca</label><input data-f="_marca" value="${esc(o._marca)}" maxlength="40" placeholder="VW"></div>
    <div><label>Modelo</label><input data-f="_modelo" value="${esc(o._modelo)}" maxlength="60" placeholder="Gol 1.6"></div>
    <div><label>Ano</label><input data-f="_ano" value="${esc(o._ano)}" maxlength="9" placeholder="2015/2016"></div>
    <div><label>Cor</label><input data-f="_cor" value="${esc(o._cor)}" maxlength="30"></div>
    <div><label>KM</label><input data-f="km" value="${o.km==null?"":o.km}" inputmode="numeric"></div>
    <div class="sug"><label>Nome do cliente</label><input id="fCli" data-f="cliente_nome" value="${esc(o.cliente_nome)}" maxlength="100" autocomplete="off"><div class="lista" id="sugCli" hidden></div></div>
    <div><label>WhatsApp</label><input data-f="cliente_telefone" value="${esc(o.cliente_telefone)}" inputmode="tel" maxlength="25" placeholder="(42) 99999-9999"></div>
    <div><label>CPF/CNPJ (para a nota)</label><input data-f="_doc" value="${esc(o._doc||"")}" inputmode="numeric" maxlength="18"></div>
    <div><label>E-mail (opcional)</label><input data-f="_email" value="${esc(o._email||"")}" type="email" maxlength="120"></div></div></div>

  <div class="card"><h3>Problema e diagnóstico</h3><div style="display:grid;gap:12px">
    <div><label>O que o cliente relatou</label><textarea data-f="defeito" rows="2" maxlength="1000">${esc(o.defeito)}</textarea></div>
    <div><label>Diagnóstico (aparece para o cliente no link)</label><textarea data-f="diagnostico" rows="3" maxlength="2000">${esc(o.diagnostico)}</textarea></div>
    <div><label>Observação interna (só a oficina vê)</label><textarea data-f="obs_interna" rows="2" maxlength="1000">${esc(o.obs_interna)}</textarea></div></div></div>

  <div class="card scroll-x"><h3>Orçamento: serviços e peças</h3>
    <table class="t itens"><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd</th><th>Valor un.</th><th class="num">Total</th><th></th></tr></thead><tbody>
    ${o.itens.map((i,k)=>`<tr class="${recusado(o,i,k)?"it-recusado":""}"><td style="width:110px"><select data-it="${k}:tipo"><option value="servico" ${i.tipo!=="peca"?"selected":""}>Serviço</option><option value="peca" ${i.tipo==="peca"?"selected":""}>Peça</option></select></td>
      <td><input data-it="${k}:descricao" placeholder="Descrição" value="${esc(i.descricao)}" maxlength="160"></td><td class="n"><input data-it="${k}:qtd" placeholder="Qtd" title="Quantidade" value="${String(i.qtd).replace(".",",")}" inputmode="decimal"></td>
      <td class="v"><input data-it="${k}:valor" placeholder="Valor" title="Valor unitário" value="${(+i.valor||0).toFixed(2).replace(".",",")}" inputmode="decimal"></td><td class="t" id="itT${k}">${brl((+i.qtd||0)*(+i.valor||0))}${recusado(o,i,k)?`<div class="tag-rec">Recusado pelo cliente</div>`:""}</td>
      <td class="num"><button class="btn mini ghost" data-rmit="${k}">✕</button></td></tr>`).join("")||`<tr><td colspan="6" class="muted">Nenhum item ainda.</td></tr>`}</tbody></table>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center"><button class="btn mini" data-addit="servico">+ Serviço</button><button class="btn mini" data-addit="peca">+ Peça</button>
      ${cat.length?`<select id="selCat" style="max-width:300px"><option value="">Adicionar do catálogo…</option>${cat.map(([tp,s],k)=>`<option value="${k}">${tp==="peca"?"Peça":"Serviço"}: ${esc(s.nome)} · ${brl(s.preco)}</option>`).join("")}</select>`:""}
      <label style="margin:0 0 0 auto;display:flex;align-items:center;gap:8px;white-space:nowrap">Desconto (R$) <input data-f="desconto" value="${(+o.desconto||0).toFixed(2).replace(".",",")}" inputmode="decimal" style="width:110px"></label></div></div>

  <div class="card"><h3>Execução</h3><div class="campo-linha">
    <div><label>Mecânico responsável</label><input data-f="mecanico" value="${esc(o.mecanico)}" maxlength="60"></div>
    <div><label>Previsão de entrega</label><input data-f="previsao" type="date" value="${o.previsao||""}"></div>
    <div><label>Garantia (dias)</label><input data-f="garantia_dias" value="${o.garantia_dias}" inputmode="numeric"></div></div>
    ${salvo?trilhaOS(o):""}
    ${salvo?`<label style="margin-top:14px">Etapa (o cliente vê no link na hora)</label><div class="etapas">${etapas.map(s=>`<button data-etapa="${s}" class="${o.status===s?"on":""}">${OF.STATUS[s]}</button>`).join("")}<button data-etapa="cancelada" class="${o.status==="cancelada"?"on":""}">Cancelada</button></div>`:""}
    ${seloAprovacao(o)}
    ${o.respondido_em&&!(o.aprovacoes||[]).length?`<p class="muted" style="margin:10px 0 0;font-size:13px">${o.status==="recusada"?"Recusado":"Respondido"} pelo cliente (${esc(o.respondido_por)}) em ${dataHora(o.respondido_em)}${o.motivo_recusa?": “"+esc(o.motivo_recusa)+"”":""}.</p>`:""}</div>
  </div>

  <div class="lado"><div class="card"><div class="resumo"><div><span>Serviços</span><b id="rServ">${brl(t.serv)}</b></div><div><span>Peças</span><b id="rPec">${brl(t.pecas)}</b></div>
    <div><span>Desconto</span><b id="rDesc">${t.desc?"− "+brl(t.desc):"—"}</b></div><div class="tot"><span>Total</span><span id="rTot">${brl(t.total)}</span></div>
    ${salvo?`<div><span>Recebido</span><b class="pos">${brl(o.pago_valor)}</b></div><div><span>Saldo</span><b class="${saldo(o)>0.009?"neg":""}">${brl(Math.max(0,saldo(o)))}</b></div>`:""}</div></div>
  <div class="card acoes-os"><button class="btn prim" id="btnSalvarOS">${salvo?"Salvar alterações":"Criar OS"}</button>
    ${salvo&&M().link_os&&["orcamento","aguardando","recusada"].includes(o.status)?`<button class="btn zap" id="btnZapOrc">Enviar orçamento no WhatsApp</button>`:""}
    ${salvo&&M().link_os&&o.reaprovar?`<button class="btn zap" id="btnZapReaprovar">Pedir nova aprovação no WhatsApp</button>`:""}
    ${salvo&&["aprovada","em_servico","aguardando_peca","pronto"].includes(o.status)?`<button class="btn zap" id="btnZapPronto">Avisar “carro pronto”</button>`:""}
    ${salvo&&M().caixa&&saldo(o)>0.009?`<button class="btn ok" id="btnReceber">Receber pagamento</button>`:""}
    ${salvo&&M().notas?(nota&&nota.status!=="erro"&&nota.status!=="cancelada"?`<button class="btn" id="btnVerNota">Nota ${esc(nota.status)}${nota.numero?" nº "+esc(nota.numero):""}</button>`:`<button class="btn" id="btnNota">Emitir nota de serviço</button>`):""}
    ${salvo&&M().link_os?`<div class="linkbox"><input id="lnkOS" readonly value="${esc(OF.linkOS(o))}"><button class="btn" id="btnCopiarOS">Copiar</button></div>`:""}
    ${salvo?`<button class="btn ghost" id="btnImprimir">Imprimir OS</button>`:""}
    ${salvo&&ehDono()?`<button class="btn bad" id="btnApagarOS">Apagar OS</button>`:""}</div>
  ${salvo?`<p class="muted" style="font-size:12px;margin:0">Criada em ${dataHora(o.criado_em)}${o.enviado_em?" · orçamento enviado "+dataHora(o.enviado_em):""}${o.pronto_em?" · pronta "+dataHora(o.pronto_em):""}${o.entregue_em?" · entregue "+dataHora(o.entregue_em):""}</p>`:""}</div></div>`;
  $("#main").innerHTML=h+impressaoOS(o,t);
  ligarEditor();
}
// barra que avança de orçamento até entregue (anima.js anima a mudança)
function trilhaOS(o){
  const NV={orcamento:0,aguardando:0,recusada:0,aprovada:1,em_servico:2,aguardando_peca:2,pronto:3,entregue:4,cancelada:4};
  const ROT=["Orçamento","Aprovada","Em serviço","Pronto","Entregue"], nv=NV[o.status]??0;
  const p=o.status==="cancelada"?1:o.status==="aguardando"?.2:o.status==="aguardando_peca"?.62:(nv+.5)/5+(nv===4?.1:0);
  const cor=["cancelada","recusada"].includes(o.status)?"bad":["pronto","entregue"].includes(o.status)?"ok":"";
  return `<div style="margin-top:14px"><label>Andamento</label><div class="efa-trilha ${cor}" data-prog="os-${o.id}" data-p="${Math.min(1,p)}"><i style="width:${Math.min(1,p)*100}%"></i></div>
    <div class="efa-trilha-rot">${ROT.map((r,i)=>`<span class="${o.status!=="cancelada"&&i<=nv?"on":""}">${r}</span>`).join("")}</div></div>`;
}
// selo da última resposta do cliente (verde) ou aviso de que a oficina mudou depois do sim (amarelo)
function seloAprovacao(o){
  const ap=(o.aprovacoes||[])[ (o.aprovacoes||[]).length-1 ]; if(!ap)return "";
  const tot=(ap.itens||[]).length, sim=(ap.itens||[]).filter(i=>i.aprovado).length;
  const linha=`${ap.aprovou?(ap.nova?"Mudanças aprovadas":"Aprovado"):"Recusado"} por ${esc(ap.por)} em ${dataHora(ap.em)} · ${brl(ap.total)}${ap.aprovou&&sim<tot?` · ${sim} de ${tot} itens`:""}${ap.aprovou?"":(o.motivo_recusa?": “"+esc(o.motivo_recusa)+"”":"")}`;
  if(o.reaprovar)return `<div class="selo-ofi amarelo bloco"><b>Você mudou o orçamento depois da aprovação</b><span>Última aprovação: <s>${brl(ap.total)}</s> · agora ${brl(o.total)}. O cliente precisa aprovar de novo pelo link.</span></div>`;
  return `<div class="selo-ofi ${ap.aprovou?"verde":"vermelho"} bloco"><b>${ap.aprovou?"✓ ":"✕ "}${linha}</b></div>`;
}
function atualizaTotais(){
  const t=totaisOS(osAtual);
  $("#rServ").textContent=brl(t.serv);$("#rPec").textContent=brl(t.pecas);$("#rDesc").textContent=t.desc?"− "+brl(t.desc):"—";$("#rTot").textContent=brl(t.total);
  osAtual.itens.forEach((i,k)=>{const c=$("#itT"+k);if(c)c.textContent=brl((+i.qtd||0)*(+i.valor||0));});
}
function ligarEditor(){
  const o=osAtual, m=$("#main");
  const sujo=()=>{osSujo=true;};
  $("#btnVoltar").onclick=()=>{if(osSujo&&!confirm("Sair sem salvar a OS?"))return;osAtual=null;osSujo=false;view="balcao";render();};
  m.querySelectorAll("[data-f]").forEach(i=>i.oninput=()=>{const k=i.dataset.f;let v=i.value;
    if(k==="km")v=v.replace(/\D/g,"")===""?null:Math.min(3000000,+v.replace(/\D/g,""));
    else if(k==="garantia_dias")v=Math.max(0,Math.min(3650,+v.replace(/\D/g,"")||0));
    else if(k==="desconto")v=Math.max(0,decimal(v));
    else if(k==="previsao")v=v||null;
    o[k]=v; sujo(); if(k==="desconto")atualizaTotais();});
  m.querySelectorAll("[data-it]").forEach(i=>{const ev=i.tagName==="SELECT"?"onchange":"oninput";i[ev]=()=>{const [k,c]=i.dataset.it.split(":");
    o.itens[+k][c]=c==="qtd"||c==="valor"?Math.max(0,decimal(i.value)):i.value; sujo(); atualizaTotais();};});
  m.querySelectorAll("[data-rmit]").forEach(b=>b.onclick=()=>{o.itens.splice(+b.dataset.rmit,1);sujo();editorOS();});
  m.querySelectorAll("[data-addit]").forEach(b=>b.onclick=()=>{o.itens.push({id:U.uid(),tipo:b.dataset.addit,descricao:"",qtd:1,valor:0});sujo();editorOS();
    const ins=m.ownerDocument.querySelectorAll('[data-it$=":descricao"]');ins.length&&ins[ins.length-1].focus();});
  const sc=$("#selCat"); if(sc)sc.onchange=()=>{if(sc.value==="")return;const cat=[...L().servicos.map(s=>["servico",s]),...L().produtos.map(s=>["peca",s])];const [tp,s]=cat[+sc.value];
    o.itens.push({id:U.uid(),tipo:tp,descricao:s.nome,qtd:1,valor:s.preco});sujo();editorOS();};
  // placa: acha o veículo já cadastrado e o dono
  const ip=$("#fPlaca"), sp=$("#sugPlaca");
  ip.oninput=()=>{const p=normPlaca(ip.value);ip.value=p;o.placa=p;sujo();
    const l=p.length>=2?OF.D.veiculos.filter(v=>v.placa.startsWith(p)).slice(0,8):[];
    sp.innerHTML=l.map(v=>{const c=OF.D.clientes.find(x=>x.id===v.cliente_id);return `<button type="button" data-v="${v.id}"><b>${esc(v.placa)}</b> · ${esc([v.marca,v.modelo].filter(Boolean).join(" "))}${c?" · "+esc(c.nome):""}</button>`;}).join("");sp.hidden=!l.length;};
  sp.onclick=e=>{const b=e.target.closest("[data-v]");if(!b)return;usarVeiculo(OF.D.veiculos.find(v=>v.id===b.dataset.v));};
  ip.onblur=()=>setTimeout(()=>{sp.hidden=true;const v=OF.D.veiculos.find(x=>x.placa===o.placa);if(v&&o.veiculo_id!==v.id)usarVeiculo(v);},200);
  const ic=$("#fCli"), scl=$("#sugCli");
  ic.addEventListener("input",()=>{const q=ic.value.trim().toLowerCase();o.cliente_id=null;
    const l=q.length>=2?OF.D.clientes.filter(c=>c.nome.toLowerCase().includes(q)||c.telefone.replace(/\D/g,"").includes(q.replace(/\D/g,"")||"#")).slice(0,8):[];
    scl.innerHTML=l.map(c=>`<button type="button" data-c="${c.id}"><b>${esc(c.nome)}</b>${c.telefone?" · "+esc(c.telefone):""}</button>`).join("");scl.hidden=!l.length;});
  scl.onclick=e=>{const b=e.target.closest("[data-c]");if(!b)return;usarCliente(OF.D.clientes.find(c=>c.id===b.dataset.c));editorOS();};
  ic.addEventListener("blur",()=>setTimeout(()=>{scl.hidden=true;},200));
  m.querySelectorAll("[data-etapa]").forEach(b=>b.onclick=async()=>{const st=b.dataset.etapa;
    if(st==="cancelada"&&!confirm("Cancelar esta OS?"))return;
    if(st==="entregue"&&saldo(Object.assign({},o,{total:totaisOS(o).total}))>0.009&&!confirm("Ainda tem "+brl(saldo(o))+" a receber. Marcar como entregue mesmo assim?"))return;
    o.status=st; await salvarOS(); });
  $("#btnSalvarOS").onclick=()=>salvarOS();
  const bz=$("#btnZapOrc"); if(bz)bz.onclick=async()=>{const j=abrirZapJanela();const ok=await salvarOS(true);if(!ok){j&&j.close();return;}enviarOrcamento(OF.D.os.find(x=>x.id===o.id),j);};
  const brp=$("#btnZapReaprovar"); if(brp)brp.onclick=async()=>{const j=abrirZapJanela();if(osSujo){const ok=await salvarOS(true);if(!ok){j&&j.close();return;}}pedirReaprovacao(OF.D.os.find(x=>x.id===o.id),j);};
  const bp=$("#btnZapPronto"); if(bp)bp.onclick=async()=>{const j=abrirZapJanela();const ok=await salvarOS(true);if(!ok){j&&j.close();return;}avisarPronto(OF.D.os.find(x=>x.id===o.id),j);};
  const br=$("#btnReceber"); if(br)br.onclick=async()=>{if(osSujo&&!(await salvarOS(true)))return;modalReceber(o.id);};
  const bn=$("#btnNota"); if(bn)bn.onclick=async()=>{if(osSujo&&!(await salvarOS(true)))return;emitirNota(o.id);};
  const bv=$("#btnVerNota"); if(bv)bv.onclick=()=>{view="notas";osAtual=null;render();};
  const bc=$("#btnCopiarOS"); if(bc)bc.onclick=()=>navigator.clipboard.writeText($("#lnkOS").value).then(()=>toast("Link copiado."));
  const bi=$("#btnImprimir"); if(bi)bi.onclick=()=>{document.body.classList.add("imprimindo");window.print();setTimeout(()=>document.body.classList.remove("imprimindo"),500);};
  const ba=$("#btnApagarOS"); if(ba)ba.onclick=async()=>{if(!confirm("Apagar a OS #"+o.numero+"? Isso não tem volta. Para guardar o histórico, prefira “Cancelada”."))return;
    const r=await tentar(()=>OF.apagarOS(o.id),"OS apagada."); if(r!==null){osAtual=null;osSujo=false;view="balcao";render();}};
}
function usarVeiculo(v){
  if(!v)return; const o=osAtual;
  o.veiculo_id=v.id;o.placa=v.placa;o._marca=v.marca;o._modelo=v.modelo;o._ano=v.ano;o._cor=v.cor;if(v.km!=null&&o.km==null)o.km=v.km;
  const c=v.cliente_id&&OF.D.clientes.find(x=>x.id===v.cliente_id); if(c&&!o.cliente_nome)usarCliente(c);
  osSujo=true; editorOS(); toast("Veículo já cadastrado: dados preenchidos.");
}
function usarCliente(c){const o=osAtual;o.cliente_id=c.id;o.cliente_nome=c.nome;o.cliente_telefone=c.telefone;o._doc=c.documento;o._email=c.email;osSujo=true;}

// grava cliente, veículo e a OS (nessa ordem). silencioso=true quando outra ação vem em seguida
async function salvarOS(silencioso){
  const o=osAtual, novo=!o.id;
  const doc=String(o._doc||"").replace(/\D/g,"");
  if(doc&&doc.length!==11&&doc.length!==14){toast("CPF/CNPJ precisa ter 11 ou 14 números.");return false;}
  if(o.placa&&!placaOk(o.placa)){toast("Placa inválida. Use ABC1234 ou ABC1D23.");return false;}
  if(!o.cliente_nome.trim()&&!o.placa){toast("Coloque pelo menos o nome do cliente ou a placa.");return false;}
  const btn=$("#btnSalvarOS"); if(btn)btn.disabled=true;
  const r=await tentar(async()=>{
    // cliente
    let cid=o.cliente_id||null;
    const dadosC={nome:o.cliente_nome.trim()||"Cliente",telefone:o.cliente_telefone.trim(),documento:doc,email:String(o._email||"").trim()};
    if(cid){const c=OF.D.clientes.find(x=>x.id===cid);if(c&&(c.nome!==dadosC.nome||c.telefone!==dadosC.telefone||c.documento!==dadosC.documento||c.email!==dadosC.email))await OF.salvarCliente(cid,dadosC);}
    else if(o.cliente_nome.trim()){cid=(await OF.novoCliente(dadosC)).id;}
    // veículo
    let vid=o.veiculo_id||null;
    if(o.placa){
      const dadosV={placa:o.placa,marca:String(o._marca||"").trim(),modelo:String(o._modelo||"").trim(),ano:String(o._ano||"").trim(),cor:String(o._cor||"").trim(),cliente_id:cid};
      if(o.km!=null)dadosV.km=o.km;
      const ja=OF.D.veiculos.find(v=>v.placa===o.placa);
      if(ja){vid=ja.id;await OF.salvarVeiculo(ja.id,dadosV);} else vid=(await OF.novoVeiculo(dadosV)).id;
    }
    const desc=[o._marca,o._modelo,o._ano].map(x=>String(x||"").trim()).filter(Boolean).join(" ");
    const row={cliente_id:cid,veiculo_id:vid,cliente_nome:o.cliente_nome.trim(),cliente_telefone:o.cliente_telefone.trim(),placa:o.placa||"",veiculo_desc:desc.slice(0,120),
      km:o.km,defeito:o.defeito,diagnostico:o.diagnostico,obs_interna:o.obs_interna,
      itens:o.itens.filter(i=>String(i.descricao).trim()||+i.valor).map(i=>({id:i.id||U.uid(),tipo:i.tipo==="peca"?"peca":"servico",descricao:String(i.descricao).trim().slice(0,160)||"Item",qtd:+i.qtd||1,valor:r2(i.valor)})),
      desconto:r2(o.desconto),mecanico:o.mecanico.trim(),previsao:o.previsao||null,garantia_dias:+o.garantia_dias||0,status:o.status};
    return novo?OF.novaOS(row):OF.salvarOS(o.id,row);
  },silencioso?null:(novo?"OS criada.":"OS salva."));
  if(btn)btn.disabled=false;
  if(!r)return false;
  osSujo=false; abrirOS(r.id); return true;
}
function impressaoOS(o,t){
  if(!o.id)return"";
  const l=L();
  return `<div class="impressao"><div class="cab">${OF.logo()?`<img src="${esc(OF.logo())}" alt="">`:""}<div><b style="font-size:16px">${esc(l.nome)}</b><br>${esc(l.endereco)} ${esc(l.cidade)}<br>${esc(l.telefone)}${l.fiscal.cnpj?" · CNPJ "+esc(l.fiscal.cnpj):""}</div>
    <div style="margin-left:auto;text-align:right"><b style="font-size:16px">${esc(l.textos.titulo_os)} #${o.numero}</b><br>${dataHora(o.criado_em)}<br>${esc(OF.STATUS[o.status])}</div></div>
    <p><b>Cliente:</b> ${esc(o.cliente_nome)} ${esc(o.cliente_telefone)} &nbsp; <b>Veículo:</b> ${esc(o.veiculo_desc)} &nbsp; <b>Placa:</b> ${esc(o.placa)} &nbsp; <b>KM:</b> ${o.km==null?"":o.km}</p>
    ${o.defeito?`<p><b>Relato:</b> ${esc(o.defeito)}</p>`:""}${o.diagnostico?`<p><b>Diagnóstico:</b> ${esc(o.diagnostico)}</p>`:""}
    <table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd</th><th>Valor un.</th><th>Total</th></tr></thead><tbody>${o.itens.map((i,k)=>`<tr${recusado(o,i,k)?' style="text-decoration:line-through;color:#888"':""}><td>${i.tipo==="peca"?"Peça":"Serviço"}</td><td>${esc(i.descricao)}${recusado(o,i,k)?" (não aprovado)":""}</td><td>${i.qtd}</td><td>${brl(i.valor)}</td><td>${brl(i.qtd*i.valor)}</td></tr>`).join("")}</tbody></table>
    <p style="text-align:right">Serviços ${brl(t.serv)} · Peças ${brl(t.pecas)}${t.desc?" · Desconto "+brl(t.desc):""} · <b>Total ${brl(t.total)}</b></p>
    <p>Garantia dos serviços: ${o.garantia_dias} dias.${o.previsao?" Previsão de entrega: "+U.dataCurta(o.previsao)+".":""}</p>
    <div class="ass"><div>${esc(l.nome)}</div><div>Cliente</div></div></div>`;
}

/* --- receber pagamento (vai para o caixa) --- */
function modalReceber(id){
  const o=OF.D.os.find(x=>x.id===id); if(!o)return;
  modal(`<h2>Receber · OS #${o.numero}</h2><div class="campos"><p class="muted" style="margin:0">${esc(o.cliente_nome)} · ${esc(o.placa)} · total ${brl(o.total)} · já recebido ${brl(o.pago_valor)}</p>
    <div><label>Valor</label><input id="mVal" inputmode="decimal" value="${saldo(o).toFixed(2).replace(".",",")}"></div>
    <div><label>Forma</label><div class="formas" id="mFormas">${Object.keys(FORMAS).map((f,i)=>`<button type="button" data-fm="${f}" class="${i===0?"on":""}">${FORMAS[f]}</button>`).join("")}</div></div>
    <label class="chk"><input type="checkbox" id="mEntregue" ${o.status==="pronto"?"checked":""}> Marcar o carro como entregue</label></div>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn ok" id="mOk">Receber</button></div>`,()=>{
    let forma="pix"; $("#mFormas").onclick=e=>{const b=e.target.closest("[data-fm]");if(!b)return;forma=b.dataset.fm;document.querySelectorAll("#mFormas button").forEach(x=>x.classList.toggle("on",x===b));};
    $("#mOk").onclick=async()=>{const v=dinheiro($("#mVal").value);if(!(v>0)){toast("Valor inválido.");return;}
      if(v>saldo(o)+0.009&&!confirm("Valor maior que o saldo ("+brl(saldo(o))+"). Lançar assim mesmo?"))return;
      $("#mOk").disabled=true;
      const ok=await tentar(()=>OF.addMovimento({data:U.hoje(),hora:U.hhmm(U.agoraMin()),tipo:"entrada",categoria:"Ordem de serviço",descricao:"OS #"+o.numero+" · "+o.placa,cliente:o.cliente_nome,valor:v,forma,osId:o.id}),window.EFA?"":"Recebido "+brl(v)+".");
      if(ok&&$("#mEntregue").checked)await tentar(()=>OF.salvarOS(o.id,{status:"entregue"}));
      fecharModal(); if(view==="os")abrirOS(o.id); else render();
      if(ok&&window.EFA)EFA.feito("Recebido "+brl(v),"OS #"+o.numero+(o.placa?" · "+o.placa:""));};
  });
}

/* --- nota fiscal --- */
async function emitirNota(osId){
  const f=L().fiscal; if(!f.cnpj||!f.codigo_servico||f.aliquota_iss==null||f.aliquota_iss===""){toast(OF.erroAmigavel("FISCAL_INCOMPLETO"));return;}
  const o=OF.D.os.find(x=>x.id===osId); if(!o)return;
  if(!confirm(`Emitir NFS-e de ${brl(o.total_servicos-Math.min(o.desconto,o.total_servicos))} (serviços da OS #${o.numero}) para ${o.cliente_nome||"consumidor"}?`))return;
  toast("Enviando a nota…");
  const r=await tentar(()=>OF.emitirNota(osId),"Nota enviada para a prefeitura. Acompanhe em Notas fiscais.");
  if(r&&view==="os")abrirOS(osId);
}

/* =========================================================
   CLIENTES E VEÍCULOS (histórico por placa)
   ========================================================= */
function clientes(){
  const q=busca.trim().toLowerCase(), qp=normPlaca(busca);
  const vs=OF.D.veiculos, os=OF.D.os;
  const lista=OF.D.clientes.filter(c=>!q||c.nome.toLowerCase().includes(q)||c.telefone.replace(/\D/g,"").includes(q.replace(/\D/g,"")||"#")||vs.some(v=>v.cliente_id===c.id&&qp&&v.placa.includes(qp)));
  let h=topo("Clientes e veículos",`<input class="busca" id="inBusca" placeholder="Buscar nome, telefone ou placa" value="${esc(busca)}"><button class="btn" id="btnNovoCli">+ Cliente</button>`);
  h+=`<div class="cards clientes" style="grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:start"><div class="card scroll-x lista-cli"><table class="t pilha tcli"><thead><tr><th>Cliente</th><th>WhatsApp</th><th>Veículos</th><th class="num">OS</th><th class="num">Total gasto</th></tr></thead><tbody>
    ${lista.slice(0,300).map(c=>{const vc=vs.filter(v=>v.cliente_id===c.id), oc=os.filter(o=>o.cliente_id===c.id&&o.status==="entregue");
      return `<tr class="click" data-cli="${c.id}" ${clienteSel===c.id?'style="background:var(--accent-soft)"':""}><td class="nm"><b>${esc(c.nome)}</b></td><td class="fn">${esc(c.telefone)}</td><td class="pl">${vc.map(v=>`<span class="chip">${esc(v.placa)}</span>`).join(" ")}</td><td class="num qt">${os.filter(o=>o.cliente_id===c.id).length}<span class="rot"> OS</span></td><td class="num tg">${brl(oc.reduce((s,o)=>s+o.total,0))}</td></tr>`;}).join("")||`<tr><td colspan="5" class="muted">Nenhum cliente${q?" com essa busca":" ainda: eles entram sozinhos ao criar uma OS"}.</td></tr>`}</tbody></table></div>
    <div id="detCli">${detalheCliente()}</div></div>`;
  $("#main").innerHTML=h;
  const ib=$("#inBusca"); ib.oninput=()=>{busca=ib.value;const pos=ib.selectionStart;clientes();const n=$("#inBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#main").querySelectorAll("[data-cli]").forEach(tr=>tr.onclick=()=>{clienteSel=tr.dataset.cli;clientes();if(matchMedia("(max-width:760px)").matches)$("#detCli").scrollIntoView({behavior:"smooth",block:"start"});});
  $("#btnNovoCli").onclick=()=>modalCliente(null);
  ligarDetalhe();
}
function detalheCliente(){
  const c=clienteSel&&OF.D.clientes.find(x=>x.id===clienteSel);
  if(!c)return `<div class="card"><p class="muted" style="margin:0">Toque num cliente para ver os veículos e todo o histórico de serviços.</p></div>`;
  const vs=OF.D.veiculos.filter(v=>v.cliente_id===c.id), os=OF.D.os.filter(o=>o.cliente_id===c.id).sort((a,b)=>b.criado_em.localeCompare(a.criado_em));
  return `<div class="card"><div style="display:flex;gap:8px 10px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">${esc(c.nome)}</h3><button class="btn mini" id="btnEdCli" style="margin-left:auto">Editar</button>
    ${c.telefone?`<a class="btn mini zap" target="_blank" rel="noopener" href="${esc(OF.linkZap(c.telefone,"Olá, "+c.nome.split(" ")[0]+"!"))}">WhatsApp</a>`:""}</div>
    <p class="muted" style="font-size:13px">${esc(c.telefone)}${c.documento?" · "+esc(c.documento):""}${c.email?" · "+esc(c.email):""}</p>
    <h3 style="font-size:14px">Veículos</h3><div class="hist">${vs.map(v=>`<div class="h" data-vei="${v.id}"><span class="chip on">${esc(v.placa)}</span>${esc([v.marca,v.modelo,v.ano].filter(Boolean).join(" "))}<span class="muted" style="margin-left:auto">${v.km!=null?v.km.toLocaleString("pt-BR")+" km":""}</span></div>`).join("")||'<span class="muted">Nenhum</span>'}</div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn mini prim" id="btnOSCli">+ Nova OS para este cliente</button></div>
    <h3 style="font-size:14px;margin-top:16px">Histórico de serviços</h3><div class="hist">${os.map(o=>`<div class="h" data-abre="${o.id}"><b>#${o.numero}</b> ${U.dataCurta(o.criado_em.slice(0,10))}/${o.criado_em.slice(2,4)} · ${esc(o.placa)} ${pill(o.status)}<span style="margin-left:auto">${brl(o.total)}</span>
      <div class="muted" style="width:100%;font-size:12.5px">${esc(o.itens.map(i=>i.descricao).join(", ").slice(0,140))}</div></div>`).join("")||'<span class="muted">Nenhuma OS ainda</span>'}</div></div>`;
}
function ligarDetalhe(){
  ligarAcoes($("#detCli"));
  const c=clienteSel&&OF.D.clientes.find(x=>x.id===clienteSel); if(!c)return;
  $("#btnEdCli").onclick=()=>modalCliente(c);
  $("#btnOSCli").onclick=()=>{abrirOS(null);usarCliente(c);const v=OF.D.veiculos.find(x=>x.cliente_id===c.id);if(v)usarVeiculo(v);else editorOS();};
  $("#detCli").querySelectorAll("[data-vei]").forEach(d=>d.onclick=()=>modalVeiculo(OF.D.veiculos.find(v=>v.id===d.dataset.vei)));
}
function modalCliente(c){
  modal(`<h2>${c?"Editar cliente":"Novo cliente"}</h2><div class="campos"><div><label>Nome</label><input id="mNome" value="${esc(c?c.nome:"")}" maxlength="100"></div>
    <div><label>WhatsApp</label><input id="mFone" value="${esc(c?c.telefone:"")}" inputmode="tel" maxlength="25"></div>
    <div><label>CPF/CNPJ</label><input id="mDoc" value="${esc(c?c.documento:"")}" inputmode="numeric" maxlength="18"></div>
    <div><label>E-mail</label><input id="mEmail" value="${esc(c?c.email:"")}" type="email" maxlength="120"></div>
    <div><label>Observações</label><textarea id="mObs" rows="2" maxlength="500">${esc(c?c.obs:"")}</textarea></div></div>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="mOk">Salvar</button></div>`,()=>{
    $("#mOk").onclick=async()=>{const d={nome:$("#mNome").value.trim(),telefone:$("#mFone").value.trim(),documento:$("#mDoc").value.replace(/\D/g,""),email:$("#mEmail").value.trim(),obs:$("#mObs").value.trim()};
      if(!d.nome){toast("Digite o nome.");return;}
      const r=await tentar(()=>c?OF.salvarCliente(c.id,d):OF.novoCliente(d),"Cliente salvo."); if(r){clienteSel=r.id;fecharModal();clientes();}};
  });
}
function modalVeiculo(v){
  if(!v)return;
  modal(`<h2>Veículo ${esc(v.placa)}</h2><div class="campos"><div class="grid2"><div><label>Marca</label><input id="mMarca" value="${esc(v.marca)}" maxlength="40"></div><div><label>Modelo</label><input id="mModelo" value="${esc(v.modelo)}" maxlength="60"></div></div>
    <div class="grid3"><div><label>Ano</label><input id="mAno" value="${esc(v.ano)}" maxlength="9"></div><div><label>Cor</label><input id="mCor" value="${esc(v.cor)}" maxlength="30"></div><div><label>KM</label><input id="mKm" value="${v.km==null?"":v.km}" inputmode="numeric"></div></div>
    <div><label>Dono</label><select id="mDono"><option value="">—</option>${OF.D.clientes.map(c=>`<option value="${c.id}" ${c.id===v.cliente_id?"selected":""}>${esc(c.nome)}</option>`).join("")}</select></div></div>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="mOk">Salvar</button></div>`,()=>{
    $("#mOk").onclick=async()=>{const km=$("#mKm").value.replace(/\D/g,"");const r=await tentar(()=>OF.salvarVeiculo(v.id,{marca:$("#mMarca").value.trim(),modelo:$("#mModelo").value.trim(),ano:$("#mAno").value.trim(),cor:$("#mCor").value.trim(),km:km===""?null:+km,cliente_id:$("#mDono").value||null}),"Veículo salvo.");
      if(r){fecharModal();clientes();}};
  });
}

/* =========================================================
   CATÁLOGO E VENDA NO BALCÃO (peças com foto → caixa)
   Toca na peça, monta a venda, escolhe a forma e fecha:
   vira uma entrada "Venda de peça" no Caixa e baixa o estoque.
   ========================================================= */
let carrinho=[], catFiltro="", catBusca="", vForma="pix", vCliente="", vDesc="", vRecebido="", vCartAberto=false;
const FORMAS_VENDA=["pix","dinheiro","debito","credito","boleto"];
const prodDe=id=>(L().produtos||[]).find(p=>p.id===id);
const noCarrinho=id=>{const x=carrinho.find(c=>c.id===id);return x?x.qtd:0;};
const estoqueDe=p=>p.estoque==null?99:Math.max(0,+p.estoque||0);
const tituloDe=p=>p.titulo||p.nome;
function totaisVenda(){const sub=r2(carrinho.reduce((s,c)=>s+c.qtd*c.preco,0)),desc=Math.min(dinheiro(vDesc),sub);return {sub,desc,total:r2(sub-desc),itens:carrinho.reduce((s,c)=>s+c.qtd,0)};}
function catalogo(){
  const ps=L().produtos||[], marcas=[...new Set(ps.map(p=>p.marca).filter(Boolean))];
  let h=topo("Catálogo e venda",`<button class="btn" id="vIrCaixa">Ver o caixa de hoje</button>`);
  h+=`<div class="vnd"><div class="vnd-esq">
    <div class="vbusca"><input id="catBusca" type="search" placeholder="Buscar por peça ou código" value="${esc(catBusca)}" autocomplete="off">
      <div class="chips" id="catChips">${["",...marcas].map(m=>`<button class="chip ${catFiltro===m?"on":""}" data-marca="${esc(m)}">${m?esc(m):"Todas"}</button>`).join("")}</div></div>
    <div class="vgrade" id="vGrade"></div></div>
    <div class="vnd-cart" id="vCart"></div></div>
    <div class="vnd-barra" id="vBarra"></div>`;
  $("#main").innerHTML=h;
  $("#vIrCaixa").onclick=()=>{view="caixa";render();window.scrollTo(0,0);};
  $("#catBusca").oninput=e=>{catBusca=e.target.value;grade();};
  $("#catChips").onclick=e=>{const b=e.target.closest("[data-marca]");if(!b)return;catFiltro=b.dataset.marca;$("#catChips").querySelectorAll(".chip").forEach(c=>c.classList.toggle("on",c===b));grade();};
  $("#vGrade").onclick=e=>{const b=e.target.closest("[data-add],[data-mais],[data-menos]");if(!b)return;mexer(b.dataset.add||b.dataset.mais,b.dataset.menos?-1:1,b.dataset.menos);};
  grade(); cart();
}
function grade(){
  const g=$("#vGrade");if(!g)return;
  const q=catBusca.trim().toLowerCase();
  const ps=(L().produtos||[]).filter(p=>(!catFiltro||p.marca===catFiltro)&&(!q||[p.nome,p.titulo,p.codigo,p.modelo,p.marca].join(" ").toLowerCase().includes(q)));
  g.innerHTML=ps.map(p=>{const q=noCarrinho(p.id),est=estoqueDe(p),livre=est-q;
    return `<div class="vcard ${q?"sel":""} ${est<=0?"esg":""}" data-k="v-${esc(p.id)}">
      <div class="vfoto">${p.foto?`<img src="${esc(p.foto)}" alt="" loading="lazy">`:""}${p.marca?`<span class="vmarca">${esc(p.marca)}</span>`:""}${q?`<span class="vqtd">${q}</span>`:""}</div>
      <div class="vinfo"><small>Cód. ${esc(p.codigo||"—")}${p.estado?" · "+esc(p.estado):""}</small><b>${esc(tituloDe(p))}</b><span class="muted">${esc(p.modelo||"")}</span>
        <div class="vrod"><strong>${+p.preco>0?brl(p.preco):"Sob consulta"}</strong><span class="vest ${livre<=1?"pouco":""}">${est<=0?"Sem estoque":livre<=0?"Tudo na venda":livre===1?"Última peça":livre+" em estoque"}</span></div>
        ${q?`<div class="vstep"><button class="btn" data-menos="${esc(p.id)}" aria-label="Tirar uma">−</button><span>${q} na venda</span><button class="btn" data-mais="${esc(p.id)}" ${livre<=0?"disabled":""} aria-label="Pôr mais uma">+</button></div>`
          :`<button class="btn prim vadd" data-add="${esc(p.id)}" ${est<=0?"disabled":""}>Adicionar à venda</button>`}</div></div>`;}).join("")
    ||`<p class="muted">Nenhuma peça com "${esc(catBusca)}".</p>`;
}
function mexer(id,d,tirar){
  const p=prodDe(id);if(!p)return;
  let c=carrinho.find(x=>x.id===id);
  if(d>0){ if(noCarrinho(id)>=estoqueDe(p)){toast("Não tem mais "+tituloDe(p)+" em estoque.");return;}
    if(!c){c={id,nome:tituloDe(p)+(p.marca?" "+p.marca:"")+(p.codigo?" "+p.codigo:""),qtd:0,preco:+p.preco||0};carrinho.push(c);} c.qtd++; }
  else if(c){c.qtd--; if(c.qtd<=0)carrinho=carrinho.filter(x=>x!==c);}
  grade(); cart(); badges();
}
function cart(){
  const el=$("#vCart"),bar=$("#vBarra");if(!el)return;
  const t=totaisVenda(), falta=carrinho.some(c=>!(c.preco>0)), troco=vForma==="dinheiro"&&dinheiro(vRecebido)>t.total?r2(dinheiro(vRecebido)-t.total):0;
  el.classList.toggle("aberto",vCartAberto);
  el.innerHTML=`<div class="vc-topo"><h3>Venda no balcão</h3><button class="btn ghost mini vc-fecha" id="vcFecha">Voltar às peças</button></div>
    ${carrinho.length?`<div class="vc-itens">${carrinho.map((c,i)=>`<div class="vc-it ${c.preco>0?"":"sem-preco"}">
        <div class="vc-nome"><b>${esc(c.nome)}</b><button class="btn ghost mini" data-tira="${i}" aria-label="Tirar da venda">✕</button></div>
        <div class="vc-lin"><div class="vstep mini"><button class="btn" data-i="${i}" data-d="-1">−</button><span>${c.qtd}</span><button class="btn" data-i="${i}" data-d="1">+</button></div>
          <label class="vc-preco">R$ <input inputmode="decimal" data-preco="${i}" value="${c.preco>0?String(c.preco.toFixed(2)).replace(".",","):""}" placeholder="preço"></label>
          <b class="vc-sub">${brl(c.qtd*c.preco)}</b></div>
        ${c.preco>0?"":`<small class="neg">Peça sob consulta: digite o preço combinado.</small>`}</div>`).join("")}</div>
      <div class="campos vc-campos"><div><label for="vCli">Cliente (opcional)</label><input id="vCli" list="vCliLista" value="${esc(vCliente)}" maxlength="80" placeholder="Balcão"><datalist id="vCliLista">${OF.D.clientes.map(c=>`<option value="${esc(c.nome)}">`).join("")}</datalist></div>
        <div><label for="vDesc">Desconto (R$)</label><input id="vDesc" inputmode="decimal" value="${esc(vDesc)}" placeholder="0,00"></div></div>
      <label class="vc-rot">Forma de pagamento</label><div class="chips vc-formas">${FORMAS_VENDA.map(f=>`<button class="chip ${vForma===f?"on":""}" data-forma="${f}">${FORMAS[f]}</button>`).join("")}</div>
      ${vForma==="dinheiro"?`<div class="campos vc-campos"><div><label for="vRec">Recebido em dinheiro</label><input id="vRec" inputmode="decimal" value="${esc(vRecebido)}" placeholder="${brl(t.total)}"></div><div><label>Troco</label><div class="vc-troco">${brl(troco)}</div></div></div>`:""}
      <div class="vc-tot"><span>${t.itens} ${t.itens===1?"peça":"peças"}${t.desc?` · desconto ${brl(t.desc)}`:""}</span><b>${brl(t.total)}</b></div>
      <button class="btn prim vc-ok" id="vFechar" ${falta||!(t.total>0)?"disabled":""}>Fechar venda · ${brl(t.total)}</button>
      <button class="btn ghost" id="vLimpar">Limpar a venda</button>`
    :`<p class="muted vc-vazia">Toque em <b>Adicionar à venda</b> nas peças. A venda fecha aqui e cai no caixa na hora.</p>`}`;
  bar.innerHTML=carrinho.length?`<span><b>${t.itens} ${t.itens===1?"peça":"peças"}</b> · ${brl(t.total)}</span><button class="btn prim" id="vAbre">Ver a venda</button>`:"";
  bar.hidden=!carrinho.length;
  const ab=$("#vAbre");if(ab)ab.onclick=()=>{vCartAberto=true;cart();};
  $("#vcFecha").onclick=()=>{vCartAberto=false;cart();};
  el.querySelectorAll("[data-tira]").forEach(b=>b.onclick=()=>{carrinho.splice(+b.dataset.tira,1);grade();cart();badges();});
  el.querySelectorAll("[data-d]").forEach(b=>b.onclick=()=>mexer(carrinho[+b.dataset.i].id,+b.dataset.d));
  el.querySelectorAll("[data-preco]").forEach(i=>i.onchange=()=>{carrinho[+i.dataset.preco].preco=dinheiro(i.value);cart();});
  el.querySelectorAll("[data-forma]").forEach(b=>b.onclick=()=>{vForma=b.dataset.forma;cart();});
  const cli=$("#vCli");if(cli)cli.oninput=()=>{vCliente=cli.value;};
  const ds=$("#vDesc");if(ds)ds.onchange=()=>{vDesc=ds.value;cart();};
  const rc=$("#vRec");if(rc)rc.onchange=()=>{vRecebido=rc.value;cart();};
  const lp=$("#vLimpar");if(lp)lp.onclick=()=>{carrinho=[];vDesc="";vRecebido="";vCartAberto=false;grade();cart();badges();};
  const ok=$("#vFechar");if(ok)ok.onclick=fecharVenda;
}
async function fecharVenda(){
  const t=totaisVenda();if(!carrinho.length||!(t.total>0))return;
  if(carrinho.some(c=>!(c.preco>0))){toast("Falta o preço de uma peça.");return;}
  const btn=$("#vFechar");if(btn){btn.disabled=true;btn.textContent="Fechando…";}
  const itens=carrinho.map(c=>({...c})), cliente=vCliente.trim(), forma=vForma, troco=forma==="dinheiro"&&dinheiro(vRecebido)>t.total?r2(dinheiro(vRecebido)-t.total):0;
  const descricao=itens.map(c=>c.qtd+"× "+c.nome).join(", ")+(t.desc?" (desconto "+brl(t.desc)+")":"");
  const mv=await tentar(()=>OF.addMovimento({manual:false,data:U.hoje(),hora:U.hhmm(U.agoraMin()),tipo:"entrada",categoria:"Venda de peça",descricao:descricao.slice(0,300),cliente,valor:t.total,forma}));
  if(!mv){cart();return;}
  const novos=clone(L().produtos||[]);
  itens.forEach(c=>{const p=novos.find(x=>x.id===c.id);if(p&&p.estoque!=null)p.estoque=Math.max(0,(+p.estoque||0)-c.qtd);});
  await tentar(()=>OF.salvarLoja({produtos:novos}));
  carrinho=[];vDesc="";vRecebido="";vCliente="";vCartAberto=false;
  grade();cart();badges();
  if(window.EFA)EFA.feito("Venda fechada "+brl(t.total),FORMAS[forma]+(cliente?" · "+cliente:""));
  const cad=OF.D.clientes.find(c=>c.nome===cliente&&c.telefone), fone=cad?String(cad.telefone).replace(/\D/g,""):"";
  const recibo=`${L().nome}\nRecibo de venda · ${U.dataCurta(U.hoje())} ${U.hhmm(U.agoraMin())}\n\n${itens.map(c=>c.qtd+"× "+c.nome+" · "+brl(c.qtd*c.preco)).join("\n")}${t.desc?"\nDesconto: − "+brl(t.desc):""}\nTotal: ${brl(t.total)} (${FORMAS[forma]})\n\nObrigado pela preferência!`;
  modal(`<h2>Venda fechada</h2><p class="muted" style="margin:0 0 10px">Entrou no caixa de hoje como <b>Venda de peça</b> e o estoque já baixou.</p>
    <div class="vrec">${itens.map(c=>`<div><span>${c.qtd}× ${esc(c.nome)}</span><b>${brl(c.qtd*c.preco)}</b></div>`).join("")}
      ${t.desc?`<div><span>Desconto</span><b>− ${brl(t.desc)}</b></div>`:""}<div class="vrec-tot"><span>${FORMAS[forma]}${cliente?" · "+esc(cliente):""}</span><b>${brl(t.total)}</b></div>
      ${troco?`<div><span>Troco</span><b>${brl(troco)}</b></div>`:""}</div>
    <div class="fim" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:14px">
      ${fone?`<a class="btn zap" id="vZap" target="_blank" rel="noopener">Recibo no WhatsApp</a>`:""}<button class="btn" id="vVerCx">Ver no caixa</button><button class="btn prim" data-fechar>Nova venda</button></div>`,()=>{
    if($("#vZap"))$("#vZap").href="https://wa.me/"+(fone?BB.foneZap(fone):"")+"?text="+encodeURIComponent(recibo);
    $("#vVerCx").onclick=()=>{fecharModal();view="caixa";render();window.scrollTo(0,0);};
  });
}

/* =========================================================
   CAIXA (hoje) e FINANCEIRO (histórico)
   ========================================================= */
function caixa(){
  const hj=U.hoje(), mv=OF.D.movimentos.filter(m=>m.data===hj).sort((a,b)=>b.hora.localeCompare(a.hora));
  const ent=mv.filter(m=>m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0), sai=mv.filter(m=>m.tipo==="saida").reduce((s,m)=>s+m.valor,0);
  const din=mv.filter(m=>m.forma==="dinheiro").reduce((s,m)=>s+(m.tipo==="entrada"?m.valor:-m.valor),0);
  const rec=aReceber();
  let h=topo("Caixa de hoje",`<button class="btn" data-mov="entrada">+ Entrada</button><button class="btn" data-mov="saida">+ Saída</button>`);
  h+=`<div class="kpis"><div class="kpi"><small>Entradas</small><b class="pos" data-conta="c-ent" data-v="${ent}">${brl(ent)}</b><span>${mv.filter(m=>m.tipo==="entrada").length} lançamentos</span></div>
    <div class="kpi"><small>Saídas</small><b class="neg" data-conta="c-sai" data-v="${sai}">${brl(sai)}</b><span>despesas e sangrias</span></div>
    <div class="kpi"><small>Saldo do dia</small><b data-conta="c-saldo" data-v="${ent-sai}">${brl(ent-sai)}</b><span>entradas − saídas</span></div>
    <div class="kpi"><small>Dinheiro na gaveta</small><b data-conta="c-din" data-v="${din}">${brl(din)}</b><span>só espécie, de hoje</span></div></div>
  <div class="cards" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);align-items:start">
  <div class="card scroll-x"><h3>Lançamentos de hoje</h3><table class="t pilha"><thead><tr><th>Hora</th><th>Descrição</th><th>Forma</th><th class="num">Valor</th><th></th></tr></thead><tbody>
    ${mv.map(m=>`<tr data-k="m-${m.id}"><td>${m.hora}</td><td><b>${esc(m.categoria)}</b><div class="muted" style="font-size:12.5px">${esc(m.descricao)}${m.cliente?" · "+esc(m.cliente):""}</div></td><td>${FORMAS[m.forma]||esc(m.forma)}</td>
      <td class="num ${m.tipo==="entrada"?"pos":"neg"}">${m.tipo==="entrada"?"":"− "}${brl(m.valor)}</td><td class="num">${ehDono()?`<button class="btn mini ghost" data-delmv="${m.id}">✕</button>`:""}</td></tr>`).join("")||'<tr><td colspan="5" class="muted">Nada lançado hoje.</td></tr>'}</tbody></table>
    <h3 style="margin-top:16px">Por forma de pagamento</h3><div class="chips">${Object.keys(FORMAS).map(f=>{const v=mv.filter(m=>m.tipo==="entrada"&&!m.interno&&m.forma===f).reduce((s,m)=>s+m.valor,0);return v?`<span class="chip on">${FORMAS[f]} ${brl(v)}</span>`:"";}).join("")||'<span class="muted">—</span>'}</div></div>
  <div class="card"><h3>A receber (${rec.length})</h3>${rec.map(o=>`<div class="pend-i" style="padding:9px 0" data-k="r-${o.id}"><div class="txt"><b>OS ${o.numero} · ${esc(o.placa)}</b> ${pill(o.status)}<div class="muted">${esc(o.cliente_nome)} · saldo ${brl(saldo(o))}</div></div><div class="acts"><button class="btn mini ok" data-receber="${o.id}">Receber</button></div></div>`).join("")||'<p class="muted" style="margin:0">Nada pendente.</p>'}</div></div>`;
  $("#main").innerHTML=h;
  ligarAcoes($("#main"));
  $("#main").querySelectorAll("[data-mov]").forEach(b=>b.onclick=()=>modalMov(b.dataset.mov));
  $("#main").querySelectorAll("[data-delmv]").forEach(b=>b.onclick=async()=>{if(!confirm("Apagar este lançamento?"))return;if(window.EFA)await EFA.sair(b.closest("tr"));await tentar(()=>OF.delMovimento(b.dataset.delmv),"Lançamento apagado.");render();});
}
const CAT_SAIDA=["Peças (fornecedor)","Aluguel","Energia","Água","Internet/telefone","Salários","Impostos","Ferramentas","Combustível","Sangria","Outros"];
const CAT_ENTRADA=["Ordem de serviço","Venda de peça","Suprimento","Outros"];
function modalMov(tipo){
  const cats=tipo==="entrada"?CAT_ENTRADA:CAT_SAIDA;
  modal(`<h2>${tipo==="entrada"?"Nova entrada":"Nova saída"}</h2><div class="campos">
    <div><label>Categoria</label><select id="mCat">${cats.map(c=>`<option>${c}</option>`).join("")}</select></div>
    <div><label>Descrição</label><input id="mDesc" maxlength="300"></div>
    <div class="grid2"><div><label>Valor</label><input id="mVal" inputmode="decimal"></div><div><label>Forma</label><select id="mForma">${Object.keys(FORMAS).map(f=>`<option value="${f}">${FORMAS[f]}</option>`).join("")}</select></div></div>
    <div><label>Data</label><input id="mData" type="date" value="${U.hoje()}" max="${U.hoje()}"></div></div>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="mOk">Lançar</button></div>`,()=>{
    $("#mOk").onclick=async()=>{const v=dinheiro($("#mVal").value);if(!(v>0)){toast("Valor inválido.");return;}const c=$("#mCat").value;
      const r=await tentar(()=>OF.addMovimento({manual:true,data:$("#mData").value||U.hoje(),hora:U.hhmm(U.agoraMin()),tipo,categoria:c,descricao:$("#mDesc").value.trim()||c,valor:v,forma:$("#mForma").value,interno:c==="Suprimento"}),window.EFA?"":"Lançado.");
      if(r){fecharModal();render();if(window.EFA)EFA.feito(tipo==="entrada"?"Entrada lançada":"Saída lançada",brl(v)+" · "+c);}};
  });
}
function noPeriodo(d){const h=U.hoje();if(periodo==="ano")return d.slice(0,4)===h.slice(0,4)&&d<=h;if(periodo==="hoje")return d===h;if(periodo==="7")return d>U.addDias(h,-7)&&d<=h;if(periodo==="mes")return d.slice(0,7)===h.slice(0,7)&&d<=h;if(periodo==="mesant"){const a=U.addDias(h.slice(0,8)+"01",-1);return d.slice(0,7)===a.slice(0,7);}return d>U.addDias(h,-90)&&d<=h;}
function financeiro(){
  const ms=OF.D.movimentos.filter(m=>noPeriodo(m.data)).sort((a,b)=>(b.data+b.hora).localeCompare(a.data+a.hora));
  const ent=ms.filter(m=>m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0), sai=ms.filter(m=>m.tipo==="saida"&&m.categoria!=="Sangria").reduce((s,m)=>s+m.valor,0);
  const ents=OF.D.os.filter(o=>o.status==="entregue"&&o.entregue_em&&noPeriodo(U.iso(new Date(o.entregue_em))));
  const serv=ents.reduce((s,o)=>s+o.total_servicos,0), pec=ents.reduce((s,o)=>s+o.total_pecas,0);
  const anual=periodo==="ano", somaE=f=>OF.D.movimentos.filter(m=>f(m.data)&&m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0), somaS=f=>OF.D.movimentos.filter(m=>f(m.data)&&m.tipo==="saida"&&m.categoria!=="Sangria").reduce((s,m)=>s+m.valor,0);
  const dias=[];   // [rótulo, entradas, saídas, dica]
  if(anual){const a=U.hoje().slice(0,4);for(let i=1;i<=12;i++){const k=a+"-"+U.pad(i);const f=d=>d.slice(0,7)===k;dias.push([U.MESES[i-1],somaE(f),somaS(f),U.MESES[i-1]+"/"+a]);}}
  else for(let i=13;i>=0;i--){const d=U.addDias(U.hoje(),-i);const f=x=>x===d;dias.push([U.dataCurta(d).slice(0,2),somaE(f),somaS(f),U.dataCurta(d)]);}
  const mx=Math.max(1,...dias.map(x=>Math.max(x[1],x[2])));
  const porCat={};ms.filter(m=>m.tipo==="saida"&&m.categoria!=="Sangria").forEach(m=>{porCat[m.categoria]=(porCat[m.categoria]||0)+m.valor;});
  const seg=`<div class="seg">${[["hoje","Hoje"],["7","7 dias"],["mes","Este mês"],["mesant","Mês passado"],["90","90 dias"],["ano","Este ano"]].map(([k,v])=>`<button data-p="${k}" class="${periodo===k?"on":""}">${v}</button>`).join("")}</div>`;
  let h=topo("Financeiro",seg+`<button class="btn" id="btnCSV">Exportar planilha</button>`);
  h+=`<div class="kpis"><div class="kpi"><small>Entradas</small><b class="pos">${brl(ent)}</b><span>recebido no período</span></div>
    <div class="kpi"><small>Saídas</small><b class="neg">${brl(sai)}</b><span>despesas (sem sangria)</span></div>
    <div class="kpi"><small>Resultado</small><b class="${ent-sai>=0?"pos":"neg"}">${brl(ent-sai)}</b><span>entradas − saídas</span></div>
    <div class="kpi"><small>Carros entregues</small><b>${ents.length}</b><span>ticket médio ${brl(ents.length?(serv+pec)/ents.length:0)}</span></div></div>
  <div class="cards" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);align-items:start"><div class="card"><h3>${anual?"Mês a mês, "+U.hoje().slice(0,4):"Últimos 14 dias"}</h3>
    <div style="display:flex;gap:6px;align-items:flex-end;height:170px">${dias.map(([rot,e,s,dica])=>`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end" title="${dica}: entradas ${brl(e)}, saídas ${brl(s)}">
      <div style="display:flex;gap:2px;align-items:flex-end;height:100%;width:100%;justify-content:center"><i style="display:block;width:45%;background:var(--ok);border-radius:4px 4px 0 0;height:${Math.max(e?3:0,e/mx*100)}%"></i><i style="display:block;width:45%;background:var(--bad);opacity:.75;border-radius:4px 4px 0 0;height:${Math.max(s?3:0,s/mx*100)}%"></i></div>
      <small class="muted" style="font-size:10.5px">${rot}</small></div>`).join("")}</div>
    <p class="muted" style="font-size:12px;margin:8px 0 0"><span style="color:var(--ok)">■</span> entradas &nbsp; <span style="color:var(--bad)">■</span> saídas</p></div>
  <div class="card"><h3>Faturamento das OS entregues</h3><div class="resumo"><div><span>Mão de obra (serviços)</span><b>${brl(serv)}</b></div><div><span>Peças</span><b>${brl(pec)}</b></div><div class="tot"><span>Total</span><span>${brl(serv+pec)}</span></div></div>
    <h3 style="margin-top:16px">Despesas por categoria</h3>${Object.keys(porCat).length?`<div class="resumo">${Object.entries(porCat).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`<div><span>${esc(c)}</span><b>${brl(v)}</b></div>`).join("")}</div>`:'<p class="muted" style="margin:0">Nenhuma despesa no período.</p>'}</div></div>
  <div class="card scroll-x" style="margin-top:16px"><h3>Movimentos</h3><table class="t pilha"><thead><tr><th>Data</th><th>Categoria</th><th>Descrição</th><th>Forma</th><th class="num">Valor</th></tr></thead><tbody>
    ${ms.slice(0,400).map(m=>`<tr><td>${U.dataCurta(m.data)} ${m.hora}</td><td>${esc(m.categoria)}</td><td>${esc(m.descricao)}${m.cliente?" · "+esc(m.cliente):""}</td><td>${FORMAS[m.forma]||esc(m.forma)}</td><td class="num ${m.tipo==="entrada"?"pos":"neg"}">${m.tipo==="entrada"?"":"− "}${brl(m.valor)}</td></tr>`).join("")||'<tr><td colspan="5" class="muted">Nada no período.</td></tr>'}</tbody></table></div>`;
  $("#main").innerHTML=h;
  $("#main").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{periodo=b.dataset.p;financeiro();});
  $("#btnCSV").onclick=()=>{
    const q=v=>{let s=String(v==null?"":v);if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const linhas=[["Data","Hora","Tipo","Categoria","Descrição","Cliente","Forma","Valor"].join(";")].concat(ms.map(m=>[m.data,m.hora,m.tipo,m.categoria,m.descricao,m.cliente,FORMAS[m.forma]||m.forma,(m.tipo==="saida"?-m.valor:m.valor).toFixed(2).replace(".",",")].map(q).join(";")));
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+linhas.join("\n")],{type:"text/csv"}));a.download="financeiro-"+L().slug+"-"+periodo+".csv";document.body.appendChild(a);a.click();a.remove();
  };
}

/* =========================================================
   NOTAS FISCAIS (uso do mês: 100 incluídas + excedente)
   ========================================================= */
let uso=null;
function notas(){
  const ns=OF.D.notas.slice().sort((a,b)=>b.criado_em.localeCompare(a.criado_em));
  const u=uso||{usadas:0,incluidas:M().notas_incluidas,excedente:0,valor_excedente:0,preco_extra:M().preco_nota_extra,configurada:true};
  const pct=Math.min(100,u.usadas/Math.max(1,u.incluidas)*100);
  let h=topo("Notas fiscais");
  h+=`<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))"><div class="card"><h3>Uso deste mês</h3><b style="font-size:26px">${u.usadas}</b> <span class="muted">de ${u.incluidas} incluídas no plano</span>
    <div class="uso ${u.excedente?"passou":""}"><i style="width:${pct}%"></i></div>
    <p class="muted" style="margin:0;font-size:13px">${u.excedente?`${u.excedente} nota(s) além do plano: ${brl(u.valor_excedente)} na próxima mensalidade (${brl(u.preco_extra)} cada).`:`Depois de ${u.incluidas}, cada nota custa ${brl(u.preco_extra)}.`}</p>
    ${u.configurada?"":`<div class="alerta" style="margin-top:10px">A emissão ainda não foi ligada para esta oficina. A EF Criações faz isso junto com o certificado digital.</div>`}</div>
    <div class="card"><h3>Como emitir</h3><p class="muted" style="margin:0;font-size:13.5px">Abra a OS e toque em <b>Emitir nota de serviço</b>. A nota sai com o valor da mão de obra (serviços) e o CPF/CNPJ do cliente, e aparece aqui quando a prefeitura autorizar.
      Peças vendidas pedem NF-e (nota de produto), que depende do regime da oficina: combine com o contador.</p></div></div>
  <div class="card scroll-x" style="margin-top:16px"><table class="t pilha"><thead><tr><th>Data</th><th>OS</th><th>Cliente</th><th>Situação</th><th>Número</th><th class="num">Valor</th><th></th></tr></thead><tbody>
    ${ns.map(n=>{const o=OF.D.os.find(x=>x.id===n.os_id);return `<tr><td>${dataHora(n.criado_em)}</td><td>${o?`<a href="#" data-abre="${o.id}">#${o.numero}</a>`:"—"}</td><td>${esc(n.tomador_nome||"Consumidor")}</td>
      <td>${pill(n.status)}${n.ambiente==="homologacao"?' <span class="muted" style="font-size:11.5px">teste</span>':""}${n.erro?`<div class="neg" style="font-size:12px;max-width:320px">${esc(n.erro)}</div>`:""}</td><td>${esc(n.numero||"")}</td><td class="num">${brl(n.valor)}</td>
      <td class="num" style="white-space:nowrap">${n.pdf_url?`<a class="btn mini" target="_blank" rel="noopener" href="${esc(n.pdf_url)}">PDF</a> `:""}${n.xml_url?`<a class="btn mini ghost" target="_blank" rel="noopener" href="${esc(n.xml_url)}">XML</a> `:""}
      ${n.status==="processando"?`<button class="btn mini" data-cons="${n.id}">Atualizar</button>`:""}${n.status==="autorizada"&&ehDono()?`<button class="btn mini bad" data-canc="${n.id}">Cancelar</button>`:""}</td></tr>`;}).join("")||'<tr><td colspan="7" class="muted">Nenhuma nota emitida ainda.</td></tr>'}</tbody></table></div>`;
  $("#main").innerHTML=h;
  ligarAcoes($("#main"));
  $("#main").querySelectorAll("[data-cons]").forEach(b=>b.onclick=async()=>{b.disabled=true;await tentar(()=>OF.consultarNota(b.dataset.cons));notas();});
  $("#main").querySelectorAll("[data-canc]").forEach(b=>b.onclick=async()=>{const mot=prompt("Motivo do cancelamento (mínimo 15 letras):","Erro no preenchimento dos dados da nota");
    if(!mot)return;if(mot.trim().length<15){toast("O motivo precisa de pelo menos 15 letras.");return;}await tentar(()=>OF.cancelarNota(b.dataset.canc,mot.trim()),"Pedido de cancelamento enviado.");notas();});
  if(!uso)OF.usoNotas().then(x=>{uso=x;if(view==="notas")notas();}).catch(e=>console.error(e));
}

/* =========================================================
   CONFIGURAÇÕES = FICHA DO CLIENTE (prévia ao vivo do link da OS)
   ========================================================= */
let previaPronta=false;
function postarPrevia(){ const f=$("#ifPrevia"); if(f&&previaPronta&&f.contentWindow)f.contentWindow.postMessage({tipo:"ef-previa",loja:OF.loja},location.origin); }
window.addEventListener("message",e=>{ if(e.origin===location.origin&&e.data&&e.data.tipo==="ef-previa-pronta"){previaPronta=true;postarPrevia();} });
async function salvar(campos,msg){ await tentar(()=>OF.salvarLoja(campos),msg); postarPrevia(); }
const HEXok=c=>/^#[0-9a-fA-F]{6}$/.test(c||"");
function config(){
  const l=L(), t=l.tema, Tx=l.textos, f=l.fiscal;
  const campo=(k,rot,ph,max)=>`<div><label>${rot}</label><input data-loja="${k}" value="${esc(l[k]||"")}" placeholder="${esc(ph||"")}" maxlength="${max||120}"></div>`;
  const fis=(k,rot,ph,extra)=>`<div><label>${rot}</label><input data-fis="${k}" value="${esc(f[k]==null?"":f[k])}" placeholder="${esc(ph||"")}" ${extra||""}></div>`;
  const texto=(k,rot,area)=>`<div><label>${rot}</label>${area?`<textarea data-texto="${k}" rows="3" maxlength="500">${esc(Tx[k]||"")}</textarea>`:`<input data-texto="${k}" value="${esc(Tx[k]||"")}" maxlength="160">`}</div>`;
  const tabela=(tipo,lista)=>`<table class="t tcat"><thead><tr><th>Nome</th><th>Preço (R$)</th><th></th></tr></thead><tbody>
    ${lista.map((s,i)=>`<tr><td><input value="${esc(s.nome)}" data-ed="${tipo}:${i}:nome" maxlength="80"></td><td><input value="${String(s.preco).replace(".",",")}" inputmode="decimal" data-ed="${tipo}:${i}:preco" style="max-width:110px"></td><td class="num"><button class="btn mini ghost" data-rm="${tipo}:${i}">Remover</button></td></tr>`).join("")}</tbody></table>
    <button class="btn mini" data-novo="${tipo}" style="margin-top:10px">+ Adicionar</button>`;
  const fundo=t.modo==="claro"?"#FFFFFF":"#15171A", c=HEXok(t.cor1)?BB.contraste(t.cor1,fundo):9;
  let h=topo("Configurações");
  h+=`<div class="ficha"><div style="display:grid;gap:16px;min-width:0">
  <div class="card"><h3>Visual (logo, cores e fonte)</h3>
    <div class="unica"><div><b>Logo única: monta tudo sozinho</b><span class="muted">Envie a logo como veio do cliente (PNG, JPG ou print). O sistema tira o fundo, recorta, gera o ícone, a capa para fundo claro e escuro, escolhe o tema e as cores legíveis.</span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn prim" style="margin:0">Enviar logo<input type="file" id="upUnica" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label><button class="btn" id="btnLimparAtual" type="button">Limpar a logo atual</button></div></div>
    <div class="logo-box"><div class="img">${OF.logo()?`<img src="${esc(OF.logo())}" alt="">`:"Logo"}</div><div style="display:grid;gap:6px"><label style="margin:0">Logo (ícone quadrado, 512×512)</label><input type="file" id="upLogo" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="max-width:280px"></div>
      <div class="img">${OF.logoArte()?`<img src="${esc(OF.logoArte())}" alt="">`:"Arte"}</div><div style="display:grid;gap:6px"><label style="margin:0">Logo grande (topo do link, fundo transparente)</label><input type="file" id="upArte" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="max-width:280px"></div></div>
    <label style="margin-top:16px">Tema base</label>
    <div class="swatch">${OF.PRESETS.map(([k,n,a,b])=>`<button data-preset="${k}" class="${t.preset===k?"on":""}"><i style="background:linear-gradient(135deg,${b} 50%,${a} 50%);border:1px solid ${a}"></i>${n}</button>`).join("")}</div>
    <div class="grid3" style="margin-top:14px"><div><label>Fundo</label><div class="seg" style="width:100%"><button data-modo="escuro" class="${t.modo!=="claro"?"on":""}" style="flex:1">Escuro</button><button data-modo="claro" class="${t.modo==="claro"?"on":""}" style="flex:1">Claro</button></div></div>
      <div><label>Fonte dos títulos</label><select id="selFonte">${[["forte","Forte (condensada)"],["moderna","Moderna"],["classica","Clássica (serifada)"]].map(([k,v])=>`<option value="${k}" ${(t.fonte||"forte")===k?"selected":""}>${v}</option>`).join("")}</select></div><div></div></div>
    <label style="margin-top:14px">Cores da marca (opcional)</label>
    <div class="cores"><div><label>Principal</label><input type="color" id="cor1" value="${HEXok(t.cor1)?t.cor1:"#f28c28"}"></div><div><label>Secundária</label><input type="color" id="cor2" value="${HEXok(t.cor2)?t.cor2:"#c96a12"}"></div>
      <button class="btn" id="btnCorAplicar">Usar estas cores</button><button class="btn" id="btnCorLogo">Pegar da logo</button>${HEXok(t.cor1)?`<button class="btn ghost" id="btnCorLimpar">Voltar às cores do tema</button>`:""}</div>
    ${c<3?`<div class="alerta">A cor principal tem pouco contraste com o fundo (${c.toFixed(1)}:1). Escolha uma cor ${t.modo==="claro"?"mais escura":"mais clara"} ou troque o fundo.</div>`:""}</div>

  <div class="card"><h3>Dados da oficina</h3><div class="campo-linha">
    ${campo("nome","Nome","",80)}${campo("slogan","Frase de efeito","Ex.: mecânica de confiança",160)}${campo("cidade","Cidade","Ponta Grossa-PR",80)}
    ${campo("endereco","Endereço","Rua, número - bairro",200)}${campo("telefone","Telefone (como aparece)","(42) 3222-2222",30)}
    <div><label>WhatsApp (só números, com DDD)</label><input data-loja="whatsapp" value="${esc(l.whatsapp||"")}" inputmode="numeric" placeholder="5542999999999" maxlength="15"></div>
    ${campo("instagram","Instagram (sem @)","",30)}${campo("mapa","Link do Google Maps (opcional)","https://...",300)}</div></div>

  <div class="card"><h3>Dados fiscais (para a nota de serviço)</h3><div class="campo-linha">
    ${fis("razao_social","Razão social","",'maxlength="120"')}${fis("cnpj","CNPJ (só números)","",'inputmode="numeric" maxlength="14"')}${fis("inscricao_municipal","Inscrição municipal","",'maxlength="20"')}
    <div><label>Regime</label><select data-fis="regime">${[["simples","Simples Nacional"],["mei","MEI"],["presumido","Lucro presumido"],["real","Lucro real"]].map(([k,v])=>`<option value="${k}" ${(f.regime||"simples")===k?"selected":""}>${v}</option>`).join("")}</select></div>
    ${fis("codigo_servico","Código do serviço (cTribNac, 6 dígitos)","140101",'inputmode="numeric" maxlength="6"')}${fis("aliquota_iss","Alíquota do ISS (%)","2",'inputmode="decimal" maxlength="5"')}
    ${fis("descricao_padrao","Descrição padrão na nota","Serviços de mecânica automotiva",'maxlength="200"')}</div>
    <p class="muted" style="font-size:12.5px;margin:8px 0 0">Confirme o código e a alíquota com o contador. 14.01 da LC 116 cobre conserto e manutenção de veículos (cTribNac 140101).</p></div>

  <div class="card"><h3>Textos do link da OS e mensagens do WhatsApp</h3><div class="campo-linha">
    ${texto("titulo_os","Título do documento")}${texto("aviso_os","Aviso no link do cliente")}${texto("rodape","Rodapé")}</div>
    <div style="display:grid;gap:12px;margin-top:12px">${texto("msg_orcamento","Mensagem do orçamento",1)}${texto("msg_aprovado","Mensagem de orçamento aprovado",1)}${texto("msg_reaprovar","Mensagem pedindo nova aprovação (orçamento mudou)",1)}${texto("msg_pronto","Mensagem de carro pronto",1)}${texto("msg_cliente_avisa","Mensagem que o cliente manda para a oficina",1)}</div>
    <p class="muted" style="font-size:12.5px;margin:8px 0 0">Use {cliente}, {veiculo}, {placa}, {numero}, {total}, {link} e {loja}: o sistema troca pelos dados de cada OS.</p></div>

  <div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(380px,1fr))"><div class="card scroll-x"><h3>Catálogo de serviços (mão de obra)</h3>${tabela("servicos",l.servicos)}</div>
    <div class="card scroll-x"><h3>Catálogo de peças</h3>${tabela("produtos",l.produtos)}</div></div>

  ${conta.efAdmin?fichaEF(l):""}

  <div class="card"><h3>Sua conta</h3><p class="muted" style="font-size:13.5px;margin:0 0 12px">Entrou como ${esc(conta.email)}.</p>
   <button class="btn" id="btnTrocaSenha">Trocar senha</button> ${conta.lojas.length>1?`<button class="btn" id="btnOutraLoja">Trocar de oficina</button>`:""} <button class="btn ghost" id="btnSair">Sair</button></div>
  </div>
  <div class="previa"><button type="button" class="abre-cel" id="abrePrevia" aria-expanded="false" aria-controls="areaPrevia">
    <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10.5 18.5h3"/></svg></span>
    <b>Clique para ver o link do cliente</b>
    <small>É o orçamento que o cliente recebe no WhatsApp. Mudou aqui, muda lá na hora.</small>
    <span class="ir">Ver link do cliente ›</span></button>
   <div class="area-cel" id="areaPrevia"><div class="cel-topo"><div class="muted" style="font-size:12.5px">Prévia do link que o cliente recebe (muda na hora)</div><button type="button" class="btn ghost fecha-cel" id="fechaPrevia">Recolher</button></div><div class="tel"><iframe id="ifPrevia" title="Prévia" src="../os/?previa=1"></iframe></div></div></div></div>`;
  previaPronta=false;
  $("#main").innerHTML=h;
  const m=$("#main");
  // prévia do link do cliente recolhida num botão (igual à demonstração); o celular continua carregado por trás
  const ficha=m.querySelector(".ficha"), abrePrevia=on=>{ficha.classList.toggle("cel-aberto",on);$("#abrePrevia").setAttribute("aria-expanded",on?"true":"false");if(on)$("#areaPrevia").scrollIntoView({block:"nearest",behavior:"smooth"});};
  $("#abrePrevia").onclick=()=>abrePrevia(true); $("#fechaPrevia").onclick=()=>abrePrevia(false);
  m.querySelectorAll("[data-preset]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{preset:b.dataset.preset})}).then(config));
  m.querySelectorAll("[data-modo]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{modo:b.dataset.modo})}).then(config));
  $("#selFonte").onchange=e=>salvar({tema:Object.assign({},t,{fonte:e.target.value})}).then(config);
  $("#btnCorAplicar").onclick=()=>{const n=Object.assign({},t,{cor1:$("#cor1").value,cor2:$("#cor2").value});delete n.cores;salvar({tema:n},"Cores aplicadas.").then(config);};
  const bl=$("#btnCorLimpar"); if(bl)bl.onclick=()=>{const n=Object.assign({},t);delete n.cor1;delete n.cor2;delete n.cores;salvar({tema:n}).then(config);};
  $("#btnCorLogo").onclick=()=>{const src=OF.logoArte()||OF.logo(); if(!src){toast("Envie a logo primeiro.");return;}
    EFMarca.carregar(src).then(img=>{const a=EFMarca.analisar(img);if(!a.cor1){toast("A logo é de uma cor só (preto/branco): o tema escolhido já combina.");return;}
      const n=Object.assign({},t,EFMarca.temaDaLogo(a,"oficina",t.modo));salvar({tema:n},"Cores da logo aplicadas (versão para fundo claro e escuro).").then(config);}).catch(()=>toast("Não deu para abrir a logo."));};
  // logo única: arquivo novo OU a logo que já está salva (tira o fundo de logos enviadas antes da limpeza automática)
  const unica=async fonte=>{
    let aj;try{aj=await EFMarca.ajustar(await EFMarca.carregar(fonte));}catch(err){toast(err.message||"Não deu para abrir a logo.");return;} if(!aj)return; toast("Montando o visual pela logo…");
    try{const r=await EFMarca.montarPelaLogo(aj.file,{limpar:false,fundoLogo:aj.info&&aj.info.corFundo,nicho:"oficina",temaAtual:t,enviar:(f,nome)=>OF.enviarLogo(f,nome)});
      await salvar({tema:r.tema,logo_url:r.logo_url,logo_arte_url:r.logo_arte_url},"Pronto: ícone, capa e cores saíram da logo.");marca();config();}
    catch(err){toast(err.message&&!err.code?err.message:BB.erroAmigavel(err));}};
  $("#upUnica").onchange=e=>{const fl=e.target.files[0];e.target.value="";if(fl)unica(fl);};
  $("#btnLimparAtual").onclick=()=>{const src=OF.logoArte()||OF.logo();if(!src){toast("Ainda não tem logo: use Enviar logo.");return;}unica(src);};
  const subir=(inp,campo)=>{ $(inp).onchange=async e=>{const fl=e.target.files[0];if(!fl)return;toast("Enviando…");
    try{const url=await OF.enviarLogo(fl,campo==="logo_url"?"logo":"arte");await salvar({[campo]:url},"Logo atualizada.");marca();config();}catch(err){toast(err.message&&!err.code?err.message:OF.erroAmigavel(err));}};};
  subir("#upLogo","logo_url"); subir("#upArte","logo_arte_url");
  m.querySelectorAll("[data-loja]").forEach(i=>i.onchange=()=>{let v=i.value.trim();const k=i.dataset.loja;
    if(k==="whatsapp")v=v.replace(/\D/g,""); if(k==="instagram")v=v.replace(/^@/,"");
    if(k==="mapa"&&v&&!/^https:\/\//.test(v)){toast("O link do mapa precisa começar com https://");return;}
    if(k==="nome"&&v.length<2){toast("Nome muito curto.");return;}
    salvar({[k]:v},"Salvo.").then(()=>{if(k==="nome")marca();});});
  m.querySelectorAll("[data-fis]").forEach(i=>i.onchange=()=>{const k=i.dataset.fis;let v=i.value.trim();
    if(k==="cnpj"){v=v.replace(/\D/g,"");if(v&&v.length!==14){toast("CNPJ precisa ter 14 números.");return;}}
    if(k==="codigo_servico"){v=v.replace(/\D/g,"");if(v&&v.length!==6){toast("O código tem 6 números (ex.: 140101).");return;}}
    if(k==="aliquota_iss"){v=v===""?"":decimal(v);if(v!==""&&(v<0||v>5)){toast("ISS fica entre 0% e 5%.");return;}}
    salvar({fiscal:Object.assign({},OF.loja.fiscal,{[k]:v})},"Salvo.");});
  m.querySelectorAll("[data-texto]").forEach(i=>i.onchange=()=>{const n=Object.assign({},OF.loja.textos);n[i.dataset.texto]=i.value;
    const so={};Object.keys(n).forEach(k=>{if(n[k]!==OF.TEXTOS_PADRAO[k])so[k]=n[k];});salvar({textos:so},"Salvo.");});
  m.querySelectorAll("[data-ed]").forEach(i=>i.onchange=()=>{const [tp,k,c]=i.dataset.ed.split(":");const lst=clone(OF.loja[tp]);
    lst[+k][c]=c==="nome"?i.value.trim():Math.max(0,decimal(i.value));salvar({[tp]:lst},"Salvo.");});
  m.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{const [tp,k]=b.dataset.rm.split(":");const lst=clone(OF.loja[tp]);lst.splice(+k,1);salvar({[tp]:lst}).then(config);});
  m.querySelectorAll("[data-novo]").forEach(b=>b.onclick=()=>{const tp=b.dataset.novo;const lst=clone(OF.loja[tp]);lst.push({id:(tp==="servicos"?"s":"p")+U.uid(),nome:tp==="servicos"?"Novo serviço":"Nova peça",preco:0});salvar({[tp]:lst}).then(config);});
  $("#btnSair").onclick=()=>sb.auth.signOut();
  $("#btnTrocaSenha").onclick=()=>{modoSenha=true;$("#senhaTit").textContent="Nova senha";mostrar("Senha");};
  const bo=$("#btnOutraLoja"); if(bo)bo.onclick=()=>{try{localStorage.removeItem("ef_painel_oficina")}catch(e){} location.replace(location.pathname);};
  if(conta.efAdmin)ligarFichaEF();
}
const NOMES_MOD={caixa:"Caixa",financeiro:"Financeiro",notas:"Notas fiscais",link_os:"Link do cliente para aprovar orçamento"};
function fichaEF(l){
  return `<div class="card ef-card"><h3>Somente EF Criações</h3><div class="campo-linha">
    <div><label>Endereço curto (slug)</label><input id="efSlug" value="${esc(l.slug)}" pattern="[a-z0-9-]+" maxlength="40"></div>
    <div><label>Situação</label><select id="efAtivo"><option value="1" ${l.ativo?"selected":""}>Ativa</option><option value="0" ${l.ativo?"":"selected"}>Desativada (painel e links param)</option></select></div>
    <div><label>Notas incluídas por mês</label><input id="efNotas" value="${+l.modulos.notas_incluidas||100}" inputmode="numeric"></div>
    <div><label>Preço da nota extra (R$)</label><input id="efPreco" value="${String(l.modulos.preco_nota_extra??0.25).replace(".",",")}" inputmode="decimal"></div></div>
    <label style="margin-top:14px">Módulos ligados</label><div class="campo-linha">${Object.keys(NOMES_MOD).map(k=>`<label class="chk"><input type="checkbox" data-mod="${k}" ${l.modulos[k]?"checked":""}> ${NOMES_MOD[k]}</label>`).join("")}</div>
    <div class="grid2" style="margin-top:14px;align-items:end"><div><label>Chave da API de notas (Notaas, projeto desta oficina). Só grava, ninguém lê de volta.</label><input id="efChave" type="password" autocomplete="off" placeholder="cole a chave para ligar ou trocar"></div><button class="btn" id="efChaveOk">Gravar chave</button></div>
    <div class="grid2" style="margin-top:14px;align-items:end"><div><label>Dar acesso ao painel (e-mail já convidado no Supabase)</label><input id="efEmail" type="email" placeholder="dono@oficina.com"></div><button class="btn" id="efVinc">Vincular como dono</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn prim" id="efSalvar">Salvar dados da EF</button><a class="btn ghost" href="../../barbearia/ef/">Todos os clientes ↗</a></div></div>`;
}
function ligarFichaEF(){
  $("#efSalvar").onclick=async()=>{
    const mod=Object.assign({},OF.loja.modulos);document.querySelectorAll(".ef-card [data-mod]").forEach(c=>{mod[c.dataset.mod]=c.checked;});
    mod.notas_incluidas=Math.max(0,parseInt($("#efNotas").value,10)||0); mod.preco_nota_extra=Math.max(0,decimal($("#efPreco").value));
    const p={id:OF.loja.id,slug:$("#efSlug").value.trim().toLowerCase(),ativo:$("#efAtivo").value==="1",modulos:mod};
    const r=await tentar(async()=>{const {error}=await sb.rpc("ef_salvar_barbearia",{p});if(error)throw error;return true;},"Dados da EF salvos.");
    if(r){await OF.iniciarPainel(OF.loja.id);uso=null;marca();render();}
  };
  $("#efChaveOk").onclick=async()=>{const k=$("#efChave").value.trim();if(!k&&!confirm("Sem chave: desligar a emissão de notas desta oficina?"))return;
    const r=await tentar(async()=>{const {error}=await sb.rpc("ef_definir_chave_nota",{p_loja:OF.loja.id,p_chave:k});if(error)throw error;return true;},k?"Chave gravada. Notas ligadas.":"Emissão desligada.");
    if(r){$("#efChave").value="";uso=null;}};
  $("#efVinc").onclick=async()=>{const email=$("#efEmail").value.trim();if(!email)return;
    await tentar(async()=>{const {error}=await sb.rpc("ef_vincular_dono",{p_barbearia:OF.loja.id,p_email:email,p_papel:"dono"});if(error){if(String(error.message).includes("USUARIO_NAO_ENCONTRADO"))throw new Error("Esse e-mail ainda não foi convidado no Supabase (Authentication > Users > Invite user).");throw error;}return true;},email+" agora acessa este painel.");};
}

/* =========================================================
   UTILITÁRIOS
   ========================================================= */
function modal(html,depois){fecharModal();const d=document.createElement("div");d.className="modal-bg";d.id="modal";d.innerHTML=`<div class="modal">${html}</div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest("[data-fechar]"))fecharModal();};document.body.appendChild(d);depois&&depois();const f=d.querySelector("input");f&&f.focus();}
function fecharModal(){const m=$("#modal");m&&m.remove();}
function toast(t){if(window.EFA)return EFA.toast(t,4200);document.querySelectorAll(".toast").forEach(x=>x.remove());const d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),4200);}
function bip(){try{const a=new (window.AudioContext||window.webkitAudioContext)();const o=a.createOscillator(),g=a.createGain();o.connect(g);g.connect(a.destination);o.frequency.value=880;g.gain.setValueAtTime(.12,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+.5);o.start();o.stop(a.currentTime+.5);}catch(e){}}

/* =========================================================
   TEMPO REAL: o que muda no banco atualiza a tela sozinho
   ========================================================= */
const digitando=()=>{const a=document.activeElement;return a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&$("#main").contains(a);};
let redesenhar=null;
function pedirRender(){
  clearTimeout(redesenhar);
  redesenhar=setTimeout(()=>{ if($("#telaApp").hidden)return; badges(); if($("#modal")||digitando())return;
    if(view==="os"){ if(!osSujo&&osAtual&&osAtual.id){const o=OF.D.os.find(x=>x.id===osAtual.id);if(o)abrirOS(o.id);} return; }
    if(view!=="config")render(); },150);
}
OF.on("os",ev=>{
  if(ev.tipo==="mudou"&&ev.antes&&["orcamento","aguardando"].includes(ev.antes.status)&&["aprovada","recusada"].includes(ev.item.status)){
    const o=ev.item; bip(); destaque.add(o.id); setTimeout(()=>{destaque.delete(o.id);pedirRender();},9000);
    toast(`${o.status==="aprovada"?"✔ Cliente APROVOU":"✕ Cliente recusou"} o orçamento da OS #${o.numero} (${o.placa||o.cliente_nome}).`);
    if(view==="os"&&osAtual&&osAtual.id===o.id&&osSujo){osAtual.status=o.status;osAtual.respondido_em=o.respondido_em;osAtual.respondido_por=o.respondido_por;osAtual.motivo_recusa=o.motivo_recusa;}
  }
  if(ev.tipo==="mudou"&&ev.antes&&ev.antes.reaprovar&&!ev.item.reaprovar&&(ev.item.aprovacoes||[]).length>(ev.antes.aprovacoes||[]).length){
    const o=ev.item; bip(); destaque.add(o.id); setTimeout(()=>{destaque.delete(o.id);pedirRender();},9000);
    toast(`✔ Cliente aprovou as mudanças da OS #${o.numero} (${o.placa||o.cliente_nome}).`);
  }
  if(ev.tipo==="mudou"&&view==="os"&&osAtual&&osAtual.id===ev.item.id&&osSujo){const o=ev.item;
    osAtual.itens_recusados=o.itens_recusados;osAtual.aprovacoes=o.aprovacoes;osAtual.reaprovar=o.reaprovar;osAtual.respondido_em=o.respondido_em;osAtual.respondido_por=o.respondido_por;}
  if(ev.tipo==="novo"&&ev.item.criado_por&&!(view==="os"&&osAtual&&osAtual.id===ev.item.id)){destaque.add(ev.item.id);setTimeout(()=>{destaque.delete(ev.item.id);pedirRender();},9000);}
  pedirRender();
});
OF.on("nota",ev=>{ if(ev.item&&ev.antes&&ev.antes.status!==ev.item.status){ toast(`Nota ${ev.item.status==="autorizada"?"autorizada":ev.item.status==="erro"?"com erro":ev.item.status}${ev.item.numero?" nº "+ev.item.numero:""}.`); uso=null; } pedirRender(); });
["cliente","veiculo","movimento","recarregou"].forEach(e=>OF.on(e,pedirRender));
OF.on("loja",()=>{ if(!$("#telaApp").hidden){ $("#asideLogo").src=OF.logo(); $("#asideLogo").hidden=!OF.logo(); $("#asideNome").textContent=OF.loja.nome; } });
OF.on("aovivo",v=>{const el=$("#asideVivo");el.classList.toggle("on",v);el.querySelector("span").textContent=v?"ao vivo":"reconectando…";});
setInterval(()=>{const r=$("#relogio");if(r)r.textContent=U.hhmm(U.agoraMin());},15000);
window.addEventListener("beforeunload",e=>{if(view==="os"&&osSujo){e.preventDefault();e.returnValue="";}});
})();
