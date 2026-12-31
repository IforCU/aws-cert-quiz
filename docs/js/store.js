/*
 * 학습 기록 저장. 모든 기록은 이 브라우저의 localStorage에만 있고 밖으로 보내지 않는다.
 * 같은 주소(github.io)의 다른 사이트와 저장 공간을 나눠 쓰므로 열쇠 이름을 awsq.로 시작하고
 * 기록 수에 상한을 둔다. 저장소(storage)를 바꿔 끼울 수 있어 테스트에서는 메모리 객체를 쓴다.
 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});

  const APP = 'aws-cert-quiz';
  const PREFIX = 'awsq.';
  const BACKUP = `${PREFIX}backup`;
  const EXAMS = ['dva', 'saa'];
  // 하루 25건이면 약 240일 분량. 두 시험과 백업을 모두 담아도 브라우저 한도(약 500만 자)를 넘지 않게 잡았다.
  const LOG_MAX = 6000;

  const fresh = () => ({
    v: 1, cards: {}, log: [], seen: {}, days: {}, exams: [], mocks: [], diag: null, scale: 1, session: null, mock: null, lastMock: null,
    settings: { target: 0.85, mix: 'normal', written: 'normal' },
  });
  const freshPrefs = () => ({ exam: null, lang: 'ko', theme: 'auto' });

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const ID = /^[a-z0-9-]{1,60}$/;

  const isDate = (d) => typeof d === 'string' && DATE.test(d);
  const isId = (x) => typeof x === 'string' && ID.test(x);
  const count = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
  const oneOf = (x, options, fallback) => (options.includes(x) ? x : fallback);
  const list = (x) => (Array.isArray(x) ? x : []);
  const mapOf = (raw, okKey, clean) => Object.fromEntries(Object.entries(isObj(raw) ? raw : {}).filter(([k]) => okKey(k)).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v));

  function cleanDx(dx) {
    if (!isObj(dx) || !Object.hasOwn(AWSQ.control.CAUSES, dx.cause)) return null;
    return isId(dx.with) ? { cause: dx.cause, with: dx.with } : { cause: dx.cause };
  }
  function cleanCard(c) {
    if (!isObj(c) || !Number.isInteger(c.box) || c.box < 0 || c.box > 5 || (c.box > 0 && !isDate(c.due))) return null;
    const card = {
      box: c.box, due: c.box > 0 ? c.due : null, first: isDate(c.first) ? c.first : null, last: isDate(c.last) ? c.last : null,
      reps: count(c.reps), lapses: count(c.lapses), streak: count(c.streak), levels: [...new Set(list(c.levels).filter((l) => [1, 2, 3, 4].includes(l)))],
    };
    const dx = cleanDx(c.dx);
    if (dx) card.dx = dx;
    return card;
  }

  function cleanLog(r) {
    if (!isObj(r) || !isId(r.t) || !isDate(r.d) || ![1, 2, 3, 4].includes(r.g)) return null;
    return { ...r, ok: oneOf(r.ok, [0, 0.5, 1], r.g > 1 ? 1 : 0), ms: count(r.ms) };
  }
  const cleanSeen = (s) => (isObj(s) && isDate(s.d) ? { d: s.d, n: Math.max(1, count(s.n)), ok: s.ok ? 1 : 0 } : null);

  const isScore = (v) => isObj(v) && v.n > 0 && Number.isFinite(v.ok) && v.ok >= 0 && v.ok <= v.n;
  const cleanScores = (m) => mapOf(m, () => true, (v) => (isScore(v) ? { n: v.n, ok: v.ok } : null));

  // 문제가 화면에 그릴 수 있는 모양인지 유형별로 확인한다.
  const strings = (x) => Array.isArray(x) && x.every((v) => typeof v === 'string');
  const isOrder = (o) => Array.isArray(o) && o.length > 1 && o.slice().sort((a, b) => a - b).every((v, i) => v === i);
  const isPicks = (r, n) => Array.isArray(r) && r.every((i) => Number.isInteger(i) && i >= 0 && i < n);
  const SHAPE = {
    exam: (q) => isId(q.qid) && isOrder(q.order) && q.need >= 1 && q.need < q.order.length,
    choice: (q) => Array.isArray(q.options) && q.options.length > 1 && q.options.every((o) => isObj(o) && typeof o.text === 'string' && typeof o.term === 'string') && !!q.options[q.answer],
    ox: (q) => typeof q.answer === 'boolean',
    text: (q) => Array.isArray(q.groups) && q.groups.length > 0 && q.groups.every(strings) && typeof q.shown === 'string',
    essay: (q) => typeof q.model === 'string' && Array.isArray(q.keywords) && q.keywords.every((g) => strings(g) && g.length > 0),
    classify: (q) => strings(q.sides) && q.sides.length === 2 && Array.isArray(q.rows) && q.rows.length > 0 && q.rows.every((r) => isObj(r) && [0, 1].includes(r.answer)),
    match: (q) => strings(q.right) && strings(q.heads) && Array.isArray(q.left) && q.left.length > 0 && q.left.every((l) => isObj(l) && !!q.right[l.answer]),
  };
  function cleanSession(s) {
    const F = AWSQ.questions.FORMATS;
    const goodItem = (q) => isObj(q) && isId(q.term) && Object.hasOwn(F, q.format) && q.ui === F[q.format].ui && [1, 2, 3, 4].includes(q.level)
      && (q.format === 'exam' || typeof q.prompt === 'string') && SHAPE[q.ui](q);
    const goodAnswer = (a, i) => isObj(a) && ['correct', 'partial', 'wrong'].includes(a.result) && [1, 2, 3, 4].includes(a.grade)
      && (s.items[i].ui !== 'exam' || a.response === null || isPicks(a.response, s.items[i].order.length));
    const ok = isObj(s) && ['daily', 'diag', 'exam', 'drill'].includes(s.kind) && isDate(s.date) && strings(s.study) && Number.isInteger(s.studied) && s.studied >= 0
      && Array.isArray(s.items) && s.items.length > 0 && s.items.every(goodItem) && Array.isArray(s.answers) && s.answers.length <= s.items.length && s.answers.every(goodAnswer)
      && Number.isInteger(s.pos) && s.pos >= 0 && s.pos <= s.items.length && s.answers.length >= s.pos && s.answers.length <= s.pos + 1 && isObj(s.base);
    if (!ok) return null;
    const base = {};
    for (const q of s.items) base[q.term] = cleanCard(s.base[q.term]);
    return { ...s, base, scale: Math.min(1.6, Math.max(0.6, Number(s.scale) || 1)) };
  }

  function cleanMock(m) {
    const ok = isObj(m) && m.kind === 'mock' && isDate(m.date) && Number.isFinite(m.started) && Number.isFinite(m.ends) && m.ends > m.started && Array.isArray(m.items) && m.items.length > 0
      && m.items.every((x) => isObj(x) && SHAPE.exam(x)) && Array.isArray(m.answers) && m.answers.length === m.items.length && m.answers.every((r, i) => isPicks(r, m.items[i].order.length))
      && Array.isArray(m.marks) && m.marks.length === m.items.length && Number.isInteger(m.pos) && m.pos >= 0 && m.pos < m.items.length;
    return ok ? { kind: 'mock', date: m.date, started: m.started, ends: m.ends, pos: m.pos, fresh: count(m.fresh), items: m.items, answers: m.answers, marks: m.marks.map((x) => (x ? 1 : 0)) } : null;
  }

  /**
   * 가져온 파일이나 저장된 값을 확인하고 빠진 필드를 채운다. 전체를 알아볼 수 없으면 예외를 던지고,
   * 일부만 잘못됐으면 그 부분을 버린다. 풀던 세트가 깨졌으면 세트만 버리고 기록은 살린다.
   */
  function normalize(raw) {
    if (!isObj(raw) || !isObj(raw.cards) || !Array.isArray(raw.log)) throw new Error('학습 기록이 손상되어 읽을 수 없습니다.');
    if (raw.v !== 1) throw new Error(`지원하지 않는 기록 버전입니다. (버전 ${raw.v})`);
    const set = isObj(raw.settings) ? raw.settings : {};
    return {
      ...fresh(),
      cards: mapOf(raw.cards, isId, cleanCard),
      log: raw.log.map(cleanLog).filter(Boolean).slice(-LOG_MAX),
      seen: mapOf(raw.seen, isId, cleanSeen),
      days: mapOf(raw.days, isDate, (v) => (isObj(v) ? { sets: count(v.sets), n: count(v.n), ok: count(v.ok) } : null)),
      exams: list(raw.exams).filter((e) => isScore(e) && isDate(e.d)).map((e) => ({ d: e.d, n: e.n, ok: e.ok, byCat: cleanScores(e.byCat), byLevel: cleanScores(e.byLevel) })),
      mocks: list(raw.mocks).filter((e) => isScore(e) && isDate(e.d)).map((e) => ({ d: e.d, n: e.n, ok: e.ok, ms: count(e.ms), blank: count(e.blank), fresh: count(e.fresh), byDomain: cleanScores(e.byDomain), byTask: cleanScores(e.byTask) })),
      diag: isObj(raw.diag) && isDate(raw.diag.d) ? { d: raw.diag.d, n: count(raw.diag.n), ok: count(raw.diag.ok), byCat: cleanScores(raw.diag.byCat) } : null,
      scale: Math.min(1.6, Math.max(0.6, Number(raw.scale) || 1)),
      session: cleanSession(raw.session), mock: cleanMock(raw.mock), lastMock: cleanMock(raw.lastMock),
      settings: {
        target: Math.min(0.95, Math.max(0.7, Number(set.target) || 0.85)),
        mix: oneOf(set.mix, ['less', 'normal', 'more'], 'normal'), written: oneOf(set.written, ['few', 'normal', 'many'], 'normal'),
      },
    };
  }

  /** 내보내기 파일. 시험별 기록을 한 파일에 담는다. */
  const pack = (states, now) => ({ app: APP, v: 1, exported: now, exams: states });
  function unpack(raw) {
    if (!isObj(raw) || raw.app !== APP || !isObj(raw.exams)) throw new Error('이 사이트에서 내보낸 학습 기록 파일이 아닙니다.');
    if (raw.v !== 1) throw new Error(`지원하지 않는 기록 버전입니다. (버전 ${raw.v})`);
    const out = {};
    for (const e of EXAMS) if (raw.exams[e]) out[e] = normalize(raw.exams[e]);
    if (!Object.keys(out).length) throw new Error('파일에 학습 기록이 없습니다.');
    return out;
  }

  function open(storage) {
    const read = (key) => { try { return storage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { storage.setItem(key, value); return true; } catch { return false; } };
    const drop = (key) => { try { storage.removeItem(key); } catch { /* 저장소를 못 쓰는 환경 */ } };
    return {
      prefs() {
        let raw = null;
        try { raw = JSON.parse(read(`${PREFIX}app`)); } catch { /* 깨진 값은 기본값으로 */ }
        const p = isObj(raw) ? raw : {};
        return { exam: oneOf(p.exam, EXAMS, null), lang: oneOf(p.lang, ['ko', 'en'], 'ko'), theme: oneOf(p.theme, ['auto', 'light', 'dark'], 'auto') };
      },
      savePrefs: (p) => write(`${PREFIX}app`, JSON.stringify(p)),
      load(exam) {
        const key = PREFIX + exam, text = read(key);
        if (!text) return { state: fresh(), problem: null };
        try {
          return { state: normalize(JSON.parse(text)), problem: null };
        } catch (e) {
          // 읽지 못한 기록을 덮어쓰지 않도록 따로 남긴다. 남기지 못했으면 lost에 원문을 담아 화면이 저장을 멈추게 한다.
          const kept = write(`${key}.broken`, text);
          return { state: fresh(), problem: e.message, lost: kept ? null : text };
        }
      },
      save(exam, state) {
        if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
        return write(PREFIX + exam, JSON.stringify(state));
      },
      /** 지우거나 덮어쓰기 전에 남기는 한 벌. 공간이 모자라면 자세한 기록을 줄여 한 번 더 시도한다. */
      backup(states) {
        if (write(BACKUP, JSON.stringify(pack(states)))) return true;
        const slim = Object.fromEntries(Object.entries(states).map(([e, s]) => [e, { ...s, log: s.log.slice(-1000) }]));
        return write(BACKUP, JSON.stringify(pack(slim)));
      },
      restore() { const text = read(BACKUP); return text ? unpack(JSON.parse(text)) : null; },
      hasBackup: () => !!read(BACKUP),
      clearBackup: () => drop(BACKUP),
    };
  }

  AWSQ.store = { open, fresh, freshPrefs, normalize, pack, unpack, EXAMS, LOG_MAX, PREFIX };
})(globalThis);
