/*
 * 실전 모의고사. 실제 시험과 같은 65문제, 130분, 공식 영역 비중으로 낸다.
 * 정답은 제출한 뒤에만 보여 주고, 복수 정답은 모두 골라야 맞은 것으로 센다.
 * 실제 시험의 환산 점수 계산식은 공개되지 않아 점수로 바꾸지 않고 정답률만 보여 준다.
 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const Q = AWSQ.questions, S = AWSQ.session, C = AWSQ.control;

  /** 영역 비중대로 문제 수를 나눈다. 소수점은 나머지가 큰 영역부터 올린다. */
  function blueprint(info) {
    const rows = info.domains.map(([id, , weight]) => { const x = info.questions * weight / 100; return { id, n: Math.floor(x), rest: x - Math.floor(x) }; });
    let left = info.questions - rows.reduce((s, r) => s + r.n, 0);
    for (const r of rows.slice().sort((a, b) => b.rest - a.rest || a.id.localeCompare(b.id))) if (left > 0) { r.n += 1; left -= 1; }
    return Object.fromEntries(rows.map((r) => [r.id, r.n]));
  }

  /**
   * 문제를 고르는 순서: 모의고사용으로 떼어 둔 안 푼 문제(1회분, 2회분) → 가장 오래전에 푼 문제 → 안 푼 일반 문제.
   * 일반 문제를 마지막에 두어 매일 푸는 문제가 먼저 바닥나지 않게 한다.
   */
  function start(dict, state, today, rng, now) {
    const need = blueprint(dict.info), items = [];
    for (const domain in need) {
      const rank = (q) => { const s = state.seen[q.id]; return !s && q.m ? `0${q.m}` : s ? `1${s.d}` : '2'; };
      const list = Q.shuffle(rng, dict.questions.filter((q) => !q.off && q.t[0] === domain)).sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
      items.push(...list.slice(0, need[domain]));
    }
    return {
      kind: 'mock', date: today, started: now, ends: now + dict.info.minutes * 60000, pos: 0, fresh: items.filter((q) => !state.seen[q.id]).length,
      items: Q.shuffle(rng, items).map((q) => ({ qid: q.id, order: Q.shuffle(rng, q.o.map((_, i) => i)), need: q.a.length })),
      answers: items.map(() => []), marks: items.map(() => 0),
    };
  }

  const left = (m, now) => Math.max(0, m.ends - now);

  /** 보기를 누른다. 하나만 고르는 문제는 바꾸고, 여러 개를 고르는 문제는 정해진 수까지만 고른다. */
  function choose(m, i, option) {
    const { need } = m.items[i], now = m.answers[i];
    if (need === 1) m.answers[i] = now[0] === option ? [] : [option];
    else if (now.includes(option)) m.answers[i] = now.filter((x) => x !== option);
    else if (now.length < need) m.answers[i] = [...now, option];
    return m.answers[i];
  }

  const right = (q, response) => response.length === q.a.length && q.a.every((i) => response.includes(i));

  /** 채점하고 기록에 남긴다. 틀린 개념은 다음 복습을 내일로 당긴다. */
  function finish(m, dict, state, now) {
    const ms = Math.min(now, m.ends) - m.started;
    const rows = m.items.map((x, i) => ({ q: dict.qs.get(x.qid), order: x.order, response: m.answers[i], mark: m.marks[i] })).filter((r) => r.q);
    const byDomain = {}, byTask = {};
    const add = (map, key, ok) => { const v = (map[key] = map[key] || { n: 0, ok: 0 }); v.n += 1; v.ok += ok ? 1 : 0; };
    for (const r of rows) {
      r.ok = right(r.q, r.response);
      add(byDomain, r.q.t[0], r.ok);
      add(byTask, r.q.t, r.ok);
      if (!r.response.length) continue; // 답하지 않은 문제는 틀린 개념으로 보지 않는다
      const id = r.q.c[0], card = state.cards[id];
      const slip = r.response.find((i) => !r.q.a.includes(i) && r.q.oc && r.q.oc[i] && r.q.oc[i] !== id);
      const dx = r.ok ? null : C.diagnose({ format: 'exam', level: r.q.l, term: id }, { picked: slip === undefined ? undefined : r.q.oc[slip] }, card);
      const entry = { t: id, d: m.date, ts: now, q: 'exam', lv: r.q.l, g: r.ok ? 3 : 1, ok: r.ok ? 1 : 0, c: '', h: 0, ms: Math.round(ms / rows.length), k: 'mock', b: card ? card.box : 0, el: 0, i: r.q.id };
      if (dx) { entry.x = dx.cause; if (dx.with) entry.p = dx.with; S.nudge(state, id, dx, m.date); }
      state.log.push(entry);
    }
    for (const r of rows) S.markSeen(state, r.q.id, r.ok, m.date);
    const ok = rows.filter((r) => r.ok).length, blank = rows.filter((r) => !r.response.length).length;
    const day = (state.days[m.date] = state.days[m.date] || { sets: 0, n: 0, ok: 0 });
    day.n += rows.length - blank;
    day.ok += ok;
    const record = { d: m.date, n: rows.length, ok, ms, blank, fresh: m.fresh, byDomain, byTask };
    state.mocks.push(record);
    return { record, rows };
  }

  const valid = (m, dict) => !m || m.items.every((x) => dict.qs.has(x.qid) && dict.qs.get(x.qid).o.length === x.order.length);

  AWSQ.mock = { blueprint, start, left, choose, finish, valid };
})(globalThis);
