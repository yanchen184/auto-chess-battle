// Jest 27 的 jsdom 環境沒有 TextEncoder／TextDecoder
const { TextEncoder, TextDecoder } = require('util');

Object.entries({ TextEncoder, TextDecoder }).forEach(([name, value]) => {
  if (typeof globalThis[name] === 'undefined') globalThis[name] = value;
});

// 整套測試平行跑時 CPU 滿載，findBy／waitFor 預設 1 秒等不到畫面更新
const { configure } = require('@testing-library/react');

configure({ asyncUtilTimeout: 5000 });
