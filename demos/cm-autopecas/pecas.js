/* =========================================================
   CATÁLOGO DA C&M AUTOPEÇAS
   O cliente atualiza as peças numa planilha do Google.
   Cole abaixo o link CSV da planilha publicada (veja LEIA-ME).
   Enquanto estiver vazio, o site mostra as peças de exemplo.
   ========================================================= */
const PLANILHA_CSV = '';

const WHATSAPP = '5542999187331';

/* Peças enviadas pelo cliente em 03/12/2026 (texto exatamente como ele mandou) */
const PECAS_EXEMPLO = [
  {codigo:'1465288', nome:'Balancin Unidade Scania S4/S5 1465288 Original Usado',        tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/balancim.jpg'},
  {codigo:'1438755', nome:'Balancin Escape Scania S4/S5 1438755 Original Usado',         tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/balancim.jpg'},
  {codigo:'1438757', nome:'Balancin Admissao Scania S4/S5 1438757 Original Usado',       tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/balancim.jpg'},
  {codigo:'2092020', nome:'Pistão Scania DSC13 S5 Antigo 2092020 Original Usado',        tipo:'Motor', marca:'Scania', modelo:'DSC13 · Série 5',   estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao.jpg'},
  {codigo:'2642863', nome:'Pistão Scania DSC13 S5 Moderno 2642863 Original Usado',       tipo:'Motor', marca:'Scania', modelo:'DSC13 · Série 5',   estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao.jpg'},
  {codigo:'1784534', nome:'Engrenagem Virabrequim Scania DSC13 1784534 Original Usado',  tipo:'Motor', marca:'Scania', modelo:'DSC13',             estado:'Usada', preco:0, disponibilidade:'Disponível', foto:''}
];

/* Lê o CSV publicado da planilha (colunas: codigo, nome, tipo, marca, modelo, estado, preco, disponibilidade, foto) */
function lerCSV(texto){
  const linhas=[]; let campo='', linha=[], aspas=false;
  for (let i=0;i<texto.length;i++){
    const c=texto[i];
    if (aspas){ if(c=='"'&&texto[i+1]=='"'){campo+='"';i++} else if(c=='"') aspas=false; else campo+=c; }
    else if (c=='"') aspas=true;
    else if (c==','){ linha.push(campo); campo=''; }
    else if (c=='\n'||c=='\r'){ if(c=='\r'&&texto[i+1]=='\n') i++; linha.push(campo); linhas.push(linha); linha=[]; campo=''; }
    else campo+=c;
  }
  if (campo||linha.length){ linha.push(campo); linhas.push(linha); }
  const cab=linhas.shift().map(h=>h.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,''));
  return linhas.filter(l=>l.some(v=>v.trim())).map(l=>{
    const o={}; cab.forEach((h,i)=>o[h]=(l[i]||'').trim());
    o.preco=Number(String(o.preco).replace(/[^\d,]/g,'').replace(',','.'))||0;
    return o;
  });
}

async function carregarPecas(){
  if (!PLANILHA_CSV) return {pecas:PECAS_EXEMPLO, exemplo:false};
  try{
    const r=await fetch(PLANILHA_CSV,{cache:'no-store'});
    return {pecas:lerCSV(await r.text()), exemplo:false};
  }catch(e){
    console.warn('Não consegui ler a planilha, mostrando exemplos.',e);
    return {pecas:PECAS_EXEMPLO, exemplo:true};
  }
}
