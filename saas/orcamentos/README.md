# Orçamentos de serviços

O prestador (elétrica, pintura, encanamento, obra) monta o orçamento no celular e manda o link.
O cliente abre sem instalar nada, aprova ou pede mudança, e avisa o prestador pelo WhatsApp.

- `painel/`: painel do prestador, com login. Demonstração: `painel/?demo=1`
- `ver/?t=TOKEN`: página que o cliente abre
- `nucleo/`: contas, acesso aos dados, visual, letras e fotos (`fotos/FONTES.md`)
- `sql/060_orcamentos.sql`: módulo no banco da plataforma. `sql/testes/060_teste.sql` só em banco de teste
- `previa/montar.py`: junta tudo num arquivo só, para mostrar a prévia

Usa a mesma conta, o mesmo convite e o mesmo banco da barbearia e da oficina, com `nicho = 'servicos'`.
O nome, o WhatsApp e a cidade ficam em `barbearias`. Áreas, preços lembrados e visual ficam em `barbearias.orc`.

## Regras que o banco garante
- Total, número e versão são calculados no banco. A tela só mostra a conta enquanto a pessoa digita.
- Mudou algo que o cliente vê depois de enviar: versão nova e a aprovação antiga deixa de valer. Salvar sem mudar não derruba nada.
- O prestador não consegue marcar como aprovado. A resposta só entra pelo link, para a versão e o valor que o cliente tinha na tela.
- Rascunho e conta pausada não abrem pelo link. Vencido não aprova.
- Anotação interna nunca vai para o link.

## Para ir ao ar (ok do Eduardo em 29/12/2026)
1. Rodar `sql/060_orcamentos.sql` no ef-saas.
2. Conferir em Authentication > URL Configuration que a Redirect URL `.../ef-criacoes-/saas/**` continua cadastrada (cobre este painel).
3. Publicar as pastas `saas/orcamentos` e `saas/barbearia/ef` (e `saas/barbearia/modelos.js`).
