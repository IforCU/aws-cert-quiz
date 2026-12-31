/*
 * 폐루프 제어와 진단.
 *
 *   출제 → 측정(최근 복습 정답률) → 목표와 비교 → 조절(새 개념 수, 난이도, 취약 개념 수, 복습 간격) → 다시 출제
 *
 * 목표값(기본 85%)은 나중에 FSRS의 desired retention으로 그대로 쓸 수 있다.
 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});

  const WINDOW = 30;     // 측정에 쓰는 최근 복습 문제 수
  const MIN_SAMPLE = 10; // 이보다 적으면 조절하지 않는다
  const DEAD_BAND = 0.05; // 이 정도 차이는 우연으로 보고 그대로 둔다
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  /** 새 개념, 다시 맞히기, 미리 풀기, 골라 풀기, 모의고사는 기억을 재는 데 맞지 않아 뺀다. */
  function measure(log) {
    const rows = [];
    for (let i = log.length - 1; i >= 0 && rows.length < WINDOW; i--) {
      if (log[i].k === 'review' || log[i].k === 'exam') rows.push(log[i]);
    }
    const n = rows.length;
    // 힌트를 썼거나 찍어서 맞힌 답(등급 2)은 절반만 인정한다.
    const sum = rows.reduce((s, r) => s + (r.g >= 3 ? 1 : r.g === 2 ? 0.5 : 0), 0);
    return { n, rate: n >= MIN_SAMPLE ? sum / n : null };
  }

  function decide(log, target, scale) {
    const m = measure(log);
    const out = { target, n: m.n, rate: m.rate, error: null, newCap: 5, levelShift: 0, weakSlots: 2, scale: scale || 1, ready: m.rate !== null };
    if (!out.ready) return out;
    const e = m.rate - target;
    out.error = e;
    out.newCap = clamp(Math.round(3 + e * 20), 0, 5);
    out.levelShift = e >= 0.08 ? 1 : e <= -0.12 ? -1 : 0;
    out.weakSlots = e < -DEAD_BAND ? 4 : 2;
    return out;
  }

  /** 세트가 끝날 때 한 번. 조금씩만 움직이고 0.6~1.6배를 넘지 않는다. */
  function adjustScale(scale, error) {
    if (error === null || Math.abs(error) < DEAD_BAND) return scale;
    return Math.round(clamp(scale * (1 + 0.4 * error), 0.6, 1.6) * 100) / 100;
  }

  /* ---------- 진단 ---------- */

  const CAUSES = {
    illusion: { label: '착각', plan: '안다고 생각했지만 틀렸습니다. 이 세트에서 한 번 더 확인합니다.' },
    confusion: { label: '혼동', plan: '두 개념을 구분하는 문제를 다음에 먼저 냅니다.' },
    retrieval: { label: '이름이 안 떠오름', plan: '보기 없이 직접 써 보는 문제를 늘립니다.' },
    apply: { label: '상황 적용', plan: '뜻은 알고 있으니 시험형 문제를 더 냅니다.' },
    compare: { label: '차이 구분', plan: '비슷한 개념의 차이를 묻는 문제를 다시 냅니다.' },
    meaning: { label: '뜻을 모름', plan: '정의를 다시 확인하고 기초 문제부터 냅니다.' },
  };

  /** 틀린 답 하나의 원인을 정한다. 원인은 다음 세트의 문제 유형을 고를 때 쓴다. */
  function diagnose(q, answer, card) {
    if (answer.picked && answer.picked !== q.term) return { cause: 'confusion', with: answer.picked };
    if (answer.conf === 'sure') return { cause: 'illusion' };
    const knows = ((card && card.levels) || []).some((l) => l <= 2);
    if (q.format === 'exam') return { cause: knows ? 'apply' : 'meaning' };
    if (q.level === 4) return { cause: 'compare' };
    if (q.level === 3 && knows) return { cause: 'apply' };
    if (q.format === 'short' && q.direction === 'name') return { cause: knows ? 'retrieval' : 'meaning' };
    return { cause: 'meaning' };
  }

  /** 취약 점수. 높을수록 먼저 다시 낸다. */
  function weakness(card, recent) {
    if (!card || card.box === 0) return 0;
    let s = card.lapses * 1.5 + (card.box === 1 ? 1 : 0);
    for (const r of recent || []) {
      if (r.g === 1) s += r.c === 'sure' ? 2.5 : 1.5;
      else if (r.g === 2) s += 0.5;
    }
    return s / (1 + 0.6 * card.streak);
  }

  /** 개념별 최근 기록 세 건 */
  function recentByTerm(log) {
    const map = new Map();
    for (let i = log.length - 1; i >= 0; i--) {
      const r = log[i];
      if (r.k === 'retry' || r.k === 'diag') continue;
      const list = map.get(r.t) || [];
      if (list.length < 3) { list.push(r); map.set(r.t, list); }
    }
    return map;
  }

  function weakList(state) {
    const recent = recentByTerm(state.log);
    return Object.entries(state.cards)
      .map(([id, card]) => ({ id, card, score: weakness(card, recent.get(id)) }))
      .filter((x) => x.score >= 1.5)
      .sort((a, b) => b.score - a.score);
  }

  AWSQ.control = { measure, decide, adjustScale, diagnose, weakness, weakList, CAUSES, MIN_SAMPLE };
})(globalThis);
