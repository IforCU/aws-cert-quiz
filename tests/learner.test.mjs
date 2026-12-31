// 가상 학습자가 시험마다 120일 동안 공부한다. 멈추거나 치우치거나 저장 공간을 넘기지 않는지 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A, EXAMS, dictOf, memory, reply } from './bank.mjs';

const { questions: Q, session: S, mock: M, store: T, dates: D } = A;

/** 하루에 perDay세트. 오래 안 본 개념일수록 잘 틀리고, 되풀이할수록 오래 기억한다. */
function study(exam, { days, perDay, skill, skip = 0, seed }) {
  const dict = dictOf(exam), rng = Q.seeded(seed), box = memory(), db = T.open(box), memo = {};
  let st = T.fresh(), day = '2027-01-04';
  const out = { sets: 0, short: 0, fewExam: 0, stall: 0, allMet: null, repeat: [], mocks: [], longest: 0, retry: 0 };
  const knows = (id, now) => { const m = memo[id]; return m ? Math.max(0.15, skill + (1 - skill) * Math.exp(-D.diffDays(m.last, now) / (4 * m.n))) : 0.25; };
  const run = (s, now) => {
    for (const id of s.study) memo[id] = { last: now, n: (memo[id]?.n || 0) + 1 };
    st.session = s;
    while (S.current(s)) {
      const q = S.current(s), p = knows(q.term, now), right = rng() < p, x = rng();
      S.answer(s, dict, reply(q, dict, right, rng), { conf: right ? (x < 0.75 ? 'sure' : 'unsure') : x < 0.15 ? 'sure' : x < 0.7 ? 'unsure' : 'guess', ms: 5000 + rng() * 60000 });
      S.commit(s, dict, st, rng, 1);
      memo[q.term] = { last: now, n: (memo[q.term]?.n || 0) + (right ? 1 : 0.3) };
      assert.ok(s.items.length <= 60, '세트가 끝나지 않습니다');
    }
    const r = S.finish(s, dict, st);
    st.session = null;
    return r;
  };
  for (let i = 0; i < days; i++, day = D.addDays(day, 1)) {
    if (rng() < skip) continue;
    for (let k = 0; k < perDay; k++) {
      const s = S.startDaily(dict, st, day, rng);
      assert.ok(s, `${day}에 낼 문제가 없습니다`);
      out.sets += 1;
      if (s.items.length !== S.SET_SIZE) out.short += 1;
      const exams = s.items.filter((q) => q.ui === 'exam');
      if (exams.length < 5) out.fewExam += 1;
      exams.forEach((q) => { if (st.seen[q.qid]) out.repeat.push(D.diffDays(st.seen[q.qid].d, day)); assert.ok(Q.usable(dict.qs.get(q.qid), st.seen)); });
      out.retry += run(s, day).retry.length;
    }
    if (S.examStatus(dict, st).ready) run(S.startExam(dict, st, day, rng), day);
    if (i % 30 === 29) {
      const m = M.start(dict, st, day, rng, i * 1e8);
      m.items.forEach((x, j) => { m.answers[j] = reply({ ui: 'exam', qid: x.qid }, dict, rng() < knows(dict.qs.get(x.qid).c[0], day), rng); });
      out.mocks.push([M.finish(m, dict, st, i * 1e8 + 6e6).record.ok, m.fresh]);
      st.lastMock = m;
    }
    if (out.allMet === null && dict.terms.every((t) => st.cards[t.id] && st.cards[t.id].box > 0)) out.allMet = i + 1;
    // 날마다 저장했다가 다시 읽는다.
    assert.ok(db.save(exam, st));
    const back = db.load(exam);
    assert.equal(back.problem, null);
    assert.equal(Object.keys(back.state.cards).length, Object.keys(st.cards).length);
    assert.equal(back.state.log.length, st.log.length);
    st = back.state;
  }
  out.mastered = dict.terms.filter((t) => S.statusOf(dict, st, t.id) === 'mastered').length / dict.terms.length;
  out.seen = Object.keys(st.seen).length;
  out.bytes = box.size();
  out.log = st.log.length;
  out.exams = st.exams.length;
  return { out, st, dict };
}

for (const exam of EXAMS) {
  test(`${exam}: 꾸준한 학습자(하루 2세트, 120일)`, () => {
    const { out, dict } = study(exam, { days: 120, perDay: 2, skill: 0.55, seed: 11 });
    console.log(exam, '꾸준함', { ...out, repeat: `${out.repeat.length}회, 중간값 ${out.repeat.sort((a, b) => a - b)[out.repeat.length >> 1]}일`, mastered: out.mastered.toFixed(2) });
    assert.equal(out.short, 0, '10문제가 아닌 세트');
    assert.ok(out.fewExam / out.sets < 0.05, `시험형이 5개보다 적은 세트 ${out.fewExam}/${out.sets}`);
    assert.ok(out.allMet && out.allMet <= 75, `모든 개념을 배운 날: ${out.allMet}`);
    assert.ok(out.mastered > 0.5, `숙달 ${out.mastered}`);
    assert.ok(out.exams >= 15);
    assert.deepEqual(out.mocks.map((m) => m[1]).slice(0, 2), [65, 65], '두 회분은 새 문제');
    assert.ok(out.bytes < 1200000, `저장 크기 ${out.bytes}`);
    assert.ok(out.log <= T.LOG_MAX && dict.terms.length > 0);
  });

  test(`${exam}: 띄엄띄엄 하는 약한 학습자(하루 1세트, 40% 결석)`, () => {
    const { out } = study(exam, { days: 120, perDay: 1, skill: 0.25, skip: 0.4, seed: 21 });
    console.log(exam, '띄엄띄엄', { ...out, repeat: out.repeat.length, mastered: out.mastered.toFixed(2) });
    assert.equal(out.short, 0);
    assert.ok(out.seen > 150, '새 문제가 계속 나온다');
  });
}

test('기록 상한까지 차도 두 시험과 백업이 브라우저 한도 안에 든다', () => {
  const box = memory(5000000), db = T.open(box), states = {};
  for (const exam of EXAMS) {
    const { st } = study(exam, { days: 25, perDay: 2, skill: 0.6, seed: 5 });
    const full = [];
    while (full.length < T.LOG_MAX) full.push(...st.log);
    st.log = full.slice(0, T.LOG_MAX);
    states[exam] = st;
    assert.equal(db.save(exam, st), true);
  }
  assert.equal(db.backup(states), true);
  console.log('가득 찬 저장 공간', box.size());
  assert.ok(db.restore().dva.log.length >= 1000);
});
