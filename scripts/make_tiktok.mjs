#!/usr/bin/env node
/**
 * make_tiktok.mjs — gera automaticamente um vídeo vertical de TikTok/Reels (1080×1920, 30 fps,
 * H.264 + AAC, yuv420p, faststart) a partir do site https://comparadorsalarios.pt/
 *
 *  1. Narração PT-PT por cena com edge-tts (pt-PT-DuarteNeural, +10%), fallback Raquel e modo mudo.
 *  2. Duração real de cada MP3 (ffprobe) -> controla o timing de cada cena no Playwright.
 *  3. Gravação do site em 9:16 (540×960 CSS px, DPR 2 -> frames nativos 1080×1920) com cursor visual.
 *  4. FFmpeg: junta vídeo + narração (pausa 0,25 s entre cenas) e queima legendas .ass na zona segura.
 *
 * Uso:
 *   node scripts/make_tiktok.mjs                      # site real
 *   node scripts/make_tiktok.mjs --local ./index.html # index.html local (servidor HTTP temporário)
 *   node scripts/make_tiktok.mjs --help
 */
import { chromium } from 'playwright';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';

const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowS = () => Date.now() / 1000;
const short = (e) => String((e && e.stderr && String(e.stderr).trim().split('\n').pop()) || (e && e.message) || e).split('\n')[0].slice(0, 160);
const log = (...a) => console.log(...a);
const warn = (...a) => console.warn('\x1b[33m[aviso]\x1b[0m', ...a);

/* ------------------------------------------------------------------ guião */
// [[texto no ecrã|texto falado]] — as legendas mostram o primeiro, a voz diz o segundo.
const SCENES = [
  {
    id: 1,
    name: 'Gancho — Lisboa vs. interior',
    text: 'E se ganhar menos no interior de Portugal te deixar mais dinheiro ao fim do mês do que em Lisboa?',
  },
  {
    id: 2,
    name: '132 localidades em Portugal',
    text: 'Muita gente pediu e agora já tens [[132|cento e trinta e duas]] localidades em Portugal — entraram dezenas de novas terras do interior e de todo o país, de Chaves e Mirandela ao Fundão, Tomar ou Sines, com as rendas reais do INE.',
  },
  {
    id: 3,
    name: '400 cidades no mundo',
    text: 'Mas a maior novidade foi sair da Europa e dos Estados Unidos. O simulador já tem [[400|quatrocentas]] cidades, incluindo o Dubai, Singapura, Tóquio, Austrália e América do Sul.',
  },
  {
    id: 4,
    name: 'OE 2027 + arrendar vs. comprar',
    text: 'Os impostos já estão atualizados para o [[OE 2027|Orçamento do Estado de 2027]] e, na parte de comprar casa, as tuas poupanças abatem logo no empréstimo e o site avisa se passas a taxa de esforço dos bancos.',
  },
  {
    id: 5,
    name: 'CTA final',
    text: 'Testa a tua profissão em [[comparadorsalarios.pt|comparadorsalarios ponto pt]] e diz nos comentários a tua terra para ver se já está no mapa.',
  },
];

const W = 1080, H = 1920, FPS = 30;
const GREEN = '#34d399';
const ASS_GREEN = '&H99D334&'; // #34d399 em BGR
const GAP = 0.25;              // pausa entre cenas (s)
const TAIL = 0.9;              // cauda após a última fala (s)
const SUB_BOTTOM_MARGIN = Math.round(H * 0.28); // 28% da altura (zona segura TikTok)

/* ------------------------------------------------------------------- CLI */
function parseArgs(argv) {
  const o = {
    url: 'https://comparadorsalarios.pt/', local: false, localPath: 'index.html',
    out: 'video_tiktok_2027.mp4', voice: 'pt-PT-DuarteNeural', fallbackVoice: 'pt-PT-RaquelNeural',
    rate: '+10%', silent: false, capture: 'screencast', work: '.tiktok_work', keep: false,
    subs: true, stubs: null, help: false,
  };
  const args = [];
  for (const a of argv) {
    if (a.startsWith('--') && a.includes('=')) { const i = a.indexOf('='); args.push(a.slice(0, i), a.slice(i + 1)); } else args.push(a);
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i], nx = () => args[++i];
    switch (a) {
      case '--local': o.local = true; if (args[i + 1] && !args[i + 1].startsWith('--')) o.localPath = nx(); break;
      case '--url': o.url = nx(); break;
      case '--out': o.out = nx(); break;
      case '--voice': o.voice = nx(); break;
      case '--fallback-voice': o.fallbackVoice = nx(); break;
      case '--rate': o.rate = nx(); break;
      case '--silent': o.silent = true; break;
      case '--capture': o.capture = nx(); break;
      case '--work': o.work = nx(); break;
      case '--keep': o.keep = true; break;
      case '--no-subs': o.subs = false; break;
      case '--stubs': o.stubs = nx(); break;
      case '--help': case '-h': o.help = true; break;
      default: throw new Error(`Opção desconhecida: ${a} (usa --help)`);
    }
  }
  if (!['screencast', 'video'].includes(o.capture)) throw new Error('--capture tem de ser screencast ou video');
  return o;
}

function usage() {
  log(`make_tiktok.mjs — vídeo TikTok 1080×1920 a partir do comparadorsalarios.pt

  node scripts/make_tiktok.mjs [opções]

  --local [index.html]   usa o index.html local (servidor HTTP temporário) em vez do site real
  --url URL              site a gravar (por omissão https://comparadorsalarios.pt/)
  --out FICHEIRO         vídeo final (por omissão video_tiktok_2027.mp4)
  --voice VOZ            voz edge-tts (por omissão pt-PT-DuarteNeural)
  --fallback-voice VOZ   voz alternativa (por omissão pt-PT-RaquelNeural)
  --rate +10%            velocidade da voz
  --silent               sem narração (durações estimadas; faixa AAC silenciosa)
  --capture MODO         screencast (por omissão, frames nativos 1080×1920) | video (recordVideo do Playwright, ampliado)
  --no-subs              não queimar legendas
  --work PASTA           pasta temporária (por omissão .tiktok_work)
  --keep                 não apagar a pasta temporária
  --stubs PASTA          (ambientes sem rede) PASTA com leaflet.js, leaflet.css e tw.css`);
}

/* ------------------------------------------------------------- utilidades */
async function exists(cmd, args = ['-version']) {
  try { await run(cmd, args); return true; } catch (e) { return e.code !== 'ENOENT'; }
}

async function probeDuration(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const d = parseFloat(stdout.trim());
  if (!Number.isFinite(d)) throw new Error(`ffprobe sem duração para ${file}`);
  return d;
}

/* ---- texto: [[ecrã|falado]] -> tokens com peso de fala ---- */
function tokenize(text) {
  const re = /(?:\[\[[^\]]*\]\]|[^\s[])+/g;
  const mk = /\[\[([^|\]]*)\|([^\]]*)\]\]/g;
  return (text.match(re) || []).map((tok) => {
    const disp = tok.replace(mk, (_, d) => d);
    const spoken = tok.replace(mk, (_, __, s) => s);
    const pause = /[.?!]$/.test(spoken) ? 6 : /[,;:—]$/.test(spoken) ? 3 : 0;
    return { disp, spoken, weight: spoken.replace(/[^\p{L}\p{N}]/gu, '').length + 1 + pause };
  });
}
const spokenText = (text) => tokenize(text).map((t) => t.spoken).join(' ').replace(/\s+—\s+/g, ' — ');

function chunkTokens(tokens) {
  const chunks = []; let cur = [];
  const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
  for (const t of tokens) {
    if (t.disp === '—') { flush(); continue; }
    cur.push(t);
    const endsPunct = /[.,?!;:]$/.test(t.disp);
    if (cur.length >= 5 || (cur.length >= 3 && endsPunct)) flush();
  }
  flush();
  // junta chunks de 1 palavra ao anterior (máx. 6 palavras)
  for (let i = chunks.length - 1; i > 0; i--) {
    if (chunks[i].length === 1 && chunks[i - 1].length + 1 <= 6) { chunks[i - 1].push(...chunks[i]); chunks.splice(i, 1); }
  }
  return chunks;
}

const KEY_RE = /OE\s+2027|comparadorsalarios\.pt|\d[\d.,]*(?:\s+(?:localidades|cidades|novas terras|terras))?/g;
const assTime = (s) => {
  const cs = Math.max(0, Math.round(s * 100));
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), sec = Math.floor((cs % 6000) / 100), c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};
const assEscape = (s) => s.replace(/[{}\\]/g, '').replace(/\n/g, '\\N');
function assLine(chunkText) {
  const esc = assEscape(chunkText);
  return esc.replace(KEY_RE, (m) => `{\\c${ASS_GREEN}}${m}{\\c&HFFFFFF&}`);
}

function buildAss(scenes) {
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,68,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,8,0,2,110,110,${SUB_BOTTOM_MARGIN},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = [];
  for (const sc of scenes) {
    const tokens = tokenize(sc.text);
    const chunks = chunkTokens(tokens);
    const total = chunks.reduce((a, c) => a + c.reduce((x, t) => x + t.weight, 0), 0);
    const t0 = sc.start + 0.06, t1 = sc.start + sc.audio - 0.04; // fala útil
    let acc = 0;
    for (const c of chunks) {
      const w = c.reduce((x, t) => x + t.weight, 0);
      const a = t0 + (t1 - t0) * (acc / total);
      acc += w;
      const b = t0 + (t1 - t0) * (acc / total);
      const txt = c.map((t) => t.disp).join(' ');
      lines.push(`Dialogue: 0,${assTime(a)},${assTime(b)},Default,,0,0,0,,{\\fad(70,50)}${assLine(txt)}`);
    }
  }
  return head + lines.join('\n') + '\n';
}

/* ----------------------------------------------------------- narração TTS */
const TTS_CMDS = [['edge-tts', []], ['python3', ['-m', 'edge_tts']], ['python', ['-m', 'edge_tts']]];
async function ttsOne(text, voice, rate, outFile) {
  const args = ['--voice', voice, `--rate=${rate}`, '--text', text, '--write-media', outFile];
  for (const [cmd, pre] of TTS_CMDS) {
    try { await run(cmd, [...pre, ...args], { maxBuffer: 1e8, timeout: 120000 }); return; } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
  }
  const err = new Error('edge-tts não está instalado (pip install edge-tts)'); err.code = 'NOTTS'; throw err;
}

async function makeNarration(o, work) {
  const durations = [];
  let silent = o.silent;
  if (!silent) {
    try {
      for (const sc of SCENES) {
        const file = path.join(work, `cena${sc.id}.mp3`);
        const text = spokenText(sc.text);
        try { await ttsOne(text, o.voice, o.rate, file); } catch (e) {
          if (e.code === 'NOTTS') throw e;
          warn(`voz ${o.voice} falhou na cena ${sc.id} (${short(e)}); a tentar ${o.fallbackVoice}`);
          await ttsOne(text, o.fallbackVoice, o.rate, file);
        }
        const d = await probeDuration(file);
        if (d < 0.5) throw new Error(`MP3 da cena ${sc.id} vazio`);
        durations.push(d);
        log(`  cena ${sc.id}: ${d.toFixed(2)} s de voz`);
      }
    } catch (e) {
      warn(`sem narração (${short(e)}). A continuar em modo --silent.`);
      silent = true; durations.length = 0;
    }
  }
  if (silent) {
    for (const sc of SCENES) {
      const words = spokenText(sc.text).split(/\s+/).length;
      durations.push(words / 2.9 + 0.3);
    }
  }
  // cenas: duração = voz + pausa (última: voz + cauda)
  let t = 0;
  const scenes = SCENES.map((sc, i) => {
    const audio = durations[i];
    const dur = audio + (i < SCENES.length - 1 ? GAP : TAIL);
    const s = { ...sc, audio, start: t, dur };
    t += dur; return s;
  });
  const total = t;

  // faixa de áudio única (wav 44.1 kHz estéreo)
  const wavOut = path.join(work, 'narracao.wav');
  if (silent) {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', total.toFixed(3), wavOut]);
  } else {
    const parts = [];
    for (let i = 0; i < SCENES.length; i++) {
      const w = path.join(work, `cena${SCENES[i].id}.wav`);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(work, `cena${SCENES[i].id}.mp3`), '-ar', '44100', '-ac', '2', w]);
      parts.push(w);
      const gapLen = i < SCENES.length - 1 ? GAP : TAIL;
      const g = path.join(work, `gap${i}.wav`);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', gapLen.toFixed(3), g]);
      parts.push(g);
    }
    const list = path.join(work, 'audio.txt');
    await fsp.writeFile(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', wavOut]);
  }
  return { scenes, total, wav: wavOut, silent };
}

/* -------------------------------------------------------- servidor local */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webp': 'image/webp' };
async function startLocalServer(indexPath) {
  const abs = path.resolve(indexPath);
  if (!fs.existsSync(abs)) throw new Error(`Não encontro ${abs}`);
  const root = path.dirname(abs), file = path.basename(abs);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/' + file;
    const f = path.normalize(path.join(root, p));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { server, base: `http://127.0.0.1:${port}/${file}`, origin: `http://127.0.0.1:${port}` };
}

/* ------------------------------------------------- scripts injetados (init) */
const INIT_SCRIPT = () => {
  try { localStorage.setItem('cs_cookie_consent', 'rejected'); } catch (e) {}
  try { sessionStorage.setItem('cs_welcome_seen', '1'); } catch (e) {}
  const build = () => {
    if (document.getElementById('__cur')) return;
    const st = document.createElement('style');
    st.textContent = `
      #__cur{position:fixed;left:-60px;top:-60px;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;
        background:rgba(255,255,255,.26);border:3px solid rgba(255,255,255,.92);box-shadow:0 0 18px rgba(52,211,153,.6);
        z-index:2147483647;pointer-events:none;transition:transform .12s ease,background .12s ease}
      #__cur.d{transform:scale(.72);background:rgba(52,211,153,.6)}
      .__rip{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:4px solid #34d399;
        z-index:2147483646;pointer-events:none;animation:__rip .6s ease-out forwards}
      @keyframes __rip{from{transform:scale(.4);opacity:1}to{transform:scale(3.6);opacity:0}}
      #__end{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;
        gap:28px;padding:0 28px 120px;text-align:center;opacity:0;pointer-events:none;transition:opacity .45s ease;
        background:radial-gradient(520px 420px at 15% 10%,rgba(99,102,241,.35),transparent 70%),radial-gradient(520px 420px at 90% 90%,rgba(244,63,94,.28),transparent 70%),#0b1020;
        font-family:Inter,'Helvetica Neue',Arial,sans-serif}
      #__end.on{opacity:1}
      #__end .t{color:#fff;font-weight:800;font-size:44px;line-height:1.08;letter-spacing:-.02em}
      #__end .t b{color:#34d399}
      #__end .u{background:#fff;color:#0b1020;font-weight:800;font-size:30px;border-radius:999px;padding:12px 26px}`;
    document.head.appendChild(st);
    const cur = document.createElement('div'); cur.id = '__cur'; document.body.appendChild(cur);
    const end = document.createElement('div'); end.id = '__end';
    end.innerHTML = '<div class="t">A TUA TERRA<br>JÁ ESTÁ <b>NO MAPA?</b></div><div class="u">comparadorsalarios.pt</div>';
    document.body.appendChild(end);
    addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', (e) => {
      cur.classList.add('d');
      const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r); setTimeout(() => r.remove(), 700);
    }, true);
    addEventListener('mouseup', () => cur.classList.remove('d'), true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
};

/* ------------------------------------------------------ helpers de página */
let MX = 270, MY = 760;
async function glide(page, x, y, ms = 420) {
  const n = Math.max(6, Math.round(ms / 16));
  const x0 = MX, y0 = MY;
  for (let i = 1; i <= n; i++) {
    const k = i / n, e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    await page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e);
    await sleep(ms / n);
  }
  MX = x; MY = y;
}

async function tap(page, sel, { ms = 420, timeout = 2500 } = {}) {
  try {
    const el = page.locator(sel).first();
    await el.waitFor({ state: 'visible', timeout });
    let b = await el.boundingBox();
    for (let i = 0; i < 12 && b; i++) { // espera que a animação (painéis a deslizar) termine
      await sleep(90);
      const b2 = await el.boundingBox();
      if (!b2) break;
      const still = Math.abs(b2.x - b.x) < 1 && Math.abs(b2.y - b.y) < 1;
      b = b2; if (still) break;
    }
    if (!b) throw new Error('sem caixa');
    await glide(page, b.x + b.width / 2, b.y + b.height / 2, ms);
    await page.mouse.down(); await sleep(80); await page.mouse.up();
    return true;
  } catch (e) {
    warn(`clique falhou em "${sel}": ${String(e.message).split('\n')[0]}`);
    return false;
  }
}

async function typeInto(page, sel, text, delay = 110) {
  const ok = await tap(page, sel);
  if (!ok) return false;
  await page.evaluate((q) => { const e = document.querySelector(q); if (e) e.focus(); }, sel).catch(() => {});
  await page.fill(sel, '').catch(() => {});
  await page.keyboard.type(text, { delay });
  return true;
}

async function smoothScroll(page, containerSel, targetSel, offset = 90) {
  return page.evaluate(({ c, t, off }) => {
    const P = document.querySelector(c); if (!P) return false;
    let y = 0;
    if (t) { const e = document.querySelector(t); if (!e) return false; y = P.scrollTop + e.getBoundingClientRect().top - off; }
    P.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    return true;
  }, { c: containerSel, t: targetSel, off: offset });
}

async function scrollBy(page, containerSel, dy) {
  return page.evaluate(({ c, dy }) => { const P = document.querySelector(c); if (!P) return false; P.scrollBy({ top: dy, behavior: 'smooth' }); return true; }, { c: containerSel, dy });
}

/* ------------------------------------------------------------ gravação */
async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { usage(); return; }

  for (const [bin, args] of [['ffmpeg', ['-version']], ['ffprobe', ['-version']]]) {
    if (!(await exists(bin, args))) throw new Error(`${bin} não encontrado. No Mac: brew install ffmpeg`);
  }
  let canBurn = o.subs;
  if (canBurn) {
    const { stdout } = await run('ffmpeg', ['-hide_banner', '-filters']);
    if (!/\sass\s/.test(stdout)) { warn('o teu ffmpeg não tem o filtro "ass" (libass); o vídeo sai sem legendas queimadas. No Mac: brew install ffmpeg'); canBurn = false; }
  }

  const work = path.resolve(o.work);
  await fsp.rm(work, { recursive: true, force: true });
  await fsp.mkdir(work, { recursive: true });
  const framesDir = path.join(work, 'frames');
  await fsp.mkdir(framesDir, { recursive: true });

  log('1/4 Narração');
  const nar = await makeNarration(o, work);
  const { scenes, total } = nar;
  log(`    duração total do vídeo: ${total.toFixed(2)} s${nar.silent ? ' (modo silencioso)' : ''}`);

  let local = null, base = o.url;
  if (o.local) { local = await startLocalServer(o.localPath); base = local.base; }
  if (!base.endsWith('/') && !o.local && !base.includes('?')) base += '/';
  const withQ = (qs) => (qs ? `${base}${base.includes('?') ? '&' : '?'}${qs}` : base);

  log(`2/4 Gravação (${o.capture}) de ${base}`);
  const browser = await chromium.launch({
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--disable-lcd-text', '--force-device-scale-factor=2', '--window-size=540,960'],
  });
  let ctx, page, T0, tVideoStart = 0, frames = [], cdp = null;
  try {
    const common = { locale: 'pt-PT', timezoneId: 'Europe/Lisbon', reducedMotion: 'reduce' };
    if (o.capture === 'video') {
      ctx = await browser.newContext({ ...common, viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, recordVideo: { dir: path.join(work, 'rec'), size: { width: 540, height: 960 } } });
    } else {
      ctx = await browser.newContext({ ...common, viewport: null });
    }
    await ctx.addInitScript(INIT_SCRIPT);

    if (o.stubs) {
      const d = path.resolve(o.stubs);
      const rd = (f) => fs.readFileSync(path.join(d, f), 'utf8');
      const twJs = `var s=document.createElement('style');s.textContent=${JSON.stringify(rd('tw.css'))};document.head.appendChild(s);window.tailwind={config:{}};`;
      const blank = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
      await ctx.route('**/*', (route) => {
        const u = route.request().url();
        if (local && u.startsWith(local.origin)) return route.continue();
        if (/tailwindcss/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: twJs });
        if (/leaflet.*\.js/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: rd('leaflet.js') });
        if (/leaflet.*\.css/.test(u)) return route.fulfill({ status: 200, contentType: 'text/css', body: rd('leaflet.css') });
        if (/fonts\.googleapis/.test(u)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
        if (/tile|arcgis|cartocdn|\.png/.test(u)) return route.fulfill({ status: 200, contentType: 'image/png', body: blank });
        return route.abort();
      });
    }

    tVideoStart = nowS();
    page = await ctx.newPage();
    page.on('pageerror', (e) => warn('erro na página:', String(e.message).split('\n')[0]));

    // ---- aquecimento (fora do vídeo): página carregada, mapa de Portugal, tiles prontos
    await page.goto(withQ('z=pt'), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof map !== 'undefined' && map && typeof map.getZoom === 'function', null, { timeout: 20000 }).catch(() => warn('o mapa (variável "map") não ficou disponível'));
    await sleep(2500);
    await ensureView(page, 'pt');
    await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 4, null, { timeout: 8000 }).catch(() => {});
    await sleep(1200);
    await page.mouse.move(MX, MY);

    if (o.capture === 'screencast') {
      cdp = await ctx.newCDPSession(page);
      cdp.on('Page.screencastFrame', (ev) => {
        const file = path.join(framesDir, `f${String(frames.length).padStart(6, '0')}.jpg`);
        fs.writeFileSync(file, Buffer.from(ev.data, 'base64'));
        frames.push({ ts: ev.metadata.timestamp, file });
        cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
      });
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
    }
    await sleep(350);
    await page.evaluate(() => { document.documentElement.style.outline = '0'; }); // força repaint
    T0 = nowS();

    const at = async (sc, frac) => { const d = (T0 + sc.start + frac * sc.dur - nowS()) * 1000; if (d > 0) await sleep(d); };
    const sceneStart = async (sc) => { await at(sc, 0); log(`    cena ${sc.id}: ${sc.name} (${sc.dur.toFixed(1)} s)`); };
    const ids = await resolveCities(page);

    /* ========== Cena 1 — Lisboa vs. interior ========== */
    {
      const sc = scenes[0]; await sceneStart(sc);
      await at(sc, 0.10); await glide(page, 300, 520, 700);
      await at(sc, 0.22); await selectCity(page, ids.lisboa);
      await at(sc, 0.58); await selectCity(page, ids.fundao);
      await at(sc, 0.92); await glide(page, 400, 800, 500);
    }
    /* ========== Cena 2 — +50 terras do interior ========== */
    {
      const sc = scenes[1]; await sceneStart(sc);
      if (!(await tap(page, '#x', { timeout: 800 }))) await page.evaluate(() => { const d = document.getElementById('det'); if (d) d.classList.add('hidden'); });
      await at(sc, 0.06); await flyTo(page, [41.4, -7.3], 7.4, sc.dur * 0.22);
      await at(sc, 0.32); await flyTo(page, [39.8, -7.7], 7.4, sc.dur * 0.2);
      await at(sc, 0.56); await tap(page, '#tgl'); await sleep(500);
      await at(sc, 0.64); await typeInto(page, '#q', 'Chaves', 120);
      await at(sc, 0.82); await typeInto(page, '#q', 'Tomar', 120);
    }
    /* ========== Cena 3 — 363 cidades no mundo ========== */
    {
      const sc = scenes[2]; await sceneStart(sc);
      await page.evaluate(() => { if (typeof setSide === 'function') setSide(false); const q = document.getElementById('q'); if (q) q.value = ''; }).catch(() => {});
      await openComparator(page, [ids.lisboa, ids.fundao, ids.dubai].filter(Boolean), withQ);
      await at(sc, 0.30); await smoothScroll(page, '#cmpPage', '#cpDiffSec', 200);
      await at(sc, 0.52); await tap(page, '[data-cp-back]');
      await page.evaluate(() => { const c = document.getElementById('cmpPage'); if (c) c.classList.add('hidden'); }).catch(() => {});
      await ensureView(page, 'all');
      const tour = [[[48, 12], 3.2], [[26, 52], 3.6], [[12, 108], 3], [[-26, 134], 3.2], [[-14, -60], 2.8]];
      for (let i = 0; i < tour.length; i++) {
        await at(sc, 0.55 + i * (0.42 / tour.length));
        await flyTo(page, tour[i][0], tour[i][1], (sc.dur * 0.42) / tour.length * 0.92);
      }
    }
    /* ========== Cena 4 — OE 2027 + arrendar vs. comprar ========== */
    {
      const sc = scenes[3]; await sceneStart(sc);
      await openComparator(page, [ids.lisboa, ids.fundao, ids.dubai].filter(Boolean), withQ);
      await at(sc, 0.10); const okSec = await smoothScroll(page, '#cmpPage', '#cpHomeSec', 70);
      if (!okSec) warn('secção #cpHomeSec não encontrada');
      await at(sc, 0.30);
      if (await tap(page, 'input[data-wz-cash]')) {
        await page.evaluate(() => { const i = document.querySelector('input[data-wz-cash]'); if (i) i.focus(); }).catch(() => {});
        await page.fill('input[data-wz-cash]', '').catch(() => {});
        await page.keyboard.type('25000', { delay: 130 });
        await page.evaluate(() => { const i = document.querySelector('input[data-wz-cash]'); if (i) { i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } });
      }
      await at(sc, 0.52); await tap(page, 'button[data-wz-mode="buy"]');
      await sleep(500);
      const cashNow = await page.evaluate(() => { const i = document.querySelector('input[data-wz-cash]'); return i ? i.value : null; });
      if (cashNow === '' ) { await tap(page, 'input[data-wz-cash]'); await page.keyboard.type('25000', { delay: 100 }); await page.evaluate(() => { const i = document.querySelector('input[data-wz-cash]'); if (i) i.dispatchEvent(new Event('change', { bubbles: true })); }); }
      await at(sc, 0.70); await scrollBy(page, '#cmpPage', 280);
      await at(sc, 0.88); await scrollBy(page, '#cmpPage', 240);
    }
    /* ========== Cena 5 — CTA final ========== */
    {
      const sc = scenes[4]; await sceneStart(sc);
      await at(sc, 0.02); await smoothScroll(page, '#cmpPage', null);
      const ovAt = Math.max(0.35, sc.dur - 3.0) / sc.dur;
      await at(sc, ovAt);
      await page.evaluate(() => { const c = document.getElementById('__cur'); if (c) c.style.display = 'none'; const e = document.getElementById('__end'); if (e) e.classList.add('on'); });
      await at(sc, 1);
    }
    const tEnd = nowS();

    if (cdp) await cdp.send('Page.stopScreencast').catch(() => {});
    var videoPath = null;
    if (o.capture === 'video') { const v = page.video(); await ctx.close(); videoPath = await v.path(); ctx = null; }

    /* ========== 3/4 Pós-produção ========== */
    log('3/4 Pós-produção (FFmpeg)');
    const assFile = path.join(work, 'subs.ass');
    if (canBurn) await fsp.writeFile(assFile, buildAss(scenes), 'utf8');
    const vfBase = `fps=${FPS},scale=${W}:${H}:flags=lanczos`;
    const vf = `${vfBase},${canBurn ? 'ass=subs.ass,' : ''}format=yuv420p`;
    const outAbs = path.resolve(o.out);
    const common2 = ['-vf', vf, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2', '-t', total.toFixed(3), '-movflags', '+faststart', outAbs];

    if (o.capture === 'screencast') {
      if (!frames.length) throw new Error('o screencast não devolveu frames');
      const pre = frames.filter((f) => f.ts <= T0), post = frames.filter((f) => f.ts > T0 && f.ts < T0 + total);
      const seq = [...(pre.length ? [{ ts: T0, file: pre[pre.length - 1].file }] : []), ...post];
      if (!seq.length) throw new Error('sem frames dentro da janela de gravação');
      const lines = seq.map((f, i) => {
        const next = i + 1 < seq.length ? seq[i + 1].ts : T0 + total;
        return `file '${f.file.replace(/'/g, "'\\''")}'\nduration ${Math.max(0.001, next - f.ts).toFixed(4)}`;
      });
      lines.push(`file '${seq[seq.length - 1].file.replace(/'/g, "'\\''")}'`);
      await fsp.writeFile(path.join(work, 'frames.txt'), lines.join('\n'));
      log(`    ${frames.length} frames capturados (~${(frames.length / (tEnd - T0)).toFixed(1)} fps médios nesta máquina)`);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'frames.txt', '-i', 'narracao.wav', ...common2], { cwd: work, maxBuffer: 1e8 });
    } else {
      const offset = Math.max(0, T0 - tVideoStart);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', offset.toFixed(3), '-i', videoPath, '-i', 'narracao.wav', ...common2], { cwd: work, maxBuffer: 1e8 });
    }

    /* ========== 4/4 Verificação ========== */
    log('4/4 Verificação');
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate,duration', '-of', 'default=nw=1', outAbs]);
    log(stdout.trim());
    await run('ffmpeg', ['-v', 'error', '-i', outAbs, '-f', 'null', '-']);
    log(`\n✅ ${outAbs}  (${total.toFixed(1)} s, 1080×1920, 30 fps, H.264 + AAC)${canBurn ? '' : ' — sem legendas queimadas'}`);
    if (!o.keep) await fsp.rm(work, { recursive: true, force: true });
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    if (local) local.server.close();
  }
}

/* ---- ações do site (funções do index.html: select, setSide, openCmp, st, map) ---- */
async function ensureView(page, view) {
  await page.evaluate((v) => {
    if (typeof map === 'undefined' || !map) return;
    const z = map.getZoom();
    if (v === 'pt' && (z < 6 || z > 9)) map.fitBounds([[36.9, -9.7], [42.2, -6.1]], { animate: false, padding: [8, 8] });
    if (v === 'all' && z > 3.6) map.fitBounds([[-38, -110], [58, 152]], { animate: false, padding: [4, 4] });
  }, view).catch(() => {});
  await sleep(700);
}

async function flyTo(page, latlng, zoom, seconds) {
  await page.evaluate(({ latlng, zoom, s }) => { if (typeof map !== 'undefined' && map) map.flyTo(latlng, zoom, { duration: Math.max(0.5, s), easeLinearity: 0.3 }); }, { latlng, zoom, s: seconds }).catch(() => {});
}

async function resolveCities(page) {
  const want = { lisboa: ['pt-lisboa', '^lisboa$'], fundao: ['pt-fundao', 'fund[aã]o'], dubai: ['me-dubai', 'd[uú]bai'] };
  const n = await page.evaluate(() => (typeof CITIES === 'undefined' ? null : CITIES.length)).catch(() => null);
  if (n == null) { warn('não consegui ler CITIES; vou usar os ids por omissão'); return { lisboa: 'pt-lisboa', fundao: 'pt-fundao', dubai: 'me-dubai' }; }
  log(`    site com ${n} cidades`);
  const ids = { lisboa: null, fundao: null, dubai: null };
  for (const [k, [id, src]] of Object.entries(want)) {
    const found = await page.evaluate(({ id, src, k }) => {
      let c = CITIES.find((x) => x.id === id);
      if (!c) c = CITIES.find((x) => new RegExp(src, 'i').test(x.name || ''));
      if (!c && k === 'fundao') {
        const pt = CITIES.filter((x) => x.group === 'pt' && !/lisboa|porto/i.test(x.name)).sort((a, b) => (a.priceIdx || 0) - (b.priceIdx || 0));
        c = pt[0];
      }
      if (!c && k === 'dubai') c = CITIES.find((x) => x.group !== 'pt');
      return c ? { id: c.id, name: c.name, exact: c.id === id } : null;
    }, { id, src, k });
    if (found) { ids[k] = found.id; if (!found.exact) warn(`cidade "${id}" não existe nesta versão do site; uso "${found.id}" (${found.name})`); }
    else warn(`cidade "${id}" não encontrada`);
  }
  return ids;
}

async function selectCity(page, id) {
  if (!id) return;
  await page.evaluate((i) => { if (typeof select === 'function') select(i, true); }, id).catch((e) => warn('select falhou:', e.message));
}

async function openComparator(page, ids, withQ) {
  const ok = await page.evaluate((list) => {
    if (typeof st === 'undefined' || typeof openCmp !== 'function') return false;
    if (typeof setSide === 'function') setSide(false);
    const det = document.getElementById('det'); if (det) det.classList.add('hidden');
    st.cmp = list; if (typeof render === 'function') render(); openCmp(); return true;
  }, ids).catch(() => false);
  if (!ok) {
    warn('openCmp() indisponível; a abrir o comparador por URL (?c=)');
    await page.goto(withQ(`c=${ids.join(',')}`), { waitUntil: 'domcontentloaded' });
    await sleep(2500);
  }
  await page.waitForSelector('#cmpPage:not(.hidden)', { timeout: 6000 }).catch(() => warn('#cmpPage não ficou visível'));
  await sleep(600);
}

main().catch((e) => { console.error('\n❌', e.message || e); process.exit(1); });
