// 설치된 Chrome을 개발자 도구 규약(CDP)으로 조종한다. 추가로 설치하는 것은 없다.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLACES = [
  process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
];
export const findChrome = () => PLACES.find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'awsq-chrome-'));
  const child = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !(existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n')); i++) await sleep(100);
  const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });

  let seq = 0;
  const waiting = new Map(), listeners = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.no(new Error(`${w.method}: ${m.error.message}`)); else w.ok(m.result); } else (listeners.get(m.sessionId) || (() => {}))(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no, method }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  async function page({ width = 1200, height = 900, dark = false, mobile = false } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (m, p) => send(m, p, sessionId), errors = [], events = new Map();
    listeners.set(sessionId, (m) => {
      const p = m.params;
      if (events.has(m.method)) events.get(m.method)(p);
      if (m.method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(p.type)) errors.push(p.args.map((a) => a.value ?? a.description).join(' '));
      else if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(p.entry.level)) errors.push(`${p.entry.text} ${p.entry.url || ''}`);
      else if (m.method === 'Network.responseReceived' && p.response.status >= 400) errors.push(`${p.response.status} ${p.response.url}`);
    });
    for (const d of ['Page', 'Runtime', 'Log', 'Network']) await cdp(`${d}.enable`);
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });

    const run = async (fn, ...args) => {
      const r = await cdp('Runtime.evaluate', { expression: typeof fn === 'string' ? fn : `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (what, fn, ...args) => {
      for (let i = 0; i < 100; i++) { if (await run(fn, ...args)) return; await sleep(50); }
      throw new Error(`기다려도 되지 않음: ${what} | 화면: ${(await run(() => document.querySelector('main').innerText)).slice(0, 300)}`);
    };
    return {
      errors, run, until, cdp, sleep,
      /** 규약의 사건을 기다린다. */
      once: (method) => new Promise((ok) => events.set(method, (p) => { events.delete(method); ok(p); })),
      async goto(url) { await cdp('Page.navigate', { url }); await sleep(150); await until(`열기 ${url}`, () => document.readyState === 'complete' && !!document.querySelector('main h1')); },
      /** 글자로 단추나 링크를 찾아 누른다. */
      async click(text, scope = 'body') {
        await until(`누를 것 '${text}'`, (t, s) => [...document.querySelectorAll(`${s} button, ${s} a, ${s} summary`)].some((b) => !b.disabled && b.offsetParent && b.innerText.replace(/\s+/g, ' ').includes(t)), text, scope);
        await run((t, s) => [...document.querySelectorAll(`${s} button, ${s} a, ${s} summary`)].find((b) => !b.disabled && b.offsetParent && b.innerText.replace(/\s+/g, ' ').includes(t)).click(), text, scope);
      },
      async key(key) { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, ...(key.length === 1 && type === 'keyDown' ? { text: key } : {}), ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); },
      text: (sel = 'main') => run((s) => document.querySelector(s).innerText, sel),
      async shot(file, full = true) {
        const size = full ? await run(() => ({ w: innerWidth, h: Math.min(6000, document.documentElement.scrollHeight) })) : null;
        const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, ...(full ? { clip: { x: 0, y: 0, width: size.w, height: size.h, scale: 1 } } : {}) });
        writeFileSync(file, Buffer.from(data, 'base64'));
      },
      size: (w, h, isMobile = false) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: isMobile }),
      dark: (on) => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: on ? 'dark' : 'light' }] }),
      saveTo: (path) => send('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId, downloadPath: path }),
      close: () => send('Target.disposeBrowserContext', { browserContextId }),
    };
  }
  return {
    page,
    async close() {
      const gone = new Promise((r) => child.once('exit', r));
      send('Browser.close').catch(() => {});
      await Promise.race([gone, sleep(5000)]);
      if (child.exitCode === null) child.kill();
      try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 임시 폴더는 남아도 된다 */ }
    },
  };
}
