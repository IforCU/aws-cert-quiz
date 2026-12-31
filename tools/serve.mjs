// 배포 주소와 같은 조건으로 docs를 띄운다: /aws-cert-quiz/ 아래 경로, 파일 이름의 대소문자 구분.
// 사용: node tools/serve.mjs [포트]
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './load.mjs';

const BASE = '/aws-cert-quiz/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };

// Windows는 대소문자를 가리지 않으므로 폴더 목록과 한 글자씩 맞춰 본다.
async function exact(dir, parts) {
  for (const [i, name] of parts.entries()) {
    const found = (await readdir(dir, { withFileTypes: true })).find((e) => e.name === name);
    if (!found || (i < parts.length - 1) !== found.isDirectory()) return null;
    dir = join(dir, name);
  }
  return dir;
}

export function serve(port = 0) {
  const missing = [];
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === BASE.slice(0, -1)) { res.writeHead(301, { location: BASE }).end(); return; }
    let file = null;
    if (path.startsWith(BASE)) {
      try { file = await exact(join(ROOT, 'docs'), (path.slice(BASE.length) || 'index.html').split('/')); } catch { /* 없는 폴더 */ }
    }
    if (!file) { missing.push(path); res.writeHead(404, { 'content-type': 'text/plain' }).end('404'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(await readFile(file));
  });
  return new Promise((resolve) => { server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}${BASE}`, missing, close: () => server.close() })); });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log((await serve(Number(process.argv[2]) || 8080)).url);
