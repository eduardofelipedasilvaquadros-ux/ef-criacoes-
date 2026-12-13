#!/bin/sh
# Define a senha do usuário só de leitura do Grafana a partir do arquivo .env
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -c "ALTER ROLE grafana_leitura PASSWORD '${GRAFANA_DB_SENHA:-troque_esta_senha}';"
