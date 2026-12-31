/* 화면을 그리기 전에 저장된 색과 시험 색을 먼저 입혀, 어두운 화면에서 흰 바탕이 번쩍이지 않게 한다. */
(function (root) {
  'use strict';
  const AWSQ = (root.AWSQ = root.AWSQ || {});
  const dark = root.matchMedia('(prefers-color-scheme: dark)');

  AWSQ.applyTheme = (prefs) => {
    const el = document.documentElement;
    el.dataset.theme = prefs.theme === 'dark' || (prefs.theme !== 'light' && dark.matches) ? 'dark' : 'light';
    el.dataset.exam = prefs.exam === 'saa' ? 'saa' : 'dva';
  };
  let saved = null;
  try { saved = JSON.parse(root.localStorage.getItem('awsq.app')); } catch { /* 저장소를 못 쓰거나 값이 깨졌으면 기본값으로 */ }
  AWSQ.applyTheme(saved || {});
})(globalThis);
