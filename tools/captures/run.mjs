// Captures reproductibles du rendu 3D, avec les mesures : i/s sans limite d'écran, temps CPU et GPU, appels de dessin.
//   npm run captures -- --out=avant            les cinq points de vue principaux, qualité Haute
//   npm run captures -- --places=tout          avec les vues de détail (façade, voitures, personnages...)
//   npm run captures -- --places=rue,quais --hours=23h --quality=low
// Images et mesures (mesures.json) dans captures/<out>/, ignoré par git.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('='))),
  root = fileURLToPath(new URL('../..', import.meta.url)),
  out = `${root}captures/${args.out || 'dernier'}/`,
  quality = args.quality || 'high',
  list = (v) => v?.split(',').filter(Boolean);
mkdirSync(out, { recursive: true });

// serveur à part, sans rechargement à chaud : il ne touche pas à celui du développeur
const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: Number(args.port) || 5199, hmr: false, watch: null },
});
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: 'chromium',
  args: [
    '--use-angle=' + (process.platform === 'darwin' ? 'metal' : 'default'),
    '--enable-gpu',
    '--mute-audio',
  ],
});
const errors = [],
  results = {};

/** Temps et hasard figés avant le chargement du jeu ; window.tick(n) joue n images de 1/60 s. */
function fakeClock() {
  let now = 1000,
    seed = 42,
    queue = [];
  const real = performance.now.bind(performance);
  window.realNow = real;
  performance.now = () => now;
  window.requestAnimationFrame = (f) => queue.push(f);
  window.tick = (n) => {
    for (; n > 0; n--) {
      now += 1000 / 60;
      const q = queue;
      queue = [];
      for (const f of q) f(now);
    }
  };
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  await page.addInitScript(fakeClock);
  await page.addInitScript(
    (q) => localStorage.setItem('gtb.settings.v1', JSON.stringify({ quality: q, volume: 0 })),
    quality,
  );
  await page.goto(url);
  await page.waitForSelector('#loader', { state: 'detached', timeout: 60000 }); // la ville est construite
  await page.addStyleTag({ content: 'body > *:not(#gl) { visibility: hidden !important; }' });
  await page.evaluate(async () => {
    window.cap = await import('/tools/captures/scenes.js');
  });
  return page;
}

try {
  let page = await open();
  const { main, all, hours } = await page.evaluate(() => ({
    main: Object.keys(window.cap.MAIN),
    all: Object.keys(window.cap.PLACES),
    hours: window.cap.HOURS,
  }));
  for (const place of args.places === 'tout' ? all : list(args.places) || main) {
    // une page neuve par lieu : rien ne dépend de l'ordre des captures
    page ||= await open();
    await page.waitForLoadState('networkidle');
    await page.evaluate((p) => window.cap.setup(p, window.tick), place);
    for (const hour of list(args.hours) || hours) {
      const name = `${place}-${hour}`;
      let m = null;
      await page.evaluate(([p, h]) => window.cap.show(p, h, window.tick), [place, hour]);
      await page.screenshot({ path: `${out}${name}.png`, scale: 'css' });
      if (!('sans-mesure' in args)) m = await page.evaluate(() => window.cap.measure());
      results[name] = m;
      if (m)
        console.log(
          `${name.padEnd(18)} ${String(m.fps).padStart(4)} i/s  CPU ${m.cpu} ms  GPU ${m.gpu ?? 'n/d'} ms  ` +
            `${m.calls} appels  ${m.ktri} k triangles  ${m.textures} textures`,
        );
    }
    await page.close();
    page = null;
  }
} finally {
  await browser.close();
  await server.close();
}
// un lancement partiel complète les mesures déjà notées
const file = `${out}mesures.json`,
  before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
if (before.quality === quality) Object.assign(before.results, results);
writeFileSync(
  file,
  JSON.stringify({ quality, results: before.quality === quality ? before.results : results }, null, 2) + '\n',
);
const seen = [...new Set(errors)];
if (seen.length) console.log(`Console :\n  ${seen.join('\n  ')}`);
console.log(`Captures dans ${out}`);
process.exitCode = seen.length ? 1 : 0;
