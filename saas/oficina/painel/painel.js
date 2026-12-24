/* =========================================================
   Painel da oficina (SaaS Fenrir Digital)
   Mesma base da barbearia: login, tema por cliente, tempo real,
   caixa e ficha de produção. Quem decide o que pode é o BANCO (RLS).
   ========================================================= */
(function(){
"use strict";
if (window.top !== window.self && !(window.EF_DEMO && EF_DEMO.quadroPermitido())) { document.body.textContent = ""; return; }

const U=OF.U, sb=OF.sb, esc=U.esc;
const $=s=>document.querySelector(s);
const TELAS=["Carregando","Login","Senha","Lojas","App"];
const mostrar=t=>{TELAS.forEach(x=>$("#tela"+x).hidden=x!==t);if(t!=="Carregando"&&window.efSplashFim)window.efSplashFim();};
const FORMAS={pix:"Pix",dinheiro:"Dinheiro",debito:"Débito",credito:"Crédito",boleto:"Boleto",transferencia:"Transferência",cheque:"Cheque",outro:"Outro"};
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
/* visual Farol: placa, barra de luz por etapa e carro que acende quando fica pronto (farol.css) */
const FA_ET=["orcamento","aguardando","aprovada","em_servico","aguardando_peca","pronto"];
const faPlaca=(p,gr)=>p?`<span class="fa-placa${gr?" gr":""}">${esc(p)}</span>`:`<span class="fa-placa sem${gr?" gr":""}">sem placa</span>`;
// nome curto do carro (só o modelo, quando o cadastro tem) para caber no cartão
const faCarro=o=>{const v=o.veiculo_id&&OF.D.veiculos.find(x=>x.id===o.veiculo_id);return (v&&String(v.modelo||"").trim())||o.veiculo_desc||"Veículo";};
function faFaro(o,muda){
  const fim=o.status==="entregue", ruim=["recusada","cancelada"].includes(o.status), k=FA_ET.indexOf(o.status);
  return `<span class="fa-faro${ruim?" ruim":""}${o.status.startsWith("aguardando")?" espera":""}${muda?" muda":""}" role="img" aria-label="Etapa: ${esc(OF.STATUS[o.status]||o.status)}">${FA_ET.map((e,i)=>`<i style="--k:${i}" class="${fim||i<k?"f":i===k?"a":""}"></i>`).join("")}</span>`;
}
const faLogo=()=>{const arte=OF.logoArte(), larga=!!(L().logo_arte_url||((L().tema||{}).artes||{}).escuro), src=arte&&larga?arte:OF.logo();
  return `<span class="fa-logo${arte&&larga?" larga":""}">${src?`<img src="${esc(src)}" alt="${arte&&larga?esc(L().nome):""}">`:""}${arte&&larga?"":`<b>${esc(L().nome)}</b>`}</span>`;};
const FA_MAIS='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
// texto do botão na cor da loja: o que ler melhor entre preto e branco
function faContraste(){const r=document.documentElement, c=getComputedStyle(r).getPropertyValue("--accent").trim();
  if(/^#[0-9a-f]{6}$/i.test(c)&&BB.contraste)r.style.setProperty("--on-accent",BB.contraste(c,"#0C0D0F")>=BB.contraste(c,"#FFFFFF")?"#0C0D0F":"#FFFFFF");
  // cor de marca muito escura: em cima do preto, a luz usa um tom mais claro da mesma cor
  if(/^#[0-9a-f]{6}$/i.test(c)&&BB.contraste)r.toggleAttribute("data-marca-escura",BB.contraste(c,"#000000")<4);}
let view="inicio", osDe="balcao", osAtual=null, osSujo=false, periodo="mes", busca="", clienteSel=null, cliPag=1, cliPP=+(localStorage.getItem("ef_cli_pp"))||100, verFechadas=false, destaque=new Set();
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
    const aviso=conta.efAdmin?"Ainda não há nenhuma oficina cadastrada. Cadastre uma na área da EF, em Cliente novo › Oficina.":"Esta conta ainda não tem oficina vinculada. Fale com a Fenrir Digital.";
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
  const pv=qs.get("v"); if(pv&&VIEWS[pv])view=pv; else if(ehApp())view="baixa";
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
window.efSair=()=>sb.auth.signOut();

/* =========================================================
   NAVEGAÇÃO
   ========================================================= */
// logo no canto: a arte larga da loja (logo grande do modo escuro/claro) aparece inteira; sem ela, ícone redondo + nome
function logoCanto(){
  const arte=OF.logoArte(), ic=OF.logo(), m=document.querySelector("aside .marca"), img=$("#asideLogo");
  const larga=!!(L().logo_arte_url||((L().tema||{}).artes||{}).escuro);
  if(m)m.classList.toggle("com-arte",!!(arte&&larga));
  img.src=arte&&larga?arte:ic; img.hidden=!(arte&&larga?arte:ic); img.alt=L().nome||"";
  $("#asideNome").textContent=L().nome;
}
function marca(){
  logoCanto(); faContraste(); document.title=L().nome+" · Painel"; iconeApp();
  try{localStorage.setItem("ef_tema_oficina",JSON.stringify(L().tema||{}));}catch(e){}
  try{const lg=OF.logoArte()||OF.logo(); if(lg)localStorage.setItem("ef_splash",JSON.stringify({logo:lg,nome:L().nome||""})); else localStorage.removeItem("ef_splash");}catch(e){}
  $("#rodapeQuem").textContent=conta.email||""; $("#rodapeQuem").title=conta.email||"";
  document.querySelectorAll("aside [data-mod]").forEach(b=>b.hidden=!M()[b.dataset.mod]);
  const atual=document.querySelector(`aside [data-v="${view}"]`); if(atual&&atual.hidden)view="inicio";
}
document.querySelectorAll("aside .nav").forEach(b=>b.onclick=()=>{
  if(view==="os"&&osSujo&&!confirm("Sair sem salvar a OS?"))return;
  view=b.dataset.v; osAtual=null; osSujo=false; render(); window.scrollTo(0,0);
});
// a OS abre em janela grande por cima da tela de onde veio
function fecharOS(){if(osSujo&&!confirm("Sair sem salvar a OS?"))return false;osAtual=null;osSujo=false;view=osDe;render();return true;}
const VIEWS={inicio,baixa,balcao,os:editorOS,recusados,clientes,pecas,caixa,financeiro,relatorios,notas,config,importar};
// importar.js: a oficina traz os dados do sistema antigo (planilha que ela mesma exportou)
function importar(){
  if(!window.OFIMP){$("#main").innerHTML=topo("Importar planilha")+`<div class="card"><p class="muted" style="margin:0">Recarregue a página para abrir o importador.</p></div>`;return;}
  OFIMP.tela({el:$("#main"),esc,topo,ehDono,toast,modal,sb,lojaId:L().id,
    dados:()=>({clientes:OF.D.clientes,veiculos:OF.D.veiculos,produtos:L().produtos||[],servicos:L().servicos||[]}),
    recarregar:async()=>{try{await OF.recarregar();const {data}=await sb.rpc("loja_do_painel",{p_id:L().id});if(data)OF.setLoja(data);}catch(e){console.error(e);}}});
}
// animações (anima.js): listas, números e barra de andamento a cada vez que a tela redesenha
if(window.EFA)EFA.observar($("#main"),()=>view==="os"?osDe:view);
function render(){
  const v=view==="os"?osDe:view;
  $("#telaApp").dataset.tela=v;
  document.querySelectorAll("aside .nav").forEach(b=>b.classList.toggle("on",b.dataset.v===v));
  badges();
  if(view==="os"){(VIEWS[osDe]||balcao)();editorOS();impAtualizar();return;}
  tirarPopOS(); VIEWS[view](); impAtualizar();
}
function badges(){
  const set=(id,n)=>{const el=$(id);if(!el)return;el.textContent=n>99?"99+":(n||"");el.hidden=!n;};
  set("#bdgInicio",pendencias().reduce((s,g)=>s+g.itens.length,0));
  set("#bdgAbertas",OF.D.os.filter(o=>OF.ABERTAS.includes(o.status)).length);
  set("#bdgReceber",aReceber().length);
  set("#bdgBaixa",nBaixa());
  set("#bdgRecus",recusadosPend().filter(x=>!x.o.recusados_oferecidos_em).length);
}
function topo(t,extra){return `<div class="topo">${faLogo()}<button type="button" class="fa-nova" data-nova>${FA_MAIS}Nova OS</button><h1>${t}</h1><span class="relogio">${U.dataLonga(U.hoje())} · <span id="relogio">${U.hhmm(U.agoraMin())}</span></span>${extra||""}${botaoGuia()}<div class="impt-lin">${impBotao()}</div></div>`;}
// a caixa Importante fica no canto direito, numa linha abaixo dos botões do topo
function impLinha(){const lin=$("#main .topo>.impt-lin"),h=$("#main .topo>h1");if(!lin||!h)return;lin.classList.remove("so");if(innerWidth>760&&Math.abs(lin.offsetTop-h.offsetTop)<8)lin.classList.add("so");}
function botaoGuia(){let v=false;try{v=!!localStorage.getItem("ef_guia_visto");}catch(e){}return `<button class="btn ghost aj-guia${v?"":" novo"}" data-guia title="Primeiros passos no sistema">Guia do sistema</button><button class="btn mini ghost aj-mini" data-ajuda title="Ajuda desta tela" aria-label="Ajuda desta tela"><b aria-hidden="true">?</b>Ajuda</button>`;}
async function tentar(fn,ok){ try{ const r=await fn(); if(ok)toast(ok); return r; }catch(e){ console.error(e); toast(OF.erroAmigavel(e)); return null; } }
document.addEventListener("click",e=>{if(e.target.closest("[data-nova]")&&view!=="os")abrirOS(null);});
const ehDono=()=>conta.efAdmin||(conta.lojas.find(l=>l.id===L().id)||{}).papel==="dono";

/* =========================================================
   WHATSAPP (botão wa.me: abre o WhatsApp com a mensagem pronta)
   ========================================================= */
// no celular abre o app do WhatsApp; no computador usa sempre a mesma aba do WhatsApp Web (nome "efzap")
const zapCel=()=>/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
// no computador: "app" = abre o WhatsApp instalado (sempre a mesma janela); "web" = WhatsApp Web numa aba
const zapPc=()=>{try{return localStorage.getItem("ef_zap_pc")||"web";}catch(e){return "web";}};
function abrirZapJanela(){ if(zapCel())return window.open("about:blank","_blank"); if(zapPc()==="app")return null; return window.open("","efzap"); }   // abre já no clique (o navegador bloqueia depois)
// fecha só a aba que acabou de abrir em branco; a aba do WhatsApp que já estava aberta fica
function fecharZap(j){ if(!j)return; try{ const h=j.location.href; if(!h||h==="about:blank")j.close(); }catch(e){} }
function mandarZap(janela,o,modelo,extra){
  // usa o WhatsApp da OS; se estiver vazio, o do cadastro do cliente
  const cad=o.cliente_id?(OF.D.clientes||[]).find(c=>c.id===o.cliente_id):null;
  const fone=String(o.cliente_telefone||"").trim()||(cad&&cad.telefone)||"";
  return zapTexto(janela,fone,OF.preencher(modelo,o,extra));
}
function zapTexto(janela,fone,texto){
  const url=OF.linkZap(fone,texto);
  if(!OF.foneZap(fone)){ fecharZap(janela); toast("Este cliente está sem WhatsApp. Coloque o número no campo WhatsApp da OS e salve, ou na ficha dele em Clientes e veículos."); return false; }
  const urlPc="https://web.whatsapp.com/send?phone="+OF.foneZap(fone)+"&text="+encodeURIComponent(texto);
  if(zapCel()){ if(janela){janela.opener=null;janela.location.href=url;} else window.open(url,"_blank","noopener"); }
  else if(zapPc()==="app"){ const a=document.createElement("a"); a.href="whatsapp://send?phone="+OF.foneZap(fone)+"&text="+encodeURIComponent(texto); document.body.appendChild(a); a.click(); a.remove(); toast("Abrindo no app do WhatsApp…"); }
  else if(janela){ try{janela.opener=null;}catch(e){} janela.location.href=urlPc; try{janela.focus();}catch(e){} }
  else window.open(urlPc,"efzap");
  return true;
}
async function enviarOrcamento(o,janela){
  if(!(o.total>0)){ fecharZap(janela); toast("Coloque os itens do orçamento antes de enviar."); return; }
  if(!mandarZap(janela,o,T().msg_orcamento))return;
  if(o.status==="orcamento"||o.status==="recusada") await tentar(()=>OF.salvarOS(o.id,{status:"aguardando",enviado_em:new Date().toISOString()}),"Orçamento enviado. A OS foi para “Aguardando cliente”.");
  render();
}
// a OS continua na mesma etapa: o cliente só aprova as mudanças pelo link
function pedirReaprovacao(o,janela){
  if(!mandarZap(janela,o,T().msg_reaprovar||T().msg_orcamento))return;
  toast("Link enviado. A OS #"+o.numero+" fica marcada até o cliente aprovar as mudanças.");
}
// revisão: carro entregue há N meses (padrão 6), última OS daquela placa, ainda não chamado (sql/012)
const MESES_REVISAO=6;
function paraRevisao(){
  const lim=U.addDias(U.hoje(),-Math.round(MESES_REVISAO*30.4)), os=OF.D.os;
  return os.filter(o=>o.status==="entregue"&&o.placa&&o.entregue_em&&String(o.entregue_em).slice(0,10)<=lim&&!o.revisao_lembrada_em
    &&!os.some(x=>x.id!==o.id&&x.placa===o.placa&&x.status!=="cancelada"&&x.criado_em>o.criado_em));
}
async function lembrarRevisao(o,janela){
  if(!mandarZap(janela,o,T().msg_revisao))return;
  await tentar(()=>OF.salvarOS(o.id,{revisao_lembrada_em:new Date().toISOString()}),"Lembrete de revisão enviado."); render();
}
async function avisarPronto(o,janela){
  if(!mandarZap(janela,o,T().msg_pronto))return;
  const mud={avisado_pronto_em:new Date().toISOString()}; if(o.status!=="pronto"&&o.status!=="entregue")mud.status="pronto";
  await tentar(()=>OF.salvarOS(o.id,mud),"Aviso de carro pronto enviado."); render();
}

/* --- pesquisa de satisfação (sql/014): o cliente dá a nota no link da OS --- */
const avaliacaoDe=id=>OF.D.avaliacoes.find(a=>a.os_id===id);
const estrelas=n=>"★".repeat(n)+"☆".repeat(5-n);
async function pedirAvaliacao(o,janela){
  if(!mandarZap(janela,o,T().msg_pesquisa))return;
  await tentar(()=>OF.salvarOS(o.id,{pesquisa_enviada_em:new Date().toISOString()}),"Pedido de avaliação enviado.");
  if(view==="os"&&osAtual&&osAtual.id===o.id)abrirOS(o.id); else render();
}

/* --- serviços recusados (sql/014): oferecer de novo o que ficou para depois --- */
const DIA=864e5, normDesc=x=>String(x||"").trim().toLowerCase();
// o carro voltou depois e o item já entrou (aprovado) numa OS nova: não oferece mais
function feitoDepois(o,it){
  const d=normDesc(it.descricao);
  return OF.D.os.some(x=>x.id!==o.id&&x.placa&&x.placa===o.placa&&x.criado_em>o.criado_em&&!["cancelada","recusada"].includes(x.status)
    &&x.itens.some((y,i)=>normDesc(y.descricao)===d&&!(x.itens_recusados||[]).includes(OF.chaveItem(y,i))));
}
function recusadosPend(){
  const lim=Date.now()-365*DIA;
  return OF.D.os.filter(o=>!o.recusados_dispensados&&Date.parse(o.criado_em)>lim)
    .map(o=>{const itens=OF.recusadosDe(o).filter(it=>!feitoDepois(o,it));
      return {o,itens,valor:r2(itens.reduce((s,i)=>s+(+i.qtd||1)*(+i.valor||0),0)),quando:o.respondido_em||o.atualizado_em};})
    .filter(x=>x.itens.length).sort((a,b)=>String(b.quando).localeCompare(String(a.quando)));
}
async function oferecerRecusados(o,janela){
  const x=recusadosPend().find(y=>y.o.id===o.id); if(!x){fecharZap(janela);return;}
  if(!mandarZap(janela,o,T().msg_oferta,{itens:x.itens.map(i=>i.descricao).join(", ")}))return;
  await tentar(()=>OF.salvarOS(o.id,{recusados_oferecidos_em:new Date().toISOString()}),"Oferta enviada. A OS #"+o.numero+" fica marcada como oferecida."); render();
}
// abre uma OS nova com o mesmo carro e cliente e os itens recusados já no orçamento
function orcarRecusados(o){
  const x=recusadosPend().find(y=>y.o.id===o.id); if(!x)return;
  abrirOS(null);
  const v=o.veiculo_id&&OF.D.veiculos.find(y=>y.id===o.veiculo_id)||OF.D.veiculos.find(y=>y.placa===o.placa);
  const c=o.cliente_id&&OF.D.clientes.find(y=>y.id===o.cliente_id);
  if(c)usarCliente(c); else {osAtual.cliente_nome=o.cliente_nome;osAtual.cliente_telefone=o.cliente_telefone;}
  if(v){const a=osAtual;a.veiculo_id=v.id;a.placa=v.placa;a._marca=v.marca;a._modelo=v.modelo;a._ano=v.ano;a._cor=v.cor;a._comb=v.combustivel||"";}
  else osAtual.placa=o.placa;
  osAtual.defeito="Serviços que ficaram para depois na OS #"+o.numero+".";
  x.itens.forEach(i=>osAtual.itens.push({id:U.uid(),tipo:i.tipo==="peca"?"peca":"servico",descricao:i.descricao,qtd:+i.qtd||1,valor:+i.valor||0}));
  osSujo=true; editorOS(); toast("Itens recusados no orçamento novo. Confira os preços antes de enviar.");
}
function recusados(){
  const filtro=recusados.f||"todos", agora=Date.now();
  const idade=x=>(agora-Date.parse(x.quando))/DIA;
  const todos=recusadosPend(), l=todos.filter(x=>filtro==="todos"||(filtro==="30"&&idade(x)<30)||(filtro==="90"&&idade(x)>=30&&idade(x)<90)||(filtro==="mais"&&idade(x)>=90));
  const tot=todos.reduce((s,x)=>s+x.valor,0), nao=todos.filter(x=>!x.o.recusados_oferecidos_em);
  const seg=`<div class="seg">${[["todos","Todos"],["30","Até 30 dias"],["90","30 a 90 dias"],["mais","Mais de 90"]].map(([k,v])=>`<button data-fr="${k}" class="${filtro===k?"on":""}">${v}</button>`).join("")}</div>`;
  let h=topo("Serviços recusados",seg);
  h+=`<div class="kpis"><div class="kpi"><small>Recusado em aberto</small><b>${brl(tot)}</b><span>últimos 12 meses</span></div>
    <div class="kpi"><small>Carros</small><b>${new Set(todos.map(x=>x.o.placa||x.o.id)).size}</b><span>com serviço para oferecer</span></div>
    <div class="kpi"><small>Ainda não oferecidos</small><b>${nao.length}</b><span>${brl(nao.reduce((s,x)=>s+x.valor,0))}</span></div>
    <div class="kpi"><small>Já oferecidos</small><b>${todos.length-nao.length}</b><span>aguardando o cliente</span></div></div>`;
  h+=l.length?`<div class="rec-lista">${l.map(x=>{const o=x.o,d=Math.floor(idade(x));return `<div class="card rec-card" data-k="rc-${o.id}">
    <div class="rec-top"><div><b>${esc(o.placa||"sem placa")}</b> · ${esc(o.veiculo_desc||"Veículo")}<div class="muted">${esc(o.cliente_nome||"Cliente")} · OS #${o.numero} · recusado há ${d} dia${d===1?"":"s"}${o.recusados_oferecidos_em?` · <span class="pos">oferecido em ${U.dataCurta(U.iso(new Date(o.recusados_oferecidos_em)))}</span>`:""}</div></div><b class="rec-v">${brl(x.valor)}</b></div>
    <div class="rec-itens">${x.itens.map(i=>`<span class="chip">${i.tipo==="peca"?"Peça":"Serviço"}: ${esc(i.descricao)} · ${brl((+i.qtd||1)*(+i.valor||0))}</span>`).join("")}</div>
    <div class="acts"><button class="btn mini zap" data-zap="oferta:${o.id}">${o.recusados_oferecidos_em?"Oferecer de novo":"Oferecer no WhatsApp"}</button><button class="btn mini prim" data-reorc="${o.id}">Criar orçamento</button><button class="btn mini ghost" data-abre="${o.id}">Ver OS</button><button class="btn mini ghost" data-dispensa="${o.id}">Dispensar</button></div></div>`;}).join("")}</div>`
   :`<div class="card tudo-ok"><h3>Nada para oferecer${filtro!=="todos"?" nesse período":""}</h3><p class="muted" style="margin:0">Quando o cliente recusar um item do orçamento, ele aparece aqui para você oferecer de novo depois.</p></div>`;
  $("#main").innerHTML=h;
  ligarAcoes($("#main"));
  $("#main").querySelectorAll("[data-fr]").forEach(b=>b.onclick=()=>{recusados.f=b.dataset.fr;recusados();});
  $("#main").querySelectorAll("[data-reorc]").forEach(b=>b.onclick=()=>orcarRecusados(OF.D.os.find(o=>o.id===b.dataset.reorc)));
  $("#main").querySelectorAll("[data-dispensa]").forEach(b=>b.onclick=async()=>{if(!confirm("Não oferecer mais estes itens?"))return;
    await tentar(()=>OF.salvarOS(b.dataset.dispensa,{recusados_dispensados:true}),"Dispensado."); render();});
}

/* =========================================================
   INÍCIO: pendências do dia (como o painel EF Vendas)
   ========================================================= */
function aReceber(){return OF.D.os.filter(o=>["pronto","entregue"].includes(o.status)&&saldo(o)>0.009);}
// contas a receber lançadas no Financeiro (ou trazidas do sistema antigo) que ainda não foram pagas
function contasReceber(){return Array.isArray(contas)?contas.filter(c=>c.tipo==="receber"&&!c.pago_em):[];}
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
    {k:"vencida",tit:"Parcelas vencidas",dica:"lembre o cliente no WhatsApp",itens:parcelasAbertas().filter(x=>x.p.vencimento<hj),render:x=>itemParcela("vencida",x)},
    {k:"vencehoje",tit:"Parcelas que vencem hoje",dica:"",itens:parcelasAbertas().filter(x=>x.p.vencimento===hj),render:x=>itemParcela("vencehoje",x)},
    {k:"receber",tit:"A receber sem data combinada",dica:"pronto ou entregue com saldo",itens:aReceber().filter(o=>!temParcelas(o.id))},
    {k:"notabaixa",tit:"Cliente deu nota baixa",dica:"ligue e resolva antes que vire reclamação",itens:M().pesquisa?os.filter(o=>{const a=avaliacaoDe(o.id);return a&&a.nota<=3&&agora-Date.parse(a.criado_em)<14*864e5;}):[]},
    {k:"pesquisa",tit:"Pedir avaliação do serviço",dica:"entregues nos últimos 7 dias",itens:M().pesquisa&&M().link_os?os.filter(o=>o.status==="entregue"&&o.entregue_em&&agora-Date.parse(o.entregue_em)<7*864e5&&!o.pesquisa_enviada_em&&!avaliacaoDe(o.id)):[]},
    {k:"oferta",tit:"Serviços recusados para oferecer de novo",dica:"recusados há 30 dias ou mais",itens:recusadosPend().filter(x=>!x.o.recusados_oferecidos_em&&agora-Date.parse(x.quando)>=30*864e5).map(x=>x.o)},
    {k:"revisao",tit:"Hora de chamar para a revisão",dica:"entregues há "+MESES_REVISAO+" meses ou mais",itens:paraRevisao()}
  ];
}
function inicio(){
  const os=OF.D.os, hj=U.hoje();
  const abertas=os.filter(o=>OF.ABERTAS.includes(o.status)).length, prontas=os.filter(o=>o.status==="pronto").length;
  const fat=OF.D.movimentos.filter(m=>m.data===hj&&m.tipo==="entrada"&&!m.interno).reduce((s,m)=>s+m.valor,0);
  const cr=contasReceber(), rec=aReceber().reduce((s,o)=>s+saldo(o),0)+cr.reduce((s,c)=>s+c.valor,0);
  const gs=pendencias().filter(g=>g.itens.length);
  // o que depende de uma decisão da oficina vira cartão grande; o resto segue em lista, logo abaixo
  const vistos=new Set(), dec=[];
  gs.filter(g=>FA_DEC[g.k]).forEach(g=>g.itens.forEach(o=>{if(!vistos.has(o.id)){vistos.add(o.id);dec.push([g.k,o]);}}));
  const deck=dec.slice(0,FA_MAX), nele=new Set(deck.map(([k,o])=>k+o.id));
  const resto=gs.map(g=>Object.assign({},g,{itens:FA_DEC[g.k]?g.itens.filter(o=>!nele.has(g.k+o.id)):g.itens})).filter(g=>g.itens.length);
  const serv=os.filter(o=>["em_servico","aguardando_peca"].includes(o.status)).sort((a,b)=>String(a.previsao||"9").localeCompare(String(b.previsao||"9"))).slice(0,6);
  const tit=dec.length?(dec.length===1?"1 carro depende":dec.length+" carros dependem")+" de você agora":gs.length?"Nenhum carro parado esperando você":"Tudo andando sem você";
  let h=topo("Início")+`<h2 class="fa-tit">${tit}</h2>
   <div class="fa-nums"><div><small>OS abertas</small><b data-conta="i-abertas" data-fmt="n" data-v="${abertas}">${abertas}</b></div>
   <div><small>Prontos para retirar</small><b data-conta="i-prontas" data-fmt="n" data-v="${prontas}">${prontas}</b></div>
   <div><small>Recebido hoje</small><b data-conta="i-hoje" data-v="${fat}">${brl(fat)}</b></div>
   <div><small>A receber</small><b data-conta="i-receber" data-v="${rec}">${brl(rec)}</b><span>${[aReceber().length+" OS com saldo",cr.length?cr.length+" conta"+(cr.length>1?"s":"")+" no Financeiro":""].filter(Boolean).join(" e ")}</span></div></div>`;
  if(deck.length)h+=`<div class="fa-deck" tabindex="0" role="group" aria-label="Carros que dependem de você">${deck.map(([k,o],i)=>faDecisao(k,o,i)).join("")}</div>`;
  if(serv.length)h+=`<section class="fa-sec fa-serv"><h3>Na oficina agora</h3><div class="fa-vg">${serv.map(cardOS).join("")}</div></section>`;
  if(resto.length)h+=`<section class="fa-sec"><h3>${deck.length?"Também para resolver":"Para resolver"}</h3><div class="pends">${resto.map(g=>`<div class="pend-g"><h3>${esc(g.tit)} <span class="n">${g.itens.length}</span><small>${esc(g.dica)}</small></h3>
    ${g.itens.slice(0,30).map(o=>g.render?g.render(o):itemPend(g.k,o)).join("")}</div>`).join("")}</div></section>`;
  if(!gs.length)h+=`<div class="tudo-ok"><h3>Tudo em dia</h3><p>Quando um cliente aprovar ou um carro ficar pronto, ele aparece aqui sozinho.</p><button type="button" class="btn prim" data-nova>+ Nova OS</button></div>`;
  $("#main").innerHTML=h;
  ligarAcoes($("#main"));
}
const FA_MAX=8;
const FA_DEC={aprov:"Cliente aprovou",reaprov:"Orçamento mudou, falta nova aprovação",recus:"Cliente recusou",enviar:"Orçamento pronto para enviar",cobrar:"Sem resposta há mais de 1 dia",pronto:"Carro pronto, cliente não avisado"};
function faDecisao(k,o,i){
  const mot=k==="recus"&&o.motivo_recusa?`<p class="mot">“${esc(o.motivo_recusa)}”</p>`:"";
  return `<article class="fa-dec" style="--i:${i}" data-k="p-${k}-${o.id}" data-abre="${o.id}" role="button" tabindex="0" title="Abrir a OS ${o.numero}">
    <h3>${FA_DEC[k]}</h3>${mot}<div class="q">${faPlaca(o.placa)}<div><b>${esc(faCarro(o))}</b><span>${esc(o.cliente_nome||"Cliente")}</span></div></div>
    <div class="v"><span>OS ${o.numero}</span><b>${brl(o.total)}</b></div>${faFaro(o)}<div class="acts">${pendBotoes(k,o)}</div></article>`;
}
function pendBotoes(k,o){
  return {
    reaprov:`<button class="btn mini zap" data-zap="reaprovar:${o.id}">Pedir nova aprovação</button>`,
    aprov:`<button class="btn mini ok" data-st="${o.id}:em_servico">Começar serviço</button><button class="btn mini zap" data-zap="aprovado:${o.id}">Avisar</button>`,
    recus:`<button class="btn mini" data-abre="${o.id}">Ajustar orçamento</button>`,
    enviar:`<button class="btn mini zap" data-zap="orcamento:${o.id}">Enviar orçamento</button>`,
    cobrar:`<button class="btn mini zap" data-zap="orcamento:${o.id}">Lembrar cliente</button>`,
    pronto:`<button class="btn mini zap" data-zap="pronto:${o.id}">Avisar carro pronto</button>`,
    atraso:"",
    receber:`<button class="btn mini ok" data-receber="${o.id}">Receber ${brl(saldo(o))}</button>`,
    revisao:`<button class="btn mini zap" data-zap="revisao:${o.id}">Chamar para revisão</button>`,
    pesquisa:`<button class="btn mini zap" data-zap="pesquisa:${o.id}">Pedir avaliação</button>`,
    notabaixa:`<button class="btn mini zap" data-zap="notabaixa:${o.id}">Chamar no WhatsApp</button>`,
    oferta:`<button class="btn mini zap" data-zap="oferta:${o.id}">Oferecer de novo</button>`
  }[k]||"";
}
function itemPend(k,o){
  const b=pendBotoes(k,o);
  const av=k==="notabaixa"&&avaliacaoDe(o.id), rc=k==="oferta"&&OF.recusadosDe(o);
  const extra=av?` · ${estrelas(av.nota)}${av.comentario?" “"+esc(av.comentario.slice(0,90))+"”":""}`:rc?` · ${esc(rc.map(i=>i.descricao).join(", ").slice(0,90))} (${brl(rc.reduce((s,i)=>s+(+i.qtd||1)*(+i.valor||0),0))})`:k==="recus"&&o.motivo_recusa?` · “${esc(o.motivo_recusa)}”`:k==="atraso"?` · previsão ${U.dataCurta(o.previsao)}`:k==="revisao"?` · entregue ${U.dataCurta(String(o.entregue_em).slice(0,10))}`:"";
  // a linha inteira abre a OS; os botões fazem só a ação deles
  const ent=String(o.criado_em||"").slice(0,10), dias=ent?Math.max(0,Math.round((new Date(U.hoje()+"T12:00:00")-new Date(ent+"T12:00:00"))/864e5)):null;
  const nIt=(o.itens||[]).length;
  const info=[ent?`Entrada ${U.dataCurta(ent)}${dias===0?" (hoje)":dias===1?" (ontem)":` (há ${dias} dias)`}`:"",
    o.previsao&&k!=="atraso"?`Previsão ${U.dataCurta(o.previsao)}`:"", nIt?`${nIt} ite${nIt===1?"m":"ns"}`:"", o.km!=null&&o.km!==""?`${(+o.km).toLocaleString("pt-BR")} km`:""].filter(Boolean).join(" · ");
  return `<div class="pend-i click" data-k="p-${k}-${o.id}" data-abre="${o.id}" role="button" tabindex="0" title="Abrir a OS ${o.numero}"><div class="txt"><b>OS ${o.numero} · ${esc(o.placa||"sem placa")}</b> ${pill(o.status)}<div class="muted">${esc(o.cliente_nome||"Cliente")} · ${esc(o.veiculo_desc||"")} · ${brl(o.total)}${extra}</div>${info?`<div class="muted pend-info">${esc(info)}</div>`:""}</div>
    ${b?`<div class="acts">${b}</div>`:""}<span class="pend-seta" aria-hidden="true">›</span></div>`;
}
function ligarAcoes(raiz){
  raiz.querySelectorAll("[data-abre]").forEach(b=>b.onclick=e=>{e.stopPropagation();abrirOS(b.dataset.abre);});
  raiz.querySelectorAll(".pend-i[data-abre],.oscard[data-abre],.fa-dec[data-abre]").forEach(b=>b.onkeydown=e=>{if((e.key==="Enter"||e.key===" ")&&e.target===b){e.preventDefault();abrirOS(b.dataset.abre);}});
  raiz.querySelectorAll("[data-st]").forEach(b=>b.onclick=async e=>{e.stopPropagation();const [id,st]=b.dataset.st.split(":");await tentar(()=>OF.salvarOS(id,{status:st}),"OS em “"+OF.STATUS[st]+"”.");render();});
  raiz.querySelectorAll("[data-zap]").forEach(b=>b.onclick=e=>{e.stopPropagation();const [tp,id]=b.dataset.zap.split(":");const o=OF.D.os.find(x=>x.id===id);if(!o)return;const j=abrirZapJanela();
    if(tp==="orcamento")enviarOrcamento(o,j); else if(tp==="pronto")avisarPronto(o,j); else if(tp==="reaprovar")pedirReaprovacao(o,j); else if(tp==="revisao")lembrarRevisao(o,j);
    else if(tp==="pesquisa")pedirAvaliacao(o,j); else if(tp==="oferta")oferecerRecusados(o,j); else if(tp==="notabaixa")mandarZap(j,o,T().msg_nota_baixa); else mandarZap(j,o,T().msg_aprovado);});
  raiz.querySelectorAll("[data-receber]").forEach(b=>b.onclick=e=>{e.stopPropagation();modalReceber(b.dataset.receber);});
  raiz.querySelectorAll("[data-recpar]").forEach(b=>b.onclick=e=>{e.stopPropagation();modalReceberParcela(b.dataset.recpar);});
  raiz.querySelectorAll("[data-cobrar]").forEach(b=>b.onclick=e=>{e.stopPropagation();cobrarParcela(b.dataset.cobrar,abrirZapJanela());});
  raiz.querySelectorAll("[data-parcelar]").forEach(b=>b.onclick=e=>{e.stopPropagation();modalParcelar(b.dataset.parcelar);});
}

/* =========================================================
   CAIXA "IMPORTANTE" (no topo de todas as telas)
   Junta o que precisa da atenção da oficina: contas que vencem hoje, cobranças atrasadas,
   contas a pagar vencidas, OS entregues sem pagamento no caixa e contatos a fazer.
   Contas e parcelas saem quando recebidas/pagas; contatos só saem com o "Falei" (sql/ofi_020).
   ========================================================= */
const IMP_G=[["hoje","Vence hoje","var(--warn)"],["atr","Cobranças atrasadas","var(--bad)"],["pagv","Contas a pagar vencidas","var(--bad)"],["nl","Pagamentos não lançados","var(--info)"],["ct","Contatos a fazer","var(--ok)"]];
let impFeitos=null, impFeitosLoja=null, impFeitosOk=false, impCalc=null, impAba="todos", impMostra=10, impAberta=false, impUlt=null, impVistos=null, impSnap=null, impPorK={}, impVistoT=null;
const nrmNome=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/\s+/g," ").trim();
const diasDe=d=>Math.max(0,Math.round((U.parse(U.hoje())-U.parse(d))/DIA));
const plDias=n=>n+" dia"+(n===1?"":"s");
// WhatsApp do cliente da conta: só quando o nome bate com um único cliente que tem número
function foneDoNome(nome){const n=nrmNome(nome);if(!n)return "";const cs=(OF.D.clientes||[]).filter(c=>nrmNome(c.nome)===n&&OF.foneZap(c.telefone||""));return cs.length===1?cs[0].telefone:"";}
async function carregarFeitos(){
  const loja=L().id, {data,error}=await sb.from("ofi_contatos_feitos").select("chave,feito_em").eq("barbearia_id",loja).limit(10000);
  if(loja!==L().id)return;
  impFeitos=new Map((error?[]:(data||[])).map(r=>[r.chave,r.feito_em])); impFeitosOk=true; impAtualizar();
}
function impCalcular(){
  const hj=U.hoje(), agora=Date.now(), cs=Array.isArray(contas)?contas.filter(c=>!c.pago_em):[], pa=parcelasAbertas(), out=[];
  const feito=k=>impFeitos&&impFeitos.has(k);
  // 1. vence hoje
  cs.filter(c=>c.vencimento===hj).sort((a,b)=>b.valor-a.valor).forEach(c=>out.push({k:"c:"+c.id,g:"hoje",tipo:c.tipo==="receber"?"rec":"pag",c,t:c.entidade||c.descricao,s:(c.entidade?c.descricao+" · ":"")+(c.tipo==="receber"?"a receber":"a pagar"),v:c.valor}));
  pa.filter(x=>x.p.vencimento===hj).forEach(x=>out.push({k:"p:"+x.p.id,g:"hoje",tipo:"par",x,t:x.o.cliente_nome||"Cliente",s:`Parcela ${x.p.numero}/${x.p.de} · OS ${x.o.numero}${x.o.placa?" · "+x.o.placa:""}`,v:x.p.valor}));
  // 2. cobranças atrasadas: contas juntas por cliente + parcelas de OS
  const grp=new Map(), atr=[];
  cs.filter(c=>c.tipo==="receber"&&c.vencimento<hj).forEach(c=>{const n=nrmNome(c.entidade)||"-";if(!grp.has(n))grp.set(n,{nome:c.entidade||"Sem nome",lista:[]});grp.get(n).lista.push(c);});
  grp.forEach((gr,n)=>{const l=gr.lista.sort((a,b)=>a.vencimento.localeCompare(b.vencimento)), d=diasDe(l[0].vencimento), cob=impFeitos&&impFeitos.get("cob:"+n);
    atr.push({k:"atr:"+n,g:"atr",tipo:"grp",n,lista:l,c:l.length===1?l[0]:null,t:gr.nome,v:r2(l.reduce((s,c)=>s+c.valor,0)),cob,
      s:(l.length>1?l.length+" contas vencidas · a mais antiga há "+plDias(d):"Vencida há "+plDias(d)+" · "+l[0].descricao)});});
  pa.filter(x=>x.p.vencimento<hj).forEach(x=>atr.push({k:"p:"+x.p.id,g:"atr",tipo:"par",x,t:x.o.cliente_nome||"Cliente",v:x.p.valor,cob:x.p.lembrado_em,
    s:`Parcela ${x.p.numero}/${x.p.de} · OS ${x.o.numero}${x.o.placa?" · "+x.o.placa:""} · vencida há ${plDias(diasDe(x.p.vencimento))}`}));
  atr.sort((a,b)=>(!!a.cob-!!b.cob)||b.v-a.v); out.push(...atr);
  // 3. contas a pagar vencidas (a mais antiga primeiro)
  cs.filter(c=>c.tipo==="pagar"&&c.vencimento<hj).sort((a,b)=>a.vencimento.localeCompare(b.vencimento))
    .forEach(c=>out.push({k:"c:"+c.id,g:"pagv",tipo:"pag",c,t:c.entidade||c.descricao,s:(c.entidade?c.descricao+" · ":"")+"venceu há "+plDias(diasDe(c.vencimento)),v:c.valor}));
  // 4. OS entregue com saldo e sem data combinada: o pagamento não entrou no caixa
  aReceber().filter(o=>o.status==="entregue"&&!temParcelas(o.id)).forEach(o=>{const ent=String(o.entregue_em||"").slice(0,10);
    out.push({k:"nl:"+o.id,g:"nl",tipo:"lan",o,t:`OS ${o.numero}${o.placa?" · "+o.placa:""}`,v:saldo(o),
      s:`${o.cliente_nome||"Cliente"}${ent?" · entregue "+U.dataCurta(ent):""} · ${+o.pago_valor>0?"recebido "+brl(o.pago_valor)+" de "+brl(o.total):"nada lançado no caixa"}`});});
  // 5. contatos a fazer: só saem com o "Falei"
  const ct=(k,o,t,s,zap)=>{if(!feito(k))out.push({k,g:"ct",tipo:"ct",o,t,s,zap});};
  OF.D.os.forEach(o=>{
    const qual=`OS ${o.numero}${o.placa?" · "+o.placa:""}`;
    if(o.status==="pronto")ct("pronto:"+o.id,o,"Avisar: carro pronto · "+qual,o.avisado_pronto_em?`${o.cliente_nome||"Cliente"} · WhatsApp aberto em ${U.dataCurta(String(o.avisado_pronto_em).slice(0,10))}, confirme se falou`:`${o.cliente_nome||"Cliente"} ainda não foi avisado`,"pronto");
    if(o.status==="aguardando"&&o.enviado_em&&agora-Date.parse(o.enviado_em)>864e5)ct("orc:"+o.id+":"+String(o.enviado_em).slice(0,16),o,"Orçamento sem resposta · "+qual,`${o.cliente_nome||"Cliente"} · enviado há ${plDias(Math.floor((agora-Date.parse(o.enviado_em))/864e5))}`,"orc");
    if(o.status==="recusada"&&o.respondido_em&&agora-Date.parse(o.respondido_em)<7*864e5)ct("recus:"+o.id,o,"Cliente recusou · "+qual,`${o.cliente_nome||"Cliente"}${o.motivo_recusa?" · “"+o.motivo_recusa+"”":""} · ligue ou ajuste o orçamento`,"");
    if(M().pesquisa){const a=avaliacaoDe(o.id);if(a&&a.nota<=3&&agora-Date.parse(a.criado_em)<14*864e5)ct("nota:"+o.id,o,"Nota baixa · "+qual,`${o.cliente_nome||"Cliente"} deu ${a.nota} estrela${a.nota>1?"s":""}${a.comentario?" · “"+a.comentario.slice(0,80)+"”":""}`,"nota");}
  });
  // "novo": o que apareceu desde a última vez que a lista foi aberta
  const chaveV="ef_imp_vistos_"+L().id, carregando=!Array.isArray(contas)||!impFeitosOk;
  if(impVistos===null){try{const v=localStorage.getItem(chaveV);if(v)impVistos=new Set(JSON.parse(v));}catch(e){}}
  if(impVistos===null&&!carregando){impVistos=new Set(out.map(i=>i.k));try{localStorage.setItem(chaveV,JSON.stringify([...impVistos]));}catch(e){}}
  const vistos=impSnap||impVistos;
  out.forEach(i=>{i.novo=!!vistos&&!vistos.has(i.k);});
  const soma=g=>r2(out.filter(i=>i.g===g).reduce((s,i)=>s+(i.v||0),0));
  return {itens:out,carregando,novos:impVistos?out.filter(i=>!impVistos.has(i.k)).length:0,atr:soma("atr"),pagv:soma("pagv"),hoje:soma("hoje")};
}
function impBotao(fixo){try{return impBotao0(fixo);}catch(e){return "";}}
function impBotao0(fixo){return `<button type="button" class="impt${fixo?" impt-fixo":""}" data-imp aria-haspopup="dialog">${impMiolo()}</button>`;}
function impMiolo(){const c=impCalc, n=c?c.itens.length:0;
  const sub=!c||(c.carregando&&!n)?"verificando…":n?(c.novos?c.novos+" novo"+(c.novos>1?"s":"")+" · ":"")+"precisa da sua atenção":"tudo em dia";
  return `<span class="sino" aria-hidden="true">${n||!c?"!":"✓"}</span><span class="tx">Importante<small>${sub}</small></span><span class="n">${n?n:"✓"}</span>`;}
function impPintar(el){const n=impCalc?impCalc.itens.length:0;el.classList.toggle("zero",!!impCalc&&!n);el.innerHTML=impMiolo();el.setAttribute("aria-label","Importante: "+(n?n+" itens precisam da sua atenção":"tudo em dia"));}
function impAtualizar(){try{impAtualizar0();}catch(e){console.error("importante",e);}}
function impAtualizar0(){
  impLinha();
  if(!OF.loja||$("#telaApp").hidden)return;
  impMontar();
  if(contas===null){contas="carregando";carregarContas();}
  if(impFeitosLoja!==L().id){impFeitos=new Map();impFeitosOk=false;impFeitosLoja=L().id;impVistos=null;carregarFeitos();}
  impCalc=impCalcular();
  document.querySelectorAll("[data-imp]").forEach(impPintar);
  impFixoPos();
  if(impAberta)impDesenhar();
  if(view==="baixa")bxPintar();
  const bb=$("#bdgBaixa"); if(bb){const n=nBaixa();bb.textContent=n>99?"99+":(n||"");bb.hidden=!n;bb.title=n?"Receber e fechar OS: o mesmo total das abas do Dar baixa":"";}
}
// quando o topo da tela sai da vista, a caixa fica presa no canto (no celular, logo abaixo do menu)
function impFixoPos(){
  const f=$("#impFixo"); if(!f)return;
  const cel=innerWidth<=980, a=cel?$("#telaApp aside"):null, lim=a?Math.max(0,a.getBoundingClientRect().bottom):0;
  const alvo=$("#main .topo [data-imp]"), r=alvo&&alvo.getBoundingClientRect();
  const ve=!!r&&r.width>0&&r.bottom>lim+4&&r.top<innerHeight;
  const mostrar=!$("#telaApp").hidden&&!ve&&!impAberta;
  if(f.hidden===mostrar)f.hidden=!mostrar;
  f.style.top=mostrar&&cel?(lim+8)+"px":"";
}
function impMontar(){
  if($("#impGav"))return;
  document.body.insertAdjacentHTML("beforeend",`${impBotao(true).replace("<button","<button id=\"impFixo\" hidden")}<div class="impt-fundo" id="impFundo"></div>
    <section class="impt-gav" id="impGav" role="dialog" aria-modal="true" aria-label="Importante" tabindex="-1"><div class="impt-gh"><div class="impt-l1"><h3>Importante</h3><button type="button" class="impt-x" id="impX" aria-label="Fechar">×</button></div>
    <div class="impt-res" id="impRes"></div><div class="impt-abas" id="impAbas" role="tablist"></div></div><div class="impt-gb" id="impLista"></div><div class="impt-desf" id="impDesf" hidden></div></section>`);
  document.addEventListener("click",e=>{const b=e.target.closest("[data-imp]");if(b){e.preventDefault();impAbrir();}});
  $("#impFundo").onclick=$("#impX").onclick=impFechar;
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&impAberta&&!$("#modal"))impFechar();});
  $("#impAbas").onclick=e=>{const b=e.target.closest("[data-ig]");if(!b)return;impAba=b.dataset.ig;impMostra=10;impDesenhar();$("#impLista").scrollTop=0;};
  $("#impLista").onclick=impClique; $("#impDesf").onclick=e=>{if(e.target.closest("[data-desf]"))impDesfazer();};
  let raf=0; const pos=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;impFixoPos();});};
  addEventListener("scroll",pos,{passive:true}); addEventListener("resize",()=>{impLinha();pos();});
  new MutationObserver(()=>{cancelAnimationFrame(raf);raf=0;requestAnimationFrame(()=>{impLinha();const a=$("#main .topo [data-imp]");if(a&&impCalc)impPintar(a);impFixoPos();});}).observe($("#main"),{childList:true});
  setInterval(impAtualizar,60000);
}
function impAbrir(){
  if(!impCalc)impAtualizar();
  impAberta=true; impSnap=impVistos?new Set(impVistos):null; impAba="todos"; impMostra=10;
  document.body.classList.add("impt-aberta"); impDesenhar(); impFixoPos(); setTimeout(()=>{const g=$("#impGav");if(g)g.focus();},60);
  // depois de aberta, o que estava na lista deixa de ser "novo" (a marca continua até fechar)
  clearTimeout(impVistoT); impVistoT=setTimeout(()=>{if(!impAberta||!impCalc||impCalc.carregando)return;impVistos=new Set(impCalc.itens.map(i=>i.k));
    try{localStorage.setItem("ef_imp_vistos_"+L().id,JSON.stringify([...impVistos]));}catch(e){} impCalc=impCalcular(); document.querySelectorAll("[data-imp]").forEach(impPintar);},1500);
}
function impFechar(){impAberta=false;impSnap=null;document.body.classList.remove("impt-aberta");impAtualizar();}
function impAcoes(i){
  const B=(a,t,cl)=>`<button type="button" class="${cl||""}" data-ia="${a}">${t}</button>`;
  if(i.tipo==="rec")return B("baixa","✓ Entrou","ck")+(foneDoNome(i.c.entidade)?B("zapc","WhatsApp","wa"):"")+B("data","Mudar data");
  if(i.tipo==="pag")return B("baixa","✓ Pagou","ck sai")+B("data","Mudar data");
  if(i.tipo==="par")return B("recpar","✓ Entrou","ck")+B("cobpar",i.x.p.lembrado_em?"Lembrar de novo":"WhatsApp","wa")+B("os","Abrir OS");
  if(i.tipo==="grp")return (i.c?B("baixa","✓ Entrou","ck"):B("lista","✓ Dar baixa ("+i.lista.length+")","ck"))+(foneDoNome(i.t)?B("zapc","WhatsApp","wa"):"")+(i.cob?"":B("falei","✓ Cobrei"))+(i.c?B("data","Mudar data"):"");
  if(i.tipo==="lan")return B("receber","✓ Lançar no caixa","ck")+B("parcelar","Combinar data")+B("os","Abrir OS");
  return (i.zap?B("zapct","WhatsApp","wa"):"")+B("falei","✓ Falei","ck")+B("os","Abrir OS");
}
function impDesenhar(){
  const c=impCalc; if(!c||!$("#impGav"))return;
  const lista=$("#impLista"), topo=lista.scrollTop, it=c.itens; impPorK={}; it.forEach(i=>impPorK[i.k]=i);
  $("#impRes").innerHTML=`<div class="r"><small>Cobranças atrasadas</small><b>${brl(c.atr)}</b></div><div class="a"><small>Contas vencidas</small><b>${brl(c.pagv)}</b></div><div class="h"><small>Vence hoje</small><b>${brl(c.hoje)}</b></div>`;
  $("#impAbas").innerHTML=[["todos","Tudo"],...IMP_G].map(([g,n])=>{const q=g==="todos"?it.length:it.filter(i=>i.g===g).length;
    return q||g==="todos"||g===impAba?`<button type="button" role="tab" data-ig="${g}" class="${impAba===g?"on":""}" aria-selected="${impAba===g}">${n}<i>${q}</i></button>`:"";}).join("");
  const h=impSecoes(it,impAba,impMostra);
  lista.innerHTML=h||(c.carregando?`<div class="impt-vazio">Verificando…</div>`:`<div class="impt-vazio"><b>Tudo em dia ✓</b><br>Nada precisa da sua atenção agora.</div>`);
  lista.scrollTop=topo;
  const d=$("#impDesf"), u=impUlt&&impUlt.ate>Date.now()?impUlt:null; d.hidden=!u; d.innerHTML=u?`<span>${esc(u.txt)}</span><button type="button" class="btn mini ghost" data-desf>Desfazer</button>`:"";
  if(u){clearTimeout(impDesenhar._t);impDesenhar._t=setTimeout(()=>{if(impAberta)impDesenhar();},u.ate-Date.now()+50);}
}
// as seções da lista (a gaveta e a aba Importante da tela Dar baixa usam a mesma)
function impSecoes(it,aba,mostraN){
  let h="";
  for(const [g,n,cor] of IMP_G){ if(aba!=="todos"&&aba!==g)continue; const l=it.filter(i=>i.g===g); if(!l.length)continue;
    const lim=aba==="todos"?(g==="atr"?mostraN:30):mostraN*3, mostra=l.slice(0,lim);
    h+=`<div class="impt-sec"><h4><span class="dot" style="background:${cor}"></span>${n}<span class="q">${l.length}</span></h4>`+mostra.map(i=>{
      const tags=(i.novo?'<span class="tag novo">novo</span>':"")+(g==="atr"||g==="pagv"?'<span class="tag atr">atrasado</span>':"")+(g==="hoje"?'<span class="tag hj">hoje</span>':"")+(i.cob&&g==="atr"?`<span class="tag ok">cobrado ${U.dataCurta(U.iso(new Date(i.cob)))}</span>`:"");
      return `<div class="impt-it" data-k="${esc(i.k)}"><div class="chk" aria-hidden="true"></div><div class="info"><div class="t">${esc(i.t)}${tags}</div><div class="s">${esc(i.s)}</div><div class="acoes">${impAcoes(i)}</div></div>${i.v?`<div class="v">${brl(i.v)}</div>`:""}</div>`;}).join("")
      +(l.length>lim?`<button type="button" class="impt-mais" data-ia="mais" data-g="${g}">Ver mais ${l.length-lim}${g==="atr"?" cobranças, juntas por cliente":""}</button>`:"")+`</div>`;
  }
  return h;
}
function impClique(e){
  const b=e.target.closest("[data-ia]"); if(!b)return; const a=b.dataset.ia;
  if(a==="mais"){if(impAba==="todos"&&b.dataset.g!=="atr"){impAba=b.dataset.g;impMostra=10;}else impMostra+=impAba==="todos"?20:10;impDesenhar();return;}
  const el=b.closest(".impt-it"), i=el&&impPorK[el.dataset.k]; if(!i)return;
  const os=i.o||(i.x&&i.x.o), c=i.c;
  if(a==="baixa"&&c)modalBaixa(c);
  else if(a==="data"&&c)modalConta(c.tipo,c);
  else if(a==="lista")impModalLista(i);
  else if(a==="recpar")modalReceberParcela(i.x.p.id);
  else if(a==="cobpar")cobrarParcela(i.x.p.id,abrirZapJanela());
  else if(a==="receber")modalReceber(os.id);
  else if(a==="parcelar")modalParcelar(os.id);
  else if(a==="os"&&os){impFechar();abrirOS(os.id);}
  else if(a==="falei")impMarcar(i.tipo==="grp"?"cob:"+i.n:i.k,el,i.tipo==="grp"?"Cobrança marcada como feita.":"Contato marcado como feito.");
  else if(a==="zapc")impZapCobranca(i);
  else if(a==="zapct"){const j=abrirZapJanela(); if(i.zap==="pronto")avisarPronto(os,j); else if(i.zap==="orc")enviarOrcamento(os,j); else mandarZap(j,os,T().msg_nota_baixa);}
}
// lembrete de conta a receber pelo WhatsApp (o item continua até dar baixa)
function impZapCobranca(i){
  const nome=i.tipo==="grp"?i.t:i.c.entidade, l=i.lista||[i.c], fone=foneDoNome(nome), j=abrirZapJanela();
  const total=r2(l.reduce((s,c)=>s+c.valor,0)), prim=String(nome||"").trim().split(/\s+/)[0]||"";
  const txt=`Olá${prim?", "+prim:""}! Aqui é da ${L().nome}. `+(l.length>1?`Passando para lembrar das ${l.length} contas em aberto conosco, que somam ${brl(total)}, a mais antiga com vencimento em ${U.dataCurta(l[0].vencimento)}/${l[0].vencimento.slice(0,4)}.`
    :`Passando para lembrar do pagamento de ${brl(total)}, com vencimento em ${U.dataCurta(l[0].vencimento)}/${l[0].vencimento.slice(0,4)}.`)+" Qualquer dúvida, é só chamar.";
  zapTexto(j,fone,txt);
}
function impModalLista(i){
  const tot=()=>r2(i.lista.filter(c=>!c.pago_em).reduce((s,c)=>s+c.valor,0));
  modal(`<h2>${esc(i.t)}</h2><p class="muted" style="margin:-4px 0 12px">${i.lista.length} contas vencidas · ${brl(tot())}. Marque o que já entrou.</p>
    <div class="impt-ml">${i.lista.map(c=>`<div class="impt-ml-l"><div class="d"><b>${esc(c.descricao)}</b><small>venceu ${U.dataCurta(c.vencimento)}/${c.vencimento.slice(0,4)} · há ${plDias(diasDe(c.vencimento))}</small></div><b class="v">${brl(c.valor)}</b>
      <button type="button" class="btn mini ok" data-mb="${c.id}">✓ Entrou</button><button type="button" class="btn mini ghost" data-md="${c.id}">Data</button></div>`).join("")}</div>
    <div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`,()=>{
    const ach=id=>i.lista.find(c=>c.id===id);
    document.querySelectorAll("[data-mb]").forEach(b=>b.onclick=()=>{const c=ach(b.dataset.mb);if(c)modalBaixa(c);});
    document.querySelectorAll("[data-md]").forEach(b=>b.onclick=()=>{const c=ach(b.dataset.md);if(c)modalConta(c.tipo,c);});
  });
}
async function impMarcar(ch,el,txt){
  if(el){el.classList.add("feito");el.querySelectorAll("button").forEach(b=>b.disabled=true);}
  const r=await tentar(async()=>{const {error}=await sb.from("ofi_contatos_feitos").upsert({barbearia_id:L().id,chave:ch,feito_em:new Date().toISOString()},{onConflict:"barbearia_id,chave"});if(error)throw error;return true;});
  if(!r){if(el){el.classList.remove("feito");el.querySelectorAll("button").forEach(b=>b.disabled=false);}return;}
  impFeitos.set(ch,new Date().toISOString()); impUlt={ch,txt,ate:Date.now()+12000};
  if(el){el.classList.add("saindo");setTimeout(impAtualizar,320);}else impAtualizar();
}
async function impDesfazer(){
  const u=impUlt; if(!u)return; impUlt=null;
  const r=await tentar(async()=>{const {error}=await sb.from("ofi_contatos_feitos").delete().eq("barbearia_id",L().id).eq("chave",u.ch);if(error)throw error;return true;});
  if(r)impFeitos.delete(u.ch); impAtualizar();
}

/* =========================================================
   DAR BAIXA (tela do celular): receber o que entrou e fechar as OS prontas.
   No iPhone, o painel vira app pela "Adicionar à Tela de Início" e abre direto aqui.
   Cada baixa usa as mesmas janelas do resto do painel (lança no caixa uma vez só) e pode ser desfeita.
   ========================================================= */
let bxAba="receber", bxMax={atr:20,nl:20}, bxImpMostra=10, bxAntes=null, bxUlt=null;
function ehApp(){try{return !!(navigator.standalone||(window.matchMedia&&matchMedia("(display-mode: standalone)").matches));}catch(e){return false;}}
// ícone e nome do app no iPhone: a logo da oficina num quadrado preto (se a imagem não deixar, usa a própria logo)
function iconeApp(){
  const nm=document.getElementById("metaAppNome"); if(nm)nm.content=String(L().nome||"Oficina").slice(0,24);
  const ln=document.getElementById("appIcone"), src=OF.logo(); if(!ln||!src)return;
  const img=new Image(); img.crossOrigin="anonymous";
  img.onload=()=>{try{const c=document.createElement("canvas");c.width=c.height=180;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,180,180);
      const m=18,k=Math.min((180-2*m)/img.width,(180-2*m)/img.height),w=img.width*k,h=img.height*k;x.drawImage(img,(180-w)/2,(180-h)/2,w,h);ln.href=c.toDataURL("image/png");}catch(e){ln.href=src;}};
  img.onerror=()=>{ln.href=src;}; img.src=src;
}
// número do Dar baixa: o que está nas abas Receber e Fechar OS (assim o número de fora bate com o de dentro)
function nBaixa(){return OF.D.os.filter(o=>o.status==="pronto").length+bxReceber().length;}
function bxProntas(){return OF.D.os.filter(o=>o.status==="pronto").sort((a,b)=>String(a.pronto_em||a.atualizado_em||"").localeCompare(String(b.pronto_em||b.atualizado_em||"")));}
function bxReceber(){const c=impCalc;return c?c.itens.filter(i=>(i.g==="hoje"&&(i.tipo==="rec"||i.tipo==="par"))||i.g==="atr"||i.g==="nl"):[];}
function baixa(){
  $("#main").innerHTML=topo("Dar baixa")+`<div class="bx"><div class="bx-res" id="bxRes"></div><div class="bx-abas" id="bxAbas" role="tablist"></div><div id="bxCorpo"></div></div><div class="bx-desf" id="bxDesf" hidden></div>`;
  $("#bxAbas").onclick=e=>{const b=e.target.closest("[data-bx]");if(!b)return;bxAba=b.dataset.bx;bxMax={atr:20,nl:20};bxImpMostra=10;bxPintar();window.scrollTo(0,0);};
  $("#bxCorpo").onclick=bxClique;
  $("#bxDesf").onclick=e=>{const b=e.target.closest("[data-desf]");if(!b)return;if(b.dataset.desf==="imp")impDesfazer();else bxDesfazer();};
  bxPintar();
}
function bxItem(i,botoes,extra){return `<div class="bx-it" data-k="${esc(i.k)}"><div class="l1"><b>${esc(i.t)}</b>${i.v?`<b class="v">${brl(i.v)}</b>`:""}</div><div class="l2">${esc(i.s||"")}${extra||""}</div><div class="bts">${botoes}</div></div>`;}
function bxListaReceber(rec){
  const B=(a,t,cl)=>`<button type="button" class="b ${cl||"gh"}" data-bxa="${a}">${t}</button>`;
  const bts=i=>{
    if(i.tipo==="rec")return B("baixa","✓ Recebido","ok")+(foneDoNome(i.c.entidade)?B("zapc","WhatsApp"):"")+B("data","Outra data");
    if(i.tipo==="par")return B("recpar","✓ Recebido","ok")+B("cobpar","WhatsApp")+B("os","OS");
    if(i.tipo==="grp")return (i.c?B("baixa","✓ Recebido","ok"):B("lista","✓ Recebido ("+i.lista.length+")","ok"))+(foneDoNome(i.t)?B("zapc","WhatsApp"):"")+(i.c?B("data","Outra data"):"");
    if(i.tipo==="lan")return B("receber","✓ Recebido","ok")+B("parcelar","Combinar data")+B("os","OS");
    return "";};
  const tag=i=>i.g==="hoje"?' <span class="tag hj">hoje</span>':i.cob?` <span class="tag ok">cobrado ${U.dataCurta(U.iso(new Date(i.cob)))}</span>`:"";
  const sec=(g,tit,l)=>!l.length?"":`<div class="bx-sec">${tit} · ${l.length}</div>`+(g?l.slice(0,bxMax[g]):l).map(i=>bxItem(i,bts(i),tag(i))).join("")
    +(g&&l.length>bxMax[g]?`<button type="button" class="impt-mais" data-bxa="mais" data-g="${g}">Ver mais (faltam ${l.length-bxMax[g]})</button>`:"");
  const h=sec("","Vence hoje",rec.filter(i=>i.g==="hoje"))+sec("atr","Atrasados",rec.filter(i=>i.g==="atr"))+sec("nl","OS entregues sem pagamento no caixa",rec.filter(i=>i.g==="nl"));
  return h||`<div class="impt-vazio"><b>Nada para receber agora ✓</b><br>Nenhuma conta vencendo hoje nem atrasada.</div>`;
}
function bxListaFechar(pr){
  if(!pr.length)return `<div class="impt-vazio"><b>Nenhuma OS pronta ✓</b><br>Quando o carro ficar pronto, ele aparece aqui para fechar.</div>`;
  return `<div class="bx-sec">Prontas para entregar · ${pr.length}</div>`+pr.map(o=>{const sd=saldo(o), pr0=String(o.pronto_em||"").slice(0,10);
    const i={k:"os:"+o.id,t:`OS ${o.numero}${o.placa?" · "+o.placa:""}`,v:o.total,
      s:`${o.cliente_nome||"Cliente"}${o.veiculo_desc?" · "+o.veiculo_desc:""}${pr0?" · pronta "+(pr0===U.hoje()?"hoje":"desde "+U.dataCurta(pr0)):""}${sd<=0.009?" · já pago":+o.pago_valor>0?" · falta "+brl(sd):""}`};
    const B=(a,t,cl)=>`<button type="button" class="b ${cl||"gh"}" data-bxa="${a}" data-os="${o.id}">${t}</button>`;
    return bxItem(i,sd>0.009?B("pago","Entregue e pago","pri")+B("prazo","Entregue a prazo")+B("os","OS"):B("entregar","✓ Entregue","pri")+B("os","OS"));}).join("");
}
// só troca o que mudou, para o toque no celular não cair num botão que acabou de ser redesenhado
function bxPor(el,h){if(el&&el._h!==h){el.innerHTML=h;el._h=h;}}
function bxPintar(){
  if(view!=="baixa"||!$("#bxCorpo"))return;
  bxConferir();
  const c=impCalc, rec=bxReceber(), pr=bxProntas(), nImp=c?c.itens.length:0;
  const hoje=r2(rec.filter(i=>i.g==="hoje").reduce((s,i)=>s+(i.v||0),0)), atr=r2(rec.filter(i=>i.g==="atr").reduce((s,i)=>s+(i.v||0),0));
  bxPor($("#bxRes"),`<div><small>Vence hoje</small><b>${brl(hoje)}</b></div><div class="neg"><small>Atrasado</small><b>${brl(atr)}</b></div>`);
  bxPor($("#bxAbas"),[["receber","Receber",rec.length],["fechar","Fechar OS",pr.length],["imp","Importante",nImp]].map(([k,n,q])=>`<button type="button" role="tab" data-bx="${k}" class="${bxAba===k?"on":""}" aria-selected="${bxAba===k}">${n}<i>${q}</i></button>`).join(""));
  const corpo=$("#bxCorpo");
  if(bxAba==="fechar")bxPor(corpo,bxListaFechar(pr));
  else if(!c||(c.carregando&&!c.itens.length))bxPor(corpo,`<div class="impt-vazio">Verificando…</div>`);
  else if(bxAba==="receber")bxPor(corpo,bxListaReceber(rec));
  else{impPorK={};c.itens.forEach(i=>impPorK[i.k]=i);bxPor(corpo,`<div class="bx-imp">${impSecoes(c.itens,"todos",bxImpMostra)||`<div class="impt-vazio"><b>Tudo em dia ✓</b><br>Nada precisa da sua atenção agora.</div>`}</div>`);}
  const d=$("#bxDesf"), ub=bxUlt&&bxUlt.ate>Date.now()?bxUlt:null, ui=!ub&&impUlt&&impUlt.ate>Date.now()?impUlt:null, u=ub||ui;
  d.hidden=!u; bxPor(d,u?`<span>${esc(u.txt)}</span><button type="button" class="btn mini ghost" data-desf="${ub?"bx":"imp"}">Desfazer</button>`:"");
  clearTimeout(bxPintar._t); if(u)bxPintar._t=setTimeout(bxPintar,Math.max(200,u.ate-Date.now()+50));
}
// guarda como estava antes de uma baixa, para saber o que ela mudou e poder desfazer
function bxMarcar(){bxAntes={t:Date.now(),mv:new Set(OF.D.movimentos.map(m=>m.id)),pa:new Map(OF.D.parcelas.map(p=>[p.id,p.movimento_id])),st:new Map(OF.D.os.map(o=>[o.id,o.status]))};}
function bxConferir(){
  const a=bxAntes; if(!a)return; if(Date.now()-a.t>180000){bxAntes=null;return;} if($("#modal"))return;
  const ids=new Map();
  OF.D.movimentos.filter(m=>!a.mv.has(m.id)).forEach(m=>ids.set(m.id,m.tipo==="entrada"?m.valor:0));
  OF.D.parcelas.filter(p=>p.movimento_id&&a.pa.has(p.id)&&!a.pa.get(p.id)).forEach(p=>{if(!ids.has(p.movimento_id))ids.set(p.movimento_id,p.valor);});
  const st=OF.D.os.filter(o=>o.status==="entregue"&&a.st.has(o.id)&&a.st.get(o.id)!=="entregue").map(o=>[o.id,a.st.get(o.id)]);
  if(!ids.size&&!st.length)return;
  bxAntes=null;
  const tot=r2([...ids.values()].reduce((s,v)=>s+(+v||0),0));
  bxUlt={mvs:[...ids.keys()],st,ate:Date.now()+15000,txt:[tot>0?brl(tot)+" lançado no caixa":"",st.length?(st.length>1?st.length+" OS entregues":"OS entregue"):""].filter(Boolean).join(" · ")};
}
async function bxDesfazer(){
  const u=bxUlt; if(!u)return; bxUlt=null; bxPintar();
  const ok=await tentar(async()=>{
    for(const id of u.mvs){
      for(const c of (Array.isArray(contas)?contas:[]).filter(c=>c.movimento_id===id)){const {error}=await sb.from("ofi_contas").update({pago_em:null,movimento_id:null}).eq("id",c.id);if(error)throw error;}
      if(OF.D.movimentos.some(m=>m.id===id))await OF.delMovimento(id);
      else{const {error}=await sb.from("movimentos").delete().eq("id",id).eq("barbearia_id",L().id);if(error)throw error;}
      OF.D.parcelas.forEach(p=>{if(p.movimento_id===id)p.movimento_id=null;});
    }
    for(const [id,ant] of u.st)await OF.salvarOS(id,{status:ant,entregue_em:null});
    return true;},"Desfeito.");
  if(ok){await carregarContas();if(!OF.aoVivo)await OF.recarregar();}
  render();
}
async function bxEntregar(o){
  bxMarcar();
  await tentar(()=>OF.salvarOS(o.id,{status:"entregue"}),window.EFA?"":"OS #"+o.numero+" entregue.");
  render(); if(window.EFA)EFA.feito("OS entregue","OS #"+o.numero+(o.placa?" · "+o.placa:""));
}
function bxClique(e){
  const b=e.target.closest("[data-bxa],[data-ia]"); if(!b)return;
  if(b.dataset.ia){ // aba Importante: as mesmas ações da caixa
    if(b.dataset.ia==="mais"){if(b.dataset.g==="atr"){bxImpMostra+=20;bxPintar();}else{impAbrir();impAba=b.dataset.g;impDesenhar();}return;}
    bxMarcar(); impClique(e); return;}
  const a=b.dataset.bxa;
  if(a==="mais"){bxMax[b.dataset.g]+=20;bxPintar();return;}
  const os=b.dataset.os&&OF.D.os.find(o=>o.id===b.dataset.os);
  if(os){
    if(a==="pago"){bxMarcar();modalReceber(os.id);}
    else if(a==="prazo"){bxMarcar();modalParcelar(os.id,()=>tentar(()=>OF.salvarOS(os.id,{status:"entregue"})));}
    else if(a==="entregar")bxEntregar(os);
    else if(a==="os")abrirOS(os.id);
    return;}
  const el=b.closest(".bx-it"), i=el&&impCalc&&impCalc.itens.find(x=>x.k===el.dataset.k); if(!i)return;
  const c=i.c, o=i.o||(i.x&&i.x.o);
  if(["baixa","lista","recpar","receber","parcelar"].includes(a))bxMarcar();
  if(a==="baixa"&&c)modalBaixa(c);
  else if(a==="data"&&c)modalConta(c.tipo,c);
  else if(a==="lista")impModalLista(i);
  else if(a==="recpar")modalReceberParcela(i.x.p.id);
  else if(a==="cobpar")cobrarParcela(i.x.p.id,abrirZapJanela());
  else if(a==="receber"&&o)modalReceber(o.id);
  else if(a==="parcelar"&&o)modalParcelar(o.id);
  else if(a==="os"&&o)abrirOS(o.id);
  else if(a==="zapc")impZapCobranca(i);
}

/* =========================================================
   BALCÃO DE OS (quadro em tempo real)
   ========================================================= */
let balAba=(()=>{try{return localStorage.getItem("ef_bal_aba")||"todas"}catch(e){return "todas"}})(), balPag=1, balPP=+(localStorage.getItem("ef_bal_pp"))||25;
const COLUNAS=[["orcamento","Orçamento",["orcamento","recusada"]],["aguardando","Aguardando cliente",["aguardando"]],["aprovada","Aprovada",["aprovada"]],
  ["em_servico","Em serviço",["em_servico"]],["aguardando_peca","Aguardando peça",["aguardando_peca"]],["pronto","Pronto",["pronto"]]];
const bate=o=>{if(!busca)return true;const q=busca.toLowerCase(), qp=normPlaca(busca);return (qp&&o.placa.includes(qp))||String(o.numero)===busca.trim()||(o.cliente_nome||"").toLowerCase().includes(q)||(o.veiculo_desc||"").toLowerCase().includes(q);};
function cardOS(o){
  const ent=String(o.criado_em||"").slice(0,10), fim=["pronto","entregue","cancelada"].includes(o.status), atr=o.previsao&&o.previsao<U.hoje()&&!fim;
  const selos=[o.garantia_de?`<span class="selo-ofi azul">Retorno de garantia</span>`:"",
    o.reaprovar?`<span class="selo-ofi amarelo">Falta nova aprovação</span>`:(o.itens_recusados||[]).length&&o.status!=="recusada"?`<span class="chip">${o.itens_recusados.length} recusado(s)</span>`:""].filter(Boolean).join("");
  const prev=o.status==="pronto"&&saldo(o)>0.009?`<span class="ar">A receber ${brl(saldo(o))}</span>`:o.previsao&&!fim?`<span class="${atr?"neg":""}">${atr?"Atrasada, era ":"Entrega "}${U.dataCurta(o.previsao)}</span>`:"";
  return `<div class="oscard st-${o.status} ${destaque.has(o.id)?"novo":""}" data-abre="${o.id}" data-k="os-${o.id}" tabindex="0" role="button" aria-label="Abrir OS ${o.numero}">
    <div class="l1">${faPlaca(o.placa)}<div class="m"><p><b title="${esc(o.veiculo_desc||"")}">${esc(faCarro(o))}</b><strong>${brl(o.total)}</strong></p>
      <p><span>${esc(o.cliente_nome||"Cliente")}${o.mecanico?`<u>, ${esc(o.mecanico)}</u>`:""}</span><em>${esc(OF.STATUS[o.status]||o.status)}</em></p></div></div>
    ${faFaro(o)}<div class="pe"><span>OS ${o.numero}${ent?`, entrou ${U.dataCurta(ent)}`:""}</span>${prev}</div>
    ${selos?`<div class="tags">${selos}</div>`:""}</div>`;
}
function balcao(){
  const os=OF.D.os.filter(bate);
  let ordOS="novas"; try{ordOS=localStorage.getItem("ef_ord_os")==="antigas"?"antigas":"novas";}catch(e){}
  const dir=ordOS==="antigas"?1:-1;
  // ordem pela data de entrada (a data do cartão); empate pelo número da OS
  const porData=(a,b)=>dir*(String(a.criado_em||"").localeCompare(String(b.criado_em||""))||((a.numero||0)-(b.numero||0)));
  let h=topo("Balcão de OS",`<input class="busca" id="inBusca" placeholder="Buscar placa, cliente ou nº" value="${esc(busca)}"><label class="ord-os" title="Ordem das OS pela data de entrada"><span>Ordem</span><select id="ordOS"><option value="novas"${ordOS==="novas"?" selected":""}>Mais novas primeiro</option><option value="antigas"${ordOS==="antigas"?" selected":""}>Mais antigas primeiro</option></select></label>`);
  // lista com abas por etapa (substitui o quadro de colunas, que ficava enorme com muitas OS)
  const abertas=os.filter(o=>COLUNAS.some(c=>c[2].includes(o.status))).sort(porData);
  if(balAba!=="todas"&&!COLUNAS.some(c=>c[0]===balAba))balAba="todas";
  const daAba=balAba==="todas"?abertas:abertas.filter(o=>COLUNAS.find(c=>c[0]===balAba)[2].includes(o.status));
  const chipA=(k,t,n)=>`<button class="chip ${balAba===k?"on":""}" data-bala="${k}">${t} <span class="n">${n}</span></button>`;
  h+=`<div class="pfiltros bal-abas">${chipA("todas","Todas abertas",abertas.length)}${COLUNAS.map(([k,n,sts])=>chipA(k,n,abertas.filter(o=>sts.includes(o.status)).length)).join("")}</div>`;
  if(![25,50,100,200].includes(balPP))balPP=25;
  const balPags=Math.max(1,Math.ceil(daAba.length/balPP)); if(balPag>balPags)balPag=balPags; if(balPag<1)balPag=1;
  const bIni=(balPag-1)*balPP;
  h+=`<div id="listaBal">${daAba.length?`<div class="fa-vg">${daAba.slice(bIni,bIni+balPP).map(cardOS).join("")}</div>`
    :`<div class="tudo-ok"><h3>${busca?"Nenhum carro com essa busca":balAba==="todas"?"Balcão livre":"Nenhum carro nesta etapa"}</h3><p>${busca?"Confira a placa, o nome ou o número da OS.":balAba==="todas"?"Abra a primeira OS do dia pela placa.":"Os carros aparecem aqui quando a OS chega nesta etapa."}</p>${busca?"":`<button type="button" class="btn prim" data-nova>+ Nova OS</button>`}</div>`}</div>${paginacao(daAba.length,balPag,balPags,balPP,bIni,"balPP","OS")}`;
  const fech=os.filter(o=>["entregue","cancelada"].includes(o.status)).sort((a,b)=>dir*(String(a.entregue_em||a.criado_em||"").localeCompare(String(b.entregue_em||b.criado_em||""))||((a.numero||0)-(b.numero||0))));
  h+=`<div class="card" style="margin-top:16px"><div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Entregues e canceladas</h3><button class="btn mini ghost" id="btnFech" style="margin-left:auto">${verFechadas?"Esconder":"Mostrar ("+fech.length+")"}</button></div>
    ${verFechadas?`<div class="scroll-x"><table class="t pilha" style="margin-top:10px"><thead><tr><th>OS</th><th>Placa</th><th>Veículo</th><th>Cliente</th><th>Situação</th><th>Entregue</th><th class="num">Total</th><th class="num">Saldo</th></tr></thead><tbody>
    ${fech.slice(0,200).map(o=>`<tr class="click" data-abre="${o.id}" data-k="f-${o.id}"><td>#${o.numero}</td><td>${esc(o.placa)}</td><td>${esc(o.veiculo_desc)}</td><td>${esc(o.cliente_nome)}</td><td>${pill(o.status)}</td><td>${o.entregue_em?dataHora(o.entregue_em):""}</td><td class="num">${brl(o.total)}</td><td class="num ${saldo(o)>0.009&&o.status==="entregue"?"neg":""}">${o.status==="entregue"?brl(saldo(o)):""}</td></tr>`).join("")}</tbody></table></div>`:""}</div>`;
  $("#main").innerHTML=h;
  const ib=$("#inBusca"); ib.oninput=()=>{busca=ib.value;balPag=1;const pos=ib.selectionStart;balcao();const n=$("#inBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#ordOS").onchange=e=>{try{localStorage.setItem("ef_ord_os",e.target.value)}catch(x){}balcao();};
  $("#btnFech").onclick=()=>{verFechadas=!verFechadas;balcao();};
  $("#main").querySelectorAll("[data-bala]").forEach(b=>b.onclick=()=>{balAba=b.dataset.bala;balPag=1;try{localStorage.setItem("ef_bal_aba",balAba)}catch(e){}balcao();});
  $("#main").querySelectorAll("[data-pag]").forEach(b=>b.onclick=()=>{balPag=+b.dataset.pag;balcao();const l=$("#listaBal");l&&l.scrollIntoView({block:"start"});});
  const bpp=$("#balPP"); if(bpp)bpp.onchange=()=>{balPP=+bpp.value;balPag=1;try{localStorage.setItem("ef_bal_pp",balPP)}catch(e){}balcao();};
  ligarAcoes($("#main"));
}

/* =========================================================
   ORDEM DE SERVIÇO (abrir, orçar, aprovar, executar, entregar)
   ========================================================= */
function abrirOS(id){
  if(view==="os"&&osSujo&&!confirm("Sair sem salvar a OS atual?"))return;
  if(view!=="os")osDe=VIEWS[view]&&view!=="os"?view:"balcao";
  const o=id?OF.D.os.find(x=>x.id===id):null;
  osAtual=o?clone(o):{id:null,status:"orcamento",itens:[],desconto:0,cliente_nome:"",cliente_telefone:"",placa:"",veiculo_desc:"",km:null,defeito:"",diagnostico:"",obs_interna:"",mecanico:"",previsao:null,garantia_dias:90,total:0,pago_valor:0};
  const c=osAtual.cliente_id&&OF.D.clientes.find(x=>x.id===osAtual.cliente_id), v=osAtual.veiculo_id&&OF.D.veiculos.find(x=>x.id===osAtual.veiculo_id);
  osAtual._doc=c?c.documento:""; osAtual._email=c?c.email:"";
  osAtual._marca=v?v.marca:""; osAtual._modelo=v?v.modelo:osAtual.veiculo_desc; osAtual._ano=v?v.ano:""; osAtual._cor=v?v.cor:""; osAtual._comb=v?v.combustivel||"":"";
  const mesma=view==="os"&&$("#osPop")&&$("#osPop").dataset.id===String(id||"");
  const rol=mesma?$("#osPop .os-pop").scrollTop:0;
  osSujo=false; view="os"; render();
  const pp=$("#osPop .os-pop"); if(pp)pp.scrollTop=rol;
}
function tirarPopOS(){const p=$("#osPop");if(p){p.remove();document.body.classList.remove("os-aberta");}}
function popOS(){
  let bg=$("#osPop");
  if(!bg){bg=document.createElement("div");bg.className="os-pop-bg";bg.id="osPop";
    bg.innerHTML=`<div class="os-pop" role="dialog" aria-modal="true"></div>`;
    bg.onmousedown=e=>{bg._fora=e.target===bg;};
    bg.onclick=e=>{if(e.target===bg&&bg._fora)fecharOS();};
    document.body.appendChild(bg);document.body.classList.add("os-aberta");}
  bg.dataset.id=String(osAtual&&osAtual.id||"");
  return bg.querySelector(".os-pop");
}
// chave de cada item igual à do banco: o id, ou a posição para itens antigos
const chaveItem=(i,k)=>i.id||("#"+(k+1));
const recusado=(o,i,k)=>(o.itens_recusados||[]).includes(chaveItem(i,k));
function totaisOS(o){
  let s=0,p=0; o.itens.forEach((i,k)=>{if(recusado(o,i,k))return;const t=(+i.qtd||0)*(+i.valor||0); if(i.tipo==="peca")p+=t; else s+=t;});
  const d=Math.min(+o.desconto||0,s+p); return {serv:r2(s),pecas:r2(p),desc:r2(d),total:r2(s+p-d)};
}
// rótulo único de cada item do catálogo na busca da OS (o nº no fim desempata nomes iguais)
const rotCat=(tp,s,k)=>`${tp==="peca"?"Peça":"Serviço"}: ${s.nome}${s.codigo?" · cód. "+s.codigo:""} · ${brl(+s.preco||0)}${tp==="peca"&&s.estoque!=null?" · estoque "+String(s.estoque).replace(".",","):""} #${k+1}`;
let faUlt={}, faCliAberto=null;
// o próximo passo da OS, sempre à mão no rodapé. Só aperta os botões que a própria OS já tem.
function faAcao(){
  const b=$("#faAcao"), o=osAtual; if(!b||!o)return;
  const pop=$("#osPop"), sd=saldo(o), P=(t,sel,cl)=>({t,sel,cl}); let l=[];
  if(!o.id)l=[P("Criar OS","#btnSalvarOS","prim")];
  else if(osSujo)l=[P("Salvar alterações","#btnSalvarOS","prim")];
  else if(o.reaprovar)l=[P("Pedir nova aprovação","#btnZapReaprovar","zap")];
  else if(o.status==="orcamento"&&o.total>0)l=[P("Enviar orçamento","#btnZapOrc","zap")];
  else if(o.status==="aguardando")l=[P("Lembrar cliente","#btnZapOrc","zap")];
  else if(o.status==="recusada")l=[P("Enviar de novo","#btnZapOrc","zap")];
  else if(o.status==="aprovada")l=[P("Começar serviço",'[data-etapa="em_servico"]',"prim")];
  else if(o.status==="em_servico")l=[P("Marcar pronto",'[data-etapa="pronto"]',"prim")];
  else if(o.status==="aguardando_peca")l=[P("Peça chegou",'[data-etapa="em_servico"]',"prim")];
  else if(o.status==="pronto")l=[...(o.avisado_pronto_em?[]:[P("Avisar cliente","#btnZapPronto","zap")]),...(sd>0.009?[P("Receber","#btnReceber","prim")]:[]),P("Marcar entregue",'[data-etapa="entregue"]',"prim")];
  else if(o.status==="entregue")l=[...(sd>0.009?[P("Receber","#btnReceber","prim")]:[]),P("Pedir avaliação","#btnZapPesq","zap"),P("Emitir nota","#btnNota","prim")];
  const a=l.find(x=>pop.querySelector(x.sel))||P("Salvar alterações","#btnSalvarOS","prim"), t=totaisOS(o).total, pago=+o.pago_valor||0;
  b.innerHTML=`<div><small>${pago>0&&t-pago>0.009?"Falta receber":"Total"}</small><b id="faTot">${brl(pago>0&&t-pago>0.009?t-pago:t)}</b></div><button type="button" class="btn ${a.cl}">${a.t}</button>`;
  pop.querySelectorAll(".fa-dup").forEach(x=>x.classList.remove("fa-dup"));const dup=pop.querySelector(".acoes-os "+a.sel);if(dup)dup.classList.add("fa-dup"); // o mesmo botão não aparece duas vezes
  b.querySelector("button").onclick=()=>{const x=pop.querySelector(a.sel);x&&x.click();};
}
function editorOS(){
  const o=osAtual; if(!o){view=osDe;return render();}
  const t=totaisOS(o), salvo=!!o.id, nota=salvo&&OF.D.notas.filter(n=>n.os_id===o.id).sort((a,b)=>b.criado_em.localeCompare(a.criado_em))[0];
  const cat=[...L().servicos.map(s=>["servico",s]),...L().produtos.map(s=>["peca",s])];
  const etapas=["orcamento","aguardando","aprovada","em_servico","aguardando_peca","pronto","entregue"];
  // a barra de luz e a lanterna do carro animam só quando a etapa muda
  const antes=salvo&&faUlt.id===o.id?faUlt.st:null, mudou=!!antes&&antes!==o.status, aceso=x=>["pronto","entregue"].includes(x); faUlt={id:o.id,st:o.status};
  const nomeCarro=[o._marca,o._modelo].map(x=>String(x||"").trim()).filter(Boolean).join(" ")||o.veiculo_desc||"Veículo";
  const capa=`<div class="fa-pal${salvo?"":" nova"}${aceso(mudou?antes:o.status)?" lig":""}" id="faPal"><i class="ft"></i><i class="ft on"></i>
    <div class="fa-pt"><button type="button" class="fa-red" id="btnVoltar" title="Fechar (Esc)" aria-label="Fechar a OS"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button><button type="button" class="fa-red" data-ajuda title="Ajuda desta tela" aria-label="Ajuda desta tela">?</button></div>
    <div class="fa-in">${salvo?`${faPlaca(o.placa,1)}<h1>${esc(nomeCarro)}</h1><p>OS ${o.numero}, ${esc(o.cliente_nome||"cliente sem nome")}</p>${faFaro(o,mudou)}<div class="no"><b>${esc(OF.STATUS[o.status]||o.status)}${o.status==="em_servico"&&o.mecanico?" com "+esc(o.mecanico):""}</b>${o.previsao&&!["entregue","cancelada"].includes(o.status)?`<span>entrega ${U.dataCurta(o.previsao)}</span>`:""}</div>`:`<h1>Nova OS</h1><p>Comece pela placa. Se o carro já veio, os dados entram sozinhos.</p>`}</div></div>`;
  const cCli=`<details class="card fa-det" id="faCli"${!salvo||faCliAberto===o.id||!o.placa||!o.cliente_nome?" open":""}><summary><h3>Cliente e veículo</h3>${salvo?`<span>${esc([o.cliente_telefone,o._ano,o._cor,o.km!=null?(+o.km).toLocaleString("pt-BR")+" km":""].filter(Boolean).join(", "))}</span>`:""}</summary><div class="campo-linha">
    <div class="sug"><label>Placa</label><div class="placa-busca"><input id="fPlaca" value="${esc(o.placa)}" maxlength="8" placeholder="ABC1D23" style="text-transform:uppercase;font-family:ui-monospace,monospace;font-weight:700;letter-spacing:1px">${M().busca_placa?`<button type="button" class="btn prim" id="btnBuscaPlaca" title="Preenche marca, modelo, ano, cor e combustível">🔍 Buscar</button>`:""}</div>${o._daPlaca?`<div class="placa-ok">✓ Preenchido pela placa. Corrija à mão se precisar.</div>`:""}<div class="lista" id="sugPlaca" hidden></div></div>
    <div><label>Marca</label><input data-f="_marca" value="${esc(o._marca)}" maxlength="40" placeholder="VW"></div>
    <div><label>Modelo</label><input data-f="_modelo" value="${esc(o._modelo)}" maxlength="60" placeholder="Gol 1.6"></div>
    <div><label>Ano</label><input data-f="_ano" value="${esc(o._ano)}" maxlength="9" placeholder="2015/2016"></div>
    <div><label>Cor</label><input data-f="_cor" value="${esc(o._cor)}" maxlength="30"></div>
    <div><label>Combustível</label><input data-f="_comb" value="${esc(o._comb||"")}" maxlength="30" placeholder="Flex"></div>
    <div><label>KM</label><input data-f="km" value="${o.km==null?"":o.km}" inputmode="numeric"></div>
    <div class="sug"><label>Nome do cliente</label><input id="fCli" data-f="cliente_nome" value="${esc(o.cliente_nome)}" maxlength="100" autocomplete="off"><div class="lista" id="sugCli" hidden></div></div>
    <div><label>WhatsApp</label><input data-f="cliente_telefone" value="${esc(o.cliente_telefone)}" inputmode="tel" maxlength="25" placeholder="(42) 99999-9999"></div>
    <div><label>CPF/CNPJ (para a nota)</label><input data-f="_doc" value="${esc(o._doc||"")}" inputmode="numeric" maxlength="18"></div>
    <div><label>E-mail (opcional)</label><input data-f="_email" value="${esc(o._email||"")}" type="email" maxlength="120"></div></div></details>`;
  const cProb=`<div class="card"><h3>Problema e diagnóstico</h3><div style="display:grid;gap:12px">
    <div><label>O que o cliente relatou</label><textarea data-f="defeito" rows="2" maxlength="1000">${esc(o.defeito)}</textarea></div>
    <div><label>Diagnóstico (aparece para o cliente no link)</label><textarea data-f="diagnostico" rows="3" maxlength="2000">${esc(o.diagnostico)}</textarea></div>
    <div><label>Observação interna (só a oficina vê)</label><textarea data-f="obs_interna" rows="2" maxlength="1000">${esc(o.obs_interna)}</textarea></div></div></div>`;
  const cOrc=`<div class="card scroll-x"><h3>Serviços e peças</h3>
    <table class="t itens"><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd</th><th>Valor un.</th><th class="num">Total</th><th></th></tr></thead><tbody>
    ${o.itens.map((i,k)=>`<tr class="${recusado(o,i,k)?"it-recusado":""}"><td style="width:110px"><select data-it="${k}:tipo"><option value="servico" ${i.tipo!=="peca"?"selected":""}>Serviço</option><option value="peca" ${i.tipo==="peca"?"selected":""}>Peça</option></select></td>
      <td><input data-it="${k}:descricao" placeholder="Descrição" value="${esc(i.descricao)}" maxlength="160"></td><td class="n"><input data-it="${k}:qtd" placeholder="Qtd" title="Quantidade" value="${String(i.qtd).replace(".",",")}" inputmode="decimal"></td>
      <td class="v"><input data-it="${k}:valor" placeholder="Valor" title="Valor unitário" value="${(+i.valor||0).toFixed(2).replace(".",",")}" inputmode="decimal"></td><td class="t" id="itT${k}">${brl((+i.qtd||0)*(+i.valor||0))}${recusado(o,i,k)?`<div class="tag-rec">Recusado pelo cliente</div>`:""}</td>
      <td class="num"><button class="btn mini ghost" data-rmit="${k}">✕</button></td></tr>`).join("")||`<tr><td colspan="6" class="muted">Nenhum item ainda.</td></tr>`}</tbody></table>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center"><button class="btn mini" data-addit="servico">+ Serviço</button><button class="btn mini" data-addit="peca">+ Peça</button>
      ${L().kits.length?`<select id="selKit" style="max-width:240px"><option value="">Adicionar kit…</option>${L().kits.map((k,i)=>`<option value="${i}">${esc(k.nome)} · ${brl((k.itens||[]).reduce((s,x)=>s+(+x.qtd||1)*(+x.valor||0),0))}</option>`).join("")}</select>`:""}
      ${cat.length?`<input id="inCat" list="dlCat" placeholder="Buscar no catálogo (nome ou código)…" style="max-width:340px" autocomplete="off"><datalist id="dlCat">${cat.map(([tp,s],k)=>`<option value="${esc(rotCat(tp,s,k))}"></option>`).join("")}</datalist>`:""}
      <label style="margin:0 0 0 auto;display:flex;align-items:center;gap:8px;white-space:nowrap">Desconto (R$) <input data-f="desconto" value="${(+o.desconto||0).toFixed(2).replace(".",",")}" inputmode="decimal" style="width:110px"></label></div></div>`;
  const cExec=`<div class="card"><h3>Execução</h3><div class="campo-linha">
    <div><label>Mecânico responsável</label><input data-f="mecanico" value="${esc(o.mecanico)}" maxlength="60"></div>
    <div><label>Previsão de entrega</label><input data-f="previsao" type="date" value="${o.previsao||""}"></div>
    <div><label>Garantia (dias)</label><input data-f="garantia_dias" value="${o.garantia_dias}" inputmode="numeric"></div></div></div>`;
  const cEtapa=salvo?`<div class="card fa-etapa"><h3>Etapa <small>o cliente vê no link na hora</small></h3><div class="etapas">${etapas.map(x=>`<button data-etapa="${x}" class="${o.status===x?"on":""}">${OF.STATUS[x]}</button>`).join("")}<button data-etapa="cancelada" class="${o.status==="cancelada"?"on":""}">Cancelada</button></div>
    ${seloAprovacao(o)}
    ${o.respondido_em&&!(o.aprovacoes||[]).length?`<p class="muted" style="margin:10px 0 0;font-size:13px">${o.status==="recusada"?"Recusado":"Respondido"} pelo cliente (${esc(o.respondido_por)}) em ${dataHora(o.respondido_em)}${o.motivo_recusa?": “"+esc(o.motivo_recusa)+"”":""}.</p>`:""}</div>`:"";
  let h=`${capa}<div class="fa-cr"><div class="osed"><div class="fa-col">${avisosPlaca(o)}${(salvo?[cEtapa,cOrc,cProb,cExec,cCli]:[cCli,cProb,cOrc,cExec]).join("")}</div>
  <div class="lado"><div class="card"><div class="resumo"><div><span>Serviços</span><b id="rServ">${brl(t.serv)}</b></div><div><span>Peças</span><b id="rPec">${brl(t.pecas)}</b></div>
    <div><span>Desconto</span><b id="rDesc">${t.desc?"− "+brl(t.desc):"—"}</b></div><div class="tot"><span>Total</span><span id="rTot">${brl(t.total)}</span></div>
    ${salvo?`<div><span>Recebido</span><b class="pos">${brl(o.pago_valor)}</b></div><div><span>Saldo</span><b class="${saldo(o)>0.009?"neg":""}">${brl(Math.max(0,saldo(o)))}</b></div>`:""}</div></div>
  <div class="card acoes-os"><button class="btn prim" id="btnSalvarOS">${salvo?"Salvar alterações":"Criar OS"}</button>
    ${salvo&&M().link_os&&["orcamento","aguardando","recusada"].includes(o.status)?`<button class="btn zap" id="btnZapOrc">Enviar orçamento no WhatsApp</button>`:""}
    ${salvo&&M().link_os&&o.reaprovar?`<button class="btn zap" id="btnZapReaprovar">Pedir nova aprovação no WhatsApp</button>`:""}
    ${salvo&&["aprovada","em_servico","aguardando_peca","pronto"].includes(o.status)?`<button class="btn zap" id="btnZapPronto">Avisar “carro pronto”</button>`:""}
    ${salvo&&o.status==="entregue"&&M().pesquisa&&M().link_os&&!avaliacaoDe(o.id)?`<button class="btn zap" id="btnZapPesq">Pedir avaliação no WhatsApp${o.pesquisa_enviada_em?" ✓":""}</button>`:""}
    ${salvo&&o.status==="entregue"?`<button class="btn zap" id="btnZapRevisao">Lembrete de revisão no WhatsApp${o.revisao_lembrada_em?" ✓":""}</button>`:""}
    ${salvo&&M().caixa&&saldo(o)>0.009?`<button class="btn ok" id="btnReceber">Receber pagamento</button>`:""}
    ${salvo&&M().notas?(nota&&nota.status!=="erro"&&nota.status!=="cancelada"?`<button class="btn" id="btnVerNota">Nota ${esc(nota.status)}${nota.numero?" nº "+esc(nota.numero):""}</button>`:`<button class="btn" id="btnNota">Emitir nota de serviço</button>`):""}
    ${salvo&&M().link_os?`<div class="linkbox"><input id="lnkOS" readonly value="${esc(OF.linkOS(o))}"><button class="btn" id="btnCopiarOS">Copiar</button></div>`:""}
    ${salvo?`<button class="btn ghost" id="btnImprimir">Imprimir OS</button>`:""}
    ${salvo&&ehDono()?`<button class="btn bad" id="btnApagarOS">Apagar OS</button>`:""}</div>
  ${salvo&&avaliacaoDe(o.id)?(a=>`<div class="card aval"><small class="muted">Nota do cliente</small><div class="estr ${a.nota<=3?"neg":"pos"}">${estrelas(a.nota)}</div>${a.comentario?`<p>“${esc(a.comentario)}”</p>`:""}<small class="muted">${dataHora(a.atualizado_em||a.criado_em)}</small></div>`)(avaliacaoDe(o.id)):""}
  ${salvo&&OF.garantiaAte(o)?`<p class="muted" style="font-size:12.5px;margin:0">🛡 Garantia até ${dataBR(OF.garantiaAte(o))}${OF.garantiaAte(o)<new Date()?" (vencida)":""}.</p>`:""}
  ${salvo?`<p class="muted" style="font-size:12px;margin:0">Criada em ${dataHora(o.criado_em)}${o.enviado_em?" · orçamento enviado "+dataHora(o.enviado_em):""}${o.pronto_em?" · pronta "+dataHora(o.pronto_em):""}${o.entregue_em?" · entregue "+dataHora(o.entregue_em):""}</p>`:""}</div></div></div><div class="fa-acao" id="faAcao"></div>`;
  popOS().innerHTML=h+impressaoOS(o,t);
  const dt=$("#faCli"); if(dt)dt.ontoggle=()=>{faCliAberto=dt.open?o.id:null;};
  if(mudou){const p=$("#faPal");void p.offsetWidth;requestAnimationFrame(()=>p.classList.toggle("lig",aceso(o.status)));}
  const et=$("#osPop .etapas .on"); if(et&&et.parentNode.scrollWidth>et.parentNode.clientWidth)et.parentNode.scrollLeft=et.offsetLeft-et.parentNode.offsetLeft-18;
  ligarEditor(); faAcao();
}
// garantia (item 7) e serviços que ficaram para depois (item 1) para esta placa
const dataBR=d=>d?U.pad(d.getDate())+"/"+U.pad(d.getMonth()+1)+"/"+d.getFullYear():"";
function avisosPlaca(o){
  let h="";
  const orig=o.garantia_de&&OF.D.os.find(x=>x.id===o.garantia_de);
  if(o.garantia_de)h+=`<div class="aviso-g ok"><b>🛡 Retorno de garantia${orig?" da OS #"+orig.numero:""}</b><span>${orig?esc(orig.itens.filter((i,k)=>!(orig.itens_recusados||[]).includes(chaveItem(i,k))).map(i=>i.descricao).join(", ").slice(0,140)):""}</span><button type="button" class="btn mini ghost" id="btnTiraGar">Desmarcar</button></div>`;
  else if(o.placa&&!["entregue","cancelada"].includes(o.status)){const g=OF.emGarantia(o.placa,o.id);
    if(g)h+=`<div class="aviso-g"><b>🛡 Este carro está na garantia até ${dataBR(OF.garantiaAte(g))}</b><span>OS #${g.numero}, entregue em ${dataBR(new Date(g.entregue_em))}: ${esc(g.itens.filter((i,k)=>!(g.itens_recusados||[]).includes(chaveItem(i,k))).map(i=>i.descricao).join(", ").slice(0,140))}</span><button type="button" class="btn mini" data-gar="${g.id}">Marcar como retorno de garantia</button></div>`;}
  if(o.placa&&["orcamento","aguardando","recusada"].includes(o.status)){
    const rs=recusadosPend().filter(x=>x.o.placa===o.placa&&x.o.id!==o.id).filter(x=>x.itens.some(i=>!o.itens.some(y=>normDesc(y.descricao)===normDesc(i.descricao))));
    rs.slice(0,2).forEach(x=>{h+=`<div class="aviso-g rec"><b>Da última vez ficou para depois (OS #${x.o.numero})</b><span>${esc(x.itens.map(i=>i.descricao).join(", ").slice(0,140))} · ${brl(x.valor)}</span><button type="button" class="btn mini" data-addrec="${x.o.id}">Adicionar ao orçamento</button></div>`;});}
  return h;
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
  $("#rServ").textContent=brl(t.serv);$("#rPec").textContent=brl(t.pecas);$("#rDesc").textContent=t.desc?"− "+brl(t.desc):"—";$("#rTot").textContent=brl(t.total);faAcao();
  osAtual.itens.forEach((i,k)=>{const c=$("#itT"+k);if(c)c.textContent=brl((+i.qtd||0)*(+i.valor||0));});
}
function ligarEditor(){
  const o=osAtual, m=$("#osPop");
  const sujo=()=>{if(!osSujo){osSujo=true;faAcao();}};
  $("#btnVoltar").onclick=()=>fecharOS();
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
  const sc=$("#inCat"); if(sc){const esc2=()=>{const cat=[...L().servicos.map(s=>["servico",s]),...L().produtos.map(s=>["peca",s])];const k=cat.findIndex(([tp,s],k)=>rotCat(tp,s,k)===sc.value);if(k<0)return;const [tp,s]=cat[k];
    o.itens.push({id:U.uid(),tipo:tp,descricao:s.nome,qtd:1,valor:s.preco});sujo();editorOS();const n=$("#inCat");n&&n.focus();};sc.oninput=esc2;sc.onchange=esc2;}
  m.querySelectorAll("[data-gar]").forEach(b=>b.onclick=()=>{o.garantia_de=b.dataset.gar;sujo();editorOS();toast("Marcada como retorno de garantia. Ajuste o valor (pode ficar sem custo) e salve.");});
  const btg=$("#btnTiraGar"); if(btg)btg.onclick=()=>{o.garantia_de=null;sujo();editorOS();};
  m.querySelectorAll("[data-addrec]").forEach(b=>b.onclick=()=>{const x=recusadosPend().find(y=>y.o.id===b.dataset.addrec);if(!x)return;let n=0;
    x.itens.forEach(i=>{if(o.itens.some(y=>normDesc(y.descricao)===normDesc(i.descricao)))return;n++;o.itens.push({id:U.uid(),tipo:i.tipo==="peca"?"peca":"servico",descricao:i.descricao,qtd:+i.qtd||1,valor:+i.valor||0});});
    sujo();editorOS();toast(n+" item(ns) da OS #"+x.o.numero+" no orçamento. Confira os preços.");});
  const sk=$("#selKit"); if(sk)sk.onchange=()=>{const k=L().kits[+sk.value];if(!k)return;
    (k.itens||[]).forEach(i=>o.itens.push({id:U.uid(),tipo:i.tipo==="peca"?"peca":"servico",descricao:String(i.descricao||"Item").slice(0,160),qtd:+i.qtd||1,valor:+i.valor||0}));
    sujo();editorOS();toast("Kit “"+k.nome+"” no orçamento: "+(k.itens||[]).length+" itens.");};
  // placa: acha o veículo já cadastrado e o dono
  const ip=$("#fPlaca"), sp=$("#sugPlaca");
  ip.oninput=()=>{const p=normPlaca(ip.value);ip.value=p;o.placa=p;sujo();
    if(o._daPlaca){o._daPlaca=false;const h=m.querySelector(".placa-ok");h&&h.remove();}
    const l=p.length>=2?OF.D.veiculos.filter(v=>v.placa.startsWith(p)).slice(0,8):[];
    sp.innerHTML=l.map(v=>{const c=OF.D.clientes.find(x=>x.id===v.cliente_id);return `<button type="button" data-v="${v.id}"><b>${esc(v.placa)}</b> · ${esc([v.marca,v.modelo].filter(Boolean).join(" "))}${c?" · "+esc(c.nome):""}</button>`;}).join("");sp.hidden=!l.length;};
  sp.onclick=e=>{const b=e.target.closest("[data-v]");if(!b)return;usarVeiculo(OF.D.veiculos.find(v=>v.id===b.dataset.v));};
  const bbp=$("#btnBuscaPlaca");
  if(bbp){bbp.onclick=()=>buscarPelaPlaca(bbp); ip.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();buscarPelaPlaca(bbp);}});}
  ip.onblur=()=>setTimeout(()=>{sp.hidden=true;const v=OF.D.veiculos.find(x=>x.placa===o.placa);if(v&&o.veiculo_id!==v.id)usarVeiculo(v);},200);
  const ic=$("#fCli"), scl=$("#sugCli");
  ic.addEventListener("input",()=>{const q=ic.value.trim().toLowerCase();o.cliente_id=null;
    const l=q.length>=2?OF.D.clientes.filter(c=>c.nome.toLowerCase().includes(q)||c.telefone.replace(/\D/g,"").includes(q.replace(/\D/g,"")||"#")).slice(0,8):[];
    scl.innerHTML=l.map(c=>`<button type="button" data-c="${c.id}"><b>${esc(c.nome)}</b>${c.telefone?" · "+esc(c.telefone):""}</button>`).join("");scl.hidden=!l.length;});
  scl.onclick=e=>{const b=e.target.closest("[data-c]");if(!b)return;usarCliente(OF.D.clientes.find(c=>c.id===b.dataset.c));editorOS();};
  ic.addEventListener("blur",()=>setTimeout(()=>{scl.hidden=true;},200));
  m.querySelectorAll("[data-etapa]").forEach(b=>b.onclick=async()=>{const st=b.dataset.etapa;
    if(st==="cancelada"&&!confirm("Cancelar esta OS?"))return;
    const sdAt=saldo(Object.assign({},o,{total:totaisOS(o).total}));
    if(st==="entregue"&&sdAt>0.009&&!confirm("Ainda tem "+brl(sdAt)+" a receber. Marcar como entregue mesmo assim?"))return;
    o.status=st; await salvarOS(); });
  $("#btnSalvarOS").onclick=()=>salvarOS();
  const bz=$("#btnZapOrc"); if(bz)bz.onclick=async()=>{const j=abrirZapJanela();const ok=await salvarOS(true);if(!ok){fecharZap(j);return;}enviarOrcamento(OF.D.os.find(x=>x.id===o.id),j);};
  const brp=$("#btnZapReaprovar"); if(brp)brp.onclick=async()=>{const j=abrirZapJanela();if(osSujo){const ok=await salvarOS(true);if(!ok){fecharZap(j);return;}}pedirReaprovacao(OF.D.os.find(x=>x.id===o.id),j);};
  const bpq=$("#btnZapPesq"); if(bpq)bpq.onclick=()=>{const j=abrirZapJanela();pedirAvaliacao(OF.D.os.find(x=>x.id===o.id),j);};
  const brv=$("#btnZapRevisao"); if(brv)brv.onclick=()=>{const j=abrirZapJanela();lembrarRevisao(OF.D.os.find(x=>x.id===o.id),j);};
  const bp=$("#btnZapPronto"); if(bp)bp.onclick=async()=>{const j=abrirZapJanela();const ok=await salvarOS(true);if(!ok){fecharZap(j);return;}avisarPronto(OF.D.os.find(x=>x.id===o.id),j);};
  const br=$("#btnReceber"); if(br)br.onclick=async()=>{if(osSujo&&!(await salvarOS(true)))return;modalReceber(o.id);};
  const bn=$("#btnNota"); if(bn)bn.onclick=async()=>{if(osSujo&&!(await salvarOS(true)))return;emitirNota(o.id);};
  const bv=$("#btnVerNota"); if(bv)bv.onclick=()=>{view="notas";osAtual=null;osSujo=false;render();};
  const bc=$("#btnCopiarOS"); if(bc)bc.onclick=()=>navigator.clipboard.writeText($("#lnkOS").value).then(()=>toast("Link copiado."));
  const bi=$("#btnImprimir"); if(bi)bi.onclick=()=>{document.body.classList.add("imprimindo");window.print();setTimeout(()=>document.body.classList.remove("imprimindo"),500);};
  const ba=$("#btnApagarOS"); if(ba)ba.onclick=async()=>{if(!confirm("Apagar a OS #"+o.numero+"? Isso não tem volta. Para guardar o histórico, prefira “Cancelada”."))return;
    const r=await tentar(()=>OF.apagarOS(o.id),"OS apagada."); if(r!==null){osAtual=null;osSujo=false;view=osDe;render();}};
}
// busca de placa (adicional): carro já cadastrado na oficina usa o cadastro, sem custo;
// senão a função "placa" no servidor consulta (cache primeiro) e devolve os dados
const ERROS_PLACA={PLACA_INVALIDA:"Placa inválida. Use ABC1234 ou ABC1D23.",LIMITE_PLACAS:"As buscas de placa deste mês acabaram. Preencha à mão ou fale com a EF para aumentar o limite.",
  BUSCA_PLACA_DESLIGADA:"A busca pela placa não está ligada nesta oficina.",FORNECEDOR_FORA:"A consulta de placa não respondeu agora. Tente de novo em instantes ou preencha à mão.",
  SEM_PERMISSAO:"Sua conta não pode buscar placas nesta oficina.",SEM_LOGIN:"Sua sessão expirou. Entre de novo."};
async function buscarPelaPlaca(btn){
  const o=osAtual, p=normPlaca($("#fPlaca").value); o.placa=p;
  if(!placaOk(p)){toast(ERROS_PLACA.PLACA_INVALIDA);return;}
  const ja=OF.D.veiculos.find(v=>v.placa===p&&(v.marca||v.modelo)); if(ja){usarVeiculo(ja);return;}
  const rot=btn.innerHTML; btn.disabled=true; btn.textContent="Buscando…";
  try{
    const r=await OF.buscarPlaca(p);
    if(!r.encontrado){toast("Não achamos essa placa. Confira as letras e números ou preencha à mão.");return;}
    const d=r.dados||{};
    if(d.marca)o._marca=d.marca; if(d.modelo)o._modelo=d.modelo; if(d.ano)o._ano=d.ano; if(d.cor)o._cor=d.cor; if(d.combustivel)o._comb=d.combustivel;
    o._daPlaca=true; osSujo=true; editorOS();
    const u=r.uso, aviso=u&&u.incluidas?` ${u.usadas} de ${u.incluidas} buscas usadas este mês.`:"";
    toast("Dados do carro preenchidos pela placa."+aviso);
  }catch(e){toast(ERROS_PLACA[e.codigo]||"Não deu para buscar a placa agora. Preencha à mão.");}
  finally{const b=$("#btnBuscaPlaca");if(b){b.disabled=false;b.innerHTML=rot;}}
}
function usarVeiculo(v){
  if(!v)return; const o=osAtual;
  o.veiculo_id=v.id;o.placa=v.placa;o._marca=v.marca;o._modelo=v.modelo;o._ano=v.ano;o._cor=v.cor;o._comb=v.combustivel||"";if(v.km!=null&&o.km==null)o.km=v.km;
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
    else if(o.cliente_nome.trim()){
      const fn=dadosC.telefone.replace(/\D/g,"").slice(-10), nm=dadosC.nome.toLowerCase();
      const ja=OF.D.clientes.find(c=>fn.length>=10?String(c.telefone||"").replace(/\D/g,"").slice(-10)===fn:(!String(c.telefone||"").trim()&&c.nome.trim().toLowerCase()===nm));
      if(ja){cid=ja.id;const mud={};if(doc&&!ja.documento)mud.documento=doc;if(dadosC.email&&!ja.email)mud.email=dadosC.email;if(!ja.telefone&&dadosC.telefone)mud.telefone=dadosC.telefone;
        if(Object.keys(mud).length)await OF.salvarCliente(ja.id,mud);}
      else cid=(await OF.novoCliente(dadosC)).id;}
    // veículo
    let vid=o.veiculo_id||null;
    if(o.placa){
      const dadosV={placa:o.placa,marca:String(o._marca||"").trim(),modelo:String(o._modelo||"").trim(),ano:String(o._ano||"").trim(),cor:String(o._cor||"").trim(),combustivel:String(o._comb||"").trim(),cliente_id:cid};
      if(o.km!=null)dadosV.km=o.km;
      const ja=OF.D.veiculos.find(v=>v.placa===o.placa);
      if(ja){vid=ja.id; const mud={};
        ["marca","modelo","ano","cor","combustivel"].forEach(k=>{if(dadosV[k]&&dadosV[k]!==(ja[k]||""))mud[k]=dadosV[k];});
        if(o.km!=null&&(ja.km==null||o.km>ja.km))mud.km=o.km;                       // km só sobe
        if(cid&&ja.cliente_id!==cid&&(novo||!ja.cliente_id))mud.cliente_id=cid;      // dono só muda em OS nova
        if(Object.keys(mud).length)await OF.salvarVeiculo(ja.id,mud);}
      else vid=(await OF.novoVeiculo(dadosV)).id;
    }
    const desc=[o._marca,o._modelo,o._ano].map(x=>String(x||"").trim()).filter(Boolean).join(" ");
    const row={cliente_id:cid,veiculo_id:vid,cliente_nome:o.cliente_nome.trim(),cliente_telefone:o.cliente_telefone.trim(),placa:o.placa||"",veiculo_desc:desc.slice(0,120),
      km:o.km,defeito:o.defeito,diagnostico:o.diagnostico,obs_interna:o.obs_interna,
      itens:o.itens.filter(i=>String(i.descricao).trim()||+i.valor).map(i=>({id:i.id||U.uid(),tipo:i.tipo==="peca"?"peca":"servico",descricao:String(i.descricao).trim().slice(0,160)||"Item",qtd:+i.qtd||1,valor:r2(i.valor)})),
      desconto:r2(o.desconto),mecanico:o.mecanico.trim(),previsao:o.previsao||null,garantia_dias:+o.garantia_dias||0,status:o.status,garantia_de:o.garantia_de||null};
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
    <p>${o.garantia_de?"Retorno de garantia"+((g=>g?" da OS #"+g.numero:"")(OF.D.os.find(x=>x.id===o.garantia_de)))+". ":""}Garantia dos serviços: ${o.garantia_dias} dias${OF.garantiaAte(o)?" (até "+dataBR(OF.garantiaAte(o))+")":""}.${o.previsao?" Previsão de entrega: "+U.dataCurta(o.previsao)+".":""}</p>
    <div class="ass"><div>${esc(l.nome)}</div><div>Cliente</div></div></div>`;
}

/* --- receber pagamento (vai para o caixa) --- */
function modalReceber(id){
  const o=OF.D.os.find(x=>x.id===id); if(!o)return;
  modal(`<h2>Receber · OS #${o.numero}</h2><div class="campos"><p class="muted" style="margin:0">${esc(o.cliente_nome)} · ${esc(o.placa)} · total ${brl(o.total)} · já recebido ${brl(o.pago_valor)}</p>
    <div><label>Valor</label><input id="mVal" inputmode="decimal" value="${saldo(o).toFixed(2).replace(".",",")}"></div>
    <div><label>Forma</label><div class="formas" id="mFormas">${Object.keys(FORMAS).map((f,i)=>`<button type="button" data-fm="${f}" class="${i===0?"on":""}">${FORMAS[f]}</button>`).join("")}</div></div>
    <label class="chk"><input type="checkbox" id="mEntregue" ${o.status==="pronto"?"checked":""}> Marcar o carro como entregue</label>
    <button type="button" class="btn ghost" id="mParcelar" style="justify-self:start">Combinar datas ou parcelar o saldo${temParcelas(o.id)?" (já combinado)":""}</button></div>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn ok" id="mOk">Receber</button></div>`,()=>{
    $("#mParcelar").onclick=()=>modalParcelar(o.id);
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

/* --- a receber com data: parcelas (sql/014) --- */
const parcelasDe=id=>OF.D.parcelas.filter(p=>p.os_id===id).sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||a.numero-b.numero);
const temParcelas=id=>OF.D.parcelas.some(p=>p.os_id===id&&!p.movimento_id);
// parcelas em aberto de OS que ainda têm saldo, da mais antiga para a mais nova
function parcelasAbertas(){
  return OF.D.parcelas.filter(p=>!p.movimento_id).map(p=>({p,o:OF.D.os.find(o=>o.id===p.os_id)}))
    .filter(x=>x.o&&x.o.status!=="cancelada"&&saldo(x.o)>0.009).sort((a,b)=>a.p.vencimento.localeCompare(b.p.vencimento));
}
function quandoVence(d){const hj=U.hoje(),n=Math.round((U.parse(d)-U.parse(hj))/DIA);
  return n<0?`<b class="neg">venceu ${U.dataCurta(d)} (${-n} dia${n===-1?"":"s"})</b>`:n===0?`<b class="neg">vence hoje</b>`:n===1?"vence amanhã":"vence "+U.dataCurta(d);}
function itemParcela(k,x){
  const {p,o}=x;
  return `<div class="pend-i" data-k="pp-${p.id}"><div class="txt"><b>OS ${o.numero} · ${esc(o.placa||"sem placa")}</b> <span class="chip">Parcela ${p.numero}/${p.de}</span>
    <div class="muted">${esc(o.cliente_nome||"Cliente")} · ${brl(p.valor)} · ${quandoVence(p.vencimento)}${p.lembrado_em?" · lembrado "+U.dataCurta(U.iso(new Date(p.lembrado_em))):""}</div></div>
    <div class="acts"><button class="btn mini zap" data-cobrar="${p.id}">${p.lembrado_em?"Lembrar de novo":"Lembrar no WhatsApp"}</button><button class="btn mini ok" data-recpar="${p.id}">Receber</button></div></div>`;
}
async function cobrarParcela(id,janela){
  const p=OF.D.parcelas.find(x=>x.id===id), o=p&&OF.D.os.find(x=>x.id===p.os_id); if(!o){fecharZap(janela);return;}
  if(!mandarZap(janela,o,T().msg_cobranca,{parcela:p.numero+"/"+p.de,valor:brl(p.valor),vencimento:U.dataCurta(p.vencimento)}))return;
  await tentar(()=>OF.parcelaLembrada(p.id),"Lembrete enviado."); render();
}
function modalReceberParcela(id){
  const p=OF.D.parcelas.find(x=>x.id===id), o=p&&OF.D.os.find(x=>x.id===p.os_id); if(!o)return;
  const v=Math.min(p.valor,saldo(o));
  modal(`<h2>Receber parcela ${p.numero}/${p.de}</h2><div class="campos"><p class="muted" style="margin:0">OS #${o.numero} · ${esc(o.cliente_nome)} · ${esc(o.placa)} · ${quandoVence(p.vencimento)}</p>
    <div class="kpi" style="padding:12px 14px"><small>Valor da parcela</small><b>${brl(v)}</b></div>
    <div><label>Forma</label><div class="formas" id="mFormas">${Object.keys(FORMAS).map(f=>`<button type="button" data-fm="${f}" class="${f===(p.forma||"pix")?"on":""}">${FORMAS[f]}</button>`).join("")}</div></div>
    <p class="muted" style="margin:0;font-size:12.5px">Vai para o caixa de hoje como entrada da OS. Para receber outro valor, use “Receber pagamento” na OS e combine as datas de novo.</p></div>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn ok" id="mOk">Receber ${brl(v)}</button></div>`,()=>{
    let forma=p.forma||"pix"; $("#mFormas").onclick=e=>{const b=e.target.closest("[data-fm]");if(!b)return;forma=b.dataset.fm;document.querySelectorAll("#mFormas button").forEach(x=>x.classList.toggle("on",x===b));};
    $("#mOk").onclick=async()=>{$("#mOk").disabled=true;
      const r=await tentar(()=>OF.receberParcela(p.id,forma),window.EFA?"":"Parcela recebida.");
      fecharModal(); if(r&&!OF.aoVivo)await OF.recarregar(); render();
      if(r&&window.EFA)EFA.feito("Recebido "+brl(+r.valor),"OS #"+o.numero+" · parcela "+p.numero+"/"+p.de);};
  });
}
// combina as datas do saldo: uma data só (fiado) ou várias parcelas
function modalParcelar(id,aoSalvar){
  const o=OF.D.os.find(x=>x.id===id); if(!o)return;
  const pagas=parcelasDe(id).filter(p=>p.movimento_id), abertas=parcelasDe(id).filter(p=>!p.movimento_id);
  const sd=saldo(o);
  let linhas=abertas.length?abertas.map(p=>({valor:p.valor,vencimento:p.vencimento,forma:p.forma||""})):[{valor:sd,vencimento:U.addDias(U.hoje(),30),forma:""}];
  const gerar=(n,ini,passo)=>{const base=Math.floor(sd/n*100)/100;linhas=[...Array(n)].map((_,i)=>({valor:i===n-1?r2(sd-base*(n-1)):base,vencimento:passo==="mes"?maisMeses(ini,i):U.addDias(ini,i*(+passo)),forma:""}));};
  const desenha=()=>{const soma=r2(linhas.reduce((s,l)=>s+(+l.valor||0),0));
    $("#mLinhas").innerHTML=linhas.map((l,i)=>`<div class="parc-l"><span class="n">${i+1}ª</span><input data-pv="${i}" inputmode="decimal" value="${(+l.valor||0).toFixed(2).replace(".",",")}"><input data-pd="${i}" type="date" value="${l.vencimento}"><select data-pf="${i}"><option value="">Forma: a combinar</option>${Object.keys(FORMAS).map(f=>`<option value="${f}" ${l.forma===f?"selected":""}>${FORMAS[f]}</option>`).join("")}</select><button type="button" class="btn mini ghost" data-px="${i}">✕</button></div>`).join("");
    $("#mSoma").innerHTML=`Soma ${brl(soma)} de ${brl(sd)}${Math.abs(soma-sd)>0.009?` · <b class="${soma>sd?"neg":""}">${soma>sd?"passa "+brl(soma-sd):"faltam "+brl(sd-soma)+" sem data"}</b>`:" ✓"}`;
    $("#mLinhas").querySelectorAll("[data-pv]").forEach(i=>i.oninput=()=>{linhas[+i.dataset.pv].valor=dinheiro(i.value);somaSo();});
    $("#mLinhas").querySelectorAll("[data-pd]").forEach(i=>i.onchange=()=>{linhas[+i.dataset.pd].vencimento=i.value;});
    $("#mLinhas").querySelectorAll("[data-pf]").forEach(i=>i.onchange=()=>{linhas[+i.dataset.pf].forma=i.value;});
    $("#mLinhas").querySelectorAll("[data-px]").forEach(b=>b.onclick=()=>{linhas.splice(+b.dataset.px,1);desenha();});};
  const somaSo=()=>{const soma=r2(linhas.reduce((s,l)=>s+(+l.valor||0),0));$("#mSoma").innerHTML=`Soma ${brl(soma)} de ${brl(sd)}${Math.abs(soma-sd)>0.009?` · <b class="${soma>sd?"neg":""}">${soma>sd?"passa "+brl(soma-sd):"faltam "+brl(sd-soma)+" sem data"}</b>`:" ✓"}`;};
  modal(`<h2>Combinar pagamento · OS #${o.numero}</h2><div class="campos"><p class="muted" style="margin:0">${esc(o.cliente_nome)} · ${esc(o.placa)} · saldo ${brl(sd)}${pagas.length?` · ${pagas.length} parcela(s) já paga(s) ficam como estão`:""}</p>
    <div class="grid3"><div><label>Parcelas</label><select id="mN">${[1,2,3,4,5,6,8,10,12].map(n=>`<option ${n===linhas.length?"selected":""}>${n}</option>`).join("")}</select></div>
      <div><label>1º vencimento</label><input id="mIni" type="date" value="${linhas[0].vencimento}"></div>
      <div><label>Intervalo</label><select id="mPasso"><option value="mes">Todo mês</option><option value="15">A cada 15 dias</option><option value="7">Toda semana</option></select></div></div>
    <div id="mLinhas" class="parc"></div><div class="muted" id="mSoma" style="font-size:13px"></div>
    <p class="muted" style="margin:0;font-size:12.5px">As parcelas aparecem no Início no dia do vencimento, com o botão para lembrar o cliente no WhatsApp.</p></div>
    <div class="fim">${abertas.length?`<button class="btn ghost bad" id="mLimpar">Tirar as datas</button>`:""}<button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="mOk">Salvar datas</button></div>`,()=>{
    desenha();
    const refaz=()=>{gerar(+$("#mN").value,$("#mIni").value||U.hoje(),$("#mPasso").value);desenha();};
    $("#mN").onchange=refaz; $("#mIni").onchange=refaz; $("#mPasso").onchange=refaz;
    const lp=$("#mLimpar"); if(lp)lp.onclick=async()=>{if(!confirm("Tirar as datas combinadas? O saldo continua a receber."))return;
      await tentar(()=>OF.parcelar(o.id,[]),"Datas tiradas.");fecharModal();render();};
    $("#mOk").onclick=async()=>{
      if(!linhas.length){toast("Coloque pelo menos uma parcela.");return;}
      if(linhas.some(l=>!(l.valor>0)||!l.vencimento)){toast("Cada parcela precisa de valor e data.");return;}
      $("#mOk").disabled=true;
      const r=await tentar(()=>OF.parcelar(o.id,linhas.map(l=>({valor:r2(l.valor),vencimento:l.vencimento,forma:l.forma}))),linhas.length===1?"Data combinada.":linhas.length+" parcelas combinadas.");
      if(r){fecharModal();if(aoSalvar)await aoSalvar();render();} else $("#mOk").disabled=false;};
  });
}
function maisMeses(ini,n){const d=U.parse(ini),dia=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);d.setDate(Math.min(dia,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return U.iso(d);}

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
// OS com mais de 400 dias não ficam carregadas no painel: soma por cliente direto no banco, para OS e Total gasto
let osVelhas=null, osVelhasLoja=null;
async function carregarOsVelhas(){
  const loja=L().id; osVelhasLoja=loja; const m={}; let de=0;
  try{for(;;){const {data,error}=await sb.from("ofi_os").select("id,cliente_id,status,total").eq("barbearia_id",loja).lt("criado_em",U.addDias(U.hoje(),-400)).order("id").range(de,de+999);
      if(error)throw error;
      (data||[]).forEach(o=>{if(!o.cliente_id||OF.D.os.some(x=>x.id===o.id))return;const v=m[o.cliente_id]||(m[o.cliente_id]={n:0,t:0});v.n++;if(o.status==="entregue")v.t+=+o.total||0;});
      if(!data||data.length<1000)break; de+=1000;}
  }catch(e){console.error("os antigas",e);return;}
  if(osVelhasLoja!==loja)return; osVelhas=m; if(view==="clientes"&&Object.keys(m).length)clientes();
}
function clientes(){
  const q=busca.trim().toLowerCase(), qp=normPlaca(busca);
  const vs=OF.D.veiculos, os=OF.D.os;
  if(!osVelhas||osVelhasLoja!==L().id){osVelhas={};carregarOsVelhas();}
  const lista=OF.D.clientes.filter(c=>!q||c.nome.toLowerCase().includes(q)||c.telefone.replace(/\D/g,"").includes(q.replace(/\D/g,"")||"#")||vs.some(v=>v.cliente_id===c.id&&qp&&v.placa.includes(qp)));
  let h=topo("Clientes e veículos",`<input class="busca" id="inBusca" placeholder="Buscar nome, telefone ou placa" value="${esc(busca)}">${ehDono()?`<button class="btn ghost" id="btnImportar">Importar planilha</button>`:""}<button class="btn" id="btnNovoCli">+ Cliente</button>`);
  if(![25,50,100,200].includes(cliPP))cliPP=100;
  const paginas=Math.max(1,Math.ceil(lista.length/cliPP)); if(cliPag>paginas)cliPag=paginas; if(cliPag<1)cliPag=1;
  const ini=(cliPag-1)*cliPP;
  h+=`<div class="card scroll-x lista-cli" id="listaCli"><table class="t pilha tcli"><thead><tr><th>Cliente</th><th>WhatsApp</th><th>Veículos</th><th class="num">OS</th><th class="num">Total gasto</th></tr></thead><tbody>
    ${lista.slice(ini,ini+cliPP).map(c=>{const vc=vs.filter(v=>v.cliente_id===c.id), oc=os.filter(o=>o.cliente_id===c.id&&o.status==="entregue");
      return `<tr class="click" data-cli="${c.id}" ${clienteSel===c.id?'style="background:var(--accent-soft)"':""}><td class="nm"><b>${esc(c.nome)}</b></td><td class="fn">${esc(c.telefone)}</td><td class="pl">${vc.map(v=>`<span class="chip">${esc(v.placa)}</span>`).join(" ")}</td><td class="num qt">${os.filter(o=>o.cliente_id===c.id).length+((osVelhas[c.id]||{}).n||0)}<span class="rot"> OS</span></td><td class="num tg">${brl(r2(oc.reduce((s,o)=>s+o.total,0)+((osVelhas[c.id]||{}).t||0)))}</td></tr>`;}).join("")||`<tr><td colspan="5" class="muted">Nenhum cliente${q?" com essa busca":" ainda: eles entram sozinhos ao criar uma OS"}.</td></tr>`}</tbody></table></div>${paginacao(lista.length,cliPag,paginas,cliPP,ini)}`;
  $("#main").innerHTML=h;
  const ib=$("#inBusca"); ib.oninput=()=>{busca=ib.value;cliPag=1;const pos=ib.selectionStart;clientes();const n=$("#inBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#main").querySelectorAll("[data-cli]").forEach(tr=>tr.onclick=()=>abrirCliente(tr.dataset.cli));
  $("#main").querySelectorAll("[data-pag]").forEach(b=>b.onclick=()=>{cliPag=+b.dataset.pag;clientes();const l=$("#listaCli");l&&l.scrollIntoView({block:"start"});});
  const spp=$("#cliPP"); if(spp)spp.onchange=()=>{cliPP=+spp.value;cliPag=1;try{localStorage.setItem("ef_cli_pp",cliPP)}catch(e){}clientes();};
  $("#btnNovoCli").onclick=()=>modalCliente(null);
  const bim=$("#btnImportar"); if(bim)bim.onclick=()=>{view="importar";render();window.scrollTo(0,0);};
}
// números de página no estilo 1 … 4 5 6 … 20
function paginacao(total,pag,paginas,pp,ini,sel,rot){
  sel=sel||"cliPP"; rot=rot||"Clientes";
  if(!total)return "";
  const nums=[];
  if(paginas<=7){for(let i=1;i<=paginas;i++)nums.push(i);}
  else{let a=Math.max(2,pag-2),b=Math.min(paginas-1,pag+2);if(pag<=4){a=2;b=5;}if(pag>=paginas-3){a=paginas-4;b=paginas-1;}
    nums.push(1);if(a>2)nums.push("…");for(let i=a;i<=b;i++)nums.push(i);if(b<paginas-1)nums.push("…");nums.push(paginas);}
  return `<div class="pag"><span class="muted">Por página</span><select id="${sel}" aria-label="${rot} por página">${[25,50,100,200].map(n=>`<option value="${n}" ${n===pp?"selected":""}>${n}</option>`).join("")}</select>
    <span class="muted pag-cont">${ini+1}–${Math.min(ini+pp,total)} de ${total}</span>
    <div class="pag-nums"><button class="btn mini ghost" data-pag="${pag-1}" ${pag<=1?"disabled":""} aria-label="Página anterior">‹</button>${nums.map(n=>n==="…"?`<span class="muted pag-gap">…</span>`:`<button class="btn mini ${n===pag?"prim":"ghost"}" data-pag="${n}" ${n===pag?'aria-current="page"':""}>${n}</button>`).join("")}<button class="btn mini ghost" data-pag="${pag+1}" ${pag>=paginas?"disabled":""} aria-label="Próxima página">›</button></div></div>`;
}
// ficha do cliente numa janela por cima da lista
function abrirCliente(id){
  const c=OF.D.clientes.find(x=>x.id===id); if(!c)return;
  clienteSel=id;
  modal(`<div id="detCli" data-cli-pop="${id}">${detalheCliente()}</div>`,()=>{const m=$("#modal .modal");m&&m.classList.add("larga");ligarDetalhe();});
  setTimeout(()=>{const x=$("#modal .fechar-x");x&&x.focus();});
  $("#main").querySelectorAll("[data-cli]").forEach(tr=>tr.style.background=tr.dataset.cli===id?"var(--accent-soft)":"");
}
document.addEventListener("keydown",e=>{if(e.key!=="Escape")return;if($("#modal"))fecharModal();else if(view==="os"&&$("#osPop"))fecharOS();});
function detalheCliente(){
  const c=clienteSel&&OF.D.clientes.find(x=>x.id===clienteSel);
  if(!c)return `<div class="card"><p class="muted" style="margin:0">Toque num cliente para ver os veículos e todo o histórico de serviços.</p></div>`;
  const vs=OF.D.veiculos.filter(v=>v.cliente_id===c.id), os=OF.D.os.filter(o=>o.cliente_id===c.id).sort((a,b)=>b.criado_em.localeCompare(a.criado_em));
  // o painel carrega só os últimos 400 dias; as OS mais velhas (importadas do sistema antigo, por exemplo) vêm na hora, só para ver
  const ant=Array.isArray(osAntigas[c.id])?osAntigas[c.id].filter(o=>!os.some(x=>x.id===o.id)):[];
  return `<div class="card"><div style="display:flex;gap:8px 10px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">${esc(c.nome)}</h3><button class="btn mini" id="btnEdCli" style="margin-left:auto">Editar</button>
    ${c.telefone?`<a class="btn mini zap" target="_blank" rel="noopener" href="${esc(OF.linkZap(c.telefone,"Olá, "+c.nome.split(" ")[0]+"!"))}">WhatsApp</a>`:""}<button class="btn mini ghost fechar-x" data-fechar aria-label="Fechar" title="Fechar (Esc)">✕</button></div>
    <p class="muted" style="font-size:13px">${esc(c.telefone)}${c.documento?" · "+esc(c.documento):""}${c.email?" · "+esc(c.email):""}</p>
    <h3 style="font-size:14px">Veículos</h3><div class="hist">${vs.map(v=>`<div class="h" data-vei="${v.id}"><span class="chip on">${esc(v.placa)}</span>${esc([v.marca,v.modelo,v.ano].filter(Boolean).join(" "))}<span class="muted" style="margin-left:auto">${v.km!=null?v.km.toLocaleString("pt-BR")+" km":""}</span></div>`).join("")||'<span class="muted">Nenhum</span>'}</div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn mini prim" id="btnOSCli">+ Nova OS para este cliente</button></div>
    ${M().area_cliente&&c.portal_token?`<div class="area-cli"><b>Área do cliente</b><span class="muted">Link fixo com os carros, as OS, as garantias e a próxima revisão de ${esc(c.nome.split(" ")[0])}.</span>
      <div class="linkbox"><input id="lnkArea" readonly value="${esc(OF.linkArea(c))}"><button class="btn mini" id="btnCopArea">Copiar</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${c.telefone?`<button class="btn mini zap" id="btnZapArea">Mandar no WhatsApp</button>`:""}<button class="btn mini ghost" id="btnNovoLinkArea">Gerar link novo</button></div></div>`:""}
    <h3 style="font-size:14px;margin-top:16px">Histórico de serviços</h3><div class="hist">${os.map(o=>`<div class="h" data-abre="${o.id}"><b>#${o.numero}</b> ${U.dataCurta(o.criado_em.slice(0,10))}/${o.criado_em.slice(2,4)} · ${esc(o.placa)} ${pill(o.status)}<span style="margin-left:auto">${brl(o.total)}</span>
      <div class="muted" style="width:100%;font-size:12.5px">${esc(o.itens.map(i=>i.descricao).join(", ").slice(0,140))}</div></div>`).join("")}${ant.map(o=>`<div class="h"><b>#${o.numero}</b> ${U.dataCurta(o.criado_em.slice(0,10))}/${o.criado_em.slice(2,4)} · ${esc(o.placa)} ${pill(o.status)}<span style="margin-left:auto">${brl(+o.total)}</span>
      <div class="muted" style="width:100%;font-size:12.5px">${esc((o.itens||[]).map(i=>i.descricao).join(", ").slice(0,140))}</div></div>`).join("")}${osAntigas[c.id]==="carregando"?'<span class="muted">Buscando OS mais antigas…</span>':""}${!os.length&&!ant.length&&osAntigas[c.id]!=="carregando"?'<span class="muted">Nenhuma OS ainda</span>':""}</div></div>`;
}
let osAntigas={};
OF.on("recarregou",()=>{osAntigas={};});
async function buscarAntigas(c){
  osAntigas[c.id]="carregando";
  const {data,error}=await sb.from("ofi_os").select("id,numero,criado_em,placa,status,total,itens").eq("barbearia_id",L().id).eq("cliente_id",c.id).lt("criado_em",U.addDias(U.hoje(),-400)).order("criado_em",{ascending:false}).limit(300);
  osAntigas[c.id]=error?[]:(data||[]);
  const el=$("#detCli"); if(view==="clientes"&&clienteSel===c.id&&el&&el.dataset.cliPop===c.id){el.innerHTML=detalheCliente();ligarDetalhe();}
}
function ligarDetalhe(){
  ligarAcoes($("#detCli"));
  $("#detCli").querySelectorAll("[data-abre]").forEach(b=>b.addEventListener("click",fecharModal));
  const c=clienteSel&&OF.D.clientes.find(x=>x.id===clienteSel); if(!c)return;
  if(osAntigas[c.id]===undefined)buscarAntigas(c);
  $("#btnEdCli").onclick=()=>modalCliente(c);
  $("#btnOSCli").onclick=()=>{fecharModal();abrirOS(null);usarCliente(c);const v=OF.D.veiculos.find(x=>x.cliente_id===c.id);if(v)usarVeiculo(v);else editorOS();};
  const bca=$("#btnCopArea"); if(bca)bca.onclick=()=>navigator.clipboard.writeText($("#lnkArea").value).then(()=>toast("Link copiado."));
  const bza=$("#btnZapArea"); if(bza)bza.onclick=()=>{const j=abrirZapJanela();mandarZap(j,{cliente_nome:c.nome,cliente_telefone:c.telefone},T().msg_area,{link_area:OF.linkArea(c),veiculo:"",placa:"",numero:"",total:"",link:""});};
  const bnl=$("#btnNovoLinkArea"); if(bnl)bnl.onclick=async()=>{if(!confirm("Gerar um link novo? O link antigo para de funcionar na hora."))return;
    const r=await tentar(()=>OF.novoLinkCliente(c.id),"Link novo gerado. Mande para o cliente.");if(r){clientes();abrirCliente(c.id);}};
  $("#detCli").querySelectorAll("[data-vei]").forEach(d=>d.onclick=()=>modalVeiculo(OF.D.veiculos.find(v=>v.id===d.dataset.vei)));
}
function modalCliente(c){
  modal(`<h2>${c?"Editar cliente":"Novo cliente"}</h2><div class="campos"><div><label>Nome</label><input id="mNome" value="${esc(c?c.nome:"")}" maxlength="100"></div>
    <div><label>WhatsApp</label><input id="mFone" value="${esc(c?c.telefone:"")}" inputmode="tel" maxlength="25"></div>
    <div><label>CPF/CNPJ</label><input id="mDoc" value="${esc(c?c.documento:"")}" inputmode="numeric" maxlength="18"></div>
    <div><label>E-mail</label><input id="mEmail" value="${esc(c?c.email:"")}" type="email" maxlength="120"></div>
    <div><label>Observações</label><textarea id="mObs" rows="2" maxlength="500">${esc(c?c.obs:"")}</textarea></div></div>
    <div class="fim"><button class="btn ghost" ${c?'id="mVoltar"':"data-fechar"}>Voltar</button><button class="btn prim" id="mOk">Salvar</button></div>`,()=>{
    if(c)$("#mVoltar").onclick=()=>abrirCliente(c.id);
    $("#mOk").onclick=async()=>{const d={nome:$("#mNome").value.trim(),telefone:$("#mFone").value.trim(),documento:$("#mDoc").value.replace(/\D/g,""),email:$("#mEmail").value.trim(),obs:$("#mObs").value.trim()};
      if(!d.nome){toast("Digite o nome.");return;}
      const r=await tentar(()=>c?OF.salvarCliente(c.id,d):OF.novoCliente(d),"Cliente salvo."); if(r){clienteSel=r.id;fecharModal();clientes();abrirCliente(r.id);}};
  });
}
function modalVeiculo(v){
  if(!v)return;
  modal(`<h2>Veículo ${esc(v.placa)}</h2><div class="campos"><div class="grid2"><div><label>Marca</label><input id="mMarca" value="${esc(v.marca)}" maxlength="40"></div><div><label>Modelo</label><input id="mModelo" value="${esc(v.modelo)}" maxlength="60"></div></div>
    <div class="grid3"><div><label>Ano</label><input id="mAno" value="${esc(v.ano)}" maxlength="9"></div><div><label>Cor</label><input id="mCor" value="${esc(v.cor)}" maxlength="30"></div><div><label>KM</label><input id="mKm" value="${v.km==null?"":v.km}" inputmode="numeric"></div></div>
    <div><label>Combustível</label><input id="mComb" value="${esc(v.combustivel||"")}" maxlength="30" placeholder="Flex"></div>
    <div><label>Dono</label><select id="mDono"><option value="">—</option>${OF.D.clientes.map(c=>`<option value="${c.id}" ${c.id===v.cliente_id?"selected":""}>${esc(c.nome)}</option>`).join("")}</select></div></div>
    <div class="fim"><button class="btn ghost" id="mVoltar">Voltar</button><button class="btn prim" id="mOk">Salvar</button></div>`,()=>{
    $("#mVoltar").onclick=()=>{if(clienteSel&&view==="clientes")abrirCliente(clienteSel);else fecharModal();};
    $("#mOk").onclick=async()=>{const km=$("#mKm").value.replace(/\D/g,"");const r=await tentar(()=>OF.salvarVeiculo(v.id,{marca:$("#mMarca").value.trim(),modelo:$("#mModelo").value.trim(),ano:$("#mAno").value.trim(),cor:$("#mCor").value.trim(),combustivel:$("#mComb").value.trim(),km:km===""?null:+km,cliente_id:$("#mDono").value||null}),"Veículo salvo.");
      if(r){fecharModal();clientes();if(clienteSel)abrirCliente(clienteSel);}};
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
  h+=`<div class="fa-cx"><div class="fa-saldo"><small>Saldo de hoje</small><b data-conta="c-saldo" data-v="${ent-sai}">${brl(ent-sai)}</b>
    <dl><div><dt>Entrou</dt><dd data-conta="c-ent" data-v="${ent}">${brl(ent)}</dd></div><div><dt>Saiu</dt><dd data-conta="c-sai" data-v="${sai}">${brl(sai)}</dd></div><div><dt>Dinheiro na gaveta</dt><dd data-conta="c-din" data-v="${din}">${brl(din)}</dd></div></dl></div>${faDias()}</div>
  <div class="cards" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);align-items:start">
  <div class="card scroll-x"><h3>Lançamentos de hoje</h3><table class="t pilha"><thead><tr><th>Hora</th><th>Descrição</th><th>Forma</th><th class="num">Valor</th><th></th></tr></thead><tbody>
    ${mv.map(m=>`<tr data-k="m-${m.id}"><td>${m.hora}</td><td><b>${esc(m.categoria)}</b><div class="muted" style="font-size:12.5px">${esc(m.descricao)}${m.cliente?" · "+esc(m.cliente):""}</div></td><td>${FORMAS[m.forma]||esc(m.forma)}</td>
      <td class="num ${m.tipo==="entrada"?"pos":"neg"}">${m.tipo==="entrada"?"":"− "}${brl(m.valor)}</td><td class="num">${ehDono()?`<button class="btn mini ghost" data-delmv="${m.id}">✕</button>`:""}</td></tr>`).join("")||'<tr><td colspan="5" class="muted">Nada lançado hoje.</td></tr>'}</tbody></table>
    <h3 style="margin-top:16px">Por forma de pagamento</h3><div class="chips">${Object.keys(FORMAS).map(f=>{const v=mv.filter(m=>m.tipo==="entrada"&&!m.interno&&m.forma===f).reduce((s,m)=>s+m.valor,0);return v?`<span class="chip on">${FORMAS[f]} ${brl(v)}</span>`:"";}).join("")||'<span class="muted">—</span>'}</div></div>
  <div class="card"><h3>A receber (${brl(rec.reduce((s,o)=>s+saldo(o),0)+contasReceber().reduce((s,c)=>s+c.valor,0))})</h3>${aReceberAgrupado(rec)}${contasReceberResumo()}</div></div>`;
  $("#main").innerHTML=h;
  ligarAcoes($("#main"));
  $("#main").querySelectorAll("[data-mov]").forEach(b=>b.onclick=()=>modalMov(b.dataset.mov));
  const vf=$("#btnVerContasRec"); if(vf)vf.onclick=()=>{fAba="receber";contFiltro="aberto";view="financeiro";render();window.scrollTo(0,0);};
  $("#main").querySelectorAll("[data-delmv]").forEach(b=>b.onclick=async()=>{if(!confirm("Apagar este lançamento?"))return;if(window.EFA)await EFA.sair(b.closest("tr"));await tentar(()=>OF.delMovimento(b.dataset.delmv),"Lançamento apagado.");render();});
}
// entradas e saídas dos últimos 14 dias (só o que já está carregado do caixa)
function faDias(){
  const hj=U.hoje(), ds=Array.from({length:14},(_,i)=>U.addDias(hj,i-13)), s=ds.map(()=>[0,0]), ix=new Map(ds.map((d,i)=>[d,i]));
  OF.D.movimentos.forEach(m=>{const i=ix.get(m.data);if(i==null)return;if(m.tipo==="saida")s[i][1]+=m.valor;else if(!m.interno)s[i][0]+=m.valor;});
  const mx=Math.max(...s.flat()); if(!(mx>0))return "";
  return `<figure class="fa-dias"><div class="g">${ds.map((d,i)=>`<div class="${i===13?"hj":""}" title="${U.dataCurta(d)}: entrou ${brl(s[i][0])}, saiu ${brl(s[i][1])}"><span><i style="height:${s[i][0]/mx*100}%"></i><i style="height:${s[i][1]/mx*100}%"></i></span><small>${d.slice(8)}</small></div>`).join("")}</div>
    <figcaption><span><i></i>Entrou</span><span><i></i>Saiu</span><small>últimos 14 dias</small></figcaption></figure>`;
}
// a receber separado por vencimento: vencidas, hoje, próximos 7 dias, depois, sem data
function aReceberAgrupado(rec){
  const hj=U.hoje(), sete=U.addDias(hj,7), pa=parcelasAbertas();
  const grupos=[["Vencidas",x=>x.p.vencimento<hj],["Vencem hoje",x=>x.p.vencimento===hj],["Próximos 7 dias",x=>x.p.vencimento>hj&&x.p.vencimento<=sete],["Mais para frente",x=>x.p.vencimento>sete]];
  const linhaP=x=>`<div class="pend-i" style="padding:9px 0" data-k="rp-${x.p.id}"><div class="txt"><b>OS ${x.o.numero} · ${esc(x.o.placa)}</b> <span class="chip">${x.p.numero}/${x.p.de}</span><div class="muted">${esc(x.o.cliente_nome)} · ${brl(x.p.valor)} · ${quandoVence(x.p.vencimento)}</div></div>
    <div class="acts"><button class="btn mini zap" data-cobrar="${x.p.id}">Lembrar</button><button class="btn mini ok" data-recpar="${x.p.id}">Receber</button></div></div>`;
  const sem=rec.filter(o=>!temParcelas(o.id));
  let h=grupos.map(([t,f])=>{const l=pa.filter(f);return l.length?`<div class="rec-g"><h4>${t} <span class="muted">${brl(l.reduce((s,x)=>s+x.p.valor,0))}</span></h4>${l.map(linhaP).join("")}</div>`:"";}).join("");
  if(sem.length)h+=`<div class="rec-g"><h4>Sem data combinada <span class="muted">${brl(sem.reduce((s,o)=>s+saldo(o),0))}</span></h4>${sem.map(o=>`<div class="pend-i" style="padding:9px 0" data-k="r-${o.id}"><div class="txt"><b>OS ${o.numero} · ${esc(o.placa)}</b> ${pill(o.status)}<div class="muted">${esc(o.cliente_nome)} · saldo ${brl(saldo(o))}</div></div><div class="acts"><button class="btn mini ghost" data-parcelar="${o.id}">Combinar data</button><button class="btn mini ok" data-receber="${o.id}">Receber</button></div></div>`).join("")}</div>`;
  return h||(contasReceber().length?"":'<p class="muted" style="margin:0">Nada pendente.</p>');
}
// as contas a receber do Financeiro, separadas por vencimento (o detalhe fica no Financeiro)
function contasReceberResumo(){
  if(contas==="carregando"||contas===null)return '<p class="muted" style="margin:10px 0 0;font-size:13px">Carregando as contas a receber…</p>';
  const cr=contasReceber(); if(!cr.length)return "";
  const hj=U.hoje(), sete=U.addDias(hj,7);
  const gs=[["Vencidas",c=>c.vencimento<hj,"neg"],["Vencem hoje",c=>c.vencimento===hj,""],["Próximos 7 dias",c=>c.vencimento>hj&&c.vencimento<=sete,""],["Mais para frente",c=>c.vencimento>sete,""]];
  return `<div class="rec-g rec-contas"><h4>Contas a receber <span class="muted">${brl(cr.reduce((s,c)=>s+c.valor,0))}</span></h4>
    ${gs.map(([t,f,cl])=>{const l=cr.filter(f);return l.length?`<div class="rc-l"><span>${t} · ${l.length}</span><b class="${cl}">${brl(l.reduce((s,c)=>s+c.valor,0))}</b></div>`:"";}).join("")}
    <button class="btn mini" id="btnVerContasRec" style="margin-top:10px">Ver no Financeiro</button></div>`;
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
/* =========================================================
   FINANCEIRO em abas: Visão geral, Fluxo de caixa, A receber, A pagar
   ========================================================= */
let fAba="visao";
const abasFin=()=>`<div class="seg fin-abas">${[["visao","Visão geral"],["fluxo","Fluxo de caixa"],["receber","A receber"],["pagar","A pagar"]].map(([k,v])=>`<button data-faba="${k}" class="${fAba===k?"on":""}">${v}</button>`).join("")}</div>`;
function ligarAbasFin(){$("#main").querySelectorAll("[data-faba]").forEach(b=>b.onclick=()=>{fAba=b.dataset.faba;contMostra=100;financeiro();window.scrollTo(0,0);});}
// planilha (CSV com ; que o Excel abre direto)
function baixarCSV(nome,linhas){
  const q=v=>{let s=String(v==null?"":v);if(/^[=+\-@]/.test(s)&&!/^-?\d+(,\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+linhas.map(l=>l.map(q).join(";")).join("\n")],{type:"text/csv"}));a.download=nome+"-"+L().slug+".csv";document.body.appendChild(a);a.click();a.remove();
}
const nCSV=v=>(+v||0).toFixed(2).replace(".",",");

/* ---------- Fluxo de caixa ---------- */
let fxAba="saldo", fxAno=null, fxMes=null, fxDia=null, fxIncAnt=false;
const MES_L=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const ehEnt=m=>m.tipo==="entrada"&&!m.interno, ehSai=m=>m.tipo==="saida"&&m.categoria!=="Sangria";
function fluxo(){
  const mv=OF.D.movimentos, hj=U.hoje();
  const anos=[...new Set(mv.map(m=>m.data.slice(0,4)).concat(hj.slice(0,4)))].sort();
  if(!fxAno||!anos.includes(fxAno))fxAno=hj.slice(0,4);
  const doAno=mv.filter(m=>m.data.slice(0,4)===fxAno);
  const mesesCom=[...new Set(doAno.map(m=>+m.data.slice(5,7)))].sort((a,b)=>a-b);
  if(fxMes===null||(fxMes&&!mesesCom.includes(fxMes)&&fxAba==="diario"))fxMes=fxAno===hj.slice(0,4)&&mesesCom.includes(+hj.slice(5,7))?+hj.slice(5,7):(mesesCom[mesesCom.length-1]||+hj.slice(5,7));
  const somE=l=>l.filter(ehEnt).reduce((s,m)=>s+m.valor,0), somS=l=>l.filter(ehSai).reduce((s,m)=>s+m.valor,0);
  const sub=`<div class="seg fx-abas">${[["saldo","Saldo"],["resumo","Resumo"],["diario","Diário"],["estat","Estatísticas"],["demo","Demonstrativo"]].map(([k,v])=>`<button data-fx="${k}" class="${fxAba===k?"on":""}">${v}</button>`).join("")}</div>`;
  const selAno=`<select id="fxAno" class="fx-sel">${anos.map(a=>`<option ${a===fxAno?"selected":""}>${a}</option>`).join("")}</select>`;
  const precisaMes=fxAba==="resumo"||fxAba==="diario";
  const selMes=precisaMes?`<select id="fxMes" class="fx-sel">${fxAba==="resumo"?`<option value="0" ${!fxMes?"selected":""}>Ano todo</option>`:""}${MES_L.map((n,i)=>`<option value="${i+1}" ${fxMes===i+1?"selected":""}>${n}${mesesCom.includes(i+1)?"":" (sem lançamentos)"}</option>`).join("")}</select>`:"";
  if(fxAba==="diario"&&!fxMes)fxMes=mesesCom[mesesCom.length-1]||1;
  let corpo="", csv=null, nome="fluxo-"+fxAba+"-"+fxAno;
  const kpis=(l)=>{const e=somE(l),s=somS(l);return `<div class="kpis"><div class="kpi"><small>Entradas</small><b class="pos">${brl(e)}</b><span>${l.filter(ehEnt).length} lançamentos</span></div>
    <div class="kpi"><small>Saídas</small><b class="neg">${brl(s)}</b><span>${l.filter(ehSai).length} lançamentos</span></div>
    <div class="kpi"><small>Resultado</small><b class="${e-s>=0?"pos":"neg"}">${brl(e-s)}</b><span>entradas − saídas</span></div>
    <div class="kpi"><small>Margem</small><b>${e?Math.round((e-s)/e*100)+"%":"—"}</b><span>do que entrou, quanto ficou</span></div></div>`;};
  if(fxAba==="saldo"){
    let acum=0; const linhas=MES_L.map((n,i)=>{const l=doAno.filter(m=>+m.data.slice(5,7)===i+1);const e=somE(l),s=somS(l);acum+=e-s;return {n,e,s,r:e-s,acum,tem:l.length>0};});
    const mx=Math.max(1,...linhas.map(x=>Math.max(x.e,x.s)));
    corpo=kpis(doAno)+`<div class="card"><h3>Mês a mês, ${fxAno}</h3><div class="fx-graf">${linhas.map(x=>`<div class="fx-col" title="${x.n}: entradas ${brl(x.e)}, saídas ${brl(x.s)}"><div class="fx-bar"><i class="e" style="height:${Math.max(x.e?3:0,x.e/mx*100)}%"></i><i class="s" style="height:${Math.max(x.s?3:0,x.s/mx*100)}%"></i></div><small>${x.n.slice(0,3)}</small></div>`).join("")}</div>
      <p class="muted fx-leg"><span class="e">■</span> entradas &nbsp; <span class="s">■</span> saídas</p></div>
      <div class="card scroll-x" style="margin-top:16px"><table class="t"><thead><tr><th>Mês</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Resultado</th><th class="num">Saldo acumulado</th></tr></thead><tbody>
      ${linhas.map(x=>`<tr class="${x.tem?"":"muted"}"><td><b>${x.n}</b></td><td class="num pos">${brl(x.e)}</td><td class="num neg">${brl(x.s)}</td><td class="num ${x.r>=0?"pos":"neg"}">${brl(x.r)}</td><td class="num"><b>${brl(x.acum)}</b></td></tr>`).join("")}
      <tr class="fx-tot"><td>Total</td><td class="num">${brl(somE(doAno))}</td><td class="num">${brl(somS(doAno))}</td><td class="num">${brl(somE(doAno)-somS(doAno))}</td><td></td></tr></tbody></table></div>`;
    csv=[["Mês","Entradas","Saídas","Resultado","Saldo acumulado"]].concat(linhas.map(x=>[x.n,nCSV(x.e),nCSV(x.s),nCSV(x.r),nCSV(x.acum)]));
  }
  if(fxAba==="resumo"){
    if(contas===null){contas="carregando";carregarContas();}
    const l=fxMes?doAno.filter(m=>+m.data.slice(5,7)===fxMes):doAno, rot=fxMes?MES_L[fxMes-1]+" de "+fxAno:fxAno;
    const ini=fxMes?fxAno+"-"+U.pad(fxMes)+"-01":fxAno+"-01-01", fim=fxMes?fxAno+"-"+U.pad(fxMes)+"-"+U.pad(fimMes(+fxAno,fxMes-1)):fxAno+"-12-31";
    const cOk=Array.isArray(contas), abertas=cOk?contas.filter(c=>!c.pago_em&&c.vencimento>=ini&&c.vencimento<=fim):[];
    const abR=abertas.filter(c=>c.tipo==="receber"), abP=abertas.filter(c=>c.tipo==="pagar"), soma=x=>x.reduce((t,c)=>t+c.valor,0);
    const rec=somE(l), pag=somS(l), aRec=soma(abR), aPag=soma(abP), antes=mv.filter(m=>m.data<ini), ant=somE(antes)-somS(antes);
    const saldoP=(fxIncAnt?ant:0)+rec-pag, prev=saldoP+aRec-aPag, pct=(x,t)=>t?(x/t<0.01&&x>0?"<1%":Math.round(x/t*100)+"%"):"0%";
    const anel=(x,t,c)=>{const q=t?Math.min(100,x/t*100):0;return `<i class="fx-anel ${c}" style="--q:${q.toFixed(1)}" title="${pct(x,t)} já quitado">${pct(x,t)}</i>`;};
    const agrupa=(lista,ch)=>{const o={};lista.forEach(m=>{const k=ch(m)||"Sem categoria";o[k]=(o[k]||0)+m.valor;});return Object.entries(o).sort((x,y)=>y[1]-x[1]);};
    const ce=agrupa(l.filter(ehEnt),m=>m.categoria), cs=agrupa(l.filter(ehSai),m=>m.categoria), cf=agrupa(l.filter(ehEnt),m=>FORMAS[m.forma]||m.forma);
    const tE=rec||1, tS=pag||1, hj2=U.hoje();
    const bl=(lista,tot)=>barras(lista.map(([n,v])=>[n,v,Math.round(v/tot*100)+"%"]),brl);
    // extrato: o que já foi pago (caixa) + o que vence no período e está em aberto
    const ext=l.filter(m=>ehEnt(m)||ehSai(m)).map(m=>({d:m.data,desc:m.descricao,cat:m.categoria,ent:m.cliente,forma:FORMAS[m.forma]||m.forma||"",v:m.valor,e:m.tipo==="entrada",sit:m.tipo==="entrada"?"Recebido":"Pago",cl:"ok"}))
      .concat(abertas.map(c=>({d:c.vencimento,desc:c.descricao,cat:c.categoria,ent:c.entidade,forma:FORMAS[c.forma]||c.forma||"",v:c.valor,e:c.tipo==="receber",sit:c.vencimento<hj2?"Atrasado":(c.tipo==="receber"?"A receber":"A pagar"),cl:c.vencimento<hj2?"bad":""})))
      .sort((x,y)=>x.d.localeCompare(y.d));
    const MAXX=400;
    const lanc=x=>{const d=String(x.desc||""), mm=d.match(/^(.*?)\s*\((\d+\/\d+)\)\s*$/), t=mm?mm[1]:d, par=mm?`<span class="fx-parc" title="Parcela ${mm[2]}">${mm[2]}</span>`:"", en=x.ent&&x.ent!=="N/A"?`<small class="fx-ent">${esc(x.ent)}</small>`:"";return `<b>${esc(t)}</b>${par}${en}`;};
    corpo=`<div class="kpis fx-kpis5">
      <button class="kpi kpi-click${fxIncAnt?" on":""}" id="fxAnt" title="Saldo de tudo o que entrou e saiu antes deste período"><small>Saldo anterior</small><b>${fxIncAnt?brl(ant):"—"}</b><span>${fxIncAnt?"incluído no saldo · clique para tirar":"clique para incluir no saldo"}</span></button>
      <div class="kpi fx-kr">${anel(rec,rec+aRec,"pos")}<small>Recebimentos</small><b class="pos">${brl(rec+aRec)}</b><span>${brl(rec)} já recebidos</span></div>
      <div class="kpi fx-kr">${anel(pag,pag+aPag,"neg")}<small>Pagamentos</small><b class="neg">${brl(pag+aPag)}</b><span>${brl(pag)} já pagos</span></div>
      <div class="kpi"><small>Saldo</small><b class="${saldoP>=0?"pos":"neg"}">${brl(saldoP)}</b><span>com o que já foi quitado</span></div>
      <div class="kpi"><small>Saldo previsto</small><b class="${prev>=0?"pos":"neg"}">${brl(prev)}</b><span>somando o que falta quitar</span></div></div>
      ${cOk?"":`<p class="muted" style="margin:0 0 12px">Carregando as contas a receber e a pagar…</p>`}
      <div class="card fx-nota">Saldo previsto no fim de ${rot}: <b>${brl(prev)}</b>. Em aberto: ${brl(aRec)} a receber e ${brl(aPag)} a pagar.</div>
      <div class="card"><h3>Totais do período</h3><p class="muted" style="margin:-4px 0 10px;font-size:12.5px">O que já foi quitado e o que ainda está em aberto, de cada lado.</p>
        <div class="fx-comp"><div><small>Recebido</small><b class="pos">${brl(rec)}</b></div><div><small>A receber</small><b class="pos">${brl(aRec)}</b></div><div><small>Pago</small><b class="neg">${brl(pag)}</b></div><div><small>A pagar</small><b class="neg">${brl(aPag)}</b></div></div></div>
      <div class="cards fx-3" style="margin-top:16px"><div class="card"><h3>Entradas por categoria</h3>${bl(ce,tE)}</div><div class="card"><h3>Saídas por categoria</h3>${bl(cs,tS)}</div><div class="card"><h3>Entradas por forma de pagamento</h3>${bl(cf,tE)}</div></div>
      <div class="card scroll-x" style="margin-top:16px"><h3>Extrato de ${rot}</h3><p class="muted" style="margin:-4px 0 10px;font-size:12.5px">${ext.length} lançamentos no período: o que entrou e saiu do caixa e o que vence no período, juntos.</p>
        <table class="t"><thead><tr><th>Data</th><th>Lançamento</th><th>Plano de contas</th><th>Forma</th><th>Situação</th><th class="num">Valor</th></tr></thead><tbody>
        ${ext.slice(0,MAXX).map(x=>`<tr><td><b>${U.dataCurta(x.d)}</b></td><td>${lanc(x)}</td><td class="muted">${esc(x.cat||"")}</td><td class="muted">${esc(x.forma)}</td><td><span class="cst ${x.cl}">${x.sit}</span></td><td class="num ${x.e?"pos":"neg"}">${x.e?"":"− "}${brl(x.v)}</td></tr>`).join("")||'<tr><td colspan="6" class="muted">Nada no período.</td></tr>'}
        ${ext.length>MAXX?`<tr><td colspan="6" class="muted">Mostrando ${MAXX} de ${ext.length}. Exporte a planilha para ver todos.</td></tr>`:""}</tbody></table></div>`;
    nome="fluxo-resumo-"+(fxMes?fxAno+"-"+U.pad(fxMes):fxAno);
    csv=[["Período",rot],["Saldo anterior",fxIncAnt?nCSV(ant):""],["Recebimentos",nCSV(rec+aRec)],["Já recebido",nCSV(rec)],["A receber",nCSV(aRec)],["Pagamentos",nCSV(pag+aPag)],["Já pago",nCSV(pag)],["A pagar",nCSV(aPag)],["Saldo",nCSV(saldoP)],["Saldo previsto",nCSV(prev)],[],["Data","Lançamento","Categoria","Cliente ou fornecedor","Forma","Situação","Valor"]]
      .concat(ext.map(x=>[x.d.split("-").reverse().join("/"),x.desc||"",x.cat||"",x.ent||"",x.forma,x.sit,(x.e?"":"-")+nCSV(x.v)]));
  }
  if(fxAba==="diario"){
    const pref=fxAno+"-"+U.pad(fxMes), l=doAno.filter(m=>m.data.startsWith(pref)), dias=[...new Set(l.map(m=>m.data))].sort();
    const antes=mv.filter(m=>m.data<pref+"-01"); let acum=somE(antes)-somS(antes);
    const linhas=dias.map(d=>{const ld=l.filter(m=>m.data===d);const e=somE(ld),s=somS(ld);acum+=e-s;return {d,ld,e,s,acum};});
    corpo=kpis(l)+`<div class="card scroll-x"><h3>${MES_L[fxMes-1]} de ${fxAno} · dia a dia <span class="muted" style="font-weight:400;font-size:12.5px">toque no dia para ver os lançamentos</span></h3><table class="t fx-dia"><thead><tr><th>Dia</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Saldo do dia</th><th class="num">Acumulado</th></tr></thead><tbody>
      ${linhas.map(x=>`<tr class="click" data-fxd="${x.d}"><td><b>${U.dataCurta(x.d)}</b> <span class="muted">${U.DIAS_C?U.DIAS_C[U.parse(x.d).getDay()]:""}</span></td><td class="num pos">${brl(x.e)}</td><td class="num neg">${brl(x.s)}</td><td class="num ${x.e-x.s>=0?"pos":"neg"}">${brl(x.e-x.s)}</td><td class="num"><b>${brl(x.acum)}</b></td></tr>
        ${fxDia===x.d?`<tr class="fx-det"><td colspan="5">${x.ld.map(m=>`<div class="fx-li"><span>${esc(m.categoria)} · ${esc(m.descricao)}${m.cliente?" · "+esc(m.cliente):""}</span><span class="muted">${FORMAS[m.forma]||esc(m.forma)}</span><b class="${m.tipo==="entrada"?"pos":"neg"}">${m.tipo==="entrada"?"":"− "}${brl(m.valor)}</b></div>`).join("")}</td></tr>`:""}`).join("")||'<tr><td colspan="5" class="muted">Nada lançado neste mês.</td></tr>'}</tbody></table></div>`;
    nome="fluxo-diario-"+pref;
    csv=[["Data","Entradas","Saídas","Saldo do dia","Acumulado"]].concat(linhas.map(x=>[x.d.split("-").reverse().join("/"),nCSV(x.e),nCSV(x.s),nCSV(x.e-x.s),nCSV(x.acum)]));
  }
  if(fxAba==="estat"){
    const ent=doAno.filter(ehEnt), sai=doAno.filter(ehSai), diasE=new Set(ent.map(m=>m.data)).size;
    const maior=ent.reduce((a,m)=>!a||m.valor>a.valor?m:a,null);
    const porSem=[0,1,2,3,4,5,6].map(i=>[["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"][i],ent.filter(m=>U.parse(m.data).getDay()===i).reduce((s,m)=>s+m.valor,0)]);
    const cli={};ent.forEach(m=>{const k=(m.cliente||"").trim();if(k&&k!=="N/A")cli[k]=(cli[k]||0)+m.valor;});
    const topCli=Object.entries(cli).sort((a,b)=>b[1]-a[1]).slice(0,8);
    const mesE=MES_L.map((n,i)=>somE(doAno.filter(m=>+m.data.slice(5,7)===i+1))).filter(v=>v>0);
    corpo=`<div class="kpis"><div class="kpi"><small>Média por mês</small><b>${brl(mesE.length?somE(doAno)/mesE.length:0)}</b><span>entradas, em ${mesE.length} ${mesE.length===1?"mês":"meses"} com movimento</span></div>
      <div class="kpi"><small>Média por dia</small><b>${brl(diasE?somE(doAno)/diasE:0)}</b><span>em ${diasE} dias com entrada</span></div>
      <div class="kpi"><small>Valor médio recebido</small><b>${brl(ent.length?somE(doAno)/ent.length:0)}</b><span>${ent.length} recebimentos</span></div>
      <div class="kpi"><small>Maior entrada</small><b>${brl(maior?maior.valor:0)}</b><span>${maior?U.dataCurta(maior.data)+" · "+esc(maior.descricao):"—"}</span></div></div>
      <div class="cards fx-3"><div class="card"><h3>Entradas por dia da semana</h3>${barras(porSem.filter(x=>x[1]>0),brl)}</div>
      <div class="card"><h3>Clientes que mais pagaram</h3>${barras(topCli,brl)}</div>
      <div class="card"><h3>Saídas: quantas e quanto</h3><div class="resumo"><div><span>Lançamentos de saída</span><b>${sai.length}</b></div><div><span>Média por saída</span><b>${brl(sai.length?somS(doAno)/sai.length:0)}</b></div><div><span>Saídas sobre entradas</span><b>${somE(doAno)?Math.round(somS(doAno)/somE(doAno)*100)+"%":"—"}</b></div></div></div></div>`;
    csv=[["Indicador","Valor"],["Entradas no ano",nCSV(somE(doAno))],["Saídas no ano",nCSV(somS(doAno))],["Média por mês",nCSV(mesE.length?somE(doAno)/mesE.length:0)],["Média por dia com entrada",nCSV(diasE?somE(doAno)/diasE:0)],["Valor médio recebido",nCSV(ent.length?somE(doAno)/ent.length:0)],[],["Dia da semana","Entradas"]].concat(porSem.map(x=>[x[0],nCSV(x[1])]),[[],["Cliente","Pagou"]],topCli.map(x=>[x[0],nCSV(x[1])]));
  }
  if(fxAba==="demo"){
    const cats=(f)=>[...new Set(doAno.filter(f).map(m=>m.categoria))].sort();
    const val=(f,c,i)=>doAno.filter(m=>f(m)&&(c==null||m.categoria===c)&&(i==null||+m.data.slice(5,7)===i)).reduce((s,m)=>s+m.valor,0);
    const linha=(rot,f,c,cl)=>`<tr class="${cl||""}"><td>${esc(rot)}</td>${MES_L.map((n,i)=>{const v=val(f,c,i+1);return `<td class="num">${v?brl(v):'<span class="muted">—</span>'}</td>`;}).join("")}<td class="num"><b>${brl(val(f,c,null))}</b></td></tr>`;
    const res=`<tr class="fx-tot"><td>Resultado</td>${MES_L.map((n,i)=>{const v=val(ehEnt,null,i+1)-val(ehSai,null,i+1);return `<td class="num ${v>=0?"pos":"neg"}">${brl(v)}</td>`;}).join("")}<td class="num">${brl(somE(doAno)-somS(doAno))}</td></tr>`;
    corpo=`<div class="card scroll-x"><h3>Demonstrativo de ${fxAno} <span class="muted" style="font-weight:400;font-size:12.5px">o que entrou e saiu, por categoria e mês</span></h3><table class="t fx-dem"><thead><tr><th>Categoria</th>${MES_L.map(n=>`<th class="num">${n.slice(0,3)}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>
      <tr class="fx-grupo"><td colspan="14">Receitas</td></tr>${cats(ehEnt).map(c=>linha(c,ehEnt,c)).join("")}${linha("Total de receitas",ehEnt,null,"fx-sub")}
      <tr class="fx-grupo"><td colspan="14">Despesas</td></tr>${cats(ehSai).map(c=>linha(c,ehSai,c)).join("")}${linha("Total de despesas",ehSai,null,"fx-sub")}${res}</tbody></table></div>`;
    const lCSV=(rot,f,c)=>[rot].concat(MES_L.map((n,i)=>nCSV(val(f,c,i+1))),[nCSV(val(f,c,null))]);
    csv=[["Categoria"].concat(MES_L,["Total"]),["RECEITAS"]].concat(cats(ehEnt).map(c=>lCSV(c,ehEnt,c)),[lCSV("Total de receitas",ehEnt,null),["DESPESAS"]],cats(ehSai).map(c=>lCSV(c,ehSai,c)),[lCSV("Total de despesas",ehSai,null),["Resultado"].concat(MES_L.map((n,i)=>nCSV(val(ehEnt,null,i+1)-val(ehSai,null,i+1))),[nCSV(somE(doAno)-somS(doAno))])]);
  }
  let h=topo("Financeiro")+abasFin();
  h+=`<div class="fx-barra">${sub}<div class="fx-ctl">${selAno}${selMes}<button class="btn" id="btnFxExp" title="Baixa uma planilha que abre no Excel">⬇ Exportar (Excel)</button></div></div>`+corpo;
  $("#main").innerHTML=h; ligarAbasFin();
  $("#main").querySelectorAll("[data-fx]").forEach(b=>b.onclick=()=>{fxAba=b.dataset.fx;fxDia=null;if(fxAba==="diario"&&!fxMes)fxMes=null;fluxo();});
  $("#fxAno").onchange=e=>{fxAno=e.target.value;fxMes=null;fxDia=null;fluxo();};
  const fa=$("#fxAnt"); if(fa)fa.onclick=()=>{fxIncAnt=!fxIncAnt;fluxo();};
  const sm=$("#fxMes"); if(sm)sm.onchange=e=>{fxMes=+e.target.value;fxDia=null;fluxo();};
  $("#main").querySelectorAll("[data-fxd]").forEach(tr=>tr.onclick=()=>{fxDia=fxDia===tr.dataset.fxd?null:tr.dataset.fxd;fluxo();});
  $("#btnFxExp").onclick=()=>baixarCSV(nome,csv||[]);
}

/* ---------- A receber / A pagar (tabela ofi_contas, sql/ofi_019) ---------- */
let contas=null, contFiltro="aberto", contBusca="", contMostra=100;
/* período das abas A receber / A pagar (pelo vencimento; nas pagas, pela data do pagamento) */
let contPer="todo", contDe="", contAte="";
const MES_C=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
function fimMes(y,m){return new Date(y,m+1,0).getDate();}
function perIntervalo(){
  const hj=U.hoje(), y=+hj.slice(0,4), m=+hj.slice(5,7)-1, p2=n=>String(n).padStart(2,"0"), ym=(yy,mm)=>{const d=new Date(yy,mm,1);return [d.getFullYear(),d.getMonth()];};
  if(contPer==="hoje")return [hj,hj];
  if(contPer==="semana"){const dw=new Date(hj+"T12:00").getDay();const i=U.addDias(hj,-dw);return [i,U.addDias(i,6)];}
  if(contPer==="mes")return [`${y}-${p2(m+1)}-01`,`${y}-${p2(m+1)}-${fimMes(y,m)}`];
  if(contPer==="mes_passado"){const [a,b]=ym(y,m-1);return [`${a}-${p2(b+1)}-01`,`${a}-${p2(b+1)}-${fimMes(a,b)}`];}
  if(contPer==="prox_mes"){const [a,b]=ym(y,m+1);return [`${a}-${p2(b+1)}-01`,`${a}-${p2(b+1)}-${fimMes(a,b)}`];}
  if(contPer==="custom"&&contDe&&contAte)return contDe<=contAte?[contDe,contAte]:[contAte,contDe];
  return null;
}
const dataLonga=d=>`${+d.slice(8,10)} ${MES_C[+d.slice(5,7)-1]} ${d.slice(0,4)}`;
function rotuloPer(){const r=perIntervalo();if(!r)return "Todo o período";return r[0]===r[1]?dataLonga(r[0]):dataLonga(r[0])+" - "+dataLonga(r[1]);}
function filtroPeriodo(){
  const op=[["hoje","Hoje"],["semana","Esta semana"],["mes_passado","Mês passado"],["mes","Este mês"],["prox_mes","Próximo mês"],["todo","Todo o período"]];
  return `<div class="per-dd"><button type="button" class="btn per-btn" id="btnPer" aria-haspopup="true">${esc(rotuloPer())} <span class="seta">▾</span></button>
    <div class="per-menu" id="perMenu" hidden>${op.map(([k,t])=>`<button type="button" data-per="${k}" class="${contPer===k?"on":""}">${t}</button>`).join("")}
      <button type="button" data-per="custom" class="${contPer==="custom"?"on":""}">Escolha o período</button>
      <div class="per-custom" id="perCustom" ${contPer==="custom"?"":"hidden"}><label>De</label><input type="date" id="perDe" value="${esc(contDe)}"><label>Até</label><input type="date" id="perAte" value="${esc(contAte)}"><button type="button" class="btn prim mini" id="perOk">Aplicar</button></div></div></div>`;
}
function ligarPeriodo(){
  const b=$("#btnPer"), mnu=$("#perMenu"); if(!b)return;
  const fora=e=>{if(!e.target.closest(".per-dd")){mnu.hidden=true;document.removeEventListener("click",fora,true);}};
  b.onclick=()=>{mnu.hidden=!mnu.hidden; if(!mnu.hidden)document.addEventListener("click",fora,true);};
  mnu.querySelectorAll("[data-per]").forEach(x=>x.onclick=()=>{const k=x.dataset.per;
    if(k==="custom"){$("#perCustom").hidden=false;const hj=U.hoje();if(!$("#perDe").value)$("#perDe").value=hj;if(!$("#perAte").value)$("#perAte").value=U.addDias(hj,30);return;}
    contPer=k;contMostra=100;document.removeEventListener("click",fora,true);financeiro();});
  $("#perOk").onclick=()=>{const de=$("#perDe").value, ate=$("#perAte").value; if(!de||!ate){toast("Escolha as duas datas.");return;}
    contPer="custom";contDe=de;contAte=ate;contMostra=100;document.removeEventListener("click",fora,true);financeiro();};
}
async function carregarContas(){
  const {data,error}=await sb.from("ofi_contas").select("*").eq("barbearia_id",L().id).order("vencimento").limit(5000);
  contas=error?{erro:true}:(data||[]).map(c=>Object.assign(c,{valor:+c.valor}));
  if(view==="financeiro"&&(fAba==="receber"||fAba==="pagar"||(fAba==="fluxo"&&fxAba==="resumo"))&&!$("#modal")&&!digitando())financeiro();
  if((view==="caixa"||view==="inicio")&&!$("#modal")&&!digitando())render();
  impAtualizar();
}
OF.on("recarregou",()=>{if(Array.isArray(contas))carregarContas();});
function sitConta(c){const hj=U.hoje();return c.pago_em?"paga":c.vencimento<hj?"vencida":c.vencimento===hj?"hoje":"aberta";}
const SIT_C={paga:["Paga","ok"],vencida:["Vencida","bad"],hoje:["Vence hoje","warn"],aberta:["Em aberto",""]};
function telaContas(tipo){
  if(contas===null){contas="carregando";carregarContas();}
  const rec=tipo==="receber", hj=U.hoje(), sete=U.addDias(hj,7), trinta=U.addDias(hj,30), mesI=hj.slice(0,7);
  const novo=`<button class="btn prim" id="btnNovaConta">+ Conta a ${rec?"receber":"pagar"}</button>`;
  let h=topo("Financeiro")+abasFin();
  if(contas==="carregando"){$("#main").innerHTML=h+`<div class="card"><p class="muted" style="margin:0">Carregando…</p></div>`;ligarAbasFin();return;}
  if(contas&&contas.erro){$("#main").innerHTML=h+`<div class="card"><p class="muted" style="margin:0">Não deu para abrir as contas agora. Recarregue a página.</p></div>`;ligarAbasFin();return;}
  const per=perIntervalo(), noPer=d=>!per||(!!d&&d>=per[0]&&d<=per[1]);
  if(per&&contFiltro==="30")contFiltro="avencer"; if(!per&&contFiltro==="avencer")contFiltro="30";
  // no período: em aberto e vencidas pelo vencimento; recebidas/pagas pela data do pagamento
  const todas=contas.filter(c=>c.tipo===tipo&&(c.pago_em?noPer(String(c.pago_em).slice(0,10)):noPer(c.vencimento))), ab=todas.filter(c=>!c.pago_em);
  const venc=ab.filter(c=>c.vencimento<hj), prox=per?ab.filter(c=>c.vencimento>=hj):ab.filter(c=>c.vencimento>=hj&&c.vencimento<=sete), pagasMes=per?todas.filter(c=>c.pago_em):todas.filter(c=>c.pago_em&&c.pago_em.slice(0,7)===mesI);
  const soma=l=>l.reduce((s,c)=>s+c.valor,0), q=normDesc(contBusca);
  const fil=todas.filter(c=>{const s=sitConta(c);
    if(q&&!normDesc([c.descricao,c.entidade,c.categoria].join(" ")).includes(q))return false;
    return contFiltro==="todas"||(contFiltro==="aberto"&&!c.pago_em)||(contFiltro==="vencidas"&&s==="vencida")||(contFiltro==="30"&&!c.pago_em&&c.vencimento>=hj&&c.vencimento<=trinta)||(contFiltro==="avencer"&&!c.pago_em&&c.vencimento>=hj)||(contFiltro==="pagas"&&!!c.pago_em);})
    .sort((a,b)=>contFiltro==="pagas"?(b.pago_em||"").localeCompare(a.pago_em||""):a.vencimento.localeCompare(b.vencimento));
  const ch=(k,t,n)=>`<button class="chip ${contFiltro===k?"on":""}" data-cfil="${k}">${t}${n!=null?` <span class="n">${n}</span>`:""}</button>`;
  h=topo("Financeiro",filtroPeriodo()+`<input class="busca" id="inCBusca" placeholder="Buscar ${rec?"cliente":"fornecedor"} ou descrição" value="${esc(contBusca)}">`+novo)+abasFin();
  h+=`<div class="kpis"><button type="button" class="kpi kpi-click ${contFiltro==="vencidas"?"on":""}" data-cfil="vencidas"><small>${rec?"Vencido, sem receber":"Vencido, sem pagar"}</small><b class="${venc.length?"neg":""}">${brl(soma(venc))}</b><span>${venc.length} parcela(s)</span></button>
    <button type="button" class="kpi kpi-click ${contFiltro==="30"||contFiltro==="avencer"?"on":""}" data-cfil="${per?"avencer":"30"}"><small>${per?"A vencer no período":"Vence nos próximos 7 dias"}</small><b>${brl(soma(prox))}</b><span>${prox.length} parcela(s)</span></button>
    <button type="button" class="kpi kpi-click ${contFiltro==="aberto"?"on":""}" data-cfil="aberto"><small>Total em aberto</small><b>${brl(soma(ab))}</b><span>${ab.length} parcela(s)</span></button>
    <button type="button" class="kpi kpi-click ${contFiltro==="pagas"?"on":""}" data-cfil="pagas"><small>${rec?"Recebido":"Pago"} ${per?"no período":"neste mês"}</small><b class="pos">${brl(soma(pagasMes))}</b><span>${pagasMes.length} parcela(s)</span></button></div>`;
  h+=`<div class="pfiltros">${ch("aberto","Em aberto",ab.length)}${ch("vencidas","Vencidas",venc.length)}${per?ch("avencer","A vencer",ab.filter(c=>c.vencimento>=hj).length):ch("30","Próximos 30 dias",ab.filter(c=>c.vencimento>=hj&&c.vencimento<=trinta).length)}${ch("pagas",rec?"Recebidas":"Pagas",todas.length-ab.length)}${ch("todas","Todas",todas.length)}</div>`;
  h+=`<div class="card scroll-x"><table class="t pilha tcontas"><thead><tr><th>Vencimento</th><th>Descrição</th><th>${rec?"Cliente":"Fornecedor"}</th><th>Forma</th><th class="num">Valor</th><th>Situação</th><th></th></tr></thead><tbody>
    ${fil.slice(0,contMostra).map(c=>{const s=sitConta(c),[st,cl]=SIT_C[s];return `<tr class="click" data-conta="${c.id}"><td><b>${U.dataCurta(c.vencimento)}</b><span class="muted">/${c.vencimento.slice(2,4)}</span></td><td>${esc(c.descricao)}${c.categoria?`<div class="muted" style="font-size:12px">${esc(c.categoria)}</div>`:""}</td><td>${esc(c.entidade||"")}</td><td class="muted">${FORMAS[c.forma]||esc(c.forma||"")}</td>
      <td class="num"><b>${brl(c.valor)}</b></td><td><span class="cst ${cl}">${st}${c.pago_em?" "+U.dataCurta(c.pago_em):""}</span></td><td class="num">${c.pago_em?"":`<button class="btn mini ok" data-baixa="${c.id}">${rec?"Receber":"Pagar"}</button>`}</td></tr>`;}).join("")
      ||`<tr><td colspan="7" class="muted">${todas.length||per?"Nada com esse filtro"+(per?" neste período":"")+".":rec?"Nenhuma conta a receber ainda. Use “+ Conta a receber”.":"Nenhuma conta a pagar ainda. Use “+ Conta a pagar”."}</td></tr>`}</tbody></table>
    ${fil.length>contMostra?`<button class="btn mini" id="btnCMais" style="margin-top:10px">Mostrar mais (${fil.length-contMostra} restantes)</button>`:""}</div>`;
  if(rec){const r=aReceber();if(r.length)h+=`<div class="card" style="margin-top:16px"><h3>Parcelas das OS combinadas no balcão (${brl(r.reduce((s,o)=>s+saldo(o),0))})</h3>${aReceberAgrupado(r)}</div>`;}
  $("#main").innerHTML=h; ligarAbasFin(); ligarAcoes($("#main")); ligarPeriodo();
  const ib=$("#inCBusca"); ib.oninput=()=>{contBusca=ib.value;contMostra=100;const pos=ib.selectionStart;financeiro();const n=$("#inCBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#main").querySelectorAll("[data-cfil]").forEach(b=>b.onclick=()=>{contFiltro=b.dataset.cfil;contMostra=100;financeiro();});
  $("#main").querySelectorAll("[data-conta]").forEach(tr=>tr.onclick=e=>{if(e.target.closest("[data-baixa]"))return;modalConta(tipo,contas.find(c=>c.id===tr.dataset.conta));});
  $("#main").querySelectorAll("[data-baixa]").forEach(b=>b.onclick=()=>modalBaixa(contas.find(c=>c.id===b.dataset.baixa)));
  $("#btnNovaConta").onclick=()=>modalConta(tipo,null);
  const bm=$("#btnCMais"); if(bm)bm.onclick=()=>{contMostra+=200;financeiro();};
}
function modalConta(tipo,c){
  const rec=tipo==="receber", cats=rec?CAT_ENTRADA:CAT_SAIDA;
  modal(`<h2>${c?"Conta a "+(rec?"receber":"pagar"):"Nova conta a "+(rec?"receber":"pagar")}</h2><div class="campos">
    <div><label>Descrição</label><input id="cDesc" maxlength="300" value="${esc(c?c.descricao:"")}" placeholder="${rec?"Ex.: OS 320, parcela 2/4":"Ex.: Boleto do fornecedor"}"></div>
    <div><label>${rec?"Cliente":"Fornecedor"}</label><input id="cEnt" maxlength="150" value="${esc(c?c.entidade:"")}"></div>
    <div class="grid2"><div><label>Valor</label><input id="cVal" inputmode="decimal" value="${c?String(c.valor.toFixed(2)).replace(".",","):""}"></div><div><label>Vencimento</label><input id="cVenc" type="date" value="${c?c.vencimento:U.hoje()}"></div></div>
    <div class="grid2"><div><label>Forma</label><select id="cForma"><option value="">—</option>${Object.keys(FORMAS).map(f=>`<option value="${f}" ${c&&c.forma===f?"selected":""}>${FORMAS[f]}</option>`).join("")}</select></div>
      <div><label>Categoria</label><input id="cCat" list="cCats" maxlength="80" value="${esc(c?c.categoria:"")}"><datalist id="cCats">${cats.map(x=>`<option>${x}</option>`).join("")}</datalist></div></div>
    <div><label>Observação</label><input id="cObs" maxlength="500" value="${esc(c?c.obs:"")}"></div>
    ${c&&c.pago_em?`<p class="muted" style="margin:0">${rec?"Recebida":"Paga"} em ${U.dataCurta(c.pago_em)}/${c.pago_em.slice(0,4)}${c.movimento_id?", lançada no caixa":""}.</p>`:""}</div>
    <div class="fim">${c&&ehDono()?`<button class="btn ghost" id="cDel" style="margin-right:auto">Apagar</button>`:""}${c&&c.pago_em?`<button class="btn ghost" id="cDesf">Desfazer ${rec?"recebimento":"pagamento"}</button>`:""}<button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="cOk">Salvar</button></div>`,()=>{
    $("#cOk").onclick=async()=>{const v=dinheiro($("#cVal").value), d=$("#cDesc").value.trim(), venc=$("#cVenc").value;
      if(!d){toast("Escreva uma descrição.");return;} if(!(v>0)){toast("Valor inválido.");return;} if(!venc){toast("Escolha o vencimento.");return;}
      const row={descricao:d,entidade:$("#cEnt").value.trim(),valor:v,vencimento:venc,forma:$("#cForma").value,categoria:$("#cCat").value.trim(),obs:$("#cObs").value.trim()};
      const r=await tentar(async()=>{const qy=c?sb.from("ofi_contas").update(row).eq("id",c.id):sb.from("ofi_contas").insert(Object.assign({barbearia_id:L().id,tipo},row));const {error}=await qy;if(error)throw error;return true;},c?"Conta salva.":"Conta criada.");
      if(r){fecharModal();await carregarContas();render();}};
    const del=$("#cDel"); if(del)del.onclick=async()=>{if(!confirm("Apagar esta conta?"+(c.movimento_id?" O lançamento no caixa continua.":"")))return;
      const r=await tentar(async()=>{const {error}=await sb.from("ofi_contas").delete().eq("id",c.id);if(error)throw error;return true;},"Conta apagada.");if(r){fecharModal();await carregarContas();render();}};
    const ds=$("#cDesf"); if(ds)ds.onclick=async()=>{if(!confirm(c.movimento_id?"Desfazer? O lançamento desta conta sai do caixa.":"Desfazer?"))return;
      const r=await tentar(async()=>{if(c.movimento_id&&OF.D.movimentos.some(m=>m.id===c.movimento_id))await OF.delMovimento(c.movimento_id);const {error}=await sb.from("ofi_contas").update({pago_em:null,movimento_id:null}).eq("id",c.id);if(error)throw error;return true;},"Desfeito.");
      if(r){fecharModal();await carregarContas();render();}};
  });
}
function modalBaixa(c){
  const rec=c.tipo==="receber";
  modal(`<h2>${rec?"Receber":"Pagar"} ${brl(c.valor)}</h2><p class="muted" style="margin:-4px 0 12px">${esc(c.descricao)}${c.entidade?" · "+esc(c.entidade):""} · venc. ${U.dataCurta(c.vencimento)}</p><div class="campos">
    <div class="grid2"><div><label>Data</label><input id="bData" type="date" value="${U.hoje()}" max="${U.hoje()}"></div><div><label>Forma</label><select id="bForma">${Object.keys(FORMAS).map(f=>`<option value="${f}" ${(c.forma||"pix")===f?"selected":""}>${FORMAS[f]}</option>`).join("")}</select></div></div></div>
    <p class="muted" style="font-size:12.5px;margin:4px 0 0">Vai para o caixa como ${rec?"entrada":"saída"} nessa data.</p>
    <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn ok" id="bOk">${rec?"Confirmar recebimento":"Confirmar pagamento"}</button></div>`,()=>{
    $("#bOk").onclick=async()=>{const data=$("#bData").value||U.hoje();
      const r=await tentar(async()=>{const mv=await OF.addMovimento({manual:true,data,hora:U.hhmm(U.agoraMin()),tipo:rec?"entrada":"saida",categoria:c.categoria||(rec?"Outros":"Outros"),descricao:c.descricao,cliente:c.entidade,valor:c.valor,forma:$("#bForma").value,interno:false});
        const {error}=await sb.from("ofi_contas").update({pago_em:data,movimento_id:mv.id}).eq("id",c.id);if(error)throw error;return true;},"");
      if(r){fecharModal();await carregarContas();render();if(window.EFA)EFA.feito(rec?"Recebido":"Pago",brl(c.valor));else toast(rec?"Recebido.":"Pago.");}};
  });
}
function noPeriodo(d){const h=U.hoje();if(periodo==="ano")return d.slice(0,4)===h.slice(0,4)&&d<=h;if(periodo==="hoje")return d===h;if(periodo==="7")return d>U.addDias(h,-7)&&d<=h;if(periodo==="mes")return d.slice(0,7)===h.slice(0,7)&&d<=h;if(periodo==="mesant"){const a=U.addDias(h.slice(0,8)+"01",-1);return d.slice(0,7)===a.slice(0,7);}return d>U.addDias(h,-90)&&d<=h;}
function financeiro(){
  if(fAba==="fluxo")return fluxo();
  if(fAba==="receber"||fAba==="pagar")return telaContas(fAba);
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
  let h=topo("Financeiro",seg+`<button class="btn" id="btnCSV">Exportar planilha</button>`)+abasFin();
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
  ligarAbasFin();
  $("#main").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{periodo=b.dataset.p;financeiro();});
  $("#btnCSV").onclick=()=>{
    const q=v=>{let s=String(v==null?"":v);if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const linhas=[["Data","Hora","Tipo","Categoria","Descrição","Cliente","Forma","Valor"].join(";")].concat(ms.map(m=>[m.data,m.hora,m.tipo,m.categoria,m.descricao,m.cliente,FORMAS[m.forma]||m.forma,(m.tipo==="saida"?-m.valor:m.valor).toFixed(2).replace(".",",")].map(q).join(";")));
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+linhas.join("\n")],{type:"text/csv"}));a.download="financeiro-"+L().slug+"-"+periodo+".csv";document.body.appendChild(a);a.click();a.remove();
  };
}

/* =========================================================
   RELATÓRIOS DO DONO (item 6): ticket médio, aprovação, o que mais vende,
   faturamento por mecânico, tempo em cada etapa, satisfação e garantia
   ========================================================= */
const diaDe=t=>t?U.iso(new Date(t)):"";
function fmtDur(ms){const h=ms/36e5;return h<1?Math.max(1,Math.round(ms/6e4))+" min":h<24?h.toFixed(h<10?1:0).replace(".",",")+" h":(h/24).toFixed(1).replace(".",",")+" dias";}
/* cada linha de lista: [nome, valor, legenda, chave do detalhe]. Mostra até REL_MAX e o resto em "Ver todos" */
const REL_MAX=5; let relDet={};
function relLinha(n,v,sub,k,fmt,mx,extra){return `<button type="button" class="br br-click${extra||""}" data-rel="${esc(k)}" title="Ver as OS de ${esc(n)}"><span class="nm">${esc(n)}</span><span class="bar">${mx?`<i style="width:${Math.max(2,v/mx*100)}%"></i>`:""}</span><b>${fmt(v)}</b>${sub?`<small class="muted">${sub}</small>`:""}</button>`;}
function barras(lista,fmt){const mx=Math.max(1,...lista.map(x=>x[1]));
  return lista.length?`<div class="barras">${lista.map(([n,v,sub])=>`<div class="br"><span class="nm">${esc(n)}</span><span class="bar"><i style="width:${Math.max(2,v/mx*100)}%"></i></span><b>${fmt(v)}</b>${sub?`<small class="muted">${sub}</small>`:""}</div>`).join("")}</div>`:'<p class="muted" style="margin:0">Nada no período.</p>';}
function relBarras(lista,fmt,vazio){const mx=Math.max(1,...lista.map(x=>x[1]));
  if(!lista.length)return `<p class="muted rel-vazio">${vazio||"Nada no período."}</p>`;
  return `<div class="barras">${lista.slice(0,REL_MAX).map(([n,v,sub,k])=>relLinha(n,v,sub,k,fmt,mx)).join("")}</div>${lista.length>REL_MAX?`<button type="button" class="btn mini ghost rel-todos" data-reltodos="${esc(lista[0][3].split(":")[0])}">Ver todos (${lista.length})</button>`:""}`;}
// detalhe: lista de OS com o valor que conta naquele quadro; tocar abre a OS
function relModal(k){const d=relDet[k];if(!d)return;
  const ls=d.os.slice().sort((a,b)=>(b.v||0)-(a.v||0));
  const tot=ls.reduce((s,x)=>s+(x.v||0),0);
  modal(`<h2>${esc(d.t)}</h2>${d.s?`<p class="muted rel-ms">${d.s}</p>`:""}
    <div class="rel-res"><span>${ls.length} OS</span>${d.semValor?"":`<b>${brl(tot)}</b>`}</div>
    <div class="rel-os">${ls.map(x=>{const o=x.o;return `<button type="button" class="rel-o" data-relos="${o.id}"><span class="a"><span><b>OS ${o.numero}</b> · ${esc(o.placa||"sem placa")} · ${esc(o.veiculo_desc||"Veículo")}</span><span class="muted">${esc(o.cliente_nome||"Cliente sem nome")}${x.q?" · "+esc(x.q):""}</span>${x.d?`<span class="muted rel-d">${esc(x.d)}</span>`:""}</span><b class="v">${x.txt!=null?esc(x.txt):brl(x.v||0)}</b></button>`;}).join("")||'<p class="muted">Nenhuma OS.</p>'}</div>
    <div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`,
    ()=>{const m=$("#modal");m.querySelector(".modal").classList.add("larga");
      m.querySelectorAll("[data-relos]").forEach(b=>b.onclick=()=>{fecharModal();abrirOS(b.dataset.relos);});});}
function relTodos(g){const ks=Object.keys(relDet).filter(k=>k.startsWith(g+":"));const d0=relDet[g+":*"];
  modal(`<h2>${esc(d0?d0.t:"Todos")}</h2><div class="barras">${ks.filter(k=>!k.endsWith(":*")).map(k=>{const d=relDet[k];return relLinha(d.t,d.v,d.sub,k,d.fmt||brl,d.mx);}).join("")}</div><div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`,
    ()=>{const m=$("#modal");m.querySelector(".modal").classList.add("larga");m.querySelectorAll("[data-rel]").forEach(b=>b.onclick=()=>relModal(b.dataset.rel));});}
const SEM_DESC=/^servi[çc]os? da os n[ºo°]?\s*\d+/i;
function relatorios(){
  const seg=`<div class="seg">${[["7","7 dias"],["mes","Este mês"],["mesant","Mês passado"],["90","90 dias"],["ano","Este ano"]].map(([k,v])=>`<button data-p="${k}" class="${periodo===k?"on":""}">${v}</button>`).join("")}</div>`;
  if(!ehDono()){$("#main").innerHTML=topo("Relatórios")+`<div class="card"><p class="muted" style="margin:0">Os relatórios ficam com o dono da oficina.</p></div>`;return;}
  if(periodo==="hoje")periodo="mes";
  relDet={};
  const os=OF.D.os, ents=os.filter(o=>o.status==="entregue"&&o.entregue_em&&noPeriodo(diaDe(o.entregue_em)));
  const fat=ents.reduce((s,o)=>s+o.total,0), ticket=ents.length?fat/ents.length:0;
  const quando=(t,pre)=>t?(pre||"")+U.dataCurta(diaDe(t)):"";
  relDet["k:ticket"]={t:"Carros entregues no período",s:"O ticket médio é o total destas OS dividido pela quantidade.",os:ents.map(o=>({o,v:o.total,d:quando(o.entregue_em,"Entregue ")}))};
  // aprovação: orçamentos respondidos no período
  const resp=os.filter(o=>o.respondido_em&&noPeriodo(diaDe(o.respondido_em))&&o.status!=="cancelada");
  const recInteiro=resp.filter(o=>o.status==="recusada"), aprov=resp.filter(o=>o.status!=="recusada");
  const valRecDe=o=>OF.recusadosDe(o).reduce((t,i)=>t+(+i.qtd||1)*(+i.valor||0),0);
  const valRec=resp.reduce((s,o)=>s+valRecDe(o),0);
  const valAprov=aprov.reduce((s,o)=>s+o.total,0);
  const taxa=resp.length?aprov.length/resp.length:null;
  const respD=o=>quando(o.respondido_em,"Respondido ");
  relDet["k:aprov"]={t:"Orçamentos respondidos",os:resp.map(o=>({o,v:o.total,q:o.status==="recusada"?"recusou":"aprovou",d:respD(o)}))};
  relDet["a:aprov"]={t:"Aprovados (total ou em parte)",os:aprov.map(o=>({o,v:o.total,d:respD(o)}))};
  relDet["a:rec"]={t:"Recusados inteiros",s:"Estes orçamentos ficam em “Serviços recusados” para você oferecer de novo.",os:recInteiro.map(o=>({o,v:valRecDe(o)||o.total,d:respD(o)}))};
  relDet["a:val"]={t:"Valor que o cliente recusou",s:"Itens recusados em cada OS, inteiros ou em parte.",os:resp.filter(o=>valRecDe(o)>0).map(o=>({o,v:valRecDe(o),q:OF.recusadosDe(o).map(i=>i.descricao).join(", ").slice(0,80),d:respD(o)}))};
  // o que mais vende (itens aprovados das OS entregues); o que não tem descrição do serviço vira uma linha só
  const soma={servico:{},peca:{}};
  ents.forEach(o=>o.itens.forEach((i,k)=>{if((o.itens_recusados||[]).includes(chaveItem(i,k)))return;const tp=i.tipo==="peca"?"peca":"servico",g=soma[tp];let n=String(i.descricao||"Item").trim();
    if(tp==="servico"&&SEM_DESC.test(n))n="Serviços sem descrição";const c=normDesc(n),v=(+i.qtd||1)*(+i.valor||0),q=+i.qtd||1;
    g[c]=g[c]||{n,v:0,q:0,os:[]};g[c].v+=v;g[c].q+=q;const ja=g[c].os.find(x=>x.o===o);if(ja){ja.v+=v;}else g[c].os.push({o,v,d:quando(o.entregue_em,"Entregue ")});}));
  const qtd=q=>(q%1?q.toFixed(1).replace(".",","):q)+"×";
  const top=(g,p)=>Object.values(g).sort((a,b)=>b.v-a.v).map((x,i)=>{const k=p+":"+i,sd=x.n==="Serviços sem descrição";
    relDet[k]={t:x.n,s:sd?"OS em que o serviço ficou com um nome geral, sem dizer o que foi feito. Abra a OS para ver ou detalhar.":"",os:x.os,v:x.v,sub:sd?x.os.length+" OS":qtd(x.q)};
    return [x.n,x.v,sd?x.os.length+" OS":qtd(x.q),k];});
  const lServ=top(soma.servico,"s"), lPeca=top(soma.peca,"p");
  const mxS=Math.max(1,...lServ.map(x=>x[1])), mxP=Math.max(1,...lPeca.map(x=>x[1]));
  lServ.forEach(x=>relDet[x[3]].mx=mxS); lPeca.forEach(x=>relDet[x[3]].mx=mxP);
  relDet["s:*"]={t:"Serviços que mais vendem"}; relDet["p:*"]={t:"Peças que mais vendem"};
  // por mecânico
  const maoDe=o=>o.total_servicos-Math.min(o.desconto,o.total_servicos);
  const mec={}; ents.forEach(o=>{const n=String(o.mecanico||"").trim()||"Sem mecânico";mec[n]=mec[n]||{v:0,os:[]};mec[n].v+=maoDe(o);mec[n].os.push({o,v:maoDe(o),d:quando(o.entregue_em,"Entregue ")});});
  const lMec=Object.entries(mec).sort((a,b)=>b[1].v-a[1].v).map(([n,x],i)=>{const k="m:"+i;relDet[k]={t:n==="Sem mecânico"?"OS sem mecânico":"Mão de obra de "+n,s:n==="Sem mecânico"?"OS entregues sem mecânico escolhido. Abra a OS para dizer quem fez.":"",os:x.os,v:x.v,sub:x.os.length+" OS"};return [n,x.v,x.os.length+" OS",k];});
  const mxM=Math.max(1,...lMec.map(x=>x[1])); lMec.forEach(x=>relDet[x[3]].mx=mxM); relDet["m:*"]={t:"Mão de obra por mecânico"};
  // tempo em cada etapa (média das OS entregues no período)
  const med=(a,b)=>{const l=ents.filter(o=>o[a]&&o[b]&&Date.parse(o[b])>=Date.parse(o[a]));return l.length?[l.reduce((s,o)=>s+Date.parse(o[b])-Date.parse(o[a]),0)/l.length,l]:null;};
  const etapas=[["Abrir até mandar o orçamento","criado_em","enviado_em"],["Cliente responder","enviado_em","respondido_em"],["Serviço (aprovado até pronto)","respondido_em","pronto_em"],["Cliente buscar o carro","pronto_em","entregue_em"],["Total (abrir até entregar)","criado_em","entregue_em"]]
    .map(([n,a,b],i)=>{const m=med(a,b);if(!m)return null;relDet["e:"+i]={t:n,s:"Tempo de cada OS entregue no período. A média é "+fmtDur(m[0])+".",semValor:true,os:m[1].map(o=>{const ms=Date.parse(o[b])-Date.parse(o[a]);return {o,v:ms,txt:fmtDur(ms)};})};return [n,m[0],m[1].length,i];}).filter(Boolean);
  const mxE=Math.max(1,...etapas.filter(x=>x[3]<4).map(x=>x[1]));
  // satisfação e garantia
  const avs=OF.D.avaliacoes.filter(a=>noPeriodo(diaDe(a.criado_em)));
  const nota=avs.length?avs.reduce((s,a)=>s+a.nota,0)/avs.length:null, cinco=avs.filter(a=>a.nota===5).length;
  relDet["k:nota"]={t:"Avaliações no período",semValor:true,os:avs.map(a=>({a,o:os.find(x=>x.id===a.os_id)})).filter(x=>x.o).map(x=>({o:x.o,v:x.a.nota,txt:estrelas(x.a.nota),q:x.a.comentario?"“"+x.a.comentario.slice(0,100)+"”":"",d:quando(x.a.criado_em,"Avaliou ")}))};
  const retornos=os.filter(o=>o.garantia_de&&noPeriodo(diaDe(o.criado_em)));
  relDet["k:gar"]={t:"Retornos de garantia",s:"OS abertas como garantia de um serviço anterior.",os:retornos.map(o=>{const ant=os.find(x=>x.id===o.garantia_de);return {o,v:o.total,q:ant?"garantia da OS "+ant.numero:"",d:quando(o.criado_em,"Aberta ")};})};
  const kpi=(k,t,b,s,cl)=>`<button type="button" class="kpi kpi-click rel-k" data-rel="${k}" title="Ver as OS"><small>${t}</small><b class="${cl||""}">${b}</b><span>${s}</span></button>`;
  const linhaRes=(k,t,b,cl)=>`<button type="button" class="rel-r" data-rel="${k}"><span>${t}</span><b class="${cl||""}">${b}</b></button>`;
  let h=topo("Relatórios",seg);
  h+=`<div class="kpis">${kpi("k:ticket","Ticket médio",brl(ticket),`${ents.length} carros entregues · ${brl(fat)}`)}
    ${kpi("k:aprov","Orçamentos aprovados",taxa==null?"—":Math.round(taxa*100)+"%",`${aprov.length} de ${resp.length} respondidos`)}
    ${kpi("k:nota","Nota dos clientes",nota==null?"—":nota.toFixed(1).replace(".",",")+" ★",`${avs.length} avaliações${avs.length?" · "+Math.round(cinco/avs.length*100)+"% deram 5":""}`)}
    ${kpi("k:gar","Retornos de garantia",retornos.length,ents.length?(retornos.length/ents.length*100).toFixed(1).replace(".",",")+"% das entregas":"no período",retornos.length?"neg":"")}</div>
  <div class="cards rel">
  <div class="card"><h3>Aprovação de orçamento</h3><div class="resumo rel-res3">${linhaRes("a:aprov","Aprovados (total ou em parte)",aprov.length+" · "+brl(valAprov),"pos")}${linhaRes("a:rec","Recusados inteiros",recInteiro.length,"neg")}${linhaRes("a:val","Valor que o cliente recusou",brl(valRec))}</div>
    <p class="muted rel-nota">O que foi recusado fica em “Serviços recusados” para você oferecer de novo.</p></div>
  <div class="card"><h3>Tempo em cada etapa</h3>${etapas.length?`<div class="barras">${etapas.map(([n,ms,q,i])=>relLinha(n,ms,q+" OS","e:"+i,fmtDur,i<4?mxE:0,i===4?" tot":"")).join("")}</div>`:'<p class="muted rel-vazio">Aparece quando houver OS entregues no período.</p>'}</div>
  <div class="card"><h3>Serviços que mais vendem</h3>${relBarras(lServ,brl)}</div>
  <div class="card"><h3>Peças que mais vendem</h3>${relBarras(lPeca,brl)}</div>
  <div class="card"><h3>Mão de obra por mecânico</h3>${relBarras(lMec,brl)}<p class="muted rel-nota">Soma dos serviços das OS entregues, sem as peças, já com o desconto.</p></div>
  <div class="card"><h3>Últimas avaliações</h3>${avs.length?`<div class="hist">${avs.slice().sort((a,b)=>b.criado_em.localeCompare(a.criado_em)).slice(0,REL_MAX).map(a=>{const o=os.find(x=>x.id===a.os_id);return `<div class="h" ${o?`data-abre="${o.id}" role="button" tabindex="0"`:""}><span class="${a.nota<=3?"neg":"pos"}">${estrelas(a.nota)}</span> ${o?"OS #"+o.numero+" · "+esc(o.cliente_nome||""):""}${a.comentario?`<div class="muted" style="width:100%;font-size:12.5px">“${esc(a.comentario.slice(0,140))}”</div>`:""}</div>`;}).join("")}</div>${avs.length>REL_MAX?`<button type="button" class="btn mini ghost rel-todos" data-rel="k:nota">Ver todas (${avs.length})</button>`:""}`:'<p class="muted rel-vazio">Nenhuma avaliação no período.</p>'}</div></div>
  <p class="muted rel-dica">Toque em um número ou em uma linha para ver as OS que entram nele.</p>`;
  $("#main").innerHTML=h;
  ligarAcoes($("#main"));
  $("#main").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{periodo=b.dataset.p;relatorios();});
  $("#main").querySelectorAll("[data-rel]").forEach(b=>b.onclick=()=>relModal(b.dataset.rel));
  $("#main").querySelectorAll("[data-reltodos]").forEach(b=>b.onclick=()=>relTodos(b.dataset.reltodos));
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
    ${u.configurada?"":`<div class="alerta" style="margin-top:10px">A emissão ainda não foi ligada para esta oficina. A Fenrir Digital faz isso junto com o certificado digital.</div>`}</div>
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
/* =========================================================
   PEÇAS E FORNECEDORES
   peças: barbearias.produtos (o mesmo catálogo da OS), com código, custo, estoque e fornecedor
   fornecedores: tabela ofi_fornecedores (sql/015)
   ========================================================= */
const PECAS_PAG=12; // 12 fecha linhas inteiras com 2, 3 ou 4 cartões por linha
let pAba="pecas", pBusca="", pFiltro="todas", pPag=1, fBusca="", forn=null;
async function carregarForn(){
  const {data,error}=await sb.from("ofi_fornecedores").select("*").eq("barbearia_id",L().id).order("nome").limit(2000);
  forn=error?{erro:true}:(data||[]);
  if(view==="pecas"&&!$("#modal")&&!digitando())pecas();
}
OF.on("recarregou",()=>{if(view==="pecas"&&Array.isArray(forn))carregarForn();else forn=null;});
const fornLista=()=>Array.isArray(forn)?forn:[];
const fmtNum=v=>(+v||0).toLocaleString("pt-BR",{maximumFractionDigits:3});
const sit=p=>({neg:p.estoque!=null&&+p.estoque<0,zero:!(+p.preco>0),abaixo:+p.custo>0&&+p.preco>0&&+p.preco<+p.custo,rep:!!p.revisar});
function cardPeca(p,i,fn){
  const s=sit(p), e=p.estoque!=null?+p.estoque:null, f=fn.get(p.fornecedor_id);
  return `<button type="button" class="fa-pc" data-peca="${i}">${p.foto?`<img src="${esc(p.foto)}" alt="" loading="lazy">`:""}<b title="${esc(p.nome)}">${esc(p.nome)}</b>
    <small class="fa-cod">${esc([p.codigo?"Cód. "+p.codigo:"",f||""].filter(Boolean).join(", "))}</small>
    ${e!=null?`<span class="fa-esto${e<=0?" zero":e<3?" pouco":""}" aria-hidden="true">${[0,1,2,3,4,5].map(n=>`<i class="${n<e?"f":""}"></i>`).join("")}</span>`:""}
    <span class="vl"><strong class="${s.zero||s.abaixo?"neg":""}">${+p.preco>0?brl(+p.preco):"Sem preço"}</strong>${p.custo!=null?`<small>custo ${brl(+p.custo)}</small>`:""}</span>
    <small class="${e!=null&&e<=0?"neg":""}">${e==null?"estoque não informado":e<0?"estoque negativo ("+fmtNum(e)+")":e===0?"sem estoque":fmtNum(e)+" em estoque"}</small>${s.abaixo?`<small class="neg">venda abaixo do custo</small>`:""}${s.rep?`<span class="chip" title="${esc(p.revisar)}">pode ser repetida</span>`:""}</button>`;
}
// números das páginas embaixo dos cartões e uma lista para pular direto para qualquer uma
function pagPecas(total,pag,paginas,ini){
  if(!total)return "";
  const cont=`<span class="muted pag-cont">${ini+1} a ${Math.min(ini+PECAS_PAG,total)} de ${total.toLocaleString("pt-BR")} ${total===1?"peça":"peças"}</span>`;
  if(paginas===1)return `<div class="pag fa-pag">${cont}</div>`;
  let a=Math.max(1,pag-1), b=Math.min(paginas,pag+1); if(pag<=3){a=1;b=Math.min(paginas,5);} if(pag>=paginas-2){a=Math.max(1,paginas-4);b=paginas;}
  const ns=[]; if(a>1)ns.push(1); if(a===3)ns.push(2); else if(a>3)ns.push(0); for(let n=a;n<=b;n++)ns.push(n); if(b===paginas-2)ns.push(paginas-1); else if(b<paginas-2)ns.push(0); if(b<paginas)ns.push(paginas);
  const st=(n,rot,ic)=>`<button type="button" class="btn mini ghost ${n<pag?"ant":"prox"}" data-pag="${n}" ${n<1||n>paginas?"disabled":""} aria-label="${rot}">${ic}</button>`;
  return `<nav class="pag fa-pag" aria-label="Páginas de peças">${st(pag-1,"Página anterior","‹")}<div class="pag-nums">${ns.map(n=>n?`<button type="button" class="btn mini ${n===pag?"prim":"ghost"}" data-pag="${n}" ${n===pag?'aria-current="page"':""}>${n}</button>`:`<span class="muted pag-gap">…</span>`).join("")}</div>${st(pag+1,"Próxima página","›")}
    <label class="pular">Página <select id="pecaPag" aria-label="Ir para a página">${Array.from({length:paginas},(_,k)=>`<option ${k+1===pag?"selected":""}>${k+1}</option>`).join("")}</select> de ${paginas}</label>${cont}</nav>`;
}
function pecas(){
  if(forn===null){forn="carregando";carregarForn();}
  const abas=`<div class="seg"><button data-paba="pecas" class="${pAba==="pecas"?"on":""}">Peças</button><button data-paba="fornecedores" class="${pAba==="fornecedores"?"on":""}">Fornecedores</button></div>`;
  if(pAba==="fornecedores")return telaForn(abas);
  const todas=L().produtos||[], q=normDesc(pBusca);
  const fil=todas.map((p,i)=>[p,i]).filter(([p])=>{
    if(q&&!normDesc([p.nome,p.codigo,p.barras].filter(Boolean).join(" ")).includes(q))return false;
    const s=sit(p); return pFiltro==="todas"||(pFiltro==="estoque"&&+p.estoque>0)||(pFiltro==="negativo"&&s.neg)||(pFiltro==="sem_preco"&&s.zero)||(pFiltro==="abaixo"&&s.abaixo)||(pFiltro==="repetidas"&&s.rep);});
  const nEst=todas.filter(p=>+p.estoque>0).length, nNeg=todas.filter(p=>sit(p).neg).length, nZero=todas.filter(p=>sit(p).zero).length, nAb=todas.filter(p=>sit(p).abaixo).length, nRep=todas.filter(p=>sit(p).rep).length;
  const valor=todas.reduce((s,p)=>s+(+p.estoque>0?+p.estoque*(+p.custo||0):0),0);
  const fn=new Map(fornLista().map(f=>[f.id,f.nome]));
  let h=topo("Peças e fornecedores",`${abas}<input class="busca" id="inPBusca" placeholder="Buscar nome ou código" value="${esc(pBusca)}">${ehDono()?`<button class="btn ghost" id="btnPImp">Importar planilha</button>`:""}<button class="btn" id="btnNovaPeca">+ Peça</button>`);
  // os quadros abrem a lista já filtrada
  const kq=(k,t,b,sub,cl)=>`<button type="button" class="kpi kpi-click ${pFiltro===k?"on":""}" data-pfil="${k}" title="Ver na lista"><small>${t}</small><b class="${cl||""}">${b}</b><span>${sub}</span></button>`;
  const resumo=`<div class="kpis fa-resumo">${kq("todas","Peças cadastradas",todas.length.toLocaleString("pt-BR"),"no catálogo da OS")}${kq("negativo","Estoque negativo",nNeg,"saiu mais do que entrou",nNeg?"neg":"")}${kq("sem_preco","Sem preço de venda",nZero,nAb+" vendidas abaixo do custo")}${kq("estoque","Estoque a custo",brl(valor),"só o que tem saldo positivo ("+nEst+")")}</div>`;
  const chip=(k,t,n)=>`<button class="chip ${pFiltro===k?"on":""}" data-pfil="${k}">${t}${n!=null?` <span class="n">${n}</span>`:""}</button>`;
  h+=`<div class="pfiltros">${chip("todas","Todas",todas.length)}${chip("estoque","Em estoque",nEst)}${chip("negativo","Estoque negativo",nNeg)}${chip("sem_preco","Sem preço",nZero)}${chip("abaixo","Venda abaixo do custo",nAb)}${nRep||pFiltro==="repetidas"?chip("repetidas","Podem ser repetidas",nRep):""}</div>`;
  const pPags=Math.max(1,Math.ceil(fil.length/PECAS_PAG)); if(pPag>pPags)pPag=pPags; if(pPag<1)pPag=1;
  const pIni=(pPag-1)*PECAS_PAG;
  h+=`<div class="fa-pcs" id="listaPecas">${fil.slice(pIni,pIni+PECAS_PAG).map(([p,i])=>cardPeca(p,i,fn)).join("")
      ||`<p class="muted">${todas.length?"Nenhuma peça com essa busca.":"Nenhuma peça ainda. Cadastre uma ou importe a planilha do sistema antigo."}</p>`}</div>${pagPecas(fil.length,pPag,pPags,pIni)}${resumo}`;
  $("#main").innerHTML=h; ligarAbas();
  const ib=$("#inPBusca"); ib.oninput=()=>{pBusca=ib.value;pPag=1;const pos=ib.selectionStart;pecas();const n=$("#inPBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#main").querySelectorAll("[data-pfil]").forEach(b=>b.onclick=()=>{pFiltro=b.dataset.pfil;pPag=1;pecas();if(b.classList.contains("kpi"))window.scrollTo(0,0);});
  $("#main").querySelectorAll("[data-peca]").forEach(tr=>tr.onclick=()=>modalPeca(+tr.dataset.peca));
  $("#btnNovaPeca").onclick=()=>modalPeca(null);
  const irPag=n=>{pPag=n;pecas();const l=$("#listaPecas");l&&l.scrollIntoView({block:"start"});};
  $("#main").querySelectorAll("[data-pag]").forEach(b=>b.onclick=()=>irPag(+b.dataset.pag));
  const sp=$("#pecaPag"); if(sp)sp.onchange=()=>irPag(+sp.value);
  const bi=$("#btnPImp"); if(bi)bi.onclick=()=>{view="importar";render();window.scrollTo(0,0);};
}
function ligarAbas(){$("#main").querySelectorAll("[data-paba]").forEach(b=>b.onclick=()=>{pAba=b.dataset.paba;pecas();});}
function modalPeca(i){
  const p=i==null?{}:L().produtos[i]; if(i!=null&&!p)return;
  const num=v=>v==null?"":String(v).replace(".",",");
  const fs=fornLista().filter(f=>f.ativo!==false||f.id===p.fornecedor_id);
  modal(`<h2>${i==null?"Nova peça":"Editar peça"}</h2><div class="campos">
    <div><label>Nome</label><input id="pNome" value="${esc(p.nome||"")}" maxlength="160"></div>
    <div class="grid2"><div><label>Código</label><input id="pCod" value="${esc(p.codigo||"")}" maxlength="40"></div><div><label>Código de barras</label><input id="pBar" value="${esc(p.barras||"")}" inputmode="numeric" maxlength="14"></div></div>
    <div class="grid3"><div><label>Custo (R$)</label><input id="pCusto" value="${num(p.custo)}" inputmode="decimal"></div><div><label>Venda (R$)</label><input id="pPreco" value="${num(p.preco)}" inputmode="decimal"></div><div><label>Estoque</label><input id="pEst" value="${num(p.estoque)}" inputmode="decimal"></div></div>
    <div class="grid2"><div><label>NCM</label><input id="pNcm" value="${esc(p.ncm||"")}" inputmode="numeric" maxlength="8"></div>
      <div><label>Fornecedor</label><select id="pForn"><option value="">—</option>${fs.map(f=>`<option value="${f.id}" ${f.id===p.fornecedor_id?"selected":""}>${esc(f.nome)}</option>`).join("")}</select></div></div>
    ${p.revisar?`<div class="alerta" id="pRev">${esc(p.revisar)}. <button class="btn mini" id="pRevOk" type="button">Não é repetida</button></div>`:""}
    <p class="muted" id="pAviso" style="font-size:12.5px;margin:0"></p>
    <div class="foto-peca"><label>Foto da peça</label><div class="fp"><div class="ft" id="pFt"></div><div class="bts"><label class="btn" style="margin:0"><span id="pFtTx">Pôr foto</span><input type="file" id="pArq" accept="image/*" hidden></label><button type="button" class="btn ghost" id="pSemFoto">Remover foto</button><small class="muted">A foto ajuda a achar a peça na hora.</small></div></div></div></div>
    <div class="fim">${i!=null?`<button class="btn ghost" id="pRm" style="margin-right:auto">Remover</button>`:""}<button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="pOk">Salvar</button></div>`,()=>{
    const av=()=>{const c=decimal($("#pCusto").value),v=decimal($("#pPreco").value),e=$("#pEst").value.trim();
      $("#pAviso").textContent=[c>0&&v>0&&v<c?"A venda está menor que o custo.":"",e!==""&&decimal(e)<0?"Estoque negativo.":""].filter(Boolean).join(" ");};
    ["#pCusto","#pPreco","#pEst"].forEach(s=>$(s).oninput=av); av();
    let foto=p.foto||"", arquivo=null, previa="";
    const pinta=()=>{const u=previa||foto;$("#pFt").innerHTML=u?`<img src="${esc(u)}" alt="Foto da peça">`:"Sem foto";$("#pSemFoto").hidden=!u;$("#pFtTx").textContent=u?"Trocar foto":"Pôr foto";};
    $("#pArq").onchange=e=>{const f=e.target.files[0];e.target.value="";if(!f)return;if(!/^image\//.test(f.type)&&!/\.(heic|heif)$/i.test(f.name)){toast("Escolha uma imagem.");return;}
      arquivo=f;if(previa)URL.revokeObjectURL(previa);previa=URL.createObjectURL(f);pinta();};
    $("#pSemFoto").onclick=()=>{foto="";arquivo=null;if(previa)URL.revokeObjectURL(previa);previa="";pinta();};
    pinta();
    let tiraRev=false; const ro=$("#pRevOk"); if(ro)ro.onclick=()=>{tiraRev=true;$("#pRev").textContent="O aviso de peça repetida sai quando você salvar.";};
    $("#pOk").onclick=async()=>{
      const nome=$("#pNome").value.trim(); if(!nome){toast("Digite o nome da peça.");return;}
      const bar=$("#pBar").value.replace(/\D/g,""), ncm=$("#pNcm").value.replace(/\D/g,"");
      if(bar&&!/^\d{8,14}$/.test(bar)){toast("O código de barras tem de 8 a 14 números.");return;}
      if(ncm&&ncm.length!==8){toast("O NCM tem 8 números.");return;}
      const lst=clone(L().produtos), d=i==null?{id:"p"+U.uid()}:lst[i];
      d.nome=nome; d.preco=Math.max(0,r2(decimal($("#pPreco").value)));
      const set=(k,v)=>{if(v===""||v==null)delete d[k];else d[k]=v;};
      set("codigo",$("#pCod").value.trim()); set("barras",bar); set("ncm",ncm); set("fornecedor_id",$("#pForn").value);
      const c=$("#pCusto").value.trim(), e=$("#pEst").value.trim();
      set("custo",c===""?"":Math.max(0,r2(decimal(c)))); set("estoque",e===""?"":Math.round(decimal(e)*1000)/1000);
      if(tiraRev)delete d.revisar;
      const bt=$("#pOk");
      if(arquivo){bt.disabled=true;bt.textContent="Enviando foto…";
        try{foto=await OF.enviarLogo(await BB.reduzirFoto(arquivo),"peca-"+String(d.id).replace(/[^a-z0-9-]/gi,""));}
        catch(err){bt.disabled=false;bt.textContent="Salvar";toast("Não deu para enviar a foto. "+((err&&err.message)||"Tente de novo."));return;}}
      set("foto",foto);
      if(i==null)lst.push(d);
      await salvar({produtos:lst},"Peça salva."); fecharModal(); pecas();};
    const rm=$("#pRm"); if(rm)rm.onclick=async()=>{if(!confirm("Remover esta peça do catálogo? As OS antigas não mudam."))return;const lst=clone(L().produtos);lst.splice(i,1);await salvar({produtos:lst},"Peça removida.");fecharModal();pecas();};
  });
}
function telaForn(abas){
  let h=topo("Peças e fornecedores",`${abas}<input class="busca" id="inFBusca" placeholder="Buscar fornecedor, CNPJ ou telefone" value="${esc(fBusca)}">${ehDono()?`<button class="btn ghost" id="btnFImp">Importar planilha</button>`:""}<button class="btn" id="btnNovoForn">+ Fornecedor</button>`);
  if(forn==="carregando"||forn===null){$("#main").innerHTML=h+`<div class="card"><p class="muted" style="margin:0">Carregando fornecedores…</p></div>`;ligarAbas();return;}
  if(forn.erro){$("#main").innerHTML=h+`<div class="card"><p class="muted" style="margin:0">Não deu para abrir os fornecedores agora. Recarregue a página e tente de novo.</p></div>`;ligarAbas();
    $("#btnNovoForn").hidden=true;return;}
  const q=normDesc(fBusca), qd=fBusca.replace(/\D/g,"");
  const usa=new Map(); (L().produtos||[]).forEach(p=>{if(p.fornecedor_id)usa.set(p.fornecedor_id,(usa.get(p.fornecedor_id)||0)+1);});
  const lst=forn.filter(f=>!q||normDesc([f.nome,f.razao_social,f.contato].join(" ")).includes(q)||(qd.length>=3&&((f.documento||"").includes(qd)||(f.telefone||"").replace(/\D/g,"").includes(qd))));
  h+=`<div class="card scroll-x"><table class="t"><thead><tr><th>Fornecedor</th><th>CNPJ / CPF</th><th>Telefone</th><th>E-mail</th><th>Contato</th><th class="num">Peças</th></tr></thead><tbody>
    ${lst.map(f=>`<tr class="click" data-forn="${f.id}" ${f.ativo===false?'style="opacity:.55"':""}><td><b>${esc(f.nome)}</b>${f.razao_social?`<div class="muted" style="font-size:12.5px">${esc(f.razao_social)}</div>`:""}${f.ativo===false?' <span class="chip">inativo</span>':""}</td>
      <td class="muted">${esc(fmtDoc(f.documento))}</td><td>${esc(f.telefone||"")}</td><td class="muted">${esc(f.email||"")}</td><td class="muted">${esc(f.contato||"")}</td><td class="num">${usa.get(f.id)||""}</td></tr>`).join("")
      ||`<tr><td colspan="6" class="muted">${forn.length?"Nenhum fornecedor com essa busca.":"Nenhum fornecedor ainda. Cadastre um ou importe a planilha do sistema antigo."}</td></tr>`}</tbody></table></div>`;
  $("#main").innerHTML=h; ligarAbas();
  const ib=$("#inFBusca"); ib.oninput=()=>{fBusca=ib.value;const pos=ib.selectionStart;pecas();const n=$("#inFBusca");n.focus();n.setSelectionRange(pos,pos);};
  $("#main").querySelectorAll("[data-forn]").forEach(tr=>tr.onclick=()=>modalForn(forn.find(f=>f.id===tr.dataset.forn)));
  $("#btnNovoForn").onclick=()=>modalForn(null);
  const bi=$("#btnFImp"); if(bi)bi.onclick=()=>{view="importar";render();window.scrollTo(0,0);};
}
const fmtDoc=d=>!d?"":d.length===14?d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,"$1.$2.$3/$4-$5"):d.length===11?d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4"):d;
function modalForn(f){
  const c=(id,rot,k,max,extra)=>`<div><label>${rot}</label><input id="${id}" value="${esc(f?(k==="documento"?fmtDoc(f[k]):f[k])||"":"")}" maxlength="${max}" ${extra||""}></div>`;
  const usadas=f?(L().produtos||[]).filter(p=>p.fornecedor_id===f.id).length:0;
  modal(`<h2>${f?"Editar fornecedor":"Novo fornecedor"}</h2><div class="campos">
    ${c("fNome","Nome","nome",100)}${c("fRazao","Razão social","razao_social",120)}
    <div class="grid2">${c("fDoc","CNPJ ou CPF","documento",18,'inputmode="numeric"')}${c("fIe","Inscrição estadual","ie",30)}</div>
    <div class="grid2">${c("fFone","Telefone","telefone",25,'inputmode="tel"')}${c("fEmail","E-mail","email",120,'type="email"')}</div>
    ${c("fCont","Contato / vendedor","contato",60)}
    <div><label>Observações</label><textarea id="fObs" rows="2" maxlength="500">${esc(f&&f.obs||"")}</textarea></div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="fAtivo" ${!f||f.ativo!==false?"checked":""} style="width:auto"> Ativo</label>
    ${usadas?`<p class="muted" style="font-size:12.5px;margin:0">${usadas} peça${usadas>1?"s":""} ligada${usadas>1?"s":""} a este fornecedor.</p>`:""}</div>
    <div class="fim">${f&&ehDono()?`<button class="btn ghost" id="fRm" style="margin-right:auto">Apagar</button>`:""}<button class="btn ghost" data-fechar>Voltar</button><button class="btn prim" id="fOk">Salvar</button></div>`,()=>{
    $("#fOk").onclick=async()=>{
      const d={nome:$("#fNome").value.trim(),razao_social:$("#fRazao").value.trim(),documento:$("#fDoc").value.replace(/\D/g,""),ie:$("#fIe").value.trim(),
        telefone:$("#fFone").value.trim(),email:$("#fEmail").value.trim(),contato:$("#fCont").value.trim(),obs:$("#fObs").value.trim(),ativo:$("#fAtivo").checked};
      if(!d.nome){toast("Digite o nome do fornecedor.");return;}
      if(d.documento&&d.documento.length!==11&&d.documento.length!==14){toast("CNPJ tem 14 números e CPF tem 11.");return;}
      const r=await tentar(async()=>{const q=f?sb.from("ofi_fornecedores").update(d).eq("id",f.id):sb.from("ofi_fornecedores").insert(Object.assign({barbearia_id:L().id},d));
        const {error}=await q; if(error){if(error.code==="23505")throw new Error("Já existe um fornecedor com esse CNPJ/CPF.");throw error;} return true;},"Fornecedor salvo.");
      if(r){fecharModal();await carregarForn();}};
    const rm=$("#fRm"); if(rm)rm.onclick=async()=>{
      if(!confirm(usadas?`Apagar este fornecedor? As ${usadas} peças dele ficam sem fornecedor.`:"Apagar este fornecedor?"))return;
      const r=await tentar(async()=>{const {error}=await sb.from("ofi_fornecedores").delete().eq("id",f.id);if(error)throw error;
        if(usadas){const lst=clone(L().produtos);lst.forEach(p=>{if(p.fornecedor_id===f.id)delete p.fornecedor_id;});await OF.salvarLoja({produtos:lst});}return true;},"Fornecedor apagado.");
      if(r){fecharModal();await carregarForn();}};
  });
}
async function salvar(campos,msg){ await tentar(()=>OF.salvarLoja(campos),msg); postarPrevia(); }
const HEXok=c=>/^#[0-9a-fA-F]{6}$/.test(c||"");
function config(){
  const l=L(), t=l.tema, Tx=l.textos, f=l.fiscal;
  const campo=(k,rot,ph,max)=>`<div><label>${rot}</label><input data-loja="${k}" value="${esc(l[k]||"")}" placeholder="${esc(ph||"")}" maxlength="${max||120}"></div>`;
  const fis=(k,rot,ph,extra)=>`<div><label>${rot}</label><input data-fis="${k}" value="${esc(f[k]==null?"":f[k])}" placeholder="${esc(ph||"")}" ${extra||""}></div>`;
  const texto=(k,rot,area)=>`<div><label>${rot}</label>${area?`<textarea data-texto="${k}" rows="${/^msg_/.test(k)?7:3}" maxlength="500">${esc(Tx[k]||"")}</textarea>`:`<input data-texto="${k}" value="${esc(Tx[k]||"")}" maxlength="160">`}</div>`;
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

  <div class="card"><h3>Textos do link da OS e mensagens do WhatsApp</h3>
    <div style="margin:4px 0 14px"><label>Neste computador, enviar as mensagens pelo</label>
      <select id="zapModoPc"><option value="web"${zapPc()==="web"?" selected":""}>WhatsApp Web (abre no navegador)</option><option value="app"${zapPc()==="app"?" selected":""}>App do WhatsApp instalado no computador (usa sempre a mesma janela)</option></select>
      <p class="muted" style="font-size:12.5px;margin:6px 0 0">O WhatsApp Web não deixa o sistema reaproveitar a aba dele, então cada envio abre uma aba nova. Com o app do WhatsApp para Windows ou Mac instalado, escolha a segunda opção: a mensagem abre pronta na mesma janela do app. No celular, sempre usa o app.</p></div>
    <div class="campo-linha">
    ${texto("titulo_os","Título do documento")}${texto("aviso_os","Aviso no link do cliente")}${texto("rodape","Rodapé")}</div>
    <div style="display:grid;gap:12px;margin-top:12px">${texto("msg_orcamento","Mensagem do orçamento",1)}${texto("msg_aprovado","Mensagem de orçamento aprovado",1)}${texto("msg_reaprovar","Mensagem pedindo nova aprovação (orçamento mudou)",1)}${texto("msg_pronto","Mensagem de carro pronto",1)}${texto("msg_revisao","Mensagem de lembrete de revisão",1)}${texto("msg_cliente_avisa","Mensagem que o cliente manda para a oficina",1)}
      ${texto("msg_oferta","Oferecer de novo o que o cliente recusou ({itens} = o que ficou para depois)",1)}${texto("msg_cobranca","Lembrete de parcela ({parcela}, {valor}, {vencimento})",1)}
      ${texto("msg_pesquisa","Pedido de avaliação depois da entrega",1)}${texto("msg_nota_baixa","Mensagem para quem deu nota baixa",1)}${texto("msg_area","Link da área do cliente ({link_area})",1)}</div>
    <p class="muted" style="font-size:12.5px;margin:8px 0 0">Use {cliente}, {veiculo}, {placa}, {numero}, {total}, {link}, {data_servico} e {loja}: o sistema troca pelos dados de cada OS.</p></div>

  <div class="card"><h3>Avaliação no Google</h3><div><label>Link para avaliar a oficina no Google (opcional)</label><input data-texto="link_google" value="${esc(Tx.link_google||"")}" placeholder="https://g.page/r/.../review" maxlength="300"></div>
    <p class="muted" style="font-size:12.5px;margin:8px 0 0">Depois que o cliente dá a nota no link da OS, aparece o botão “Avaliar no Google” para todos, com qualquer nota. Pegue o link no Perfil da Empresa no Google, em “Pedir avaliações”.</p></div>

  <div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(380px,1fr))"><div class="card scroll-x"><h3>Catálogo de serviços (mão de obra)</h3>${tabela("servicos",l.servicos)}</div>
    <div class="card"><h3>Catálogo de peças</h3><p class="muted" style="margin-top:0">${l.produtos.length.toLocaleString("pt-BR")} peça${l.produtos.length===1?"":"s"} cadastrada${l.produtos.length===1?"":"s"}. Código, custo, estoque e fornecedor ficam na página Peças e fornecedores.</p><button class="btn" id="btnIrPecas" type="button">Abrir peças</button></div></div>
  ${ehDono()?`<div class="card"><h3>Trazer dados do sistema antigo</h3><p class="muted" style="margin-top:0">Clientes, veículos, peças, serviços e OS antigas, a partir da planilha que o sistema anterior exporta. Você vê tudo antes de gravar.</p><button class="btn" id="btnImportarCfg" type="button">Importar planilha</button></div>`:""}

  <div class="card scroll-x"><h3>Kits de serviço</h3><p class="muted" style="font-size:13px;margin:0 0 12px">Um kit põe vários itens de uma vez no orçamento (ex.: revisão de 10 mil km). Na OS, escolha em “Adicionar kit”.</p>
    <div class="kits">${l.kits.map((k,ki)=>`<div class="kit"><div class="kit-top"><input value="${esc(k.nome)}" data-kn="${ki}" maxlength="60" placeholder="Nome do kit"><span class="muted">${brl((k.itens||[]).reduce((s,i)=>s+(+i.qtd||1)*(+i.valor||0),0))}</span><button class="btn mini ghost" data-krm="${ki}">Remover kit</button></div>
      <table class="t tcat"><tbody>${(k.itens||[]).map((i,ii)=>`<tr><td style="width:100px"><select data-ki="${ki}:${ii}:tipo"><option value="servico" ${i.tipo!=="peca"?"selected":""}>Serviço</option><option value="peca" ${i.tipo==="peca"?"selected":""}>Peça</option></select></td>
        <td><input value="${esc(i.descricao)}" data-ki="${ki}:${ii}:descricao" maxlength="160"></td><td style="width:70px"><input value="${String(i.qtd).replace(".",",")}" data-ki="${ki}:${ii}:qtd" inputmode="decimal" title="Quantidade"></td>
        <td style="width:110px"><input value="${(+i.valor||0).toFixed(2).replace(".",",")}" data-ki="${ki}:${ii}:valor" inputmode="decimal" title="Valor unitário"></td><td class="num"><button class="btn mini ghost" data-kirm="${ki}:${ii}">✕</button></td></tr>`).join("")}</tbody></table>
      <button class="btn mini" data-kiadd="${ki}" style="margin-top:8px">+ Item</button></div>`).join("")||'<p class="muted" style="margin:0">Nenhum kit ainda.</p>'}</div>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn mini" id="btnNovoKit">+ Novo kit</button>${l.kits.length?"":`<button class="btn mini ghost" id="btnKitsEx">Começar com 3 exemplos</button>`}</div></div>

  ${window.EFEntrarRosto?EFEntrarRosto.cartao():""}
  <div class="card"><h3>Sua conta</h3><p class="muted" style="font-size:13.5px;margin:0 0 12px">Entrou como ${esc(conta.email)}.</p>
   <button class="btn" id="btnTrocaSenha">Trocar senha</button> ${conta.lojas.length>1?`<button class="btn" id="btnOutraLoja">Trocar de oficina</button>`:""} <button class="btn ghost" id="btnSair">Sair</button></div>
  ${conta.efAdmin?`<div class="ef-sep"><span>Controle da Fenrir Digital</span><small>Só aparece para a conta da EF. A oficina não vê esta parte.</small></div>`+fichaEF(l):""}
  </div>
  <div class="previa"><div class="muted" style="font-size:12.5px;margin:0 0 8px;text-align:center">Prévia do link que o cliente recebe (muda na hora)</div><div class="tel"><iframe id="ifPrevia" title="Prévia" src="../os/?previa=1"></iframe></div></div></div>`;
  previaPronta=false;
  $("#main").innerHTML=h;
  const m=$("#main");
  m.querySelectorAll("[data-preset]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{preset:b.dataset.preset})}).then(config));
  m.querySelectorAll("[data-modo]").forEach(b=>b.onclick=()=>salvar({tema:Object.assign({},t,{modo:b.dataset.modo})}).then(config));
  $("#selFonte").onchange=e=>salvar({tema:Object.assign({},t,{fonte:e.target.value})}).then(config);
  const bic=$("#btnImportarCfg"); if(bic)bic.onclick=()=>{view="importar";render();window.scrollTo(0,0);};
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
  const zm=m.querySelector("#zapModoPc"); if(zm)zm.onchange=()=>{try{localStorage.setItem("ef_zap_pc",zm.value);}catch(e){} toast(zm.value==="app"?"Pronto: as mensagens vão abrir no app do WhatsApp.":"Pronto: as mensagens vão abrir no WhatsApp Web.");};
  m.querySelectorAll("[data-texto]").forEach(i=>i.onchange=()=>{const n=Object.assign({},OF.loja.textos);n[i.dataset.texto]=i.dataset.texto==="link_google"?i.value.trim():i.value;
    if(i.dataset.texto==="link_google"&&n.link_google&&!/^https:\/\/[^\s"<>]+$/.test(n.link_google)){toast("O link do Google precisa começar com https://");return;}
    const so={};Object.keys(n).forEach(k=>{if(n[k]!==OF.TEXTOS_PADRAO[k])so[k]=n[k];});salvar({textos:so},"Salvo.");});
  m.querySelectorAll("[data-ed]").forEach(i=>i.onchange=()=>{const [tp,k,c]=i.dataset.ed.split(":");const lst=clone(OF.loja[tp]);
    lst[+k][c]=c==="nome"?i.value.trim():Math.max(0,decimal(i.value));salvar({[tp]:lst},"Salvo.");});
  m.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{const [tp,k]=b.dataset.rm.split(":");const lst=clone(OF.loja[tp]);lst.splice(+k,1);salvar({[tp]:lst}).then(config);});
  m.querySelectorAll("[data-novo]").forEach(b=>b.onclick=()=>{const tp=b.dataset.novo;const lst=clone(OF.loja[tp]);lst.push({id:(tp==="servicos"?"s":"p")+U.uid(),nome:tp==="servicos"?"Novo serviço":"Nova peça",preco:0});salvar({[tp]:lst}).then(config);});
  const bip2=$("#btnIrPecas"); if(bip2)bip2.onclick=()=>{view="pecas";pAba="pecas";render();window.scrollTo(0,0);};
  if(window.EFEntrarRosto)EFEntrarRosto.montar($("#cardRosto"));
  // kits (barbearias.kits, sql/014)
  const kits=()=>clone(OF.loja.kits), salvaKits=(lst,msg)=>salvar({kits:lst},msg);
  m.querySelectorAll("[data-kn]").forEach(i=>i.onchange=()=>{const k=kits();k[+i.dataset.kn].nome=i.value.trim()||"Kit";salvaKits(k,"Salvo.");});
  m.querySelectorAll("[data-ki]").forEach(i=>i.onchange=()=>{const [ki,ii,c]=i.dataset.ki.split(":");const k=kits();
    k[+ki].itens[+ii][c]=c==="qtd"||c==="valor"?Math.max(0,decimal(i.value)):c==="descricao"?i.value.trim():i.value;salvaKits(k,"Salvo.").then(config);});
  m.querySelectorAll("[data-kirm]").forEach(b=>b.onclick=()=>{const [ki,ii]=b.dataset.kirm.split(":");const k=kits();k[+ki].itens.splice(+ii,1);salvaKits(k).then(config);});
  m.querySelectorAll("[data-kiadd]").forEach(b=>b.onclick=()=>{const k=kits();k[+b.dataset.kiadd].itens.push({tipo:"servico",descricao:"Novo item",qtd:1,valor:0});salvaKits(k).then(config);});
  m.querySelectorAll("[data-krm]").forEach(b=>b.onclick=()=>{if(!confirm("Remover este kit?"))return;const k=kits();k.splice(+b.dataset.krm,1);salvaKits(k).then(config);});
  $("#btnNovoKit").onclick=()=>{const k=kits();if(k.length>=60){toast("Limite de 60 kits.");return;}k.push({id:"k"+U.uid(),nome:"Novo kit",itens:[{tipo:"servico",descricao:"Mão de obra",qtd:1,valor:0}]});salvaKits(k).then(config);};
  const bke=$("#btnKitsEx"); if(bke)bke.onclick=()=>salvaKits(KITS_EXEMPLO.map(k=>Object.assign({id:"k"+U.uid()},clone(k))),"Exemplos criados: ajuste os preços.").then(config);
  $("#btnSair").onclick=()=>sb.auth.signOut();
  $("#btnTrocaSenha").onclick=()=>{modoSenha=true;$("#senhaTit").textContent="Nova senha";mostrar("Senha");};
  const bo=$("#btnOutraLoja"); if(bo)bo.onclick=()=>{try{localStorage.removeItem("ef_painel_oficina")}catch(e){} location.replace(location.pathname);};
  if(conta.efAdmin)ligarFichaEF();
}
const NOMES_MOD={caixa:"Caixa",financeiro:"Financeiro",notas:"Notas fiscais",link_os:"Link do cliente para aprovar orçamento",busca_placa:"Busca de dados pela placa (adicional)",
  relatorios:"Relatórios do dono",pesquisa:"Pesquisa de satisfação",area_cliente:"Área do cliente (link com os carros dele)"};
// preços de exemplo: a oficina ajusta antes de usar
const KITS_EXEMPLO=[
  {nome:"Revisão 10 mil km",itens:[{tipo:"servico",descricao:"Mão de obra da revisão",qtd:1,valor:120},{tipo:"peca",descricao:"Óleo do motor (litro)",qtd:4,valor:38},{tipo:"peca",descricao:"Filtro de óleo",qtd:1,valor:35},{tipo:"peca",descricao:"Filtro de ar",qtd:1,valor:45},{tipo:"peca",descricao:"Filtro de cabine",qtd:1,valor:40}]},
  {nome:"Troca de óleo completa",itens:[{tipo:"servico",descricao:"Troca de óleo",qtd:1,valor:40},{tipo:"peca",descricao:"Óleo do motor (litro)",qtd:4,valor:38},{tipo:"peca",descricao:"Filtro de óleo",qtd:1,valor:35}]},
  {nome:"Freio dianteiro",itens:[{tipo:"servico",descricao:"Troca de pastilhas e revisão do freio",qtd:1,valor:110},{tipo:"peca",descricao:"Jogo de pastilhas dianteiras",qtd:1,valor:160},{tipo:"peca",descricao:"Fluido de freio",qtd:1,valor:35}]}];
function fichaEF(l){
  return `<div class="card ef-card"><h3>Somente Fenrir Digital</h3><div class="campo-linha">
    <div><label>Endereço curto (slug)</label><input id="efSlug" value="${esc(l.slug)}" pattern="[a-z0-9-]+" maxlength="40"></div>
    <div><label>Situação</label><select id="efAtivo"><option value="1" ${l.ativo?"selected":""}>Ativa</option><option value="0" ${l.ativo?"":"selected"}>Desativada (painel e links param)</option></select></div>
    <div><label>Notas incluídas por mês</label><input id="efNotas" value="${+l.modulos.notas_incluidas||100}" inputmode="numeric"></div>
    <div><label>Preço da nota extra (R$)</label><input id="efPreco" value="${String(l.modulos.preco_nota_extra??0.25).replace(".",",")}" inputmode="decimal"></div>
    <div><label>Buscas de placa por mês</label><input id="efPlacas" value="${+l.modulos.placas_incluidas||300}" inputmode="numeric"></div></div>
    <label style="margin-top:14px">Módulos ligados</label><div class="campo-linha">${Object.keys(NOMES_MOD).map(k=>`<label class="chk"><input type="checkbox" data-mod="${k}" ${l.modulos[k]?"checked":""}> ${NOMES_MOD[k]}</label>`).join("")}</div>
    <div class="grid2" style="margin-top:14px;align-items:end"><div><label>Chave da API de notas (Notaas, projeto desta oficina). Só grava, ninguém lê de volta.</label><input id="efChave" type="password" autocomplete="off" placeholder="cole a chave para ligar ou trocar"></div><button class="btn" id="efChaveOk">Gravar chave</button></div>
    <div class="grid2" style="margin-top:14px;align-items:end"><div><label>Dar acesso ao painel (e-mail já convidado no Supabase)</label><input id="efEmail" type="email" placeholder="dono@oficina.com"></div><button class="btn" id="efVinc">Vincular como dono</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn prim" id="efSalvar">Salvar dados da EF</button><a class="btn ghost" href="../../barbearia/ef/">Todos os clientes ↗</a></div></div>`;
}
function ligarFichaEF(){
  $("#efSalvar").onclick=async()=>{
    const mod=Object.assign({},OF.loja.modulos);document.querySelectorAll(".ef-card [data-mod]").forEach(c=>{mod[c.dataset.mod]=c.checked;});
    mod.notas_incluidas=Math.max(0,parseInt($("#efNotas").value,10)||0); mod.preco_nota_extra=Math.max(0,decimal($("#efPreco").value));
    mod.placas_incluidas=Math.max(0,parseInt($("#efPlacas").value,10)||0);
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
/* =========================================================
   AJUDA: botão no rodapé de cada página (manual da página) e Guia no topo (primeiros passos)
   ========================================================= */
function chaveAjuda(){
  if(view==="os")return "os";
  if(view==="financeiro")return "financeiro."+fAba;
  if(view==="pecas")return "pecas."+pAba;
  return view;
}
const AJ_VISTO="ef_ajuda_vista", GUIA_VISTO="ef_guia_visto";
function abrirAjuda(){
  const A=window.OFAJUDA;if(!A){toast("Recarregue a página para abrir a ajuda.");return;}
  const p=A.P[chaveAjuda()]||A.P[view]||A.P.inicio;
  try{localStorage.setItem(AJ_VISTO,"1");}catch(e){}
  document.querySelectorAll(".aj-flut").forEach(b=>b.classList.add("visto"));
  modal(`<div class="aj-cab"><span class="aj-ico">?</span><div><small>Ajuda desta página</small><h2>${esc(p.t)}</h2></div><button class="btn mini ghost fechar-x" data-fechar aria-label="Fechar" title="Fechar (Esc)">✕</button></div>
    <p class="aj-o">${esc(p.o)}</p>
    <h3 class="aj-h">O que tem na tela</h3>
    <ul class="aj-partes">${p.partes.map(([n,d])=>`<li><b>${esc(n)}</b><span>${esc(d)}</span></li>`).join("")}</ul>
    <h3 class="aj-h">Dicas</h3>
    <ul class="aj-dicas">${p.dicas.map(d=>`<li>${esc(d)}</li>`).join("")}</ul>
    ${p.d?`<details class="aj-det"><summary><span><b>Especificações completas da página</b><small>Cada campo, filtro e botão, e como ajustar</small></span></summary>
      ${p.d.map(([h,l])=>`<h4>${esc(h)}</h4><dl>${l.map(([n,x])=>`<dt>${esc(n)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>`).join("")}</details>`:""}
    <div class="aj-pe"><button class="btn ghost" data-guia>Ver o guia geral do sistema</button><button class="btn prim" data-fechar>Entendi</button></div>`);
  $("#modal .modal").classList.add("larga","aj-modal");
}
function abrirGuia(i){
  const A=window.OFAJUDA;if(!A){toast("Recarregue a página para abrir o guia.");return;}
  const G=A.G;i=Math.max(0,Math.min(G.length-1,i||0));const s=G[i];
  try{localStorage.setItem(GUIA_VISTO,"1");}catch(e){}
  document.querySelectorAll(".aj-guia").forEach(b=>b.classList.remove("novo"));
  modal(`<div class="aj-cab"><span class="aj-ico">${i+1}</span><div><small>Guia do sistema · passo ${i+1} de ${G.length}</small><h2>${esc(s.t)}</h2></div><button class="btn mini ghost fechar-x" data-fechar aria-label="Fechar" title="Fechar (Esc)">✕</button></div>
    <div class="aj-pontos">${G.map((g,k)=>`<button class="${k===i?"on":k<i?"feito":""}" data-gpasso="${k}" title="${esc(g.t)}" aria-label="Passo ${k+1}"></button>`).join("")}</div>
    <p class="aj-o">${esc(s.x)}</p>
    <div class="aj-pe"><button class="btn ghost" data-gpasso="${i-1}" ${i?"":"disabled"}>Anterior</button><button class="btn" data-gir="${s.v}">Ir para esta página</button>${i<G.length-1?`<button class="btn prim" data-gpasso="${i+1}">Próximo</button>`:`<button class="btn prim" data-fechar>Concluir</button>`}</div>`);
  $("#modal .modal").classList.add("aj-modal");
}
function rodapeAjuda(){
  const m=$("#main");if(!m||m.querySelector(":scope>.pg-rodape"))return;
  const f=document.createElement("footer");f.className="pg-rodape";
  let visto=false;try{visto=!!localStorage.getItem(AJ_VISTO);}catch(e){}
  f.innerHTML=`<button class="aj-flut${visto?" visto":""}" data-ajuda aria-label="Ajuda desta página"><span class="aj-bolha">?</span><span class="aj-txt">Precisa de ajuda?</span></button>`;
  m.appendChild(f);
}
document.addEventListener("click",e=>{
  const t=e.target.closest("[data-ajuda],[data-guia],[data-gpasso],[data-gir]");if(!t)return;
  if(t.hasAttribute("data-ajuda"))abrirAjuda();
  else if(t.hasAttribute("data-guia"))abrirGuia(0);
  else if(t.hasAttribute("data-gpasso"))abrirGuia(+t.dataset.gpasso);
  else if(t.dataset.gir){fecharModal();if(view==="os"&&$("#osPop")){toast("Feche a OS para mudar de página.");return;}view=t.dataset.gir;render();window.scrollTo(0,0);}
});
(function(){const m=$("#main");if(!m)return;new MutationObserver(()=>{if(!m.querySelector(":scope>.pg-rodape"))rodapeAjuda();}).observe(m,{childList:true});rodapeAjuda();})();
function toast(t){if(window.EFA)return EFA.toast(t,4200);document.querySelectorAll(".toast").forEach(x=>x.remove());const d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),4200);}
function bip(){try{const a=new (window.AudioContext||window.webkitAudioContext)();const o=a.createOscillator(),g=a.createGain();o.connect(g);g.connect(a.destination);o.frequency.value=880;g.gain.setValueAtTime(.12,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+.5);o.start();o.stop(a.currentTime+.5);}catch(e){}}

/* =========================================================
   TEMPO REAL: o que muda no banco atualiza a tela sozinho
   ========================================================= */
const digitando=()=>{const a=document.activeElement;return a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&($("#main").contains(a)||!!($("#osPop")&&$("#osPop").contains(a)));};
let redesenhar=null;
function pedirRender(){
  clearTimeout(redesenhar);
  redesenhar=setTimeout(()=>{ if($("#telaApp").hidden)return; badges(); if($("#modal")||digitando())return;
    if(view==="os"){ if(!osSujo&&osAtual&&osAtual.id){const o=OF.D.os.find(x=>x.id===osAtual.id);if(o)abrirOS(o.id);} return; }
    if(view!=="config"&&view!=="importar")render(); },150);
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
["cliente","veiculo","movimento","parcela","recarregou"].forEach(e=>OF.on(e,pedirRender));
// nota nova do cliente chega na hora (pesquisa de satisfação)
OF.on("avaliacao",ev=>{ if(ev.tipo==="novo"&&ev.item){const o=OF.D.os.find(x=>x.id===ev.item.os_id);toast(`${o?(o.cliente_nome||"Cliente"):"Cliente"} deu ${ev.item.nota} estrela${ev.item.nota>1?"s":""}${o?" para a OS #"+o.numero:""}.`);if(ev.item.nota<=3)bip();} pedirRender(); });
OF.on("loja",()=>{ if(!$("#telaApp").hidden){logoCanto();faContraste();} });
OF.on("aovivo",v=>{const el=$("#asideVivo");el.classList.toggle("on",v);el.querySelector("span").textContent=v?"ao vivo":"reconectando…";});
setInterval(()=>{const r=$("#relogio");if(r)r.textContent=U.hhmm(U.agoraMin());},15000);
window.addEventListener("beforeunload",e=>{if(view==="os"&&osSujo){e.preventDefault();e.returnValue="";}});
})();
