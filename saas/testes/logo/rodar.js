/* Roda o teste das 10 logos no Chrome sem janela e sai com erro se alguma falhar.
   Uso (na raiz do repo):  npx playwright install chromium   (uma vez)
                           node saas/testes/logo/rodar.js [print.png]
   Também dá para abrir saas/testes/logo/ no navegador e ver o resultado na tela. */
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const raiz = path.resolve(__dirname, "../../..");
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((q, s) => {
  const f = path.join(raiz, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
  if (!f.startsWith(raiz) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { "Content-Type": tipos[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(s);
}).listen(0, async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const p = await b.newPage({ viewport: { width: 760, height: 900 } });
  await p.goto(`http://localhost:${srv.address().port}/saas/testes/logo/`);
  await p.waitForFunction(() => window.RESULTADO, null, { timeout: 120000 });
  const r = await p.evaluate(() => window.RESULTADO); if (process.env.DEP) console.log(JSON.stringify(await p.evaluate(() => window.DEP)));
  if (process.argv[2]) await p.screenshot({ path: process.argv[2], fullPage: true });
  await b.close(); srv.close();
  if (r.erro) { console.log("ERRO:", r.erro); process.exit(2); }
  for (const x of r) console.log((x.ok ? "ok    " : "FALHOU") + "  " + x.nome + (x.falhas.length ? "  -> " + x.falhas.join("; ") : "") +
    `  [cortado ${(x.corte * 100).toFixed(2)}%, borda ${(x.borda * 100).toFixed(2)}%, ${x.preset} ${x.modo}]`);
  process.exit(r.some(x => !x.ok) ? 1 : 0);
});
