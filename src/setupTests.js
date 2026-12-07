// Jest 27 的測試環境沒有提供 Node 內建的 Web API；firebase/auth 的 Node 版（undici）載入時需要
const streams = require('stream/web');
const { TextEncoder, TextDecoder } = require('util');
const { MessageChannel, MessagePort } = require('worker_threads');
const { Blob } = require('buffer');

// jsdom 環境有 MessageChannel 時 React scheduler 會建立 MessagePort，測試結束後未關閉，Jest 無法結束；只在 node 環境補
const messaging = typeof window === 'undefined' ? { MessageChannel, MessagePort } : {};
const webGlobals = { ...streams, TextEncoder, TextDecoder, ...messaging, Blob };
Object.entries(webGlobals).forEach(([name, value]) => {
  if (typeof globalThis[name] === 'undefined') globalThis[name] = value;
});
