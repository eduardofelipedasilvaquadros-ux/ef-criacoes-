-- ofi_016: a OS trazida de outro sistema entra como uma OS comum.
-- Antes a observação interna ganhava "Importada do sistema anterior (OS nº ...)".
-- O número antigo continua guardado em ofi_os.origem_ref (não aparece no painel).
do $mig$
declare d text;
begin
  d := pg_get_functiondef('ofi_importar_lote(uuid,jsonb,jsonb)'::regprocedure);
  d := replace(d,
    $r$left(btrim('Importada do sistema anterior (OS nº ' || x_ref || '). ' || _ofi_txt(r, 'obs', 900)), 1000)$r$,
    $r$nullif(left(btrim(coalesce(_ofi_txt(r, 'obs', 900), '')), 1000), '')$r$);
  if position('Importada do sistema anterior' in d) > 0 then
    raise exception 'trecho não encontrado';
  end if;
  execute d;
end
$mig$;
