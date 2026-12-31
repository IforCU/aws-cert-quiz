/*
 * 하루 세트 구성과 진행.
 *
 *   오늘의 학습(daily): 새 개념 카드 → 10문제(시험형 + 개념형) → 틀린 개념 다시 맞히기
 *   진단 평가(diag):     과제마다 두 문제. 이미 아는 개념과 약한 과제를 찾는다.
 *   누적 평가(exam):     지금까지 배운 개념에서 시험형 문제 최대 20개. 힌트와 즉시 정답이 없다.
 *   골라 풀기(drill):    문제 은행에서 고른 문제. 복습 일정은 바꾸지 않는다.
 *
 * 65문제 모의고사는 mock.js에 있다.
 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const Q = AWSQ.questions, C = AWSQ.control;

  const SET_SIZE = 10;
  const OPEN_UNITS = 3;
  const PASS_RATE = 0.8;    // 단원(과제) 개념의 80%를 익히면 통과
  const RETRY_LIMIT = 3;    // 다시 맞히기는 개념당 최대 세 번
  const BACKLOG_STOP = 20;  // 밀린 복습이 이만큼이면 새 개념을 쉰다
  const EXAM_EVERY = 5;     // 학습한 날 5일마다 누적 평가
  const EXAM_SIZE = 20;
  const EXAM_MIN = 20;      // 배운 개념이 이보다 적으면 누적 평가를 열지 않는다
  const DIAG_PER_TASK = 2;

  // 한 세트 10문제 가운데 시험형 문제 수
  const EXAM_SHARE = { less: [3, 4], normal: [5, 6], more: [7, 8] };
  // 개념형 문제 가운데 직접 쓰는 문제: 최소, 최대, 긴 서술형 최대
  const WRITTEN = { few: [1, 2, 0], normal: [2, 3, 1], many: [3, 5, 2] };

  const statusOf = (dict, state, id) => AWSQ.scheduler.status(state.cards[id], Q.hasDeep(dict, id));
  const boxOf = (state, id) => (state.cards[id] ? state.cards[id].box : 0);

  /* ---------- 단원(완전 학습) ---------- */

  function units(dict, state) {
    const place = {};
    return dict.tasks.map(([task, name], ti) => {
      const domain = task[0], terms = dict.terms.filter((t) => t.category === task).map((t) => t.id);
      const count = (f) => terms.filter(f).length;
      const known = count((id) => boxOf(state, id) >= 2);
      place[domain] = (place[domain] || 0) + 1;
      return {
        id: task, name, domain, ti, order: place[domain], terms,
        met: count((id) => boxOf(state, id) > 0), known, mastered: count((id) => statusOf(dict, state, id) === 'mastered'),
        passed: known >= Math.ceil(terms.length * PASS_RATE),
      };
    }).filter((u) => u.terms.length);
  }

  /** 지금 새 개념을 꺼낼 단원. 통과하기 전에는 같은 영역의 다음 단원을 열지 않는다. */
  function openUnits(dict, state) {
    const score = (u) => { const r = state.diag && state.diag.byCat[u.id]; return r && r.n ? r.ok / r.n : 0.5; };
    const list = units(dict, state).filter((u) => !u.passed);
    // 배우던 단원을 먼저, 그다음 진단에서 약했던 단원부터. 진단 결과가 없으면 공식 순서를 따른다.
    list.sort((a, b) => (b.met > 0) - (a.met > 0) || score(a) - score(b) || a.order - b.order || a.ti - b.ti);
    const open = [];
    for (const u of list) if (open.length < OPEN_UNITS && !open.some((o) => o.domain === u.domain)) open.push(u);
    // 남은 영역이 적으면 같은 영역의 다음 단원까지 연다.
    for (const u of list) if (open.length < OPEN_UNITS && !open.includes(u)) open.push(u);
    return open;
  }

  function nextNewTerms(dict, state, n) {
    const unseen = (u) => u.terms.filter((id) => boxOf(state, id) === 0);
    // 80%로 통과한 단원에 남은 개념도 빠뜨리지 않는다. 열린 단원과 번갈아 하나씩 꺼낸다.
    const left = units(dict, state).filter((u) => u.passed).flatMap(unseen);
    const queues = [left, ...openUnits(dict, state).map(unseen)];
    const out = [];
    while (out.length < n && queues.some((q) => q.length)) {
      for (const q of queues) if (q.length && out.length < n) out.push(q.shift());
    }
    return out;
  }

  /* ---------- 문제 유형 고르기 ---------- */

  // 개념형의 수준 비중. 칸이 높을수록 깊어진다. 적용(3)은 시험형이 맡으므로 낮게 둔다. [기억, 이해, 적용, 분석]
  const MIX = {
    1: [0.45, 0.45, 0.1, 0],
    2: [0.2, 0.45, 0.15, 0.2],
    3: [0.05, 0.4, 0.2, 0.35],
    4: [0, 0.35, 0.2, 0.45],
    5: [0, 0.35, 0.2, 0.45],
  };
  // 틀린 원인에 맞는 유형을 먼저 낸다.
  const TREAT = {
    confusion: ['classify', 'compareEssay', 'def2term', 'scene'],
    compare: ['classify', 'compareEssay', 'match'],
    retrieval: ['short', 'sceneShort'],
    apply: ['scene', 'case', 'sceneShort'],
    illusion: ['ox', 'term2def', 'reverse'],
    meaning: ['def2term', 'term2def', 'cloze'],
  };

  function levelMix(slot, box, shift) {
    if (slot.stage === 1) return [1, 0, 0, 0];
    if (slot.stage === 2) return [0, 0.7, 0.3, 0];
    const m = MIX[box] || MIX[1];
    if (!shift) return m;
    // 난이도 이동: 절반의 비중을 옆 수준으로 옮긴다.
    const out = m.map((x) => x * 0.5);
    m.forEach((x, i) => { out[Math.min(3, Math.max(0, i + shift))] += x * 0.5; });
    return out;
  }

  function pickFormat(ctx, slot, shift, avoid) {
    const term = ctx.byId.get(slot.id);
    const card = ctx.cards[slot.id];
    const ok = (f) => !avoid.includes(f) && Q.can(f, term, ctx);
    if (card && card.dx && !slot.stage && ctx.rng() < 0.75) {
      const list = (TREAT[card.dx.cause] || []).filter(ok);
      if (list.length) return list[Q.rand(ctx.rng, Math.min(2, list.length))];
    }
    const mix = levelMix(slot, card ? card.box : 0, shift);
    const entries = [];
    for (const f in Q.FORMATS) {
      if (!ok(f)) continue;
      const w = mix[Q.FORMATS[f].level - 1];
      const same = Object.keys(Q.FORMATS).filter((g) => Q.FORMATS[g].level === Q.FORMATS[f].level && ok(g)).length;
      if (w > 0) entries.push([f, (w / same) * (f === 'transfer' ? 2 : 1)]);
    }
    if (entries.length) return Q.weighted(ctx.rng, entries);
    return Object.keys(Q.FORMATS).find(ok) || 'def2term';
  }

  /** 개념형 자리의 유형. 직접 쓰는 문제 수, 방향 균형, 반복을 맞춘 조합을 여러 번 뽑아 가장 나은 것을 쓴다. */
  function assignFormats(ctx, slots, opt) {
    if (!slots.length) return [];
    const [lo, hi, maxLong] = WRITTEN[opt.written] || WRITTEN.normal;
    let best = null;
    for (let tries = 0; tries < 200; tries++) {
      const used = {}, formats = [];
      for (const s of slots) {
        const f = pickFormat(ctx, s, opt.shift, used[s.id] || []);
        (used[s.id] = used[s.id] || []).push(f);
        formats.push(f);
      }
      const F = formats.map((f) => Q.FORMATS[f]);
      const written = F.filter((f) => f.written).length;
      const long = F.filter((f) => f.long).length;
      const name = F.filter((f) => f.dir === 'name').length;
      const counts = {};
      formats.forEach((f) => { counts[f] = (counts[f] || 0) + 1; });
      const penalty = 3 * Math.max(0, Math.min(lo, slots.length) - written) + 3 * Math.max(0, written - hi) + 4 * Math.max(0, long - maxLong)
        + 2 * Math.max(0, Math.floor(slots.length / 3) - Math.min(name, slots.length - name))
        + Object.values(counts).reduce((s, n) => s + Math.max(0, n - 1), 0) * 0.5;
      if (!best || penalty < best.penalty) best = { penalty, formats };
      if (penalty === 0) break;
    }
    return best.formats;
  }

  /** 시험형으로 낼 자리를 고르고 문제를 붙인다. 방금 뜻을 확인한 개념, 적용에서 틀린 개념, 칸이 높은 개념을 먼저 쓴다. */
  function assignExam(ctx, slots, target, used) {
    const picked = new Map(), taken = new Set();
    const want = (s) => { const card = ctx.cards[s.id]; return (s.stage === 2 ? 3 : 0) + (card && card.dx && card.dx.cause === 'apply' ? 2 : 0) + Math.min(3, card ? card.box : 0) * 0.5 + ctx.rng() * 1.5; };
    const order = slots.map((s, i) => ({ s, i, w: want(s) })).filter((x) => x.s.stage !== 1).sort((a, b) => b.w - a.w);
    for (const pass of [0, 1]) for (const { s, i } of order) {
      if (picked.size >= target || picked.has(i) || (pass === 0 && taken.has(s.id))) continue;
      const q = Q.pickQuestion(ctx, s.id, used);
      if (!q) continue;
      used.add(q.id);
      taken.add(s.id);
      picked.set(i, q);
    }
    return picked;
  }

  /** 교차 학습: 같은 과제와 같은 개념이 붙지 않게 섞는다. 무작위로 놓고 자리를 바꿔 가며 다듬는다. */
  function arrange(ctx, slots) {
    const cat = (s) => ctx.byId.get(s.id).category;
    const cost = (list) => {
      let p = 0;
      for (let i = 0; i < list.length; i++) {
        if (i && cat(list[i]) === cat(list[i - 1])) p += 1;
        for (let j = i + 1; j < list.length; j++) {
          if (list[j].id !== list[i].id) continue;
          if (j - i === 1) p += 20;
          else if (j - i === 2) p += 4;
          if ((list[i].stage || 0) > (list[j].stage || 0)) p += 20;
        }
      }
      return p;
    };
    let best = null;
    for (let start = 0; start < 6; start++) {
      const list = Q.shuffle(ctx.rng, slots);
      let p = cost(list);
      for (let k = 0; k < 250 && p > 0; k++) {
        const i = Q.rand(ctx.rng, list.length), j = Q.rand(ctx.rng, list.length);
        [list[i], list[j]] = [list[j], list[i]];
        const next = cost(list);
        if (next <= p) p = next;
        else [list[i], list[j]] = [list[j], list[i]];
      }
      if (!best || p < best.p) best = { p, list };
      if (p === 0) break;
    }
    return best.list;
  }

  const context = (dict, state, rng) => ({ ...dict, cards: state.cards, seen: state.seen, rng });
  const make = (ctx, slot, format) => {
    const dx = (ctx.cards[slot.id] || {}).dx;
    return { ...Q.build(format, ctx.byId.get(slot.id), ctx, dx && dx.with), kind: slot.kind };
  };

  function snapshot(state, ids) {
    const base = {};
    for (const id of ids) base[id] = state.cards[id] ? { ...state.cards[id] } : null;
    return base;
  }
  const session = (kind, today, state, items, more) => ({
    kind, date: today, study: [], studied: 0, items, answers: [], pos: 0, base: snapshot(state, items.map((q) => q.term)), scale: 1, ...more,
  });

  /* ---------- 오늘의 학습 ---------- */

  function dueTerms(dict, state, today) {
    const weak = new Map(C.weakList(state).map((w) => [w.id, w.score]));
    return dict.terms.map((t) => [t.id, state.cards[t.id]])
      .filter(([, c]) => c && c.box > 0 && c.due <= today)
      .map(([id, c]) => ({ id, late: AWSQ.dates.diffDays(c.due, today) / AWSQ.scheduler.INTERVALS[c.box], weak: weak.get(id) || 0 }))
      .sort((a, b) => (b.late + b.weak * 0.3) - (a.late + a.weak * 0.3))
      .map((x) => x.id);
  }

  function plan(dict, state, today) {
    const ctl = C.decide(state.log, state.settings.target, state.scale);
    const due = dueTerms(dict, state, today);
    // 복습이 한 세트를 채우더라도 여유가 있으면 새 개념을 하나는 넣어 진도가 멈추지 않게 한다.
    const wanted = due.length >= BACKLOG_STOP ? 0 : Math.max(1, Math.floor((SET_SIZE - due.length) / 2));
    const fresh = nextNewTerms(dict, state, Math.min(ctl.newCap, wanted));
    const slots = fresh.flatMap((id) => [{ id, kind: 'new', stage: 1 }, { id, kind: 'new', stage: 2 }]);
    const room = () => SET_SIZE - slots.length;
    due.slice(0, room()).forEach((id) => slots.push({ id, kind: 'review' }));

    // 남는 자리는 취약한 개념, 그다음 곧 복습할 개념으로 채운다. 미리 푸는 문제라 일정은 바뀌지 않는다.
    const has = (id) => slots.some((s) => s.id === id);
    const usable = (id) => dict.byId.has(id) && !!dict.byId.get(id).category && !has(id);
    const weak = C.weakList(state).map((w) => w.id).filter(usable).slice(0, Math.min(room(), ctl.weakSlots));
    weak.forEach((id) => slots.push({ id, kind: 'weak' }));
    if (room() > 0) {
      Object.entries(state.cards).filter(([id, c]) => c.box > 0 && usable(id))
        .sort((a, b) => (a[1].last === today) - (b[1].last === today) || (a[1].due < b[1].due ? -1 : 1))
        .slice(0, room()).forEach(([id]) => slots.push({ id, kind: 'early' }));
    }
    // 배운 개념이 아직 적으면 같은 개념을 다른 문제로 한 번 더 묻는다.
    for (const s of slots.slice()) if (room() > 0 && s.stage !== 1) slots.push({ id: s.id, kind: s.kind });
    return { ctl, due: due.length, fresh, slots };
  }

  function startDaily(dict, state, today, rng) {
    const p = plan(dict, state, today);
    if (!p.slots.length) return null;
    const ctx = context(dict, state, rng);
    const slots = arrange(ctx, p.slots);
    const [lo, hi] = EXAM_SHARE[state.settings.mix] || EXAM_SHARE.normal;
    const exam = assignExam(ctx, slots, lo + Q.rand(rng, hi - lo + 1), new Set());
    const rest = slots.map((_, i) => i).filter((i) => !exam.has(i));
    const formats = assignFormats(ctx, rest.map((i) => slots[i]), { shift: p.ctl.levelShift, written: state.settings.written });
    const items = slots.map((s, i) => (exam.has(i) ? { ...Q.buildExam(exam.get(i), s.id, rng), kind: s.kind } : make(ctx, s, formats[rest.indexOf(i)])));
    return session('daily', today, state, items, { study: p.fresh, ctl: p.ctl, scale: p.ctl.scale });
  }

  /* ---------- 진단 평가 ---------- */

  /** 과제마다 개념형 하나와 시험형 하나. 아직 배우지 않은 개념에서만 낸다. */
  function startDiag(dict, state, today, rng) {
    const ctx = context(dict, state, rng), used = new Set(), slots = [];
    for (const u of units(dict, state)) {
      const free = Q.shuffle(rng, u.terms.filter((id) => boxOf(state, id) === 0));
      const withExam = free.find((id) => Q.pickQuestion(ctx, id, used));
      if (withExam) { const q = Q.pickQuestion(ctx, withExam, used); used.add(q.id); slots.push({ id: withExam, kind: 'diag', q }); }
      free.filter((id) => id !== withExam).slice(0, DIAG_PER_TASK - (withExam ? 1 : 0))
        .forEach((id, i) => slots.push({ id, kind: 'diag', format: (u.ti + i) % 2 ? 'scene' : 'def2term' }));
    }
    if (!slots.length) return null;
    const items = arrange(ctx, slots).map((s) => (s.q ? { ...Q.buildExam(s.q, s.id, rng), kind: 'diag' } : make(ctx, s, s.format)));
    return session('diag', today, state, items);
  }

  /* ---------- 누적 평가 ---------- */

  function examStatus(dict, state) {
    const learned = dict.terms.filter((t) => boxOf(state, t.id) > 0);
    const last = state.exams.length ? state.exams[state.exams.length - 1].d : '';
    const days = Object.keys(state.days).filter((d) => d > last && state.days[d].sets > 0).length;
    const enough = learned.length >= EXAM_MIN;
    return { learned: learned.length, days, left: Math.max(0, EXAM_EVERY - days), ready: days >= EXAM_EVERY && enough, enough };
  }

  function startExam(dict, state, today, rng) {
    const ctx = context(dict, state, rng), groups = new Map(), used = new Set();
    for (const t of Q.shuffle(rng, dict.terms)) {
      if (boxOf(state, t.id) === 0) continue;
      if (!groups.has(t.category)) groups.set(t.category, []);
      groups.get(t.category).push(t.id);
    }
    // 과제마다 고르게, 오래 안 본 개념부터 뽑는다.
    const last = (id) => state.cards[id].last || '';
    for (const g of groups.values()) g.sort((a, b) => (last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : 0));
    const slots = [];
    while (slots.length < EXAM_SIZE && [...groups.values()].some((g) => g.length)) {
      for (const g of groups.values()) {
        if (!g.length || slots.length >= EXAM_SIZE) continue;
        const id = g.shift(), q = Q.pickQuestion(ctx, id, used);
        if (q) { used.add(q.id); slots.push({ id, q }); }
      }
    }
    if (!slots.length) return null;
    return session('exam', today, state, arrange(ctx, slots).map((s) => ({ ...Q.buildExam(s.q, s.id, rng), kind: 'exam' })), { scale: state.scale || 1 });
  }

  /* ---------- 골라 풀기 ---------- */

  function startDrill(dict, state, today, rng, list) {
    if (!list.length) return null;
    const items = list.map((q) => ({ ...Q.buildExam(q, q.c.find((id) => dict.byId.get(id) && dict.byId.get(id).category) || q.c[0], rng), kind: 'drill' }));
    return session('drill', today, state, items);
  }

  /* ---------- 진행 ---------- */

  const current = (s) => s.items[s.pos] || null;
  const point = (result) => (result === 'correct' ? 1 : result === 'partial' ? 0.5 : 0);

  /** 답을 채점해 세션에 담는다. 기록에는 commit에서 남긴다. */
  function answer(s, dict, response, meta) {
    const q = current(s);
    const r = Q.check(q, meta.conf === 'skip' ? null : response, dict);
    const a = { ...meta, response: response === undefined ? null : response, ...r };
    a.grade = Q.grade(q, a);
    s.answers[s.pos] = a;
    return a;
  }

  /** 서술형 자기 채점, 단답 '정답으로 인정' */
  function regrade(s, result) {
    const q = current(s), a = s.answers[s.pos];
    a.result = result;
    a.judged = true;
    if (result !== 'wrong') a.picked = undefined;
    a.grade = Q.grade(q, a);
    return a;
  }

  /** 시험형 문제를 푼 날과 결과를 남긴다. 다음에는 안 푼 문제, 오래전에 푼 문제부터 낸다. */
  function markSeen(state, qid, ok, today) {
    const old = state.seen[qid];
    state.seen[qid] = { d: today, n: (old ? old.n : 0) + 1, ok: ok ? 1 : 0 };
  }

  /** 정해진 복습이 아닌 곳에서 틀린 개념은 칸을 그대로 두고 복습만 내일로 당긴다. */
  function nudge(state, id, dx, today) {
    const card = state.cards[id];
    if (!card || card.box === 0) return;
    const tomorrow = AWSQ.dates.addDays(today, 1);
    if (card.due > tomorrow) card.due = tomorrow;
    card.dx = dx;
  }

  const RETRY_FORMATS = ['short', 'def2term', 'cloze', 'term2def', 'ox', 'scene'];

  function queueRetry(s, dict, state, rng, q) {
    const ctx = context(dict, state, rng);
    const asked = s.items.filter((x) => x.term === q.term);
    const tried = asked.filter((x) => x.kind === 'retry').length;
    if (tried >= RETRY_LIMIT) return false;
    // 아직 풀지 않은 다시 맞히기 문제가 있으면 겹쳐 넣지 않는다.
    if (s.items.some((x, i) => i > s.pos && x.kind === 'retry' && x.term === q.term)) return false;
    // 뜻부터 다시 확인하고(개념형), 두 번째는 다른 시험형 문제로 적용까지 본다.
    if (tried === 1) {
      const other = Q.pickQuestion(ctx, q.term, new Set(s.items.map((x) => x.qid).filter(Boolean)));
      if (other) { s.items.push({ ...Q.buildExam(other, q.term, rng), kind: 'retry' }); return true; }
    }
    const term = dict.byId.get(q.term);
    const fits = RETRY_FORMATS.filter((f) => Q.can(f, term, ctx));
    const unused = fits.filter((f) => !asked.some((x) => x.format === f));
    const format = (unused.length ? unused : fits)[0] || 'def2term';
    s.items.push({ ...Q.build(format, term, ctx, s.answers[s.pos].picked), kind: 'retry' });
    return true;
  }

  const dayOf = (state, d) => (state.days[d] = state.days[d] || { sets: 0, n: 0, ok: 0 });

  /** 현재 문제를 확정한다. 기록을 남기고 복습 일정을 다시 계산한 뒤 다음 문제로 넘어간다. */
  function commit(s, dict, state, rng, now) {
    const q = current(s), a = s.answers[s.pos];
    const today = s.date;
    const base = s.base[q.term];
    const dx = a.grade === 1 ? C.diagnose(q, a, base) : null;
    if (dx) a.dx = dx;

    const entry = {
      t: q.term, d: today, ts: now, q: q.format, lv: q.level, g: a.grade, ok: point(a.result),
      c: a.conf, h: a.hint ? 1 : 0, ms: a.ms, k: q.kind, b: base ? base.box : 0, el: base && base.last ? AWSQ.dates.diffDays(base.last, today) : 0,
    };
    if (q.qid) { entry.i = q.qid; markSeen(state, q.qid, a.result === 'correct', today); }
    if (dx) entry.x = dx.cause;
    if (a.picked) entry.p = a.picked;
    state.log.push(entry);
    if (q.kind !== 'retry') { const day = dayOf(state, today); day.n += 1; day.ok += point(a.result); }

    if (q.kind === 'diag') {
      if (a.result === 'correct' && a.conf === 'sure' && boxOf(state, q.term) === 0) {
        const placed = Object.values(state.cards).filter((c) => c.first === today && c.box === 2).length;
        state.cards[q.term] = AWSQ.scheduler.place(today, placed);
      }
    } else if (q.kind === 'drill') {
      if (dx) nudge(state, q.term, dx, today);
    } else if (q.kind !== 'retry') {
      const mine = s.items.map((x, i) => ({ x, a: s.answers[i] }))
        .filter(({ x, a: y }, i) => i <= s.pos && y && x.term === q.term && x.kind !== 'retry');
      const worst = Math.min(...mine.map((m) => m.a.grade));
      const levels = mine.filter((m) => m.a.grade >= 2 && m.a.result === 'correct').map((m) => m.x.level);
      const card = AWSQ.scheduler.next(base || AWSQ.scheduler.newCard(), worst, today, { scale: s.scale, levels });
      const lastDx = mine.map((m) => m.a.dx).filter(Boolean).pop();
      if (lastDx) card.dx = lastDx;
      else if (worst >= 3) delete card.dx;
      state.cards[q.term] = card;
    }

    a.done = true;
    if (s.kind === 'daily' && (a.grade === 1 || a.conf === 'guess')) a.again = queueRetry(s, dict, state, rng, q);
    s.pos += 1;
    return entry;
  }

  const summaryOf = (s) => {
    const rows = s.items.map((q, i) => ({ q, a: s.answers[i] })).filter((r) => r.a);
    const main = rows.filter((r) => r.q.kind !== 'retry');
    const retry = rows.filter((r) => r.q.kind === 'retry');
    const ids = [...new Set(retry.map((r) => r.q.term))];
    const by = (list, key) => {
      const out = {};
      for (const r of list) { const k = key(r); if (!k) continue; out[k] = out[k] || { n: 0, ok: 0 }; out[k].n += 1; out[k].ok += point(r.a.result); }
      return out;
    };
    return {
      rows, main, retry, n: main.length, ok: main.reduce((x, r) => x + point(r.a.result), 0),
      ms: main.reduce((x, r) => x + (r.a.ms || 0), 0), hints: main.filter((r) => r.a.hint).length,
      sureWrong: main.filter((r) => r.a.conf === 'sure' && r.a.result === 'wrong').length,
      recovered: ids.filter((id) => retry.some((r) => r.q.term === id && r.a.result === 'correct')).length, retried: ids.length,
      byLevel: by(main, (r) => r.q.level), by,
    };
  };

  /** 세트를 마무리한다. 학습일, 누적 평가 이력, 폐루프 조절값을 저장한다. */
  function finish(s, dict, state) {
    const r = summaryOf(s);
    const byCat = r.by(r.main, ({ q }) => (q.qid && dict.qs.has(q.qid) ? dict.qs.get(q.qid).t : (dict.byId.get(q.term) || {}).category));
    const day = dayOf(state, s.date);
    if (s.kind === 'daily') day.sets += 1;
    if (s.kind === 'diag') state.diag = { d: s.date, n: r.n, ok: r.ok, byCat };
    if (s.kind === 'exam') state.exams.push({ d: s.date, n: r.n, ok: r.ok, byCat, byLevel: r.byLevel });
    if (s.kind === 'daily' || s.kind === 'exam') {
      const ctl = C.decide(state.log, state.settings.target, state.scale);
      if (ctl.ready) state.scale = C.adjustScale(ctl.scale, ctl.error);
    }
    return { ...r, byCat };
  }

  /** 저장해 둔 세트가 지금 자료로도 열리는지. 자료가 갱신되어 문제나 개념이 사라졌으면 false */
  const valid = (s, dict) => !s || (s.study.every((id) => dict.byId.has(id)) && s.items.every((q) => dict.byId.has(q.term)
    && (!q.qid || (dict.qs.has(q.qid) && dict.qs.get(q.qid).o.length === q.order.length))));

  AWSQ.session = {
    units, openUnits, nextNewTerms, statusOf, plan, startDaily, startDiag, startExam, startDrill, examStatus, current, answer, regrade, commit, finish, summaryOf,
    dueTerms, markSeen, nudge, valid, point, SET_SIZE, OPEN_UNITS, PASS_RATE, EXAM_EVERY, EXAM_MIN, EXAM_SIZE, RETRY_LIMIT, EXAM_SHARE, WRITTEN,
  };
})(globalThis);
