#!/usr/bin/env bash
# Provisionamento da imagem Controle de HH. Roda dentro da VM, durante o build (Packer).
set -euo pipefail

VERSAO_KIT="${VERSAO_KIT:-2.0}"
DESTINO=/opt/controle-hh
KIT="$DESTINO/kit/controle-hh"
IMAGENS="$DESTINO/imagens"

echo "[1/7] Pacotes do sistema"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl cifs-utils whiptail unattended-upgrades unzip docker.io docker-compose-v2

echo "[2/7] Copiando e descompactando o kit"
mkdir -p "$DESTINO/kit" "$IMAGENS"
unzip -q /tmp/controle-hh-kit.zip -d "$DESTINO/kit"
rm -f /tmp/controle-hh-kit.zip

echo "[3/7] Construindo e baixando as imagens (só no build; ficam salvas dentro da VM)"
systemctl enable --now docker
cd "$KIT"
docker compose build coletor
docker compose pull || true
IMGS=$(docker compose config --images | sort -u)
echo "$IMGS"
docker save $IMGS -o "$IMAGENS/controle-hh-imagens.tar"

echo "[4/7] Primeiro boot e serviços"
install -m 0755 /tmp/firstboot/primeira-execucao.sh /usr/local/sbin/controle-hh-primeira-execucao
install -m 0644 /tmp/firstboot/controle-hh-primeira-execucao.service /etc/systemd/system/
systemctl enable controle-hh-primeira-execucao.service
systemctl disable docker >/dev/null 2>&1 || true
systemctl enable docker

mkdir -p /etc/controle-hh && chmod 700 /etc/controle-hh
install -m 0755 /tmp/suporte/modo-suporte.sh /usr/local/sbin/controle-hh-modo-suporte
install -m 0755 /tmp/suporte/pacote-diagnostico.sh /usr/local/sbin/controle-hh-pacote-diagnostico
echo "[5/7] Atualizações de segurança automáticas"
dpkg-reconfigure -f noninteractive unattended-upgrades || true

echo "[6/7] Limpeza: nada de senha fixa, nada de licença, nada de histórico de build"
rm -rf /tmp/firstboot /tmp/scripts /tmp/suporte
rm -f /etc/sudoers.d/instalador-build
passwd -l instalador || true
rm -rf /home/instalador/.ssh
: > /root/.bash_history || true
docker image prune -f >/dev/null 2>&1 || true
apt-get clean
rm -rf /var/lib/apt/lists/*
truncate -s 0 /etc/machine-id
rm -f /var/lib/dbus/machine-id

echo "[7/7] Versão registrada"
echo "$VERSAO_KIT" > "$DESTINO/VERSAO"
