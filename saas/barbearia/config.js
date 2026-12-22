/* =========================================================
   Fenrir Digital · SaaS Barbearia · ligação com o banco (Supabase)
   Um arquivo só para TODOS os clientes. A identidade de cada
   barbearia (logo, cores, textos, serviços) fica no banco e é
   editada na Ficha do cliente (pasta ef/), sem mexer em código.

   Aqui vai SÓ a URL do projeto e a chave PÚBLICA
   (sb_publishable_... ou a antiga "anon"). NUNCA cole a chave
   secreta (sb_secret_... ou service_role): as telas se recusam
   a abrir se isso acontecer.
   ========================================================= */
window.EF_SAAS = {
  SUPABASE_URL: 'https://tjvotfcozlxdnaathxfd.supabase.co',          // ex.: 'https://abcdefghijkl.supabase.co'
  SUPABASE_CHAVE_PUBLICA: 'sb_publishable_qpqJiSmyaCT1bbmpYrDs-A_EvuQovAe',  // ex.: 'sb_publishable_...'

  // Subdomínio por cliente: com DOMINIO_BASE = 'efcriacoes.com.br',
  // o endereço staizak.efcriacoes.com.br abre a barbearia "staizak".
  // Sem domínio próprio, use o link com ?b=staizak
  DOMINIO_BASE: '',
  LOJA_PADRAO: '',             // opcional: loja aberta quando o link não diz qual
  // Chave PÚBLICA do aviso no celular (gerada uma vez: npx web-push generate-vapid-keys). Vazia = cartão mostra "ainda não ligado".
  VAPID_PUBLIC_KEY: 'BFe7dwzIGXnIz2KR1GqTYiL2nDunF1-xgDq-UWeBoyVbgu2V0cQe-F581rfAe-WfM089bdXkyDlGZgNgAtb7qXg',
  EF_WHATSAPP: '5542991339702'            // WhatsApp da EF (com DDD): botão "Quero no meu negócio" da demonstração
};
