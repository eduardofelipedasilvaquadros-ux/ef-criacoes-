# SaaS Oficina · EF Criações

Módulo de oficina mecânica da **mesma plataforma** da barbearia (`saas/barbearia`):
um banco Supabase, um login, uma área da EF. Cada cliente da EF é uma linha na tabela
`barbearias` com `nicho = 'barbearia'` ou `'oficina'`, e o nicho decide quais telas e módulos ligam.
Logo, cores, textos e catálogo de cada oficina ficam na ficha, sem mexer em código.

| Endereço | Quem usa | O que é |
|---|---|---|
| `saas/oficina/painel/` | dono e equipe da oficina | Início com pendências, balcão de OS, clientes e veículos, caixa, financeiro, notas fiscais, configurações |
| `saas/oficina/os/?t=TOKEN` | cliente final | link da OS que chega no WhatsApp: vê o orçamento, aprova ou recusa, acompanha o status |
| `saas/barbearia/ef/` | EF Criações | lista de TODOS os clientes (barbearias e oficinas), "Nova oficina", uso e notas do mês |

## Fluxo da OS

1. **Balcão › Nova OS**: placa (se já veio antes, preenche carro e dono sozinho), cliente, relato,
   diagnóstico e os itens (serviços e peças, ou do catálogo). O banco numera a OS e calcula os totais.
2. **Enviar orçamento no WhatsApp**: abre o WhatsApp do balcão com a mensagem e o link da OS (`wa.me`, sem API paga).
   A OS vai para "Aguardando cliente".
3. O cliente abre o link, confere e toca **Aprovar** (ou "Não aprovar", com motivo). O balcão recebe na hora
   (Supabase Realtime): som, aviso e o card muda de coluna. A tela Início mostra "Cliente aprovou".
4. Etapas: Aprovada → Em serviço → Aguardando peça → Pronto → Entregue. O link do cliente acompanha
   (atualiza sozinho a cada 15 s).
5. **Avisar "carro pronto"** no WhatsApp, **Receber pagamento** (cai no caixa, aceita parcial) e entregar.
6. **Emitir nota de serviço**: NFS-e com o valor da mão de obra e o CPF/CNPJ do cliente.

Também: impressão da OS com assinatura, histórico por cliente e por placa, caixa do dia com "a receber",
financeiro por período (entradas, saídas, resultado, mão de obra × peças, despesas por categoria, planilha CSV).

## Nota fiscal (Notaas, isolada)

- O navegador nunca vê a chave da API. A função `supabase/functions/nota-fiscal` (Edge Function) emite,
  consulta e cancela; a chave de cada oficina fica na tabela `ofi_nota_chaves`, que só o servidor lê.
- Toda conversa com a API está em `provedores.ts`. Trocar Notaas por outro (ex.: Focus NFe) é escrever
  outro provedor com as mesmas 3 funções; banco, telas e contagem não mudam.
- **100 notas por mês incluídas** (ajustável por cliente na ficha da EF) e excedente contado a **R$ 0,25**:
  aparece em Notas fiscais (para o dono) e na lista da EF (para cobrar na mensalidade).
- Notaas trabalha com 1 projeto (e 1 chave) por CNPJ, criado pela conta da EF (Org API) com o certificado A1 da oficina.
- Peças vendidas pedem NF-e (nota de produto, com ICMS). A API da Notaas tem, mas as regras dependem do regime
  de cada oficina: fica para depois, combinado com o contador.
- Para testar sem conta: segredo `NOTA_MODO=simulado` na função; as notas saem como "simulado".

## Instalação (depois da barbearia)

Pré-requisito: o passo a passo de `saas/barbearia/README.md` (projeto Supabase, `001`, `002`, `config.js`).

1. Supabase › **SQL Editor**: rode `saas/oficina/sql/010_oficina.sql` (pode rodar de novo sem perder nada).
2. Publicar a função de notas (no computador, dentro de `saas/oficina`):
   ```
   npx supabase login
   npx supabase link --project-ref SEU_PROJETO
   npx supabase functions deploy nota-fiscal --no-verify-jwt
   ```
   (`--no-verify-jwt` porque o webhook da Notaas não tem login; a função confere o login do painel sozinha.)
3. Opcional, webhook da Notaas (atualiza a nota sem precisar tocar "Atualizar"): crie o endpoint
   `https://SEU_PROJETO.supabase.co/functions/v1/nota-fiscal?webhook=notaas` na Notaas e grave o segredo
   com `npx supabase secrets set NOTAAS_WEBHOOK_SECRET=...`.
4. Em **Authentication › URL Configuration**, acrescente o endereço de `saas/oficina/painel/` nas Redirect URLs.

## Cliente novo (linha de produção)

1. `saas/barbearia/ef/` › **Nova oficina**: nome, endereço curto, WhatsApp. Já vem com catálogo base e tema grafite/laranja.
2. Abre a ficha (painel › Configurações) com prévia ao vivo do link da OS: logo, **Pegar da logo**, cores, dados da oficina,
   dados fiscais (CNPJ, código do serviço 140101, alíquota do ISS), textos e catálogo.
3. Convide o dono no Supabase e vincule o e-mail em **Somente EF Criações**. Ali também: módulos, notas incluídas,
   preço da nota extra e a **chave da API de notas** (só grava).

## Arquivos

- `oficina.js`: dados, tempo real, link da OS e WhatsApp (usa o núcleo `../barbearia/nucleo.js`)
- `painel/`: painel da oficina · `os/`: link do cliente
- `sql/010_oficina.sql`: tabelas, regras de segurança (RLS), funções públicas do link e contagem de notas
- `supabase/functions/nota-fiscal/`: emissão de nota no servidor (`index.ts`) e provedores (`provedores.ts`)
