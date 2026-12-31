// 브라우저용 일반 스크립트를 Node에서 그대로 불러온다. 빌드와 테스트가 함께 쓴다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const LOGIC = ['text', 'scheduler', 'control', 'questions', 'session', 'mock', 'store'];

export function loadLogic(names = LOGIC) {
  for (const name of names) {
    const file = join(ROOT, 'docs/js', `${name}.js`);
    vm.runInThisContext(readFileSync(file, 'utf8'), { filename: file });
  }
  return globalThis.AWSQ;
}
