'use strict';
const os = require('os');
// Etapa 4: montar o plano a partir do que foi encontrado. Nada é aplicado aqui.
const fs = require('fs');
const path = require('path');

const KIT = path.resolve(__dirname, '..', '..');
const PACOTES = process.env.ASSISTENTE_PACOTES || path.join(KIT, 'pacotes');
const WIN = process.platform === 'win32';

function existe(...p) { return fs.existsSync(path.join(...p)); }
function primeiraLivre(lista, portas) { return (lista || []).find(p => portas[p] === 'livre') ?? null; }

function avaliarDocker(s, projeto) {
  const faltam = [];
  const d = s.docker || {};
  if (!d.instalado) faltam.push('Docker não está instalado');
  else if (!d.rodando) faltam.push('Docker instalado, mas o serviço não está rodando' + (d.motivo ? ` (${d.motivo})` : ''));
  if (d.instalado && !d.compose) faltam.push('Docker Compose não encontrado');
  if ((d.volumes_existentes || []).includes(`${projeto}_banco-dados`))
    faltam.push(`já existe o banco de uma instalação anterior (volume ${projeto}_banco-dados). O assistente não apaga dados: a TI decide se remove ou se usa outro nome de projeto (projeto_docker)`);
  if (s.memoria_gb.total < 2) faltam.push(`memória: ${s.memoria_gb.total} GB (mínimo 2 GB)`);
  if ((s.disco.livre_gb ?? 0) < 10) faltam.push(`disco livre: ${s.disco.livre_gb} GB (mínimo 10 GB)`);
  const imgs = d.imagens_locais || {};
  const todasLocais = Object.keys(imgs).length && Object.values(imgs).every(Boolean);
  const tar = existe(PACOTES, 'imagens-docker.tar');
  const net = s.internet && s.internet.docker_hub && s.internet.npm;
  let origem = null;
  if (todasLocais) origem = 'imagens já estão no servidor';
  else if (tar) origem = 'pacote offline pacotes/imagens-docker.tar';
  else if (net) origem = 'baixar da internet (Docker Hub e npm)';
  else if (d.rodando) faltam.push('sem as imagens: o servidor não acessa a internet e não há pacotes/imagens-docker.tar');
  return { possivel: faltam.length === 0, faltam, origem_imagens: origem, usar_pacote: !todasLocais && tar };
}

function avaliarNativo(s, cfg) {
  const faltam = [];
  const nodeRed = existe(PACOTES, 'node-red', 'node_modules', 'node-red', 'red.js');
  const deps = existe(PACOTES, 'coletor', 'node_modules', 'pg') || existe(KIT, 'nodered', 'coletor', 'node_modules', 'pg');
  const grafana = existe(PACOTES, 'grafana', 'bin', WIN ? 'grafana.exe' : 'grafana');
  const net = s.internet && s.internet.npm;
  if (!nodeRed && !net) faltam.push('Node-RED: falta pacotes/node-red e o servidor não acessa o npm');
  if (!deps && !net) faltam.push('bibliotecas do coletor: falta pacotes/coletor e o servidor não acessa o npm');
  if (!grafana) faltam.push('Grafana: falta pacotes/grafana (versão 11.2 portátil)');
  if (!cfg.postgres_existente || !cfg.postgres_existente.host) faltam.push('PostgreSQL: a TI precisa indicar um servidor PostgreSQL 13 ou mais novo (ou instalar o oficial) e um usuário administrador para criar o banco');
  if (s.memoria_gb.total < 2) faltam.push(`memória: ${s.memoria_gb.total} GB (mínimo 2 GB)`);
  if ((s.disco.livre_gb ?? 0) < 3) faltam.push(`disco livre: ${s.disco.livre_gb} GB (mínimo 3 GB)`);
  return { possivel: faltam.length === 0, faltam, node_red: nodeRed ? 'pacote' : 'npm', coletor: deps ? 'pacote' : 'npm' };
}

// Se o extrator organiza por ano/mês (…/2026/12), usa a pasta acima das datas, para continuar lendo nos meses seguintes
function raizDoSil(pasta, indicadas) {
  let p = pasta;
  while (/^(\d{4}|\d{1,2}|\d{4}-\d{2}|\d{6})$/.test(path.basename(p)) && !indicadas.some(i => path.resolve(i) === path.resolve(p))) p = path.dirname(p);
  return p;
}

// Pasta de rede (\\servidor\pasta ou //servidor/pasta): o Docker não monta direto; sem Docker o programa lê normalmente
const deRede = p => /^(\\\\|\/\/)/.test(String(p || ''));

function montarPlano(cfg, servidor, procura, rotas, licenca = null) {
  const docker = avaliarDocker(servidor, cfg.projeto_docker || 'controle-hh');
  const nativo = avaliarNativo(servidor, cfg);
  const preferido = cfg.modo_preferido || 'automatico';
  const pastaRede = rotas.pasta.disponivel && deRede(rotas.pasta.detalhes.pasta);
  let modo = 'bloqueado';
  if (pastaRede && preferido === 'automatico' && nativo.possivel) modo = 'nativo';
  else if (preferido !== 'nativo' && docker.possivel) modo = 'docker';
  else if (preferido !== 'docker' && nativo.possivel) modo = 'nativo';
  else if (docker.possivel) modo = 'docker';

  const portas = { paineis: primeiraLivre(cfg.portas.paineis, servidor.portas), coletor: primeiraLivre(cfg.portas.coletor, servidor.portas), diagnostico: primeiraLivre(cfg.portas.diagnostico || [1990, 19900, 8990], servidor.portas) };
  const faltam = modo === 'bloqueado' ? [...new Set([...docker.faltam.map(f => 'Docker: ' + f), ...nativo.faltam.map(f => 'Sem Docker: ' + f)])] : [];
  if (!portas.paineis) faltam.push('nenhuma das portas candidatas para os painéis está livre: ' + cfg.portas.paineis.join(', '));
  if (!portas.diagnostico) faltam.push('nenhuma das portas candidatas para a página de Diagnóstico está livre: ' + (cfg.portas.diagnostico || []).join(', '));
  if (!portas.coletor) faltam.push('nenhuma das portas candidatas para a configuração está livre: ' + cfg.portas.coletor.join(', '));
  if (!servidor.pode_escrever_na_pasta_de_instalacao) faltam.push(`sem permissão de gravar em ${cfg.pasta_instalacao}`);
  if (licenca && !licenca.ok) faltam.push('licença: ' + licenca.motivo);
  if (pastaRede && modo === 'docker') faltam.push(`a pasta do SIL está na rede (${rotas.pasta.detalhes.pasta}) e o Docker não lê pasta de rede direto. A TI pode montar essa pasta no servidor, só leitura, e indicar o caminho local, ou preparar a instalação sem Docker (pacotes do Node-RED e do Grafana e um PostgreSQL).`);
  if (faltam.length && modo !== 'bloqueado') modo = 'bloqueado';

  // Coleta: o que estiver disponível, da mais atualizada para a mais simples
  const b = rotas.banco, banco_sil = cfg.banco_sil || {};
  const coleta = {
    pasta: rotas.pasta.disponivel ? { usar: true, caminho: raizDoSil(rotas.pasta.detalhes.pasta, cfg.pastas_procurar || []), so_leitura: true,
      ritmo: 'lê cada arquivo assim que chega; confere a pasta a cada ' + (cfg.ritmo?.pasta_intervalo_s ?? 60) + ' s' } : { usar: false, motivo: rotas.pasta.motivo },
    banco: !b.disponivel ? { usar: 'nao', motivo: b.motivo }
      : (banco_sil.consultas && banco_sil.consultas.length ? { usar: 'ligado', ritmo: `lê só o que mudou a cada ${cfg.ritmo?.banco_intervalo_s ?? 60} s; se o SIL ficar lento, espera até ${cfg.ritmo?.banco_intervalo_max_s ?? 900} s` }
        : { usar: 'preparado', motivo: 'acesso ok; falta confirmar com a Vertech quais tabelas e colunas usar. Fica configurado e desligado, com um rascunho das consultas.' }),
    opc: rotas.opc.disponivel ? { usar: true, ritmo: 'o servidor OPC UA avisa cada mudança (assinatura), sem consultas em ciclo' } : { usar: false, motivo: rotas.opc.motivo },
    api: rotas.api.disponivel ? { usar: false, motivo: 'API respondeu; o leitor da API entra quando a Vertech passar o formato' } : { usar: false, motivo: rotas.api.motivo },
    manual: { usar: true }
  };
  coleta.apontamento_hh = procura.apontamento_hh
    ? { encontrado: procura.apontamento_hh.pasta, uso: 'planilhas de apontamento de HH encontradas; podem ser enviadas pela página de configuração ou salvas na mesma pasta do relatório do SIL' }
    : { encontrado: null, uso: 'nenhuma planilha de apontamento de HH encontrada; o modelo está na página de configuração' };
  if (coleta.pasta.usar && procura.alternativas?.length) coleta.pasta.alternativas = procura.alternativas.map(a => a.pasta);
  coleta.principal = coleta.banco.usar === 'ligado' ? 'banco do SIL (só leitura, incremental)' : coleta.pasta.usar ? 'pasta do SIL (só leitura)' : 'envio manual pela página';

  const ti = [];
  if (servidor.firewall && servidor.firewall.situacao === 'ligado' && portas.paineis)
    ti.push(`Liberar no firewall do servidor a entrada TCP nas portas ${portas.paineis} (painéis), ${portas.coletor} (configuração) e ${portas.diagnostico} (Diagnóstico), só para a rede da fábrica. O assistente não mexe no firewall.`);
  if (procura.ambigua) ti.push(`Há mais de uma pasta recebendo relatórios do SIL. O assistente escolheu ${rotas.pasta.detalhes.pasta}, que recebeu o mais recente. Confirme que é a pasta que o extrator usa; as outras: ${(procura.alternativas || []).map(a => a.pasta).join(', ')}.`);
  if (pastaRede && modo === 'nativo') ti.push(`A pasta do SIL está na rede: a conta que roda o Controle de HH precisa de permissão de leitura nela (${rotas.pasta.detalhes.pasta}). Letra de unidade mapeada não serve, porque o serviço não a enxerga: use o caminho de rede.`);
  if (!coleta.pasta.usar) ti.push('Indicar a pasta onde o extrator do SIL salva o relatório hora a hora e dar permissão de leitura para a conta do Controle de HH.');
  if (coleta.banco.usar === 'nao' && !(cfg.banco_sil && cfg.banco_sil.host)) ti.push('Opcional, para dados mais atualizados: criar um usuário só de leitura no banco do SIL (de preferência na réplica).');
  if (b.recusada) ti.push('O usuário informado do banco do SIL pode alterar dados. Criar um usuário só de leitura e informar de novo.');

  // Máquina virtual: o que muda para a TI
  const vm = servidor.vm || { virtual: false };
  if (vm.virtual) {
    ti.push(`Tirar um snapshot da VM (${vm.tipo}) antes da instalação; se algo der errado, volta ao estado de antes em minutos.`);
    ti.push('Incluir esta VM na rotina de backup da TI (o Controle de HH também guarda uma cópia diária do banco em backups/).');
    const ipsSemFixo = (vm.ip || []).filter(i => i.fixo === false);
    if (ipsSemFixo.length) ti.push(`O IP ${ipsSemFixo.map(i => i.ip).join(', ')} vem do DHCP e pode mudar. Reservar um IP fixo ou criar um nome na rede (ex.: controle-hh) para o link não quebrar.`);
    else ti.push(`Registrar um nome na rede para a VM (hoje ${vm.nome_dns}), para o link dos painéis não depender do IP.`);
    if ((servidor.memoria_gb?.total || 0) < 4 || (servidor.cpu || 2) < 2) ti.push('Recursos da VM abaixo do recomendado: deixar 2 vCPUs, 4 GB de RAM e 40 GB de disco.');
  }

  const passos = modo === 'docker' ? [
    `Copiar o kit para ${cfg.pasta_instalacao}`, 'Criar o arquivo .env com senhas aleatórias (só a conta de instalação lê)',
    docker.usar_pacote ? 'Carregar as imagens do pacote offline' : 'Imagens: ' + (docker.origem_imagens || ''), `Subir banco, coletor (porta ${portas.coletor}) e painéis (porta ${portas.paineis}) com Docker Compose`,
    'Gravar a configuração da coleta', 'Conferir se os três serviços respondem',
    'Ler os primeiros dados e cadastrar os equipamentos encontrados', 'Instalar o guardião (confere tudo a cada 5 minutos e faz o backup diário)',
    `Ligar a página de Diagnóstico (porta ${portas.diagnostico}): a TI clica, autoriza e vê o que está errado`
  ].filter(Boolean) : modo === 'nativo' ? [
    `Copiar o kit para ${cfg.pasta_instalacao}`, 'Criar o banco controle_hh e os usuários no PostgreSQL indicado pela TI',
    'Preparar Node-RED (coletor) e Grafana (painéis) sem Docker', 'Criar os scripts iniciar e parar',
    `Iniciar coletor (porta ${portas.coletor}) e painéis (porta ${portas.paineis})`, 'Gravar a configuração da coleta', 'Conferir se os serviços respondem',
    'Ler os primeiros dados e cadastrar os equipamentos encontrados', 'Instalar o guardião (confere tudo a cada 5 minutos e faz o backup diário)',
    `Ligar a página de Diagnóstico (porta ${portas.diagnostico}): a TI clica, autoriza e vê o que está errado`
  ] : [];

  return {
    modo, motivo_modo: modo === 'docker' ? 'Docker disponível: cada parte roda isolada e é fácil atualizar.' : modo === 'nativo' ? 'Sem Docker: roda com Node-RED, Grafana e o PostgreSQL indicado.' : 'Falta algo para instalar; veja a lista.',
    docker, nativo, portas, coleta, faltam, ti_precisa: ti, passos,
    servidor_resumo: { vm, sistema: servidor.sistema?.nome, nome: servidor.sistema?.computador || os.hostname() },
    seguranca: ['Não mexe em firewall, antivírus, serviços do Windows nem permissões de pastas.', 'Não varre a rede nem tenta senhas: usa só os acessos que a TI informou.',
      'No SIL, só leitura: consultas SELECT com limite de linhas e de tempo; arquivos do SIL nunca são movidos nem apagados.',
      'Senhas ficam só no arquivo .env do servidor, nunca no registro.', 'Tudo o que o assistente faz fica no registro (pasta registros).']
  };
}

module.exports = { montarPlano, KIT, PACOTES };
