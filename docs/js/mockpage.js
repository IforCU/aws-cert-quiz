/* 모의고사 화면: 안내 → 문제 풀이(시간, 답안지) → 채점 결과 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const { h, button, pct, clock, minutes, confirm } = AWSQ.ui;
  const M = AWSQ.mock;

  let tick = null, keys = null;
  const stop = () => { clearInterval(tick); tick = null; keys = null; };
  document.addEventListener('keydown', (e) => {
    if (!keys || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    keys(e);
  });

  /* ---------- 안내 ---------- */

  function intro(app, main) {
    const { info } = app.dict, st = app.state, m = st.mock, plan = M.blueprint(info);
    const reserved = app.dict.questions.filter((q) => q.m && !q.off), left = reserved.filter((q) => !st.seen[q.id]).length;
    const begin = () => { st.mock = M.start(app.dict, st, app.today(), Math.random, Date.now()); app.save(); app.go('mock-run'); };
    const list = st.mocks.slice().reverse();
    main.replaceChildren(h('div', { class: 'wrap' },
      h('h1', {}, `${info.code} 모의고사`),
      h('p', { class: 'lead-text' }, `${info.questions}문제를 ${info.minutes}분 안에 풉니다. 실제 시험처럼 풀이 중에는 정답을 보여 주지 않고, 복수 정답은 모두 맞혀야 인정합니다.`),
      h('div', { class: 'row after' }, m ? button(`이어서 풀기 (남은 시간 ${clock(M.left(m, Date.now()))})`, () => app.go('mock-run'), 'main') : button('모의고사 시작', begin, 'main'),
        st.lastMock && !m ? button('지난 결과 보기', () => app.go('mock-result')) : null),
      h('p', { class: 'small soft after-s' }, '시작하면 창을 닫아도 시간이 계속 갑니다. 시간이 끝나면 고른 답까지만 채점합니다.'),
      h('div', { class: 'two after' },
        h('section', {}, h('h2', {}, '영역별 문제 수'), h('div', { class: 'items' }, info.domains.map(([id, name, w]) => h('div', { class: 'line' }, h('span', {}, `${id}. ${name}`), h('b', { class: 'num' }, `${plan[id]}문제`), h('span', { class: 'soft small num' }, `${w}%`))))),
        h('section', {}, h('h2', {}, '문제는 이렇게 고릅니다'),
          h('p', {}, `모의고사에만 쓰는 문제 ${reserved.length}개를 따로 떼어 두었습니다. 지금 처음 보는 문제가 ${left}개 남아 있어 ${Math.floor(left / info.questions)}회분을 새 문제로 볼 수 있습니다.`),
          h('p', { class: 'after-s' }, '다 쓴 뒤에는 가장 오래전에 푼 문제부터 냅니다. 한 번 푼 문제는 오늘의 학습과 문제 은행에도 나옵니다.'),
          h('p', { class: 'after-s soft small' }, '실제 시험의 점수(100~1,000점) 환산식은 공개되지 않아 점수 대신 정답률을 보여 줍니다. 합격선 720점을 정답률 72%로 읽으면 안 됩니다.'))),
      h('section', { class: 'section after' }, h('h2', {}, '지난 모의고사'),
        list.length ? h('div', { class: 'scroll' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['날짜', '맞은 문제', '정답률', '걸린 시간', '처음 본 문제'].map((x, i) => h('th', { scope: 'col', class: i ? 'r' : null }, x)))),
          h('tbody', {}, list.map((r) => h('tr', {}, h('td', {}, r.d), h('td', { class: 'r' }, `${r.ok}/${r.n}`), h('td', { class: 'r' }, pct(r.ok / r.n)), h('td', { class: 'r' }, minutes(r.ms)), h('td', { class: 'r' }, `${r.fresh}개`))))))
          : h('p', { class: 'soft' }, '아직 본 모의고사가 없습니다. 단원을 절반쯤 배운 뒤에 보면 약한 영역이 더 잘 드러납니다.'))));
  }

  /* ---------- 풀이 ---------- */

  function finish(app) {
    const m = app.state.mock;
    const { record } = M.finish(m, app.dict, app.state, Date.now());
    app.state.lastMock = m;
    app.state.mock = null;
    app.save();
    app.lastMock = record;
    app.go('mock-result');
  }

  function run(app, main) {
    stop();
    const m = app.state.mock;
    if (!m) return app.go('mock');
    if (M.left(m, Date.now()) <= 0) { app.notify('시간이 끝나 고른 답까지 채점했습니다.'); return finish(app); }

    const timer = h('b', { class: 'num', role: 'timer' });
    const body = h('div', {}), sheet = h('div', { class: 'sheet' });
    const count = h('p', { class: 'small soft' });
    let saved = true;
    const save = () => { saved = app.save(); };

    const submit = async () => {
      const blank = m.answers.filter((r) => !r.length).length, marks = m.marks.filter(Boolean).length;
      const text = [blank ? `답하지 않은 문제가 ${blank}개 있습니다.` : '모든 문제에 답했습니다.', marks ? `다시 보기로 표시한 문제는 ${marks}개입니다.` : '', '제출하면 답을 바꿀 수 없습니다.'].filter(Boolean).join(' ');
      if (await confirm('모의고사를 제출할까요?', text, '제출하기') && app.state.mock === m) finish(app);
    };
    const go = (i) => { if (i < 0 || i >= m.items.length) return; m.pos = i; save(); draw(true); };
    const pick = (i) => { M.choose(m, m.pos, i); save(); draw(); };

    const drawSheet = () => {
      sheet.replaceChildren(...m.items.map((_, i) => h('button', {
        type: 'button', class: `oval num ${m.answers[i].length ? 'filled' : ''} ${m.marks[i] ? 'marked' : ''} ${i === m.pos ? 'now' : ''}`,
        'aria-label': `${i + 1}번${m.answers[i].length ? ', 답함' : ', 답 안 함'}${m.marks[i] ? ', 다시 보기' : ''}`, 'aria-current': i === m.pos ? 'true' : null, onclick: () => go(i),
      }, i + 1)));
      count.textContent = `${m.answers.filter((r) => r.length).length}/${m.items.length} 답함${saved ? '' : ' · 저장하지 못했습니다'}`;
    };
    const draw = (top) => {
      const i = m.pos, x = m.items[i], q = app.dict.qs.get(x.qid);
      const active = document.activeElement && document.activeElement.classList.contains('option') ? [...body.querySelectorAll('.option')].indexOf(document.activeElement) : -1;
      body.replaceChildren(
        h('h1', { class: 'sr', tabindex: '-1' }, `${i + 1}번 문제`),
        AWSQ.exam.render(app, { q, order: x.order, response: m.answers[i], reveal: false, label: `${i + 1}번`, redraw: () => draw(), onPick: pick }),
        h('div', { class: 'mock-nav' },
          button('이전', () => go(i - 1), '', { disabled: i === 0 }),
          button(m.marks[i] ? '표시 지우기' : '다시 보기 표시', () => { m.marks[i] = m.marks[i] ? 0 : 1; save(); draw(); }, 'quiet', { 'aria-pressed': String(!!m.marks[i]) }),
          i + 1 < m.items.length ? button('다음', () => go(i + 1), 'main') : button('제출하기', submit, 'main')));
      drawSheet();
      if (top) { body.querySelector('h1').focus({ preventScroll: true }); window.scrollTo(0, 0); } else if (active >= 0) body.querySelectorAll('.option')[active].focus({ preventScroll: true });
    };

    main.replaceChildren(h('div', { class: 'mock-bar' }, h('div', { class: 'mock-bar-in' }, h('span', {}, '남은 시간 ', timer), count, button('제출', submit, 'small'))),
      h('div', { class: 'wrap mock' }, body, h('aside', { 'aria-label': '답안지' }, h('h2', {}, '답안지'), h('p', { class: 'small soft' }, '칸을 누르면 그 문제로 갑니다. 테두리가 굵은 칸은 다시 볼 문제입니다.'), sheet)));
    draw(true);
    keys = (e) => {
      const n = Number(e.key) - 1, x = m.items[m.pos];
      if (x.order[n] !== undefined) { e.preventDefault(); pick(x.order[n]); } else if (e.key === 'ArrowRight') go(m.pos + 1); else if (e.key === 'ArrowLeft') go(m.pos - 1);
    };
    const show = () => {
      const left = M.left(m, Date.now());
      timer.textContent = clock(left);
      timer.classList.toggle('late', left < 10 * 60000);
      if (left <= 0) { stop(); app.notify('시간이 끝나 고른 답까지 채점했습니다.'); finish(app); }
    };
    show();
    tick = setInterval(show, 500);
  }

  /* ---------- 결과 ---------- */

  let filter = 'wrong';

  function result(app, main) {
    const m = app.state.lastMock, record = app.state.mocks[app.state.mocks.length - 1];
    if (!m || !record || !M.valid(m, app.dict)) return app.go('mock');
    const names = new Map(app.dict.info.domains.map(([id, name]) => [id, name])), tasks = new Map(app.dict.tasks);
    const rows = m.items.map((x, i) => { const q = app.dict.qs.get(x.qid), r = m.answers[i]; return { i, x, q, r, ok: r.length === q.a.length && q.a.every((k) => r.includes(k)) }; });
    const heading = h('h1', { tabindex: '-1' }, '모의고사 결과');
    const fact = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
    const meter = (label, v) => h('div', { class: 'hrow' }, h('span', {}, label), h('div', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${v.ok / v.n * 100}%` })), h('span', { class: 'right small num' }, `${pct(v.ok / v.n)} (${v.ok}/${v.n})`));
    const weak = Object.entries(record.byTask).filter(([, v]) => v.n >= 2 && v.ok / v.n < 0.6).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).slice(0, 4);

    const list = h('div', { class: 'items' });
    const drawList = () => list.replaceChildren(...rows.filter((r) => (filter === 'all' ? true : filter === 'wrong' ? !r.ok : m.marks[r.i])).map((r) => {
      const el = h('details', { class: 'item' }, h('summary', {},
        h('span', {}, h('b', {}, `${r.i + 1}번`), h('small', {}, `${r.q.t} ${tasks.get(r.q.t)} · ${r.q.c.map((id) => app.dict.byId.get(id).term).join(', ')}`)),
        h('span', { class: `verdict ${r.ok ? 'good' : 'bad'}` }, r.ok ? '정답' : r.r.length ? '오답' : '답 안 함')));
      el.addEventListener('toggle', () => {
        if (!el.open || el.children.length > 1) return;
        const box = h('div', { class: 'item-body' });
        const draw = () => box.replaceChildren(AWSQ.exam.render(app, { q: r.q, order: r.x.order, response: r.r, reveal: true, redraw: draw }));
        draw();
        el.append(box);
      });
      return el;
    }), rows.some((r) => (filter === 'all' ? true : filter === 'wrong' ? !r.ok : m.marks[r.i])) ? '' : h('p', { class: 'callout' }, '해당하는 문제가 없습니다.'));
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '보여 줄 문제' }, [['wrong', '틀린 문제'], ['marked', '표시한 문제'], ['all', '모두']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: (e) => {
      filter = k;
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      drawList();
    } }, t)));
    drawList();

    main.replaceChildren(h('div', { class: 'wrap narrow' }, heading,
      h('p', { class: 'score' }, h('b', { class: 'num' }, record.ok), h('span', { class: 'soft' }, `/ ${record.n}문제, 정답률 ${pct(record.ok / record.n)}`)),
      h('dl', { class: 'facts' }, fact('걸린 시간', minutes(record.ms)), fact('답 안 한 문제', `${record.blank}개`), fact('처음 본 문제', `${record.fresh}개`)),
      record.fresh < record.n ? h('p', { class: 'small soft after-s' }, `전에 풀어 본 문제가 ${record.n - record.fresh}개 들어 있어 실제 실력보다 높게 나왔을 수 있습니다.`) : null,
      h('section', { class: 'section after' }, h('h2', {}, '영역별 정답률'), Object.entries(record.byDomain).sort().map(([d, v]) => meter(`${d}. ${names.get(d)}`, v))),
      weak.length ? h('div', { class: 'callout after' }, h('h3', {}, '먼저 볼 과제'), h('p', {}, weak.map(([t, v]) => `${t} ${tasks.get(t)}(${v.ok}/${v.n})`).join(', '), '. 배운 개념 가운데 틀린 것은 내일 복습에 넣었습니다.')) : null,
      h('div', { class: 'row after' }, button('오늘의 학습으로', () => app.go('today'), 'main'), button('모의고사 안내로', () => app.go('mock'))),
      h('section', { class: 'section after' }, h('h2', {}, '문제 다시 보기'), h('div', { class: 'after-s' }, seg), list)));
    heading.focus();
  }

  AWSQ.mockpage = { intro, run, result, stop };
})(globalThis);
