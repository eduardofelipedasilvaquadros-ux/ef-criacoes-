# SaaS Barbearia · EF Criações

Base única para todas as barbearias clientes da EF. Um código, um banco (Supabase), e cada
barbearia é só uma **ficha** com logo, cores, textos, serviços, equipe e horários.
Nasceu do demo `demos/staizak-barber`, agora multi-cliente e em tempo real.

| Endereço | Quem usa | O que é |
|---|---|---|
| `saas/barbearia/?b=SLUG` | cliente final | link de agendamento (navegador, sem baixar nada; pode adicionar à tela inicial) |
| `saas/barbearia/painel/` | dono da barbearia | Início com pendências, agenda, caixa, financeiro, vendas, equipe, horários, configurações |
| `saas/barbearia/ef/` | EF Criações | lista de clientes (barbearias e oficinas), uso de cada um, "Nova barbearia" e "Nova oficina" |

O módulo de oficina (`saas/oficina`) usa este mesmo banco e este mesmo núcleo: veja `saas/oficina/README.md`. Passo a passo para pôr tudo no ar: `saas/COLOCAR-NO-AR.md`.

## Como funciona o tempo real

1. O cliente toca num horário: o banco **segura o horário por 5 minutos** (`reservar_horario`).
   Ele some na hora da tela de quem está agendando ao mesmo tempo.
2. Ele confirma: a reserva vira agendamento (`confirmar_agendamento`) e o painel do dono
   recebe em ~1 s (Supabase Realtime), com aviso sonoro e o card na tela Início.
3. **Trava no banco**: a tabela `ocupacoes` tem uma regra `EXCLUDE` que recusa dois horários
   sobrepostos do mesmo barbeiro. Mesmo dois clientes no mesmo segundo não conseguem.
4. O banco também confere expediente, pausa, folga, escala do barbeiro, grade e antecedência,
   então ninguém agenda fora do horário mexendo na página.
5. O link público nunca lê nome nem telefone de outros clientes: só "barbeiro X ocupado das 10h às 10h30".

Sem conexão de tempo real (rede ruim), as telas buscam de novo a cada 20 s e ao voltar para a aba.

## Avisos por WhatsApp (sem API paga)

Na tela **Início** do painel aparecem as pendências, como no painel EF Vendas:
novos agendamentos pelo link (botão **Enviar confirmação**), lembretes de amanhã
(**Enviar lembrete**), horários sem baixa, concluídos sem pagamento e cancelamentos feitos pelo cliente.
Cada botão abre o WhatsApp do dono com a mensagem pronta (`wa.me`); o dono só aperta enviar.
Os modelos das mensagens são editáveis na ficha, com `{cliente}`, `{servico}`, `{barbeiro}`, `{data}`, `{hora}`, `{valor}`, `{loja}`.

## Instalação (uma vez só, para todos os clientes)

1. Crie um projeto no [Supabase](https://supabase.com) (região São Paulo).
2. **SQL Editor**: rode, nesta ordem, `sql/001_estrutura.sql`, `sql/002_logos.sql`,
   `../oficina/sql/010_oficina.sql` (módulo de oficina, mesmo banco) e,
   se quiser um cliente de teste, `sql/003_cliente_exemplo.sql`.
3. **Authentication › Sign In / Providers**: desligue "Allow new users to sign up"
   (contas só por convite da EF).
4. **Authentication › URL Configuration**: em Site URL e Redirect URLs, coloque o endereço do painel
   (ex.: `https://eduardofelipedasilvaquadros-ux.github.io/ef-criacoes-/saas/barbearia/painel/`).
5. Convide o seu e-mail (Authentication › Users › Invite user), crie a senha pelo link e rode:
   `insert into ef_admins (user_id) select id from auth.users where email = 'SEU_EMAIL';`
6. Em `config.js`, coloque a URL do projeto e a chave **pública** (`sb_publishable_...`).
   Nunca a secreta: as telas se recusam a abrir se ela estiver lá.
7. Publique (GitHub Pages já serve esta pasta).

**Subdomínio por cliente** (`staizak.seudominio.com.br`): aponte um domínio curinga (`*.seudominio.com.br`)
para a hospedagem (Vercel ou Cloudflare Pages servem curinga; GitHub Pages não) e preencha
`DOMINIO_BASE` em `config.js`. Domínio próprio do cliente: preencha o campo "Domínio próprio" na ficha.
Enquanto isso, o link `?b=slug` funciona em qualquer lugar.

## Linha de produção: cliente novo em minutos

1. `ef/` › **Nova barbearia**: nome, endereço curto (slug) e de onde copiar a base
   (modelo padrão, outro cliente ou uma ficha `.json` exportada).
2. Abre a ficha (painel › Configurações) com **prévia do celular ao vivo**: envie as 2 logos,
   **Pegar da logo** sugere as cores, escolha tema/claro-escuro/fonte, ajuste textos, serviços, equipe e horários.
   O sistema avisa se a cor escolhida ficar ilegível no fundo.
3. Supabase › Authentication › Users › **Invite user** com o e-mail do dono; na ficha,
   em **Somente EF Criações**, vincule o e-mail. Ali também ficam slug, domínio, ativo/desativado e os módulos
   (caixa, financeiro, vendas, produtos, comissão, lembretes, preços/equipe no link).
4. Mande ao dono o link do painel e o link do cliente (botão **Divulgar no WhatsApp**).

Nada disso mexe em código. Desativar um cliente (inadimplência) para o link e o painel na hora.

## Arquivos

- `config.js`: ligação com o Supabase (única para todos)
- `nucleo.js`: dados, regras de horário, tempo real, tema e WhatsApp (compartilhado)
- `tema.css`: 5 temas × claro/escuro × 3 fontes; cores da marca por cima
- `index.html`: link do cliente · `painel/`: painel da loja · `ef/`: área da EF
- `sql/`: banco, segurança (RLS), funções e Storage das logos

## Ainda não faz (próximos passos)

- Integração com o painel EF Vendas (combinado deixar para depois; a lista em `ef/` já mostra uso por cliente).
- Cobrança automática da mensalidade (Asaas) ligando/desligando o "ativo".
- Lembrete automático sem toque do dono (exigiria API paga de WhatsApp).
- Sistema da oficina (OS, nota fiscal), que vai reaproveitar esta base.
