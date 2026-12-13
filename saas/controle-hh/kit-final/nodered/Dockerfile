FROM nodered/node-red:4.0
# Coletor: leitura dos .xlsx do SIL e gravação no PostgreSQL
COPY --chown=node-red:node-red coletor/package.json coletor/package-lock.json /usr/src/node-red/coletor/
RUN cd /usr/src/node-red/coletor && npm ci --omit=dev --no-audit --no-fund --fetch-retries=5 --fetch-timeout=120000 \
 && node -e "require('exceljs');require('pg');require('mssql');console.log('dependencias ok')"
COPY --chown=node-red:node-red coletor/coletor.js coletor/abas.js coletor/leitores.js coletor/trava-sil.js coletor/leituras.sql /usr/src/node-red/coletor/
COPY --chown=node-red:node-red web /usr/src/node-red/web
COPY --chown=node-red:node-red settings.js /usr/src/node-red/settings-kit.js
COPY --chown=node-red:node-red flows.json /usr/src/node-red/flows-kit.json
COPY --chown=node-red:node-red entrypoint-kit.sh /usr/src/node-red/entrypoint-kit.sh
USER root
ENTRYPOINT ["/bin/bash", "/usr/src/node-red/entrypoint-kit.sh"]
