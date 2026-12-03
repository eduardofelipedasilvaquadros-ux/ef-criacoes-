/* =========================================================
   CATÁLOGO DA C&M AUTOPEÇAS
   O cliente atualiza as peças numa planilha do Google.
   Cole abaixo o link CSV da planilha publicada (veja LEIA-ME).
   Enquanto estiver vazio, o site mostra as peças de exemplo.
   ========================================================= */
const PLANILHA_CSV = '';

const WHATSAPP = '5542999187331';

/* Peças de exemplo (preços fictícios, só para a demonstração) */
const PECAS_EXEMPLO = [
  {codigo:'MT-001', nome:'Motor Scania DC13',            tipo:'Motor',       marca:'Scania',        modelo:'R 440 / R 480',     estado:'Usada', preco:48000, disponibilidade:'Disponível',   foto:''},
  {codigo:'CB-002', nome:'Câmbio Scania GRS905',          tipo:'Câmbio',      marca:'Scania',        modelo:'Série R / G',       estado:'Usada', preco:22500, disponibilidade:'Disponível',   foto:''},
  {codigo:'DF-003', nome:'Diferencial Scania R780',       tipo:'Diferencial', marca:'Scania',        modelo:'R 440 / P 360',     estado:'Usada', preco:14900, disponibilidade:'Sob consulta', foto:''},
  {codigo:'MT-004', nome:'Motor Volvo D13',               tipo:'Motor',       marca:'Volvo',         modelo:'FH 460 / FH 500',   estado:'Usada', preco:52000, disponibilidade:'Disponível',   foto:''},
  {codigo:'CB-005', nome:'Câmbio Volvo I-Shift AT2412',   tipo:'Câmbio',      marca:'Volvo',         modelo:'FH / FM',           estado:'Usada', preco:26000, disponibilidade:'Vendida',      foto:''},
  {codigo:'DF-006', nome:'Diferencial Volvo RSS1344',     tipo:'Diferencial', marca:'Volvo',         modelo:'FH / FM',           estado:'Nova',  preco:19800, disponibilidade:'Disponível',   foto:''},
  {codigo:'MT-007', nome:'Motor Mercedes OM 457 LA',      tipo:'Motor',       marca:'Mercedes-Benz', modelo:'Axor 2544',         estado:'Usada', preco:38000, disponibilidade:'Disponível',   foto:''},
  {codigo:'CB-008', nome:'Câmbio Mercedes G240-16',       tipo:'Câmbio',      marca:'Mercedes-Benz', modelo:'Axor / Actros',     estado:'Usada', preco:17500, disponibilidade:'Disponível',   foto:''},
  {codigo:'DF-009', nome:'Diferencial Mercedes HL7',      tipo:'Diferencial', marca:'Mercedes-Benz', modelo:'Axor / Atego',      estado:'Nova',  preco:12800, disponibilidade:'Sob consulta', foto:''},
  {codigo:'MT-010', nome:'Motor Scania DC12',             tipo:'Motor',       marca:'Scania',        modelo:'124 400',           estado:'Usada', preco:32000, disponibilidade:'Vendida',      foto:''},
  {codigo:'CB-011', nome:'Câmbio ZF 16S 1650',            tipo:'Câmbio',      marca:'Mercedes-Benz', modelo:'Actros',            estado:'Nova',  preco:34000, disponibilidade:'Sob consulta', foto:''},
  {codigo:'DF-012', nome:'Coroa e pinhão Scania R660',    tipo:'Diferencial', marca:'Scania',        modelo:'Série R',           estado:'Nova',  preco:21500, disponibilidade:'Disponível',   foto:''}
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
  if (!PLANILHA_CSV) return {pecas:PECAS_EXEMPLO, exemplo:true};
  try{
    const r=await fetch(PLANILHA_CSV,{cache:'no-store'});
    return {pecas:lerCSV(await r.text()), exemplo:false};
  }catch(e){
    console.warn('Não consegui ler a planilha, mostrando exemplos.',e);
    return {pecas:PECAS_EXEMPLO, exemplo:true};
  }
}
