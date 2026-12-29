"""Junta o app numa página só, em modo demonstração. Uso: python3 montar.py saida.html"""
import base64, pathlib, re, sys
N = pathlib.Path(__file__).resolve().parent.parent
b = lambda p, m: f"data:{m};base64," + base64.b64encode(p.read_bytes()).decode()
css = (N / "nucleo/estilo.css").read_text()
css = re.sub(r'url\("(fontes/[^"]+)"\)', lambda m: f'url("{b(N / "nucleo" / m[1], "font/woff2")}")', css)
fotos = ",".join(f'{p.stem}:"{b(p, "image/jpeg")}"' for p in sorted((N / "nucleo/fotos").glob("*.jpg")))
logo = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else N.parent.parent / "logo-fenrir.png"
js = lambda p: "<script>" + (N / p).read_text().replace("</script", "<\\/script") + "</script>"
pathlib.Path(sys.argv[1]).write_text(f"""<!DOCTYPE html>
<html lang="pt-BR" data-visual="trena"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#080808">
<title>Orçamentos de serviços</title>
<meta name="claude:search" content="Demonstração de um app de orçamentos para eletricista, pintor, encanador e pedreiro. O prestador escolhe as áreas, monta o orçamento por itens e etapas da obra e abre a página em que o cliente aprova ou pede mudança. Visual preto e dourado com fita de trena, e outros dois visuais para trocar em Ajustes. Dados de exemplo."><style>{css}</style></head><body><div id="app"></div>
<script>window.ORC_DEMO=true;window.ORC_UMA_PAGINA=true;window.ORC_LOGO="{b(logo, "image/png")}";window.ORC_FOTOS={{{fotos}}};</script>
{js("nucleo/comum.js")}{js("painel/painel.js")}{js("ver/ver.js")}
<script>(()=>{{const app=document.getElementById("app");let painel=null,ver=null;
const ir=()=>{{const m=location.hash.match(/^#ver-(\\w+)/);if(ver){{ver.parar();ver=null}}
if(m){{let meu=false;try{{meu=sessionStorage.getItem("orc-meu")==="1";sessionStorage.removeItem("orc-meu")}}catch(e){{}}app.innerHTML="";ver=ORC_VER(app,m[1],meu);scrollTo(0,0)}}
else if(!painel)painel=ORC_PAINEL(app);else if(ir.era)painel.desenhar();ir.era=!!m}};
addEventListener("hashchange",ir);ir()}})();</script></body></html>""")
