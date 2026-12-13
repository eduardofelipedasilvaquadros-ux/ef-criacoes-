# Controle de HH · Guia de instalação

**Como fica para trabalhar:** instala uma vez, num computador ou servidor dentro da rede da fábrica. Depois disso, todo mundo abre pelo navegador, por link interno. Ninguém instala nada no próprio computador.

## Instalação (um caminho só: o assistente)

Pré-requisitos no servidor: Docker (Docker Desktop no Windows, Docker Engine com o plugin Compose no Linux) rodando, e Node.js 18 ou mais novo. Precisa de internet ou do proxy da empresa (`HTTPS_PROXY`) para falar com o fornecedor da licença.

1. Copie a pasta `controle-hh` para o servidor (Windows: `C:\controle-hh`; Linux: `/opt/controle-hh`).
2. Dentro de `instalador/`, copie `assistente.exemplo.json` para `assistente.json` e preencha com a TI. O código de licença (`HH-...`) é passado pelo fornecedor e não vai no kit.
3. Abra o assistente: Windows, dois cliques em `instalador\assistente.cmd`; Linux, `./assistente.sh`.
4. Clique em **Analisar**, confira o relatório e, se o plano estiver liberado, a TI aprova (nome, cargo, confirmação e a palavra `INSTALAR`).
5. Ao final, a tela mostra os links:
   - Painel de demonstração (dados fictícios): `http://NOME-DO-SERVIDOR:8080`
   - Painéis de HH, MTBF, MTTR e perdas: `http://NOME-DO-SERVIDOR:3000`
   - Configuração da coleta: `http://NOME-DO-SERVIDOR:1880`
   - Diagnóstico (TI): `http://NOME-DO-SERVIDOR:1990`

O assistente também instala o guardião (backup diário, conferência a cada 5 minutos, sinal de vida da licença). Detalhes em `guardiao/LEIA-ME.md`.

Atenção: a porta 8080 (demonstração) não é conferida pelo assistente ainda. Se estiver ocupada, a instalação sobe e o painel de demonstração fica fora do ar.

---

## Caminho manual (anexo)



> **Caminho completo com a TI:** o assistente em `instalador/` (ver `instalador/LEIA-ME.md`). Ele confere o servidor e pede aprovação na tela antes de instalar, e é o único caminho com licença e guardião.

## 1. O que precisa

| Item | Mínimo |
|---|---|
| Computador ou servidor ligado o tempo todo | Windows 10/11 Pro, Windows Server ou Linux |
| Memória e disco | 4 GB de RAM livres e 20 GB de disco |
| Docker | Docker Desktop (Windows) ou Docker Engine com Compose (Linux) |
| Rede | Acesso à pasta onde o extrator do SIL salva os .xlsx |
| Portas liberadas na rede interna | 3000 (painéis) e 1880 (configuração) |

A primeira subida baixa as imagens da internet (PostgreSQL, Node-RED, Grafana, cerca de 1 GB). Sem internet no servidor, veja o item 7.

## 2. Copiar o kit

Copie a pasta `controle-hh` inteira para o servidor, por exemplo `C:\controle-hh` ou `/opt/controle-hh`.

## 3. Ajustar o arquivo .env

1. Copie `.env.exemplo` para `.env`.
2. Troque **todas** as senhas (`troque_senha_...`) por senhas fortes, só letras e números.
3. Em `PASTA_SIL_LEITURA`, coloque a pasta onde o extrator do SIL salva os relatórios. Ela entra **só de leitura**:
   - Windows: `PASTA_SIL_LEITURA=D:/SIL/relatorios`. O mais simples é o extrator salvar direto numa pasta deste servidor (compartilhada na rede). Pasta de outro computador pelo caminho `\\servidor\...` costuma não funcionar no Docker Desktop.
   - Linux: `PASTA_SIL_LEITURA=/mnt/sil` (pasta de rede já montada).
   - Deixe `PASTA_SIL=./dados`. Essa é a pasta de trabalho do próprio kit, não uma pasta da fábrica.
4. Em `URL_PAINEIS` e `URL_CONFIG`, troque `NOME-DO-SERVIDOR` pelo nome ou IP do servidor.

O coletor só lê a pasta do SIL e as subpastas: não cria, não move, não renomeia e não apaga nada lá (veja TRANSPARENCIA.md). Cada relatório é lido uma vez; um arquivo igual já importado é reconhecido pelo conteúdo. As subpastas `entrada/`, `processados/` e `erros/` ficam só dentro de `./dados`, a pasta do próprio kit, e servem para as planilhas enviadas à mão pela página de configuração.

## 4. Subir

Abra um terminal (PowerShell no Windows) dentro da pasta do kit e rode:

```
docker compose up -d --build
```

Em 1 a 3 minutos tudo está no ar. Para conferir:

```
docker compose ps
```

Os três serviços (`banco`, `coletor`, `paineis`) devem aparecer como `running` ou `healthy`.

## 5. Primeiro acesso

1. Abra `http://NOME-DO-SERVIDOR:1880`. Em "Situação" deve aparecer "Coletor e banco funcionando".
2. Preencha o sistema, a versão do SIL e os módulos ativos. Confira as metas e salve (pede a `CONFIG_SENHA`).
3. Envie um relatório hora a hora pela área "Enviar relatório" para testar.
4. Abra `http://NOME-DO-SERVIDOR:3000`. Os painéis abrem sem login, só para leitura. Para editar painéis, entre com `admin` e a `GRAFANA_ADMIN_SENHA`.

O apontamento de HH, enquanto o formato do SILXMaint não for confirmado, usa a planilha `modelos/modelo-apontamento-hh.xlsx` (aba "Intervenções"). Ela também pode ser baixada pela página de configuração.

## 6. Dia a dia

| Tarefa | Comando ou lugar |
|---|---|
| Parar tudo | `docker compose stop` |
| Ligar de novo | `docker compose start` |
| Ver erros do coletor | `docker compose logs coletor --tail 50` |
| Atualizar o kit | copiar os arquivos novos e rodar `docker compose up -d --build` |
| Backup do banco | `docker compose exec banco pg_dump -U hh_app controle_hh > backup.sql` |
| Restaurar backup | `docker compose exec -T banco psql -U hh_app controle_hh < backup.sql` |

O Docker religa os serviços sozinho depois de reiniciar o computador. No Windows, deixe o Docker Desktop configurado para abrir com o sistema.

## 7. Servidor sem internet

Num computador com internet e Docker:

```
docker compose build
docker save -o controle-hh-imagens.tar postgres:16-alpine grafana/grafana-oss:11.2.0 controle-hh/coletor:1.3
```

Leve o arquivo `.tar` e a pasta do kit para o servidor e rode:

```
docker load -i controle-hh-imagens.tar
docker compose up -d
```

## 8. Problemas comuns

- **Página não abre de outro computador:** liberar as portas 3000, 1880 e 1990 no firewall do servidor, só para a rede interna.
- **Relatório novo do SIL não entra:** o coletor só lê arquivos `.xlsx` que pararam de mudar há 30 segundos. Veja "Últimas leituras" na página de configuração e `docker compose logs coletor`.
- **Linux, erro de permissão na pasta do SIL:** o coletor roda como o usuário 1000 e só precisa de permissão de **leitura** na `PASTA_SIL_LEITURA`. Não dê permissão de escrita. Na pasta do kit (`./dados`) ele precisa ler e gravar: `sudo chown -R 1000:1000 ./dados`.
- **Planilha enviada à mão foi para `dados/erros/`:** abra "Últimas leituras" para ver o motivo (aba ou coluna faltando, arquivo corrompido).

## 9. Em máquina virtual (VM)

O Controle de HH roda igual numa VM Linux ou Windows, com ou sem Docker. O assistente percebe que é VM e mostra isso no plano. O que muda:

- **Snapshot antes de instalar:** a TI tira um snapshot da VM. A tela de aprovação pede essa confirmação.
- **IP fixo ou nome na rede:** se o IP vier do DHCP, ele pode mudar e o link dos painéis quebra. Reservar o IP ou criar um nome (ex.: `controle-hh`).
- **Backup:** incluir a VM na rotina de backup da TI. O guardião também faz backup diário do banco em `backups/`.
- **Recursos:** 2 vCPUs, 4 GB de RAM e 40 GB de disco.
- **Dados do SIL:** a VM precisa enxergar a pasta compartilhada do extrator (só leitura) ou o banco do SIL com usuário só de leitura.

## 10. Proteções depois de instalado (guardião)

O assistente instala o guardião, que confere tudo a cada 5 minutos: arquivos de configuração, serviços, pasta do SIL, dados chegando, disco e backup. Ele conserta o que dá e avisa o resto no painel **Saúde do sistema**. Detalhes em `guardiao/LEIA-ME.md`.

Se a TI mudar um arquivo de configuração de propósito, rode `node guardiao/guardiao.js aceitar "motivo"`. Sem isso, o guardião volta a versão aprovada.

### Diagnóstico

Se algo falhar, abra o link **Abrir o Diagnóstico** no painel Saúde do sistema (`http://SERVIDOR:1990`). Clique em Diagnosticar, autorize, veja o que está errado e autorize a correção. Nada é corrigido sem esse clique. Detalhes em `guardiao/LEIA-ME.md`.

### Licença e sinal de vida
- O assistente pede o **código de licença** (`codigo_licenca` em assistente.json, começa com `HH-`). Sem código válido, ou com licença suspensa, a instalação não segue.
- O computador precisa acessar a internet (pode ser pelo proxy da empresa, `HTTPS_PROXY`) para o sinal de vida. Sem internet, o fornecedor emite `licenca-offline.json`, que vai na pasta `guardiao`.
- A cada 5 minutos o guardião manda só sinais de funcionamento, sem dados de produção. A TI vê o último envio em `guardiao/ultimo-sinal.json`. Detalhes em `TRANSPARENCIA.md`.
- Se a licença for suspensa, coleta e painéis param e mostram um aviso; o banco e os backups continuam e nada é apagado. Volta sozinho ao reativar.

## 11. Equipamentos

Ninguém cadastra máquina. Cada linha, seção e equipamento que aparece nos dados do SIL entra sozinho nos painéis (painel **Equipamentos** e filtros de linha). Equipamento novo entra sozinho; o que some dos dados por 14 dias fica inativo, com o histórico guardado. Para trocar o nome mostrado ou esconder um item: página de configuração, card **Equipamentos encontrados**.

## 12. O que roda dentro

| Serviço | Para quê | Porta |
|---|---|---|
| `banco` (PostgreSQL 16) | Guarda produção, defeitos, paradas e intervenções | não exposta |
| `coletor` (Node-RED 4) | Lê a pasta, grava no banco, página de configuração | 1880 |
| `paineis` (Grafana 11) | Painéis de HH, MTBF, MTTR e perdas | 3000 |
| Diagnóstico (guardião, Node) | Página para achar e corrigir falhas com permissão | 1990 |

Todos são programas gratuitos e de código aberto (licenças Apache 2.0, PostgreSQL e AGPL para o Grafana usado sem modificação). Nenhum precisa de licença paga.
