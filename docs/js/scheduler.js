/*
 * 복습 일정 계산.
 *
 * 평가 등급은 FSRS와 같은 네 단계(1 Again, 2 Hard, 3 Good, 4 Easy)를 쓴다.
 * 지금은 Leitner 상자로 계산하고, 나중에 FSRS로 바꿀 때는 next()와 같은 모양의
 * 객체를 하나 더 만들어 AWSQ.scheduler에 넣으면 된다. 필요한 기록(등급, 경과일,
 * 직전 상태)은 모두 state.log에 남는다.
 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});

  const INTERVALS = [0, 1, 3, 7, 14, 30]; // 칸 번호 → 다음 복습까지 날수
  const MAX_BOX = 5;
  const MASTER_BOX = 4; // 서로 다른 날 세 번 연속으로 맞혀야 올라가는 칸

  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // 날짜는 항상 이 PC의 현지 날짜로 다룬다. toISOString은 UTC라 새벽에 하루가 어긋난다.
  const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return fmt(d); };
  const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

  const newCard = () => ({ box: 0, due: null, first: null, last: null, reps: 0, lapses: 0, streak: 0, levels: [] });

  /**
   * @param card  세트를 시작할 때의 상태. 한 세트에서 같은 개념을 여러 번 풀어도 이 상태에서 다시 계산한다.
   * @param grade 그 세트에서 받은 가장 낮은 등급
   * @param opt   { scale: 간격 배율, levels: 이번에 맞힌 학습 수준 }
   */
  function next(card, grade, today, opt) {
    const scale = (opt && opt.scale) || 1;
    const c = { ...newCard(), ...card };
    const isNew = c.box === 0;
    const early = !isNew && c.due > today;
    const levels = [...new Set([...(c.levels || []), ...((opt && opt.levels) || [])])].sort();
    const out = { ...c, levels, last: today, first: c.first || today, reps: c.reps + 1 };
    const due = (box) => addDays(today, Math.max(1, Math.round(INTERVALS[box] * (box > 1 ? scale : 1))));

    if (grade === 1) {
      out.box = 1;
      out.streak = 0;
      if (!isNew) out.lapses = c.lapses + 1;
      out.due = due(1);
    } else if (isNew) {
      // 방금 카드를 보고 맞힌 것은 기억했다는 증거가 약하다. 내일 다시 확인한다.
      out.box = 1;
      out.due = due(1);
    } else if (early) {
      // 예정보다 먼저 푼 문제는 연습으로만 본다. 칸도 날짜도 그대로 둔다.
      out.box = c.box;
      out.due = c.due;
    } else if (grade === 2) {
      out.box = c.box;
      out.due = due(c.box);
    } else {
      out.box = Math.min(MAX_BOX, c.box + 1);
      out.streak = c.streak + 1;
      out.due = due(out.box);
    }
    return out;
  }

  // 진단 평가에서 확신하고 맞힌 개념은 2번 칸에서 시작한다. 날짜는 몰리지 않게 나눈다.
  function place(today, i) {
    return { ...newCard(), box: 2, due: addDays(today, 2 + (i % 3)), first: today, last: today, reps: 1, streak: 1, levels: [1] };
  }

  /** 숙달: 4칸 이상 + 적용·분석 문제를 한 번 이상 맞힘. 그런 문제가 없는 개념(deep=false)는 칸만 본다. */
  function status(card, deep) {
    if (!card || card.box === 0) return 'new';
    if (card.box >= MASTER_BOX && (deep === false || (card.levels || []).some((l) => l >= 3))) return 'mastered';
    return card.box >= 2 ? 'familiar' : 'learning';
  }

  AWSQ.dates = { fmt, addDays, diffDays, today: () => fmt(new Date()) };
  AWSQ.leitner = { name: 'leitner', INTERVALS, MAX_BOX, MASTER_BOX, newCard, next, place, status };
  AWSQ.scheduler = AWSQ.leitner;
})(globalThis);
