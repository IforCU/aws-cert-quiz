/* 시험형 문제 한 개를 그린다. 오늘의 학습, 모의고사, 문제 은행이 함께 쓴다. */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const { h, button, link, rich, inline } = AWSQ.ui;
  const REPO = 'https://github.com/IforCU/aws-cert-quiz';
  const COUNT = { 2: '두 개', 3: '세 개', 4: '네 개' };

  const sourceOf = (id) => AWSQ.manifest.sources.find((s) => s.prefix === id.split('-')[0]);

  /** 출처, 라이선스, 오류 신고 */
  function credit(q) {
    const s = sourceOf(q.id);
    const title = encodeURIComponent(`[문제 오류] ${q.id}`);
    const body = encodeURIComponent(`문제 번호: ${q.id}\n무엇이 잘못됐나요?\n\n근거가 되는 AWS 문서 주소:\n`);
    return h('p', { class: 'credit' }, `${q.id} · 출처 `, link(`https://github.com/${s.repo}/tree/${s.commit}`, s.title), ` (${s.author}, `, link(s.licenseUrl, s.license), `) · ${s.lang ? '원문은 포르투갈어이며 영어와 한국어로 번역·수정함' : '번역·수정함'} · `,
      h('a', { href: '#about' }, '출처 안내'), ' · ', link(`${REPO}/issues/new?title=${title}&body=${body}`, '오류 신고'));
  }

  /**
   * view: { q, order, response, reveal, onPick, onLang, cut }
   *   reveal=false면 고를 수 있고, true면 정답과 보기별 해설을 보여 준다.
   */
  function render(app, view) {
    const { q, order, reveal } = view;
    const en = app.prefs.lang === 'en' ? app.english(q.id) : null;
    const text = en || q, need = q.a.length;
    const response = view.response || [];
    const lang = en ? 'en' : null;

    // 다시 그리면 단추가 새로 만들어지므로 초점을 돌려준다.
    const switchLang = async (e) => {
      const host = e.currentTarget.closest('.exam').parentNode;
      await app.setLang(app.prefs.lang === 'en' ? 'ko' : 'en');
      view.redraw();
      const again = host.querySelector('.exam-top button');
      if (again) again.focus({ preventScroll: true });
    };
    const toggle = button(app.prefs.lang === 'en' ? '한국어로 보기' : '영어로 보기', switchLang, 'quiet small', { 'aria-pressed': String(app.prefs.lang === 'en') });
    const options = order.map((i, n) => {
      const state = !reveal ? '' : q.a.includes(i) ? 'is-good' : response.includes(i) ? 'is-bad' : '';
      const why = reveal ? text.w[i] : null;
      const inner = [
        h('span', { class: 'n' }, n + 1),
        h('span', { class: 'text' }, inline(text.o[i]), why ? h('span', { class: 'why' }, inline(why)) : null),
        reveal && state ? h('span', { class: 'mark' }, q.a.includes(i) ? (response.includes(i) ? '정답, 내 답' : '정답') : '내 답') : null,
      ];
      if (reveal) return h('div', { class: `option ${state}`, lang }, inner);
      return h('button', { type: 'button', class: 'option', lang, 'aria-pressed': String(response.includes(i)), onclick: () => view.onPick(i) }, inner);
    });

    return h('div', { class: 'exam' },
      h('div', { class: 'exam-top' }, h('p', { class: 'tag' }, view.label || ''), toggle),
      h('div', { class: 'question', lang }, rich(text.q)),
      need > 1 ? h('p', { class: 'need' }, `${COUNT[need] || `${need}개`}를 고르세요. 모두 맞혀야 정답입니다.`) : null,
      h('div', { class: 'options', role: reveal ? null : 'group', 'aria-label': reveal ? null : '보기' }, options),
      reveal && q.x ? h('p', { class: 'callout' }, h('strong', {}, q.x.a ? '원본과 정답이 다릅니다. ' : '원본에서 고친 내용이 있습니다. '), q.x.reason, ' ', link(q.x.url, '근거 문서')) : null,
      reveal && q.ref ? h('p', { class: 'small' }, link(q.ref, '이 문제의 AWS 문서(새 창)')) : null,
      reveal ? credit(q) : null);
  }

  AWSQ.exam = { render, credit, sourceOf, REPO };
})(globalThis);
