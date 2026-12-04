/* =========================================================
   C&M AUTOPEÇAS · ligação com o banco de peças (Supabase)
   Aqui vai SÓ a URL do projeto e a chave PÚBLICA
   (sb_publishable_... ou a antiga "anon"). Ela pode ficar
   no site porque o banco só deixa o público LER as peças
   visíveis; quem altera é só a conta admin (regras RLS).
   NUNCA cole aqui a chave secreta (sb_secret_... ou
   service_role). O painel se recusa a abrir se isso acontecer.
   Com os campos vazios, o catálogo mostra a lista fixa do pecas.js.
   ========================================================= */
window.CM_CONFIG = {
  SUPABASE_URL: '',            // ex.: 'https://abcdefghijkl.supabase.co'
  SUPABASE_CHAVE_PUBLICA: '',  // ex.: 'sb_publishable_...'
  TURNSTILE_SITEKEY: ''        // opcional: anti-robô Cloudflare no login
};
