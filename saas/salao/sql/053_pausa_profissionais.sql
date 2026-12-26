-- =====================================================================
-- 053 · Pausa livre e várias profissionais (trechos por serviço)
-- Rodar SÓ no banco local de teste (salao_teste) até a dona validar.
-- Não rodar no ef-saas sem o registro em /channel_private/banco-no-ar.md.
--
-- Serviço pode ter trechos em barbearias.servicos[].trechos:
--   [{"min":60},{"pausa":40},{"min":50,"prof":"bia"}]
--   min   = trecho de trabalho (ocupa a profissional)
--   pausa = tempo sem ocupar ninguém (ex.: química agindo)
--   prof  = profissional deste trecho (opcional; padrão = a do atendimento)
-- Sem "trechos" o serviço é igual a hoje: um trecho de "duracao" minutos.
-- A duração total do serviço (duracao) deve ser a soma de min + pausa.
-- =====================================================================

-- 1) Uma reserva/agendamento passa a ter várias linhas de ocupação.
alter table public.ocupacoes drop constraint if exists ocupacoes_agendamento_id_key;
alter table public.ocupacoes drop constraint if exists ocupacoes_reserva_id_key;
create index if not exists ocupacoes_agendamento on public.ocupacoes(agendamento_id);
create index if not exists ocupacoes_reserva on public.ocupacoes(reserva_id);

-- 2) Trechos de trabalho de um serviço, com o deslocamento a partir do início.
create or replace function public._segmentos(p_servicos jsonb, p_servico text, p_dur int)
returns table(seq int, off int, dur int, prof text)
language plpgsql immutable set search_path = public as $$
declare s jsonb; t jsonb; o int := 0; n int := 0; m int; pa int;
begin
  select x into s from jsonb_array_elements(case when jsonb_typeof(p_servicos) = 'array' then p_servicos else '[]'::jsonb end) x
   where x->>'id' = p_servico limit 1;
  if s is null or jsonb_typeof(s->'trechos') is distinct from 'array' or jsonb_array_length(s->'trechos') = 0 then
    seq := 0; off := 0; dur := p_dur; prof := null; return next; return;
  end if;
  for t in select * from jsonb_array_elements(s->'trechos') loop
    m := coalesce((t->>'min')::int, 0);
    pa := coalesce((t->>'pausa')::int, 0);
    if m < 0 or pa < 0 then raise exception 'TRECHO_INVALIDO'; end if;
    if m > 0 then
      n := n + 1; seq := n; off := o; dur := m; prof := nullif(t->>'prof', ''); return next;
    end if;
    o := o + m + pa;
  end loop;
end $$;

-- 3) Gatilhos: uma linha por trecho de trabalho (mesma trava de horário duplo, linha a linha).
create or replace function public._sync_ocupacao_agendamento() returns trigger
language plpgsql security definer set search_path = public as $$
declare ini int; sg record;
begin
  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status and new.data = old.data and new.hora = old.hora
     and new.duracao = old.duracao and new.barbeiro_id = old.barbeiro_id
     and new.sinal_expira_em is not distinct from old.sinal_expira_em
     and new.sinal_avisado_em is not distinct from old.sinal_avisado_em then
    return new;                                   -- mudou só pagamento, aviso etc.
  end if;
  delete from ocupacoes where agendamento_id = new.id;
  if new.status in ('aguardando_sinal','agendado','chegou','atendendo','concluido') then
    ini := extract(hour from new.hora)::int * 60 + extract(minute from new.hora)::int;
    for sg in select * from _segmentos((select servicos from barbearias where id = new.barbearia_id), new.servico_id, new.duracao) loop
      insert into ocupacoes (barbearia_id, barbeiro_id, data, ini_min, fim_min, faixa, agendamento_id, expira_em)
      values (new.barbearia_id, coalesce(sg.prof, new.barbeiro_id), new.data, ini + sg.off, ini + sg.off + sg.dur,
              tsrange(new.data + new.hora + make_interval(mins => sg.off), new.data + new.hora + make_interval(mins => sg.off + sg.dur)), new.id,
              case when new.status = 'aguardando_sinal' and new.sinal_avisado_em is null then new.sinal_expira_em end);
    end loop;
  end if;
  return new;
end $$;

create or replace function public._sync_ocupacao_reserva() returns trigger
language plpgsql security definer set search_path = public as $$
declare ini int := extract(hour from new.hora)::int * 60 + extract(minute from new.hora)::int; sg record;
begin
  for sg in select * from _segmentos((select servicos from barbearias where id = new.barbearia_id), new.servico_id, new.duracao) loop
    insert into ocupacoes (barbearia_id, barbeiro_id, data, ini_min, fim_min, faixa, reserva_id, expira_em)
    values (new.barbearia_id, coalesce(sg.prof, new.barbeiro_id), new.data, ini + sg.off, ini + sg.off + sg.dur,
            tsrange(new.data + new.hora + make_interval(mins => sg.off), new.data + new.hora + make_interval(mins => sg.off + sg.dur)), new.id, new.expira_em);
  end loop;
  return new;
end $$;
