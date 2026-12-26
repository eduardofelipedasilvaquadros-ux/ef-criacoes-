# Várias profissionais e pausa livre (app do salão)

Decisões (coordenador, 26/12, a dona decide depois no cadastro do serviço):
- Preço: um preço por serviço, cobrado uma vez. Comissão dividida fica para depois.
- Pausa: cada serviço tem trechos, por exemplo aplicação 60 min, pausa 40, finalização 50. Pausa zero é o padrão, então o serviço comum não muda.
- Profissionais: cada trecho pode ter a sua profissional. O padrão é a mesma em todos os trechos.

## Modelo no banco (a fazer, SQL 053)
- `servicos` (dentro de barbearias.servicos, jsonb): novo campo `trechos`: lista de {nome, min, pausa, profissional}. Ausente = um trecho com a duração atual e sem pausa (serviço comum igual a hoje).
- `ocupacoes`: uma linha por trecho de trabalho. A restrição `sem_horario_duplo` continua valendo linha a linha. Trecho de pausa não gera linha, então a profissional fica livre.
- `reservas` e `agendamentos` ganham `trecho_ini`/`trecho_fim` implícitos pelas linhas de ocupação; o horário de início e o fim total continuam nas colunas atuais.
- Cancelar e remarcar: liberam ou movem todos os trechos juntos (mesma reserva_id/agendamento_id nas linhas).

## Testes locais (salao_teste), antes de qualquer SQL no ef-saas
1. Serviço comum (sem trechos) gera uma linha de ocupação e o mesmo horário de antes.
2. Serviço com dois trechos e pausa: a profissional fica livre na pausa e aparece para outra cliente.
3. Duas clientes nunca ficam com a mesma profissional no mesmo horário, inclusive com trechos.
4. Cancelar libera todos os trechos; remarcar move todos.
5. Trecho com profissional diferente ocupa só a linha dela.

## Ainda não feito
- SQL 053 e testes; nucleo.js (horários livres por trecho); escolha de horário; agenda da dona; cadastro do serviço com trechos.
