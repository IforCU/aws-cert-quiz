// 테스트가 함께 쓰는 자료와 가상 학습자
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT, loadLogic } from '../tools/load.mjs';

export const A = loadLogic();
export const parts = {};
A.put = (name, value) => { parts[name] = value; };
const dir = join(ROOT, 'docs/data');
for (const f of readdirSync(dir)) vm.runInThisContext(readFileSync(join(dir, f), 'utf8'), { filename: f });

export const bank = (exam, lang = 'ko') => A.manifest.sources.filter((s) => s.exam === exam).flatMap((s) => parts[`${exam}-${s.key}.${lang}`]);
export const dictOf = (exam) => A.questions.index({ ...parts.concepts, questions: bank(exam), exams: A.manifest.exams }, exam);
export const EXAMS = Object.keys(A.manifest.exams);

/** 브라우저의 localStorage 대신 쓰는 메모리 저장소. limit을 넘기면 실제처럼 예외를 던진다. */
export function memory(limit = Infinity) {
  const map = new Map();
  return {
    map, getItem: (k) => (map.has(k) ? map.get(k) : null), removeItem: (k) => map.delete(k),
    setItem(k, v) { const size = [...map].reduce((s, [a, b]) => s + (a === k ? 0 : a.length + b.length), k.length + v.length); if (size > limit) throw new Error('QuotaExceededError'); map.set(k, v); },
    size: () => [...map].reduce((s, [a, b]) => s + a.length + b.length, 0),
  };
}

/** 정답(또는 오답)을 만든다. */
export function reply(q, dict, right, rng) {
  const pick = (n) => Math.floor(rng() * n);
  switch (q.ui) {
    case 'exam': {
      const { a, o } = dict.qs.get(q.qid);
      if (right) return a.slice();
      const wrong = o.map((_, i) => i).filter((i) => !a.includes(i));
      return [...a.slice(1), wrong[pick(wrong.length)]];
    }
    case 'choice': return right ? q.answer : (q.answer + 1 + pick(q.options.length - 1)) % q.options.length;
    case 'ox': return right ? q.answer : !q.answer;
    case 'text': return right ? q.groups.map((g) => g[0]).join(', ') : '모르는 이름';
    case 'essay': return right ? q.model : '잘 모르겠지만 무언가를 처리하는 기능';
    case 'classify': return q.rows.map((r) => (right ? r.answer : 1 - r.answer));
    case 'match': return right ? q.left.map((l) => l.answer) : q.left.map((l) => (l.answer + 1) % q.right.length);
    default: throw new Error(q.ui);
  }
}
