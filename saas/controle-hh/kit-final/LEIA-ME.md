# Controle de HH (Vertech SIL)

Kit que lê os relatórios do Vertech SIL e mostra HH, MTBF, MTTR e perdas em painéis no navegador, dentro da rede da fábrica.

```
Extrator do SIL  →  pasta com .xlsx  →  coletor (Node-RED)  →  banco (PostgreSQL)  →  painéis (Grafana)
                                     ↑
                    envio manual pela página de configuração
```

## Arquivos

| Arquivo ou pasta | O que é |
|---|---|
| `TRANSPARENCIA.md` | O que o programa lê, guarda e envia, o que ele nunca faz, e a sugestão de cláusula para o contrato. Para a TI e a direção. |
| `testes/somente-leitura/provar.js` | Teste que prova, na frente da TI, que a pasta e o banco do SIL não são alterados. |
| `instalador/` | Assistente que analisa o servidor e instala depois que a TI aprova na tela (ver `instalador/LEIA-ME.md`) |
| `INSTALAR.md` | Guia de instalação manual (uma vez, num servidor da fábrica) |
| `CHECKLIST-SEGUNDA.md` | O que olhar no extrator e perguntar à TI e à Vertech |
| `docker-compose.yml` | Sobe banco, coletor e painéis com um comando |
| `.env.exemplo` | Senhas, pasta do SIL e endereços (copiar para `.env`) |
| `postgres/init/` | Estrutura do banco, visões dos indicadores |
| `nodered/` | Coletor, fluxo e página de configuração |
| `grafana/` | Painéis: Visão geral, Perdas, MTBF e MTTR, HH da manutenção |
| `modelos/modelo-apontamento-hh.xlsx` | Planilha de apontamento de HH (até o SILXMaint ser confirmado) |
| `testes/gerar_exemplo.py` | Gera relatórios **fictícios** no mesmo formato, para teste |
| `previa/` | Fotos dos painéis com dados fictícios |
| `previa-site/` | Prévia do site (só a parte visual, dados fictícios) |

## O que o coletor lê

Relatório hora a hora do SIL (.xlsx) com as abas: Resumo, Diferenças por hora, Justificativas, Impactos e defeitos, Impacto por seção, Paradas manuais, Apontamentos, Navios OPC. As colunas são encontradas pelo nome, sem depender da ordem. Linhas com valor inválido são recusadas e aparecem em "Últimas leituras" com o motivo. O mesmo arquivo enviado duas vezes é ignorado.

Planilha de apontamento de HH com a aba "Intervenções": OS, linha, equipamento, início, fim, técnicos, especialidade, tipo, falha.

## Indicadores

- **GLY** = volume ÷ cortes. **Perda no processo** = cortes − volume.
- **Paletes** = volume ÷ garrafas por palete (3.400, ajustável).
- **MTBF** = horas de operação − horas paradas, dividido pelo número de falhas.
- **MTTR** = minutos parados ÷ número de falhas.
- **HH** = horas da intervenção × técnicos.
- **Fora da meta**: diferença de inspetoras, média de inspetoras e defeitos de boca acima das metas da página de configuração.

As regras (metas, base do MTBF, fonte das falhas, tempo mínimo de falha) ficam na página de configuração e valem na hora para todos os painéis.

## Situação

- Testado com 7 dias de relatórios **fictícios** no formato do relatório real de 08–09/12: todos lidos, nenhuma linha recusada, 41 consultas dos painéis sem erro.
- Pasta de rede e envio manual: funcionando.
- Banco do SIL e portal SILX: telas prontas, aguardando Vertech e TI.
- Falta: teste com o relatório real e instalação na fábrica.

## Coleta mais atualizada sem pesar no SIL

O coletor usa a forma mais leve disponível, e mais de uma ao mesmo tempo:

- **Pasta**: cada relatório novo é lido assim que aparece. A pasta do SIL é lida só para leitura, sem mover arquivos. Uma conferência a cada 60 s cobre o que o aviso do sistema perder.
- **Banco do SIL** (quando a Vertech liberar um usuário só de leitura): lê só as linhas novas desde a última leitura, a cada 1 a 5 min (ajustável). Uma consulta por vez, com tempo limite e limite de linhas. Se o SIL demorar, o intervalo dobra até o máximo e volta sozinho quando normaliza.
- **OPC UA** (quando houver endereço e tags): a máquina avisa quando para e quando volta, sem consultas em ciclo.

Senhas do banco do SIL e do OPC UA ficam só no `.env` (`SIL_BANCO_SENHA`, `OPC_SENHA`). A página de configuração mostra o estado de cada fonte em "Atualização automática".
