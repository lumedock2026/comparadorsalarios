import re,os,json,html,unicodedata,collections,shutil
from playwright.sync_api import sync_playwright
import threading,functools,http.server
O=os.path.abspath(os.path.join(os.path.dirname(__file__),'..'))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=O))
threading.Thread(target=srv.serve_forever,daemon=True).start()
s=open(O+'/index.html',encoding='utf-8').read()
def og(u): return '<meta property="og:image" content="https://comparadorsalarios.pt/og.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="https://comparadorsalarios.pt/og.png">'
with sync_playwright() as p:
    br=p.chromium.launch(); g=br.new_page(); E=[]; g.on('pageerror',lambda e:E.append(str(e)))
    g.goto(f'http://127.0.0.1:{srv.server_port}/index.html'); g.wait_for_timeout(8000)
    print(g.evaluate('[st.profile,SC.mode]'))
    D=g.evaluate('CITIES.map(c=>{const r=calc(c);return{id:c.id,n:c.name,p:c.country,g:Math.round(r.gross),l:Math.round(r.net),s:Math.round(r.sav),r:Math.round(c.rentT1)}})')
    assert not E, 'Erros de JavaScript: '+str(E)
    assert len(D)==400, f'Esperadas 400 cidades, há {len(D)}'
    br.close()
slug=lambda t:re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',t).encode('ascii','ignore').decode().lower()).strip('-')
grp=collections.defaultdict(list)
for d in D: grp[(d['g'],d['l'])].append(d)
dup=[v for v in grp.values() if len(v)>1]
for v in dup:
    for d in v: d['e']='≈ '
by={}
for d in D:
    k=slug(d['n']); k=k if k not in by else d['id']; by[k]=d; d['k']=k
eur=lambda v:f'{v:,}'.replace(',',' ').replace('-','−')+' €'
urls=['/']
def page(path,title,desc,body,extra=''):
    os.makedirs(O+path,exist_ok=True); t=html.escape(title); ds=html.escape(desc)
    open(O+path+'index.html','w',encoding='utf-8').write(f'<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{t}</title><meta name="description" content="{ds}"><link rel="canonical" href="https://comparadorsalarios.pt{path}"><meta property="og:title" content="{t}"><meta property="og:description" content="{ds}">{og(path)}{extra}<style>body{{font:17px/1.6 system-ui;background:#0b1230;color:#eef;max-width:680px;margin:auto;padding:24px}}a{{color:#a5b4fc}}</style><a href="/">comparadorsalarios.pt</a><h1>{t}</h1>{body}</html>')
    urls.append(path)
note='<p><small>Cenário: 24 anos, IRS Jovem 50% (só em Portugal), T1 arrendado, transportes públicos. Líquido, renda e poupança são mensais; o bruto é anual. Valores estimados.</small></p>'
ART={'pt-porto': 'o', 'pt-funchal': 'o', 'pt-fundao': 'o', 'pt-sabugal': 'o', 'pt-entroncamento': 'o', 'pt-satao': 'o', 'pt-regua': 'o', 'pt-marco-de-canaveses': 'o', 'pt-cartaxo': 'o', 'pt-barreiro': 'o', 'pt-montijo': 'o', 'pt-seixal': 'o', 'pt-guarda': 'a', 'pt-amadora': 'a', 'pt-figueira': 'a', 'pt-covilha': 'a', 'pt-serta': 'a', 'pt-lousa': 'a', 'pt-marinha-grande': 'a', 'pt-nazare': 'a', 'pt-horta': 'a', 'pt-trofa': 'a', 'pt-maia': 'a', 'pt-povoa-de-varzim': 'a', 'pt-moita': 'a', 'pt-caldas': 'as', 'sa-rio': 'o', 'me-dubai': 'o', 'intl-luxemburgo': 'o', 'es-corunha': 'a', 'intl-haia': 'a', 'ca-quebec': 'a'}
def em(d):return {'o':'no','a':'na','as':'nas'}.get(ART.get(d['id']),'em')+' '+(d['n'][2:] if d['id']=='es-corunha' else d['n'])
def block(d):
    e=d.get('e',''); w='<p><small>≈ Aproximação: há outra cidade com o mesmo salário na base de dados.</small></p>' if e else ''
    return f'<h2>{html.escape(d["n"])}, {html.escape(d["p"])}</h2><ul><li>Salário bruto <b>anual</b>: {e}{eur(d["g"])}</li><li>Salário líquido mensal: {e}{eur(d["l"])}</li><li>Renda T1 por mês: {eur(d["r"])}</li><li>Poupança por mês: <b>{e}{eur(d["s"])}</b></li></ul>{w}'
for d in D:
    page(f'/cidade/{d["k"]}/',f'Salário líquido {em(d)}: {d.get("e","")}{eur(d["l"])}/mês, poupança {eur(d["s"])}',f'Salário, renda e poupança mensal estimada {em(d)}, {d["p"]}.',block(d)+note+f'<p><a href="/?s={d["id"]}">Abrir {html.escape(d["n"])} no comparador</a></p>')
for x,y in [('lisboa','madrid'),('lisboa','zurique'),('porto','lisboa'),('singapura','dubai')]:
    A,B=by[x],by[y]
    page(f'/comparar/{x}-vs-{y}/',f'{A["n"]} vs {B["n"]}: salário líquido e poupança',f'{A["n"]}: poupança {eur(A["s"])}/mês. {B["n"]}: {eur(B["s"])}/mês.',block(A)+block(B)+note+f'<p><a href="/?c={A["id"]},{B["id"]}">Abrir a comparação interativa</a></p>')
page('/rankings/','Salários e poupança por cidade','As 400 cidades ordenadas pela poupança mensal estimada.',note+'<ol>'+''.join(f'<li><a href="/cidade/{d["k"]}/">{html.escape(d["n"])}</a>: líquido {d.get("e","")}{eur(d["l"])}, poupança {d.get("e","")}{eur(d["s"])} por mês</li>' for d in sorted(D,key=lambda d:-d['s']))+'</ol><p><a href="/comparar/lisboa-vs-madrid/">Lisboa vs Madrid</a> · <a href="/comparar/lisboa-vs-zurique/">Lisboa vs Zurique</a> · <a href="/comparar/porto-vs-lisboa/">Porto vs Lisboa</a> · <a href="/comparar/singapura-vs-dubai/">Singapura vs Dubai</a></p>')
for path,to,t in [('/metodologia/','/#metodologia','Metodologia'),('/faq/','/#faq','Perguntas frequentes'),('/quiz/','/','Cidade Ideal')]:
    page(path,t,t+' · Comparador Salários',f'<p><a href="{to}">Continuar para o comparador</a></p>',f'<meta http-equiv="refresh" content="0;url={to}">'); urls.remove(path)
open(O+'/sitemap.xml','w').write('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>https://comparadorsalarios.pt{u}</loc></url>' for u in urls)+'</urlset>')
open(O+'/robots.txt','w').write('User-agent: *\nAllow: /\nSitemap: https://comparadorsalarios.pt/sitemap.xml\n')
bad=set()
for r,_,f in os.walk(O):
    for n in f:
        if n=='index.html' and r!=O:
            for h in re.findall(r'href="(/[^"#?]*)',open(r+'/'+n,encoding='utf-8').read()):
                if not os.path.exists(O+h+('index.html' if h.endswith('/') else '')): bad.add(h)
print(len(D),'cidades',len(urls),'urls',len(dup),'grupos',sum(map(len,dup)),'duplicadas; partidos:',bad)
assert not bad, 'Links partidos: '+str(bad)
