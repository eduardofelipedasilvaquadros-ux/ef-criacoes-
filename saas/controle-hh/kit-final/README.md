# Controle de HH · versão final (kit)

Esta pasta é a **versão final** do kit de instalação, já descompactada. O conteúdo é o mesmo do `controle-hh-kit-v2.zip`, com a correção do painel de demonstração (`painel/index.html`) e sem material de licença ou de dados reais.

## Como instalar

1. Copie esta pasta (renomeie para `controle-hh`) para o servidor. Windows: `C:\controle-hh`. Linux: `/opt/controle-hh`.
2. Windows: dê dois cliques em `instalar.cmd`. Linux: rode `sh instalar.sh`.
3. Informe a pasta onde o extrator do SIL salva os relatórios.
4. Ao final, o instalador mostra os endereços de:
   - Painel de demonstração (dados fictícios): porta 8080
   - Painéis de HH, MTBF, MTTR e perdas: porta 3000
   - Configuração da coleta: porta 1880

Pré-requisito: Docker Desktop (Windows) ou Docker Engine com o plugin Compose (Linux), em execução. As senhas são geradas automaticamente no arquivo `.env`, que não deve ser enviado a ninguém.

Passo a passo completo em [INSTALAR.md](INSTALAR.md). O que será coletado está em [TRANSPARENCIA.md](TRANSPARENCIA.md).

## Antes de usar na fábrica

- **Código de licença:** não está no kit. O fornecedor envia em separado. O instalador rápido ainda não grava a licença nem liga o guardião (backup, Diagnóstico e sinal de vida). Ver [REVISAO-FLUXO-INSTALACAO.md](REVISAO-FLUXO-INSTALACAO.md), item 1.
- **Testes pendentes:** `instalar.cmd` no Windows e a subida completa com Docker real ainda não foram testados. Lista completa na mesma revisão, seção 3.
- **Dados:** a pasta `dados/` contém apenas relatórios fictícios (nome com `FICTICIO`).

Antes da entrega, veja também [CHECKLIST-SEGUNDA.md](CHECKLIST-SEGUNDA.md).
