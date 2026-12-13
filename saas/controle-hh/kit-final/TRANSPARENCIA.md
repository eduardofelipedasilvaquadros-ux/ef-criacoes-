# Controle de HH: o que coletamos e o que conferimos

Este documento é para a TI e a direção da fábrica. Ele diz, em palavras simples, o que o Controle de HH lê, o que ele guarda, o que sai da fábrica e o que ele nunca faz.

**Resumo:** o programa só LÊ os dados de produção do SIL. Ele não cria, não altera, não move e não apaga nada nos sistemas da fábrica. Os dados de produção ficam dentro da fábrica.

## 1. O que o programa lê

| De onde | O que | Como |
|---|---|---|
| Pasta de exportação do SIL | Os relatórios .xlsx que o SIL gera (produção por hora, defeitos, paradas, seções) | Só leitura. No Docker a pasta entra montada como só leitura, e o próprio programa recusa qualquer gravação nela. |
| Banco do SIL (se a TI liberar) | As consultas do arquivo `nodered/coletor/leituras.sql`, que a TI pode ler antes | Só `SELECT`. A conexão abre em modo só leitura, e o programa se recusa a ler se o usuário do banco puder alterar dados. |
| Tags OPC UA de parada (se a TI liberar) | Só as tags listadas em `opc-tags.json` | Só assinatura (o servidor avisa quando muda). O programa não tem nenhum comando de escrita OPC. |

Os relatórios do SIL não trazem nomes de pessoas, e o programa não procura por eles.

A própria instalação também tem código: `guardiao/licenca.js` (sinal de vida e licença) e `guardiao/ultimo-sinal.json` (a última mensagem enviada).

## 2. O que fica guardado, e onde

Tudo fica num banco PostgreSQL **no próprio computador da instalação, dentro da rede da fábrica**: produção por hora e linha, defeitos, paradas, justificativas e apontamentos feitos nos painéis, e o histórico de saúde do programa. As cópias de segurança também ficam nesse computador.

Os painéis (porta 3000), a configuração (porta 1880) e o Diagnóstico (porta 1990) abrem só pelo endereço interno.

## 3. O que sai da fábrica

**Nenhum dado de produção sai.** O programa não manda números de produção, defeitos, horas, nomes, nomes de computador nem endereços IP para fora.

Os painéis e a configuração também não acessam a internet: o envio de estatísticas, a busca de novidades, o compartilhamento externo de painéis, as fotos de perfil e a conferência de plugins estão desligados.

**Sinal de vida.** Quando a instalação tem código de licença, a cada 5 minutos o programa manda ao fornecedor só isto:
- a versão do programa e se roda em Docker, direto ou em máquina virtual;
- se o banco, o coletor e os painéis estão rodando (sim ou não);
- a hora do último dado lido (só a hora, sem o dado);
- quantos problemas o Diagnóstico tem abertos (só a contagem);
- se a instalação está pausada;
- **a saúde de cada item conferido**: só o nome do item e a cor (verde, amarelo ou vermelho), por exemplo `disco: verde`, `backup: amarelo`. Os itens são banco, coletor, painéis, pasta do SIL, dados chegando, disco, backup, guardião, licença e arquivos protegidos. A mensagem do item, caminhos de pasta e nomes de arquivo não saem;
- **o relatório de monitorados**: só contagens. Quantas linhas, seções e equipamentos estão sendo acompanhados, quantos ativos e quantos inativos. Sem nomes, códigos ou valores;
- **o estado de cada fonte de leitura** (pasta do SIL, banco do SIL, OPC UA): conectada ou com erro, a hora da última leitura e quantos erros seguidos. O texto do erro, nomes de consultas e endereços não saem.

**Diagnóstico pedido à distância.** O fornecedor pode pedir um diagnóstico pela página dele. O pedido chega assinado na próxima conferência (até 5 minutos), e o programa roda o mesmo diagnóstico da página da TI **só lendo**, sem corrigir nada. Volta só o nome de cada item e a cor, como acima. **Correção nunca é feita à distância**: só pela página do Diagnóstico (porta 1990), aqui dentro, por alguém da TI que clica e informa o nome. O pedido à distância não reinicia serviços, não muda arquivos, não roda comandos e não lê dados de produção.

O código da licença vai junto, para o fornecedor saber de qual instalação é. O servidor do fornecedor guarda só esses campos, e confere de novo o formato de cada um, mesmo que chegue mais alguma coisa, e apaga os contatos com mais de 90 dias.

A última mensagem enviada fica salva em `guardiao/ultimo-sinal.json`, no computador da instalação, para a TI conferir a qualquer momento o que saiu. A resposta do fornecedor é assinada digitalmente, então ninguém no caminho consegue se passar por ele.

## 4. O que o programa nunca faz

- Não grava, não renomeia, não move e não apaga nada na pasta do SIL.
- Não roda `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `DROP`, `EXEC` nem nada que altere o banco do SIL.
- Não escreve em tags OPC UA nem em máquinas.
- Não instala nada fora da pasta do próprio kit, e não muda configurações do computador fora dela.
- O Diagnóstico só corrige depois de alguém clicar e autorizar, e só mexe nos serviços do próprio kit.

## 5. Como conferir

Na frente da TI, no computador da instalação:

```
node testes/somente-leitura/provar.js "CAMINHO DA PASTA DO SIL"
```

O teste tira uma "impressão digital" da pasta do SIL, tenta criar, gravar, renomear, mover e apagar arquivos (todas as tentativas são recusadas pelo programa), tenta consultas que alteram dados (todas recusadas) e, no fim, confere que a pasta ficou exatamente igual. Ele não grava nada na pasta.

Para conferir também o usuário do banco do SIL, a TI informa um usuário de teste:

```
SIL_TESTE_HOST=... SIL_TESTE_PORTA=... SIL_TESTE_BASE=... SIL_TESTE_USUARIO_LEITURA=usuario:senha node testes/somente-leitura/provar.js
```

Com o coletor rodando no Docker, o teste também confere que, dentro do contêiner, a pasta do SIL é só de leitura.

## 6. Licença e pausa à distância

O programa é licenciado. Se a licença for suspensa pelo fornecedor (por exemplo, por falta de pagamento), a coleta e os painéis param e mostram um aviso. **Nada é apagado**: o banco e as cópias de segurança continuam no computador, e tudo volta a funcionar quando a licença é reativada. Se o programa ficar 15 dias sem conseguir falar com o fornecedor, ele também pausa, com aviso a partir do 3º dia. Para fábricas sem internet, o fornecedor emite um arquivo de licença.

## 7. Sugestão de cláusula para o contrato

> Revisar com um advogado antes de usar.

> **Cláusula X. Acesso aos dados e licença.** O CONTROLE DE HH acessa os sistemas da CONTRATANTE somente para leitura dos dados de produção descritos no documento "O que coletamos e o que conferimos", anexo a este contrato, e não cria, altera, move ou apaga dados nesses sistemas. Os dados de produção permanecem armazenados no ambiente da CONTRATANTE. O programa envia à CONTRATADA apenas sinais de funcionamento, sem dados de produção, na forma descrita no anexo. O uso do programa depende de licença ativa. Em caso de inadimplência superior a __ dias, após aviso por escrito com __ dias de antecedência, a CONTRATADA poderá suspender a licença, o que pausa a coleta e os painéis sem apagar nenhum dado. A licença será reativada em até __ horas após a regularização.

O sinal de vida e a licença ajudam a saber se o programa está rodando e a pausá-lo, mas quem tiver controle total do computador pode tentar desligá-los. A proteção principal é o contrato, assinado diretamente com a fábrica.
