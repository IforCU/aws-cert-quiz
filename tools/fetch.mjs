// 고정한 커밋에서 문제 원본과 라이선스 파일을 내려받는다. 이미 있는 파일은 --force가 있을 때만 바꾼다.
// 내려받은 파일은 데이터로만 읽고 실행하지 않는다(tools/sources.mjs가 글자로 해석한다).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { sources } = JSON.parse(readFileSync(join(ROOT, 'content/sources/sources.json'), 'utf8'));
const force = process.argv.includes('--force');

const jobs = sources.flatMap((s) => s.files.map((f) => ({ s, f, to: join(ROOT, 'content/sources', s.key, f.split('/').pop()) })))
  .filter((j) => force || !existsSync(j.to));

const results = await Promise.allSettled(jobs.map(async ({ s, f, to }) => {
  const url = `https://raw.githubusercontent.com/${s.repo}/${s.commit}/${f}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, (await r.text()).replace(/\r\n/g, '\n'));
  return to;
}));
const failed = results.filter((r) => r.status === 'rejected');
console.log(`받음 ${results.length - failed.length}개, 실패 ${failed.length}개`);
failed.forEach((r) => console.error(`- ${r.reason.message}`));
process.exitCode = failed.length ? 1 : 0;
