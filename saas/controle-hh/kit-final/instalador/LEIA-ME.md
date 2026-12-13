# Assistente de instalação do Controle de HH

O assistente olha o servidor, procura os relatórios do SIL só nas pastas que a TI indicar, testa as formas de ler os dados e monta um plano. **Nada é instalado até alguém da TI aprovar na tela.**

## Como usar

1. Copie `assistente.exemplo.json` para `assistente.json` e preencha com a TI: pasta de instalação, pastas onde procurar os relatórios e, se houver, o banco do SIL (usuário só de leitura), o OPC UA e a API.
2. Abra a tela: `assistente.cmd` no Windows ou `./assistente.sh` no Linux. Precisa do Node.js 20 ou mais novo.
3. A tela abre só neste computador (endereço 127.0.0.1 com uma chave). Digite as senhas pedidas: elas ficam só na memória do programa.
4. Clique em **Analisar**. O assistente mostra o relatório: o que o servidor tem, onde achou os relatórios, quais rotas funcionaram e o plano.
5. Para instalar, a TI preenche nome e cargo, marca que leu o plano e digita `INSTALAR`. Só então o assistente aplica.

Também dá para rodar só a análise, sem tela: `node assistente.js analisar`.

## O que ele verifica

- Sistema, memória, disco, permissão de escrita, Docker, Node, Python, ODBC e quais portas locais estão livres.
- Relatórios do SIL e planilha de apontamento de HH, só nas pastas listadas, até 3 níveis abaixo e só arquivos dos últimos 60 dias.
- Rotas de dados, uma tentativa cada, com tempo limite:
  - **Pasta** do SIL, sempre só leitura (nunca move nem apaga arquivos).
  - **Banco do SIL**: conecta com o usuário informado e recusa se ele puder alterar dados.
  - **OPC UA**: conecta e confere quais tags existem.
  - **API**: uma chamada GET.

- Se é máquina virtual (VMware, Hyper-V, Proxmox/KVM, VirtualBox), o nome na rede e se o IP é fixo ou do DHCP. Em VM, a TI precisa confirmar o snapshot na tela de aprovação.

## Depois de instalar

- Lê os primeiros relatórios do SIL e cadastra sozinho as linhas, seções e equipamentos encontrados. A tela final mostra a lista.
- Instala e agenda o guardião (veja `../guardiao/LEIA-ME.md`), faz o primeiro backup e a primeira conferência, e liga a página de Diagnóstico (porta 1990). A tela final mostra o link. Se não der para agendar, a tela mostra o comando para a TI.

## Como ele escolhe

- Com Docker disponível, instala com Docker. Sem Docker, instala direto no servidor, usando os programas da pasta `pacotes/` e um PostgreSQL indicado pela TI.
- Usa o banco do SIL quando a TI liberou um usuário só de leitura e a consulta está escrita; senão deixa preparado e desligado.
- A pasta do SIL é sempre lida, como garantia, mesmo com banco ou OPC ligados.
- Se achar dados de uma instalação anterior, para e explica. O assistente nunca apaga dados.

## O que ele nunca faz

- Varrer a rede ou portas de outros computadores.
- Adivinhar senhas ou gravar senhas no registro.
- Desligar antivírus ou firewall, ou abrir portas no firewall.
- Gravar no banco ou na pasta do SIL.

## Onde ficam as coisas

- Relatórios da análise: `saida/` (HTML e JSON).
- Registro de tudo que foi feito, com quem aprovou: `registros/assistente-AAAAMMDD.log`.
- Senhas geradas na instalação: arquivo `.env` na pasta instalada, que só a conta que instalou consegue ler.

## Servidor sem internet

Leve a pasta `pacotes/` preenchida:

- `pacotes/imagens-docker.tar` (com Docker): gerado com `docker save` das imagens do kit.
- `pacotes/node-red/` e `pacotes/grafana/` (sem Docker): Node-RED já instalado e Grafana 11.2 portátil para o sistema do servidor.
- `guardiao/node_modules` (sem internet): rode `npm ci --omit=dev` dentro de `guardiao/` num computador com internet e leve a pasta junto. O assistente copia o que estiver lá.
