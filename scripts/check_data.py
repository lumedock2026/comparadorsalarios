import json,subprocess,sys
old=json.loads(subprocess.check_output(['git','show','HEAD:data.json']))
new=json.load(open('data.json',encoding='utf-8'))
bad=[f'{g} {k}: {v} -> {new[g][k]}' for g in ('rates','mortgageRates','minGross','fuel')
     for k,v in old.get(g,{}).items() if k in new.get(g,{}) and v and abs(new[g][k]/v-1)>0.3]
if bad: sys.exit('Saltos acima de 30%, nada foi publicado:\n'+'\n'.join(bad))
