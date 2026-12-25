import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url), J = async p => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const cities = await J('scripts/cities.json'), data = await J('data.json');
const old = data.qol ?? {}, KEYS = ['saf','hlth','edu','mob','air','grn','cli','ent','time'];
const W = { saf:16, hlth:14, edu:8, mob:12, air:9, grn:8, cli:8, ent:17, time:8 };
const transit = data.qolTransit ?? {}, airport = {};
const done = () => Object.keys(transit).length + cities.filter(c => F[c.id].ent != null && F[c.id].grn != null).length;
const F = {}, src = {}, sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = v => Math.round(Math.min(99, Math.max(15, v)) * 10) / 10;
for (const c of cities) F[c.id] = Object.fromEntries(KEYS.map((k, i) => [k, old[c.id]?.[i + 1] ?? null]));
async function get(url, opt = {}, text) {
  for (let i = 1; ; i++) try {
    const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'comparadorsalarios.pt-bot/1.0', ...opt.headers } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return text ? r.text() : r.json();
  } catch (e) { if (i === 3) throw e; await sleep(i * 8000); }
}
const run = async (name, fn) => { try { await fn(); src[name] = new Date().toISOString().slice(0, 10); } catch (e) { console.log('QoL: falhou', name, e.message); } };
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const coords = l => `latitude=${l.map(c => c.lat)}&longitude=${l.map(c => c.lng)}`;
const mean = a => { const v = a.filter(Number.isFinite); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
await run('air', async () => {
  for (const l of chunks(cities, 40)) {
    const j = [await get(`https://air-quality-api.open-meteo.com/v1/air-quality?${coords(l)}&hourly=pm2_5&past_days=92&forecast_days=0`)].flat();
    l.forEach((c, i) => { const p = mean(j[i]?.hourly?.pm2_5 ?? []); if (p != null) F[c.id].air = clamp(100 * Math.exp(-0.033 * Math.max(0, p - 3.5))); });
    await sleep(3000);
  }
});
// clima: um ano de reanálise; só as cidades em falta, para respeitar os limites gratuitos
await run('cli', async () => {
  const y = new Date().getFullYear() - 1;
  for (const l of chunks(cities.filter(c => F[c.id].cli == null), 10)) {
    const j = [await get(`https://archive-api.open-meteo.com/v1/archive?${coords(l)}&start_date=${y}-01-01&end_date=${y}-12-31&daily=temperature_2m_mean`)].flat();
    l.forEach((c, i) => { const d = mean((j[i]?.daily?.temperature_2m_mean ?? []).map(t => t == null ? NaN : Math.abs(t - 18.3))); if (d != null) F[c.id].cli = clamp(100 - 6 * d); });
    await sleep(8000);
  }
});
const ISO = { Portugal:'PRT',Espanha:'ESP','França':'FRA',Alemanha:'DEU','Países Baixos':'NLD','Bélgica':'BEL',Luxemburgo:'LUX',Irlanda:'IRL','Reino Unido':'GBR','Suíça':'CHE','Itália':'ITA','Áustria':'AUT',Dinamarca:'DNK','Suécia':'SWE',Noruega:'NOR','Finlândia':'FIN','Islândia':'ISL','Eslovénia':'SVN','Lituânia':'LTU','Polónia':'POL',Chipre:'CYP','Grécia':'GRC','Croácia':'HRV',Malta:'MLT','Estónia':'EST','Chéquia':'CZE','Eslováquia':'SVK',Hungria:'HUN','Roménia':'ROU','Letónia':'LVA','Bulgária':'BGR',EUA:'USA','Canadá':'CAN','Emirados Árabes Unidos':'ARE',Qatar:'QAT','Arábia Saudita':'SAU',Bahrein:'BHR','Omã':'OMN',Brasil:'BRA',Argentina:'ARG',Chile:'CHL',Uruguai:'URY','Colômbia':'COL',Peru:'PER','Japão':'JPN','Coreia do Sul':'KOR',Singapura:'SGP','Hong Kong':'HKG',Taiwan:'TWN','Tailândia':'THA','Malásia':'MYS','Austrália':'AUS','Nova Zelândia':'NZL' };
async function wb(id) {
  const [, rows] = await get(`https://api.worldbank.org/v2/country/${Object.values(ISO).filter(x => x !== 'TWN').join(';')}/indicator/${id}?format=json&mrnev=1&per_page=300`);
  return Object.fromEntries(rows.filter(r => Number.isFinite(r.value)).map(r => [r.countryiso3code, r.value]));
}
const set = (k, fn) => cities.forEach(c => { const v = fn(ISO[c.country]); if (Number.isFinite(v)) F[c.id][k] = clamp(v); });
await run('saf', async () => { const h = await wb('VC.IHR.PSRC.P5'); set('saf', i => 99 - 28 * Math.log((h[i] ?? NaN) + 0.5) + 28 * Math.log(0.8)); });
await run('hlth', async () => {
  const [a, b] = await Promise.all(['SP.DYN.LE00.IN', 'SH.UHC.SRVS.CV.XD'].map(k => wb(k).catch(e => { console.log('QoL: falhou', k, e.message); return {}; })));
  if (!Object.keys(a).length && !Object.keys(b).length) throw new Error('sem dados');
  set('hlth', i => mean([(a[i] - 65) * 5, b[i] ?? NaN]) ?? NaN);
});
await run('edu', async () => { const e = await wb('SE.TER.ENRR'); set('edu', i => e[i] ?? NaN); });
// Taiwan não está no World Bank: Our World in Data (mesmas fórmulas; sempre ≈)
async function twn(slugs) {
  for (const slug of slugs) try {
    const rows = (await get(`https://ourworldindata.org/grapher/${slug}.csv?csvType=full`, {}, true)).split('\n').map(l => l.split(','));
    const r = rows.filter(r => r[1] === 'TWN' && +r[2] >= 2010 && +r[2] <= new Date().getFullYear() - 1 && r[3] !== '' && Number.isFinite(+r[3])).sort((a, b) => b[2] - a[2])[0];
    if (r) { console.log('QoL: Taiwan', slug, r[2], r[3]); return +r[3]; }
    console.log('QoL: Taiwan sem dados em', slug);
  } catch (e) { console.log('QoL: Taiwan falhou', slug, e.message); }
  return NaN;
}
await run('taiwan', async () => {
  const le = await twn(['life-expectancy']);
  set('hlth', i => i === 'TWN' ? (le - 65) * 5 : NaN);
});
// Taiwan: valores oficiais anuais, atualizados à mão quando sair nova edição (≈)
const TWN = {
  homicide: { v: 0.6, year: 2024, src: 'DGBAS/MOHW, National Well-being Indicators, taxa de homicídio padronizada por idade', url: 'https://ws.dgbas.gov.tw/001/Upload/464/relfile/10320/1657/%E8%8B%B1%E6%96%87%E7%89%88202509.pdf' },
  tertiary: { v: 94.35, year: 2024, src: 'Ministério da Educação de Taiwan, taxa bruta de matrícula no ensino superior', url: 'https://www.ocac.gov.tw/OCAC/Eng/Pages/Detail.aspx?nodeid=329&pid=83375630' },
};
set('saf', i => i === 'TWN' ? 99 - 28 * Math.log(TWN.homicide.v + 0.5) + 28 * Math.log(0.8) : NaN);
set('edu', i => i === 'TWN' ? TWN.tertiary.v : NaN);
await run('mob', async () => {
  const rows = (await get('https://davidmegginson.github.io/ourairports-data/airports.csv', {}, true)).split('\n').map(l => l.split(',').map(x => x.replace(/"/g, '')));
  const h = rows[0], t = h.indexOf('type'), la = h.indexOf('latitude_deg'), lo = h.indexOf('longitude_deg'), s = h.indexOf('scheduled_service');
  const A = rows.filter(r => r.includes('yes') && /^(large|medium)_airport$/.test(r[t]) && r[s] === 'yes').map(r => [+r[la], +r[lo], r[t] === 'large_airport' ? 3 : 1]);
  if (A.length < 500) throw new Error('lista de aeroportos incompleta');
  for (const c of cities) { let g = 0; for (const [y, x, w] of A) { const d = 111 * Math.hypot(y - c.lat, (x - c.lng) * Math.cos(c.lat * Math.PI / 180)); if (d < 85) g += w * Math.exp(-d / 40); } airport[c.id] = clamp(15 + 60 * Math.log1p(g)); F[c.id].mob = airport[c.id]; }
});
const before = done();
// OpenStreetMap: lotes de 10, vários servidores, divide o lote se falhar, até 5 horas, para acabar numa só execução
await run('osm', async () => {
  const EP = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  const end = Date.now() + 300 * 60000; let n = 0;
  const queue = chunks(cities.filter(c => F[c.id].ent == null || F[c.id].grn == null || !transit[c.id]), 8);
  while (queue.length && Date.now() < end) {
    const l = queue.shift();
    const q = '[out:json][timeout:170];' + l.map(c => { const a = `(around:5000,${c.lat},${c.lng})`; return `nwr["amenity"~"^(restaurant|cafe|bar|cinema|theatre)$"]${a};out count;(nwr["leisure"~"^(park|garden|nature_reserve)$"]${a};nwr["landuse"="forest"]${a};);out count;(nwr["railway"~"^(station|halt|tram_stop|subway_entrance)$"]${a};);out count;(node["highway"="bus_stop"]${a};nwr["amenity"="bus_station"]${a};);out count;`; }).join('');
    try {
      const r = await fetch(EP[n++ % EP.length], { method: 'POST', signal: AbortSignal.timeout(190000), headers: { 'User-Agent': 'comparadorsalarios.pt-bot/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      // resposta incompleta (timeout do servidor) não pode passar por contagem zero
      if (j.remark || j.elements.length !== 4 * l.length) throw new Error('resposta incompleta');
      l.forEach((c, i) => { F[c.id].ent = clamp(15 + 12 * Math.log1p(+j.elements[4 * i].tags.total)); F[c.id].grn = clamp(15 + 17 * Math.log1p(+j.elements[4 * i + 1].tags.total)); transit[c.id] = [+j.elements[4 * i + 2].tags.total, +j.elements[4 * i + 3].tags.total]; });
      await sleep(5000);
    } catch (e) {
      console.log('OSM:', e.message, '(' + l.length + ' cidades)');
      if (l.length > 1) queue.push(l.slice(0, l.length >> 1), l.slice(l.length >> 1)); else queue.push(l);
      await sleep(20000);
    }
  }
});
// Tempo livre: horas anuais trabalhadas por país (Our World in Data), sempre ≈
await run('time', async () => {
  const rows = (await get('https://ourworldindata.org/grapher/annual-working-hours-per-worker.csv?csvType=full', {}, true)).trim().split('\n').slice(1).map(l => l.split(','));
  const last = {};
  for (const r of rows) { const [code, year, v] = [r[1], +r[2], +r[3]]; if (code && v > 0 && year >= 2015 && !(last[code]?.year > year)) last[code] = { year, v }; }
  set('time', i => last[i] ? 100 - (last[i].v - 1300) / 12 : NaN);
});
// Mobilidade: 70% transportes públicos (comboio, metro, elétrico, autocarro), 30% aeroportos
for (const c of cities) { const t = transit[c.id]; if (t && airport[c.id] != null) F[c.id].mob = clamp(0.7 * clamp(15 + 10 * Math.log1p(t[0]) + 8 * Math.log1p(t[1])) + 0.3 * airport[c.id]); }
const qol = {}, cov = {}; let changed = !data.qol || Object.keys(transit).length > Object.keys(data.qolTransit ?? {}).length;
for (const c of cities) {
  const f = F[c.id], obs = KEYS.filter(k => f[k] != null), wt = obs.reduce((s, k) => s + W[k], 0);
  const bem = wt >= 60 ? clamp((obs.reduce((s, k) => s + W[k] * f[k] ** -0.35, 0) / wt) ** (-1 / 0.35)) : null;
  // todos os fatores atuais são regionais, nacionais ou aproximados: marcados com ≈
  const v = qol[c.id] = [bem, ...KEYS.map(k => f[k]), obs.reduce((m, k) => m | 1 << KEYS.indexOf(k), 0)];
  if (v.some((x, i) => i < 10 && ((x == null) !== (old[c.id]?.[i] == null) || Math.abs(x - old[c.id]?.[i]) >= (i ? 0.5 : 0.2)))) changed = true;
}
for (const k of KEYS) { const n = cities.filter(c => F[c.id][k] != null).length; cov[k] = { estimated: n, missing: cities.length - n }; }
if (changed) { data.qolTransit = transit; data.qol = qol; data.qolMeta = { taiwan: TWN, coverage: cov, sources: { ...data.qolMeta?.sources, ...src } }; await writeFile(new URL('data.json', root), JSON.stringify(data) + '\n'); }
console.log('QoL:', changed ? 'gravado' : 'sem alterações', JSON.stringify(cov));
const missing = 2 * cities.length - done();
console.log('QoL: cidades com transportes', Object.keys(transit).length, '| em falta', missing);
