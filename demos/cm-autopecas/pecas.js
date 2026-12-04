/* =========================================================
   CATÁLOGO DA C&M AUTOPEÇAS
   Com o Supabase configurado em config.js, as peças vêm do
   banco e o cliente atualiza pelo painel (admin/).
   Sem configuração, o site usa a lista fixa abaixo.
   ========================================================= */

const WHATSAPP = '5542999187331';

/* Peças enviadas pelo cliente (texto no mesmo modelo que ele usa). Atualizado em 04/12/2026 */
const PECAS_EXEMPLO = [
  {codigo:'1465288', nome:'Balancin Unidade Scania S4/S5 1465288 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/balancin-unidade-1465288.png'},
  {codigo:'1438755', nome:'Balancin Escape Scania S4/S5 1438755 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/balancin-escape-1438755.png'},
  {codigo:'1438757', nome:'Balancin Admissao Scania S4/S5 1438757 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/balancin-admissao-1438757.png'},
  {codigo:'1540120', nome:'Rolete Unidade Comando Scania S5 1540120 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/rolete-unidade-1540120.png'},
  {codigo:'1891692', nome:'Rolete Valvula Comando Scania S4/S5 1891692 Original Usado', tipo:'Motor', marca:'Scania', modelo:'Série 4 / Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/rolete-valvula-1891692.png'},
  {codigo:'2092020', nome:'Pistão Scania DSC13 S5 Antigo 2092020 Original Usado', tipo:'Motor', marca:'Scania', modelo:'DSC13 · Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao-antigo-2092020.png'},
  {codigo:'1783535', nome:'Pistão Scania DSC13 Moderno 1783535 Original Usado', tipo:'Motor', marca:'Scania', modelo:'DSC13', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao-moderno-1783535.png'},
  {codigo:'2642863', nome:'Pistão Scania DSC13 S5 Moderno 2642863 Original Usado', tipo:'Motor', marca:'Scania', modelo:'DSC13 · Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/pistao-ilustrativo-2642863.png', ilustrativa:true},
  {codigo:'1538038', nome:'Biela Scania R380/R420 1538038 Original Usada', tipo:'Motor', marca:'Scania', modelo:'R380 / R420', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/biela-1538038.png'},
  {codigo:'1763438', nome:'Engrenagem Comando Scania S5 1763438 Original Usada', tipo:'Motor', marca:'Scania', modelo:'Série 5', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-comando-1763438.png'},
  {codigo:'1466704', nome:'Engrenagem Virabrequim Scania DSC12 1466704 Original Usada', tipo:'Motor', marca:'Scania', modelo:'DSC12', estado:'Usada', preco:0, disponibilidade:'Disponível', foto:'fotos/engrenagem-virabrequim-1466704.png'}
];

/* Só as colunas que o catálogo usa (o banco também só libera essas ao público) */
const CAMPOS_PUBLICOS = 'codigo,nome,tipo,marca,modelo,estado,preco,disponibilidade,foto,ilustrativa';

async function carregarPecas(){
  const c = window.CM_CONFIG || {};
  if (!c.SUPABASE_URL || !c.SUPABASE_CHAVE_PUBLICA) return {pecas:PECAS_EXEMPLO, exemplo:false};
  try{
    const url = c.SUPABASE_URL.replace(/\/+$/,'') + '/rest/v1/pecas?select=' + CAMPOS_PUBLICOS + '&order=ordem.asc,codigo.asc';
    const r = await fetch(url, {headers:{apikey:c.SUPABASE_CHAVE_PUBLICA}, cache:'no-store'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const dados = await r.json();
    if (!Array.isArray(dados)) throw new Error('resposta inesperada');
    return {pecas:dados.map(p => ({...p, preco:Number(p.preco)||0})), exemplo:false};
  }catch(e){
    console.warn('Não consegui ler as peças do banco.', e);
    return {pecas:[], erro:true};
  }
}
