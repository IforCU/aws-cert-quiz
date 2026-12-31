// 개념 글과 문제 은행 검사. 문제 목록(문자열 배열)을 돌려준다. 비어 있으면 정상이다.
// 직접 실행하면 개념 글만 검사한다: node tools/check.mjs [개념 파일 이름 …]
import { pathToFileURL } from 'node:url';
import { loadLogic } from './load.mjs';
import { EXAMS, readConcepts } from './content.mjs';

const { text: T, questions: Q } = loadLogic(['text', 'questions']);

// 이름 조각으로 보지 않을 말. 어디에나 나오거나 우연히 겹친다.
const NOISE = new Set(['aws', 'amazon', 'for', 'and', 'of', 'to', 'the', '에서', '으로', '스의', '이션']);

/** 이름과 본문이 함께 가진 조각. 한글은 두 글자 이상, 영문과 숫자는 낱말 단위. */
export function sharedParts(name, body) {
  const low = body.toLowerCase(), hits = new Set();
  for (const run of name.match(/[가-힣]+/g) || []) {
    for (let len = run.length; len >= 2; len--) for (let i = 0; i + len <= run.length; i++) {
      const s = run.slice(i, i + len);
      if (low.includes(s) && !NOISE.has(s)) hits.add(s);
    }
  }
  for (const w of name.toLowerCase().match(/[a-z][a-z0-9]+|\d+/g) || []) if (!NOISE.has(w) && new RegExp(`(?<![a-z0-9])${w}(?![a-z0-9])`).test(low)) hits.add(w);
  const list = [...hits].sort((a, b) => b.length - a.length);
  return list.filter((s, i) => !list.slice(0, i).some((x) => x.includes(s)));
}
const covered = (name, body) => {
  const all = name.replace(/[^가-힣]/g, '');
  if (all.length < 3) return 0;
  return 1 - sharedParts(name, body).reduce((s, p) => s.replaceAll(p, ''), all).length / all.length;
};

/**
 * 뜻을 몰라도 글자만 맞춰 답을 고를 수 있는 문장을 찾는다.
 * 고르기: 이름 조각이 본문에 있는데 그 조각을 가진 오답 보기가 절반이 안 될 때.
 * 직접 쓰기: 정답으로 인정하는 한글 이름의 70% 이상이 본문에 있을 때.
 */
function leaks(term, body, others, typed) {
  const seen = sharedParts(term.term, body).filter((p) => others.filter((o) => o.term.toLowerCase().includes(p)).length * 2 < others.length);
  if (typed) seen.push(...term.answers.flat().filter((a) => covered(a, body) >= 0.7));
  return [...new Set(seen)];
}

/** only: 이 파일들에 든 개념만 검사한다. 주지 않으면 모두 검사하고, 빠진 개념도 알린다. */
export function checkConcepts(src, only) {
  const out = [];
  const say = (id, msg) => out.push(`${id}: ${msg}`);
  const names = new Map(), known = new Map(src.outline.map((o) => [o.id, o]));
  for (const id of src.dup) say(id, '개념 글이 두 번 있습니다.');
  for (const id of src.texts.keys()) if (!known.has(id)) say(id, '개념 목록에 없는 id입니다.');
  for (const o of src.outline) {
    if (!Object.keys(o.tasks).length) say(o.id, '시험 과제가 없습니다.');
    for (const [e, t] of Object.entries(o.tasks)) if (!EXAMS[e].tasks.some(([k]) => k === t)) say(o.id, `없는 과제: ${e} ${t}`);
    if (names.has(T.norm(o.term))) say(o.id, `이름이 ${names.get(T.norm(o.term))}와 같습니다.`);
    names.set(T.norm(o.term), o.id);
    if (!only && !src.texts.has(o.id)) say(o.id, '개념 글이 없습니다.');
  }
  // 오답 보기의 이름만 쓰므로 아직 글이 없는 개념도 이름으로 채워 둔다.
  const full = src.outline.map((o) => ({ answers: [[o.term]], ...o, ...(src.texts.get(o.id) || {}) }));
  const dict = { ...Q.index({ concepts: full, comparisons: src.comparisons, relations: src.relations }, 'dva'), cards: {} };
  const alias = new Map();

  for (const c of src.texts.values()) {
    if ((only && !only.includes(c.file)) || !known.has(c.id)) continue;
    const t = dict.byId.get(c.id);
    let broken = false;
    for (const k of ['definition', 'detail', 'example', 'transfer']) if (typeof t[k] !== 'string' || !t[k].trim()) { say(t.id, `${k} 값이 없습니다.`); broken = true; }
    if (!Array.isArray(c.answers) || c.answers.length !== 1 || !c.answers[0].length) { say(t.id, 'answers는 이름 목록 하나를 담은 배열이어야 합니다: [["이름", …]]'); continue; }
    if (t.typing !== false && T.matchAnswer(t.term, t.answers).result !== 'correct') say(t.id, '개념 이름을 그대로 써도 정답으로 채점되지 않습니다.');
    for (const a of c.answers[0]) {
      const n = T.norm(a);
      if (alias.has(n) && alias.get(n) !== t.id) say(t.id, `이름 ‘${a}’가 ${alias.get(n)}에도 있습니다.`);
      if (names.has(n) && names.get(n) !== t.id) say(t.id, `이름 ‘${a}’는 ${names.get(n)}의 이름입니다.`);
      alias.set(n, t.id);
    }
    if (!t.ox?.true || !t.ox?.false) say(t.id, 'O/X 문장이 두 개(true, false) 있어야 합니다.');
    if (!t.keywords?.length || t.keywords.some((g) => !Array.isArray(g) || !g.length)) { say(t.id, 'keywords는 낱말 묶음의 배열이어야 합니다.'); continue; }
    if (broken) continue;
    if (!T.checkKeywords(t.definition, t.keywords).count) say(t.id, 'definition에 핵심어가 하나도 없습니다. 뜻을 한 문장으로 쓰는 문제를 채점할 수 없습니다.');
    if (T.checkKeywords(Q.fullDef(t), t.keywords).ratio < 0.6) say(t.id, '모범답안(definition + detail)을 써도 핵심어 점검을 통과하지 못합니다.');

    if (!t.cloze?.length) say(t.id, 'cloze가 없습니다.');
    else if (!Q.can('cloze', t, dict)) say(t.id, `빈칸 단어가 뜻에 없거나 개념 이름에 들어 있습니다: ${t.cloze.join(', ')}`);
    else {
      const src2 = t.cloze.some((x) => t.definition.toLowerCase().includes(x.toLowerCase())) ? t.definition : Q.fullDef(t);
      const re = new RegExp(t.cloze.slice().sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
      const blanks = [...src2.matchAll(re)].map((m) => m[0]);
      if (new Set(blanks).size > 1 && !/____\(____\)/.test(src2.replace(re, '____'))) say(t.id, `빈칸 답이 서로 다른 말 두 개입니다: ${blanks.join(', ')}`);
    }

    const shown = T.maskTerm(Q.fullDef(t), t).replace(/○+/g, '').replace(/[\s.,()·]/g, '');
    if (shown.length < 14) say(t.id, `이름을 가리면 뜻이 너무 짧습니다: ${T.maskTerm(Q.fullDef(t), t)}`);
    for (const k of ['example', 'transfer']) if (T.mentions(t[k], t).length) say(t.id, `${k}에 정답이 들어 있습니다: ${T.mentions(t[k], t).join(', ')}`);
    if (t.clue !== undefined && (typeof t.clue !== 'string' || !/^.*?\.(\s|$)/.test(t.clue))) say(t.id, 'clue는 마침표로 끝나는 문장이어야 합니다.');
    else if (t.clue && T.mentions(t.clue, t).length) say(t.id, `clue에 정답이 들어 있습니다: ${T.mentions(t.clue, t).join(', ')}`);

    for (const k of ['distractors', 'exclude', 'related']) for (const id of t[k] || []) {
      if (!known.has(id)) say(t.id, `${k}에 없는 개념: ${id}`);
      if (id === t.id) say(t.id, `${k}에 자기 자신이 있습니다.`);
    }
    const others = (t.distractors || []).filter((id) => known.has(id) && !(t.exclude || []).includes(id)).map((id) => dict.byId.get(id));
    if (others.length < 3) say(t.id, '오답 보기(distractors)가 3개보다 적습니다.');
    else for (const [label, body, typed] of [['설명', Q.clueText(t), t.typing !== false], ['example', T.maskTerm(t.example, t), t.typing !== false], ['transfer', T.maskTerm(t.transfer, t), false]]) {
      const parts = leaks(t, body, others, typed);
      if (parts.length) say(t.id, `${label}에 이름의 일부가 남아 답이 드러납니다: ${parts.join(', ')}${label === '설명' ? ' (clue를 쓰거나 고치세요)' : ''}`);
    }
    if (!/^https:\/\/(docs\.aws\.amazon\.com|aws\.amazon\.com|kiro\.dev)\//.test(t.ref || '')) say(t.id, 'ref는 AWS 공식 문서의 https 주소여야 합니다.');
  }

  const ids = new Set();
  for (const c of src.comparisons) {
    if (ids.has(c.id)) say(c.id, 'id가 겹칩니다.');
    ids.add(c.id);
    if (![1, 2].includes(c.terms?.length) || c.terms.some((id) => !known.has(id))) { say(c.id, '비교할 개념이 목록에 있어야 합니다. 한 개념 안의 두 가지를 비교하면 하나만 적습니다.'); continue; }
    if (!c.rows?.length || c.rows.some((r) => r.length !== 3 || r.some((x) => !x) || r[1] === r[2])) { say(c.id, '비교 행은 [기준, A, B] 세 값이고 A와 B가 달라야 합니다.'); continue; }
    for (const r of c.rows) for (const [mine, other, v] of [[c.a, c.b, r[1]], [c.b, c.a, r[2]]]) {
      if ([c.a, c.b].some((n) => T.norm(v).includes(T.norm(n)))) say(c.id, `비교 내용에 이름이 들어 있어 답이 드러납니다: ${v}`);
      const parts = sharedParts(mine, v).filter((p) => !other.toLowerCase().includes(p));
      if (parts.length) say(c.id, `비교 내용에 ‘${mine}’의 일부(${parts.join(', ')})가 있어 답이 드러납니다: ${v}`);
    }
    if (T.checkKeywords(c.answer, c.keywords).ratio < 0.6) say(c.id, '모범답안이 핵심어 점검을 통과하지 못합니다.');
  }
  for (const r of src.relations) {
    if (ids.has(r.id)) say(r.id, 'id가 겹칩니다.');
    ids.add(r.id);
    if (!r.pairs || r.pairs.length < 3 || r.pairs.length > 5) { say(r.id, '연결할 짝은 3~5개입니다.'); continue; }
    if (r.pairs.some((p) => !known.has(p.term))) say(r.id, '연결할 개념이 목록에 없습니다.');
    for (const p of r.pairs) {
      const rest = r.pairs.filter((x) => x !== p);
      const parts = sharedParts(p.left, p.right).filter((s) => rest.filter((x) => x.left.toLowerCase().includes(s)).length * 2 < rest.length);
      if (parts.length) say(r.id, `연결할 두 말에 같은 조각(${parts.join(', ')})이 있어 답이 드러납니다: ${p.left} → ${p.right}`);
    }
    if (new Set(r.pairs.map((p) => p.right)).size !== r.pairs.length) say(r.id, '오른쪽 항목이 겹치면 답이 하나로 정해지지 않습니다.');
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2);
  const src = readConcepts(), list = checkConcepts(src, only.length ? only : undefined);
  list.forEach((m) => console.log(m));
  const count = [...src.texts.values()].filter((c) => !only.length || only.includes(c.file)).length;
  console.log(`개념 ${count}개, 비교표 ${src.comparisons.length}개, 연결 ${src.relations.length}개 · 문제 ${list.length}건`);
  process.exitCode = list.length ? 1 : 0;
}
