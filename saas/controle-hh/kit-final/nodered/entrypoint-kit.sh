#!/bin/bash
# Prepara as pastas e inicia o Node-RED com o fluxo e as configurações do kit.
mkdir -p /dados/entrada /dados/processados /dados/erros /dados/config
# Garante que o usuário do Node-RED possa ler e mover os relatórios (em pasta de rede pode não se aplicar)
chown node-red:node-red /dados /dados/entrada /dados/processados /dados/erros /dados/config 2>/dev/null || true
chown -R node-red:node-red /data 2>/dev/null || true
cp /usr/src/node-red/settings-kit.js /data/settings.js
cp /usr/src/node-red/flows-kit.json /data/flows.json
chown node-red:node-red /data/settings.js /data/flows.json
cd /usr/src/node-red
exec su node-red -s /bin/bash -c "exec npm --no-update-notifier --no-fund start --cache /data/.npm -- --userDir /data"
