// 설치된 Chrome으로 주요 흐름을 끝까지 돌려 본다. 배포 주소와 같은 조건(/aws-cert-quiz/ 경로)으로 띄운다.
// 사용: node tests/browser.mjs [화면을 저장할 폴더]
//       BASE_URL=https://… 를 주면 이미 배포된 주소를 검사한다.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, findChrome } from './chrome.mjs';
import { serve } from '../tools/serve.mjs';

if (!findChrome()) { console.log('Chrome을 찾지 못해 건너뜁니다. CHROME 환경 변수에 실행 파일 경로를 넣으면 됩니다.'); process.exit(0); }
const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const local = process.env.BASE_URL ? null : await serve();
const url = process.env.BASE_URL || local.url;
const chrome = await launch();
const shot = async (p, name, full = true) => { if (out) await p.shot(join(out, `${name}.png`), full); };
const go = async (p, hash) => { await p.run((h) => { location.hash = h; }, hash); await p.until(`#${hash}`, (h) => location.hash === `#${h}` && !!document.querySelector('main h1'), hash); await p.sleep(60); };
// 모바일에서는 내용이 넘치면 innerWidth도 함께 늘어난다. 늘지 않는 body 폭과 비교한다.
const wide = (p) => p.run(() => Math.ceil(document.documentElement.scrollWidth - document.body.getBoundingClientRect().width));
const pos = (p) => p.run(() => { const s = AWSQ.app.state.session; return s && `${s.kind} ${s.studied} ${s.pos} ${s.items.length} ${s.answers.length}`; });

/** 지금 문제에 답한다. right=false면 일부러 틀린다. 문제 형식을 돌려준다. */
const answer = (p, right) => p.run((ok) => {
  const { app, session } = AWSQ, q = session.current(app.state.session), $ = (s) => [...document.querySelectorAll(s)];
  const set = (el, v) => { el.value = v; for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true })); };
  if (q.ui === 'exam') {
    const a = app.dict.qs.get(q.qid).a, bad = q.order.filter((i) => !a.includes(i));
    const want = ok ? a : [...bad, ...a].slice(0, a.length);
    want.forEach((i) => $('.option')[q.order.indexOf(i)].click());
  } else if (q.ui === 'choice') $('.option')[ok ? q.answer : (q.answer + 1) % q.options.length].click();
  else if (q.ui === 'ox') $('.option')[(q.answer === ok) ? 0 : 1].click();
  else if (q.ui === 'text') set($('.answer-in')[0], ok ? q.shown : '전혀 다른 답');
  else if (q.ui === 'essay') set($('.answer-in')[0], ok ? q.model : '전혀 다른 내용을 적었습니다');
  else if (q.ui === 'classify') $('.sort .sort-row').forEach((row, i) => row.querySelectorAll('button')[ok ? q.rows[i].answer : 1 - q.rows[i].answer].click());
  else if (q.ui === 'match') { const n = q.left.length; $('.sort select').forEach((el, i) => set(el, String(ok ? q.left[i].answer : q.left[(i + 1) % n].answer))); }
  return q.ui;
}, right);

/** 세트를 끝까지 푼다. each(n, ui)는 답을 낸 뒤의 화면에서 부른다. */
async function solve(p, { open = true, right = () => true, each = async () => {} } = {}) {
  const kinds = {};
  let n = 0;
  while (await p.run(() => location.hash === '#quiz')) {
    assert.ok(n < 60, '세트가 끝나지 않습니다.');
    const ui = await answer(p, right(n));
    kinds[ui] = (kinds[ui] || 0) + 1;
    await p.click(['확실해요', '헷갈려요', '찍었어요'][n % 7 === 6 ? 2 : n % 3 === 2 ? 1 : 0]);
    await p.sleep(20);
    if (open) { await each(n, ui); await p.click(await p.run(() => document.querySelector('.next button').innerText.trim()), '.next'); await p.sleep(20); }
    n += 1;
  }
  return { n, kinds };
}
const pick = async (p, exam) => { await p.goto(url); await p.click('시험으로 시작하기', `.pick[data-exam="${exam}"]`); await p.until('오늘 화면', () => location.hash === '#today' && !!document.querySelector('.domains')); };

const tests = {
  async '시험 선택 전에는 메뉴를 숨기고 두 시험을 보여 준다'() {
    const p = await chrome.page();
    await p.goto(url);
    assert.equal(await p.run(() => document.querySelectorAll('.pick').length), 2);
    assert.equal(await p.run(() => [...document.querySelectorAll('header nav a')].filter((a) => a.offsetParent && /오늘|모의고사/.test(a.innerText)).length), 0);
    await shot(p, 'home');
    return p;
  },

  async '진단 평가를 끝까지 풀고 결과를 복습 일정에 반영한다'() {
    const p = await chrome.page();
    await pick(p, 'dva');
    await p.click('진단 평가 보기');
    await p.until('진단', () => location.hash === '#quiz');
    assert.match(await p.text(), /정답은 끝난 뒤에/);
    const { n } = await solve(p, { open: false, right: (i) => i % 2 === 0 });
    assert.equal(n, await p.run(() => AWSQ.app.dict.tasks.length * 2));
    await p.until('결과', () => location.hash === '#result');
    assert.ok(await p.run(() => Object.values(AWSQ.app.state.cards).filter((c) => c.box > 0).length) > 0, '맞힌 개념이 복습에 들어가지 않았습니다.');
    await shot(p, 'diag-result');
    return p;
  },

  async '새 개념 카드부터 한 세트를 풀고, 틀린 문제를 다시 맞히고, 새로고침해도 이어 푼다'() {
    const p = await chrome.page();
    await pick(p, 'dva');
    await shot(p, 'today-first');
    await p.click('10문제 시작');
    await p.until('카드', () => !!document.querySelector('.flash'));
    await p.click('뜻 보기');
    await shot(p, 'card');
    const total = await p.run(() => AWSQ.app.state.session.study.length);
    await p.key('Enter');
    await p.until('다음 카드', () => AWSQ.app.state.session.studied === 1);
    const before = await pos(p);
    await p.goto(url);
    assert.equal(await pos(p), before, '새로고침 뒤 카드 위치가 달라졌습니다.');
    await p.click('이어서 풀기');
    for (let i = 1; i < total; i++) { await p.click('뜻 보기'); await p.key('Enter'); await p.sleep(20); }
    let checked = false, english = false;
    const { n, kinds } = await solve(p, {
      right: (i) => i % 4 !== 1,
      each: async (i, ui) => {
        if (i === 3 && !checked) {
          checked = true;
          const at = await pos(p);
          await p.goto(url);
          await p.click('이어서 풀기');
          assert.equal(await pos(p), at, '새로고침 뒤 문제 위치가 달라졌습니다.');
          assert.ok(await p.run(() => !!document.querySelector('.next button')), '채점한 문제의 풀이 화면으로 돌아와야 합니다.');
        }
        if (ui === 'exam' && !english) {
          english = true;
          await shot(p, 'exam-ko');
          await p.click('영어로 보기');
          await p.until('영어', () => document.querySelector('.question').lang === 'en');
          assert.ok(!/[가-힣]/.test(await p.text('.question')), '영어 화면의 문제에 한글이 있습니다.');
          await shot(p, 'exam-en');
          await p.click('한국어로 보기');
          assert.ok(/[가-힣]/.test(await p.text('.question')));
        }
        await shot(p, `set-${String(i).padStart(2, '0')}-${ui}`);
      },
    });
    assert.ok(checked && english);
    assert.ok(n > 10, `다시 맞히기 문제가 나오지 않았습니다(${n}문제).`);
    await p.until('결과', () => location.hash === '#result');
    assert.match(await p.text(), /다시 맞히기/);
    assert.equal(await p.run(() => AWSQ.app.state.session), null);
    await shot(p, 'result');
    return p;
  },

  async '키보드만으로 시험형 문제에 답한다'() {
    const p = await chrome.page();
    await pick(p, 'saa');
    await go(p, 'bank');
    await p.click('이 조건으로 10문제 풀기');
    await p.until('문제', () => !!document.querySelector('.exam'));
    const need = await p.run(() => AWSQ.session.current(AWSQ.app.state.session).need);
    for (let i = 1; i <= need; i++) await p.key(String(i));
    await p.key('a');
    await p.until('풀이', () => !!document.querySelector('.next button'));
    await p.key('Enter');
    await p.until('다음 문제', () => AWSQ.app.state.session.pos === 1);
    return p;
  },

  async '모의고사: 새로고침해도 이어지고 시간이 끝나면 고른 답까지 채점한다'() {
    const p = await chrome.page({ width: 390, height: 844, mobile: true, dark: true });
    await pick(p, 'saa');
    await go(p, 'mock');
    await p.click('모의고사 시작');
    await p.until('답안지', () => document.querySelectorAll('.sheet button').length === 65);
    for (let i = 0; i < 6; i++) {
      await p.run(() => { const m = AWSQ.app.state.mock, x = m.items[m.pos], a = AWSQ.app.dict.qs.get(x.qid).a; a.forEach((k) => document.querySelectorAll('.option')[x.order.indexOf(k)].click()); });
      if (i === 2) await p.click('다시 보기 표시');
      await p.click('다음', '.mock-nav');
    }
    assert.ok(!/정답/.test(await p.text('.exam')), '풀이 중에 정답이 보입니다.');
    await p.click('영어로 보기');
    await p.until('영어', () => document.querySelector('.question').lang === 'en');
    await p.click('한국어로 보기');
    assert.ok(await wide(p) <= 0, '가로로 넘칩니다.');
    await shot(p, 'mock-run');
    const was = await p.run(() => JSON.stringify([AWSQ.app.state.mock.pos, AWSQ.app.state.mock.answers, AWSQ.app.state.mock.marks]));
    await p.goto(url);
    assert.equal(await p.run(() => JSON.stringify([AWSQ.app.state.mock.pos, AWSQ.app.state.mock.answers, AWSQ.app.state.mock.marks])), was);
    await go(p, 'mock-run');
    // 끝나기 2초 전이 되도록 시작 시각을 앞당긴다.
    await p.run(() => { const m = AWSQ.app.state.mock, cut = AWSQ.mock.left(m, Date.now()) - 2000; m.started -= cut; m.ends -= cut; });
    await p.until('시간 종료', () => location.hash === '#mock-result');
    const r = await p.run(() => AWSQ.app.state.mocks.at(-1));
    assert.equal(r.ok, 6);
    assert.equal(r.n, 65);
    assert.equal(r.blank, 59);
    assert.deepEqual(Object.values(await p.run(() => AWSQ.app.state.mocks.at(-1).byDomain)).map((v) => v.n), [19, 17, 16, 13]);
    await p.click('표시한 문제', '.seg');
    assert.equal(await p.run(() => document.querySelectorAll('main details.item').length), 1);
    await shot(p, 'mock-result');
    return p;
  },

  async '기록을 내보내고, 초기화하고, 되돌리고, 다시 가져온다'() {
    const p = await chrome.page(), dir = mkdtempSync(join(tmpdir(), 'awsq-down-'));
    await pick(p, 'saa');
    await p.click('10문제 시작');
    for (let i = await p.run(() => AWSQ.app.state.session.study.length); i > 0; i--) { await p.click('뜻 보기'); await p.key('Enter'); await p.sleep(20); }
    await solve(p);
    const data = () => p.run(() => JSON.stringify(JSON.parse(localStorage['awsq.saa']).cards));
    const mine = await data();
    assert.ok(mine.length > 50);
    await go(p, 'settings');
    await shot(p, 'settings');
    await p.saveTo(dir);
    await p.click('기록 내보내기');
    let file;
    for (let i = 0; i < 100 && !file; i++) { await p.sleep(50); file = readdirSync(dir).find((f) => f.endsWith('.json')); }
    assert.ok(file, '내보낸 파일이 없습니다.');
    assert.equal(JSON.stringify(Object.keys(JSON.parse(readFileSync(join(dir, file), 'utf8')).exams)), '["saa"]');
    await p.click('이 시험 초기화');
    await p.click('초기화', 'dialog');
    await p.until('초기화', () => Object.keys(AWSQ.app.state.cards).length === 0);
    await p.click('이전 기록으로 되돌리기');
    await p.click('되돌리기', 'dialog');
    await p.until('되돌림', () => Object.keys(AWSQ.app.state.cards).length > 0);
    assert.equal(await data(), mine);
    await p.click('이 시험 초기화');
    await p.click('초기화', 'dialog');
    await p.until('초기화', () => Object.keys(AWSQ.app.state.cards).length === 0);
    await p.cdp('Page.setInterceptFileChooserDialog', { enabled: true });
    const chooser = p.once('Page.fileChooserOpened');
    await p.click('기록 가져오기');
    const { backendNodeId } = await chooser;
    await p.cdp('DOM.setFileInputFiles', { files: [join(dir, file)], backendNodeId });
    await p.click('가져오기', 'dialog');
    await p.until('가져옴', () => Object.keys(AWSQ.app.state.cards).length > 0);
    assert.equal(await data(), mine);
    rmSync(dir, { recursive: true, force: true });
    return p;
  },

  async '망가진 기록은 따로 보관하고 새로 시작한다'() {
    const p = await chrome.page();
    await pick(p, 'dva');
    await p.run(() => { localStorage['awsq.dva'] = '{"version":1,"cards":'; });
    await p.goto(url);
    assert.equal(await p.run(() => localStorage['awsq.dva.broken']), '{"version":1,"cards":');
    assert.match(await p.text('body'), /읽지 못|읽을 수 없/);
    await shot(p, 'broken');
    return p;
  },

  async '문제 은행, 개념 사전, 출처 화면이 동작하고 라이선스 파일이 열린다'() {
    const p = await chrome.page();
    await pick(p, 'dva');
    await go(p, 'bank');
    await p.run(() => { document.querySelector('main details.item summary').click(); });
    await p.click('정답과 해설 보기');
    assert.ok(await p.run(() => document.querySelectorAll('.item-body .why').length) >= 4);
    assert.match(await p.text('.item-body .credit'), /출처 .*MIT/s);
    await go(p, 'concepts');
    await p.run(() => { const s = document.querySelector('input[type=search]'); s.value = '가시성'; s.dispatchEvent(new Event('input')); });
    assert.match(await p.text(), /가시성 제한 시간/);
    await go(p, 'about');
    const files = (await p.run(() => [...document.querySelectorAll('main a')].map((a) => a.href))).filter((l) => l.startsWith(url) && !l.includes('#'));
    assert.ok(new Set(files).size >= 6, `라이선스 파일 링크가 모자랍니다: ${files}`);
    for (const f of files) assert.equal((await fetch(f)).status, 200, f);
    await shot(p, 'about');
    return p;
  },

  async '과제를 펼치면 개념 이름이 나오고, 누르면 개념 사전에서 열린다'() {
    const p = await chrome.page({ width: 390, height: 844, mobile: true });
    await pick(p, 'dva');
    // 과제마다 익힌 정도를 다르게 만들어 화면의 숫자와 표시를 엔진 계산과 맞춰 본다.
    const rows = await p.run(() => {
      const { app, scheduler, session } = AWSQ;
      app.dict.tasks.forEach(([task], k) => app.dict.terms.filter((t) => t.category === task).forEach((t, i, all) => { const box = i < all.length * k / 10 ? 2 + (i % 3) : i % 2; if (box) app.state.cards[t.id] = { ...scheduler.newCard(), box, due: app.today(), levels: [1, 3] }; }));
      app.save(); app.render();
      const open = session.openUnits(app.dict, app.state).map((u) => u.id), units = session.units(app.dict, app.state);
      const want = units.map((u) => `${u.id} ${u.known}/${u.terms.length} ${u.passed ? '통과' : open.includes(u.id) ? '진행 중' : ''}`.trim());
      const got = [...document.querySelectorAll('.task')].map((el) => `${el.querySelector('b').innerText.split(' ')[0]} ${el.querySelector('.num').lastChild.textContent} ${el.querySelector('.badge')?.innerText || ''}`.trim());
      return { want, got };
    });
    assert.deepEqual(rows.got, rows.want);
    assert.ok(rows.want.some((x) => x.endsWith('통과')) && rows.want.some((x) => x.endsWith('진행 중')));
    await p.run(() => document.querySelector('.task summary').click());
    await p.until('개념 이름', () => document.querySelectorAll('.task[open] .chip').length > 0);
    const [shown, all] = await p.run(() => [document.querySelectorAll('.task[open] .chip').length, AWSQ.app.dict.terms.filter((t) => t.category === AWSQ.app.dict.tasks[0][0]).length]);
    assert.equal(shown, all);
    const name = await p.run(() => { const c = document.querySelector('.task[open] .chip'), t = c.innerText; c.click(); return t; });
    await p.until('개념 사전', () => location.hash === '#concepts' && !!document.querySelector('details.item[open]'));
    assert.equal(await p.run(() => document.querySelector('details.item[open] b').innerText), name);
    return p;
  },

  async '글꼴은 사이트에 있는 파일을 쓰고, 큰 파일은 필요할 때만 받는다'() {
    const p = await chrome.page();
    await pick(p, 'dva');
    const fonts = () => p.run(async () => { await document.fonts.ready; return performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('.woff2')).map((n) => n.split('/').pop().split('?')[0]); });
    assert.deepEqual(await fonts(), ['awsq-sans.woff2']);
    await go(p, 'concepts');
    await p.run(() => { document.querySelector('input[type=search]').value = '앓'; });
    await p.until('나머지 글꼴', () => [...document.fonts].every((f) => f.status === 'loaded'));
    assert.deepEqual(await fonts(), ['awsq-sans.woff2', 'awsq-sans-more.woff2']);
    return p;
  },

  async '저장 공간이 없어도 풀이를 잃지 않고, 읽지 못한 기록을 덮어쓰지 않는다'() {
    const p = await chrome.page();
    await pick(p, 'dva');
    const block = () => p.run(() => { Storage.prototype.setItem = () => { throw new Error('공간 부족'); }; });
    await block();
    await p.run(() => { const { app, scheduler } = AWSQ; app.state.cards[app.dict.terms[0].id] = { ...scheduler.newCard(), box: 2, due: app.today() }; app.save(); });
    assert.match(await p.text('#notice'), /저장하지 못했습니다/);
    await p.click('SAA-C03', '#switch');
    await p.until('SAA', () => AWSQ.app.dict && AWSQ.app.dict.info.code === 'SAA-C03');
    await p.click('DVA-C03', '#switch');
    await p.until('DVA', () => AWSQ.app.dict && AWSQ.app.dict.info.code === 'DVA-C03');
    assert.equal(await p.run(() => Object.keys(AWSQ.app.state.cards).length), 1, '시험을 바꾸는 사이에 풀이를 잃었습니다.');
    // 그사이 다른 창이 저장했으면 이 창에 남은 기록보다 그 기록이 새롭다.
    await p.click('SAA-C03', '#switch');
    await p.until('SAA', () => AWSQ.app.dict && AWSQ.app.dict.info.code === 'SAA-C03');
    await p.run(() => {
      const { store, scheduler } = AWSQ, st = store.fresh(), key = 'awsq.dva';
      for (const id of ['iam-role', 'sqs-queue']) st.cards[id] = { ...scheduler.newCard(), box: 2, due: '2027-01-01' };
      localStorage[key] = JSON.stringify(st);
      dispatchEvent(new StorageEvent('storage', { key }));
    });
    await p.click('DVA-C03', '#switch');
    await p.until('DVA', () => AWSQ.app.dict && AWSQ.app.dict.info.code === 'DVA-C03');
    assert.equal(await p.run(() => Object.keys(AWSQ.app.state.cards).length), 2, '다른 창의 새 기록 대신 옛 기록을 열었습니다.');

    const q = await chrome.page();
    await pick(q, 'dva');
    await q.run(() => { localStorage['awsq.dva'] = '{"깨짐'; });
    await q.cdp('Page.addScriptToEvaluateOnNewDocument', { source: "const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.endsWith('.broken')) throw new Error('공간 부족'); put.call(this, k, v); };" });
    await q.goto(url);
    await q.run(() => { const { app, scheduler } = AWSQ; app.state.cards[app.dict.terms[0].id] = { ...scheduler.newCard(), box: 2, due: app.today() }; app.save(); });
    const raw = () => q.run(() => localStorage['awsq.dva']);
    assert.equal(await raw(), '{"깨짐', '읽지 못한 기록을 덮어썼습니다.');
    // 다른 시험으로 옮겨 가도 가져오기, 되돌리기, 초기화로 덮어쓰지 못한다.
    await q.click('SAA-C03', '#switch');
    await q.until('SAA', () => AWSQ.app.dict && AWSQ.app.dict.info.code === 'SAA-C03');
    assert.equal(await q.run(() => AWSQ.app.replaceStates({ dva: AWSQ.store.fresh() })), false);
    await go(q, 'settings');
    await q.click('이 시험 초기화');
    await q.until('멈춤', () => /읽지 못한 기록이 있어 멈췄습니다/.test(document.querySelector('main').innerText) && !document.querySelector('dialog'));
    assert.equal(await raw(), '{"깨짐');
    const dir = mkdtempSync(join(tmpdir(), 'awsq-lost-'));
    await q.saveTo(dir);
    await q.click('원래 기록 내려받기', '#notice');
    let file;
    for (let i = 0; i < 100 && !file; i++) { await q.sleep(50); file = readdirSync(dir).find((f) => f.endsWith('.txt')); }
    assert.equal(readFileSync(join(dir, file), 'utf8'), '{"깨짐');
    assert.equal(await q.run(() => Object.keys(JSON.parse(localStorage['awsq.dva']).cards).length), 1, '내려받은 뒤 DVA의 새 기록이 저장되지 않았습니다.');
    rmSync(dir, { recursive: true, force: true });
    await q.close();
    return p;
  },

  async '좁은 화면과 가로로 눕힌 화면에서 넘치지 않는다'() {
    await Promise.all([[320, 640], [360, 740], [768, 1024], [844, 390]].map(async ([width, height]) => {
      const p = await chrome.page({ width, height, mobile: true });
      await pick(p, width === 768 ? 'saa' : 'dva');
      await p.run(() => document.querySelector('.task summary').click());
      await shot(p, `w${width}-today`);
      for (const h of ['today', 'mock', 'bank', 'concepts', 'record', 'settings', 'about']) { await go(p, h); assert.ok(await wide(p) <= 0, `${width} ${h}: 가로로 ${await wide(p)}px 넘칩니다.`); }
      await go(p, 'bank');
      await p.click('이 조건으로 10문제 풀기');
      await p.until('문제', () => !!document.querySelector('.exam'));
      assert.ok(await wide(p) <= 0, `${width} 문제: 가로로 넘칩니다.`);
      await shot(p, `w${width}-quiz`);
      assert.deepEqual(p.errors, [], String(width));
      await p.close();
    }));
  },

  async '네 가지 화면(1200·390, 밝음·어두움)에서 가로로 넘치지 않는다'() {
    await Promise.all([['wide-light', {}, 'dva'], ['wide-dark', { dark: true }, 'saa'], ['phone-light', { width: 390, height: 844, mobile: true }, 'saa'], ['phone-dark', { width: 390, height: 844, mobile: true, dark: true }, 'dva']].map(async ([tag, o, exam]) => {
      const p = await chrome.page(o);
      await p.goto(url);
      await shot(p, `${tag}-home`);
      await pick(p, exam);
      await p.run(() => { // 여러 단계의 기록을 만들어 화면을 채운다.
        const { app, scheduler, dates } = AWSQ, now = app.today();
        app.dict.terms.forEach((t, i) => { if (i % 5 < 4) app.state.cards[t.id] = { ...scheduler.newCard(), box: 1 + (i % 5), due: dates.addDays(now, (i % 9) - 2), first: dates.addDays(now, -20), last: dates.addDays(now, -3), reps: 3, levels: [1, 3] }; });
        const day = dates.addDays(now, -1);
        app.state.log = app.dict.terms.slice(0, 60).map((t, i) => ({ t: t.id, d: day, ts: 1, q: 'def2term', lv: 1 + (i % 4), g: i % 4 ? 3 : 1, ok: i % 4 ? 1 : 0, c: ['sure', 'unsure', 'guess'][i % 3], h: 0, ms: 9000, k: 'review', b: 2, el: 3 }));
        app.state.days[day] = { sets: 2, n: 60, ok: 45 };
        app.save(); app.render();
      });
      for (const h of ['today', 'mock', 'bank', 'concepts', 'record', 'settings', 'about']) {
        await go(p, h);
        assert.ok(await wide(p) <= 0, `${tag} ${h}: 가로로 ${await wide(p)}px 넘칩니다.`);
        await shot(p, `${tag}-${h}`, !['bank', 'concepts'].includes(h));
      }
      assert.deepEqual(p.errors, [], tag);
      await p.close();
    }));
  },
};

let bad = 0;
// 흐름마다 저장 공간이 분리된 창을 쓰므로 여섯 개씩 함께 돌린다.
const queue = Object.entries(tests).filter(([name]) => !process.env.ONLY || name.includes(process.env.ONLY));
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(...queue.shift()); }));

async function one(name, fn) {
  try {
    const p = await fn();
    if (p) { assert.deepEqual(p.errors, [], '콘솔 오류'); await p.close(); }
    console.log('통과', name);
  } catch (e) { bad += 1; console.log('실패', name, '\n   ', e.stack.split('\n').slice(0, 6).join('\n    ')); }
}
if (local && local.missing.length) { bad += 1; console.log('실패 404:', local.missing); }
await chrome.close();
if (local) local.close();
console.log(bad ? `실패 ${bad}건` : '브라우저 검사를 모두 통과했습니다.');
process.exit(bad ? 1 : 0);
