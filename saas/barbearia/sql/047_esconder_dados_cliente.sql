-- 047_esconder_dados_cliente.sql (Supabase ef-saas)
-- Decisão do Eduardo (25/12): quem só digita o telefone NÃO vê mais pontos, resgates
-- nem situação de assinatura. Antes, o banco devolvia esses dados para qualquer número.
-- Não muda regra de negócio: o desconto/sinal de assinante continua sendo decidido
-- no servidor (_agendamento_assinatura, _agendamento_cliente). O painel da barbearia
-- continua vendo tudo (fidelidade_ajustar, fidelidade_resgatar, assinaturas_painel).
-- Quando o código por WhatsApp entrar (etapa 4), o cliente volta a ver o cartão
-- depois de confirmar o número.

-- 1) Entrar pelo link: cadastra/identifica o cliente, mas só devolve as regras públicas do cartão.
create or replace function public._cliente_entrar_core(p_loja text, p_nome text default null, p_telefone text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare b barbearias; c clientes; f text := _fone_cli(p_telefone); v_nome text := left(btrim(coalesce(p_nome, '')), 80);
begin
  select * into b from barbearias where ativo and nicho = 'barbearia' and (slug = lower(p_loja) or dominio = lower(p_loja)) limit 1;
  if not found then return null; end if;
  if p_telefone is null or btrim(p_telefone) = '' then
    return jsonb_build_object('fidelidade', _fid_publica(b));
  end if;
  if f is null then raise exception 'TELEFONE_INVALIDO'; end if;
  if char_length(v_nome) < 2 then raise exception 'NOME_INVALIDO'; end if;
  select * into c from clientes where barbearia_id = b.id and telefone = f;
  if not found then
    -- trava contra robô: no máximo 40 cadastros novos pelo link a cada 10 minutos por barbearia
    if (select count(*) from clientes where barbearia_id = b.id and origem = 'app' and criado_em > now() - interval '10 minutes') >= 40 then
      raise exception 'MUITAS_RESERVAS';
    end if;
    insert into clientes (barbearia_id, telefone, nome, origem) values (b.id, f, v_nome, 'app')
    on conflict (barbearia_id, telefone) do nothing returning * into c;
    if c.id is null then select * into c from clientes where barbearia_id = b.id and telefone = f; end if;
  elsif c.nome = '' then
    update clientes set nome = v_nome, atualizado_em = now() where id = c.id;
  end if;
  -- 047: sem bloco 'cliente' (pontos, resgates, assinatura) até existir confirmação do número
  return jsonb_build_object('fidelidade', _fid_publica(b));
end $$;

-- 2) "Já paguei" da assinatura: registra o aviso, mas não devolve os dados da assinatura.
create or replace function public.assinatura_informar_pix(p_loja uuid, p_telefone text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare fone text := _fone_cli(p_telefone); cli uuid; a assinaturas; b barbearias;
begin
  perform _limitar('pix', 5, 60);
  select * into b from barbearias where id = p_loja and ativo;
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  select id into cli from clientes where barbearia_id = b.id and telefone = fone;
  if cli is null then raise exception 'SEM_ASSINATURA'; end if;
  select * into a from _assin_do_cliente(cli);
  if a.id is null or a.situacao = 'cancelada' then raise exception 'SEM_ASSINATURA'; end if;
  if not coalesce((_assin_cfg(b)->>'cliente_informa_pix')::boolean, true) then raise exception 'SEM_PERMISSAO'; end if;
  -- uma vez por ciclo, para não virar spam (recusado libera de novo)
  if exists (select 1 from assinatura_pagamentos where assinatura_id = a.id and situacao = 'informado') then
    return jsonb_build_object('informado', true);
  end if;
  if (select count(*) from assinatura_pagamentos where assinatura_id = a.id and pelo_cliente
        and criado_em > now() - interval '1 day') >= 3 then raise exception 'MUITAS_RESERVAS'; end if;
  insert into assinatura_pagamentos (barbearia_id, assinatura_id, valor, forma, situacao, pelo_cliente)
  values (b.id, a.id, a.preco, 'pix', 'informado', true);
  return jsonb_build_object('informado', true);
end $$;
