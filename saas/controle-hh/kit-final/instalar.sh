#!/bin/sh
# Instalação do Controle de HH em Linux (ou macOS com Docker).
# Uso: sh instalar.sh   (dentro da pasta controle-hh)
# Faz tudo sozinho: gera as senhas, sobe os serviços e mostra os links.
set -eu
cd "$(dirname "$0")"

fim_erro() { echo; echo "Não foi possível concluir: $1"; exit 1; }

echo "== Controle de HH: instalação =="

command -v docker >/dev/null 2>&1 || fim_erro "o Docker não está instalado. Instale o Docker Engine com o plugin Compose e rode de novo."
docker info >/dev/null 2>&1 || fim_erro "o Docker não está rodando, ou seu usuário não tem permissão para usá-lo."
docker compose version >/dev/null 2>&1 || fim_erro "falta o plugin 'docker compose'."

if [ -f .env ]; then
  fim_erro "já existe o arquivo .env nesta pasta, então o Controle de HH parece instalado aqui. Nada foi alterado. Fale com a TI antes de reinstalar."
fi

# Única pergunta: onde o extrator do SIL salva os relatórios (fica só de leitura).
PASTA_SIL_LEITURA=""
while [ -z "$PASTA_SIL_LEITURA" ]; do
  printf 'Pasta onde o extrator do SIL salva os relatórios (ex.: /mnt/sil): '
  read -r resposta || fim_erro "instalação cancelada."
  if [ -d "$resposta" ]; then
    PASTA_SIL_LEITURA="$resposta"
  elif [ -z "$resposta" ]; then
    echo "  Digite o caminho da pasta. Ela precisa existir neste computador."
  else
    echo "  Não encontrei essa pasta. Confira o caminho (a pasta de rede precisa estar montada) e digite de novo."
  fi
done

senha() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24; }
HOST=$(hostname)

echo "Gerando as senhas e o arquivo de configuração..."
cat > .env <<EOF
# Gerado pelo instalar.sh do Controle de HH. Contém senhas: não envie este arquivo.
BANCO_SENHA=$(senha)
GRAFANA_DB_SENHA=$(senha)
GRAFANA_ADMIN_SENHA=$(senha)
CONFIG_SENHA=$(senha)
EDITOR_SENHA=$(senha)
PASTA_SIL=./dados
PASTA_SIL_LEITURA=$PASTA_SIL_LEITURA
PORTA_PAINEIS=3000
PORTA_CONFIG=1880
PORTA_DEMO=8080
URL_PAINEIS=http://$HOST:3000
URL_CONFIG=http://$HOST:1880
URL_DIAGNOSTICO=http://$HOST:1990
SIL_BANCO_SENHA=
SIL_BANCO_TLS=sim
SIL_BANCO_CONFIAR_CERTIFICADO=nao
OPC_SENHA=
EOF
chmod 600 .env
mkdir -p dados/entrada dados/processados dados/erros dados/config

echo "Subindo os serviços. A primeira vez baixa as imagens e pode levar de 5 a 15 minutos..."
docker compose up -d --build || fim_erro "o Docker não conseguiu subir os serviços. Veja a mensagem acima e, se precisar, rode 'docker compose logs'."

espera() {
  i=0
  until curl -fsS -o /dev/null "$1" 2>/dev/null; do
    i=$((i + 1))
    [ "$i" -gt 90 ] && fim_erro "$2 não respondeu a tempo. Rode 'docker compose logs' e mande a saída para a TI."
    sleep 2
  done
}
if command -v curl >/dev/null 2>&1; then
  echo "Conferindo se os serviços respondem..."
  espera "http://127.0.0.1:1880/api/status" "A coleta"
  espera "http://127.0.0.1:3000/api/health" "Os painéis"
  # Coleta: lê a pasta do SIL (mesma configuração que o assistente grava)
  senha_config=$(sed -n 's/^CONFIG_SENHA=//p' .env)
  curl -fsS -X POST "http://127.0.0.1:1880/api/config" \
    -H 'content-type: application/json' -H "x-senha: $senha_config" \
    -d '{"pasta_vigiar":"sim","pasta_intervalo_s":"60","metodo":"pasta_xlsx"}' >/dev/null \
    || fim_erro "não consegui gravar a configuração da coleta."
fi

cat <<EOF

Pronto. O Controle de HH está instalado e no ar.

Abra no navegador:

  Painel de demonstração (dados fictícios): http://$HOST:8080
  Painéis de HH, MTBF, MTTR e perdas:       http://$HOST:3000
  Configuração da coleta:                   http://$HOST:1880

As senhas ficaram no arquivo .env desta pasta. Guarde em local seguro e não envie o arquivo.
EOF
