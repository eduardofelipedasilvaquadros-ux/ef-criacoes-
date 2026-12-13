"""Gera relatórios .xlsx FICTÍCIOS no mesmo formato do relatório hora a hora do SIL
(8 abas) e uma planilha de apontamento de HH. Uso:
  python3 gerar_exemplo.py <pasta_saida> [dias] [data_inicio AAAA-MM-DD]
"""
import random, sys, datetime as dt
from openpyxl import Workbook

saida = sys.argv[1]
dias = int(sys.argv[2]) if len(sys.argv) > 2 else 7
ini = dt.datetime.fromisoformat(sys.argv[3]) if len(sys.argv) > 3 else dt.datetime(2026, 12, 1)
rnd = random.Random(42)
LIN = ['591', '592', '593']
DEF = ['Pescoço torto', 'Trincas', 'Espessuras', 'Boca', 'Bolha na selagem', 'Fundo', 'Ombro']
EQ = ['Paletizadora', 'Cintadora', 'Aranha', 'Tombamento (saída do lehr)', 'Máquina IS', 'Enfornadeira']
CAU = ['Falha de sensor', 'Queda de camadas', 'Garrafas tombadas', 'Falha na aranha', 'Troca de válvula', 'Ajuste de molde']
f = lambda d: d.strftime('%Y-%m-%d %H:%M:%S')
turno = lambda h: 'A' if h < 8 else ('B' if h < 16 else 'C')

def sheet(wb, nome, cab, linhas):
    ws = wb.create_sheet(nome); ws.append(cab)
    for l in linhas: ws.append(l)

for d in range(dias):
    dia0 = ini + dt.timedelta(days=d)
    wb = Workbook(); wb.remove(wb.active)
    resumo, hora, imp, sec, just, pm, apo, opc = [], [], [], [], [], [], [], []
    for L in LIN:
        base_gly = {'591': .78, '592': .62, '593': .80}[L]
        cort_t = vol_t = 0
        for h in range(24):
            t = dia0 + dt.timedelta(hours=h)
            parada = rnd.random() < .04
            cortes = 0 if parada else rnd.uniform(24000, 27000)
            gly = max(.3, min(.95, rnd.gauss(base_gly, .05)))
            vol = round(cortes * gly)
            cort_t += cortes; vol_t += vol
            dif_i = round(abs(rnd.gauss(2.2, 1.6)), 2); dif_b = round(abs(rnd.gauss(.5, .4)), 2)
            hora.append([L, f(t), turno(h), dif_i, dif_b, round(100 * gly, 2) if vol else 0,
                         round(rnd.uniform(4, 14), 2), round(vol / 3400, 2), vol,
                         round(rnd.uniform(0, 2), 2), round(rnd.uniform(0, 2), 2) if rnd.random() > .3 else None])
            for _ in range(rnd.randint(1, 4)):
                imp.append([L, f(t), 'falso_rejeito' if rnd.random() < .75 else 'defeito_real', rnd.choice(DEF),
                            str(rnd.randint(1, 140)), str(rnd.randint(1, 12)), str(rnd.randint(1, 3)),
                            rnd.randint(20, 400), round(rnd.uniform(1, 12), 2)])
            if dif_i > 3 and rnd.random() < .6:
                just.append([L, f(t), rnd.choice('ABC'), rnd.choice(DEF), 'falso_rejeito' if rnd.random() < .7 else 'defeito_real'])
            if parada or rnd.random() < .05:
                pm.append([L, f(t), rnd.choice('ABC'), 'parada'])
            apo.append([L, f(t), rnd.choice(['', '', 'Troca de artigo', 'Muitas trincas', 'Ajuste de forno']),
                        round(vol / 3400), rnd.choice([0, 0, 5, 10])])
        for _ in range(rnd.randint(3, 7)):
            s = dia0 + dt.timedelta(minutes=rnd.randint(0, 23 * 60))
            dur = rnd.choice([2, 4, 6, 8, 12, 15, 20, 35, 50, 90])
            opc.append([L, f(s), f(s + dt.timedelta(minutes=dur)), dur, rnd.choice(EQ), rnd.choice(CAU)])
        resumo.append([L, round(cort_t), vol_t, round(100 * vol_t / cort_t, 2) if cort_t else 0, 24])
        for s in range(1, 13):
            sec.append([L, str(s), rnd.randint(200, 3000), round(rnd.uniform(3, 15), 2)])
    sheet(wb, 'Resumo', ['Linha', 'Cortes', 'Volume (garrafas)', 'GLY consolidado (%)', 'Horas com leitura de boca'], resumo)
    sheet(wb, 'Diferenças por hora', ['Linha', 'Data/hora', 'Turno', 'Dif. inspetores (%)', 'Dif. boca (%)', 'GLY (%)',
                                      'Spoilage (%)', 'Bulks', 'Volume', 'Boca A (%)', 'Boca B (%)'], hora)
    sheet(wb, 'Justificativas', ['Linha', 'Data/hora', 'Perna', 'Causa', 'Classificação'], just)
    sheet(wb, 'Impactos e defeitos', ['Linha', 'Data/hora', 'Classificação', 'Defeito', 'Molde', 'Seção', 'Cavidade',
                                      'Quantidade rejeitada', 'Impacto (%)'], imp)
    sheet(wb, 'Impacto por seção', ['Linha', 'Seção', 'Quantidade rejeitada', 'Participação (%)'], sec)
    sheet(wb, 'Paradas manuais', ['Linha', 'Data/hora', 'Perna', 'Status'], pm)
    sheet(wb, 'Apontamentos', ['Linha', 'Data/hora', 'Causa GLY', 'Bulks manual', 'Refugo manual (min)'], apo)
    sheet(wb, 'Navios OPC', ['Linha', 'Início', 'Fim', 'Duração (min)', 'Equipamento', 'Causa'], opc)
    wb.save(f"{saida}/relatorio_hora-a-hora_{dia0:%Y-%m-%d}_FICTICIO.xlsx")

# Apontamento de HH fictício
wb = Workbook(); ws = wb.active; ws.title = 'Intervenções'
ws.append(['OS', 'Linha', 'Equipamento', 'Tipo', 'Falha', 'Início', 'Fim', 'Técnicos', 'Especialidade', 'Descrição'])
ESP = ['Mecânica', 'Elétrica', 'Automação', 'Moldes']
for i in range(dias * 9):
    s = ini + dt.timedelta(minutes=rnd.randint(0, dias * 24 * 60 - 300))
    tipo = rnd.choice(['corretiva', 'corretiva', 'preventiva', 'preventiva', 'preditiva', 'melhoria'])
    ws.append([f'OS-{1000 + i}', rnd.choice(LIN), rnd.choice(EQ), tipo, 'sim' if tipo == 'corretiva' else 'não',
               f(s), f(s + dt.timedelta(minutes=rnd.choice([20, 30, 45, 60, 90, 120, 180, 240]))),
               rnd.choice([1, 1, 2, 2, 3]), rnd.choice(ESP), 'Intervenção fictícia'])
wb.save(f"{saida}/apontamento_hh_FICTICIO.xlsx")
print('ok')
