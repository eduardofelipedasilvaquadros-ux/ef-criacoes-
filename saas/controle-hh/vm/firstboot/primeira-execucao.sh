#!/usr/bin/env bash
# Primeira inicialização da VM Controle de HH.
# Pede a pasta do SIL (somente leitura) e o usuário de leitura, gera as senhas do kit,
# sobe os serviços e grava o código de licença. Nenhuma senha ou licença vem da imagem.
set -euo pipefail

DESTINO=/opt/controle-hh
KIT="$DESTINO/kit/controle-hh"
ESTADO=/var/lib/controle-hh
MARCA="$ESTADO/primeira-execucao.ok"
CONFIG=/etc/controle-hh
mkdir -p "$ESTADO" "$CONFIG"
chmod 700 "$CONFIG"
[ -f "$MARCA" ] && exit 0

whiptail --title "Controle de HH" --msgbox "Primeira configuração.\n\nVou pedir a pasta do SIL (somente leitura), o usuário de leitura criado pela TI e o código de licença." 12 64
CAMINHO=$(whiptail --title "Pasta do SIL" --inputbox "Caminho do compartilhamento, ex.: //servidor-sil/relatorios" 10 70 3>&1 1>&2 2>&3)
USUARIO_SMB=$(whiptail --title "Usuário de leitura" --inputbox "Usuário SMB (somente leitura)" 10 70 3>&1 1>&2 2>&3)
SENHA_SMB=$(whiptail --title "Senha de leitura" --passwordbox "Senha do usuário SMB" 10 70 3>&1 1>&2 2>&3)

printf 'username=%s\npassword=%s\ndomain=\n' "$USUARIO_SMB" "$SENHA_SMB" > "$CONFIG/smb-credenciais"
chmod 600 "$CONFIG/smb-credenciais"
unset SENHA_SMB

mkdir -p /mnt/sil
grep -q " /mnt/sil " /etc/fstab || \
  echo "$CAMINHO /mnt/sil cifs ro,nofail,noexec,nosuid,vers=3.0,credentials=$CONFIG/smb-credenciais,uid=0,gid=0,_netdev 0 0" >> /etc/fstab
mount /mnt/sil

# .env a partir do modelo do kit, com senhas geradas agora
gerar() { tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24; }
IP=$(hostname -I | awk '{print $1}')
cp "$KIT/.env.exemplo" "$KIT/.env"
set_env() {
  if grep -q "^$1=" "$KIT/.env"; then
    sed -i "s|^$1=.*|$1=$2|" "$KIT/.env"
  else
    echo "$1=$2" >> "$KIT/.env"
  fi
}
set_env BANCO_SENHA "$(gerar)"
set_env GRAFANA_DB_SENHA "$(gerar)"
set_env GRAFANA_ADMIN_SENHA "$(gerar)"
set_env CONFIG_SENHA "$(gerar)"
set_env EDITOR_SENHA "$(gerar)"
set_env PASTA_SIL_LEITURA /mnt/sil
set_env PASTA_SIL "$KIT/dados"
set_env URL_PAINEIS "http://$IP:3000"
set_env URL_CONFIG "http://$IP:1880"
chmod 600 "$KIT/.env"

# Imagens que já vêm dentro da VM
docker load -i "$DESTINO/imagens/controle-hh-imagens.tar"

# Licença: código guardado fora da imagem, com permissão 600
CODIGO=$(whiptail --title "Licença" --inputbox "Digite o código de licença (enviado pelo fornecedor)" 10 70 3>&1 1>&2 2>&3)
printf '%s\n' "$CODIGO" > "$CONFIG/licenca"
chmod 600 "$CONFIG/licenca"
unset CODIGO

cd "$KIT"
docker compose up -d

date -Iseconds > "$MARCA"
whiptail --title "Pronto" --msgbox "Acesse pelo navegador:\n\nPainéis HH/MTBF/MTTR:  http://$IP:3000\nConfiguração da coleta:  http://$IP:1880" 12 64
