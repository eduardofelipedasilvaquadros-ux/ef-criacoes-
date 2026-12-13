#!/bin/sh
# Copia os painéis do kit, trocando os endereços das páginas de configuração e de Diagnóstico, e inicia o Grafana.
mkdir -p /var/lib/grafana/dashboards
for f in /modelos-paineis/*.json; do
  sed -e "s#\${URL_CONFIG}#${URL_CONFIG}#g" -e "s#\${URL_DIAGNOSTICO}#${URL_DIAGNOSTICO}#g" "$f" > "/var/lib/grafana/dashboards/$(basename "$f")"
done
exec /run.sh
