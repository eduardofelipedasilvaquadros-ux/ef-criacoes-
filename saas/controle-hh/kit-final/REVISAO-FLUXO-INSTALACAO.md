# Revisão do fluxo de instalação · Controle de HH

Data: 13/12/2026. Escopo: kit controle-hh-kit.zip (versão anterior) e a versão simplificada.

## 1. O que estava errado, confuso ou arriscado (versão anterior)

Passos demais para a TI:
- Eram dois caminhos (assistente com tela + INSTALAR.md manual), sem indicação clara de qual usar.
- O assistente exige Node.js, copiar `assistente.exemplo.json` para `assistente.json`, preencher, abrir a tela, clicar em Analisar, preencher aprovação, digitar INSTALAR. Sete etapas antes de ver um painel.
- O caminho manual exige copiar `.env.exemplo` para `.env` e trocar todas as senhas à mão.
- Versão de Node inconsistente: `assistente.cmd` pede 18+, o LEIA-ME pede 20+.

Falhas de conteúdo:
- O caminho manual (INSTALAR.md) não grava o código de licença em lugar nenhum. O guardião só faz o sinal de vida se `guardiao/guardiao.json` tiver a licença, e esse arquivo só é criado pelo assistente. Instalação manual = sem licença, sem backup, sem Diagnóstico, sem agendamento.
- O caminho manual não cria a porta 1990 (Diagnóstico), mas o `.env` gerado aponta para ela.
- O coletor fica sem configuração de origem até alguém abrir a página 1880 e escolher "pasta". Nenhum dos caminhos fazia isso sozinho no manual.
- O painel exige internet no navegador de cada pessoa (fontes do Google). Num computador sem internet, a fonte cai, e o kit diz que nada sai da rede.
- `assistente.cmd` depende de `npm ci` na primeira execução. Sem internet, cai numa mensagem genérica.
- O assistente pede senhas na tela e diz que nunca grava senhas, mas o `.env` é gravado com elas. Está correto, mas o texto não deixa claro que o `.env` contém senhas.
- Não havia painel de demonstração servido pelo kit.

Riscos:
- Sem licença no caminho manual, a coleta roda e ninguém é avisado quando a licença é suspensa.
- Não há validação do caminho do SIL no caminho manual antes de subir o Docker. Se a pasta não existir, o Compose falha com mensagem pouco clara (o `create_host_path: false` é intencional).

## 2. O que mudou nesta versão

- Um caminho só para quem instala: `instalar.cmd` (Windows, dois cliques) ou `instalar.sh` (Linux). Uma pergunta: a pasta do SIL. O resto é automático: senhas aleatórias, `.env`, subida dos serviços, espera até responder, configuração da coleta para ler a pasta do SIL e exibição dos links.
- Painel de demonstração servido pelo kit em `painel/index.html` (a versão final corrigida, dados fictícios), por um serviço `painel-demo` (nginx) na porta 8080. Sem fontes externas.
- Links finais: painel de demonstração, painéis HH/MTBF/MTTR/perdas (3000) e configuração (1880).
- Idempotência: se já existir `.env`, o instalador para e não altera nada.
- INSTALAR.md reescrito para começar pelo `instalar.cmd`/`instalar.sh`; o caminho manual fica como anexo.

## 3. O que ainda falta (depende de decisão ou de teste)

1. **Licença no instalador simples (decisão do Eduardo).** O instalador simples não pergunta o código nem grava `guardiao.json`, então não há sinal de vida, suspensão, backup nem Diagnóstico. Opções: (a) exigir Node no servidor e rodar o guardião depois do Docker; (b) manter o assistente completo como único caminho com licença.
2. **Diagnóstico (porta 1990)** continua fora do caminho simples, por causa do item 1. O `URL_DIAGNOSTICO` no `.env` aponta para uma página que não sobe nesse caminho.
3. **Testes reais pendentes:** `instalar.sh` foi testado só com Docker simulado (sintaxe, perguntas, geração do `.env`, mensagem final). `instalar.cmd` não foi executado (não há Windows aqui). A geração de senhas no `.cmd` usa PowerShell dentro de `for /f`, precisa de teste num Windows com Docker Desktop.
4. **Subida completa com Docker real** não foi feita aqui (sem Docker no ambiente de trabalho).
5. Pacote offline (sem internet) continua não montado.

## 4. Parecer sobre as fontes de dados (pergunta do Eduardo)

| Fonte | Implementado | Testado de verdade | Depende da Vertech |
|---|---|---|---|
| Pasta do SIL (.xlsx do relatório hora a hora) | Sim: leitor de planilha, trava de só leitura (`trava-sil.js`), leitura só de arquivos parados há 30 s, sem mover nem apagar | Sim, com relatórios fictícios; o teste de "só leitura" (`testes/somente-leitura/provar.js`) existe, mas o resultado não está registrado no kit | Não para o básico. Falta o relatório real do SIL (08 e 09/12) e a confirmação do formato das abas |
| Banco do SIL (SQL Server, só leitura) | Sim no código: conexão `mssql`, consultas em `consultas-sil.json`, marca de tempo, limite de linhas, recusa de usuário que pode gravar | Não contra um banco real. As consultas de exemplo vêm desativadas (`ativo: false`) e com tabelas e colunas inventadas | Sim: usuário só de leitura, nomes reais de tabelas e colunas, TLS e certificado |
| OPC UA (paradas) | Sim no código: cliente `node-opcua`, tags em `opc-tags.json`, reconexão | Parcial: há um servidor OPC simulado em `testes/leitores/`, mas o script depende de caminhos de outra máquina e não há resultado registrado | Sim: endereço, segurança, tags reais e usuário |
| Envio manual (página de configuração) | Sim: upload de planilha, validação e pasta `dados/erros` | Não há registro de teste de ponta a ponta | Não |

Resumo: o caminho que roda hoje é a pasta do SIL. Banco e OPC estão escritos, mas sem dados reais não dá para afirmar que funcionam. O envio manual está implementado e é o plano B.

## 5. Como testar na fábrica (ordem)

1. Subir com `instalar.cmd` ou `instalar.sh` e conferir os três links.
2. Enviar o relatório real do SIL pela pasta e conferir o painel de HH.
3. Só depois, pedir à Vertech usuário de leitura e as tabelas, e testar banco e OPC.
