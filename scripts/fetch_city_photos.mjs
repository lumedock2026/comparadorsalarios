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
for (const lang of ['en', 'pt']) {
  const todo = cities.filter(c => !fotos[c.id]);
  const item = {};
  for (const l of chunks(todo)) {
    const q = (await api(`${lang}.wikipedia.org`, { action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: 1, titles: l.map(c => (lang === 'en' ? c.wiki : c.name).replace(/_/g, ' ')).join('|') })).query;
    const hop = Object.fromEntries([...(q.normalized ?? []), ...(q.redirects ?? [])].map(x => [x.from, x.to]));
    const byTitle = Object.fromEntries(Object.values(q.pages).map(p => [p.title, p.pageprops?.wikibase_item]));
    for (const c of l) { let t = (lang === 'en' ? c.wiki : c.name).replace(/_/g, ' '); for (let i = 0; i < 3 && hop[t]; i++) t = hop[t]; if (byTitle[t]) item[c.id] = byTitle[t]; }
  }
  const file = {};
  for (const l of chunks(todo.filter(c => item[c.id]))) {
    const e = (await api('www.wikidata.org', { action: 'wbgetentities', props: 'claims', ids: l.map(c => item[c.id]).join('|') })).entities;
    for (const c of l) {
      const cl = e[item[c.id]]?.claims, at = cl?.P625?.[0]?.mainsnak?.datavalue?.value, img = cl?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (img && at && km(c.lat, c.lng, at.latitude, at.longitude) < 40) file[c.id] = 'File:' + img;
    }
  }
  for (const l of chunks(todo.filter(c => file[c.id]))) {
    const q = (await api('commons.wikimedia.org', { action: 'query', prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: 1280, titles: l.map(c => file[c.id]).join('|') })).query;
    const norm = Object.fromEntries((q.normalized ?? []).map(x => [x.from, x.to])), pages = Object.fromEntries(Object.values(q.pages).map(p => [p.title, p.imageinfo?.[0]]));
    for (const c of l) {
      const i = pages[norm[file[c.id]] ?? file[c.id]], m = i?.extmetadata, lic = text(m?.LicenseShortName);
      if (!i || !/^image\/(jpeg|png|webp)$/.test(i.mime) || i.width < 1200 || !/^(CC0|CC BY|CC BY-SA|Public domain)/i.test(lic) || /NC|ND/.test(lic) || /map|flag|coat|bras|escudo|locator|montage|collage|logo/i.test(file[c.id])) continue;
      const url = i.thumburl ?? i.url;
      const h = await fetch(url, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (!h?.ok || !h.headers.get('content-type')?.startsWith('image/')) continue;
      const autor = text(m.Artist) || text(m.Credit);
      if (!autor && !/CC0|Public/i.test(lic)) continue;
      fotos[c.id] = { url, pagina: i.descriptionurl, autor, licenca: lic, licencaUrl: m.LicenseUrl?.value ?? '', atrib: text(m.Attribution) || `${autor}, ${lic}, Wikimedia Commons`, desc: text(m.ImageDescription).slice(0, 160), w: i.width, o: i.width >= i.height ? 'paisagem' : 'retrato' };
      await sleep(250);
    }
  }
}
// a atribuição leva sempre a licença; as de Diego Delso no formato que ele pede
for (const f of Object.values(fotos)) f.atrib = /Delso/.test(f.atrib + f.autor) ? 'Diego Delso, delso.photo, License ' + f.licenca : f.atrib.includes(f.licenca) ? f.atrib : (f.atrib.length > 90 ? f.autor : f.atrib.replace(/, Wikimedia Commons$/, '')) + ', ' + f.licenca + ', Wikimedia Commons';
const last = await J('data.json'); last.fotos = fotos;
await writeFile(new URL('data.json', root), JSON.stringify(last) + '\n');
console.log('Fotos:', Object.keys(fotos).length, 'de', cities.length);
