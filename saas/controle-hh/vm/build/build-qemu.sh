#!/usr/bin/env bash
# Gera a imagem da VM Controle de HH com QEMU direto (sem Packer).
# Fases: 1) instala o Ubuntu 24.04 sem interação; 2) roda provisionar.sh por SSH; 3) converte para VMDK e VHDX.
# Uso: [ACELERADOR=kvm|tcg] [VERSAO_KIT=2.0] build-qemu.sh <iso> <sha256> <pasta-da-vm> <zip-do-kit> <pasta-de-saida>
# Sem KVM neste ambiente: aceleração TCG (emulação). Muito mais lento.
set -euo pipefail
ISO="$1"; SHA="$2"; VM="$3"; ZIP="$4"; SAIDA="$5"
VERSAO="${VERSAO_KIT:-2.0}"
W=/tmp/build-vm/work
mkdir -p "$W" "$SAIDA"
cd "$W"

echo "[0] Conferindo o ISO"
echo "$SHA  $ISO" | sha256sum -c -

echo "[1] Extraindo kernel e initrd do ISO"
xorriso -osirrox on -indev "$ISO" -extract /casper/vmlinuz "$W/vmlinuz" -extract /casper/initrd "$W/initrd" 2>/dev/null

echo "[2] Chave SSH temporária do build e autoinstall"
rm -f "$W/build_key" "$W/build_key.pub"
ssh-keygen -q -t ed25519 -N '' -f "$W/build_key"
SENHA=$(head -c 512 /dev/urandom | tr -dc 'A-Za-z0-9' | head -c 32)
HASH=$(openssl passwd -6 "$SENHA")
PUB=$(cat "$W/build_key.pub")
rm -rf "$W/seed"; mkdir -p "$W/seed"
cat > "$W/seed/user-data" <<UD
#cloud-config
autoinstall:
  version: 1
  locale: pt_BR.UTF-8
  keyboard:
    layout: br
  timezone: America/Sao_Paulo
  identity:
    hostname: controle-hh
    username: instalador
    password: "$HASH"
  ssh:
    install-server: true
    allow-pw: false
    authorized-keys:
      - "$PUB"
  storage:
    layout:
      name: lvm
  updates: security
  shutdown: poweroff
  late-commands:
    - echo 'instalador ALL=(ALL) NOPASSWD:ALL' > /target/etc/sudoers.d/instalador-build
    - chmod 440 /target/etc/sudoers.d/instalador-build
UD
printf 'instance-id: controle-hh-build\nlocal-hostname: controle-hh\n' > "$W/seed/meta-data"
unset SENHA HASH

echo "[3] Servidor do seed (porta 8800) e disco"
(cd "$W/seed" && exec python3 -m http.server 8800 --bind 127.0.0.1 >"$W/seed-http.log" 2>&1) &
SEED_PID=$!
trap 'kill $SEED_PID 2>/dev/null || true' EXIT
qemu-img create -q -f qcow2 "$W/disco.qcow2" "${DISCO_GB:-40}G"

ACEL="${ACELERADOR:-tcg}"
CPU=max; [ "$ACEL" = kvm ] && CPU=host
QEMU_BASE=(qemu-system-x86_64 -accel "$ACEL" -cpu "$CPU" -smp 4 -m 6144 -display none -monitor none)
NET=(-netdev "user,id=n0,hostfwd=tcp:127.0.0.1:2222-:22" -device virtio-net-pci,netdev=n0)

echo "[4] Fase 1: instalação automática (pode levar horas sem KVM)"
"${QEMU_BASE[@]}" -no-reboot -drive "if=virtio,file=$W/disco.qcow2,format=qcow2" \
  -cdrom "$ISO" -kernel "$W/vmlinuz" -initrd "$W/initrd" \
  -append "autoinstall ds=nocloud-net;s=http://10.0.2.2:8800/ console=ttyS0 ---" \
  -serial "file:$W/serial-instalacao.log" "${NET[@]}" &
FASE1=$!
wait $FASE1 || { echo "Fase 1 terminou com erro"; exit 1; }
echo "Fase 1 concluída"

echo "[5] Fase 2: sistema instalado; provisionamento por SSH"
"${QEMU_BASE[@]}" -drive "if=virtio,file=$W/disco.qcow2,format=qcow2" \
  -serial "file:$W/serial-sistema.log" "${NET[@]}" &
FASE2=$!
SSH="ssh -i $W/build_key -p 2222 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=5 instalador@127.0.0.1"
SCP="scp -i $W/build_key -P 2222 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"
for i in $(seq 1 360); do
  $SSH true 2>/dev/null && break
  sleep 20
done
$SSH true
$SCP "$ZIP" instalador@127.0.0.1:/tmp/controle-hh-kit.zip
$SCP -r "$VM/firstboot" instalador@127.0.0.1:/tmp/firstboot
$SCP -r "$VM/scripts" instalador@127.0.0.1:/tmp/scripts
$SCP -r "$VM/suporte" instalador@127.0.0.1:/tmp/suporte
$SSH "sudo VERSAO_KIT=$VERSAO bash /tmp/scripts/provisionar.sh" 2>&1 | tee "$W/provisionamento.log"
$SSH "sudo poweroff" || true
wait $FASE2 || true

echo "[6] Convertendo para VMDK e VHDX"
qemu-img convert -p -O vmdk "$W/disco.qcow2" "$SAIDA/controle-hh-$VERSAO.vmdk"
qemu-img convert -p -O vhdx -o subformat=dynamic "$W/disco.qcow2" "$SAIDA/controle-hh-$VERSAO.vhdx"
(cd "$SAIDA" && sha256sum *.vmdk *.vhdx > SHA256SUMS.txt)
echo "Imagem gerada em $SAIDA"
