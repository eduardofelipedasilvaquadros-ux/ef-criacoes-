# Controle de HH · versão final (kit)

Esta pasta é a **versão final** do kit de instalação, já descompactada. O conteúdo é o mesmo do `controle-hh-kit-v2.zip`, com a correção do painel de demonstração (`painel/index.html`) e sem material de licença ou de dados reais.

## Como instalar na fábrica (caminho único, com licença)

Use sempre o assistente. Ele é o único caminho que grava a licença, liga o guardião (backup, Diagnóstico e sinal de vida) e confere o servidor antes de mudar qualquer coisa.

1. Copie esta pasta para o servidor e renomeie para `controle-hh`. Windows: `C:\controle-hh`. Linux: `/opt/controle-hh`.
2. Em `instalador/`, copie `assistente.exemplo.json` para `assistente.json` e preencha com a TI. Inclua o `codigo_licenca` que você enviar para a fábrica.
3. Abra o assistente: `assistente.cmd` no Windows, ou `./assistente.sh` no Linux. Precisa de Node.js 20 ou mais novo.
4. Clique em **Analisar** e confira o plano. A TI preenche nome e cargo, marca que leu o plano e digita `INSTALAR`.

Passo a passo e requisitos em [instalador/LEIA-ME.md](instalador/LEIA-ME.md). O que será coletado está em [TRANSPARENCIA.md](TRANSPARENCIA.md).

Os arquivos `instalar.cmd` e `instalar.sh` (instalação rápida) não gravam a licença nem ligam o guardião. **Não use na fábrica.** Servem só para demonstração em máquina de teste.

## Antes de usar na fábrica

- **Código de licença:** não está no kit. Você gera na página de licenças e envia em separado.
- **Testes pendentes:** o assistente precisa ser testado numa VM de teste com Docker real, e `instalar.cmd` no Windows ainda não foi executado. Lista completa em [REVISAO-FLUXO-INSTALACAO.md](REVISAO-FLUXO-INSTALACAO.md), seção 3.
- **Dados:** a pasta `dados/` contém apenas relatórios fictícios (nome com `FICTICIO`).

Antes da entrega, veja também [CHECKLIST-SEGUNDA.md](CHECKLIST-SEGUNDA.md).
