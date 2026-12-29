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
    ccaa={'cadis':'andalucia','huelva':'andalucia','jaen':'andalucia','jerez':'andalucia','valladolid':'castilla y leon','burgos':'castilla y leon','salamanca':'castilla y leon','leon':'castilla y leon','albacete':'castilla - la mancha','toledo':'castilla - la mancha','lerida':'cataluna','tarragona':'cataluna','girona':'cataluna','ourense':'galicia','lugo':'galicia','caceres':'extremadura','castellon':'valenciana'}
    T=json.loads(get('https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/28191?nult=1&tip=AM'))
    for city,reg in ccaa.items():
        for s in T:
            name=n(s.get('Nombre',''))
            if reg in name and ('percentil 50' in name or 'mediana' in name) and ('ambos sexos' in name or 'total' in name) and 'mujer' not in name and 'hombre' not in name:
                v,y=s['Data'][0]['Valor'],s['Data'][0].get('Anyo')
                if v and 8000<v<80000:out['es-'+city]={'anual':round(v),'area':reg.title(),'ano':y,'fonte':'INE EES','moeda':'EUR','fx':1,'orig':v}
                break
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
for name,f in(('ES',es),('CA',ca)):
    try:f();print(name,'ok')
    except Exception as e:print(name,'falhou:',type(e).__name__,e)
d['stats']=out;json.dump(d,open('data.json','w',encoding='utf-8'),ensure_ascii=False);print('stats',len(out),sum(k.startswith('es-') for k in out),sum(k.startswith('ca-') for k in out))
