// 채점, 복습 일정, 세트 배합, 모의고사, 저장
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A, EXAMS, bank, dictOf, memory, reply } from './bank.mjs';

const { questions: Q, session: S, mock: M, scheduler: L, control: C, store: T, dates: D, text: X } = A;
const DAY = '2027-01-04';
const fresh = () => T.fresh();
const dicts = Object.fromEntries(EXAMS.map((e) => [e, dictOf(e)]));

/** 배운 개념이 있는 상태를 만든다. */
function learned(dict, n, box = 2, due = DAY) {
  const st = fresh();
  dict.terms.slice(0, n).forEach((t) => { st.cards[t.id] = { ...L.newCard(), box, due, first: '2026-12-01', last: '2026-12-28', reps: 3, levels: [1, 2] }; });
  return st;
}
function solve(s, dict, st, rng, right = () => true, conf = 'sure') {
  while (S.current(s)) { S.answer(s, dict, reply(S.current(s), dict, right(S.current(s)), rng), { conf, ms: 9000 }); S.commit(s, dict, st, rng, 1); }
  return S.finish(s, dict, st);
}

/* ---------- 채점 ---------- */

test('시험형: 정답을 모두 고르고 다른 것을 고르지 않아야 맞는다', () => {
  const dict = dicts.dva, multi = dict.questions.find((q) => q.a.length === 2), wrong = multi.o.findIndex((_, i) => !multi.a.includes(i));
  const q = Q.buildExam(multi, multi.c[0], Math.random), run = (r) => Q.check(q, r, dict).result;
  assert.equal(run(multi.a), 'correct');
  assert.equal(run(multi.a.slice().reverse()), 'correct');
  assert.equal(run([multi.a[0]]), 'wrong');
  assert.equal(run([multi.a[0], wrong]), 'wrong');
  assert.equal(run([...multi.a, wrong]), 'wrong');
  assert.equal(run([multi.a[0], multi.a[0]]), 'wrong');
  assert.equal(run([]), 'wrong');
  assert.equal(run(null), 'wrong');
});

test('시험형: 고른 오답에 연결된 개념으로 혼동을 찾는다', () => {
  const dict = dicts.saa, item = dict.questions.find((q) => q.a.length === 1 && q.oc.some((c) => c && c !== q.c[0]));
  const slip = item.oc.findIndex((c) => c && c !== item.c[0]);
  const r = Q.check(Q.buildExam(item, item.c[0], Math.random), [slip], dict);
  assert.equal(r.picked, item.oc[slip]);
  assert.deepEqual(C.diagnose({ format: 'exam', level: 3, term: item.c[0] }, r, null), { cause: 'confusion', with: item.oc[slip] });
});

test('모든 유형: 만든 정답은 맞고, 만든 오답은 틀린다', () => {
  for (const exam of EXAMS) {
    const dict = dicts[exam], st = learned(dict, dict.terms.length, 5), rng = Q.seeded(3), ctx = { ...dict, cards: st.cards, seen: {}, rng }, n = {};
    for (const t of dict.terms) for (const f of Object.keys(Q.FORMATS)) {
      if (!Q.can(f, t, ctx)) continue;
      const q = Q.build(f, t, ctx);
      n[f] = (n[f] || 0) + 1;
      assert.equal(Q.check(q, reply(q, dict, true, rng), dict).result, 'correct', `${exam} ${t.id} ${f} 정답`);
      if (q.ui !== 'essay') assert.notEqual(Q.check(q, reply(q, dict, false, rng), dict).result, 'correct', `${exam} ${t.id} ${f} 오답`);
      if (q.ui === 'choice') { assert.equal(q.options.length, 4); assert.equal(new Set(q.options.map((o) => o.text)).size, 4, `${t.id} ${f} 같은 보기`); }
    }
    for (const f of Object.keys(Q.FORMATS)) if (f !== 'exam') assert.ok(n[f] > 0, `${exam}에 ${f} 문제가 없습니다`);
  }
});

test('개념형: 풀기 전에 보이는 글에 정답 이름이 없다', () => {
  for (const exam of EXAMS) {
    const dict = dicts[exam], st = learned(dict, dict.terms.length, 5), ctx = { ...dict, cards: st.cards, seen: {}, rng: Q.seeded(5) };
    for (const t of dict.terms) for (const f of ['def2term', 'short', 'scene', 'sceneShort', 'transfer']) {
      if (!Q.can(f, t, ctx)) continue;
      const found = X.mentions(Q.build(f, t, ctx).body, t);
      assert.deepEqual(found, [], `${exam} ${t.id} ${f}: ${found}`);
    }
  }
});

test('등급: 찍거나 힌트를 쓰면 2, 확신하고 빠르면 4', () => {
  const g = (a) => Q.grade({ ui: 'exam' }, { result: 'correct', ms: 60000, conf: 'sure', ...a });
  assert.equal(g({}), 4);
  assert.equal(g({ ms: 180000 }), 3);
  assert.equal(g({ conf: 'unsure' }), 3);
  assert.equal(g({ conf: 'guess' }), 2);
  assert.equal(g({ hint: true }), 2);
  assert.equal(g({ result: 'wrong' }), 1);
});

/* ---------- 복습 일정 ---------- */

test('Leitner: 1·3·7·14·30일로 넓어지고 틀리면 1번 칸으로 돌아간다', () => {
  let c = L.next(null, 4, DAY), day = DAY;
  assert.equal(c.box, 1);
  for (const [box, gap] of [[2, 3], [3, 7], [4, 14], [5, 30], [5, 30]]) {
    day = c.due;
    c = L.next(c, 3, day);
    assert.equal(c.box, box);
    assert.equal(D.diffDays(day, c.due), gap);
  }
  const early = L.next(c, 3, D.addDays(day, 2));
  assert.deepEqual([early.box, early.due], [c.box, c.due], '미리 풀면 일정이 그대로');
  const miss = L.next(c, 1, c.due);
  assert.deepEqual([miss.box, miss.lapses, D.diffDays(c.due, miss.due)], [1, 1, 1]);
});

test('날짜: 월말, 윤년, 연말을 넘는다', () => {
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(D.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(D.diffDays('2026-12-25', '2027-01-05'), 11);
});

test('숙달은 4칸과 적용·분석 정답이 모두 있어야 한다', () => {
  assert.equal(L.status({ box: 4, levels: [1, 2] }, true), 'familiar');
  assert.equal(L.status({ box: 4, levels: [1, 3] }, true), 'mastered');
  assert.equal(L.status({ box: 4, levels: [1] }, false), 'mastered');
});

/* ---------- 세트 ---------- */

test('첫 세트: 새 개념 다섯을 카드로 익히고 개념형 다음에 시험형으로 묻는다', () => {
  for (const exam of EXAMS) for (let seed = 1; seed <= 20; seed++) {
    const s = S.startDaily(dicts[exam], fresh(), DAY, Q.seeded(seed));
    assert.equal(s.items.length, S.SET_SIZE);
    assert.equal(s.study.length, 5);
    for (const id of s.study) {
      const at = s.items.map((q, i) => (q.term === id ? i : -1)).filter((i) => i >= 0);
      assert.equal(at.length, 2);
      assert.equal(s.items[at[0]].level, 1, '처음은 기억 문제');
      assert.ok(at[1] - at[0] > 1, '같은 개념이 붙지 않는다');
    }
  }
});

test('세트 배합: 설정한 시험형 수와 직접 쓰는 문제 수를 지킨다', () => {
  for (const exam of EXAMS) for (const mix of ['less', 'normal', 'more']) {
    const dict = dicts[exam], [lo, hi] = S.EXAM_SHARE[mix];
    let short = 0, late = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const st = learned(dict, 40);
      st.settings.mix = mix;
      const s = S.startDaily(dict, st, DAY, Q.seeded(seed)), n = s.items.filter((q) => q.ui === 'exam').length, rest = s.items.filter((q) => q.ui !== 'exam');
      assert.equal(s.items.length, 10);
      assert.ok(n <= hi, `${mix} 시험형 ${n}`);
      if (n < lo) short += 1;
      const w = rest.filter((q) => Q.FORMATS[q.format].written).length, [min, max] = S.WRITTEN.normal;
      if (w < Math.min(min, rest.length) || w > max) late += 1;
      const ids = s.items.map((q) => q.qid).filter(Boolean);
      assert.equal(new Set(ids).size, ids.length, '한 세트에 같은 문제가 없다');
      for (let i = 1; i < 10; i++) assert.notEqual(s.items[i].term, s.items[i - 1].term);
    }
    assert.equal(short, 0, `${exam} ${mix} 시험형이 모자란 세트`);
    assert.ok(late <= 2, `${exam} ${mix} 직접 쓰기 수를 벗어난 세트 ${late}/40`);
  }
});

test('다시 맞히기: 틀린 개념은 세 번까지 나오고 두 번째는 다른 시험형 문제다', () => {
  const dict = dicts.dva, st = fresh(), rng = Q.seeded(9), s = S.startDaily(dict, st, DAY, rng), id = s.items[0].term;
  solve(s, dict, st, rng, (q) => q.term !== id, 'unsure');
  const again = s.items.filter((q) => q.kind === 'retry' && q.term === id);
  assert.equal(again.length, S.RETRY_LIMIT);
  assert.equal(again[1].ui, 'exam');
  assert.ok(!s.items.filter((q) => q.kind !== 'retry').some((q) => q.qid === again[1].qid));
  assert.equal(s.items.filter((q) => q.kind === 'retry' && q.term !== id).length, 0);
  assert.equal(st.cards[id].box, 1);
});

test('모의고사용 문제는 모의고사에서 풀기 전까지 다른 곳에 나오지 않는다', () => {
  for (const exam of EXAMS) {
    const dict = dicts[exam];
    for (let seed = 1; seed <= 15; seed++) {
      const st = learned(dict, 80), rng = Q.seeded(seed);
      for (const s of [S.startDaily(dict, st, DAY, rng), S.startExam(dict, st, DAY, rng), S.startDiag(dict, fresh(), DAY, rng)]) {
        for (const q of s.items) if (q.qid) assert.ok(!dict.qs.get(q.qid).m, `${q.qid}가 ${s.kind}에 나왔습니다`);
      }
    }
    const q = dict.questions.find((x) => x.m);
    assert.equal(Q.usable(q, {}), false);
    assert.equal(Q.usable(q, { [q.id]: { d: DAY, n: 1, ok: 1 } }), true);
  }
});

test('진단: 과제마다 두 문제. 확신하고 맞힌 개념만 복습으로 넘긴다', () => {
  for (const exam of EXAMS) {
    const dict = dicts[exam], st = fresh(), rng = Q.seeded(2), s = S.startDiag(dict, st, DAY, rng);
    const units = S.units(dict, st), per = {};
    s.items.forEach((q) => { const c = dict.byId.get(q.term).category; per[c] = (per[c] || 0) + 1; });
    for (const u of units) assert.equal(per[u.id], 2, `${exam} ${u.id}`);
    const weak = units[0].id, all = s.items.length;
    const r = solve(s, dict, st, rng, (q) => dict.byId.get(q.term).category !== weak);
    assert.equal(r.n, all);
    assert.equal(Object.keys(st.cards).length, all - 2);
    assert.ok(Object.values(st.cards).every((c) => c.box === 2 && c.due > DAY));
    assert.ok(!s.items.some((q) => q.kind === 'retry'));
  }
});

test('누적 평가: 배운 개념의 시험형 문제만 낸다', () => {
  const dict = dicts.saa, st = learned(dict, 60), s = S.startExam(dict, st, DAY, Q.seeded(4));
  assert.equal(s.items.length, S.EXAM_SIZE);
  assert.ok(s.items.every((q) => q.ui === 'exam' && st.cards[q.term]));
  assert.equal(S.examStatus(dict, st).ready, false);
  for (let i = 1; i <= 5; i++) st.days[`2026-12-2${i}`] = { sets: 1, n: 10, ok: 8 };
  assert.equal(S.examStatus(dict, st).ready, true);
});

test('골라 풀기: 복습 일정을 앞당기기만 하고 칸은 바꾸지 않는다', () => {
  const dict = dicts.dva, st = learned(dict, 50, 3, '2027-01-20'), rng = Q.seeded(1);
  const list = dict.questions.filter((q) => !q.m && st.cards[q.c[0]]).slice(0, 10), s = S.startDrill(dict, st, DAY, rng, list);
  const hit = new Set(s.items.map((q) => q.term));
  solve(s, dict, st, rng, () => false, 'unsure');
  for (const [id, c] of Object.entries(st.cards)) { assert.equal(c.box, 3); assert.equal(c.due, hit.has(id) ? '2027-01-05' : '2027-01-20'); }
  assert.equal(st.days[DAY].sets, 0);
});

/* ---------- 모의고사 ---------- */

test('모의고사: 65문제, 공식 비중, 새 문제부터', () => {
  assert.deepEqual(M.blueprint(A.manifest.exams.dva), { 1: 20, 2: 17, 3: 14, 4: 14 });
  assert.deepEqual(M.blueprint(A.manifest.exams.saa), { 1: 19, 2: 17, 3: 16, 4: 13 });
  for (const exam of EXAMS) {
    const dict = dicts[exam], st = fresh(), rng = Q.seeded(8), used = new Set();
    for (const round of [1, 2, 3]) {
      const m = M.start(dict, st, D.addDays(DAY, round), rng, 1000), by = {};
      assert.equal(m.items.length, 65);
      assert.equal(m.ends - m.started, 130 * 60000);
      assert.equal(new Set(m.items.map((x) => x.qid)).size, 65);
      for (const x of m.items) { const d = dict.qs.get(x.qid).t[0]; by[d] = (by[d] || 0) + 1; }
      assert.deepEqual(by, M.blueprint(dict.info));
      assert.equal(m.fresh, round < 3 ? 65 : 0, `${exam} ${round}회차 새 문제`);
      if (round < 3) m.items.forEach((x) => { assert.ok(!used.has(x.qid)); used.add(x.qid); });
      M.finish(m, dict, st, 2000);
    }
  }
});

test('모의고사: 고르기, 부분 점수 없음, 답하지 않은 문제, 시간 제한', () => {
  const dict = dicts.dva, st = learned(dict, 125, 3, '2027-02-01'), rng = Q.seeded(8), m = M.start(dict, st, DAY, rng, 0);
  const two = m.items.findIndex((x) => x.need === 2), one = m.items.findIndex((x) => x.need === 1);
  const q2 = dict.qs.get(m.items[two].qid), q1 = dict.qs.get(m.items[one].qid);
  M.choose(m, one, 0); M.choose(m, one, 1);
  assert.deepEqual(m.answers[one], [1]);
  M.choose(m, one, 1);
  assert.deepEqual(m.answers[one], []);
  M.choose(m, one, q1.a[0]);
  const bad = q2.o.findIndex((_, i) => !q2.a.includes(i));
  M.choose(m, two, q2.a[0]); M.choose(m, two, bad); M.choose(m, two, q2.a[1]);
  assert.deepEqual(m.answers[two], [q2.a[0], bad], '정해진 수보다 많이 고를 수 없다');
  const { record } = M.finish(m, dict, st, m.ends + 999999);
  assert.equal(record.ok, 1);
  assert.equal(record.blank, 63);
  assert.equal(record.ms, 130 * 60000);
  assert.equal(st.log.length, 2, '답하지 않은 문제는 기록하지 않는다');
  assert.equal(st.cards[q2.c[0]].due, '2027-01-05');
  assert.equal(st.cards[q2.c[0]].box, 3);
  assert.equal(M.left(m, m.ends + 1), 0);
});

/* ---------- 폐루프 ---------- */

test('폐루프: 정답률이 낮으면 새 개념과 간격을 줄이고 높으면 늘린다', () => {
  const log = (ok) => Array.from({ length: 30 }, (_, i) => ({ k: 'review', g: i < ok ? 3 : 1 }));
  const low = C.decide(log(18), 0.85, 1), high = C.decide(log(30), 0.85, 1), mid = C.decide(log(25), 0.85, 1);
  assert.ok(low.newCap < 3 && low.levelShift === -1 && C.adjustScale(1, low.error) < 1);
  assert.ok(high.newCap > 3 && high.levelShift === 1 && C.adjustScale(1, high.error) > 1);
  assert.equal(C.adjustScale(1, mid.error), 1);
  assert.equal(C.decide(log(9).slice(0, 9), 0.85, 1).ready, false);
});

/* ---------- 저장 ---------- */

test('저장: 세트 중간, 모의고사 중간의 상태가 그대로 돌아온다', () => {
  for (const exam of EXAMS) {
    const dict = dicts[exam], st = learned(dict, 60), rng = Q.seeded(6), db = T.open(memory());
    st.session = S.startDaily(dict, st, DAY, rng);
    for (let i = 0; i < 4; i++) { S.answer(st.session, dict, reply(S.current(st.session), dict, i % 2, rng), { conf: 'unsure', ms: 5000 }); S.commit(st.session, dict, st, rng, 1); }
    st.mock = M.start(dict, st, DAY, rng, 5);
    M.choose(st.mock, 0, 1);
    assert.equal(db.save(exam, st), true);
    const back = db.load(exam);
    assert.equal(back.problem, null);
    assert.deepEqual(back.state, JSON.parse(JSON.stringify(st)));
    assert.ok(S.valid(back.state.session, dict) && M.valid(back.state.mock, dict));
  }
});

test('저장: 두 시험의 기록이 섞이지 않고 내보내기와 가져오기로 함께 옮겨진다', () => {
  const box = memory(), db = T.open(box), a = learned(dicts.dva, 10), b = learned(dicts.saa, 20);
  db.save('dva', a); db.save('saa', b);
  assert.equal(Object.keys(db.load('dva').state.cards).length, 10);
  const file = JSON.parse(JSON.stringify(T.pack({ dva: a, saa: b }, DAY))), back = T.unpack(file);
  assert.deepEqual(back, JSON.parse(JSON.stringify({ dva: a, saa: b })));
  assert.ok([...box.map.keys()].every((k) => k.startsWith('awsq.')));
});

test('저장: 깨진 기록은 따로 남기고, 이상한 값은 그 부분만 버린다', () => {
  const box = memory(), db = T.open(box);
  box.setItem('awsq.dva', '{깨짐');
  const r = db.load('dva');
  assert.ok(r.problem);
  assert.equal(box.getItem('awsq.dva.broken'), '{깨짐');
  const st = learned(dicts.dva, 3);
  const raw = { ...st, log: [{ t: 'sqs-queue', d: DAY, g: 9 }, { t: 'sqs-queue', d: DAY, g: 3, ok: 1, ms: 10 }], session: { kind: 'daily', items: [{}] }, mock: { kind: 'mock' }, cards: { ...st.cards, '<b>': { box: 1 }, x: { box: 99 } }, scale: 'abc', settings: { target: 5 } };
  const n = T.normalize(raw);
  assert.equal(n.log.length, 1);
  assert.equal(n.session, null);
  assert.equal(n.mock, null);
  assert.equal(Object.keys(n.cards).length, 3);
  assert.equal(n.settings.target, 0.95);
  for (const bad of [null, [], {}, { app: '다른 사이트' }, { app: 'aws-cert-quiz', v: 2, exams: {} }, { app: 'aws-cert-quiz', v: 1, exams: {} }]) assert.throws(() => T.unpack(bad));
});

test('저장: 공간이 모자라면 실패를 알리고 앞서 저장한 기록은 남긴다', () => {
  const box = memory(20000), db = T.open(box), st = learned(dicts.dva, 20);
  assert.equal(db.save('dva', st), true);
  const before = box.getItem('awsq.dva');
  st.log = Array.from({ length: 900 }, () => ({ t: 'sqs-queue', d: DAY, g: 3, ok: 1, ms: 1000 }));
  assert.equal(db.save('dva', st), false);
  assert.equal(box.getItem('awsq.dva'), before);
});

test('자료가 바뀌어 사라진 문제가 든 세트는 버린다', () => {
  const dict = dicts.dva, s = S.startDaily(dict, learned(dict, 40), DAY, Q.seeded(3));
  assert.equal(S.valid(s, dict), true);
  const x = s.items.find((q) => q.qid);
  x.qid = 'ld-999';
  assert.equal(S.valid(s, dict), false);
  assert.equal(M.valid({ items: [{ qid: 'ld-999', order: [0, 1] }] }, dict), false);
});

test('보기 섞기: 같은 문제도 정답 자리가 고르게 바뀐다', () => {
  const rng = Q.seeded(11), dict = dicts.saa, q = dict.questions.find((x) => x.a.length === 1 && x.o.length === 4), at = [0, 0, 0, 0];
  for (let i = 0; i < 800; i++) {
    const { order } = Q.buildExam(q, null, rng);
    assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
    at[order.indexOf(q.a[0])] += 1;
  }
  assert.ok(at.every((n) => n > 140 && n < 260), String(at));
});

test('한 세트에서 같은 개념을 두 번 맞혀도 복습 칸은 한 번만 오른다', () => {
  const dict = dicts.dva, rng = Q.seeded(12);
  let twice = 0;
  for (let k = 0; k < 6; k++) {
    const st = learned(dict, 30), s = S.startDaily(dict, st, DAY, rng), n = {};
    s.items.forEach((q) => { n[q.term] = (n[q.term] || 0) + 1; });
    // 두 번 나온 개념이 없으면 같은 개념을 한 번 더 묻게 한다.
    if (!Object.values(n).some((x) => x > 1)) { s.items.splice(1, 0, structuredClone(s.items[0])); n[s.items[0].term] += 1; }
    solve(s, dict, st, rng);
    for (const [id, x] of Object.entries(n)) if (x > 1 && s.base[id]) { twice += 1; assert.equal(st.cards[id].box, s.base[id].box + 1, id); }
  }
  assert.ok(twice > 0);
});

test('저장: 자세한 기록은 정한 수까지만 남긴다', () => {
  const db = T.open(memory()), st = learned(dicts.dva, 3);
  st.log = Array.from({ length: T.LOG_MAX + 25 }, (_, i) => ({ t: 'sqs-queue', d: DAY, g: 3, ok: 1, ms: i }));
  db.save('dva', st);
  assert.equal(st.log.length, T.LOG_MAX);
  assert.equal(db.load('dva').state.log[0].ms, 25);
});

test('저장: 읽지 못한 기록을 따로 남길 공간이 없으면 원문을 돌려준다', () => {
  const text = `{깨짐${'가'.repeat(400)}`, box = memory(700), db = T.open(box);
  box.setItem('awsq.dva', text);
  assert.equal(db.load('dva').lost, text);
  assert.equal(box.getItem('awsq.dva'), text);
});

test('날짜: 새벽에도 이 컴퓨터의 현지 날짜를 쓴다', () => {
  const RealDate = Date;
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [2027, 0, 5, 0, 30])); } };
  const early = D.today();
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [2027, 0, 5, 23, 30])); } };
  const late = D.today();
  globalThis.Date = RealDate;
  assert.deepEqual([early, late], ['2027-01-05', '2027-01-05']);
});

test('학습일의 문제 수에는 다시 맞히기를 세지 않는다', () => {
  const dict = dicts.dva, st = learned(dict, 40), rng = Q.seeded(14), s = S.startDaily(dict, st, DAY, rng);
  const r = solve(s, dict, st, rng, (q) => q.kind === 'retry');
  assert.ok(r.retry.length > 0);
  assert.deepEqual([st.days[DAY].n, st.days[DAY].ok], [r.n, r.ok]);
});

test('자정을 넘긴 세트: 문제를 푼 날마다 학습일로 남는다', () => {
  const dict = dicts.dva, st = learned(dict, 40), rng = Q.seeded(13), s = S.startDaily(dict, st, DAY, rng), next = D.addDays(DAY, 1);
  const one = () => { S.answer(s, dict, reply(S.current(s), dict, true, rng), { conf: 'sure', ms: 9000 }); S.commit(s, dict, st, rng, 1); };
  for (let i = 0; i < 4; i++) one();
  s.date = next;
  while (S.current(s)) one();
  const r = S.finish(s, dict, st);
  assert.deepEqual([st.days[DAY].n, st.days[DAY].sets, st.days[next].sets], [4, 0, 1]);
  assert.equal(st.days[DAY].n + st.days[next].n, r.n);
});

/* ---------- 자료 ---------- */

test('한국어와 영어 자료가 같은 문제, 같은 보기 수를 담는다', () => {
  for (const exam of EXAMS) {
    const en = new Map(bank(exam, 'en').map((q) => [q.id, q]));
    assert.equal(en.size, bank(exam).length);
    for (const q of bank(exam)) {
      assert.equal(en.get(q.id).o.length, q.o.length, q.id);
      assert.ok(q.w.length === q.o.length && q.a.length >= 1 && q.a.length < q.o.length, q.id);
    }
  }
});
