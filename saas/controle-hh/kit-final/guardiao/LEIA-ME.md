# Guardião do Controle de HH

O guardião é um programa pequeno que roda sozinho a cada 5 minutos (e quando o servidor liga). Ele confere se o Controle de HH está funcionando e conserta o que dá para consertar sem ninguém. O que ele não consegue resolver, ele avisa.

O assistente instala e agenda o guardião junto com o resto. Não precisa fazer nada no dia a dia.

## O que ele confere

| Conferência | O que faz sozinho | Quando avisa a TI |
|---|---|---|
| Arquivos de configuração (.env, docker-compose, painéis, fluxos) | Se alguém mudar ou apagar, volta a versão aprovada e guarda a versão mudada em `guardiao/copias` | Sempre registra o que restaurou |
| Banco, coletor e painéis | Reinicia o que parou (até 3 vezes por hora por serviço) | Se parar mais de 3 vezes na hora, para de tentar e marca como crítico |
| Pasta do SIL | Se a pasta sumir ou parar de receber relatórios por 3 h, procura os relatórios só nas pastas liberadas pela TI. Achando um único lugar certo, passa a ler de lá | Se achar mais de um lugar, não escolhe: marca crítico e espera a TI |
| Dados chegando | Confere a hora da última leitura | Sem dados novos há 3 h |
| Disco | Apaga backups antigos se o disco estiver quase cheio (mantém os 3 últimos) | Menos de 15% livre (aviso) ou 5% (crítico) |
| Backup do banco | Cópia diária às 02:30, guardando 14 dias, em `backups/` | Se o backup falhar |

Em máquina virtual, o guardião cuida do backup do banco. O snapshot da VM e o backup da VM inteira ficam com a TI.

## Onde ver

- Painel **Saúde do sistema** nos painéis (situação agora e histórico).
- Arquivo `status.html` na pasta da instalação (abre em qualquer navegador e atualiza sozinho).
- Registro diário em `guardiao/registros/` (senhas nunca aparecem).

## Comandos (para a TI)

Rode dentro da pasta `guardiao`:

- `node guardiao.js status` mostra a situação.
- `node guardiao.js verificar` faz uma conferência agora.
- `node guardiao.js backup` faz um backup agora.
- `node guardiao.js aceitar "motivo"` aceita uma mudança feita de propósito nos arquivos de configuração. Sem isso, o guardião volta a versão anterior.
- `node guardiao.js restaurar ARQUIVO` volta o banco a partir de um backup.

## Diagnóstico (página com cliques)

Quando algo falhar, a TI abre a página de **Diagnóstico** (link no painel Saúde do sistema, ou `http://SERVIDOR:1990`). O guardião mantém essa página ligada.

1. Clica em **Diagnosticar** e autoriza. Só lê, não muda nada.
2. Vê cada problema explicado em português, com a correção possível ou o que só a TI pode fazer.
3. Clica em **Corrigir** num item ou em **Corrigir tudo**, digita o nome e a senha da configuração e autoriza. Antes de mexer, ele confere tudo de novo.
4. Vê o que foi feito e um diagnóstico novo para conferir. Fica registrado na página, em `guardiao/registros/` e no painel Saúde, com quem autorizou.

O que ele corrige com permissão: arquivo de configuração alterado ou apagado (volta a versão aprovada), serviço parado, partes do banco faltando (roda de novo os scripts de criação, que não apagam dados), usuário dos painéis sem acesso ao banco, pasta do SIL que mudou de lugar (só quando há um único lugar certo nas pastas liberadas), coletor travado, equipamentos não cadastrados, backup atrasado, disco cheio por backups antigos e guardião parado.

O que ele só explica, para a TI fazer: Docker parado, disco cheio por outros arquivos, pasta do SIL em mais de um lugar ou em lugar nenhum, banco parado na instalação sem Docker, tarefa agendada desligada.

Comandos, dentro da pasta `guardiao`:

- `node diagnostico.js diagnosticar` mostra o diagnóstico no terminal.
- `node diagnostico.js corrigir ID... --nome "Nome"` corrige os itens pedidos (pede para digitar SIM).
- `node diagnostico.js servir` liga a página (o guardião já faz isso sozinho).

A página só aceita pedidos dela mesma, uma correção por vez, e bloqueia por 10 minutos depois de 5 senhas erradas.

## O que ele nunca faz

- Não mexe em firewall, antivírus, permissões ou serviços do Windows.
- Não procura arquivos fora das pastas liberadas pela TI.
- Não apaga relatórios do SIL nem dados do banco.
- Não corrige nada pelo Diagnóstico sem o clique de permissão.
