/* 시험 선택, 오늘, 문제 은행, 개념 사전, 기록, 설정, 출처 화면 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const { h, button, link, pct, STATUS, dateText, clock, termBody, ORDER, statusMark, statusBar, confirm, download, pickFile } = AWSQ.ui;
  const S = AWSQ.session, C = AWSQ.control, Q = AWSQ.questions;
  const PAGE = 40;

  const statusOf = (app, id) => S.statusOf(app.dict, app.state, id);
  const tally = (app, ids) => { const n = { mastered: 0, familiar: 0, learning: 0, new: 0 }; ids.forEach((id) => { n[statusOf(app, id)] += 1; }); return n; };
  const fact = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));

  /* ---------- 시험 선택 ---------- */

  function home(app, main) {
    const { exams, sources } = AWSQ.manifest;
    const card = (key) => {
      const e = exams[key], n = sources.filter((s) => s.exam === key).reduce((x, s) => x + s.n - s.off, 0), met = app.peek(key);
      return h('article', { class: 'pick', 'data-exam': key },
        h('p', { class: 'code' }, e.code), h('h2', {}, `AWS Certified ${e.name}`),
        h('dl', { class: 'facts' }, fact('문제', `${n}개`), fact('개념', `${e.concepts}개`), fact('실제 시험', `${e.questions}문제, ${e.minutes}분`)),
        h('ul', { class: 'weights' }, e.domains.map(([id, name, w]) => h('li', {}, h('span', {}, name), h('i', { style: `width:${w * 2}%` }), h('b', { class: 'num' }, `${w}%`)))),
        h('p', { class: 'small soft' }, met ? `배운 개념 ${met.met}개, 학습한 날 ${met.days}일` : '아직 시작하지 않았습니다.'),
        button(met ? '이어서 학습하기' : '이 시험으로 시작하기', () => app.pickExam(key), 'main'));
    };
    main.replaceChildren(h('div', { class: 'wrap' },
      h('h1', {}, '어떤 시험을 준비하나요?'),
      h('p', { class: 'lead-text' }, '하루 10문제씩 풀면 잊을 때쯤 다시 냅니다. 문제와 해설은 한국어이고, 단추 하나로 영어로 바꿔 볼 수 있습니다. 기록은 시험마다 따로 이 브라우저에만 저장됩니다.'),
      h('div', { class: 'picks' }, Object.keys(exams).map(card)),
      h('p', { class: 'small soft after' }, 'AWS가 만들거나 인증한 사이트가 아닙니다. 실제 시험 문제가 아니라 공개된 연습 문제를 번역해 씁니다. ', h('a', { href: '#about' }, '문제 출처와 라이선스'))));
  }

  /* ---------- 오늘 ---------- */

  function today(app, main) {
    const { state, dict } = app, day = app.today();
    const s = state.session, p = s ? null : S.plan(dict, state, day), exam = S.examStatus(dict, state);
    const done = state.days[day] ? state.days[day].sets : 0, first = !Object.keys(state.cards).length;
    const units = S.units(dict, state), open = new Set(S.openUnits(dict, state).map((u) => u.id));

    let title, text, act;
    if (s) {
      const left = s.items.length - s.pos + (s.study.length - s.studied);
      title = '풀던 세트가 있습니다';
      text = `${{ daily: '오늘의 학습', diag: '진단 평가', exam: '누적 평가', drill: '골라 풀기' }[s.kind]}에서 ${left}단계가 남았습니다. 그만두면 이미 채점한 문제의 기록은 남습니다.`;
      act = [button('이어서 풀기', () => app.go('quiz'), 'main'), button('그만두기', async () => { if (await confirm('이 세트를 그만둘까요?', '남은 문제는 버리고 다음에 새로 냅니다.', '그만두기')) { state.session = null; app.save(); app.render(); } }, 'quiet')];
    } else if (first) {
      title = '첫 세트를 시작해 보세요';
      text = `새 개념 ${p.fresh.length}개를 카드로 익힌 뒤 바로 문제로 확인합니다. 이미 공부한 적이 있다면 진단 평가를 먼저 보세요. 아는 개념은 건너뛰고 약한 과제부터 엽니다.`;
      act = [button('10문제 시작', () => app.start('daily'), 'main'), button(`진단 평가 보기 (${units.length * 2}문제)`, () => app.start('diag'))];
    } else {
      title = done ? `오늘 ${done}세트를 마쳤습니다` : '오늘의 10문제';
      const parts = [p.due ? `복습할 개념 ${p.due}개` : '오늘 복습할 개념은 없습니다', p.fresh.length ? `새 개념 ${p.fresh.length}개` : null].filter(Boolean);
      text = `${parts.join(', ')}. ${done ? '더 풀어도 되지만, 미리 푼 문제는 복습 날짜를 바꾸지 않습니다.' : '시험형과 개념형을 섞어 냅니다.'}`;
      act = [button(done ? '한 세트 더 풀기' : '10문제 시작', () => app.start('daily'), 'main')];
    }
    if (!s && exam.ready) act.push(button('누적 평가 20문제', () => app.start('exam')));

    const mock = state.mock;
    main.replaceChildren(h('div', { class: 'wrap' },
      h('section', { class: 'now' }, h('div', {}, h('h1', {}, title), h('p', {}, text), h('div', { class: 'row' }, act),
        exam.ready || first ? null : h('p', { class: 'small soft' }, exam.enough ? `누적 평가는 ${exam.left}일 더 학습하면 열립니다.` : `누적 평가는 배운 개념이 ${S.EXAM_MIN}개를 넘고 ${S.EXAM_EVERY}일 학습하면 열립니다.`)),
        mock ? h('p', { class: 'callout' }, `모의고사가 진행 중입니다. 남은 시간 ${clock(AWSQ.mock.left(mock, Date.now()))}. `, h('a', { href: '#mock-run' }, '이어서 풀기')) : null),
      h('section', { class: 'section' },
        h('h2', {}, '과제별 진도'), h('p', { class: 'soft' }, '숫자는 익힘과 숙달을 더한 개념 수입니다. 막대의 세로선(80%)까지 익히면 통과하고 다음 과제가 열립니다. 과제를 누르면 개념 이름이 나옵니다.'),
        h('dl', { class: 'tally' }, Object.entries(tally(app, dict.terms.map((t) => t.id))).map(([k, n]) => h('div', {}, h('dt', {}, statusMark(k)), h('dd', {}, n)))),
        h('div', { class: 'domains' }, dict.info.domains.map(([id, name, w]) => h('section', { class: 'domain' },
          h('h3', {}, `${id}. ${name}`, h('small', {}, `시험의 ${w}%`)), units.filter((u) => u.domain === id).map((u) => taskRow(app, u, open.has(u.id)))))))));
  }

  /** 과제 하나의 진도. 펼치면 개념을 상태별로 묶어 이름을 보여 준다. */
  function taskRow(app, u, active) {
    const need = Math.ceil(u.terms.length * S.PASS_RATE);
    const el = h('details', { class: 'task' }, h('summary', {},
      h('span', {}, h('b', {}, `${u.id} ${u.name}`), u.passed ? h('span', { class: 'badge ok' }, '통과') : active ? h('span', { class: 'badge' }, '진행 중') : null),
      h('span', { class: 'num' }, h('span', { class: 'sr' }, '익힌 개념 '), `${u.known}/${u.terms.length}`),
      statusBar(tally(app, u.terms), need / u.terms.length)));
    el.addEventListener('toggle', () => {
      if (!el.open || el.children.length > 1) return;
      el.append(h('div', { class: 'task-body' },
        h('p', { class: 'small soft' }, u.passed ? `개념 ${u.terms.length}개 중 ${u.known}개를 익혀 통과했습니다.` : `${need - u.known}개를 더 익히면 통과합니다.`),
        ORDER.map((k) => [k, u.terms.filter((t) => statusOf(app, t) === k)]).filter(([, ids]) => ids.length).map(([k, ids]) => h('div', {},
          h('h4', {}, statusMark(k), ` ${ids.length}개`),
          h('div', { class: 'chips' }, ids.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => app.openTerm(t) }, app.dict.byId.get(t).term))))),
        h('div', {}, button('개념 사전에서 모두 보기', () => app.openTask(u.id), 'small'))));
    });
    return el;
  }

  /* ---------- 문제 은행 ---------- */

  const bankFilter = { task: '', st: '', src: '', q: '' };
  const picker = (label, entries, obj, key, redraw) => {
    const el = h('select', { class: 'field', 'aria-label': label }, entries.map(([v, t]) => h('option', { value: v }, t)));
    el.value = obj[key];
    if (el.selectedIndex < 0) { obj[key] = ''; el.value = ''; }
    el.addEventListener('change', () => { obj[key] = el.value; redraw(); });
    return el;
  };

  function bank(app, main) {
    const { dict, state } = app, N = AWSQ.text.norm;
    const open = dict.questions.filter((q) => Q.usable(q, state.seen)), locked = dict.questions.filter((q) => !q.off && !Q.usable(q, state.seen)).length;
    const tasks = new Map(dict.tasks);
    let limit = PAGE, found = [];
    const list = h('div', { class: 'items' }), count = h('p', { class: 'soft small', role: 'status' });
    const search = h('input', { class: 'field', type: 'search', placeholder: '문제, 보기, 개념, 문제 번호로 찾기', 'aria-label': '문제 찾기' });
    search.value = bankFilter.q;
    const test = { '': () => true, new: (q) => !state.seen[q.id], wrong: (q) => state.seen[q.id] && !state.seen[q.id].ok, right: (q) => state.seen[q.id] && state.seen[q.id].ok };

    const row = (q) => {
      const seen = state.seen[q.id];
      const el = h('details', { class: 'item' }, h('summary', {},
        h('span', {}, h('span', { class: 'clip' }, q.q.replace(/```[\s\S]*?```/g, ' ').replace(/[`*|]/g, '')), h('small', {}, `${q.t} ${tasks.get(q.t)} · ${q.c.map((id) => dict.byId.get(id).term).join(', ')}`)),
        h('span', { class: `verdict ${seen ? (seen.ok ? 'good' : 'bad') : ''}` }, seen ? (seen.ok ? '맞힘' : '틀림') : '안 푼 문제')));
      el.addEventListener('toggle', () => {
        if (!el.open || el.children.length > 1) return;
        const box = h('div', { class: 'item-body' }), order = q.o.map((_, i) => i);
        // 원본은 정답이 앞에 몰린 묶음이 있어 여기서도 섞는다.
        const mixed = Q.shuffle(Math.random, order);
        let reveal = false, picked = [];
        const draw = () => box.replaceChildren(AWSQ.exam.render(app, { q, order: mixed, response: picked, reveal, redraw: draw, onPick: (i) => {
          picked = q.a.length === 1 ? [i] : picked.includes(i) ? picked.filter((x) => x !== i) : picked.length < q.a.length ? [...picked, i] : picked;
          draw();
        } }), reveal ? '' : button('정답과 해설 보기', () => { reveal = true; draw(); }, 'main'));
        draw();
        el.append(box);
      });
      return el;
    };
    const draw = () => {
      const q = N(bankFilter.q);
      found = open.filter((x) => (!bankFilter.task || x.t === bankFilter.task) && test[bankFilter.st](x) && (!bankFilter.src || AWSQ.exam.sourceOf(x.id).key === bankFilter.src)
        && (!q || N([x.id, x.q, ...x.o, ...x.c.map((id) => dict.byId.get(id).term)].join(' ')).includes(q)));
      count.textContent = `${found.length}문제${locked ? ` · 모의고사용 ${locked}문제는 모의고사에서 푼 뒤에 나옵니다` : ''}`;
      solve.disabled = !found.length || !!state.session;
      list.replaceChildren(...found.slice(0, limit).map(row));
      if (found.length > limit) list.append(h('p', { class: 'after-s' }, button(`${found.length - limit}문제 더 보기`, () => { limit += PAGE * 2; draw(); })));
      if (!found.length) list.append(h('p', { class: 'callout' }, '조건에 맞는 문제가 없습니다. 조건을 넓혀 보세요.'));
    };
    const redraw = () => { limit = PAGE; draw(); };
    const solve = button('이 조건으로 10문제 풀기', () => {
      const old = (x) => (state.seen[x.id] ? state.seen[x.id].d : '');
      const picks = Q.shuffle(Math.random, found).sort((a, b) => (old(a) < old(b) ? -1 : old(a) > old(b) ? 1 : 0)).slice(0, S.SET_SIZE);
      app.begin(S.startDrill(dict, state, app.today(), Math.random, picks));
    }, 'main');
    search.addEventListener('input', () => { bankFilter.q = search.value; redraw(); });

    main.replaceChildren(h('div', { class: 'wrap' }, h('h1', {}, '문제 은행'),
      h('div', { class: 'filters four' }, search,
        picker('과제', [['', '모든 과제'], ...dict.tasks.map(([k, n]) => [k, `${k} ${n}`])], bankFilter, 'task', redraw),
        picker('풀이 상태', [['', '모든 상태'], ['new', '안 푼 문제'], ['wrong', '틀린 문제'], ['right', '맞힌 문제']], bankFilter, 'st', redraw),
        picker('출처', [['', '모든 출처'], ...AWSQ.manifest.sources.filter((s) => s.exam === app.prefs.exam).map((s) => [s.key, s.title])], bankFilter, 'src', redraw)),
      h('div', { class: 'row between' }, count, solve),
      state.session ? h('p', { class: 'small soft' }, '풀던 세트를 마치면 여기서 새로 풀 수 있습니다.') : null, list));
    draw();
  }

  /* ---------- 개념 사전 ---------- */

  const termFilter = { q: '', task: '', st: '' };

  function concepts(app, main) {
    const { dict } = app, N = AWSQ.text.norm, names = new Map(dict.tasks);
    if (app.focusTerm) { termFilter.q = dict.byId.has(app.focusTerm) ? dict.byId.get(app.focusTerm).term : ''; termFilter.task = termFilter.st = ''; }
    if (app.focusTask) { termFilter.q = termFilter.st = ''; termFilter.task = app.focusTask; }
    let limit = PAGE;
    const list = h('div', { class: 'items' }), count = h('p', { class: 'soft small', role: 'status' });
    const search = h('input', { class: 'field', type: 'search', placeholder: '개념, 영문 이름, 뜻으로 찾기', 'aria-label': '개념 찾기' });
    search.value = termFilter.q;
    const row = (t) => {
      const card = app.state.cards[t.id], n = (dict.pool.get(t.id) || []).length;
      const el = h('details', { class: 'item' }, h('summary', {}, h('span', {}, h('b', {}, t.term), h('small', {}, t.definition)), h('span', { class: 'st' }, t.category ? statusMark(statusOf(app, t.id)) : '다른 시험')));
      el.addEventListener('toggle', () => {
        if (!el.open || el.children.length > 1) return;
        const cmp = dict.cmp.get(t.id) || [];
        el.append(h('div', { class: 'item-body' }, termBody(app, t), cmp.map((c) => h('div', { class: 'after-s' }, AWSQ.ui.comparisonTable(c))),
          h('p', { class: 'small soft after-s' }, [t.category ? `과제 ${t.category} ${names.get(t.category)}` : '이 시험의 범위가 아닌 개념', n ? `시험형 문제 ${n}개` : null, card && card.due ? `다음 복습 ${dateText(card.due, app.today())}` : null].filter(Boolean).join(' · '))));
      });
      if (app.focusTerm === t.id) el.open = true;
      return el;
    };
    const draw = () => {
      const q = N(termFilter.q);
      // 다른 시험의 개념은 이름으로 찾을 때만 보여 준다.
      const found = dict.all.filter((t) => (t.category || (q && !termFilter.task && !termFilter.st)) && (!termFilter.task || t.category === termFilter.task) && (!termFilter.st || statusOf(app, t.id) === termFilter.st)
        && (!q || N([t.term, t.en, t.definition, ...t.answers.flat()].join(' ')).includes(q)));
      if (q) found.sort((a, b) => N(b.term).includes(q) - N(a.term).includes(q) || !!b.category - !!a.category);
      count.textContent = `${found.length}개`;
      list.replaceChildren(...found.slice(0, limit).map(row));
      if (found.length > limit) list.append(h('p', { class: 'after-s' }, button(`${found.length - limit}개 더 보기`, () => { limit += PAGE * 2; draw(); })));
      if (!found.length) list.append(h('p', { class: 'callout' }, '찾는 개념이 없습니다. 영문 이름으로도 찾아보세요.'));
    };
    const redraw = () => { limit = PAGE; draw(); };
    search.addEventListener('input', () => { termFilter.q = search.value; redraw(); });
    main.replaceChildren(h('div', { class: 'wrap' }, h('h1', {}, '개념 사전'),
      h('div', { class: 'filters' }, search,
        picker('과제', [['', '모든 과제'], ...dict.tasks.map(([k, n]) => [k, `${k} ${n}`])], termFilter, 'task', redraw),
        picker('상태', [['', '모든 상태'], ...ORDER.map((k) => [k, STATUS[k].label])], termFilter, 'st', redraw)),
      count, list));
    draw();
    app.focusTerm = app.focusTask = null;
  }

  /* ---------- 기록 ---------- */

  const rate = (rows) => rows.reduce((s, r) => s + r.ok, 0) / rows.length;
  const meterRow = (label, rows) => h('div', { class: 'hrow' }, h('span', {}, label),
    h('div', { class: 'meter', 'aria-hidden': 'true' }, rows.length ? h('i', { style: `width:${rate(rows) * 100}%` }) : null),
    h('span', { class: 'right small num' }, rows.length ? `${pct(rate(rows))} (${rows.length}개)` : '아직 없음'));

  function record(app, main) {
    const { state, dict } = app;
    if (!state.log.length) {
      main.replaceChildren(h('div', { class: 'wrap' }, h('h1', {}, '학습 기록'),
        h('p', { class: 'callout after' }, '아직 푼 문제가 없습니다. 첫 세트를 마치면 과제별 숙련도와 취약한 개념이 여기에 나옵니다.'),
        h('p', { class: 'after-s' }, button('오늘 화면으로', () => app.go('today'), 'main'))));
      return;
    }
    const real = state.log.filter((r) => r.k !== 'retry' && r.k !== 'diag');
    const count = tally(app, dict.terms.map((t) => t.id));
    const m = C.measure(state.log), seen = Object.keys(state.seen).filter((id) => dict.qs.has(id)).length;
    main.replaceChildren(h('div', { class: 'wrap' },
      h('h1', {}, `개념 ${dict.terms.length}개 중 ${dict.terms.length - count.new}개를 배웠고 ${count.mastered}개를 숙달했습니다`),
      h('dl', { class: 'facts' }, fact('최근 복습 정답률', m.rate === null ? `${C.MIN_SAMPLE}문제부터 표시` : pct(m.rate)), fact('학습한 날', `${Object.values(state.days).filter((d) => d.n > 0).length}일`),
        fact('푼 문제', `${real.length}개`), fact('풀어 본 시험형 문제', `${seen}/${dict.questions.filter((q) => !q.off).length}`)),
      h('div', { class: 'after' }, byTask(app),
        h('div', { class: 'two section' },
          h('section', {}, h('h2', {}, '학습 수준별 정답률'), h('p', { class: 'soft' }, '아래로 갈수록 깊은 이해가 필요합니다.'), Object.entries(Q.LEVELS).map(([lv, name]) => meterRow(name, real.filter((r) => r.lv === Number(lv))))),
          byConfidence(real)),
        weakSection(app, real), pairSection(app, real), examSection(state), calendar(state, app.today()))));
  }

  function byTask(app) {
    const units = S.units(app.dict, app.state);
    return h('section', { class: 'section' }, h('h2', {}, '과제별 숙련도'),
      h('p', { class: 'soft' }, '숙달은 4칸에 오르고 적용이나 분석 문제까지 맞힌 개념입니다. 4칸에 오르려면 다른 날 세 번 맞혀야 합니다.'),
      h('div', { class: 'legend' }, ORDER.map((k) => h('span', {}, statusMark(k)))),
      units.map((u) => {
        const n = tally(app, u.terms);
        return h('div', { class: 'hrow' }, h('span', {}, `${u.id} ${u.name}`),
          statusBar(n),
          h('span', { class: 'right small num' }, `숙달 ${n.mastered}, 배움 ${u.met}/${u.terms.length}`));
      }));
  }

  function byConfidence(real) {
    const g = (c) => real.filter((r) => r.c === c), sure = g('sure');
    const text = sure.length < 10 ? '확신한 답이 10개를 넘으면 스스로의 판단이 맞는지 알려 드립니다.'
      : rate(sure) >= 0.9 ? '확신한 답은 대부분 맞았습니다.' : `확신한 답의 ${pct(1 - rate(sure))}가 틀렸습니다. 안다고 느끼는 개념도 다시 확인하세요.`;
    return h('section', {}, h('h2', {}, '확신도별 정답률'), h('p', { class: 'soft' }, text), meterRow('확실해요', sure), meterRow('헷갈려요', g('unsure')), meterRow('찍었어요', g('guess')));
  }

  function weakSection(app, real) {
    const weak = C.weakList(app.state).filter((w) => app.dict.byId.has(w.id)).slice(0, 10);
    return h('section', { class: 'section' }, h('h2', {}, '취약한 개념'),
      h('p', { class: 'soft' }, '자주 틀렸거나 확신하고 틀린 개념입니다. 복습 순서에서 앞에 서고, 빈자리가 나면 먼저 나옵니다.'),
      weak.length ? h('div', { class: 'scroll' }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['개념', '최근에 틀린 까닭', '틀린 횟수', '다음 복습'].map((x, i) => h('th', { scope: 'col', class: i > 1 ? 'r' : null }, x)))),
        h('tbody', {}, weak.map((w) => h('tr', {}, h('td', {}, h('button', { type: 'button', class: 'link', onclick: () => app.openTerm(w.id) }, app.dict.byId.get(w.id).term)), h('td', {}, w.card.dx ? C.CAUSES[w.card.dx.cause].label : '-'),
          h('td', { class: 'r' }, real.filter((r) => r.t === w.id && r.g === 1).length), h('td', { class: 'r' }, dateText(w.card.due, app.today())))))))
        : h('p', { class: 'callout' }, '지금은 취약한 개념이 없습니다.'));
  }

  function pairSection(app, real) {
    const pairs = {}, has = (id) => app.dict.byId.has(id);
    real.forEach((r) => { if (r.p && has(r.p) && has(r.t)) { const k = [r.t, r.p].sort().join('|'); pairs[k] = (pairs[k] || 0) + 1; } });
    const top = Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const chip = (id) => h('button', { type: 'button', class: 'chip', onclick: () => app.openTerm(id) }, app.dict.byId.get(id).term);
    return h('section', { class: 'section' }, h('h2', {}, '자주 헷갈리는 짝'),
      top.length ? h('div', { class: 'items' }, top.map(([k, n]) => { const [a, b] = k.split('|'); return h('div', { class: 'line row' }, chip(a), '↔', chip(b), h('span', { class: 'soft small' }, `${n}번 바꿔 답함`)); }))
        : h('p', { class: 'soft' }, '다른 개념으로 바꿔 답한 기록이 없습니다.'));
  }

  function chart(list, empty) {
    if (!list.length) return h('p', { class: 'soft' }, empty);
    return [h('div', { class: 'cols', role: 'img', 'aria-label': list.map((e) => `${e.d} ${pct(e.ok / e.n)}`).join(', ') },
      list.map((e) => h('div', { title: `${e.d}: ${e.n}문제 중 ${e.ok}개` }, pct(e.ok / e.n), h('i', { style: `height:${Math.max(1, (e.ok / e.n) * 82)}%` })))),
    h('div', { class: 'cols-x', 'aria-hidden': 'true' }, list.map((e) => h('div', {}, e.d.slice(5).replace('-', '.'))))];
  }
  const examSection = (state) => h('div', { class: 'two section' },
    h('section', {}, h('h2', {}, '누적 평가'), chart(state.exams.slice(-6), `학습한 날이 ${S.EXAM_EVERY}일 쌓이고 배운 개념이 ${S.EXAM_MIN}개를 넘으면 첫 평가가 열립니다.`)),
    h('section', {}, h('h2', {}, '모의고사'), chart(state.mocks.slice(-6), '아직 본 모의고사가 없습니다.')));

  function calendar(state, now) {
    const [y, mo, d] = now.split('-').map(Number), wd = (new Date(y, mo - 1, d).getDay() + 6) % 7; // 월요일부터
    const cells = Array.from({ length: 35 }, (_, i) => AWSQ.dates.addDays(now, i - 28 - wd));
    return h('section', { class: 'section' }, h('h2', {}, '최근 5주'), h('p', { class: 'soft' }, '색이 있는 날에 문제를 풀었고, 진한 날은 두 세트 이상 풀었습니다.'),
      h('div', { class: 'days' }, ['월', '화', '수', '목', '금', '토', '일'].map((x) => h('b', {}, x)), cells.map((c) => {
        const v = state.days[c] || { sets: 0, n: 0 };
        return h('span', { class: c > now ? 'future' : v.sets > 1 ? 'on2' : v.n ? 'on' : null, title: v.n ? `${c}: ${v.n}문제` : c }, Number(c.slice(8)), v.n ? h('span', { class: 'sr' }, `일 ${v.n}문제`) : null);
      })));
  }

  /* ---------- 설정 ---------- */

  function settings(app, main) {
    const s = app.state.settings, exams = AWSQ.manifest.exams, me = exams[app.prefs.exam];
    const choose = (label, value, entries, set) => {
      const el = h('select', { class: 'field' }, entries.map(([v, t]) => h('option', { value: String(v) }, t)));
      el.value = String(value);
      el.addEventListener('change', () => set(typeof entries[0][0] === 'number' ? Number(el.value) : el.value));
      return h('label', {}, h('span', {}, label), el);
    };
    const keep = (k) => (v) => { s[k] = v; app.save(); };
    const status = h('p', { role: 'status', class: 'after-s' });
    const say = (text) => { status.textContent = text; };
    const swap = async (next, message) => {
      if (!app.db.backup(app.allStates())) { say('지금 기록을 백업하지 못해 멈췄습니다. 먼저 내보내기를 해 주세요.'); return; }
      const ok = app.replaceStates(next);
      app.render();
      if (ok) app.notify(message);
    };
    const about = (states) => Object.entries(states).map(([e, st]) => `${exams[e].code} 배운 개념 ${Object.values(st.cards).filter((c) => c.box > 0).length}개, 문제 기록 ${st.log.length}건`).join(' / ');

    // 읽지 못한 기록이 남아 있으면 백업과 덮어쓰기로 잃을 수 있어 먼저 내려받게 한다.
    const safe = () => { const ok = app.checkLost(); if (!ok) say('읽지 못한 기록이 있어 멈췄습니다. 화면 맨 위에서 원래 기록을 먼저 내려받아 주세요.'); return ok; };
    const importFile = () => safe() && pickFile(async (text) => {
      let next;
      try { next = AWSQ.store.unpack(JSON.parse(text)); } catch (e) { say(e instanceof SyntaxError ? 'JSON 형식이 아닙니다. 내보낸 파일이 맞는지 확인해 주세요.' : e.message); return; }
      if (await confirm('이 기록으로 바꿀까요?', `파일에 든 기록: ${about(next)}. 지금 기록은 백업해 두므로 한 번 되돌릴 수 있습니다.`, '가져오기')) swap(next, '기록을 가져왔습니다.');
    });
    const undo = async () => {
      if (!safe()) return;
      let prev;
      try { prev = app.db.restore(); } catch (e) { say(e.message); return; }
      if (prev && await confirm('이전 기록으로 되돌릴까요?', `백업된 기록: ${about(prev)}.`, '되돌리기')) swap(prev, '이전 기록으로 되돌렸습니다.');
    };
    const reset = async () => {
      if (!safe()) return;
      if (await confirm(`${me.code} 기록을 초기화할까요?`, '이 시험의 복습 일정, 문제 기록, 모의고사 결과, 설정이 지워집니다. 다른 시험의 기록은 그대로입니다. 한 번 되돌릴 수 있게 백업합니다.', '초기화', true)) swap({ [app.prefs.exam]: AWSQ.store.fresh() }, `${me.code} 기록을 초기화했습니다.`);
    };
    const carry = app.carryOver();

    main.replaceChildren(h('div', { class: 'wrap narrow' }, h('h1', {}, '설정'),
      h('div', { class: 'after' },
        h('section', { class: 'section' }, h('h2', {}, `${me.code} 출제`), h('div', { class: 'form' },
          choose('한 세트의 시험형 문제', s.mix, [['less', '적게 (10문제 중 3~4개)'], ['normal', '보통 (5~6개)'], ['more', '많이 (7~8개)']], keep('mix')),
          choose('개념형 가운데 직접 쓰는 문제', s.written, [['few', '적게 (1~2개, 긴 글 없음)'], ['normal', '보통 (2~3개)'], ['many', '많이 (3~5개)']], keep('written')),
          choose('목표 정답률', s.target, [[0.8, '80%: 새 개념을 더 빨리'], [0.85, '85%: 기본'], [0.9, '90%: 천천히, 더 확실하게']], keep('target')))),
        h('section', { class: 'section' }, h('h2', {}, '화면'), h('div', { class: 'form' },
          choose('시험형 문제의 언어', app.prefs.lang, [['ko', '한국어'], ['en', '영어']], (v) => app.setLang(v)),
          choose('화면 색', app.prefs.theme, [['auto', '기기 설정 따르기'], ['light', '밝게'], ['dark', '어둡게']], (v) => { app.prefs.theme = v; app.savePrefs(); app.theme(); }))),
        h('section', { class: 'section' }, h('h2', {}, '진단 평가'),
          h('p', { class: 'soft' }, `아직 배우지 않은 개념에서 과제마다 두 문제씩 냅니다. 확신하고 맞힌 개념은 복습으로 넘기고, 약한 과제를 먼저 엽니다.`),
          h('div', { class: 'row' }, button(app.state.diag ? '진단 평가 다시 보기' : '진단 평가 보기', () => app.start('diag'), '', { disabled: !!app.state.session })),
          app.state.session ? h('p', { class: 'small soft after-s' }, '풀던 세트를 마치면 볼 수 있습니다.') : null),
        carry.ids.length ? h('section', { class: 'section' }, h('h2', {}, '다른 시험에서 익힌 개념'),
          h('p', { class: 'soft' }, `${exams[carry.from].code}에서 이미 익힌 개념 가운데 ${carry.ids.length}개가 이 시험에도 나옵니다. 처음부터 배우지 않고 며칠 뒤 복습부터 시작할 수 있습니다.`),
          h('div', { class: 'row' }, button(`${carry.ids.length}개 가져오기`, () => { app.applyCarry(carry.ids); app.render(); app.notify(`${carry.ids.length}개를 복습 단계로 옮겼습니다.`); }))) : null,
        h('section', { class: 'section' }, h('h2', {}, '학습 기록'),
          h('p', { class: 'soft' }, '기록은 이 브라우저에만 저장되고 서버로 보내지 않습니다. 방문 기록을 지우거나 다른 기기로 옮기기 전에 내보내 두세요. 파일 하나에 두 시험의 기록이 모두 들어갑니다.'),
          h('div', { class: 'row' }, button('기록 내보내기', () => { download(`aws-quiz-${app.today()}.json`, AWSQ.store.pack(app.allStates(true), app.today())); say('파일을 내려받았습니다.'); }, 'main'),
            button('기록 가져오기', importFile), app.db.hasBackup() ? button('이전 기록으로 되돌리기', undo) : null, button('이 시험 초기화', reset, 'danger')), status))));
  }

  /* ---------- 출처 ---------- */

  function about(app, main) {
    const { sources, exams } = AWSQ.manifest;
    main.replaceChildren(h('div', { class: 'wrap narrow prose' }, h('h1', {}, '문제 출처와 라이선스'),
      h('p', { class: 'after-s' }, '이 사이트는 Amazon Web Services와 관계가 없는 비공식 학습 사이트입니다. 실제 시험 문제를 싣지 않으며, 만든 이가 직접 썼다고 밝히고 라이선스를 공개한 연습 문제만 씁니다.'),
      h('h2', {}, '문제 은행'),
      sources.map((s) => h('div', { class: 'callout source' },
        h('h3', {}, link(`https://github.com/${s.repo}`, s.title)),
        h('p', {}, `${exams[s.exam].code} ${s.n}문제 · 만든 이 ${s.author} · `, link(s.licenseUrl, s.license), ' · ', h('a', { href: s.file, target: '_blank' }, '라이선스 전문')),
        h('p', { class: 'small soft' }, `가져온 판: `, link(`https://github.com/${s.repo}/tree/${s.commit}`, s.commit.slice(0, 12)), `. 바꾼 점: ${s.lang ? '포르투갈어로 쓰인 문제와 보기별 해설을 영어와 한국어로 번역하고, 개념을 연결했습니다.' : '한국어로 번역하고, 해설을 보기별로 다시 쓰고, 과제와 개념을 연결했습니다.'}${s.fixed ? ` 공식 문서를 근거로 ${s.fixed}문제의 ${s.answers ? '정답이나 ' : ''}내용을 고쳤습니다.` : ''}${s.off ? ` 지금의 AWS와 맞지 않는 ${s.off}문제는 내지 않습니다.` : ''}`))),
      h('p', { class: 'after-s' }, '문제와 번역, 해설은 모두 출처와 같은 MIT 라이선스를 따릅니다. 다시 쓸 때는 원저자의 저작권 표시와 라이선스를 함께 남겨 주세요.'),
      h('h2', {}, '이 사이트가 만든 부분'),
      h('p', {}, '프로그램, 개념 글, 비교표, 연결 문제는 MIT 라이선스로 공개합니다. 개념 글은 quizmill의 개념 카드(MIT)와 AWS 공식 문서를 참고해 새로 썼습니다. ', h('a', { href: 'licenses/site-MIT.txt', target: '_blank' }, '라이선스 전문'), ' · ', link(AWSQ.exam.REPO, 'GitHub 저장소')),
      h('p', { class: 'after-s' }, '시험 영역과 비중, 과제 구분은 AWS가 공개한 시험 안내서를 따랐습니다: ', Object.values(exams).flatMap((e, i) => [i ? ', ' : '', link(e.guide, e.code)]), '. AWS와 서비스 이름은 Amazon.com, Inc. 또는 그 계열사의 상표입니다.'),
      h('h2', {}, '정답이 틀릴 수 있습니다'),
      h('p', {}, '번역과 해설, 정답 검토에 AI를 썼고 모든 문제를 사람이 확인하지는 않았습니다. AWS 서비스도 계속 바뀝니다. 이상한 문제는 해설 아래의 ‘오류 신고’로 알려 주세요. 최종 기준은 언제나 AWS 공식 문서입니다.'),
      h('h2', {}, '글꼴'),
      h('p', {}, link('https://github.com/orioncactus/pretendard', 'Pretendard'), '(SIL Open Font License 1.1)에서 필요한 글자만 남기고 이름을 AWSQ Sans로 바꿔 씁니다. ', h('a', { href: 'licenses/pretendard.txt', target: '_blank' }, '라이선스 전문')),
      h('h2', {}, '개인정보'),
      h('p', {}, '로그인이 없고 학습 기록을 밖으로 보내지 않습니다. 기록은 이 브라우저의 저장 공간에만 있습니다.')));
  }

  AWSQ.pages = { home, today, bank, concepts, record, settings, about };
})(globalThis);
