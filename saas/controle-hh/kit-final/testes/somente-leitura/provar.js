#!/usr/bin/env node
// Prova de que o Controle de HH só LÊ os dados do SIL e não altera nada.
// Pode rodar na fábrica, na frente da TI:  node testes/somente-leitura/provar.js [pasta-do-sil]
// Sem pasta, usa uma pasta de teste. Com banco do SIL configurado (variáveis SIL_TESTE_*), confere o usuário do banco.
// Este teste não grava nada na pasta do SIL: ele tira uma "impressão digital" antes e depois e compara.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const raiz = path.resolve(__dirname, '../..');
const coletor = path.join(raiz, 'nodered/coletor');
const trava = require(path.join(coletor, 'trava-sil.js'));
const { consultaSegura, conexaoSil } = require(path.join(coletor, 'leitores.js'));

let ok = 0, falhou = 0, pulado = 0;
const linha = (s, t) => console.log(`${s === 'ok' ? '✔' : s === 'pulo' ? '–' : '✘'} ${t}`);
const certo = (c, t) => { if (c) { ok++; linha('ok', t); } else { falhou++; linha('x', t); } };
const pulo = t => { pulado++; linha('pulo', t); };

function impressao(pasta) { // nomes, tamanhos, datas e conteúdo de tudo dentro da pasta
  const h = crypto.createHash('sha256');
  (function ir(p) {
    for (const n of fs.readdirSync(p).sort()) {
      const f = path.join(p, n), st = fs.statSync(f);
      h.update(`${path.relative(pasta, f)}|${st.isDirectory()}|${st.size}|${st.mtimeMs}\n`);
      if (st.isDirectory()) ir(f); else h.update(fs.readFileSync(f));
    }
  })(pasta);
  return h.digest('hex');
}

async function principal() {
  let pasta = process.argv[2];
  if (!pasta) {
    pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'sil-teste-'));
    fs.writeFileSync(path.join(pasta, 'relatorio-08-12.xlsx'), 'conteúdo de teste');
    fs.mkdirSync(path.join(pasta, 'antigos')); fs.writeFileSync(path.join(pasta, 'antigos', 'r.xlsx'), 'x');
    console.log(`Pasta de teste: ${pasta}`);
  } else console.log(`Pasta do SIL: ${pasta}`);
  pasta = path.resolve(pasta);
  const antes = impressao(pasta);

  console.log('\n1. Trava dentro do programa (vale no Docker e na instalação direta)');
  trava.travar(pasta);
  // usa o primeiro .xlsx que existir na pasta (o nome do relatório muda a cada dia)
  const xlsx = fs.readdirSync(pasta).find(n => n.toLowerCase().endsWith('.xlsx') && fs.statSync(path.join(pasta, n)).isFile());
  if (!xlsx) { console.log('✘ Nenhum .xlsx na pasta. Coloque um relatório do SIL nela e rode de novo.'); process.exit(1); }
  const sub = fs.readdirSync(pasta).find(n => fs.statSync(path.join(pasta, n)).isDirectory());
  const alvo = path.join(pasta, xlsx), novo = path.join(pasta, 'novo.txt');
  const tentativas = {
    'criar arquivo': () => fs.writeFileSync(novo, 'x'),
    'acrescentar em arquivo': () => fs.appendFileSync(alvo, 'x'),
    'renomear arquivo': () => fs.renameSync(alvo, alvo + '.bak'),
    'mover arquivo para fora': () => fs.renameSync(alvo, path.join(os.tmpdir(), 'fora.xlsx')),
    'apagar arquivo': () => fs.unlinkSync(alvo),
    'apagar pasta': () => fs.rmSync(path.join(pasta, sub || 'inexistente'), { recursive: true }),
    'criar pasta': () => fs.mkdirSync(path.join(pasta, 'nova')),
    'copiar para dentro': () => fs.copyFileSync(__filename, novo),
    'abrir para gravar': () => fs.openSync(alvo, 'r+'),
    'mudar data do arquivo': () => fs.utimesSync(alvo, new Date(), new Date()),
    'mudar permissão': () => fs.chmodSync(alvo, 0o777),
    'cortar arquivo': () => fs.truncateSync(alvo, 0),
    'gravar por fluxo': () => fs.createWriteStream(novo)
  };
  for (const [nome, f] of Object.entries(tentativas)) {
    let codigo = null; try { f(); } catch (e) { codigo = e.code; }
    certo(codigo === 'EHH_SO_LEITURA', `${nome}: recusado`);
  }
  let promessa = null; try { await fs.promises.writeFile(novo, 'x'); } catch (e) { promessa = e.code; }
  certo(promessa === 'EHH_SO_LEITURA', 'gravar pela forma assíncrona: recusado');
  let leu = false; try { fs.readdirSync(pasta); fs.readFileSync(alvo); fs.statSync(alvo); leu = true; } catch (_) {}
  certo(leu, 'ler a pasta e os arquivos continua funcionando');

  console.log('\n2. Consultas ao banco do SIL: só SELECT');
  const ruins = ['UPDATE ordens SET horas = 0', 'DELETE FROM ordens', 'SELECT 1; DROP TABLE ordens', 'INSERT INTO x VALUES (1)',
    'WITH a AS (DELETE FROM ordens RETURNING *) SELECT * FROM a', 'SELECT * INTO copia FROM ordens', 'TRUNCATE ordens', 'EXEC sp_apagar', 'SELECT * FROM ordens FOR UPDATE'];
  for (const q of ruins) certo(consultaSegura(q) !== null, `recusada: ${q}`);
  certo(consultaSegura("SELECT ordem, horas FROM ordens WHERE obs = 'delete'") === null, 'aceita: SELECT comum (mesmo com a palavra delete num texto)');

  console.log('\n3. Usuário do banco do SIL');
  const bancos = [['SIL_TESTE_USUARIO_LEITURA', true], ['SIL_TESTE_USUARIO_ESCRITA', false]];
  if (!process.env.SIL_TESTE_HOST) pulo('sem banco configurado (SIL_TESTE_HOST); na fábrica o coletor confere isso sozinho antes de ler');
  for (const [v, deveSerSoLeitura] of bancos) {
    if (!process.env.SIL_TESTE_HOST || !process.env[v]) continue;
    const [usuario, senha] = process.env[v].split(':');
    process.env.SIL_BANCO_SENHA = senha || '';
    const c = conexaoSil({ banco_motor: process.env.SIL_TESTE_MOTOR || 'postgres', banco_host: process.env.SIL_TESTE_HOST,
      banco_porta: process.env.SIL_TESTE_PORTA, banco_base: process.env.SIL_TESTE_BASE, banco_usuario: usuario });
    try {
      const motivos = await c.permissoes();
      certo(deveSerSoLeitura ? motivos.length === 0 : motivos.length > 0,
        `${usuario}: ${motivos.length ? 'tem direito de alterar (' + motivos.join('; ') + '), o coletor se recusa a ler' : 'só leitura, o coletor aceita'}`);
      let bloqueou = false;
      let msg = '';
      try { await c.consultar("UPDATE ordens SET obs = obs WHERE CAST(:marca AS text) IS NOT NULL AND CAST(:limite AS int) IS NOT NULL", '', 1); } catch (e) { msg = e.message; bloqueou = /read-only|somente leitura|only|permission|permissão/i.test(e.message); }
      if (!bloqueou) console.log('   resposta do banco:', msg || 'a alteração passou');
      certo(bloqueou, `${usuario}: mesmo uma alteração forçada é barrada pela própria conexão`);
    } catch (e) { falhou++; linha('x', `${usuario}: não consegui conectar (${e.message})`); }
    await c.fechar();
  }

  console.log('\n4. Montagem da pasta no Docker');
  let docker = null; try { docker = execFileSync('docker', ['ps', '--filter', 'name=coletor', '--format', '{{.Names}}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0]; } catch (_) {}
  if (!docker) pulo('coletor no Docker não está rodando aqui; na instalação direta vale a trava do item 1');
  else {
    let saida = ''; try { execFileSync('docker', ['exec', docker, 'touch', '/dados-sil/.teste-hh'], { stdio: 'pipe' }); } catch (e) { saida = String(e.stderr); }
    certo(/read-only/i.test(saida), `dentro do contêiner ${docker}, a pasta do SIL é só de leitura`);
  }

  console.log('\n5. A pasta do SIL ficou igual');
  certo(impressao(pasta) === antes, 'impressão digital antes e depois é a mesma: nada foi criado, mudado ou apagado');
  console.log(`\nResultado: ${ok} certos, ${falhou} falhas, ${pulado} pulados.`);
  process.exit(falhou ? 1 : 0);
}
principal().catch(e => { console.error(e); process.exit(1); });
