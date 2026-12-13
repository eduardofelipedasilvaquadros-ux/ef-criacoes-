#!/usr/bin/env bash
# Modo suporte da VM Controle de HH. A TI liga e desliga o acesso remoto de suporte.
# Uso: modo-suporte.sh ligar <minutos> | desligar | estado
# O acesso é só por chave (a TI instala a chave pública em /etc/controle-hh/suporte.pub),
# nunca por senha, e é desligado sozinho ao fim do prazo.
set -euo pipefail
USUARIO=suporte
CHAVE_PUB=/etc/controle-hh/suporte.pub
ARQ_SSHD=/etc/ssh/sshd_config.d/controle-hh-suporte.conf
LOG=/var/log/controle-hh-suporte.log
UNIDADE=controle-hh-suporte-fim
registrar() { echo "$(date -Iseconds) $*" >> "$LOG"; }

[ "$(id -u)" -eq 0 ] || { echo "Rode com sudo."; exit 1; }
touch "$LOG"; chmod 600 "$LOG"

case "${1:-estado}" in
  ligar)
    MIN="${2:?Informe os minutos de acesso, ex.: 60}"
    [[ "$MIN" =~ ^[0-9]+$ ]] && [ "$MIN" -ge 5 ] && [ "$MIN" -le 240 ] || { echo "Use entre 5 e 240 minutos."; exit 1; }
    [ -s "$CHAVE_PUB" ] || { echo "Falta a chave pública em $CHAVE_PUB. A TI instala a chave antes de ligar."; exit 1; }
    id "$USUARIO" >/dev/null 2>&1 || useradd -m -s /bin/bash "$USUARIO"
    passwd -l "$USUARIO" >/dev/null
    install -d -m 700 -o "$USUARIO" -g "$USUARIO" "/home/$USUARIO/.ssh"
    install -m 600 -o "$USUARIO" -g "$USUARIO" "$CHAVE_PUB" "/home/$USUARIO/.ssh/authorized_keys"
    printf 'Match User %s\n    PasswordAuthentication no\n    PubkeyAuthentication yes\n    AllowTcpForwarding no\n    X11Forwarding no\n' "$USUARIO" > "$ARQ_SSHD"
    systemctl reload ssh 2>/dev/null || systemctl reload sshd
    # sudo do suporte: só os comandos de diagnóstico e de modo suporte, com registro
    printf '%s ALL=(root) NOPASSWD: /usr/local/sbin/controle-hh-modo-suporte, /usr/local/sbin/controle-hh-pacote-diagnostico\n' "$USUARIO" > /etc/sudoers.d/controle-hh-suporte
    chmod 440 /etc/sudoers.d/controle-hh-suporte
    systemctl stop "$UNIDADE.timer" 2>/dev/null || true
    systemd-run --unit="$UNIDADE" --on-active="${MIN}m" /usr/local/sbin/controle-hh-modo-suporte desligar >/dev/null
    registrar "LIGADO por ${MIN} min (por $(logname 2>/dev/null || echo desconhecido))"
    echo "Acesso de suporte ligado por $MIN minutos. Desliga sozinho ao fim do prazo."
    ;;
  desligar)
    rm -f "/home/$USUARIO/.ssh/authorized_keys" /etc/sudoers.d/controle-hh-suporte "$ARQ_SSHD"
    systemctl reload ssh 2>/dev/null || systemctl reload sshd || true
    systemctl stop "$UNIDADE.timer" 2>/dev/null || true
    registrar "DESLIGADO"
    echo "Acesso de suporte desligado."
    ;;
  estado)
    if [ -f "$ARQ_SSHD" ]; then echo "LIGADO"; else echo "DESLIGADO"; fi
    ;;
  *) echo "Uso: $0 ligar <minutos> | desligar | estado"; exit 1 ;;
esac
