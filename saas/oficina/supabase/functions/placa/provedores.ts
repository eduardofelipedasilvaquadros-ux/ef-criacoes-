// =====================================================================
// Fornecedores da consulta de placa. Toda conversa com a API fica AQUI.
// Trocar de fornecedor = escrever outro objeto com a mesma função
// "consultar" e registrar em FORNECEDORES. Banco, tela e contagem não mudam.
// =====================================================================

export interface DadosCarro {
  marca: string;
  modelo: string;
  ano: string;          // "2019/2020" (fabricação/modelo) ou só "2020"
  cor: string;
  combustivel: string;
}

export interface Resposta {
  encontrado: boolean;
  dados: DadosCarro | null;
  cobrada: boolean;     // false = não custou nada (placa de teste ou bônus)
}

export interface Fornecedor {
  nome: string;
  consultar(placa: string): Promise<Resposta>;
}

// fora do ar / erro do lado deles: não é cobrado e não conta no limite
export class ForaDoAr extends Error {}

const txt = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
// "TOYOTA" -> "Toyota", mas siglas curtas ficam: "VW", "BMW", "XEI"
const titulo = (s: string) => s.replace(/\p{L}+/gu, w => w.length <= 3 ? w : w[0].toUpperCase() + w.slice(1).toLowerCase());

// pega o primeiro campo que existir, aceitando nomes em português ou inglês,
// soltos na raiz ou dentro de "data" / "veiculo" / "resultado"
function campo(j: any, nomes: string[]): unknown {
  const lugares = [j, j?.data, j?.veiculo, j?.resultado, j?.data?.veiculo, j?.result];
  for (const l of lugares) {
    if (!l || typeof l !== "object") continue;
    for (const n of nomes) if (l[n] != null && l[n] !== "") return l[n];
  }
  return null;
}

export function normalizar(j: any): DadosCarro {
  const fab = txt(campo(j, ["ano_fabricacao", "anoFabricacao", "ano_fab", "year_manufacture"]), 4);
  const mod = txt(campo(j, ["ano_modelo", "anoModelo", "ano_mod", "year_model"]), 4);
  const anoSolto = txt(campo(j, ["ano", "year"]), 9);
  const ano = fab && mod ? (fab === mod ? mod : fab + "/" + mod) : (mod || fab || anoSolto);
  const versao = txt(campo(j, ["versao", "version"]), 60);
  let modelo = txt(campo(j, ["modelo", "model"]), 60);
  // alguns fornecedores mandam "VW/GOL 1.6": a marca sai do modelo
  let marca = txt(campo(j, ["marca", "brand", "fabricante"]), 40);
  if (!marca && modelo.includes("/")) { [marca, modelo] = [modelo.split("/")[0], modelo.split("/").slice(1).join("/")]; }
  if (versao && !modelo.toLowerCase().includes(versao.toLowerCase())) modelo = txt(modelo + " " + versao, 60);
  return {
    marca: titulo(marca).slice(0, 40),
    modelo: titulo(modelo).slice(0, 60),
    ano: ano.slice(0, 9),
    cor: titulo(txt(campo(j, ["cor", "color"]), 30)),
    combustivel: titulo(txt(campo(j, ["combustivel", "fuel"]), 30))
  };
}

// ------------------------------------------------------------------
// consultadeplaca.net
// O endereço e o jeito de mandar a chave estão no painel deles depois
// do login (Desenvolvedores / OpenAPI). CONFERIR ANTES DE PUBLICAR:
//   · CDP_URL  = endereço da consulta básica, com {placa} no lugar da placa
//   · cabeçalho da chave (aqui vai como "Authorization: Bearer" e "x-api-key")
// Placas de teste grátis: TST0001 (achou), TST0002 (não achou), TST0003 (fora do ar).
// ------------------------------------------------------------------
const PLACAS_TESTE = new Set(["TST0001", "TST0002", "TST0003"]);

export const consultadeplaca: Fornecedor = {
  nome: "consultadeplaca",
  async consultar(placa) {
    const chave = Deno.env.get("CDP_API_KEY");
    const url = Deno.env.get("CDP_URL");
    if (!chave || !url) throw new ForaDoAr("fornecedor sem chave ou endereço");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    let r: Response;
    try {
      r = await fetch(url.replace("{placa}", encodeURIComponent(placa)), {
        headers: { "Authorization": "Bearer " + chave, "x-api-key": chave, "accept": "application/json" },
        signal: ctl.signal
      });
    } catch {
      throw new ForaDoAr("sem resposta");
    } finally { clearTimeout(t); }
    const teste = PLACAS_TESTE.has(placa);
    if (r.status === 404) return { encontrado: false, dados: null, cobrada: !teste };
    if (r.status === 401 || r.status === 403) throw new ForaDoAr("chave recusada (" + r.status + ")");
    if (r.status === 402) throw new ForaDoAr("sem saldo no fornecedor");
    if (!r.ok) throw new ForaDoAr("erro " + r.status);
    let j: any = null;
    try { j = await r.json(); } catch { throw new ForaDoAr("resposta inválida"); }
    const naoAchou = j?.encontrado === false || j?.found === false || j?.success === false && /n[aã]o encontrad|not found/i.test(JSON.stringify(j));
    if (naoAchou) return { encontrado: false, dados: null, cobrada: !teste };
    const d = normalizar(j);
    if (!d.marca && !d.modelo) return { encontrado: false, dados: null, cobrada: !teste };
    return { encontrado: true, dados: d, cobrada: !teste };
  }
};

// ------------------------------------------------------------------
// Simulado (segredo PLACA_MODO=simulado): para testar sem chave e sem custo.
// Imita as placas de teste e devolve um carro de exemplo para as outras.
// ------------------------------------------------------------------
const EXEMPLOS: DadosCarro[] = [
  { marca: "Toyota", modelo: "Corolla XEi 2.0", ano: "2019/2020", cor: "Prata", combustivel: "Flex" },
  { marca: "Volkswagen", modelo: "Gol 1.6 MSI", ano: "2018/2019", cor: "Branca", combustivel: "Flex" },
  { marca: "Chevrolet", modelo: "Onix LT 1.0", ano: "2021/2021", cor: "Preta", combustivel: "Flex" },
  { marca: "Fiat", modelo: "Strada Freedom 1.3", ano: "2022/2023", cor: "Vermelha", combustivel: "Flex" }
];
export const simulado: Fornecedor = {
  nome: "simulado",
  async consultar(placa) {
    if (placa === "TST0002") return { encontrado: false, dados: null, cobrada: false };
    if (placa === "TST0003") throw new ForaDoAr("teste fora do ar");
    const n = [...placa].reduce((s, c) => s + c.charCodeAt(0), 0);
    return { encontrado: true, dados: EXEMPLOS[n % EXEMPLOS.length], cobrada: false };
  }
};

export const FORNECEDORES: Record<string, Fornecedor> = { consultadeplaca, simulado };
