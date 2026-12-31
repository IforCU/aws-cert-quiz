/*
 * 문제 만들기와 채점.
 *
 * 개념형: 개념 글에서 만들어 내는 문제. 시험형: 문제 은행에서 고르는 문제.
 * 문제는 저장했다가 이어 풀 수 있도록 함수 없는 순수 객체로 만든다. 시험형은 본문 대신
 * 문제 번호와 보기 순서만 담아, 저장 공간을 아끼고 언어를 바꿔도 같은 자리에 보이게 한다.
 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const T = AWSQ.text;

  // level: 블룸 수준(1 기억, 2 이해, 3 적용, 4 분석). 시험형은 문제마다 3이나 4가 정해져 있다.
  // dir: name = 설명을 보고 어떤 개념인지 말하기, explain = 개념을 보고 뜻을 이해하기
  // written: 직접 쓰는 문제, long: 문장으로 쓰는 문제
  const FORMATS = {
    def2term:     { level: 1, dir: 'name',    ui: 'choice',   label: '설명 보고 개념 고르기' },
    term2def:     { level: 1, dir: 'explain', ui: 'choice',   label: '개념 보고 뜻 고르기' },
    cloze:        { level: 1, dir: 'explain', ui: 'text',     label: '빈칸 채우기', written: true },
    short:        { level: 1, dir: 'name',    ui: 'text',     label: '개념 이름 쓰기', written: true },
    ox:           { level: 2, dir: 'explain', ui: 'ox',       label: 'O/X' },
    reverse:      { level: 2, dir: 'explain', ui: 'essay',    label: '뜻을 한 문장으로', written: true, long: true },
    explain:      { level: 2, dir: 'explain', ui: 'essay',    label: '내 말로 설명하기', written: true, long: true },
    scene:        { level: 3, dir: 'name',    ui: 'choice',   label: '상황 보고 개념 고르기' },
    sceneShort:   { level: 3, dir: 'name',    ui: 'text',     label: '상황 보고 개념 쓰기', written: true },
    case:         { level: 3, dir: 'explain', ui: 'essay',    label: '사례 분석', written: true, long: true },
    transfer:     { level: 3, dir: 'name',    ui: 'choice',   label: '새로운 상황에 적용' },
    classify:     { level: 4, dir: 'explain', ui: 'classify', label: '비슷한 개념 구분' },
    compareEssay: { level: 4, dir: 'explain', ui: 'essay',    label: '차이 설명하기', written: true, long: true },
    match:        { level: 4, dir: 'name',    ui: 'match',    label: '관계 연결하기' },
    exam:         { level: 3, dir: 'explain', ui: 'exam',     label: '시험형 문제' },
  };
  const LEVELS = { 1: '기억', 2: '이해', 3: '적용', 4: '분석' };

  /* ---------- 무작위 ---------- */

  const rand = (rng, n) => Math.floor(rng() * n);
  function shuffle(rng, list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rand(rng, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function weighted(rng, entries) { // [[값, 가중치]]
    const sum = entries.reduce((s, e) => s + e[1], 0);
    let x = rng() * sum;
    for (const [v, w] of entries) { x -= w; if (x < 0) return v; }
    return entries[entries.length - 1][0];
  }
  // 테스트에서 같은 결과를 얻기 위한 시드 난수
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 색인 ---------- */

  /**
   * 시험 하나의 학습 자료. terms는 그 시험에서 배우는 개념이고, byId에는 모든 개념이 있어
   * 다른 시험의 개념도 오답 보기나 관련 개념으로 쓸 수 있다.
   */
  function index(data, exam) {
    const all = data.concepts.map((c) => ({ ...c, category: (c.tasks || {})[exam] || null }));
    const byId = new Map(all.map((t) => [t.id, t]));
    const cmp = new Map(), rel = new Map(), pool = new Map();
    const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    for (const c of data.comparisons || []) new Set(c.terms).forEach((id) => push(cmp, id, c));
    for (const r of data.relations || []) r.pairs.forEach((p) => push(rel, p.term, r));
    const names = new Map();
    for (const t of all) for (const a of T.aliasesOf(t)) if (!names.has(T.norm(a))) names.set(T.norm(a), t.id);
    const questions = data.questions || [];
    for (const q of questions) if (!q.off) q.c.forEach((id) => push(pool, id, q));
    return {
      exam, tasks: (data.exams && data.exams[exam] && data.exams[exam].tasks) || [], info: data.exams && data.exams[exam],
      all, terms: all.filter((t) => t.category), byId, cmp, rel, names, pool, questions, qs: new Map(questions.map((q) => [q.id, q])),
    };
  }

  /** 적용·분석 문제를 낼 수 있는 개념인지. 시험마다 문제 은행이 다르므로 시험별로 계산한다. */
  const hasDeep = (dict, id) => { const t = dict.byId.get(id); return !!(t && t.example) || dict.cmp.has(id) || dict.rel.has(id) || dict.pool.has(id); };

  const excluded = (a, b) => (a.exclude || []).includes(b.id) || (b.exclude || []).includes(a.id);
  const fullDef = (t) => [t.definition, t.detail].filter(Boolean).join(' ');
  // 이름을 묻거나 뜻을 고르는 문제에 보이는 설명. 뜻풀이에 이름의 일부가 남아 답이 드러나는 개념은 clue를 따로 둔다.
  const clueText = (t) => t.clue || T.maskTerm(fullDef(t), t);
  const clueLine = (t) => (t.clue ? t.clue.match(/^.*?\.(?=\s|$)/)[0] : T.maskTerm(t.definition, t));
  const clozeRe = (t) => new RegExp(t.cloze.slice().sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');

  // 오답 보기. 적어 둔 헷갈리는 개념을 먼저 쓰고, 모자라면 같은 묶음에서 채운다.
  function distractors(ctx, term, n, must) {
    const ok = (id) => id !== term.id && ctx.byId.has(id) && !excluded(term, ctx.byId.get(id));
    const out = must && ok(must) ? [must] : [];
    const add = (ids) => { for (const id of ids) if (out.length < n && ok(id) && !out.includes(id)) out.push(id); };
    add(shuffle(ctx.rng, term.distractors || []));
    if (out.length < n) add(shuffle(ctx.rng, ctx.terms.filter((t) => t.group === term.group).map((t) => t.id)));
    if (out.length < n) add(shuffle(ctx.rng, ctx.terms.map((t) => t.id)));
    return out.map((id) => ctx.byId.get(id));
  }

  const seen = (ctx, id) => !!(ctx.cards[id] && ctx.cards[id].box > 0);
  const boxOf = (ctx, id) => (ctx.cards[id] ? ctx.cards[id].box : 0);

  // 아직 안 배운 개념과 비교하게 하지 않는다. 충분히 익힌 개념이라면 예외로 둔다.
  function comparisonsFor(ctx, term, withId) {
    const all = (ctx.cmp.get(term.id) || []).filter((c) => c.terms.every((id) => ctx.byId.has(id)));
    const pair = withId ? all.filter((c) => c.terms.includes(withId)) : [];
    if (pair.length) return pair;
    return all.filter((c) => boxOf(ctx, term.id) >= 3 || c.terms.every((id) => id === term.id || seen(ctx, id)));
  }
  const relationsFor = (ctx, term) => (ctx.rel.get(term.id) || []).filter((r) =>
    boxOf(ctx, term.id) >= 3 || r.pairs.filter((p) => seen(ctx, p.term)).length >= 2);

  function can(format, term, ctx) {
    switch (format) {
      case 'def2term': case 'term2def': return ctx.terms.length >= 4;
      case 'short': return term.typing !== false;
      case 'cloze': {
        if (!(term.cloze && term.cloze.length)) return false;
        return clozeRe(term).test(fullDef(term)) && !clozeRe(term).test(term.term);
      }
      case 'ox': return !!(term.ox && (term.ox.true || term.ox.false));
      case 'reverse': case 'explain': return true;
      case 'scene': case 'case': return !!term.example;
      case 'sceneShort': return !!term.example && term.typing !== false;
      case 'transfer': return !!term.transfer && boxOf(ctx, term.id) >= 3;
      case 'classify': case 'compareEssay': return comparisonsFor(ctx, term).length > 0;
      case 'match': return relationsFor(ctx, term).length > 0;
      default: return false; // 시험형은 pickQuestion으로 따로 고른다
    }
  }

  /* ---------- 시험형 문제 고르기 ---------- */

  /** 모의고사용으로 떼어 둔 문제는 모의고사에서 한 번 풀기 전까지 다른 곳에 내지 않는다. */
  const usable = (q, seenMap) => !q.off && (!q.m || !!seenMap[q.id]);

  /** 안 풀어 본 문제를 먼저, 다 풀었으면 가장 오래전에 푼 문제부터. 그 개념이 중심인 문제를 앞에 둔다. */
  function pickQuestion(ctx, id, used) {
    const list = (ctx.pool.get(id) || []).filter((q) => usable(q, ctx.seen) && !used.has(q.id));
    if (!list.length) return null;
    const rank = (q) => { const s = ctx.seen[q.id]; return s ? s.d : ''; };
    return shuffle(ctx.rng, list).sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : (b.c[0] === id) - (a.c[0] === id)))[0];
  }

  /* ---------- 유형별 문제 ---------- */

  function choice(ctx, term, must, toText) {
    const list = shuffle(ctx.rng, [term, ...distractors(ctx, term, 3, must)]);
    return { options: list.map((t) => ({ term: t.id, text: toText(t) })), answer: list.findIndex((t) => t.id === term.id) };
  }
  const nameChoice = (ctx, term, must) => choice(ctx, term, must, (t) => t.term);
  const pick = (ctx, list) => list[rand(ctx.rng, list.length)];
  // 첫 문장만 묻는 문제에서는 그 문장에 나오는 핵심어만 점검한다.
  const inText = (text, keywords) => {
    const hits = T.checkKeywords(text, keywords).hits;
    const list = (keywords || []).filter((_, i) => hits[i]);
    return list.length ? list : keywords || [];
  };
  const nameHint = (term) => T.letterHint(term.answers && term.answers.length === 1 ? term.answers[0][0] : term.term);

  const BUILD = {
    def2term: (ctx, t, must) => ({ prompt: '다음 설명에 맞는 개념을 고르세요.', body: clueText(t), ...nameChoice(ctx, t, must) }),
    term2def: (ctx, t, must) => ({ prompt: `‘${t.term}’의 뜻으로 알맞은 것을 고르세요.`, ...choice(ctx, t, must, clueLine) }),
    cloze: (ctx, t) => ({
      prompt: `‘${t.term}’의 뜻입니다. 빈칸에 들어갈 말을 쓰세요.`,
      body: (clozeRe(t).test(t.definition) ? t.definition : fullDef(t)).replace(clozeRe(t), '____').replace(/____\(____\)/g, '____'), groups: [t.cloze], shown: t.cloze[0], hint: T.letterHint(t.cloze[0]),
    }),
    short: (ctx, t) => ({ prompt: '다음 설명에 맞는 개념의 이름을 쓰세요.', body: clueText(t), groups: t.answers, shown: t.term, hint: nameHint(t) }),
    ox: (ctx, t) => {
      const both = t.ox.true && t.ox.false;
      const yes = both ? ctx.rng() < 0.5 : !!t.ox.true;
      return { prompt: '맞는 설명이면 O, 틀린 설명이면 X를 고르세요.', body: yes ? t.ox.true : t.ox.false, answer: yes, hint: T.maskTerm(t.definition, t) };
    },
    reverse: (ctx, t) => ({ prompt: `‘${t.term}’의 뜻을 한 문장으로 쓰세요.`, keywords: inText(t.definition, t.keywords), model: t.definition }),
    explain: (ctx, t) => ({
      prompt: `‘${t.term}’${T.josa(t.term, '을', '를')} 처음 듣는 동료에게 설명해 보세요. 무엇이고 언제 쓰는지 담아 주세요.`,
      keywords: t.keywords || [], model: fullDef(t),
    }),
    scene: (ctx, t, must) => ({ prompt: '이 상황에 가장 알맞은 개념을 고르세요.', body: T.maskTerm(t.example, t), ...nameChoice(ctx, t, must) }),
    sceneShort: (ctx, t) => ({ prompt: '이 상황에 가장 알맞은 개념의 이름을 쓰세요.', body: T.maskTerm(t.example, t), groups: t.answers, shown: t.term, hint: nameHint(t) }),
    case: (ctx, t) => ({
      prompt: `이 상황이 ‘${t.term}’${T.josa(t.term, '과', '와')} 어떻게 이어지는지 설명하세요.`, body: t.example, keywords: t.keywords || [], model: fullDef(t),
    }),
    transfer: (ctx, t, must) => ({ prompt: '처음 보는 상황입니다. 가장 알맞은 개념을 고르세요.', body: T.maskTerm(t.transfer, t), ...nameChoice(ctx, t, must) }),
    classify: (ctx, t, must) => {
      const c = pick(ctx, comparisonsFor(ctx, t, must));
      let sides = c.rows.map(() => ctx.rng() < 0.5);
      if (c.rows.length > 1 && sides.every((s) => s === sides[0])) { const k = rand(ctx.rng, sides.length); sides = sides.map((s, i) => (i === k ? !s : s)); }
      return {
        prompt: `‘${c.a}’${T.josa(c.a, '과', '와')} ‘${c.b}’ 중 어느 쪽 설명인지 고르세요.`, comparison: c.id, sides: [c.a, c.b],
        rows: c.rows.map((r, i) => ({ label: r[0], text: sides[i] ? r[1] : r[2], answer: sides[i] ? 0 : 1 })),
      };
    },
    compareEssay: (ctx, t, must) => {
      const c = pick(ctx, comparisonsFor(ctx, t, must));
      return { prompt: `‘${c.a}’${T.josa(c.a, '과', '와')} ‘${c.b}’의 차이를 설명하세요.`, comparison: c.id, keywords: c.keywords, model: c.answer };
    },
    match: (ctx, t) => {
      const r = pick(ctx, relationsFor(ctx, t));
      const left = shuffle(ctx.rng, r.pairs);
      const right = shuffle(ctx.rng, r.pairs.map((p) => p.right));
      return {
        prompt: `${r.title}.`, relation: r.id, heads: [r.left, r.right], right,
        left: left.map((p) => ({ text: p.left, term: p.term, answer: right.indexOf(p.right) })),
      };
    },
  };

  /** must: 보기나 비교 대상에 꼭 넣을 개념(이전에 헷갈린 개념) */
  function build(format, term, ctx, must) {
    const f = FORMATS[format];
    return { term: term.id, format, level: f.level, direction: f.dir, ui: f.ui, ...BUILD[format](ctx, term, must) };
  }

  /** 시험형 문제. id는 이 문제로 확인하려는 개념이고, 보기는 늘 섞는다. */
  function buildExam(question, id, rng) {
    return {
      term: id || question.c[0], format: 'exam', level: question.l, direction: 'explain', ui: 'exam',
      qid: question.id, order: shuffle(rng, question.o.map((_, i) => i)), need: question.a.length,
    };
  }

  /* ---------- 채점 ---------- */

  /**
   * 자동 채점 결과. 서술형은 핵심어로 본 추천 결과를 돌려주고, 최종 판단은 학습자가 한다.
   * 시험형 응답은 원래 보기 번호의 배열이다. 실제 시험처럼 정답을 모두 골라야 맞은 것으로 본다.
   */
  function check(q, response, dict) {
    if (response === null || response === undefined) return { result: 'wrong' };
    switch (q.ui) {
      case 'exam': {
        const item = dict.qs.get(q.qid), chosen = [...new Set(response)];
        const right = chosen.length === item.a.length && item.a.every((i) => chosen.includes(i));
        const slip = chosen.find((i) => !item.a.includes(i) && item.oc && item.oc[i] && item.oc[i] !== q.term);
        return { result: right ? 'correct' : 'wrong', picked: slip === undefined ? undefined : item.oc[slip] };
      }
      case 'choice': {
        const opt = q.options[response];
        return { result: response === q.answer ? 'correct' : 'wrong', picked: opt && opt.term !== q.term ? opt.term : undefined };
      }
      case 'ox': return { result: response === q.answer ? 'correct' : 'wrong' };
      case 'text': {
        const own = new Set(q.groups.flat().map(T.norm));
        const otherId = (s) => (dict && !own.has(s) ? dict.names.get(s) : undefined);
        const m = T.matchAnswer(response, q.groups, (s) => !!otherId(s));
        const picked = m.result === 'wrong' && q.format !== 'cloze' ? otherId(T.norm(response)) : undefined;
        return { result: m.result, typo: m.typo, picked: picked !== q.term ? picked : undefined };
      }
      case 'essay': {
        const k = T.checkKeywords(response, q.keywords);
        const enough = T.norm(response).length >= 8;
        const result = !enough ? 'wrong' : k.total === 0 ? 'partial' : k.ratio >= 0.6 ? 'correct' : k.count > 0 ? 'partial' : 'wrong';
        return { result, hits: k.hits, self: true };
      }
      case 'classify': {
        const n = q.rows.filter((r, i) => response[i] === r.answer).length;
        return { result: n === q.rows.length ? 'correct' : n >= q.rows.length - 1 ? 'partial' : 'wrong' };
      }
      case 'match': {
        const ok = q.left.map((l, i) => response[i] === l.answer);
        const own = ok.filter((_, i) => q.left[i].term === q.term);
        return { result: ok.every(Boolean) ? 'correct' : own.filter(Boolean).length * 2 >= own.length ? 'partial' : 'wrong' };
      }
      default: return { result: 'wrong' };
    }
  }

  // 시험형은 실제 시험의 문제당 평균 시간(130분 ÷ 65문제 = 2분)을 기준으로 삼는다.
  const FAST = { choice: 15000, ox: 12000, text: 20000, essay: 90000, classify: 30000, match: 40000, exam: 120000 };

  /** 정답 여부, 확신도, 힌트, 응답 시간을 1~4 등급으로 바꾼다. */
  function grade(q, a) {
    if (a.result === 'wrong') return 1;
    if (a.result === 'partial' || a.conf === 'guess' || a.hint) return 2;
    return a.conf === 'sure' && a.ms > 0 && a.ms <= FAST[q.ui] ? 4 : 3;
  }

  AWSQ.questions = { FORMATS, LEVELS, index, hasDeep, can, build, buildExam, pickQuestion, usable, check, grade, comparisonsFor, fullDef, clueText, shuffle, weighted, seeded, rand };
})(globalThis);
