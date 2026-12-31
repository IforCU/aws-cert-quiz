/* 답안 비교, 용어 가리기, 힌트 등 글자를 다루는 함수 모음 */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});

  // 띄어쓰기·기호·대소문자 차이는 무시하고 비교한다.
  const norm = (s) => String(s == null ? '' : s).normalize('NFKC').toLowerCase()
    .replace(/[\s\-_/\\.,·•()[\]{}'"“”‘’`:;~!?*&|<>=+]/g, '');

  const isLatin = (s) => /^[\x20-\x7e]+$/.test(s);
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  // 긴 답에서 자모 하나, 영문 한 글자 차이만 오타로 본다. 짧은 약어(ECS/ECR)는 정확해야 한다.
  function isTypo(input, answer) {
    const a = norm(input), b = norm(answer);
    if (!a || !b || a === b) return false;
    if (isLatin(b)) return b.length >= 6 && distance(a, b) === 1;
    return b.length >= 3 && distance(a.normalize('NFD'), b.normalize('NFD')) === 1;
  }

  // "SCP(서비스 제어 정책)"처럼 괄호로 덧붙인 답도 인정한다.
  function variants(input) {
    const s = String(input || '');
    const out = new Set([norm(s), norm(s.replace(/\([^)]*\)/g, ' '))]);
    for (const m of s.matchAll(/\(([^)]*)\)/g)) out.add(norm(m[1]));
    out.delete('');
    return [...out];
  }

  // 여러 묶음을 묻는 답에서 이름을 찾아낸다. 긴 이름부터 찾아 지워 나가므로
  // "SQS FIFO 대기열"이 "SQS 대기열"로 함께 세어지지 않는다.
  function consume(parts, groups) {
    const keys = groups.flatMap((g, i) => g.map((a) => [norm(a), i])).filter(([k]) => k).sort((a, b) => b[0].length - a[0].length);
    const hits = groups.map(() => false);
    let left = parts;
    for (const [key, i] of keys) {
      left = left.flatMap((p) => {
        if (p === key) { hits[i] = true; return []; }
        if (key.length < 3 || !p.includes(key)) return [p];
        hits[i] = true;
        return p.split(key).filter(Boolean);
      });
    }
    return { hits, left };
  }

  /**
   * 단답 채점. groups: [[같은 뜻의 이름...], ...]. 묶음이 둘 이상이면 모두 써야 정답이다.
   * isOther(text): 입력이 다른 개념의 이름이면 true. 오타로 봐주지 않기 위해 쓴다.
   */
  function matchAnswer(input, groups, isOther) {
    const text = String(input == null ? '' : input);
    const forms = variants(text);
    if (!forms.length) return { result: 'wrong', typo: false, hits: groups.map(() => false) };
    const other = !!(isOther && isOther(forms[0]));

    if (groups.length === 1) {
      const keys = groups[0].map(norm).filter(Boolean);
      // "DLQ / 배달 못한 편지 대기열"처럼 같은 묶음의 이름을 나란히 쓴 답도 맞다.
      const listed = text.split(/[/,()]/).map(norm).filter(Boolean);
      const exact = forms.some((f) => keys.includes(f)) || (listed.length > 1 && listed.every((p) => keys.includes(p)));
      const typo = !exact && !other && groups[0].some((k) => isTypo(text, k));
      return { result: exact || typo ? 'correct' : 'wrong', typo, hits: [exact || typo] };
    }

    let r = consume(text.split(/[/,·&+()]|와\s|과\s|\s및\s/).map(norm).filter(Boolean), groups);
    if (!r.hits.some(Boolean)) r = consume(text.split(/\s+/).map(norm).filter(Boolean), groups); // "PK FK"
    let typo = false;
    const hits = r.hits.map((hit, i) => {
      if (hit || other) return hit;
      const close = r.left.some((p) => groups[i].some((k) => isTypo(p, k)));
      typo = typo || close;
      return close;
    });
    const n = hits.filter(Boolean).length;
    return { result: n === groups.length ? 'correct' : n ? 'partial' : 'wrong', typo, hits };
  }

  // 서술형: 핵심어 묶음마다 하나라도 들어 있으면 그 묶음은 채운 것으로 본다.
  function checkKeywords(text, keywords) {
    const t = norm(text);
    const hits = (keywords || []).map((g) => g.some((k) => t.includes(norm(k))));
    const n = hits.filter(Boolean).length;
    return { hits, count: n, total: hits.length, ratio: hits.length ? n / hits.length : 0 };
  }

  const aliasesOf = (term) => {
    const list = [term.term, ...(term.answers || []).flat()];
    return [...new Set(list.map((s) => s.trim()).filter((s) => s.length >= 2))].sort((a, b) => b.length - a.length);
  };

  // 영문 이름은 낱말 단위로 찾는다. 앞에 붙은 숫자는 이름의 일부로 보지 않는다.
  const aliasRe = (alias) => isLatin(alias)
    ? new RegExp((/^[A-Za-z]/.test(alias) ? '(?<![A-Za-z])' : '(?<![A-Za-z0-9])') + escapeRe(alias) + '(?![A-Za-z0-9])', 'gi')
    : new RegExp(escapeRe(alias), 'gi');

  // 설명 속에 들어 있는 정답 단어를 가린다.
  function maskTerm(text, term) {
    let out = String(text);
    for (const a of aliasesOf(term)) out = out.replace(aliasRe(a), '○○');
    return out.replace(/(○○[\s/·]*){2,}/g, (m) => (/\s$/.test(m) ? '○○ ' : '○○'));
  }

  const mentions = (text, term) => aliasesOf(term).filter((a) => aliasRe(a).test(text));

  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  // 한글은 초성, 영문은 첫 글자만 보여 준다.
  function letterHint(answer) {
    return [...answer].map((ch, i, arr) => {
      const c = ch.charCodeAt(0);
      if (c >= 0xac00 && c <= 0xd7a3) return CHO[Math.floor((c - 0xac00) / 588)];
      if (/[A-Za-z0-9]/.test(ch)) return i === 0 || !/[A-Za-z0-9]/.test(arr[i - 1]) ? ch : '•';
      return ch;
    }).join('');
  }

  // 조사 고르기: josa("대기열", "을", "를") → "을". 영문·숫자는 읽는 소리로 판단한다.
  function josa(word, withFinal, without) {
    const ch = (String(word).match(/[가-힣A-Za-z0-9](?=[^가-힣A-Za-z0-9]*$)/) || [''])[0];
    const c = ch.charCodeAt(0);
    const final = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 > 0 : /[lmnrLMNR013678]/.test(ch);
    return final ? withFinal : without;
  }

  AWSQ.text = { josa, norm, matchAnswer, checkKeywords, maskTerm, mentions, letterHint, aliasesOf, isTypo };
})(globalThis);
