# Controle de HH · Checklist de segunda-feira

Objetivo: sair da fábrica sabendo de onde os dados vão sair, em que formato, e quem libera o quê. Marque cada item e anote a resposta ao lado.

---

## 1. Na tela do extrator do SIL (SILXManager / SILXtractor / SILDataXtractor)

- [ ] Qual programa vocês usam para tirar o relatório hora a hora? Anotar nome e versão (Sobre/Ajuda).
- [ ] O relatório sai em quais formatos? (.xlsx, .csv, PDF)
- [ ] Dá para **agendar** a extração (de hora em hora, a cada turno, uma vez por dia)? Onde fica essa opção?
- [ ] Dá para escolher a **pasta de destino**? Pode ser uma pasta de rede?
- [ ] O nome do arquivo muda sozinho com a data? Anotar o padrão (ex.: `relatorio_hora-a-hora_AAAA-MM-DD.xlsx`).
- [ ] Quais **filtros** existem: linha (591, 592, 593), turno, período?
- [ ] Conferir se as abas e colunas são as mesmas do arquivo de 08–09/12: Resumo, Diferenças por hora, Justificativas, Impactos e defeitos, Impacto por seção, Paradas manuais, Apontamentos, Navios OPC. Tirar foto ou salvar um exemplo.
- [ ] As **paradas** têm hora de início e de fim? Têm equipamento e causa preenchidos?
- [ ] Existe extração de **intervenções da manutenção** (SILXMaint): OS, equipamento, início, fim, quantos técnicos, especialidade, tipo (corretiva/preventiva)?
- [ ] O SILXMaint está **ativo e em uso** pela manutenção, ou o apontamento é em papel/planilha?
- [ ] Os horários das paradas automáticas (Navios OPC) aparecem em hora local ou em UTC?

## 2. Perguntas para a TI da fábrica

- [ ] Há um computador ou servidor ligado 24 h onde possamos instalar o Docker? (4 GB RAM livres, 20 GB disco)
- [ ] Pode ser Windows Pro/Server com Docker Desktop, ou preferem Linux?
- [ ] Qual pasta o extrator pode usar para salvar os relatórios, e esse servidor consegue ler essa pasta? Só leitura basta e é o que pedimos: o programa nunca grava, move ou apaga nada nela. Precisa de usuário de serviço?
- [ ] Podem liberar as portas **3000**, **1880** e **1990** (página de Diagnóstico) só na rede interna?
- [ ] O servidor tem internet para baixar as imagens na primeira vez? Se não, levamos tudo num arquivo.
- [ ] Quem faz o backup desse servidor? Podemos incluir a pasta do kit e o backup do banco?
- [ ] Quem administra o SIL na fábrica (usuários, licenças, atualizações)?
- [ ] Há alguma regra para instalar programas de código aberto (PostgreSQL, Node-RED, Grafana)?
- [ ] O servidor tem Docker? Se não, tem um PostgreSQL 13 ou mais novo que possamos usar, com um administrador para criar o banco?
- [ ] Quais pastas o assistente pode olhar para achar os relatórios? (ele só procura nas pastas que vocês indicarem)
- [ ] Quem da TI vai aprovar a instalação na tela do assistente (nome e cargo)?
- [ ] Vai ser numa VM? Qual (VMware, Hyper-V, Proxmox)? Linux ou Windows? Com Docker?
- [ ] A VM pode ter 2 vCPUs, 4 GB de RAM e 40 GB de disco?
- [ ] A VM terá IP fixo ou um nome na rede (ex.: controle-hh)?
- [ ] A VM enxerga a pasta compartilhada do extrator do SIL? Com qual usuário (só leitura)?
- [ ] Quem tira o snapshot da VM antes da instalação? A VM entra no backup da TI?
- [ ] Podemos agendar o guardião (tarefa agendada do Windows ou cron/systemd no Linux) para rodar a cada 5 minutos?

## 3. Perguntas para a Vertech

- [ ] O SILDataXtractor (ou outro extrator) permite **extração agendada automática** para uma pasta? Está incluído na licença atual?
- [ ] Existe acesso **só de leitura ao banco** do SIL? Qual banco (SQL Server, Oracle, outro)? Liberam um usuário de leitura, de preferência numa réplica?
- [ ] As tabelas de produção e paradas têm uma coluna de **data de atualização** (para ler só o que mudou)? Qual o nome?
- [ ] Há **OPC UA** com o estado de parada das máquinas? Endereço do servidor, segurança e nomes das tags de parada e de causa.
- [ ] Existe **API** ou serviço web para ler produção, paradas e intervenções?
- [ ] O SILXMaint exporta intervenções com horário, técnicos e equipamento? Em que formato?
- [ ] Uma atualização do SIL pode mudar o nome das abas ou colunas do relatório? Avisam antes?
- [ ] Contato técnico da Vertech para dúvidas de integração (nome, e-mail, telefone).

## 4. Definições para confirmar com a fábrica

- [ ] **Metas**: diferença de inspetoras 3%, média de inspetoras 10%, defeitos de boca 1%. São as metas oficiais?
- [ ] **MTBF**: contar sobre horas de operação (horas com produção) ou horas de calendário?
- [ ] **Falha**: a partir de quantos minutos uma parada conta como falha? (hoje: 5 min)
- [ ] **Fonte das falhas**: paradas automáticas (Navios OPC), paradas manuais ou intervenções da manutenção?
- [ ] **Spoilage**: é calculado sobre os cortes ou sobre o volume?
- [ ] Regra das **horas com leitura de boca**: o que conta como hora válida?
- [ ] **Tempo planejado** e **velocidade nominal** de cada linha (para calcular disponibilidade e desempenho mais à frente).
- [ ] Existe uma **lista padrão de causas** de parada e de defeitos?
- [ ] **Palete (bulk)**: 3.400 garrafas em todas as linhas e produtos?

## 5. Levar de volta

- [ ] Um relatório hora a hora real de um dia inteiro (para o teste final).
- [ ] Um exemplo de apontamento de manutenção (do SILXMaint ou da planilha usada hoje).
- [ ] Fotos das telas de configuração do extrator.
- [ ] Nome e contato de quem responde pela TI e pelo SIL.
