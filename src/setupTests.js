// Jest 27 的測試環境沒有提供 Node 內建的 Web API；firebase/auth 的 Node 版（undici）載入時需要
const streams = require('stream/web');
const { TextEncoder, TextDecoder } = require('util');
const { MessageChannel, MessagePort } = require('worker_threads');
const { Blob } = require('buffer');

const webGlobals = { ...streams, TextEncoder, TextDecoder, MessageChannel, MessagePort, Blob };
Object.entries(webGlobals).forEach(([name, value]) => {
  if (typeof globalThis[name] === 'undefined') globalThis[name] = value;
});
