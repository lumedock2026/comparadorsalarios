// Fotos reais: Wikipedia -> Wikidata (P18 + P625 para rejeitar homónimas) -> Wikimedia Commons (autor e licença)
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url), J = async p => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const cities = await J('scripts/cities.json'), data = await J('data.json'), fotos = data.fotos ?? {};
const UA = { 'User-Agent': 'comparadorsalarios.pt-bot/1.0 (https://comparadorsalarios.pt)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(host, q) {
  for (let i = 1; ; i++) try {
    const r = await fetch(`https://${host}/w/api.php?${new URLSearchParams({ format: 'json', ...q })}`, { headers: UA, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } catch (e) { if (i === 3) throw e; await sleep(i * 5000); }
}
const chunks = a => Array.from({ length: Math.ceil(a.length / 40) }, (_, i) => a.slice(i * 40, i * 40 + 40));
const km = (a, b, c, d) => 111 * Math.hypot(a - c, (b - d) * Math.cos(a * Math.PI / 180));
const text = v => (v?.value ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const norm = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/_/g, ' ');
// uma foto só fica se o ficheiro, descrição ou categorias nomearem a cidade, ou se estiver geolocalizada a menos de 25 km
function verifica(c, i, title) {
  const m = i.extmetadata ?? {}, blob = norm([title, text(m.ObjectName), text(m.ImageDescription), text(m.Categories)].join(' '));
  const lat = +m.GPSLatitude?.value, lng = +m.GPSLongitude?.value;
  if (Number.isFinite(lat) && Number.isFinite(lng)) return km(c.lat, c.lng, lat, lng) < 25;
  return [c.name, c.wiki].some(n => new RegExp('(^|[^a-z])' + norm(n).split(',')[0].replace(/[^a-z ]/g, '.') + '([^a-z]|$)').test(blob));
}
const info = async titles => {
  const q = (await api('commons.wikimedia.org', { action: 'query', prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: 1280, titles: titles.join('|') })).query;
  const n = Object.fromEntries((q.normalized ?? []).map(x => [x.from, x.to])), pg = Object.fromEntries(Object.values(q.pages).map(p => [p.title, p.imageinfo?.[0]]));
  return t => pg[n[t] ?? t];
};
// revalida as fotos já publicadas
const have = cities.filter(c => fotos[c.id] && !fotos[c.id].v);
for (const l of chunks(have)) {
  const t = c => decodeURIComponent(fotos[c.id].pagina.split('/wiki/')[1]).replace(/_/g, ' ');
  const get = await info(l.map(t));
  for (const c of l) { const i = get(t(c)); if (i && verifica(c, i, t(c)) && !(c.id === 'pt-viseu' && !/viseu/i.test(t(c)))) fotos[c.id].v = 1; else delete fotos[c.id]; }
}
for (const lang of ['en', 'pt']) {
  const todo = cities.filter(c => !fotos[c.id]), title = c => (lang === 'en' ? c.wiki : c.name).replace(/_/g, ' '), item = {}, lead = {};
  for (const l of chunks(todo)) {
    const q = (await api(`${lang}.wikipedia.org`, { action: 'query', prop: 'pageprops|pageimages', piprop: 'name', pilimit: 50, ppprop: 'wikibase_item', redirects: 1, titles: l.map(title).join('|') })).query;
    const hop = Object.fromEntries([...(q.normalized ?? []), ...(q.redirects ?? [])].map(x => [x.from, x.to])), by = Object.fromEntries(Object.values(q.pages).map(p => [p.title, p]));
    for (const c of l) { let t = title(c); for (let i = 0; i < 3 && hop[t]; i++) t = hop[t]; const p = by[t]; if (p?.pageprops?.wikibase_item) { item[c.id] = p.pageprops.wikibase_item; lead[c.id] = p.pageimage; } }
  }
  const cand = {};
  for (const l of chunks(todo.filter(c => item[c.id]))) {
    const e = (await api('www.wikidata.org', { action: 'wbgetentities', props: 'claims', ids: l.map(c => item[c.id]).join('|') })).entities;
    for (const c of l) {
      const cl = e[item[c.id]]?.claims, at = cl?.P625?.[0]?.mainsnak?.datavalue?.value;
      if (!at || km(c.lat, c.lng, at.latitude, at.longitude) >= 40) continue;
      cand[c.id] = [lead[c.id], ...['P18', 'P4291', 'P8592'].flatMap(p => (cl[p] ?? []).map(x => x.mainsnak?.datavalue?.value))].filter(Boolean).map(f => 'File:' + f.replace(/_/g, ' '));
    }
  }
  for (let k = 0; k < 4; k++) for (const l of chunks(todo.filter(c => !fotos[c.id] && cand[c.id]?.[k]))) {
    const get = await info(l.map(c => cand[c.id][k]));
    for (const c of l) {
      const f = cand[c.id][k], i = get(f), m = i?.extmetadata, lic = text(m?.LicenseShortName);
      if (!i || !/^image\/(jpeg|png|webp)$/.test(i.mime) || i.width < 960 || !/^(CC0|CC BY|CC BY-SA|Public domain)/i.test(lic) || /NC|ND/.test(lic) || /map|flag|coat|bras[aã]o|escudo|locator|montage|collage|logo|portrait/i.test(f) || !verifica(c, i, f)) continue;
      const url = i.thumburl ?? i.url, h = await fetch(url, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (!h?.ok || !h.headers.get('content-type')?.startsWith('image/')) continue;
      const autor = text(m.Artist) || text(m.Credit);
      if (!autor && !/CC0|Public/i.test(lic)) continue;
      fotos[c.id] = { url, pagina: i.descriptionurl, autor, licenca: lic, licencaUrl: m.LicenseUrl?.value ?? '', atrib: text(m.Attribution) || `${autor}, ${lic}, Wikimedia Commons`, desc: text(m.ImageDescription).slice(0, 160), w: i.width, o: i.width >= i.height ? 'paisagem' : 'retrato', v: 1 };
      await sleep(200);
    }
  }
}
// a atribuição leva sempre a licença; as de Diego Delso no formato que ele pede
for (const f of Object.values(fotos)) f.atrib = /Delso/.test(f.atrib + f.autor) ? 'Diego Delso, delso.photo, License ' + f.licenca : f.atrib.includes(f.licenca) ? f.atrib : (f.atrib.length > 90 ? f.autor : f.atrib.replace(/, Wikimedia Commons$/, '')) + ', ' + f.licenca + ', Wikimedia Commons';
const last = await J('data.json'); last.fotos = fotos;
await writeFile(new URL('data.json', root), JSON.stringify(last) + '\n');
console.log('Fotos:', Object.keys(fotos).length, 'de', cities.length);
