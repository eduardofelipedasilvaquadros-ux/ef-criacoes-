#!/usr/bin/env node
'use strict';
// Página de aviso enquanto a licença está suspensa. Ocupa as portas dos painéis e da configuração e só mostra o aviso.
// Nada é apagado: o banco e os backups continuam no computador. Sai sozinho quando o guardião reativa.
const http = require('http'), fs = require('fs'), path = require('path');
const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const motivo = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'licenca-estado.json'), 'utf8')).mensagem || ''; } catch { return ''; } };
const pagina = () => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Controle de HH pausado</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1720;color:#e8eef5;font-family:system-ui,sans-serif">
<main style="max-width:520px;padding:32px;text-align:center"><h1 style="font-size:24px">Controle de HH pausado</h1>
<p>A licença desta instalação está suspensa, então a coleta e os painéis estão parados.</p>
${motivo() ? `<p style="opacity:.8">${esc(motivo())}</p>` : ''}
<p><b>Nenhum dado foi apagado.</b> Tudo volta a funcionar sozinho quando a licença for reativada.</p>
<p style="opacity:.7">Fale com o fornecedor do Controle de HH.</p></main></body></html>`;
for (const p of process.argv.slice(2).map(Number).filter(Boolean))
  http.createServer((q, r) => { r.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'retry-after': '300' }); r.end(pagina()); })
    .on('error', e => console.error(`porta ${p}: ${e.message}`)).listen(p);
