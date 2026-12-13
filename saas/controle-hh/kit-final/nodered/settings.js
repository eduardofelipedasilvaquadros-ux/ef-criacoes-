// Configuração do Node-RED do kit Controle de HH
// Caminhos: no Docker ficam os padrões; na instalação sem Docker o assistente define as variáveis.
const path = require('path');
const DIR_COLETOR = process.env.COLETOR_DIR || '/usr/src/node-red/coletor';
const DIR_WEB = process.env.WEB_DIR || '/usr/src/node-red/web';
const PASTA_DADOS = process.env.PASTA_DADOS || '/dados';
const coletor = require(path.join(DIR_COLETOR, 'coletor.js'));
const leitores = require(path.join(DIR_COLETOR, 'leitores.js'));
let adminAuth;
if (process.env.EDITOR_SENHA) {
  let bcrypt;
  try { bcrypt = require('bcryptjs'); } catch (e) { bcrypt = require(path.join(process.env.NODE_RED_DIR || '/usr/src/node-red', 'node_modules/bcryptjs')); }
  adminAuth = { type: 'credentials', users: [{ username: 'admin', password: bcrypt.hashSync(process.env.EDITOR_SENHA, 8), permissions: '*' }] };
}
module.exports = {
  flowFile: 'flows.json',
  credentialSecret: process.env.NODE_RED_CREDENTIAL_SECRET || false,
  uiPort: Number(process.env.PORTA_COLETOR) || 1880,
  uiHost: process.env.ENDERECO_COLETOR || undefined,
  httpAdminRoot: '/editor',            // editor de fluxos (só administrador)
  httpNodeRoot: '/',                   // API usada pela página de configuração
  httpStatic: DIR_WEB, // página de configuração em http://servidor:1880/
  apiMaxLength: '50mb',
  adminAuth,
  diagnostics: { enabled: false },
  telemetry: { enabled: false },
  editorTheme: { projects: { enabled: false }, tours: false },
  logging: { console: { level: 'info', metrics: false, audit: false } },
  functionGlobalContext: { coletor, leitores, pool: coletor.novoPool(), pastaBase: PASTA_DADOS },
  functionExternalModules: false
};
