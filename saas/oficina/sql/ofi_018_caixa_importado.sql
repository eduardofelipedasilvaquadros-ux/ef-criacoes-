-- ofi_018: lançamentos de caixa trazidos de planilha (extrato do sistema antigo)
-- ref_externa guarda o código do lançamento de origem; reimportar não duplica.
alter table public.movimentos add column if not exists ref_externa text;
create unique index if not exists movimentos_ref_externa_uk
  on public.movimentos (barbearia_id, ref_externa) where ref_externa is not null;

-- formas de pagamento: entram cheque e "outro" (ex.: "A combinar")
do $$ declare r record; begin
  for r in select conname from pg_constraint
           where conrelid = 'public.movimentos'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%forma%' loop
    execute format('alter table public.movimentos drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.movimentos add constraint movimentos_forma_check
  check (forma = any (array['pix','dinheiro','debito','credito','boleto','transferencia','cheque','outro']));
