/* 학습 화면: 새 개념 카드 → 문제 → 정답과 풀이 → 결과 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const { h, button, pct, dateText, termBody, comparisonTable } = AWSQ.ui;
  const S = AWSQ.session, Q = AWSQ.questions, C = AWSQ.control;

  const TITLE = { daily: '오늘의 학습', diag: '진단 평가', exam: '누적 평가', drill: '골라 풀기' };
  const INTRO = {
    diag: '이미 아는 개념을 찾는 평가입니다. 모르는 문제는 추측하지 말고 ‘모르겠어요’를 누르세요. 정답은 끝난 뒤에 보여 드립니다.',
    exam: '지금까지 배운 개념에서 시험형 문제만 냅니다. 힌트는 없고 정답은 끝난 뒤에 보여 드립니다.',
  };
  const RESULT = { correct: ['good', '정답'], partial: ['half', '부분 정답'], wrong: ['bad', '오답'] };
  const CONF = [['sure', '확실해요', 'A'], ['unsure', '헷갈려요', 'S'], ['guess', '찍었어요', 'D']];
  // 풀면서 바로 정답을 보여 주는 세트
  const OPEN = new Set(['daily', 'drill']);

  let keys = null;   // 현재 화면의 단축키 처리 함수
  let timer = null;  // 화면을 보고 있던 시간만 잰다
  const startTimer = () => { timer = { sum: 0, from: document.hidden ? null : performance.now() }; };
  const readTimer = () => Math.min(600000, Math.round(timer.sum + (timer.from === null ? 0 : performance.now() - timer.from)));
  document.addEventListener('visibilitychange', () => {
    if (!timer) return;
    if (document.hidden) { if (timer.from !== null) timer.sum += performance.now() - timer.from; timer.from = null; } else timer.from = performance.now();
  });
  document.addEventListener('keydown', (e) => {
    if (!keys || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    keys(e);
  });

  const inField = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  const onControl = (e) => /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName);

  function open(app, main) {
    keys = null;
    timer = null;
    const s = app.state.session;
    if (!s) return app.go('today');
    // 풀던 중 자정을 넘기면 그 뒤에 푼 문제는 새 날짜로 기록한다. 이미 채점한 문제는 푼 날짜를 지킨다.
    if (!s.answers[s.pos]) s.date = app.today();
    if (s.studied < s.study.length) return flashcard(app, main, s);
    if (!S.current(s)) return finish(app, main, s);
    return question(app, main, s);
  }
  const close = () => { keys = null; timer = null; };

  function frame(app, s, label, ...body) {
    return h('div', { class: 'wrap narrow' },
      h('div', { class: 'quiz-top' }, h('p', { class: 'soft' }, label), button('나중에 이어서', () => app.go('today'), 'quiet')), ...body);
  }

  /* ---------- 새 개념 카드 ---------- */

  function flashcard(app, main, s) {
    const t = app.dict.byId.get(s.study[s.studied]);
    const n = `새 개념 ${s.studied + 1}/${s.study.length}`;
    const last = s.studied + 1 === s.study.length;
    const next = () => { s.studied += 1; app.save(); app.render(); };
    const name = () => h('h1', { class: 'name', tabindex: '-1' }, t.term);
    const en = () => (t.en && t.en !== t.term ? h('p', { class: 'en', lang: 'en' }, t.en) : null);
    const show = () => {
      const heading = name();
      main.replaceChildren(frame(app, s, n,
        h('div', { class: 'card flash' }, heading, en(), termBody(app, t, { name: false, link: false })),
        h('div', { class: 'next' }, button(last ? '문제 풀기' : '다음 개념', next, 'main'))));
      keys = (e) => { if (e.key === 'Enter' && !onControl(e)) { e.preventDefault(); next(); } };
      heading.focus();
      window.scrollTo(0, 0);
    };
    const heading = name();
    main.replaceChildren(frame(app, s, n,
      h('div', { class: 'card flash' }, h('div', { class: 'front' }, heading, en(), h('p', { class: 'soft' }, '무엇이고 언제 쓰는지 먼저 떠올려 보세요.'))),
      h('div', { class: 'next' }, button('뜻 보기', show, 'main'))));
    keys = (e) => { if ((e.key === 'Enter' || e.key === ' ') && !onControl(e)) { e.preventDefault(); show(); } };
    heading.focus();
    window.scrollTo(0, 0);
  }

  /* ---------- 문제 ---------- */

  function steps(s) {
    const main = s.items.filter((q) => q.kind !== 'retry').length;
    const range = s.pos < main ? [0, main] : [main, s.items.length];
    return h('div', { class: 'steps', 'aria-hidden': 'true' }, s.items.slice(...range).map((_, k) => {
      const i = k + range[0], a = s.answers[i];
      return h('i', { class: i === s.pos ? 'now' : a ? (OPEN.has(s.kind) ? RESULT[a.result][0] : 'done') : null });
    }));
  }

  function progressLabel(s) {
    const main = s.items.filter((x) => x.kind !== 'retry').length;
    if (S.current(s).kind === 'retry') return `다시 맞히기 ${s.pos - main + 1}/${s.items.length - main}`;
    return `${TITLE[s.kind]} ${s.pos + 1}/${main}`;
  }

  const tagOf = (q) => `${Q.LEVELS[q.level]} · ${Q.FORMATS[q.format].label}`;

  function question(app, main, s) {
    const q = S.current(s);
    const a = s.answers[s.pos];
    if (a) return feedback(app, main, s, q, a);

    startTimer();
    const quiet = !OPEN.has(s.kind), isExam = q.ui === 'exam';
    let value = null, hinted = false;
    const heading = h('h1', { class: isExam ? 'sr' : 'ask', tabindex: '-1' }, isExam ? progressLabel(s) : q.prompt);
    const confBtns = CONF.map(([id, label, key]) => button([label, h('kbd', { 'aria-hidden': 'true' }, key)], () => submit(id), id === 'sure' ? 'main' : '', { disabled: true }));
    const ready = (v) => { value = v; confBtns.forEach((b) => { b.disabled = v === null; }); };
    const submit = (conf) => {
      if (conf !== 'skip' && value === null) return;
      s.date = app.today();
      S.answer(s, app.dict, value, { conf, hint: hinted, ms: readTimer() });
      if (quiet) S.commit(s, app.dict, app.state, Math.random, Date.now());
      app.save();
      app.render();
    };
    const input = INPUT[q.ui](q, ready, () => confBtns[0].focus(), app);

    const hintBox = h('div', { 'aria-live': 'polite' });
    const canHint = !quiet && (q.hint || q.ui === 'choice' || (isExam && q.need === 1 && q.order.length > 3) || (q.keywords && q.keywords.length));
    const hintBtn = canHint ? button('힌트 보기', () => {
      hinted = true;
      hintBtn.disabled = true;
      let text;
      if (q.ui === 'choice') {
        input.cut(Q.shuffle(Math.random, q.options.map((_, i) => i).filter((i) => i !== q.answer)).slice(0, 2));
        text = '틀린 보기 두 개를 지웠습니다.';
      } else if (isExam) {
        input.cut(Q.shuffle(Math.random, q.order.filter((i) => !app.dict.qs.get(q.qid).a.includes(i))).slice(0, 1));
        text = '틀린 보기 하나를 지웠습니다.';
      } else if (q.ui === 'essay') text = `이런 말을 넣어 보세요: ${q.keywords.slice(0, 2).map((g) => g[0]).join(', ')}`;
      else text = q.ui === 'ox' ? `뜻: ${q.hint}` : `첫소리: ${q.hint}`;
      hintBox.append(h('p', { class: 'hint' }, text));
    }, 'quiet') : h('span', {});

    main.replaceChildren(frame(app, s, progressLabel(s), steps(s),
      q.kind === 'retry' && s.items[s.pos - 1].kind !== 'retry' ? h('p', { class: 'callout lead' }, '틀렸거나 찍은 개념을 다른 문제로 다시 풉니다. 맞힐 때까지 한 개념에 세 번까지 나오고, 점수에는 들어가지 않습니다.') : null,
      INTRO[s.kind] && s.pos === 0 ? h('p', { class: 'callout lead' }, INTRO[s.kind]) : null,
      isExam ? heading : [h('p', { class: 'tag' }, tagOf(q)), heading],
      q.body ? h('p', { class: 'passage' }, q.body) : null,
      input.el, hintBox,
      h('div', { class: 'submit' },
        h('p', { id: 'conf-label' }, '얼마나 확신하나요? 누르면 제출됩니다.'),
        h('div', { class: 'conf', role: 'group', 'aria-labelledby': 'conf-label' }, confBtns),
        h('div', { class: 'extra' }, hintBtn, button('모르겠어요', () => submit('skip'), 'quiet')))));

    keys = (e) => {
      if (inField(e)) return;
      const k = e.key.toLowerCase();
      const conf = CONF.find((c) => c[2].toLowerCase() === k || { ㅁ: 'A', ㄴ: 'S', ㅇ: 'D' }[k] === c[2]);
      if (input.key && input.key(k)) e.preventDefault();
      else if (conf && value !== null) { e.preventDefault(); submit(conf[0]); }
    };
    (input.focus || heading).focus();
    window.scrollTo(0, 0);
  }

  // 유형별 입력. { el, focus?, key?(k), cut?(idx[]) }
  const INPUT = {
    exam(q, ready, done, app) {
      const item = app.dict.qs.get(q.qid), box = h('div', {});
      let picked = [], cut = [];
      const draw = (focusAt) => {
        box.replaceChildren(AWSQ.exam.render(app, { q: item, order: q.order, response: picked, reveal: false, label: tagOf(q), redraw: () => draw(), onPick: (i) => choose(i) }));
        box.querySelectorAll('.option').forEach((b, n) => { if (cut.includes(q.order[n])) { b.disabled = true; b.classList.add('cut'); } });
        if (focusAt !== undefined) box.querySelectorAll('.option')[focusAt].focus({ preventScroll: true });
      };
      const choose = (i) => {
        if (cut.includes(i)) return;
        if (q.need === 1) picked = picked[0] === i ? [] : [i];
        else if (picked.includes(i)) picked = picked.filter((x) => x !== i);
        else if (picked.length < q.need) picked = [...picked, i];
        draw(q.order.indexOf(i));
        ready(picked.length === q.need ? picked.slice() : null);
      };
      draw();
      return {
        el: box,
        key: (k) => { const i = q.order[Number(k) - 1]; if (i === undefined) return false; choose(i); return true; },
        cut: (list) => { cut = list; picked = picked.filter((i) => !list.includes(i)); draw(); ready(picked.length === q.need ? picked.slice() : null); },
      };
    },
    choice(q, ready) {
      const btns = q.options.map((o, i) => h('button', { type: 'button', class: 'option', 'aria-pressed': 'false', onclick: () => choose(i) }, h('span', { class: 'n' }, i + 1), h('span', { class: 'text' }, o.text)));
      const choose = (i) => { btns.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); ready(i); };
      return {
        el: h('div', { class: 'options', role: 'group', 'aria-label': '보기' }, btns),
        key: (k) => { const i = Number(k) - 1; if (btns[i] && !btns[i].disabled) { choose(i); return true; } return false; },
        cut: (list) => list.forEach((i) => {
          btns[i].disabled = true;
          btns[i].classList.add('cut');
          if (btns[i].getAttribute('aria-pressed') === 'true') { btns[i].setAttribute('aria-pressed', 'false'); ready(null); }
        }),
      };
    },
    ox(q, ready) {
      const btns = [true, false].map((v) => h('button', { type: 'button', class: 'option', 'aria-pressed': 'false', 'aria-label': v ? 'O, 맞다' : 'X, 틀리다', onclick: () => choose(v) }, v ? 'O' : 'X'));
      const choose = (v) => { btns.forEach((b, j) => b.setAttribute('aria-pressed', String((j === 0) === v))); ready(v); };
      return { el: h('div', { class: 'options ox', role: 'group', 'aria-label': '보기' }, btns), key: (k) => {
        if ('o1ㅐ'.includes(k)) { choose(true); return true; }
        if ('x2ㅌ'.includes(k)) { choose(false); return true; }
        return false;
      } };
    },
    text(q, ready, done) {
      const el = h('input', { class: 'field answer-in', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': '답', placeholder: q.format === 'cloze' ? '빈칸에 들어갈 말' : '개념 이름(한글이나 영문)' });
      el.addEventListener('input', () => ready(el.value.trim() ? el.value : null));
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && el.value.trim()) { e.preventDefault(); done(); } });
      return { el, focus: el };
    },
    essay(q, ready) {
      const el = h('textarea', { class: 'field answer-in', 'aria-label': '답', placeholder: '아는 만큼 문장으로 써 보세요.' });
      el.addEventListener('input', () => ready(el.value.trim() ? el.value : null));
      return { el, focus: el };
    },
    classify(q, ready) {
      const picked = q.rows.map(() => null);
      const rows = q.rows.map((r, i) => {
        const btns = q.sides.map((name, side) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => {
          picked[i] = side;
          btns.forEach((b, j) => b.setAttribute('aria-pressed', String(j === side)));
          ready(picked.includes(null) ? null : picked.slice());
        } }, name));
        return h('div', { class: 'sort-row' }, h('div', {}, h('small', {}, r.label), r.text), h('div', { class: 'seg', role: 'group', 'aria-label': `${r.label}: ${r.text}` }, btns));
      });
      return { el: h('div', { class: 'sort' }, rows) };
    },
    match(q, ready) {
      const selects = q.left.map((l) => h('select', { class: 'field', 'aria-label': `${l.text}에 이어질 ${q.heads[1]}` },
        h('option', { value: '' }, `${q.heads[1]} 고르기`), q.right.map((r, i) => h('option', { value: String(i) }, r))));
      selects.forEach((el) => el.addEventListener('change', () => {
        // 한 항목은 한 번만 쓴다. 다른 줄에서 이미 고른 것이면 그 줄을 비운다.
        selects.forEach((o) => { if (o !== el && o.value === el.value) o.value = ''; });
        ready(selects.some((o) => o.value === '') ? null : selects.map((o) => Number(o.value)));
      }));
      return { el: h('div', { class: 'sort' }, q.left.map((l, i) => h('div', { class: 'sort-row match' }, h('b', {}, l.text), selects[i]))) };
    },
  };

  /* ---------- 정답과 풀이 ---------- */

  const answerText = (q) => {
    switch (q.ui) {
      case 'choice': return q.options[q.answer].text;
      case 'ox': return q.answer ? 'O' : 'X';
      case 'text': return q.shown;
      default: return '';
    }
  };

  function reviewAnswer(app, q, a) {
    const r = a.response;
    if (q.ui === 'exam') {
      const box = h('div', {}), item = app.dict.qs.get(q.qid);
      const draw = () => box.replaceChildren(AWSQ.exam.render(app, { q: item, order: q.order, response: r || [], reveal: true, label: tagOf(q), redraw: draw }));
      draw();
      return box;
    }
    if (q.ui === 'choice') {
      return h('div', { class: 'options' }, q.options.map((o, i) => h('div', { class: `option ${i === q.answer ? 'is-good' : i === r ? 'is-bad' : ''}` },
        h('span', { class: 'n' }, i + 1), h('span', { class: 'text' }, o.text), i === q.answer ? h('span', { class: 'mark' }, '정답') : i === r ? h('span', { class: 'mark' }, '내 답') : null)));
    }
    if (q.ui === 'ox') {
      return h('div', { class: 'options ox' }, [true, false].map((v) => h('div', { class: `option ${v === q.answer ? 'is-good' : v === r ? 'is-bad' : ''}` },
        v ? 'O' : 'X', v === q.answer ? h('span', { class: 'mark' }, '정답') : v === r ? h('span', { class: 'mark' }, '내 답') : null)));
    }
    if (q.ui === 'classify') {
      return h('div', { class: 'sort' }, q.rows.map((row, i) => h('div', { class: 'sort-row' }, h('div', {}, h('small', {}, row.label), row.text),
        h('span', { class: `verdict ${r && r[i] === row.answer ? 'good' : 'bad'}` }, r && r[i] === row.answer ? `맞음: ${q.sides[row.answer]}` : `정답: ${q.sides[row.answer]}`))));
    }
    if (q.ui === 'match') {
      return h('div', { class: 'sort' }, q.left.map((l, i) => h('div', { class: 'sort-row' }, h('div', {}, h('b', {}, l.text), h('small', {}, q.right[l.answer])),
        h('span', { class: `verdict ${r && r[i] === l.answer ? 'good' : 'bad'}` }, r && r[i] === l.answer ? '맞음' : r ? `내 답: ${q.right[r[i]]}` : '못 풂'))));
    }
    return h('div', { class: 'callout mine' }, h('h3', {}, '내 답'), h('p', { class: 'keep' }, r || '(쓰지 않음)'));
  }

  function feedback(app, main, s, q, a) {
    const t = app.dict.byId.get(q.term), isExam = q.ui === 'exam';
    const other = a.picked && app.dict.byId.get(a.picked);
    const [cls, word] = RESULT[a.result];
    const next = () => { S.commit(s, app.dict, app.state, Math.random, Date.now()); app.save(); app.render(); };
    const judge = (r) => { S.regrade(s, r); app.save(); app.render(); };
    const wrong = a.grade === 1;
    const dx = wrong ? C.diagnose(q, a, s.base[q.term]) : null;
    const heading = h('h2', { tabindex: '-1' }, a.conf === 'skip' ? '정답을 확인하세요' : q.ui === 'essay' && !a.judged ? '모범답안과 비교해 직접 채점하세요' : word);

    let verdict;
    if (q.ui === 'essay' && a.conf !== 'skip') {
      const k = AWSQ.text.checkKeywords(a.response, q.keywords);
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '채점' }, [['correct', '맞게 썼어요'], ['partial', '일부만 맞아요'], ['wrong', '틀렸어요']]
        .map(([r, label]) => h('button', { type: 'button', 'aria-pressed': String(a.result === r), onclick: () => judge(r) }, label)));
      verdict = h('div', { class: `result ${cls}` }, heading,
        h('p', {}, h('b', {}, '모범답안 '), q.model),
        q.keywords.length ? h('div', { class: 'chips' }, q.keywords.map((g, i) => h('span', { class: `chip ${k.hits[i] ? 'on' : 'off'}` }, `${g[0]} ${k.hits[i] ? '있음' : '없음'}`))) : null,
        h('p', { class: 'small' }, a.judged ? '채점한 결과를 바꿀 수 있습니다.' : '핵심어로 먼저 짚어 본 결과입니다. 뜻이 맞으면 표현이 달라도 맞게 쓴 것입니다.'), seg);
    } else {
      verdict = h('div', { class: `result ${cls}` }, heading,
        q.ui === 'essay' ? h('p', {}, h('b', {}, '모범답안 '), q.model) : null,
        q.ui === 'text' ? h('p', {}, '정답: ', h('b', {}, q.shown), a.typo ? ' (오타는 맞은 것으로 채점했습니다)' : '') : null,
        isExam && q.need > 1 && a.result === 'wrong' && a.response && a.response.some((i) => app.dict.qs.get(q.qid).a.includes(i)) ? h('p', {}, '일부는 맞게 골랐지만, 실제 시험처럼 모두 맞혀야 정답입니다.') : null,
        a.result === 'correct' && a.conf === 'guess' && s.kind === 'daily' ? h('p', {}, '찍어서 맞힌 문제라 세트가 끝난 뒤 한 번 더 나옵니다.') : null,
        q.ui === 'text' && a.result !== 'correct' && a.conf !== 'skip' ? h('div', { class: 'row' }, button('같은 뜻이면 정답으로 인정', () => judge('correct'))) : null);
    }

    const pair = q.comparison ? app.dict.cmp.get(t.id).find((c) => c.id === q.comparison)
      : other ? (app.dict.cmp.get(t.id) || []).find((c) => c.terms.includes(other.id)) : null;
    const extra = isExam ? app.dict.qs.get(q.qid).c.filter((id) => id !== t.id).map((id) => app.dict.byId.get(id)) : [];

    main.replaceChildren(frame(app, s, progressLabel(s), steps(s),
      isExam ? verdict : [h('p', { class: 'tag' }, tagOf(q)), h('h1', { class: 'ask' }, q.prompt), q.body ? h('p', { class: 'passage' }, q.body) : null],
      reviewAnswer(app, q, a), isExam ? null : verdict,
      h('div', { class: 'stack after' },
        dx && q.kind !== 'retry' && s.kind === 'daily' ? h('p', {}, h('b', {}, `${C.CAUSES[dx.cause].label}. `), C.CAUSES[dx.cause].plan) : null,
        other ? h('p', {}, h('b', {}, `고른 답과 이어지는 개념 ‘${other.term}’: `), other.definition) : null,
        pair ? comparisonTable(pair) : null,
        isExam ? h('h2', {}, '이 문제의 개념') : null,
        h('div', { class: 'card' }, termBody(app, t, { link: false })),
        extra.map((x) => h('details', { class: 'more' }, h('summary', {}, x.term), h('div', { class: 'card' }, termBody(app, x, { name: false, link: false }))))),
      h('div', { class: 'next' }, button(s.pos + 1 < s.items.length || (wrong && s.kind === 'daily') ? '다음 문제' : '계속', next, 'main'))));
    keys = (e) => { if (e.key === 'Enter' && !onControl(e)) { e.preventDefault(); next(); } };
    heading.focus({ preventScroll: true });
    if (isExam) window.scrollTo(0, 0); else verdict.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- 결과 ---------- */

  function finish(app, main, s) {
    const r = S.finish(s, app.dict, app.state);
    app.state.session = null;
    app.save();
    app.lastResult = { exam: app.prefs.exam, kind: s.kind, date: s.date, r };
    app.go('result');
  }

  function controlText(ctl) {
    if (!ctl.ready) return `복습 문제를 ${C.MIN_SAMPLE}개 이상 풀면 정답률에 맞춰 새 개념 수와 난이도를 조절합니다. 지금까지 ${ctl.n}개 풀었습니다.`;
    const e = ctl.error;
    const parts = [`최근 복습 ${ctl.n}문제의 정답률은 ${pct(ctl.rate)}이고 목표는 ${pct(ctl.target)}입니다.`];
    if (Math.abs(e) < 0.05) parts.push('목표에 가까워 난이도와 복습 간격을 그대로 둡니다.');
    else if (e < 0) parts.push(`목표보다 낮아 새 개념을 ${ctl.newCap ? `한 세트에 ${ctl.newCap}개까지로 줄이고` : '잠시 멈추고'}, ${ctl.levelShift < 0 ? '기초 문제를 늘리고, ' : ''}복습 간격을 좁힙니다.`);
    else parts.push(`목표보다 높아 새 개념을 한 세트에 ${ctl.newCap}개까지 넣고, ${ctl.levelShift > 0 ? '깊은 문제를 늘리고, ' : ''}복습 간격을 넓힙니다.`);
    return parts.join(' ');
  }

  function result(app, main) {
    close();
    const last = app.lastResult;
    if (!last || last.exam !== app.prefs.exam) return app.go('today');
    const { r, kind } = last;
    const today = app.today();
    const ctl = C.decide(app.state.log, app.state.settings.target, app.state.scale);
    const heading = h('h1', { tabindex: '-1' }, `${TITLE[kind]} 결과`);
    const score = Number.isInteger(r.ok) ? r.ok : r.ok.toFixed(1);
    const fact = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
    const causes = {};
    r.main.forEach(({ a }) => { if (a.dx) causes[a.dx.cause] = (causes[a.dx.cause] || 0) + 1; });

    const rows = r.main.map(({ q, a }) => {
      const t = app.dict.byId.get(q.term), card = app.state.cards[q.term];
      const [cls, word] = RESULT[a.result];
      const el = h('details', { class: 'item' }, h('summary', {},
        h('span', {}, h('b', {}, t.term), h('small', {}, tagOf(q))),
        h('span', { class: `verdict ${cls}` }, a.conf === 'skip' ? '모름' : word),
        h('span', { class: 'small soft' }, card && card.due ? `복습 ${dateText(card.due, today)}` : '학습 전')));
      // 펼칠 때 내용을 만들어 결과 화면을 가볍게 유지한다.
      el.addEventListener('toggle', () => {
        if (!el.open || el.children.length > 1) return;
        el.append(h('div', { class: 'item-body' },
          q.ui === 'exam' ? null : [h('p', { class: 'ask' }, q.prompt), q.body ? h('p', { class: 'passage' }, q.body) : null],
          reviewAnswer(app, q, a), ['text'].includes(q.ui) ? h('p', {}, '정답: ', h('b', {}, answerText(q))) : null,
          q.ui === 'essay' ? h('p', {}, h('b', {}, '모범답안 '), q.model) : null,
          h('p', {}, h('b', {}, `${t.term}: `), t.definition)));
      });
      return el;
    });

    main.replaceChildren(h('div', { class: 'wrap narrow' },
      heading,
      h('p', { class: 'score' }, h('b', { class: 'num' }, score), h('span', { class: 'soft' }, `/ ${r.n}문제`)),
      h('dl', { class: 'facts' },
        fact('문제당 시간', `${Math.round(r.ms / Math.max(1, r.n) / 1000)}초`),
        OPEN.has(kind) ? fact('힌트 사용', `${r.hints}번`) : null,
        fact('확신했는데 틀림', `${r.sureWrong}개`),
        r.retried ? fact('다시 맞히기', `${r.retried}개 중 ${r.recovered}개 맞힘`) : null),
      h('div', { class: 'stack after' },
        Object.keys(causes).length && kind === 'daily' ? h('div', { class: 'callout' }, h('h3', {}, '틀린 원인과 다음 출제'),
          Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([c, n]) => h('p', {}, h('b', {}, `${C.CAUSES[c].label} ${n}개. `), C.CAUSES[c].plan))) : null,
        kind === 'diag' ? h('div', { class: 'callout' }, h('h3', {}, '진단 결과를 이렇게 씁니다'), h('p', {}, diagText(app, r))) : null,
        kind === 'drill' ? h('p', {}, '골라 풀기는 복습 일정을 바꾸지 않습니다. 틀린 문제의 개념만 내일 복습으로 당깁니다.') : null,
        kind === 'daily' || kind === 'exam' ? h('p', {}, controlText(ctl)) : null),
      h('div', { class: 'row after' },
        button(kind === 'daily' ? '오늘 화면으로' : '오늘의 학습으로', () => app.go('today'), 'main'),
        kind === 'daily' ? button('한 세트 더 풀기', () => app.start('daily')) : null,
        kind === 'drill' ? button('문제 은행으로', () => app.go('bank')) : null),
      h('section', { class: 'section after' }, h('h2', {}, '문제별 결과'), h('p', { class: 'soft' }, '줄을 누르면 정답과 해설이 열립니다.'), h('div', { class: 'items' }, rows))));
    heading.focus();
    window.scrollTo(0, 0);
  }

  function diagText(app, r) {
    const known = r.main.filter(({ a }) => a.result === 'correct' && a.conf === 'sure').length;
    const names = new Map(app.dict.tasks);
    const weak = Object.entries(r.byCat).filter(([, v]) => v.ok / v.n < 0.5).map(([k]) => `${k} ${names.get(k)}`);
    return `확신하고 맞힌 개념은 배운 것으로 보고 며칠 뒤 복습에 넣습니다(${known}문제). ${weak.length ? `절반도 못 맞힌 과제(${weak.join(', ')})를 먼저 엽니다.` : '크게 약한 과제가 없어 공식 순서대로 단원을 엽니다.'}`;
  }

  AWSQ.quiz = { open, close, result, controlText };
})(globalThis);
