# Controle de HH · Lopes Glass — versão final

Pacote publicado em 13/12/2026 para continuação do trabalho. Não substitui a demo em `demos/controle-hh/`.

## Estrutura

- `index.html` — Site de apresentação "Monitoramento da Planta", visual em vidro (23/12/2026): abertura com a gota que vira garrafa e entra na logo, janelas de vidro animadas, tela Planta com as 3 linhas e alertas, Visão geral, Perdas (faixa "Linha agora" com funil, Pareto e mapa de calor), Paradas, HH, Coleta, Diagnóstico, Guia, modo TV com 6 telas e relatório do turno para imprimir/PDF.
- `capa.jpg` — Imagem mostrada ao compartilhar o link.
- Versão anterior completa: `demos/controle-hh-backup/`.
- `paineis/index.html` — Painéis operacionais (substituem o visual do Grafana): Visão geral, Equipamentos, Perdas por linha, Paradas/MTBF/MTTR, HH da manutenção e Saúde do sistema. Cada painel é alimentado por um objeto JSON próprio e separado no código (`DADOS_VISAO_GERAL`, `DADOS_EQUIPAMENTOS` etc.), pronto para trocar pelos dados reais do SIL. Filtros de período, linha e turno; atualização simulada a cada 1 minuto; modo TV girando os painéis.
- `manual/index.html` — Manual ilustrado do usuário, 9 capítulos em português simples, com sumário e versão para imprimir/PDF.

## Regras do projeto

- Trilíngue: Português, English e Español, com seletor de bandeira + língua no canto superior direito. Português é o padrão. Siglas técnicas (GLY, MTBF, MTTR, HH, spoilage) são mantidas nos três idiomas.
- Identidade: logo real da Lopes Glass (não redesenhar), azul-marinho + azul Lopes `#0069BD` + ciano de acento; coral só para perda/falha, âmbar só para planejada/alerta; garrafas sempre translúcidas com cara de vidro.
- Parceria: nenhuma marca além da Lopes Glass.
- Todos os dados são fictícios de demonstração. Fórmulas respeitadas: Perda = Cortes − Volume; GLY = Volume/Cortes; MTBF = horas de produção/falhas; MTTR = horas paradas × 60/falhas; HH = horas × técnicos.
- Números sempre no valor final, sem animação de contagem mostrando valor transitório.
- Modo TV: tela cheia travada, sem barra de rolagem, conteúdo escala para caber inteiro; barra de escolhas discreta, aparece ao passar o mouse.
- Nenhum texto menciona IA ou ferramentas de criação.
