"""Medianas regionais oficiais: Espanha (INE, Encuesta de Estructura Salarial, percentil 50 por CCAA) e
Canadá (StatCan 14-10-0064, mediana semanal a tempo completo por província). Nada é estimado: se a fonte falhar, fica N/D."""
import io,json,csv,re,zipfile,unicodedata,urllib.request
def get(u):return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'comparadorsalarios.pt data bot (https://comparadorsalarios.pt)'}),timeout=180).read()
def n(t):return unicodedata.normalize('NFD',t).encode('ascii','ignore').decode().lower()
def fx(c):
    r=list(csv.DictReader(io.StringIO(get(f'https://data-api.ecb.europa.eu/service/data/EXR/A.{c}.EUR.SP00.A?endPeriod=2025&lastNObservations=1&format=csvdata').decode())))[-1]
    return float(r['OBS_VALUE']),r['TIME_PERIOD']
d=json.load(open('data.json',encoding='utf-8'));cities=json.load(open('scripts/cities.json',encoding='utf-8'));out=d.get('stats') or {}
def es():
    REG={'Comunidade de Madrid':'madrid','Catalunha':'cataluna','Comunidade Valenciana':'valenciana','Andaluzia':'andalucia','Aragão':'aragon','País Basco':'pais vasco','Região de Múrcia':'murcia','Ilhas Baleares':'balears','Ilhas Canárias':'canarias','Castela e Leão':'castilla y leon','Galiza':'galicia','Astúrias':'asturias','Navarra':'navarra','Cantábria':'cantabria','Castela-Mancha':'castilla - la mancha','La Rioja':'rioja','Estremadura':'extremadura'}
    ccaa={c['id']:REG[c['region']] for c in cities if c['country']=='Espanha' and c['region'] in REG}
    S=[]
    try:
        S=[(n(x.get('Nombre','')),x['Data'][0].get('Valor'),x['Data'][0].get('Anyo')) for x in json.loads(get('https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/28191?nult=1&tip=AM')) if x.get('Data')]
    except Exception as e:diag['json']=f'{type(e).__name__} {e}'[:200]
    if not S:
        t=get('https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/28191.csv').decode('utf-8-sig')
        rows=list(csv.reader(io.StringIO(t),delimiter=';'));H=[n(h) for h in rows[0]];iy=next(i for i,h in enumerate(H) if h.startswith('per') or h.startswith('ano'));last=max(r[iy] for r in rows[1:])
        S=[(' '.join(n(x) for x in r[:-1]),float(r[-1].replace('.','').replace(',','.')),int(last[:4])) for r in rows[1:] if r[iy]==last and r[-1].strip(' .')]
    diag['series']=len(S);diag['exemplo']=[x[0] for x in S if 'andalu' in x[0]][:8]
    for city,reg in ccaa.items():
        for name,v,y in S:
            if reg in name and ('percentil 50' in name or 'mediana' in name) and 'mujer' not in name and 'hombre' not in name and v and 8000<v<80000:
                out[city]={'anual':round(v),'area':reg.title(),'ano':y,'fonte':'INE, Encuesta Anual de Estructura Salarial','moeda':'EUR','fx':1,'orig':round(v)};break
def ca():
    rate,ano=fx('CAD')
    z=zipfile.ZipFile(io.BytesIO(get('https://www150.statcan.gc.ca/n1/tbl/csv/14100064-eng.zip')))
    best={}
    for r in csv.DictReader(io.TextIOWrapper(z.open('14100064.csv'),encoding='utf-8-sig')):
        col=lambda p:next((r[k] for k in r if k.startswith(p)),'')
        if col('Wages')=='Median weekly wage rate' and col('Type of work')=='Full-time employees' and col('North American').startswith('Total employees') and col('Gender') in('Total - Gender','Both sexes') and col('Age')=='15 years and over' and r['VALUE']:
            if r['REF_DATE']>best.get(r['GEO'],('',0))[0]:best[r['GEO']]=(r['REF_DATE'],float(r['VALUE']))
    P={'Ontário':'Ontario','Colúmbia Britânica':'British Columbia','Quebeque':'Quebec','Alberta':'Alberta','Manitoba':'Manitoba','Nova Escócia':'Nova Scotia','Saskatchewan':'Saskatchewan'}
    for c in cities:
        if c['id'].startswith('ca-'):
            reg=d_reg.get(c['id'])
            if P.get(reg) in best:
                y,w=best[P[reg]];out[c['id']]={'anual':round(w*52/rate),'area':P[reg],'ano':y,'fonte':'Statistics Canada 14-10-0064','moeda':'CAD','fx':round(rate,4),'orig':round(w*52)}
d_reg={'ca-toronto':'Ontário','ca-ottawa':'Ontário','ca-waterloo':'Ontário','ca-hamilton':'Ontário','ca-london':'Ontário','ca-vancouver':'Colúmbia Britânica','ca-victoria':'Colúmbia Britânica','ca-montreal':'Quebeque','ca-quebec':'Quebeque','ca-calgary':'Alberta','ca-edmonton':'Alberta','ca-winnipeg':'Manitoba','ca-halifax':'Nova Escócia','ca-saskatoon':'Saskatchewan'}
def br():
    rate,ano=float(list(csv.DictReader(io.StringIO(get('https://data-api.ecb.europa.eu/service/data/EXR/A.BRL.EUR.SP00.A?startPeriod=2022&endPeriod=2022&format=csvdata').decode())))[0]['OBS_VALUE']),2022
    MUN={'sa-saopaulo':'3550308','sa-rio':'3304557','sa-florianopolis':'4205407','sa-curitiba':'4106902','sa-brasilia':'5300108','sa-belohorizonte':'3106200'}
    M=json.loads(get('https://servicodados.ibge.gov.br/api/v3/agregados/10299/metadados'))
    diag['BR_titulo']=M.get('nome','')[:300]
    cls=[(c['id'],n(c['nome']),[(k['id'],n(k['nome'])) for k in c['categorias']]) for c in M['classificacoes']]
    diag['BR_classes']=[(c[1],[k[1] for k in c[2]][:5]) for c in cls]
    var=next(v['id'] for v in M['variaveis'] if 'mediano' in n(v['nome']))
    path=''
    for cid,nome,cats in cls:
        occ=[k for k,t in cats if t.endswith('- ocupada')]
        tot=[k for k,t in cats if t=='total']
        path+=f'/c{cid}/{(occ or tot)[0]}'
    assert any(t.endswith('- ocupada') for _,_,cats in cls for _,t in cats),'sem categoria ocupada'
    J=json.loads(get(f'https://apisidra.ibge.gov.br/values/t/10299/n6/{",".join(MUN.values())}/v/{var}/p/all{path}'))
    for city,code in MUN.items():
        for r in J[1:]:
            if code in [str(v) for v in r.values()]:
                try:v=float(r['V'])
                except ValueError:continue
                out[city]={'anual':round(v*12/rate),'area':'município','ano':ano,'fonte':'IBGE, Censo 2022, SIDRA 10299, rendimento nominal mediano das pessoas ocupadas','moeda':'BRL','fx':round(rate,4),'orig':round(v*12),'conceito':'mensal × 12, sem 13.º, preços de 2022','cidade':1}
def uk():
    rate,ano=fx('GBP')
    rows=[]
    for geo in ('TYPE423','TYPE480','TYPE464'):
        try:
            t=get(f'https://www.nomisweb.co.uk/api/v01/dataset/NM_99_1.data.csv?geography={geo}&date=latest&sex=8&item=2&pay=7&measures=20100&select=date_name,geography_name,obs_value').decode('utf-8-sig')
            rows+=list(csv.DictReader(io.StringIO(t)))
        except Exception as e:diag['UK_'+geo]=f'{type(e).__name__} {e}'[:150]
    diag['UK_linhas']=len(rows)
    miss=[]
    for c in cities:
        if c['country']!='Reino Unido':continue
        w=n(c['wiki'].split(',')[0].replace('_',' '))
        names={w,'city of '+w,w+' city',w+', city of',w+' upon tyne'}
        hit=[r for r in rows if n(r['GEOGRAPHY_NAME']) in names and r['OBS_VALUE']]
        if not hit:miss.append(c['id']);continue
        r=sorted(hit,key=lambda x:n(x['GEOGRAPHY_NAME'])!=w)[0];v=float(r['OBS_VALUE'])
        out[c['id']]={'anual':round(v/rate),'area':r['GEOGRAPHY_NAME'],'ano':r['DATE_NAME'],'fonte':'ONS ASHE (Nomis NM_99_1), mediana anual bruta, local de trabalho','moeda':'GBP','fx':round(rate,4),'orig':round(v),'conceito':'tempo completo','cidade':1}
    diag['UK_sem']=miss
diag={}
for name,f in(('ES',es),('CA',ca),('BR',br),('UK',uk)):
    try:f();print(name,'ok')
    except Exception as e:diag[name]=f'{type(e).__name__} {e}'[:200];print(name,'falhou:',diag[name])
d['stats']=out;d['stats_diag']=diag;json.dump(d,open('data.json','w',encoding='utf-8'),ensure_ascii=False);print('stats',len(out),sum(k.startswith('es-') for k in out),sum(k.startswith('ca-') for k in out))
