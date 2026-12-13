#!/bin/sh
# Abre a tela do assistente de instalação do Controle de HH (só neste computador).
cd "$(dirname "$0")" || exit 1
if [ ! -f assistente.json ]; then
  echo "Falta o arquivo assistente.json. Copie assistente.exemplo.json, renomeie e preencha com a TI."
  exit 1
fi
command -v node >/dev/null 2>&1 || { echo "Falta o Node.js 18 ou mais novo neste computador. A TI instala o oficial (nodejs.org) e roda de novo."; exit 1; }
# primeira vez: baixa as bibliotecas do assistente e do guardião (precisa de internet ou do proxy da fábrica)
for d in . ../guardiao; do
  if [ ! -d "$d/node_modules" ]; then
    echo "Preparando $d (só na primeira vez)..."
    (cd "$d" && npm ci --omit=dev --no-audit --no-fund) || { echo "Não consegui baixar as bibliotecas em $d. Sem internet: copie a pasta node_modules de um computador com internet (rode npm ci --omit=dev lá) para $d."; exit 1; }
  fi
done
exec node assistente.js tela
