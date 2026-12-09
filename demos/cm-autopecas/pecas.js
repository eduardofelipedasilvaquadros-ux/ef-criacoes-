/* =========================================================
   CATÁLOGO DA C&M AUTOPEÇAS
   O cliente atualiza as peças numa planilha do Google.
   Cole abaixo o link CSV da planilha publicada (veja LEIA-ME).
   Enquanto estiver vazio, o site mostra as peças de exemplo.
   ========================================================= */
const PLANILHA_CSV = '';

const WHATSAPP = '5542999187331';

/* Peças enviadas pelo cliente (texto no mesmo modelo que ele usa). Atualizado em 09/12/2026 */
const PECAS_EXEMPLO = [
  {codigo:'1465288', nome:'Balancin Unidade Scania S4/S5 1465288 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:280, disponibilidade:'Disponível', foto:'fotos/balancin-unidade-1465288.png'},
  {codigo:'1438755', nome:'Balancin Escape Scania S4/S5 1438755 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:220, disponibilidade:'Disponível', foto:'fotos/balancin-escape-1438755.png'},
  {codigo:'1438757', nome:'Balancin Admissao Scania S4/S5 1438757 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:180, disponibilidade:'Disponível', foto:'fotos/balancin-admissao-1438757.png'},
  {codigo:'1540120', nome:'Rolete Unidade Comando Scania S5 1540120 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 5', estado:'Usada', preco:250, disponibilidade:'Disponível', foto:'fotos/rolete-unidade-1540120.png'},
  {codigo:'1891692', nome:'Rolete Valvula Comando Scania S4/S5 1891692 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:180, disponibilidade:'Disponível', foto:'fotos/rolete-valvula-1891692.png'},
  {codigo:'2092020', nome:'Pistão Scania DSC13 S5 Antigo 2092020 Original Usado', tipo:'Motor', marca:'Scania', modelo:'DSC13 · Série 5', estado:'Usada', preco:800, disponibilidade:'Disponível', foto:'fotos/pistao-antigo-2092020.png'},
  {codigo:'1783535', nome:'Pistão Scania DSC13 Moderno 1783535 Original Usado', tipo:'Motor', marca:'Scania', modelo:'DSC13', estado:'Usada', preco:800, disponibilidade:'Disponível', foto:'fotos/pistao-moderno-1783535.png'},
  {codigo:'1538038', nome:'Biela Scania R380/R420 1538038 Original Usada', tipo:'Motor', marca:'Scania', modelo:'R380 / R420', estado:'Usada', preco:750, disponibilidade:'Disponível', foto:'fotos/biela-1538038.png'},
  {codigo:'1763438', nome:'Engrenagem Comando Scania S5 1763438 Original Usada', tipo:'Motor', marca:'Scania', modelo:'Série 5', estado:'Usada', preco:1000, disponibilidade:'Disponível', foto:'fotos/engrenagem-comando-1763438.png'},
  {codigo:'1466704', nome:'Engrenagem Virabrequim Scania DSC12 1466704 Original Usada', tipo:'Motor', marca:'Scania', modelo:'DSC12', estado:'Usada', preco:700, disponibilidade:'Disponível', foto:'fotos/engrenagem-virabrequim-1466704.png'},
  /* Volvo, enviadas em 09/12/2026. Preço a confirmar com o cliente (0 = Sob consulta) */
  {codigo:'21041800', nome:'Pistão Volvo D12 21041800 Original Usado', tipo:'Motor', marca:'Volvo', modelo:'D12', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao-21041800.png'},
  {codigo:'21161901', nome:'Pistão Volvo D13 21161901 Original Usado', tipo:'Motor', marca:'Volvo', modelo:'D13', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao-21161901.png'},
  {codigo:'8170193', nome:'Engrenagem Intermediaria Menor Volvo D12 8170193 Original Usada', tipo:'Motor', marca:'Volvo', modelo:'D12', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-intermediaria-menor-8170193.png'},
  {codigo:'20850724', nome:'Engrenagem Intermediaria Volvo D13 20850724 Original Usada', tipo:'Motor', marca:'Volvo', modelo:'D13', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-intermediaria-20850724.png'},
  {codigo:'8170197', nome:'Engrenagem Intermediaria Maior Volvo D12 8170197 Original Usada', tipo:'Motor', marca:'Volvo', modelo:'D12', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-intermediaria-maior-8170197.png'},
  {codigo:'8131386', nome:'Engrenagem Comando Volvo D13 8131386 Original Usada', tipo:'Motor', marca:'Volvo', modelo:'D13', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-comando-8131386.png'},
  {codigo:'2080197', nome:'Engrenagem Virabrequim Volvo D13 2080197 Original Usada', tipo:'Motor', marca:'Volvo', modelo:'D13', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-virabrequim-2080197.png'}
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
