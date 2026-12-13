#!/usr/bin/env bash
# Gera um pacote de diagnóstico da VM Controle de HH para enviar ao suporte.
# Não inclui dados de produção, senhas, chaves nem o código de licença.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Rode com sudo."; exit 1; }
DATA=$(date +%Y%m%d-%H%M%S)
TMP=$(mktemp -d /var/tmp/diag.XXXXXX)
D="$TMP/controle-hh-diagnostico-$DATA"
mkdir -p "$D"
KIT=/opt/controle-hh/kit/controle-hh
# Remove linhas com possíveis segredos (senha, token, chave, código)
limpar() { grep -iv -E 'senha|password|token|secret|chave|key=|licen[cç]a|credencial' || true; }

{
  echo "data: $(date -Iseconds)"; echo "kit: $(cat /opt/controle-hh/VERSAO 2>/dev/null || echo ?)"
  echo "sistema: $(. /etc/os-release && echo "$PRETTY_NAME")"; echo "kernel: $(uname -r)"
  echo "docker: $(docker --version 2>/dev/null || echo ausente)"
  echo "uptime: $(uptime -p)"
} > "$D/versoes.txt"
df -h > "$D/disco.txt"; free -h > "$D/memoria.txt"
systemctl status controle-hh-primeira-execucao docker --no-pager > "$D/servicos.txt" 2>&1 || true
# Montagem da pasta do SIL: só o estado, nunca o conteúdo
{ findmnt -no SOURCE,TARGET,FSTYPE,OPTIONS /mnt/sil 2>/dev/null || echo "/mnt/sil não montado"; } | sed 's/username=[^,]*//' > "$D/montagem-sil.txt"
# Estado dos contêineres e logs recentes, sem linhas sensíveis
( cd "$KIT" 2>/dev/null && docker compose ps -a ) > "$D/contenores.txt" 2>&1 || true
for s in banco coletor paineis; do
  ( cd "$KIT" && docker compose logs --no-color --tail 300 "$s" 2>&1 ) | limpar > "$D/log-$s.txt" 2>/dev/null || true
done
# Presença da licença, sem mostrar o código
[ -s /etc/controle-hh/licenca ] && echo "licença: instalada" > "$D/licenca.txt" || echo "licença: ausente" > "$D/licenca.txt"
[ -f /var/log/controle-hh-suporte.log ] && tail -200 /var/log/controle-hh-suporte.log > "$D/acessos-suporte.txt" || true

tar -C "$TMP" -czf "/var/tmp/controle-hh-diagnostico-$DATA.tar.gz" "controle-hh-diagnostico-$DATA"
chmod 600 "/var/tmp/controle-hh-diagnostico-$DATA.tar.gz"
sha256sum "/var/tmp/controle-hh-diagnostico-$DATA.tar.gz" > "/var/tmp/controle-hh-diagnostico-$DATA.sha256"
rm -rf "$TMP"
echo "Pacote gerado: /var/tmp/controle-hh-diagnostico-$DATA.tar.gz"
