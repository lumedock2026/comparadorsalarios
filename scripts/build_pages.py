import math
import datetime,json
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
    D=g.evaluate('CITIES.map(c=>{const r=calc(c);return{id:c.id,n:c.name,p:c.country,g:Math.round(r.gross),l:Math.round(r.net),s:Math.round(r.sav),r:Math.round(c.rentT1),rg:c.region,gr:c.group,ppc:r.ppc}})')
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
eur=lambda v:'N/D' if v is None else f'{v:,}'.replace(',',' ').replace('-','−')+' €'
urls=['/']
def page(path,title,desc,body,extra=''):
    os.makedirs(O+path,exist_ok=True)
    parts=[('/','Início')]+([(f'/{path.split("/")[1]}/',{'cidade':'Cidades','comparar':'Comparações'}.get(path.split('/')[1],title))] if path.count('/')>2 else [])+[(path,title)]
    extra+='<script type="application/ld+json">'+json.dumps({'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i+1,'name':n,'item':'https://comparadorsalarios.pt'+u} for i,(u,n) in enumerate(parts)]},ensure_ascii=False)+'</script>'
    body='<nav>'+' › '.join(f'<a href="{u}">{html.escape(n)}</a>' for u,n in parts[:-1])+'</nav>'+body
    t=html.escape(title); ds=html.escape(desc)
    open(O+path+'index.html','w',encoding='utf-8').write(f'<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{t} | Comparador Salários</title><meta name="description" content="{ds}"><link rel="canonical" href="https://comparadorsalarios.pt{path}"><meta property="og:title" content="{t}"><meta property="og:description" content="{ds}">{og(path)}{extra}<style>body{{font:17px/1.6 system-ui;background:#0b1230;color:#eef;max-width:680px;margin:auto;padding:24px}}a{{color:#a5b4fc}}</style><a href="/">comparadorsalarios.pt</a><h1>{t}</h1>{body}</html>')
    urls.append(path)
note='<p><small>Cenário: 24 anos, IRS Jovem 50% (só em Portugal), T1 arrendado, transportes públicos. Líquido, renda e poupança são mensais; o bruto é anual. Valores estimados.</small></p>'
ART={'pt-porto': 'o', 'pt-funchal': 'o', 'pt-fundao': 'o', 'pt-sabugal': 'o', 'pt-entroncamento': 'o', 'pt-satao': 'o', 'pt-regua': 'o', 'pt-marco-de-canaveses': 'o', 'pt-cartaxo': 'o', 'pt-barreiro': 'o', 'pt-montijo': 'o', 'pt-seixal': 'o', 'pt-guarda': 'a', 'pt-amadora': 'a', 'pt-figueira': 'a', 'pt-covilha': 'a', 'pt-serta': 'a', 'pt-lousa': 'a', 'pt-marinha-grande': 'a', 'pt-nazare': 'a', 'pt-horta': 'a', 'pt-trofa': 'a', 'pt-maia': 'a', 'pt-povoa-de-varzim': 'a', 'pt-moita': 'a', 'pt-caldas': 'as', 'sa-rio': 'o', 'me-dubai': 'o', 'intl-luxemburgo': 'o', 'es-corunha': 'a', 'intl-haia': 'a', 'ca-quebec': 'a'}
def em(d):return {'o':'no','a':'na','as':'nas'}.get(ART.get(d['id']),'em')+' '+(d['n'][2:] if d['id']=='es-corunha' else d['n'])
F=json.load(open(O+'/data.json',encoding='utf-8')).get('fotos') or {}
def foto(d):
    f=F.get(d['id'])
    if not f:return ''
    e=html.escape
    return f'<figure style="margin:0"><img src="{e(f["url"])}" alt="{e(d["n"])}, {e(d["p"])}" loading="lazy" style="width:100%;border-radius:10px"><figcaption><small><a href="{e(f["pagina"])}">{e(f["atrib"])}</a> · <a href="{e(f["licencaUrl"] or f["pagina"])}">{e(f["licenca"])}</a></small></figcaption></figure>'
MD=json.load(open(O+'/data/medianos.json',encoding='utf-8'))
def mednota(d):
    t=(json.load(open(O+'/data.json',encoding='utf-8')).get('stats') or {}).get(d['id'])
    if t:return f'<p><small>≈ Mediana regional de {t["area"]} ({t["fonte"]}, {t["ano"]}), não da cidade.</small></p>'
    o=(json.load(open(O+'/data.json',encoding='utf-8')).get('oews') or {}).get(d['id'])
    if o:return f'<p><small>≈ Mediana da área metropolitana {o["area"]}: {o["usd"]} USD/ano (BLS OEWS, maio 2025), não do município.</small></p>'
    if d['gr']=='pt':return '<p><small>≈ Ganho mediano regional NUTS II (Quadros de Pessoal 2024, GEP/INE), não do concelho.</small></p>'
    return '<p><small>'+('Salário mediano: N/D (sem referência fiável).' if d['s'] is None else '≈ Salário mediano: estimativa a partir de estatísticas oficiais (2023–2025).' if d['id'] in MD['anual'] else '≈ Mediana regional de referência (sem mediana própria).')+'</small></p>'
def block(d):
    e=d.get('e',''); w='<p><small>≈ Aproximação: há outra cidade com o mesmo salário na base de dados.</small></p>' if e else ''
    return f'<h2>{html.escape(d["n"])}, {html.escape(d["p"])}</h2><ul><li>Salário bruto <b>anual</b>: {e}{eur(d["g"])}</li><li>Salário líquido mensal: {e}{eur(d["l"])}</li><li>Renda T1 por mês: {eur(d["r"])}</li><li>Poupança por mês: <b>{e}{eur(d["s"])}</b></li></ul>{w}'
L=lambda u,t:f'<a href="{u}">{html.escape(t)}</a>'
CU=lambda d:f'/cidade/{d["k"]}/'
UL=lambda x:'<ul>'+''.join(f'<li>{i}</li>' for i in x)+'</ul>'
PAIRS=[(by[x],by[y]) for x,y in [('lisboa','madrid'),('lisboa','zurique'),('porto','lisboa'),('singapura','dubai'),('lisboa','guarda'),('lisboa','fundao'),('porto','chaves'),('lisboa','braga'),('porto','viseu'),('lisboa','castelo-branco'),('lisboa','evora'),('porto','guarda')]]
CP=lambda A,B:L(f'/comparar/{A["k"]}-vs-{B["k"]}/',f'{A["n"]} vs {B["n"]}')
Q=(json.load(open(O+'/data.json',encoding='utf-8')).get('qol') or {})
def clip(v):return min(100,max(5,v))
def calc_qol(d):
    q=Q.get(d['id'])
    if d['s'] is None or not q or q[0] is None:return None
    lg=lambda v,a,b:clip(5+95*math.log(max(v,a)/a)/math.log(b/a));s=d['s'];P=[(-600,5),(0,12),(200,50),(1000,80),(2500,100)];S=5 if s<=-600 else 100
    for (a,x),(b,y) in zip(P,P[1:]):
        if a<s<=b:S=x+(y-x)*(s-a)/(b-a)
    return clip((.58*clip(q[0])**-.35+.20*S**-.35+.17*lg(d['ppc'],600,6000)**-.35+.05*lg(d['l'],500,7000)**-.35)**(-1/.35))
nf=lambda v:'—' if v is None else f'≈ {v:.1f}'.replace('.',',')
def qline(d):return f'<p>Qualidade de Vida: <b>{nf(calc_qol(d))}</b> · Bem-estar: <b>{nf((Q.get(d["id"]) or [None])[0])}</b> (0–100)</p>'
HUB=L('/cidade/','Todas as cidades')+' · '+L('/rankings/','Rankings')+' · '+L('/comparar/','Comparações')
for d in D:
    near=sorted((x for x in D if x is not d and x['p']==d['p']),key=lambda x:(x['rg']!=d['rg'],abs((x['l'] or 0)-(d['l'] or 0))))[:5]
    cps=[CP(A,B) for A,B in PAIRS if d in (A,B)]
    page(CU(d),f'Salário Líquido e Custo de Vida {em(d)} (2027) — Renda e Poupança',f'Salário líquido, renda e poupança mensal estimada {em(d)} com o OE 2027. Compara com 400 cidades.',foto(d)+block(d)+mednota(d)+qline(d)+note+f'<p>{L("/?s="+d["id"],"Abrir no comparador")}</p>'+('<h2>Cidades relacionadas</h2>'+UL(L(CU(x),x['n']) for x in near) if near else '')+(UL(cps) if cps else '')+f'<p>{HUB}</p>')
def grupo(d):return d['p']+(' — '+d['rg'] if d['p']=='Portugal' else '')
G=collections.defaultdict(list)
for d in D:G[grupo(d)].append(d)
page('/cidade/','Salário líquido e custo de vida em 400 cidades','400 cidades, 132 localidades em Portugal, com salário líquido, renda e poupança (OE 2027).',''.join(f'<h2>{html.escape(k)}</h2>'+UL(L(CU(d),d['n']) for d in sorted(v,key=lambda d:d['n'])) for k,v in sorted(G.items(),key=lambda kv:(not kv[0].startswith('Portugal'),kv[0])))+f'<p>{HUB}</p>')
for A,B in PAIRS:
    page(f'/comparar/{A["k"]}-vs-{B["k"]}/',f'{A["n"]} vs {B["n"]}: Onde Sobra Mais Dinheiro em 2027?',f'Poupança mensal: {A["n"]} {eur(A["s"])}, {B["n"]} {eur(B["s"])}. Salário líquido e renda (OE 2027).',block(A)+qline(A)+block(B)+qline(B)+note+f'<p>{L("/?c="+A["id"]+","+B["id"],"Abrir a comparação interativa")} · {L(CU(A),A["n"])} · {L(CU(B),B["n"])}</p><p>{HUB}</p>')
page('/comparar/','Comparações de salário e poupança entre cidades','Comparações populares, incluindo litoral e interior de Portugal.',UL(CP(A,B) for A,B in PAIRS)+f'<p>{HUB}</p>')
rank=lambda x:'<ol>'+''.join(f'<li>{L(CU(d),d["n"])}: líquido {d.get("e","")}{eur(d["l"])}, poupança {d.get("e","")}{eur(d["s"])} por mês</li>' for d in sorted(x,key=lambda d:-d['s'] if d['s'] is not None else 1e12))+'</ol>'
for path,title,key in [('/rankings/qualidade-de-vida/','Ranking de Qualidade de Vida (0–100)',calc_qol),('/rankings/bem-estar/','Ranking de Bem-estar não monetário (0–100)',lambda d:(Q.get(d['id']) or [None])[0])]:
    R=sorted([(key(d),d) for d in D if key(d) is not None],key=lambda t:-t[0])
    row=lambda x:'<ol>'+''.join(f'<li>{L(CU(d),d["n"])}: {nf(v)}</li>' for v,d in x)+'</ol>'
    page(path,title,title+' de cidades, no cenário de referência.',note+(row(R)+'<h2>Portugal</h2>'+row([t for t in R if t[1]['gr']=='pt']) if R else '<p>Dados ainda por recolher.</p>')+f'<p>{HUB}</p>')
page('/rankings/','Onde Sobra Mais Dinheiro em Portugal (2027) — 132 Localidades','Ranking de poupança mensal em 132 localidades portuguesas e 400 cidades (OE 2027).',note+'<p>'+L('/rankings/qualidade-de-vida/','Qualidade de Vida')+' · '+L('/rankings/bem-estar/','Bem-estar')+'</p>'+rank([d for d in D if d['gr']=='pt'])+'<h2>Todas as 400 cidades</h2>'+rank(D)+UL(CP(A,B) for A,B in PAIRS)+f'<p>{HUB}</p>')
for path,to,t in [('/metodologia/','/#metodologia','Metodologia'),('/faq/','/#faq','Perguntas frequentes'),('/quiz/','/','Cidade Ideal')]:
    page(path,t,t+' · Comparador Salários',f'<p><a href="{to}">Continuar para o comparador</a></p>',f'<meta http-equiv="refresh" content="0;url={to}">'); urls.remove(path)
open(O+'/sitemap.xml','w').write('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>https://comparadorsalarios.pt{u}</loc><lastmod>{datetime.date.today()}</lastmod></url>' for u in dict.fromkeys(urls))+'</urlset>')
open(O+'/robots.txt','w').write('User-agent: *\nAllow: /\nSitemap: https://comparadorsalarios.pt/sitemap.xml\n')
bad=set()
for r,_,f in os.walk(O):
    for n in f:
        if n=='index.html' and r!=O:
            for h in re.findall(r'href="(/[^"#?]*)',open(r+'/'+n,encoding='utf-8').read()):
                if not os.path.exists(O+h+('index.html' if h.endswith('/') else '')): bad.add(h)
print(len(D),'cidades',len(urls),'urls',len(dup),'grupos',sum(map(len,dup)),'duplicadas; partidos:',bad)
assert not bad, 'Links partidos: '+str(bad)

import csv
with open(O+'/rankings/fotos-cidades.csv','w',newline='',encoding='utf-8') as fh:
    w=csv.writer(fh,delimiter=';');w.writerow('cidade país foto_url pagina_foto fonte autor licença atribuição descrição largura_px orientação'.split())
    for d in D:
        f=F.get(d['id']) or {}
        w.writerow([d['n'],d['p'],f.get('url',''),f.get('pagina',''),'Wikimedia Commons' if f else 'sem foto verificada',f.get('autor',''),f.get('licenca',''),f.get('atrib',''),f.get('desc',''),f.get('w',''),f.get('o','')])
for d in D:
    f=F.get(d['id'])
    if f:
        q=f'{O}/cidade/{d["k"]}/index.html';t=open(q,encoding='utf-8').read().replace('content="https://comparadorsalarios.pt/og.png"',f'content="{html.escape(f["url"])}"');open(q,'w',encoding='utf-8').write(t)

open(O+'/rankings/fotos-revisao.html','w',encoding='utf-8').write('<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width"><title>Revisão das fotos</title><body style="font:13px sans-serif;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px">'+''.join(f'<figure style="margin:0">'+(f'<img loading="lazy" style="width:100%;height:140px;object-fit:cover" src="{html.escape(F[d["id"]]["url"])}">' if d['id'] in F else '<div style="height:140px;background:#ddd">SEM FOTO</div>')+f'<figcaption>{html.escape(d["n"])} ({html.escape(d["p"])})</figcaption></figure>' for d in D))
