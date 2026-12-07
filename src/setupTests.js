// Jest 27 的 jsdom 環境沒有 TextEncoder／TextDecoder
const { TextEncoder, TextDecoder } = require('util');

Object.entries({ TextEncoder, TextDecoder }).forEach(([name, value]) => {
  if (typeof globalThis[name] === 'undefined') globalThis[name] = value;
});
