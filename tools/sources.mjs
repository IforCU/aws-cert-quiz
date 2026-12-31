// 원본 문제 은행 다섯 묶음을 같은 형식으로 읽는다. 원본 파일은 실행하지 않고 글자로만 해석한다.
// 결과: { id, src, exam, lang, domain, task, q, o[], a[], why[], ref|null, hash }
// lang은 원문의 언어다. en이 아니면 번역 파일의 en 항목이 영어 화면에 나온다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SOURCES = JSON.parse(readFileSync(join(ROOT, 'content/sources/sources.json'), 'utf8')).sources;
const read = (key, file) => readFileSync(join(ROOT, 'content/sources', key, file), 'utf8').replace(/\r\n/g, '\n');

/** `concat([ {id: "…"} ])` 모양의 객체 목록에서 주석을 지우고 키에 따옴표를 붙여 JSON으로 읽는다. */
function literal(text) {
  const s = text.slice(text.indexOf('concat([') + 7, text.lastIndexOf(']') + 1);
  let out = '', i = 0, quoted = false;
  while (i < s.length) {
    const c = s[i];
    if (quoted) {
      out += c;
      if (c === '\\') out += s[++i];
      else if (c === '"') quoted = false;
      i++;
    } else if (c === '"') { quoted = true; out += c; i++; }
    else if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; }
    else {
      const key = /^[a-z]+(?=\s*:)/.exec(s.slice(i, i + 12));
      if (key && /[{,\s]/.test(s[i - 1])) { out += `"${key[0]}"`; i += key[0].length; } else { out += c; i++; }
    }
  }
  return JSON.parse(out.replace(/,\s*([\]}])/g, '$1'));
}

const zghanw = (s) => [1, 2, 3, 4].flatMap((d) => literal(read(s.key, `d${d}.js`)))
  .map((x) => ({ id: `${s.prefix}-${x.id}`, domain: x.d, task: null, q: x.q, o: x.o, a: x.a, why: x.r, ref: null }));

const quizmill = (s) => JSON.parse(read(s.key, 'questions.json')).map((x) => {
  const keys = x.correctKeys || [x.correctKey];
  const task = (x.tags || []).find((t) => /^task-\d\.\d$/.test(t));
  return {
    id: `${s.prefix}-${x.id.replace(/^aws-(saa|dva)-/, '')}`, domain: Number(task[5]), task: task.slice(5), q: x.prompt,
    o: x.options.map((o) => o.text), a: x.options.map((o, i) => (keys.includes(o.key) ? i : -1)).filter((i) => i >= 0),
    why: x.options.map((o) => o.explanation || ''), ex: x.explanation.replace(/\s*Read more: \S+\s*$/, ''), ref: x.sourceRef || null, concept: x.conceptId || null,
  };
});

const FENCE = '```';
const leonardo = (s) => s.files.filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(read(s.key, f.split('/').pop()))).map((x) => ({
  id: `${s.prefix}-${x.id}`, domain: x.domain, task: x.skill.slice(0, 3),
  q: x.question + (x.code ? `\n\n${FENCE}${x.code.lang}\n${x.code.text}\n${FENCE}` : ''),
  o: x.options.map((o) => o.text), a: x.options.map((o, i) => (x.correct.includes(o.key) ? i : -1)).filter((i) => i >= 0),
  why: x.options.map((o) => o.explanation), ref: (x.reference.match(/https:\/\/\S+/) || [])[0] || null,
}));

/** 원문의 문제, 보기, 정답이 바뀌면 값이 달라진다. */
export const hashOf = (x) => createHash('sha256').update(JSON.stringify([x.q, x.o, x.a])).digest('hex').slice(0, 12);

const READERS = { zd: zghanw, zs: zghanw, qd: quizmill, qs: quizmill, ld: leonardo };
export function readAll() {
  return SOURCES.flatMap((s) => READERS[s.prefix](s).map((x) => ({ ...x, src: s.key, exam: s.exam, lang: s.lang || 'en', hash: hashOf(x) })));
}
