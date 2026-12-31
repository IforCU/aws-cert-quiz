/* 화면 조각을 만드는 함수. 글자는 모두 텍스트 노드로 넣어 문제와 개념 글이 HTML로 해석되지 않는다. */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = (c) => {
      if (Array.isArray(c)) c.forEach(add);
      else if (c !== undefined && c !== null && c !== false) el.append(c.nodeType ? c : String(c));
    };
    children.forEach(add);
    return el;
  }

  const button = (label, onclick, cls, props) => h('button', { type: 'button', class: `btn ${cls || ''}`.trim(), onclick, ...props }, label);
  const link = (href, ...body) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, ...body);
  const pct = (r) => `${Math.round(r * 100)}%`;
  const STATUS = {
    new: { label: '새 개념', cls: 's0' }, learning: { label: '배우는 중', cls: 's1' }, familiar: { label: '익힘', cls: 's2' }, mastered: { label: '숙달', cls: 's3' },
  };

  /* ---------- 문제 본문 ---------- */

  // 문제 은행의 글은 마크다운 조각(코드, 표, 굵게, 목록, 링크)을 담고 있다. 필요한 것만 직접 그린다.
  const INLINE = /(`[^`]+`)|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
  function inline(text) {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(INLINE)) {
      if (m.index > at) out.push(text.slice(at, m.index));
      if (m[1]) out.push(h('code', {}, m[1].slice(1, -1)));
      else if (m[2]) out.push(h('strong', {}, m[2]));
      else out.push(link(m[4], m[3]));
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }
  const lines = (text) => text.split('\n').flatMap((l, i) => (i ? [h('br', {}), ...inline(l)] : inline(l)));

  function table(rows) {
    const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const [head, , ...body] = rows;
    return h('div', { class: 'scroll' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, cells(head).map((c) => h('th', { scope: 'col' }, inline(c))))),
      h('tbody', {}, body.map((r) => h('tr', {}, cells(r).map((c) => h('td', {}, inline(c))))))));
  }

  /** 여러 문단짜리 글. 문단, 코드 블록, 표, 목록을 그린다. */
  function rich(text) {
    return text.split(/(```[\s\S]*?```)/).flatMap((part) => {
      if (part.startsWith('```')) return [h('pre', { tabindex: '0' }, h('code', {}, part.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '')))];
      return part.split(/\n{2,}/).filter((p) => p.trim()).map((p) => {
        const rows = p.trim().split('\n');
        if (rows.length > 2 && rows.every((r) => r.trim().startsWith('|'))) return table(rows);
        if (rows.every((r) => /^\s*[-*] /.test(r))) return h('ul', { class: 'bullets' }, rows.map((r) => h('li', {}, inline(r.replace(/^\s*[-*] /, '')))));
        return h('p', {}, lines(p.trim()));
      });
    });
  }

  /* ---------- 날짜와 시간 ---------- */

  function dateText(d, today) {
    const n = AWSQ.dates.diffDays(today, d);
    const [, m, day] = d.split('-').map(Number);
    return n === 0 ? '오늘' : n === 1 ? '내일' : n === -1 ? '어제' : `${m}월 ${day}일`;
  }
  function clock(ms) {
    const s = Math.ceil(ms / 1000), pad = (n) => String(n).padStart(2, '0');
    return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  }
  const minutes = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };

  /* ---------- 개념 ---------- */

  /** 개념 카드의 내용. opts.name=false면 이름을 빼고 그린다. */
  function termBody(app, t, opts) {
    const o = opts || {};
    const related = (t.related || []).map((id) => app.dict.byId.get(id)).filter(Boolean);
    const item = (label, ...body) => h('div', {}, h('dt', {}, label), h('dd', {}, ...body));
    return [
      o.name === false ? null : h('div', {}, h('p', { class: 'name' }, t.term), t.en && t.en !== t.term ? h('p', { class: 'en', lang: 'en' }, t.en) : null),
      h('dl', {},
        item('뜻', t.definition),
        t.detail ? item('더 알아 두기', t.detail) : null,
        t.example ? item('이런 상황', t.example) : null,
        related.length ? item('함께 볼 개념', h('div', { class: 'chips' }, related.map((r) => (o.link === false
          ? h('span', { class: 'chip' }, r.term)
          : h('button', { type: 'button', class: 'chip', onclick: () => app.openTerm(r.id) }, r.term))))) : null,
        t.ref ? item('공식 문서', link(t.ref, 'AWS 문서에서 더 읽기(새 창)')) : null),
    ];
  }

  function comparisonTable(c) {
    return h('div', { class: 'scroll' }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '기준'), h('th', { scope: 'col' }, c.a), h('th', { scope: 'col' }, c.b))),
      h('tbody', {}, c.rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r[0]), h('td', {}, r[1]), h('td', {}, r[2]))))));
  }

  /* ---------- 익힌 정도 ---------- */

  const ORDER = ['mastered', 'familiar', 'learning', 'new'];
  /** 색 네모와 이름. 색만으로 구별하지 않게 늘 함께 쓴다. */
  const statusMark = (key) => [h('i', { class: `lv ${STATUS[key].cls}` }), STATUS[key].label];

  /** 개념 묶음의 상태별 비율 막대. n은 { 상태: 개수 }, goal은 통과 기준 자리(0~1) */
  function statusBar(n, goal) {
    const has = ORDER.filter((k) => n[k]), text = has.map((k) => `${STATUS[k].label} ${n[k]}개`).join(', ');
    return h('div', { class: `stackbar ${goal ? 'goal' : ''}`, style: goal ? `--goal:${goal * 100}%` : null, role: 'img', 'aria-label': text, title: text },
      has.map((k) => h('i', { class: STATUS[k].cls, style: `flex:${n[k]}` })));
  }

  /* ---------- 창과 파일 ---------- */

  /** 확인 창. 확인하면 true로 끝나는 Promise */
  function confirm(title, text, okLabel, danger) {
    return new Promise((resolve) => {
      const dlg = h('dialog', { 'aria-label': title },
        h('h2', {}, title), h('p', {}, text),
        h('div', { class: 'row' }, button('취소', () => dlg.close('')), button(okLabel, () => dlg.close('ok'), danger ? 'danger' : 'main')));
      dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok'); dlg.remove(); });
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  function download(name, data) {
    const url = URL.createObjectURL(new Blob([typeof data === 'string' ? data : JSON.stringify(data)], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pickFile(onText) {
    const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.remove();
      if (file) onText(await file.text(), file.name);
    });
    document.body.append(input);
    input.click();
  }

  AWSQ.ui = { h, button, link, pct, STATUS, rich, inline, dateText, clock, minutes, termBody, comparisonTable, ORDER, statusMark, statusBar, confirm, download, pickFile };
})(globalThis);
