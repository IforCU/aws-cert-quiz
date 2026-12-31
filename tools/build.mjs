// 원본, 번역, 개념 글을 검사하고 docs/data를 만든다. 문제가 하나라도 있으면 아무것도 쓰지 않고 끝낸다.
// --draft: 아직 번역하지 않은 문제를 알리기만 하고 넘어간다(작업 중 확인용).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkConcepts } from './check.mjs';
import { EXAMS, readConcepts, readOptional } from './content.mjs';
import { ROOT, loadLogic } from './load.mjs';
import { SOURCES, readAll } from './sources.mjs';

const DRAFT = process.argv.includes('--draft');
const MOCK_FORMS = 2; // 모의고사용으로 떼어 두는 회차 수
const problems = [], notes = [];
const sha = (s) => createHash('sha256').update(s).digest('hex');
const fences = (s) => s.match(/```[\s\S]*?```/g) || [];
const ticks = (s) => s.replace(/```[\s\S]*?```/g, '').match(/`[^`]+`/g) || [];
/** 한국어 보기에 남은 영어 낱말과 숫자가 다른 번호의 영어 보기와 더 잘 맞으면 순서가 뒤바뀐 것이다. */
const swapped = (ko, en) => {
  const words = (x) => new Set(x.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').match(/[a-z]{2,}|\d+/g) || []);
  const K = ko.map(words), E = en.map(words), hit = (i, j) => [...K[i]].filter((w) => E[j].has(w)).length;
  for (let i = 0; i < ko.length; i++) for (let j = i + 1; j < ko.length; j++) if (hit(i, j) + hit(j, i) > hit(i, i) + hit(j, j)) return [i, j];
  return null;
};

/* ---------- 읽기와 검사 ---------- */

const concepts = readConcepts();
problems.push(...(DRAFT ? checkConcepts(concepts).filter((m) => !/개념 글이 없습니다/.test(m)) : checkConcepts(concepts)));
const inExam = (id, exam) => concepts.outline.some((o) => o.id === id && o.tasks[exam]);

const texts = new Map(), overrides = new Map();
for (const s of SOURCES) {
  const dir = join(ROOT, 'content', s.exam, s.key);
  if (!existsSync(dir)) { (DRAFT ? notes : problems).push(`${s.key}: 번역 폴더가 없습니다.`); continue; }
  for (const f of readdirSync(dir).filter((x) => /^\d+\.json$/.test(x)).sort()) {
    for (const x of JSON.parse(readFileSync(join(dir, f), 'utf8'))) { if (texts.has(x.id)) problems.push(`${x.id}: 번역이 두 번 있습니다.`); texts.set(x.id, x); }
  }
  for (const [id, o] of Object.entries(readOptional(`content/${s.exam}/${s.key}/overrides.json`, {}))) overrides.set(id, o);
}

const questions = [];
for (const src of readAll()) {
  const say = (m) => problems.push(`${src.id}: ${m}`);
  const t = texts.get(src.id), fix = overrides.get(src.id);
  if (!t) { (DRAFT ? notes : problems).push(`${src.id}: 번역이 없습니다.`); continue; }
  texts.delete(src.id);
  overrides.delete(src.id);
  if (t.hash !== src.hash) say('원문이 번역할 때와 달라졌습니다. 다시 확인하고 hash를 고치세요.');
  if (!EXAMS[src.exam].tasks.some(([k]) => k === t.task) || Number(t.task[0]) !== src.domain) say(`과제가 영역과 맞지 않습니다: ${t.task}`);
  if (![3, 4].includes(t.level)) say(`수준이 잘못됐습니다: ${t.level}`);
  if (!t.concepts?.length || t.concepts.length > 3) say('연결한 개념은 1~3개여야 합니다.');
  for (const c of [...(t.concepts || []), ...(t.oc || []).filter(Boolean)]) if (!inExam(c, src.exam)) say(`이 시험의 개념이 아닙니다: ${c}`);
  // 원문이 영어가 아니면 번역 파일의 en을 영어 화면에 쓰고, 한국어도 en과 대조한다.
  const en = src.lang === 'en' ? src : t.en;
  if (!en || [en.o, en.why].some((l) => !Array.isArray(l) || l.length !== src.o.length) || !en.q || (en !== src && [en.q, ...en.o, ...en.why].some((x) => !x?.trim()))) { say('영어 문제, 보기, 해설이 모자랍니다.'); continue; }
  if (en !== src) {
    const shape = (x) => fences(x).map((f) => `${f.split('\n')[0]} ${f.split('\n').length}`).join();
    if (shape(en.q) !== shape(src.q)) say('영어 번역의 코드 블록이 원문과 다릅니다.');
    const left = [t.q, ...t.o, ...t.why, en.q, ...en.o, ...en.why].join('\n').match(/[a-z]*[ãõçáéíóúâêôà][a-z]*/i);
    if (left) say(`포르투갈어가 남았습니다: ${left[0]}`);
  }
  if ([t.o, t.why, t.oc].some((l) => !Array.isArray(l) || l.length !== src.o.length)) { say('보기, 해설, 개념 연결의 개수가 원문의 보기와 다릅니다.'); continue; }
  if ([t.q, ...t.o].some((x) => !x?.trim())) { say('비어 있는 한국어 문제나 보기가 있습니다.'); continue; }
  if ([en.q, ...en.o, ...en.why].some((x) => /[가-힣]/.test(x || ''))) say('영어 문제에 한글이 섞였습니다.');
  for (const [name, ko, from] of [['보기', t.o, en.o], ...(en !== src ? [['해설', t.why, en.why]] : [])]) {
    const pair = swapped(ko, from);
    if (pair) say(`한국어 ${name} ${pair.join('번과 ')}번의 순서가 영어와 바뀐 것 같습니다.`);
  }
  const why = t.why.map((w, i) => fix?.why?.[i] || w);
  if (why.some((w) => !w || w.length < 12)) say('비었거나 너무 짧은 해설이 있습니다.');
  if (why.some((w) => /(보기|옵션|선택지)\s?[A-F1-6]\b|(^|[.,] )[A-F](는|가|와|의|도) /.test(w))) say('해설이 보기의 위치를 가리킵니다. 보기는 섞어서 보여 줍니다.');
  if (JSON.stringify(fences(t.q)) !== JSON.stringify(fences(en.q))) say('코드 블록이 영어 문제와 다릅니다.');
  const lost = [en.q, ...en.o].flatMap((s, i) => ticks(s).filter((x) => ![t.q, ...t.o][i].includes(x)));
  if (lost.length) say(`번역에서 빠진 코드: ${lost.join(' ')}`);
  if (/select (two|three)|\d개를? (선택|고르)/i.test(t.q)) say('고를 개수는 화면이 붙이므로 본문에서 뺍니다.');

  const a = fix?.a || src.a;
  if (fix) {
    if (!fix.off && !fix.a && !fix.why && !fix.q && !fix.o) say('고친 내용이 없는 수정입니다.');
    if (!fix.reason || !/^https:\/\//.test(fix.url || '')) say('고친 문항에는 이유(reason)와 근거 주소(url)가 있어야 합니다.');
    if (!a.length || a.some((i) => !(i in src.o))) say('고친 정답 번호가 보기를 벗어납니다.');
  }
  questions.push({
    src: src.src, exam: src.exam,
    ko: { id: src.id, t: t.task, l: t.level, c: t.concepts, a, q: fix?.q || t.q, o: t.o.map((x, i) => fix?.o?.[i] || x), w: why, oc: t.oc.map((c, i) => (a.includes(i) ? null : c)), ...(src.ref ? { ref: src.ref } : {}), ...(fix ? { x: { reason: fix.reason, url: fix.url, ...(fix.a ? { a: 1 } : {}) } } : {}), ...(fix?.off ? { off: 1 } : {}) },
    en: { id: src.id, q: en.q, o: en.o, w: en.why.map((w, i) => w || (src.a.includes(i) ? src.ex : '')) },
  });
}
for (const id of texts.keys()) problems.push(`${id}: 원본에 없는 번역입니다.`);
for (const id of overrides.keys()) problems.push(`${id}: 원본에 없는 수정입니다.`);
for (const s of SOURCES) if (!existsSync(join(ROOT, 'content/sources', s.key, 'LICENSE'))) problems.push(`${s.key}: 라이선스 파일이 없습니다.`);

/* ---------- 모의고사용 문제 ---------- */

/**
 * 영역 비중대로 두 회분을 떼어 둔다. 문제가 많은 개념에서 먼저 빼서, 매일 푸는 문제가 모자란 개념이 없게 하고,
 * 한 회분 안에서는 과제와 개념이 한쪽으로 몰리지 않게 한다.
 * 같은 자료로 빌드하면 늘 같은 문제가 뽑힌다.
 */
function reserve(exam) {
  const { blueprint } = loadLogic().mock, list = questions.filter((q) => q.exam === exam && !q.ko.off).map((q) => q.ko);
  const left = {};
  for (const q of list) for (const c of q.c) left[c] = (left[c] || 0) + 1;
  const need = blueprint(EXAMS[exam]);
  for (let form = 1; form <= MOCK_FORMS; form++) for (const [domain, n] of Object.entries(need)) for (let k = 0; k < n; k++) {
    const tasks = {}, topics = {};
    for (const q of list) if (q.m === form) { tasks[q.t] = (tasks[q.t] || 0) + 1; for (const c of q.c) topics[c] = (topics[c] || 0) + 1; }
    const free = list.filter((q) => !q.m && q.t[0] === domain);
    const score = (q) => Math.min(8, ...q.c.map((c) => (left[c] > 1 ? left[c] : -12))) - (tasks[q.t] || 0) * 1.5 - Math.max(...q.c.map((c) => topics[c] || 0)) * 6 + parseInt(sha(q.id).slice(0, 4), 16) / 65536;
    const best = free.sort((a, b) => score(b) - score(a))[0];
    if (!best) { (DRAFT ? notes : problems).push(`${exam}: 영역 ${domain}의 문제가 모자라 모의고사를 만들 수 없습니다.`); break; }
    best.m = form;
    for (const c of best.c) left[c] -= 1;
  }
  return left;
}
for (const exam of Object.keys(EXAMS)) reserve(exam);

/* ---------- 결과 ---------- */

notes.slice(0, 5).forEach((m) => console.log('참고', m));
if (notes.length > 5) console.log(`참고 … 모두 ${notes.length}건`);
if (problems.length) {
  problems.slice(0, 60).forEach((m) => console.log('문제', m));
  console.log(`문제 ${problems.length}건. 결과를 만들지 않았습니다.`);
  process.exit(1);
}

const data = join(ROOT, 'docs/data'), licenses = join(ROOT, 'docs/licenses'), files = {};
mkdirSync(join(ROOT, 'LICENSES'), { recursive: true });
for (const d of [data, licenses]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); }
const put = (name, head, value) => {
  const text = `/* ${head} */\nAWSQ.put(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`;
  writeFileSync(join(data, `${name}.js`), text);
  files[name] = { url: `data/${name}.js?v=${sha(text).slice(0, 10)}`, size: text.length };
};

put('concepts', '개념 글, 비교표, 연결 문제. MIT License. licenses/site-MIT.txt', {
  concepts: concepts.outline.filter((o) => concepts.texts.has(o.id)).map((o) => { const { file, ...c } = concepts.texts.get(o.id); return { ...o, ...c }; }),
  comparisons: concepts.comparisons, relations: concepts.relations,
});
const info = SOURCES.map((s) => {
  const mine = questions.filter((q) => q.src === s.key), lic = `licenses/${s.key}.txt`;
  const terms = readFileSync(join(ROOT, 'content/sources', s.key, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  writeFileSync(join(ROOT, 'docs', lic), terms);
  writeFileSync(join(ROOT, 'LICENSES', `${s.key}.txt`), terms);
  const head = `출처: ${s.name} (${s.author}), https://github.com/${s.repo}/tree/${s.commit}. 라이선스: ${s.license}, ${lic}.`;
  const changed = mine.some((q) => q.ko.x?.a) ? '일부 정답과 내용' : mine.some((q) => q.ko.x) ? '일부 내용' : '';
  put(`${s.exam}-${s.key}.ko`, `${head} ${s.lang ? '원문(포르투갈어)의 문제와 보기별 해설을 한국어로 번역했다.' : '한국어로 번역하고 해설을 보기별로 다시 썼다.'}${changed ? ` ${changed}을 고쳤다(각 문제의 x 항목에 이유와 근거 주소가 있다).` : ''} 이 파일은 원본과 같은 라이선스를 따른다.`, mine.map((q) => q.ko));
  put(`${s.exam}-${s.key}.en`, `${head} ${s.lang ? '원문(포르투갈어)을 영어로 번역했다. 이 파일은 원본과 같은 라이선스를 따른다.' : '원문의 문제, 보기, 해설을 형식만 바꿔 담았다.'}`, mine.map((q) => q.en));
  return { key: s.key, exam: s.exam, prefix: s.prefix, title: s.name, author: s.author, repo: s.repo, commit: s.commit, license: s.license, licenseUrl: s.licenseUrl, ...(s.lang ? { lang: s.lang } : {}), file: lic, n: mine.length, fixed: mine.filter((q) => q.ko.x && !q.ko.off).length, answers: mine.filter((q) => q.ko.x?.a).length, off: mine.filter((q) => q.ko.off).length };
});
writeFileSync(join(licenses, 'pretendard.txt'), readFileSync(join(ROOT, 'LICENSES/pretendard.txt'), 'utf8').replace(/\r\n/g, '\n'));
writeFileSync(join(licenses, 'site-MIT.txt'), readFileSync(join(ROOT, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n'));
const exams = Object.fromEntries(Object.entries(EXAMS).map(([k, e]) => [k, { ...e, concepts: concepts.outline.filter((o) => o.tasks[k]).length }]));
const manifest = `AWSQ.manifest = ${JSON.stringify({ exams, sources: info, files })};\n`;
writeFileSync(join(data, 'manifest.js'), manifest);

// 파일이 바뀌면 주소도 바뀌게 해서, 브라우저에 남은 옛 파일과 섞이지 않게 한다.
const page = join(ROOT, 'docs/index.html');
const html = readFileSync(page, 'utf8').replace(/(src|href)="((?:css|js|data)\/[\w.-]+)(?:\?v=\w*)?"/g, (_, k, f) => `${k}="${f}?v=${sha(readFileSync(join(ROOT, 'docs', f)).toString().replace(/\r\n/g, '\n')).slice(0, 10)}"`);
writeFileSync(page, html);

const by = (e) => questions.filter((q) => q.exam === e);
for (const e of Object.keys(EXAMS)) console.log(`${EXAMS[e].code}: 문제 ${by(e).length}개(모의고사용 ${by(e).filter((q) => q.ko.m).length}개, 정답 수정 ${by(e).filter((q) => q.ko.x?.a).length}개, 내용 수정 ${by(e).filter((q) => q.ko.x && !q.ko.x.a && !q.ko.off).length}개, 제외 ${by(e).filter((q) => q.ko.off).length}개), 개념 ${concepts.outline.filter((o) => o.tasks[e]).length}개`);
console.log('문제 0건. docs/data를 만들었습니다.');
