# Roteiro de teste da VM · Controle de HH

Status: roteiro para usar depois que a imagem for gerada. Nenhum passo foi executado ainda.

## A. Antes de ligar a VM na fábrica (máquina de teste)

1. Importar o arquivo no hipervisor de teste (VMDK ou VHDX, conforme a plataforma).
2. Conferir o hash: `sha256sum -c SHA256SUMS.txt`.
3. Tirar um snapshot "limpo" antes do primeiro boot.
4. Ligar. Esperado: a tela azul de primeira configuração aparece no console.
5. Informar uma pasta de teste com relatórios fictícios, um usuário de leitura de teste e um código de licença de teste.
6. Esperado: a tela mostra os quatro endereços (3000, 1880, 1990, 8080).

## B. Segurança da imagem

- [ ] Nenhuma senha fixa: `grep -r "build-temporario" /etc /opt 2>/dev/null` não retorna nada.
- [ ] Usuário `instalador` bloqueado: `passwd -S instalador` mostra `L`.
- [ ] Sem sudo de build: `/etc/sudoers.d/instalador-build` não existe.
- [ ] Credencial SMB com permissão 600: `stat -c %a /etc/controle-hh/smb-credenciais` mostra `600`.
- [ ] Licença com permissão 600 e fora da imagem: `stat -c %a /etc/controle-hh/licenca`.
- [ ] Montagem somente leitura: `mount | grep /mnt/sil` mostra `ro`. Tentar `touch /mnt/sil/teste` falha.
- [ ] O usuário SMB, no servidor, não consegue gravar na pasta (teste feito pela TI).

## C. Rede e fábrica (depois da liberação da TI)

- [ ] VM com IP fixo ou reserva de DHCP, e nome resolvido pelo DNS da fábrica.
- [ ] `ping` e `nc -zv <servidor-sil> 445` funcionam a partir da VM.
- [ ] Reinício da VM: a pasta do SIL volta sozinha (`/mnt/sil` montado após o boot).
- [ ] Desligar o servidor do SIL por 10 minutos e religar: o painel continua no ar e a coleta retoma.
- [ ] De fora da rede interna, nenhuma das portas 1880, 1990, 3000 ou 8080 responde.
- [ ] Saída: só HTTPS para o servidor de licença. Testar com `curl -sI https://tjvotfcozlxdnaathxfd.supabase.co`.

## D. Dados

- [ ] Relatório real do SIL (08 e 09/12) copiado para a pasta e lido pelo painel HH/MTBF/MTTR.
- [ ] Conferir HH, MTBF e MTTR contra a planilha de referência.
- [ ] Banco do SIL e OPC UA: só depois do acesso da Vertech. Não entram nesta entrega.

## E. Licença e sinal de vida

- [ ] Com a licença válida: o sinal de vida chega ao servidor de licença a cada 5 minutos.
- [ ] Com a licença suspensa (no painel de licenças): o sistema avisa e para a coleta, sem apagar dados.
- [ ] Reativar: a coleta volta sem reinstalar.

## F. Reinicialização e snapshot

- [ ] Reiniciar a VM três vezes: todos os serviços sobem sozinhos.
- [ ] Restaurar o snapshot "limpo": o primeiro boot pede a configuração de novo.

## G. Aceite

Só marcar como pronta quando os itens A a F estiverem feitos em uma máquina de teste, com o resultado registrado aqui. Sem isso, a imagem é só um arquivo.

## H. Modo suporte e pacote de diagnóstico

Os scripts estão em `suporte/`. Eles ainda não entram na imagem atual (o build em andamento foi montado sem eles); entram numa próxima geração.

- [ ] Sem chave instalada, `sudo modo-suporte.sh ligar 30` recusa e explica.
- [ ] A TI instala a chave em `/etc/controle-hh/suporte.pub` e liga: `sudo controle-hh-modo-suporte ligar 30`. Acesso por senha fica recusado (`ssh -o PreferredAuthentications=password suporte@<vm>` falha).
- [ ] O acesso de suporte entra com a chave e só com os comandos liberados pelo sudo.
- [ ] Passado o prazo, o acesso some sozinho: a chave é removida e o `sshd` volta ao normal. Testar com 5 minutos.
- [ ] `sudo controle-hh-modo-suporte desligar` remove o acesso na hora.
- [ ] Cada ligar e desligar fica em `/var/log/controle-hh-suporte.log`.
- [ ] `sudo controle-hh-pacote-diagnostico` gera `/var/tmp/controle-hh-diagnostico-<data>.tar.gz` (permissão 600) e um `.sha256`.
- [ ] Conferir o pacote: não há senha, chave, licença nem conteúdo de relatório. Procurar com `tar -xzOf <arquivo> | grep -iE 'senha|password|token|secret'` e não deve haver resultado.
