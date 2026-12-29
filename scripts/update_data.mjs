import { readFile, writeFile } from 'node:fs/promises';
// no GitHub Actions, parte sempre da versão mais recente do main (uma execução em fila traz o commit antigo)
if (process.env.GITHUB_ACTIONS) {
  const { execSync } = await import('node:child_process');
  execSync('git fetch -q origin main && git reset -q --hard origin/main');
}
const CUR = 'AED,QAR,SAR,BHD,OMR,BRL,CLP,UYU,COP,ARS,PEN,JPY,KRW,SGD,HKD,TWD,THB,MYR,AUD,NZD,USD,GBP,CHF,DKK,SEK,NOK,PLN,CZK,HUF,RON,CAD,ISK'.split(',');
const NAMES = { PT:'Portugal', ES:'Espanha', FR:'França', DE:'Alemanha', NL:'Países Baixos', BE:'Bélgica', LU:'Luxemburgo', IE:'Irlanda', IT:'Itália', AT:'Áustria', FI:'Finlândia', CY:'Chipre', SI:'Eslovénia', GR:'Grécia', HR:'Croácia', MT:'Malta', LT:'Lituânia', EE:'Estónia', LV:'Letónia', SK:'Eslováquia', BG:'Bulgária' };
const MW = { ...NAMES, EL:'Grécia', PL:'Polónia', CZ:'Chéquia', HU:'Hungria', RO:'Roménia' };
for (const k of ['GR','IT','AT','FI']) delete MW[k];
const FILE = new URL('../data.json', import.meta.url);
let data = {};
try { data = JSON.parse(await readFile(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
for (const k of ['rates','mortgageRates','minGross','fuel','meta','sources']) data[k] ??= {};
const done = {}, failed = [];
const get = async (url, accept = 'application/json', ms = 12000) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'comparadorsalarios.pt-bot/1.0', Accept: accept } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return accept === 'application/json' ? r.json() : r.text();
};
const set = (group, key, v, min, max) => {
  if (!key || !Number.isFinite(v) || v < min || v > max) return;
  data[group][key] = v; done[group] = (done[group] || 0) + 1;
};
const csv = t => t.trim().split(/\r?\n/).map(l => l.match(/("[^"]*"|[^,]*)(,|$)/g).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '')));
const jobs = {
  async cambios() {
    const res = await Promise.allSettled([get('https://open.er-api.com/v6/latest/EUR'), get('https://api.frankfurter.dev/v1/latest?base=EUR')]);
    if (res.every(r => r.status === 'rejected')) throw res[0].reason;
    // o BCE (frankfurter) vem em segundo e tem prioridade
    const all = Object.assign({}, ...res.map(r => r.value?.rates));
    for (const c of CUR) set('rates', c, all[c], 1e-9, 1e9);
  },
  async BCE() {
    const url = `https://data-api.ecb.europa.eu/service/data/MIR/M.${Object.keys(NAMES).join('+')}.B.A2C.A.R.A.2250.EUR.N?lastNObservations=1&format=csvdata`;
    let text;
    try { text = await get(url, 'text/csv', 60000); }
    catch (e) {
      // são dados mensais: só é alerta se não houver resposta há mais de 45 dias
      const last = data.meta.bceOk ?? '2026-12-22';
      console.error('BCE sem resposta (' + e.message + '); último sucesso: ' + last);
      if (Date.now() - Date.parse(last) > 45 * 864e5) throw e;
      return;
    }
    const [head, ...rows] = csv(text);
    const before = done.mortgageRates || 0;
    for (const row of rows) set('mortgageRates', NAMES[row[head.indexOf('REF_AREA')]], +(row[head.indexOf('OBS_VALUE')] / 100).toFixed(4), 0.005, 0.25);
    if ((done.mortgageRates || 0) === before) throw new Error('sem dados');
    data.meta.bceOk = new Date().toISOString().slice(0, 10);
  },
  async FRED() {
    const rows = csv(await get('https://fred.stlouisfed.org/graph/fredgraph.csv?id=MORTGAGE30US', 'text/csv'));
    const last = rows.slice(1).reverse().find(r => r[1] && Number.isFinite(+r[1]));
    if (last) set('mortgageRates', 'EUA', +(last[1] / 100).toFixed(4), 0.01, 0.2);
  },
  async Eurostat() {
    const j = await get('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/earn_mw_cur?format=JSON&currency=EUR&lastTimePeriod=1');
    const period = Object.keys(j.dimension.time.category.index)[0];
    for (const [code, i] of Object.entries(j.dimension.geo.category.index)) {
      const name = MW[code], v = Math.round(j.value[i] * 12);
      if (name && (period >= '2027-S1' || v >= (data.minGross[name] ?? 0))) set('minGross', name, v, 3000, 60000);
    }
    data.meta.minGrossPeriod = period;
  },
  async inflacao() {
    const [, rows] = await get('https://api.worldbank.org/v2/country/PRT;ESP;FRA;DEU;NLD;BEL;IRL;ITA;AUT;GBR;CHE;USA;CAN;AUS;NZL;JPN;KOR;BRA/indicator/FP.CPI.TOTL.ZG?format=json&mrv=1&per_page=100');
    data.meta.cpi ??= {};
    for (const r of rows) if (Number.isFinite(r.value)) data.meta.cpi[r.countryiso3code] = { year: r.date, value: r.value };
  }
};
const keys = Object.keys(jobs);
(await Promise.allSettled(keys.map(k => jobs[k]()))).forEach((r, i) => r.status === 'rejected' && failed.push(keys[i]));
if (Object.keys(done).length) data.updatedAt = new Date().toISOString().slice(0, 10);
const { updatedAt, sources, rates, mortgageRates, minGross, fuel, meta, qol, qolMeta, qolTransit, fotos, oews, stats, stats_diag } = data;
await writeFile(FILE, JSON.stringify({ updatedAt, sources, rates, mortgageRates, minGross, fuel, meta, qol, qolMeta, qolTransit, fotos, oews, stats, stats_diag }, null, 2) + '\n');
console.log('Atualizados:', JSON.stringify(done));
console.log('Mantidos os valores anteriores (falharam):', failed.join(', ') || 'nenhum');
await import('./update_qol.mjs').catch(e => console.error('QoL:', e.message));
await import('./fetch_city_photos.mjs').catch(e => console.error('Fotos:', e.message));
try { const { execSync } = await import('node:child_process'); console.log(execSync('(python3 -c "import openpyxl" || pip install -q openpyxl) && python3 scripts/us_wages.py && python3 scripts/intl_wages.py', { encoding: 'utf8' })); } catch (e) { console.error('OEWS:', e.message); }
