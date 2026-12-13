// Teste dos leitores com cenários simulados (dados fictícios)
const { spawn } = require('child_process');
const fs = require('fs');
const { Pool } = require('/home/user/hh/kit/nodered/coletor/node_modules/pg');
const L = require('/home/user/hh/kit/nodered/coletor/leitores.js');
const espera = ms => new Promise(r => setTimeout(r, ms));
const pool = new Pool({ host: '127.0.0.1', port: 55432, user: 'postgres', password: 'x', database: 'controle_teste' });
const sil = new Pool({ host: '127.0.0.1', port: 55432, user: 'postgres', password: 'x', database: 'sil_simulado' });
const q = async (s, p) => (await pool.query(s, p)).rows;
const est = () => L.situacao().banco.consultas?.producao_hora || {};
let falhas = 0; const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };
(async () => {
  const opc = spawn('node', ['/home/user/hh/testes-leitores/servidor-opc.js', '48400'], { stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise(r => opc.stdout.on('data', d => { if (String(d).includes('OPC pronto')) r(); }));
  await sil.query('UPDATE lentidao SET atraso_s=0');
  await L.iniciar(pool, '/tmp/tl/dados', { aoLer: r => console.log('   pasta leu:', r.map(x => `${x.nome}:${x.status}`).join(', ')) });
  // 1. alcance: 20 linhas com limite 8 → 3 leituras rápidas
  await espera(9000);
  let n = (await q('SELECT count(*)::int n FROM hh.producao_hora'))[0].n;
  ok(n === 20, `alcance inicial: ${n} de 20 linhas do SIL (limite de 8 por leitura)`);
  console.log('   estado', JSON.stringify(est()));
  // 2. SIL lento → intervalo dobra até o máximo
  await sil.query('UPDATE lentidao SET atraso_s=1.2');
  await espera(16000);
  console.log('   estado lento', JSON.stringify(est()));
  ok(est().intervalo_s >= 8, `SIL lento: intervalo subiu para ${est().intervalo_s} s`);
  // 3. SIL normal → volta ao ritmo
  await sil.query('UPDATE lentidao SET atraso_s=0');
  await espera(40000);
  console.log('   estado normal', JSON.stringify(est()));
  ok(est().intervalo_s <= 4, `SIL normal de novo: intervalo voltou para ${est().intervalo_s} s`);
  // 4. linhas novas no SIL → lidas na próxima rodada, só elas
  await sil.query(`INSERT INTO producao (linha,data_hora,turno,volume,gly,atualizado) VALUES ('591','2026-12-13 10:00','A',1200,91.5,'2026-12-13 10:05'),('592','2026-12-13 10:00','A',1100,89.2,'2026-12-13 10:05')`);
  await espera(6000);
  n = (await q('SELECT count(*)::int n FROM hh.producao_hora'))[0].n;
  ok(n === 22, `linhas novas: ${n} (esperado 22); última leitura trouxe ${est().linhas}`);
  const marca = (await q(`SELECT marca FROM hh.leitura_estado WHERE fonte='banco:producao_hora'`))[0]?.marca;
  ok(marca === '2026-12-13 10:05:00', `marca guardada: ${marca}`);
  // 5. arquivo novo na pasta → lido em segundos
  const t0 = Date.now();
  fs.copyFileSync('/home/user/hh/amostra2/relatorio_hora-a-hora_2026-12-12_FICTICIO.xlsx', '/tmp/tl/dados/entrada/relatorio_2026-12-12.xlsx');
  let lido = null;
  for (let i = 0; i < 20 && !lido; i++) { await espera(1000); lido = (await q(`SELECT status FROM hh.importacao WHERE arquivo LIKE 'relatorio_2026-12-12%'`))[0]; }
  ok(lido && lido.status !== 'erro', `arquivo novo lido em ${Math.round((Date.now() - t0) / 1000)} s (status ${lido && lido.status})`);
  // 6. parada por OPC UA
  opc.stdin.write('parar Falha de sensor\n'); await espera(2500);
  opc.stdin.write('voltar\n'); await espera(2500);
  const p = await q(`SELECT linha, inicio, fim, round(duracao_min::numeric,2) dur, equipamento, causa FROM hh.parada_opc ORDER BY inicio DESC LIMIT 1`);
  console.log('   parada', JSON.stringify(p[0]), JSON.stringify(L.situacao().opc));
  ok(p[0] && p[0].fim && p[0].causa === 'Falha de sensor', 'parada OPC UA gravada com início, fim e causa');
  // 7. consulta que altera dados é recusada
  ok(!!L.consultaSegura('DELETE FROM producao') && !!L.consultaSegura("SELECT 1; DROP TABLE x") && !L.consultaSegura("SELECT * FROM v WHERE obs = 'delete'"), 'consultas que alteram dados são recusadas');
  console.log('   registro', JSON.stringify(L.situacao().registro.slice(0, 6)));
  await L.parar(); opc.kill(); await pool.end(); await sil.end();
  console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
