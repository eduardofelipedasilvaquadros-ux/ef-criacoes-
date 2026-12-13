# Revisão do fluxo de instalação · Controle de HH (kit v3)

Data: 13/12/2026. Caminho único: o assistente (`instalador/assistente.cmd` no Windows, `instalador/assistente.sh` no Linux). O instalador rápido foi removido por decisão do Eduardo: não grava licença nem liga o guardião.

## 1. O que estava errado (kit v1 e v2)
- Dois caminhos (assistente e manual) sem indicação de qual usar. Agora só o assistente; o INSTALAR.md manual foi retirado do início.
- Imagem do coletor no comando de pacote offline com a tag antiga (1.0); agora 1.3.
- Caminho manual não gravava licença: sem sinal de vida, backup e Diagnóstico. Só o assistente faz isso.
- Coletor sem origem configurada até alguém abrir a página 1880. O assistente grava a configuração (`metodo: pasta_xlsx`).
- Painel buscava fontes do Google no navegador de cada pessoa. Removido: o painel de demonstração não usa fontes externas.
- Versão de Node inconsistente (18 ou 20). Padrão: Node 18 ou mais novo.
- `provar.js` exigia o nome fixo `relatorio-08-12.xlsx`. Agora usa o primeiro `.xlsx` da pasta.
- Dockerfile do coletor: `npm ci` sem tentativas extras. Agora com `--fetch-retries=5 --fetch-timeout=120000`.

## 2. O que mudou no v3
- Painel de demonstração (versão final corrigida, dados fictícios) em `painel/`, servido pelo serviço `painel-demo` (nginx) na porta 8080.
- O assistente copia `painel/` para a instalação e mostra o link do painel de demonstração na tela final e no terminal.
- INSTALAR.md e ROTEIRO-DE-TESTES.md reescritos para o assistente.

## 3. Pendências conhecidas
- Porta 8080 não é conferida pelo assistente. Se estiver ocupada, o painel de demonstração não sobe.
- Build do coletor no Docker: no ambiente de teste (sandbox), `npm ci` dentro da imagem falha com "Exit handler never called", mesmo com novas tentativas. No host, `npm ci` funciona. A imagem base tem Node 20 e algumas dependências pedem Node 22 (só aviso). Precisa testar numa máquina com Docker normal.
- Licença: o servidor do fornecedor não é alcançável neste ambiente de teste (bloqueado pelo proxy). O caminho com licença não foi executado de ponta a ponta.
- Pacote offline: não montado.
- Fontes de dados: ver seção 4.

## 4. Parecer sobre as fontes de dados
| Fonte | Implementado | Testado de verdade | Depende da Vertech |
|---|---|---|---|
| Pasta do SIL (.xlsx) | Sim | Leitura e trava de só leitura: 26 testes certos, 0 falhas (`provar.js`). Relatórios reais de 08 e 09/12 não testados | Formato real dos relatórios |
| Banco do SIL (SQL Server, só leitura) | Sim no código | Não. Consultas de exemplo desligadas, com nomes inventados | Usuário só de leitura, tabelas e colunas |
| OPC UA (paradas) | Sim no código | Não há resultado registrado do simulador | Endereço, segurança, tags |
| Envio manual (página 1880) | Sim | Não há teste de ponta a ponta | Não |
