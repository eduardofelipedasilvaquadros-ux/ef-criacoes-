/* =========================================================
   Área da EF: painel de medição (roteiro, etapa 5).
   Dados: medicao_painel_ef (sql/048), só admin da EF.
   ?demo=1 mostra dados fictícios para conferir a tela sem banco.
   ========================================================= */
(function () {
"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MENS = { em_dia: "Em dia", atrasada: "Atrasada", cancelada: "Cancelada", suspensa: "Suspensa", teste: "Teste grátis", lead: "Lead", demo: "Demo" };
const CLASSE = { em_dia: "ok", atrasada: "neg", cancelada: "muted", suspensa: "muted", teste: "muted", lead: "muted", demo: "muted" };
let dias = 30;

const FICTICIO = {
  totais: { dias: 30, lojas: 3, pagantes: 2, em_dia: 1, atrasadas: 1, canceladas: 0, links_abertos: 184, agendamentos_concluidos: 312, faltas_com_sinal: 9, faltas_sem_sinal: 14 },
  lojas: [
    { nome: "Barbearia Exemplo Um", situacao: "pagante", mensalidade: "em_dia", vencimento: "2027-01-10", links_abertos: 96, dias_com_painel: 22, agendamentos_concluidos: 201, faltas_com_sinal: 6, faltas_sem_sinal: 8 },
    { nome: "Barbearia Exemplo Dois", situacao: "pagante", mensalidade: "atrasada", vencimento: "2026-12-15", links_abertos: 61, dias_com_painel: 9, agendamentos_concluidos: 74, faltas_com_sinal: 3, faltas_sem_sinal: 4 },
    { nome: "Barbearia Exemplo Três", situacao: "teste", mensalidade: "teste", vencimento: null, links_abertos: 27, dias_com_painel: 5, agendamentos_concluidos: 37, faltas_com_sinal: 0, faltas_sem_sinal: 2 }
  ]
};

function cartao(rotulo, valor, dica) {
  return `<div class="card med-cartao"><small>${esc(rotulo)}</small><b>${esc(valor)}</b><span class="muted">${esc(dica)}</span></div>`;
}

function pintar(d) {
  const t = d.totais, lojas = d.lojas || [];
  $("#medCartoes").innerHTML = [
    cartao("Mensalidades em dia", `${t.em_dia} de ${t.pagantes}`, "pagantes que já pagaram o período"),
    cartao("Mensalidades atrasadas", String(t.atrasadas), t.atrasadas ? "cobrar antes de virar cancelamento" : "nenhuma atrasada"),
    cartao("Links abertos", String(t.links_abertos), "vezes que um cliente abriu o link"),
    cartao("Atendimentos concluídos", String(t.agendamentos_concluidos), `${t.faltas_com_sinal + t.faltas_sem_sinal} faltas (${t.faltas_com_sinal} com sinal)`)
  ].join("");
  $("#medLinhas").innerHTML = lojas.length ? lojas.map(l => {
    const feitos = +l.agendamentos_concluidos || 0, faltas = (+l.faltas_com_sinal || 0) + (+l.faltas_sem_sinal || 0), tot = Math.max(1, feitos + faltas);
    const pf = Math.round(feitos / tot * 100), pq = 100 - pf;
    return `<tr>
      <td><b>${esc(l.nome)}</b><div class="muted med-sub">${esc(l.situacao)}${l.vencimento ? " · vence " + esc(l.vencimento) : ""}</div></td>
      <td><span class="chip ${CLASSE[l.mensalidade] || "muted"}">${esc(MENS[l.mensalidade] || l.mensalidade)}</span></td>
      <td class="num opc-pc">${esc(l.links_abertos)}</td>
      <td class="num opc-pc">${esc(l.dias_com_painel)} de ${esc(d.dias)}</td>
      <td><div class="med-barra" title="${feitos} feitos, ${faltas} faltas"><i class="verde" style="width:${pf}%"></i><i class="verm" style="width:${pq}%"></i></div><small class="muted">${feitos} feitos · ${faltas} faltas</small></td>
    </tr>`;
  }).join("") : `<tr><td colspan="5" class="muted">Nenhuma barbearia ainda.</td></tr>`;
}

async function carregar() {
  const { data, error } = await BB.sb.rpc("medicao_painel_ef", { p_dias: dias });
  if (error) throw error;
  return data;
}

async function abrir() {
  if (location.search.indexOf("demo=1") >= 0) {
    $("#telaCarregando").hidden = true; $("#telaMedicao").hidden = false;
    $("#quem").textContent = "dados fictícios";
    FICTICIO.totais.dias = dias; pintar(FICTICIO); return;
  }
  if (BB.configErro) { mostrar(BB.configErro); return; }
  const { data: s } = await BB.sb.auth.getSession();
  if (!s || !s.session) { location.replace("index.html"); return; }
  try {
    const d = await carregar();
    $("#quem").textContent = s.session.user.email;
    $("#telaCarregando").hidden = true; $("#telaMedicao").hidden = false;
    pintar(d);
  } catch (e) {
    mostrar(/SEM_PERMISSAO/.test(e && e.message || "") ? "Esta conta não é administradora da EF." : "Não consegui carregar a medição.");
  }
}

function mostrar(t) { $("#telaCarregando").hidden = true; $("#telaMedicao").hidden = true; $("#erroMsg").textContent = t; $("#telaErro").hidden = false; }

document.querySelectorAll("#medPeriodo button").forEach(b => b.onclick = async () => {
  document.querySelectorAll("#medPeriodo button").forEach(x => x.classList.toggle("on", x === b));
  dias = +b.dataset.d;
  if (location.search.indexOf("demo=1") >= 0) { FICTICIO.totais.dias = dias; pintar(FICTICIO); return; }
  try { pintar(await carregar()); } catch (e) { mostrar("Não consegui carregar a medição."); }
});

abrir().catch(e => { console.error(e); mostrar("Algo deu errado ao abrir. Tente de novo."); });
})();
