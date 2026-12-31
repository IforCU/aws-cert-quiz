/* 시작점: 자료와 기록 불러오기, 시험 전환, 화면 이동 */
(function (root) {
  'use strict';
  const AWSQ = root.AWSQ;
  const { h, button } = AWSQ.ui;
  const S = AWSQ.session, M = AWSQ.mock;

  const SITE = 'AWS 자격증 퀴즈';
  const storage = (() => { try { return root.localStorage; } catch { return { getItem: () => null, setItem() { throw new Error('막힘'); }, removeItem() {} }; } })();
  const db = AWSQ.store.open(storage);
  const $ = (id) => document.getElementById(id);
  const main = $('main'), notice = $('notice'), nav = $('nav'), sw = $('switch');
  const START = { daily: S.startDaily, diag: S.startDiag, exam: S.startExam };

  /* ---------- 자료 ---------- */

  // 문제 자료는 시험을 고른 뒤에 필요한 것만 불러온다. 영어 문제는 처음 볼 때 불러온다.
  const parts = {}, pending = {};
  AWSQ.put = (name, value) => { parts[name] = value; };

  function load(name) {
    if (parts[name]) return Promise.resolve(parts[name]);
    if (!pending[name]) {
      pending[name] = new Promise((resolve, reject) => {
        const el = h('script', { src: AWSQ.manifest.files[name].url });
        el.addEventListener('load', () => (parts[name] ? resolve(parts[name]) : reject(new Error(name))));
        el.addEventListener('error', () => { el.remove(); reject(new Error(name)); });
        document.head.append(el);
      }).finally(() => { delete pending[name]; });
    }
    return pending[name];
  }
  const loadBank = (exam, lang) => Promise.all(AWSQ.manifest.sources.filter((s) => s.exam === exam).map((s) => load(`${exam}-${s.key}.${lang}`))).then((lists) => lists.flat());

  /* ---------- 화면이 쓰는 상태와 동작 ---------- */

  let notifiedAt = 0, english = null;
  const held = {}; // 저장하지 못한 기록. 시험을 바꿔도 이 창을 닫기 전까지는 잃지 않는다.
  const lost = {}; // 읽지도 따로 남기지도 못한 원래 기록. 내려받기 전에는 그 시험의 기록을 저장하지 않는다.
  const rescued = {}; // 이 창에서 이미 내려받은 원래 기록

  const app = {
    db, prefs: db.prefs(), state: null, dict: null, lastResult: null, focusTerm: null, focusTask: null,
    today: AWSQ.dates.today,
    savePrefs: () => db.savePrefs(app.prefs),
    save() {
      const exam = app.prefs.exam, ok = keep(exam, app.state);
      if (lost[exam]) askRescue(exam);
      else if (!ok) app.notify('기록을 저장하지 못했습니다. 브라우저 저장 공간이 찼거나 저장이 막혀 있습니다. 설정에서 기록을 내보내 두세요.');
      return ok;
    },
    notify(...body) { notice.replaceChildren(...body.filter(Boolean)); notifiedAt = Date.now(); },
    theme: () => AWSQ.applyTheme(app.prefs),
    go(page) { if (location.hash === `#${page}`) render(); else location.hash = page; },
    openTerm(id) { app.focusTerm = id; app.go('concepts'); },
    openTask(id) { app.focusTask = id; app.go('concepts'); },
    start(kind) {
      const s = START[kind](app.dict, app.state, app.today(), Math.random);
      if (!s) { app.notify(kind === 'diag' ? '아직 배우지 않은 개념이 없어 진단할 것이 없습니다.' : '지금 낼 수 있는 문제가 없습니다.'); return; }
      app.begin(s);
    },
    begin(s) {
      if (!s) return;
      app.notify('');
      app.state.session = s;
      app.save();
      app.go('quiz');
    },
    english: (qid) => (english ? english.get(qid) : null),
    async setLang(lang) {
      if (lang === 'en') {
        try { await loadEnglish(); } catch { app.notify('영어 문제를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); lang = 'ko'; }
      }
      app.prefs.lang = lang;
      app.savePrefs();
    },

    /* 시험별 기록 */
    peek(exam) {
      const st = stateOf(exam);
      return used(st) ? { met: Object.values(st.cards).filter((c) => c.box > 0).length, days: Object.values(st.days).filter((d) => d.n > 0).length } : null;
    },
    /** 두 시험의 기록. onlyUsed면 비어 있는 시험을 빼서, 가져올 때 다른 기기의 기록을 빈 기록으로 덮지 않게 한다. */
    allStates(onlyUsed) {
      const all = Object.fromEntries(AWSQ.store.EXAMS.map((e) => [e, stateOf(e)]));
      return onlyUsed ? Object.fromEntries(Object.entries(all).filter(([e, st]) => used(st) || e === app.prefs.exam)) : all;
    },
    /** 읽지도 따로 남기지도 못한 기록이 있으면 내려받게 안내하고 false. 기록을 통째로 바꾸거나 백업하기 전에 부른다. */
    checkLost() {
      for (const exam of AWSQ.store.EXAMS) {
        const raw = lost[exam] || (held[exam] ? null : db.load(exam).lost);
        if (raw && raw !== rescued[exam]) { lost[exam] = raw; askRescue(exam); return false; }
      }
      return true;
    },
    replaceStates(next) {
      if (!app.checkLost()) return false;
      let ok = true;
      for (const [exam, st] of Object.entries(next)) {
        if (exam === app.prefs.exam) { app.state = st; dropStale(); }
        ok = keep(exam, st) && ok;
      }
      if (!ok) app.notify('기록을 저장하지 못했습니다. 브라우저 저장 공간이 찼거나 저장이 막혀 있습니다.');
      return ok;
    },
    /** 다른 시험에서 2칸 이상 익혔고 이 시험에서는 아직 배우지 않은 개념 */
    carryOver() {
      const from = AWSQ.store.EXAMS.find((e) => e !== app.prefs.exam), other = stateOf(from).cards;
      return { from, ids: app.dict.terms.map((t) => t.id).filter((id) => other[id] && other[id].box >= 2 && !(app.state.cards[id] && app.state.cards[id].box > 0)) };
    },
    applyCarry(ids) {
      const now = app.today();
      // 하루에 다섯 개씩 복습이 돌아오게 나눈다.
      ids.forEach((id, i) => { app.state.cards[id] = { ...AWSQ.scheduler.place(now, 0), due: AWSQ.dates.addDays(now, 2 + Math.floor(i / 5)) }; });
      app.save();
    },
    async pickExam(exam) {
      const page = pageOf();
      if (exam !== app.prefs.exam) { app.prefs.exam = exam; app.dict = app.state = english = null; }
      app.savePrefs();
      app.theme();
      app.go(['mock', 'bank', 'concepts', 'record', 'settings'].includes(page) ? page : 'today');
    },
    render,
  };

  /** 한 시험의 기록을 저장한다. 저장하지 못하면 이 창이 들고 있는다. */
  function keep(exam, st) {
    const ok = !lost[exam] && db.save(exam, st);
    if (ok) delete held[exam]; else held[exam] = st;
    return ok;
  }
  const stateOf = (exam) => (exam === app.prefs.exam && app.state ? app.state : held[exam] || db.load(exam).state);
  const used = (st) => st.log.length > 0 || Object.keys(st.cards).length > 0;

  async function loadEnglish() {
    const exam = app.prefs.exam, list = await loadBank(exam, 'en');
    if (exam === app.prefs.exam) english = new Map(list.map((x) => [x.id, x]));
  }

  // 자료가 갱신되어 문제나 개념이 사라졌으면 풀던 세트를 이어 풀 수 없다.
  function dropStale() {
    const st = app.state;
    if (!S.valid(st.session, app.dict)) st.session = null;
    if (!M.valid(st.mock, app.dict)) st.mock = null;
    if (!M.valid(st.lastMock, app.dict)) st.lastMock = null;
  }

  async function openExam() {
    const exam = app.prefs.exam;
    const [base, questions] = await Promise.all([load('concepts'), loadBank(exam, 'ko'), app.prefs.lang === 'en' ? loadEnglish().catch(() => null) : null]);
    if (exam !== app.prefs.exam) return; // 불러오는 사이에 시험을 바꿨다
    app.dict = AWSQ.questions.index({ ...base, questions, exams: AWSQ.manifest.exams }, exam);
    readState();
  }
  function readState() {
    const exam = app.prefs.exam;
    if (held[exam]) { app.state = held[exam]; dropStale(); return; }
    const r = db.load(exam), { problem } = r;
    app.state = r.state;
    dropStale();
    if (r.lost && r.lost !== rescued[exam]) { lost[exam] = r.lost; askRescue(exam); } else if (problem) app.notify(`저장된 기록을 읽지 못해 새로 시작합니다. (${problem}) ${r.lost ? '원래 기록은 내려받은 파일에 있습니다.' : '원래 기록은 지우지 않고 따로 남겨 두었습니다.'}`);
  }

  // 시험을 바꾼 뒤에 눌러도 알림을 띄운 시험의 기록을 다룬다.
  function askRescue(exam) {
    const { code } = AWSQ.manifest.exams[exam];
    app.notify(`저장된 ${code} 기록을 읽지 못했고, 저장 공간이 모자라 따로 남기지도 못했습니다. 원래 기록을 내려받기 전에는 ${code}의 새 기록을 저장하지 않습니다. `,
      button('원래 기록 내려받기', () => {
        if (!lost[exam]) { app.notify(''); return; } // 그사이 다른 창에서 복구했다
        AWSQ.ui.download(`aws-quiz-${exam}-broken.txt`, lost[exam]);
        rescued[exam] = lost[exam];
        delete lost[exam];
        const st = exam === app.prefs.exam && app.state ? app.state : held[exam], ok = !st || keep(exam, st);
        app.notify(`${code}의 원래 기록을 파일로 내려받았습니다. ${ok ? '이제 새 기록을 저장합니다.' : '저장 공간이 모자라 새 기록은 아직 저장하지 못했습니다. 설정에서 기록을 내보내 두세요.'}`);
      }, 'small'));
  }

  /* ---------- 화면 이동 ---------- */

  const P = AWSQ.pages, Z = AWSQ.quiz, X = AWSQ.mockpage;
  // 이름: [그리는 함수, 제목, 메뉴에서 켜 둘 항목]. free는 시험을 고르지 않아도 여는 화면
  const ROUTES = {
    home: [P.home, '시험 고르기'], about: [P.about, '문제 출처와 라이선스'],
    today: [P.today, '오늘', 'today'], quiz: [Z.open, '문제 풀기', 'today'], result: [Z.result, '결과', 'today'],
    mock: [X.intro, '모의고사', 'mock'], 'mock-run': [X.run, '모의고사 풀기', 'mock'], 'mock-result': [X.result, '모의고사 결과', 'mock'],
    bank: [P.bank, '문제 은행', 'bank'], concepts: [P.concepts, '개념 사전', 'concepts'], record: [P.record, '학습 기록', 'record'], settings: [P.settings, '설정', 'settings'],
  };
  const FREE = new Set(['home', 'about']);

  function pageOf() {
    const name = location.hash.slice(1);
    if (Object.hasOwn(ROUTES, name) && (app.prefs.exam || FREE.has(name))) return name;
    return app.prefs.exam ? 'today' : 'home';
  }

  function drawTop(page) {
    nav.hidden = sw.hidden = !app.prefs.exam;
    if (!sw.children.length) sw.append(...Object.entries(AWSQ.manifest.exams).map(([key, e]) => h('button', { type: 'button', value: key, title: `AWS Certified ${e.name}`, onclick: () => { if (key !== app.prefs.exam) app.pickExam(key); } }, e.code)));
    for (const b of sw.children) b.setAttribute('aria-pressed', String(b.value === app.prefs.exam));
    for (const a of nav.children) if (a.hash === `#${ROUTES[page][2]}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    document.title = `${ROUTES[page][1]} | ${app.prefs.exam ? `${AWSQ.manifest.exams[app.prefs.exam].code} ` : ''}${SITE}`;
  }

  function render() {
    const page = pageOf();
    Z.close();
    X.stop();
    drawTop(page);
    if (!FREE.has(page) && !app.dict) { waitFor(); return; }
    try {
      ROUTES[page][0](app, main);
      if (page !== 'quiz' && page !== 'mock-run') window.scrollTo(0, 0);
    } catch (e) { broken(e); }
  }

  function waitFor() {
    main.replaceChildren(h('p', { class: 'wrap' }, '문제를 불러오는 중입니다.'));
    const exam = app.prefs.exam;
    openExam().then(render, (e) => {
      console.error(e);
      if (exam !== app.prefs.exam) return;
      main.replaceChildren(h('div', { class: 'wrap narrow stack' }, h('h1', {}, '문제를 불러오지 못했습니다'),
        h('p', {}, '인터넷 연결을 확인하고 다시 시도해 주세요. 학습 기록은 이 브라우저에 그대로 있습니다.'), h('div', { class: 'row' }, button('다시 시도', render, 'main'))));
    });
  }

  // 화면을 그리다 실패해도 기록을 내보내거나 되돌릴 수 있게 한다.
  function broken(e) {
    console.error(e);
    Z.close();
    X.stop();
    const st = app.state;
    main.replaceChildren(h('div', { class: 'wrap narrow stack' }, h('h1', {}, '화면을 그리지 못했습니다'),
      h('p', {}, '저장된 기록에 읽을 수 없는 값이 있을 수 있습니다. 먼저 기록을 내보내 두고, 풀던 세트를 비우거나 이전 기록으로 되돌려 보세요.'),
      st ? h('div', { class: 'row' },
        button('기록 내보내기', () => AWSQ.ui.download(`aws-quiz-${app.today()}.json`, AWSQ.store.pack(app.allStates(true), app.today())), 'main'),
        button('풀던 세트 비우기', () => { st.session = st.mock = st.lastMock = null; app.save(); app.go('today'); }),
        db.hasBackup() ? button('이전 기록으로 되돌리기', () => { try { app.replaceStates(db.restore()); app.go('today'); } catch (x) { app.notify(x.message); } }) : null) : null));
  }

  /* ---------- 시작 ---------- */

  if (!AWSQ.manifest) {
    main.replaceChildren(h('p', { class: 'wrap' }, '문제 목록(data/manifest.js)을 찾을 수 없습니다. 잠시 뒤 새로고침해 주세요.'));
    return;
  }
  root.addEventListener('hashchange', () => {
    // 알림은 다음 화면으로 넘어가면 지운다. 화면을 옮기면서 막 띄운 알림은 남긴다.
    if (Date.now() - notifiedAt > 800) notice.textContent = '';
    render();
    // 화면이 바뀐 것을 낭독기와 키보드 사용자에게 알린다. 문제 화면은 스스로 초점을 옮긴다.
    const top = main.querySelector('h1');
    if (top && !main.contains(document.activeElement)) { top.tabIndex = -1; top.focus({ preventScroll: true }); }
  });
  root.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', app.theme);
  root.addEventListener('storage', (e) => {
    // 다른 탭에서 학습했다면 그 기록을 따라간다. 이 창에 남은 오래된 기록으로 덮어쓰지 않기 위해서다.
    const exam = AWSQ.store.EXAMS.find((x) => e.key === AWSQ.store.PREFIX + x);
    if (!exam) return;
    const dropped = !!held[exam];
    delete held[exam];
    delete lost[exam];
    if (!app.dict || exam !== app.prefs.exam) return;
    readState();
    app.notify(`다른 창에서 바뀐 기록을 불러왔습니다.${dropped ? ' 이 창에서 저장하지 못한 풀이는 남지 않았습니다.' : ''}`);
    if (['quiz', 'mock-run'].includes(pageOf())) app.go('today'); else render();
  });
  AWSQ.app = app;
  app.theme();
  render();
})(globalThis);
