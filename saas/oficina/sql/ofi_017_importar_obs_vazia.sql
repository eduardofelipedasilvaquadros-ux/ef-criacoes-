-- ofi_017: OS importada sem observação grava texto vazio (obs_interna é not null).
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.ofi_importar_lote(uuid,jsonb,jsonb)'::regprocedure) into d;
  n := replace(d, $q$nullif(left(btrim(coalesce(_ofi_txt(r, 'obs', 900), '')), 1000), '')$q$, $q$left(btrim(coalesce(_ofi_txt(r, 'obs', 900), '')), 1000)$q$);
  if n = d then raise exception 'trecho de obs_interna nao encontrado'; end if;
  execute n;
end $$;
