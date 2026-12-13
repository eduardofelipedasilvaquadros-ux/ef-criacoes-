# VM pronta do Controle de HH · Respostas e status

Data: 13/12/2026. Atenção: a imagem da VM ainda não foi gerada nem testada. Este documento e a pasta `vm/` trazem a receita para gerá-la e o roteiro para testá-la.

## 1. O sistema na VM traz mais vantagens?

Sim, em quatro pontos:

1. **Instalação sem passos para a TI.** Hoje a TI precisa de Node.js, Docker, um assistente e algumas respostas. Com a VM, ela importa o arquivo, liga, abre o endereço que aparece na tela e digita o código de licença.
2. **Versões travadas.** Sistema operacional, Postgres, Grafana, Node-RED e o painel vêm nas versões testadas. Nada é baixado na fábrica.
3. **Volta atrás fácil.** Snapshot antes de qualquer mudança e rollback pelo hipervisor.
4. **Sem internet na fábrica para a instalação.** As imagens Docker vão dentro da VM. Só a licença e o sinal de vida saem para fora.

Custos: o arquivo é grande (vários GB), exige um hipervisor no servidor da Lopes e cada atualização vira uma nova imagem.

## 2. A VM consegue falar com o servidor da fábrica?

Sim, desde que a rede da VM alcance o servidor onde fica a pasta do SIL. Como:

- **Modo ponte (bridged).** A VM recebe um IP da rede da fábrica, na mesma VLAN do servidor do SIL. Esse é o modo recomendado.
- **IP fixo.** A VM tem IP fixo ou reserva de DHCP, e um nome na rede (DNS). Sem isso a montagem da pasta quebra depois de um reinício.
- **Modo NAT não serve** para alcançar o compartilhamento da fábrica, a menos que o host roteie a rede. Por isso a TI precisa escolher o modo ponte.
- **Montagem SMB somente leitura.** A VM monta o compartilhamento com `cifs`, em `ro`, por `/etc/fstab`, com um usuário dedicado e sem `exec`. O usuário e o caminho são informados no primeiro boot. A senha vai para um arquivo com permissão 600, nunca dentro da imagem.
- **A leitura só-leitura precisa valer no servidor também.** O `ro` da VM é uma proteção, mas a permissão de verdade deve ser do usuário no servidor de arquivos: somente leitura na pasta do SIL.
- **Banco do SIL e OPC UA** só entram quando a Vertech liberar usuário, tabelas e endereço. Até lá a VM lê apenas a pasta.

## 3. O que a TI precisa liberar

Rede:
- Entre a VM e o servidor do SIL: SMB (porta 445) só para a VM, só para o caminho da pasta.
- Entrada na VM, só na rede interna: 3000 (painéis), 1880 (configuração da coleta), 1990 (diagnóstico), 8080 (painel de demonstração). Nada aberto para a internet.
- Saída da VM, só HTTPS (443) para o servidor de licença do Supabase (`tjvotfcozlxdnaathxfd.supabase.co`). Nenhum outro destino é necessário na operação normal.
- Quando a Vertech liberar: porta do SQL Server e do OPC UA, só para a VM.

Servidor e conta:
- Hipervisor (VMware, Hyper-V ou outro, a definir) com 2 vCPUs, 4 GB de RAM e 40 GB de disco.
- Um usuário SMB só de leitura, criado pela TI.
- Snapshot ou backup da VM antes de qualquer alteração.

## 4. Riscos

| Risco | Efeito | Como reduzir |
|---|---|---|
| Plataforma do hipervisor desconhecida | Formato errado do arquivo | A receita gera VMDK e VHDX; OVA sai com a ferramenta do hipervisor escolhido |
| Pasta do SIL offline depois de um reinício | Sem dados novos | Montagem com `nofail` e reconexão automática; o painel mostra a hora da última leitura |
| Credencial SMB com permissão demais | Risco de escrita no SIL | Usuário só de leitura no servidor, não só `ro` na VM |
| Imagem clonada copia o estado da licença | Licença usada em duas VMs | A licença é emitida na primeira inicialização e amarrada ao identificador da VM |
| Senhas iguais em todas as VMs | Acesso indevido | Senhas geradas no primeiro boot; nenhuma senha fixa na imagem |
| Atualizações de segurança do Linux | Vulnerabilidades | Atualização de segurança automática; nova imagem a cada versão do kit |
| Banco e OPC ainda não testados com dados reais | Dados faltando | Só a pasta do SIL é tratada como fonte pronta; os outros entram depois do acesso da Vertech |
| Imagem gerada mas sem teste | Falha na fábrica | Roteiro de teste em `ROTEIRO-TESTE-VM.md`, feito antes de qualquer entrega |

## 5. Status desta entrega

- **Gerada:** não. O ambiente de trabalho não tem virtualização (`/dev/kvm` ausente) e o Packer não está instalado. Não tentei gerar a imagem.
- **Testada:** não. Nenhum dos scripts foi executado contra uma máquina virtual.
- **Entregue:** a receita reproduzível (Packer), os scripts de provisionamento e de primeiro boot, e o roteiro de teste.
- **Backup:** o kit atual continua disponível em `controle_hh_kit/controle-hh-kit.zip` e `controle-hh-kit-v2.zip`. Ele continua sendo a instalação de contingência.

## 6. Decisões pendentes

- Plataforma do servidor da Lopes (VMware, Hyper-V ou outra). Define o formato final que vamos entregar primeiro.
- Quando a Vertech libera o acesso ao banco do SIL e ao OPC UA.

## 7. Modo suporte e correções

- **Acesso de suporte desligado por padrão.** A TI liga com `controle-hh-modo-suporte ligar <minutos>`, depois de instalar a chave pública do suporte em `/etc/controle-hh/suporte.pub`. Só entra por chave, só com os comandos liberados, e desliga sozinho ao fim do prazo. Cada ligar e desligar fica registrado.
- **Pacote de diagnóstico.** `controle-hh-pacote-diagnostico` gera um arquivo com versões, estado dos serviços, logs recentes (sem linhas com senha, token ou chave), estado da montagem da pasta do SIL (sem o conteúdo) e presença da licença (sem o código). A TI envia esse arquivo para análise.
- **Correções.** A partir do pacote, o suporte entrega scripts de correção, e a TI roda na VM com o modo suporte ligado. Nenhuma correção é aplicada sem a TI ligar o acesso.
- **Situação.** Os scripts estão em `vm/suporte/`. Não entram na imagem que está sendo gerada agora; entram na próxima geração.
