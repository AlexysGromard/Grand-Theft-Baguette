// Banc d'essai des missions : le jeu dans un ou plusieurs navigateurs, en solo ou en ligne avec un vrai serveur.
// Voir README.md.
import { fork } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));
const FORBIDDEN = [5173, 2567]; // ceux du développeur
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Échoue tout de suite si le port est pris : Colyseus écrirait l'erreur puis resterait bloqué. */
const checkFree = (port) =>
  new Promise((ok, fail) => {
    const probe = createNetServer()
      .once('error', () => fail(new Error(`port ${port} déjà pris (un autre essai ?)`)))
      .listen(port, '127.0.0.1', () => probe.close(ok));
  });

/** Serveur de jeu en processus à part, et de quoi lui parler. */
async function gameServer(port, logs) {
  await checkFree(port);
  const data = `${root}server/data/essai-${port}`;
  rmSync(data, { recursive: true, force: true });
  const child = fork(fileURLToPath(new URL('./server.mjs', import.meta.url)), [], {
      cwd: root,
      env: { ...process.env, PORT: port, HOST: '127.0.0.1', DATA_DIR: data, ALLOWED_ORIGINS: '' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    }),
    waiting = new Map(),
    exited = new Promise((ok) => child.once('exit', ok));
  let n = 0;
  for (const out of [child.stdout, child.stderr])
    out.on('data', (d) => logs.push(...String(d).trimEnd().split('\n')));
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      const force = setTimeout(() => child.kill('SIGKILL'), 3000);
      await exited;
      clearTimeout(force);
    }
    rmSync(data, { recursive: true, force: true });
  };
  try {
    await new Promise((ok, fail) => {
      const gaveUp = () => new Error(`le serveur de jeu ne démarre pas :\n${logs.slice(-20).join('\n')}`),
        timer = setTimeout(() => fail(gaveUp()), 30_000);
      child.on('message', (m) => {
        if (m.ready) {
          clearTimeout(timer);
          return ok();
        }
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) w?.fail(new Error(m.error));
        else w?.ok(m.value);
      });
      child.once('exit', () => {
        clearTimeout(timer);
        const err = gaveUp();
        fail(err);
        for (const w of waiting.values()) w.fail(err);
      });
    });
  } catch (err) {
    await stop();
    throw err;
  }
  const call = (msg) =>
    new Promise((ok, fail) => {
      if (!child.connected) return fail(new Error('serveur de jeu arrêté'));
      waiting.set(++n, { ok, fail });
      child.send({ ...msg, id: n });
    });
  return { call, stop, kill: () => child.kill('SIGKILL') };
}

/** Vite sans rechargement à chaud, qui relaie /ws vers le serveur de jeu choisi. */
async function devServer(port, serverPort) {
  const server = await createServer({
    root,
    logLevel: 'error',
    server: {
      port,
      strictPort: true,
      hmr: false,
      watch: null,
      proxy: { '/ws': { target: `http://127.0.0.1:${serverPort}` } },
    },
    // importés seulement en ligne : préparés d'avance, sinon Vite les découvre en cours de partie
    optimizeDeps: { include: ['@colyseus/sdk', '@simplewebauthn/browser'] },
  });
  await server.listen();
  return server;
}

/**
 * Lance le jeu, joue `script(g)` puis arrête tout, même en cas d'erreur.
 * online : 0 pour une partie solo, sinon le nombre de joueurs en ligne (1 à 10).
 */
async function withGame(options, script) {
  const {
    online = 0,
    port = Number(process.env.ESSAI_PORT) || 5215,
    serverPort = Number(process.env.ESSAI_SERVER_PORT) || 2615,
    out = 'essai',
    quality = 'medium',
    headless = true,
    width = 1280,
    height = 720,
    timeout = 300_000,
  } = options;
  for (const p of [port, serverPort])
    if (FORBIDDEN.includes(p)) throw new Error(`port ${p} réservé au développeur`);
  const dir = `${root}captures/${out}/`,
    count = online || 1,
    logs = [],
    errors = [],
    pages = [],
    names = Array.from({ length: count }, (_, i) => `Essai ${i + 1}`);
  let game, vite, browser, closing;
  mkdirSync(dir, { recursive: true });
  // les captures d'un échec passé feraient croire que celui-ci a échoué
  for (let i = 0; i < count; i++) rmSync(`${dir}echec${count > 1 ? `-j${i + 1}` : ''}.png`, { force: true });

  const close = () =>
    (closing ??= (async () => {
      await browser?.close().catch(() => {});
      await vite?.close().catch(() => {});
      await game?.stop();
    })());
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'],
    abort = () => close().finally(() => process.exit(130)),
    lastResort = () => game?.kill();
  signals.forEach((s) => process.once(s, abort));
  process.once('exit', lastResort);

  const inPage = (i, fn, arg) => pages[i].evaluate(fn, arg);
  const frames = (i) =>
    inPage(i, () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const srv = (op, i, more) => game.call({ op, i, name: names[i], ...more });

  const g = {
    online: !!online,
    count,
    dir,
    pages,
    errors,
    serverLogs: logs,
    wait: sleep,
    /** fn({ pl, S, i, load }, arg) là où la partie est jugée : le serveur en ligne, la page en solo. */
    sim: (fn, i = 0, arg) => (online ? srv('call', i, { code: String(fn), arg }) : g.eval(i, fn, arg)),
    /** La même chose dans le navigateur i (ce que voit ce joueur). */
    eval: (i, fn, arg) => inPage(i, ([code, n, a]) => window.essai.run(code, n, a), [String(fn), i, arg]),
    state: (i = 0) => inPage(i, () => window.essai.state()),
    serverState: (i = 0) => (online ? srv('state', i) : g.state(i)),
    /** Attend que `check()` (asynchrone) soit vrai et renvoie sa valeur. */
    async until(check, { timeout: max = 15_000, every = 100, label = String(check) } = {}) {
      const end = Date.now() + max;
      for (;;) {
        const v = await check();
        if (v) return v;
        if (Date.now() > end) throw new Error(`jamais vrai après ${max} ms : ${label}`);
        await sleep(every);
      }
    },
    /** teleport(i, x, y) ou teleport(i, { x, y, low, z, a }). */
    async teleport(i, x, y) {
      const { low = false, z = 0, a, ...at } = typeof x === 'object' ? x : { x, y },
        p = { x: at.x, y: at.y, low, z, a },
        near = (s) => Math.hypot((s.car || s).x - p.x, (s.car || s).y - p.y) < 8;
      for (let tries = 0; tries < 4; tries++) {
        if (online) {
          await srv('place', i, { arg: p });
          await inPage(i, (q) => window.essai.snap(q.x, q.y), p);
        } else await inPage(i, (q) => window.essai.teleport(q), p);
        // en ligne, un message parti avant la correction peut annuler un petit saut : on vérifie après coup
        await sleep(online ? 500 : 100);
        if (near(await g.state(i)) && near(await g.serverState(i))) return frames(i);
      }
      throw new Error(`téléportation refusée en ${Math.round(p.x)}, ${Math.round(p.y)} (dans un mur ?)`);
    },
    look: (i, x, y, pitch) => inPage(i, (v) => window.essai.look(...v), [x, y, pitch]),
    /** Appuie sur une touche ('e', 'KeyW', 'Space', 'Digit3', 'Escape'...) pendant `ms`. */
    async press(i, key, ms = 100) {
      const k = key.length === 1 ? key.toLowerCase() : key;
      await pages[i].keyboard.down(k);
      await sleep(ms);
      await pages[i].keyboard.up(k);
      await frames(i);
    },
    /** Capture l'écran du joueur i dans captures/<out>/ et renvoie son chemin. */
    async shot(i, name, delay = 300) {
      await sleep(delay);
      await frames(i);
      const path = `${dir}${name}${count > 1 ? `-j${i + 1}` : ''}.png`;
      await pages[i].screenshot({ path, scale: 'css' });
      return path;
    },
  };

  async function open(url, i) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 }),
      page = await context.newPage();
    pages[i] = page;
    page.on('pageerror', (e) => errors.push(`j${i + 1} : ${e.stack || e}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`j${i + 1} : ${m.text()}`);
    });
    await page.addInitScript((q) => {
      localStorage.setItem(
        'gtb.settings.v1',
        JSON.stringify({ quality: q, volume: 0, radioVolume: 0, gpsVoice: false }),
      );
      // sans capture de souris, pas de menu pause inattendu et les clics vont au jeu
      Element.prototype.requestPointerLock = undefined;
    }, quality);
    await page.goto(url);
    await page.waitForSelector('#loader', { state: 'detached', timeout: 120_000 });
    await page.waitForFunction(() => window.gtb);
    await page.evaluate(async () => {
      window.essai = await import('/tools/missions/page.js');
    });
    if (online) {
      await page.fill('#mpname', names[i]);
      await page.click('#mpjoin');
    } else await page.click('#play');
    await page.waitForFunction(() => window.gtb.S.running, null, { timeout: 30_000 });
    await page.evaluate(() => document.activeElement?.blur()); // le champ du pseudo mangerait les touches
    if (!online) return;
    await g.until(() => srv('has', i), { label: `${names[i]} sur le serveur` });
    // le serveur corrige la position de départ au premier message
    await sleep(500);
    await g.until(
      async () => {
        const [a, b] = [await g.state(i), await g.serverState(i)];
        return Math.hypot(a.x - b.x, a.y - b.y) < 8;
      },
      { label: `position de ${names[i]} reçue du serveur` },
    );
  }

  async function play() {
    if (online) game = await gameServer(serverPort, logs);
    vite = await devServer(port, serverPort);
    browser = await chromium.launch({
      channel: 'chromium',
      headless,
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      args: [
        '--use-angle=' + (process.platform === 'darwin' ? 'metal' : 'default'),
        '--enable-gpu',
        '--mute-audio',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    });
    for (let i = 0; i < count; i++) await open(vite.resolvedUrls.local[0], i);
    return script(g);
  }

  let timer;
  try {
    return await Promise.race([
      play(),
      new Promise((_, fail) => {
        timer = setTimeout(() => fail(new Error(`essai interrompu après ${timeout} ms`)), timeout);
      }),
    ]);
  } catch (err) {
    for (let i = 0; i < pages.length; i++) await g.shot(i, 'echec', 0).catch(() => {});
    if (logs.length) console.log(`Serveur :\n  ${logs.slice(-20).join('\n  ')}`);
    throw err;
  } finally {
    clearTimeout(timer);
    await close();
    signals.forEach((s) => process.removeListener(s, abort));
    process.removeListener('exit', lastResort);
    if (errors.length) {
      console.log(`Console :\n  ${[...new Set(errors)].join('\n  ')}`);
      process.exitCode = 1;
    }
  }
}

export { withGame };
