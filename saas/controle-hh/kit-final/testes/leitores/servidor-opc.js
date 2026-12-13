// Servidor OPC UA simulado: uma tag de parada por equipamento, controlada pelo teste.
const { OPCUAServer } = require('node-opcua-server');
const { Variant, DataType } = require('node-opcua-variant');
(async () => {
  const server = new OPCUAServer({ port: Number(process.argv[2]) || 48400, resourcePath: '/UA/SIL', buildInfo: { productName: 'SIL simulado' } });
  await server.initialize();
  const ns = server.engine.addressSpace.getOwnNamespace();
  const dev = ns.addObject({ organizedBy: server.engine.addressSpace.rootFolder.objects, browseName: 'Linha591' });
  const estado = { parada: false, causa: '' };
  ns.addVariable({ componentOf: dev, browseName: 'MaquinaIS.Parada', nodeId: 's=Linha591.MaquinaIS.Parada', dataType: 'Boolean',
    value: { get: () => new Variant({ dataType: DataType.Boolean, value: estado.parada }) } });
  ns.addVariable({ componentOf: dev, browseName: 'MaquinaIS.CausaParada', nodeId: 's=Linha591.MaquinaIS.CausaParada', dataType: 'String',
    value: { get: () => new Variant({ dataType: DataType.String, value: estado.causa }) } });
  await server.start();
  console.log('OPC pronto', server.getEndpointUrl());
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => {
    for (const l of d.split('\n').filter(Boolean)) {
      const [cmd, ...r] = l.trim().split(' ');
      if (cmd === 'parar') { estado.causa = r.join(' ') || 'Falha de sensor'; estado.parada = true; }
      if (cmd === 'voltar') estado.parada = false;
      console.log('estado', JSON.stringify(estado));
    }
  });
})();
