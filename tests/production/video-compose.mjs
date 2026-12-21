/**
 * 把 video.mjs 錄到的四段畫面合成驗收片與宣傳片（1920×1080、H.264、無音軌）。
 * 字幕與標題卡由 Playwright 把 HTML 截成透明 PNG，時間取自 timeline.json 的事件，不手動對時。
 *
 *   node tests/production/video-compose.mjs --take <video.mjs 輸出目錄> --out <輸出目錄>
 *
 * 輸出：acceptance.mp4、promo.mp4，以及 build/ 底下的字幕 PNG 與 ffmpeg 參數。
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values: args } = parseArgs({ options: { take: { type: 'string' }, out: { type: 'string' } } });
if (!args.take || !args.out) {
  console.error('用法：node tests/production/video-compose.mjs --take <錄影目錄> --out <輸出目錄>');
  process.exit(2);
}
const TAKE = args.take;
const OUT = args.out;
const BUILD = `${OUT}/build`;
mkdirSync(BUILD, { recursive: true });

const timeline = JSON.parse(readFileSync(`${TAKE}/timeline.json`, 'utf8'));
const takeDate = new Date(new Date(timeline.startedAt).getTime() + 8 * 3600e3).toISOString().slice(0, 10);
const seg = (who, role) => timeline.segments.find((s) => s.who === who && s.role === role);
/** 找 after 之後第一個符合的事件；同一組出牌可能在不同回合重複出現，所以回合內事件要帶 after */
const ev = (who, label, after = 0) => {
  const found = timeline.events.find((e) => e.t >= after && e.who === who && e.label.startsWith(label));
  if (!found) throw new Error(`timeline.json 沒有事件：${who} ${label}`);
  return found.t;
};
/** 結算事件在點擊後才記錄；兩次錄影逐格量得畫面上生命變化比事件早 800～1000ms */
const RESOLVE_LEAD = 900;
const roundEvents = timeline.rounds.map((round, i) => ({
  ...round,
  n: i + 1,
  start: ev('both', `第 ${i + 1} 回合開始`),
  ...(() => {
    const start = ev('both', `第 ${i + 1} 回合開始`);
    return {
      aDone: ev('a', `確認出牌：${round.a.join('＋')}`, start),
      bDone: ev('b', `確認出牌：${round.b.join('＋')}`, start),
      resolveMark: ev('both', `第 ${i + 1} 回合結算`, start),
    };
  })(),
})).map((r) => ({ ...r, resolve: r.resolveMark - RESOLVE_LEAD }));

/** 每回合結算後的生命，已在錄影畫面逐回合核對（戰士、法師） */
const HP = [[180, 130], [135, 65], [90, 65], [70, 40], [25, 0]];
const MAX_HP = [180, 130];

const FONT = "'Microsoft JhengHei','PingFang TC','Noto Sans TC',sans-serif";
const W = 1920;
const H = 1080;
const FPS = 25;

function ffmpeg(argv) {
  writeFileSync(`${BUILD}/last-ffmpeg.txt`, argv.join('\n'));
  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...argv], { stdio: 'inherit' });
}

const sec = (ms) => (ms / 1000).toFixed(3);

// ---------- PNG 圖層 ----------

const BASE_CSS = `*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;font-family:${FONT};color:#f4f1ea;background:transparent;overflow:hidden}`;

async function renderPngs(items) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  for (const { file, html } of items) {
    await page.setContent(`<!doctype html><meta charset=utf-8><style>${BASE_CSS}</style>${html}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${BUILD}/${file}`, omitBackground: true });
  }
  await browser.close();
}

const acceptLayout = { a: { x: 32, y: 170, w: 1415, h: 884 }, b: { x: 1479, y: 170, w: 409, h: 884 } };

function acceptBackground() {
  const { a, b } = acceptLayout;
  return `<div style="position:absolute;inset:0;background:#0c1018"></div>
  <div style="position:absolute;left:${a.x}px;top:126px;font-size:30px;font-weight:700;color:#8fb8ff">玩家 A ・ 桌機 ・ 戰士（建立對局）</div>
  <div style="position:absolute;left:${b.x}px;top:126px;width:${b.w}px;font-size:30px;font-weight:700;color:#ff9a9a">玩家 B ・ 手機 ・ 法師</div>
  <div style="position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;border:2px dashed #3a4558;border-radius:18px;
    display:flex;align-items:center;justify-content:center;text-align:center;font-size:30px;line-height:1.6;color:#8b95a7">玩家 B 尚未登入<br>稍後用手機從大廳進來</div>`;
}

function captionBar(title, sub) {
  return `<div style="position:absolute;left:0;top:0;width:${W}px;height:116px;background:linear-gradient(#141b29,#101622);border-bottom:2px solid #273249"></div>
  <div style="position:absolute;left:32px;top:14px;font-size:46px;font-weight:800;letter-spacing:1px">${title}</div>
  <div style="position:absolute;left:34px;top:72px;font-size:27px;color:#aab4c5">${sub}</div>
  <div style="position:absolute;right:32px;top:20px;text-align:right;font-size:24px;line-height:1.5;color:#7f8aa0">正式環境實錄 ・ ${takeDate}<br>autochess.yanchen.app</div>`;
}

function titleCard(title, sub, note, { dim = 0.82 } = {}) {
  return `<div style="position:absolute;inset:0;background:rgba(8,11,18,${dim})"></div>
  <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
    <div style="font-size:120px;font-weight:900;letter-spacing:8px;text-shadow:0 6px 30px rgba(0,0,0,.6)">${title}</div>
    <div style="margin-top:28px;font-size:44px;color:#ffd27a;font-weight:700;letter-spacing:2px">${sub}</div>
    <div style="margin-top:36px;font-size:30px;color:#c3cad6">${note}</div>
  </div>`;
}

// ---------- 驗收片 ----------

function acceptCaptions(S0, END) {
  const cards = (list) => list.join('＋');
  const cues = [
    [S0, ev('a', '大廳登入完成'), '① 玩家 A 從 game.yanchen.app 大廳登入', '帳號與信箱在畫面上已模糊處理'],
    [ev('a', '大廳登入完成'), ev('a', '進入自走棋'), '② 大廳首頁點「自走棋」卡片', '另開分頁進入 autochess.yanchen.app'],
    [ev('a', '進入自走棋'), ev('a', '選戰士建立對局'), '③ 沿用大廳身分，不用再登入；選戰士、建立對局', '右上角顯示的是大廳帳號'],
    [ev('a', '選戰士建立對局'), ev('b', '大廳登入頁'), '④ 對局建立，等待對手加入', '畫面上方顯示對局代碼'],
    [ev('b', '大廳登入頁'), ev('b', '大廳登入完成'), '⑤ 玩家 B 用手機從大廳登入', '手機視窗 390×844'],
    [ev('b', '大廳登入完成'), ev('b', '進入自走棋'), '⑥ 玩家 B 點「自走棋」卡片', '同樣沿用大廳身分'],
    [ev('b', '進入自走棋'), ev('both', '法師加入'), '⑦ 玩家 B 輸入對局代碼、選法師、加入', '加入後雙方同時進入選牌'],
    [ev('both', '法師加入'), roundEvents[0].start, '⑧ 雙方入座，戰士在左、法師在右', '5×5 棋盤，每回合最多出 3 張牌'],
  ];
  roundEvents.forEach((r, i) => {
    const [hpA, hpB] = HP[i];
    const next = roundEvents[i + 1];
    const resultEnd = next ? Math.min(r.resolve + 3200, next.aDone - 1500) : END;
    const prevEnd = i === 0 ? r.start : cues[cues.length - 1][1];
    cues.push([prevEnd, r.aDone, `第 ${r.n} 回合：戰士選牌`, `${cards(r.a)}（按「確認選擇」後等對手）`]);
    cues.push([r.aDone, r.bDone, `第 ${r.n} 回合：法師選牌`, `${cards(r.b)}（雙方出牌互相看不到）`]);
    cues.push([r.bDone, r.resolve, `第 ${r.n} 回合：雙方都確認，戰士按「執行回合」`, '伺服器結算：先移動、再攻擊']);
    if (next) {
      cues.push([r.resolve, resultEnd, `第 ${r.n} 回合結算：戰士 ${hpA}／${MAX_HP[0]}、法師 ${hpB}／${MAX_HP[1]}`, '棋盤上虛線格是上回合起點、紅格是攻擊範圍']);
    } else {
      cues.push([r.resolve, END, `結算：戰士勝利（生命 ${hpA}）、法師倒下（生命 ${hpB}）`, '左邊顯示「勝利！」，右邊顯示「失敗！」']);
    }
  });
  return cues;
}

async function buildAcceptance() {
  const aLobby = seg('a', 'lobby');
  const S0 = aLobby.start;
  const END = timeline.end;
  const cues = acceptCaptions(S0, END);
  const TITLE_MS = 2200;
  const pngs = [{ file: 'acc-bg.png', html: acceptBackground() }];
  pngs.push({ file: 'acc-title.png', html: captionBar('自走棋 正式環境驗收', '兩位玩家從大廳登入 → 建局、加入 → 打 5 回合 → 結算') + titleCard('自走棋', '正式環境驗收', `${takeDate} ・ 兩位真實玩家 ・ 一局打到結算`) });
  cues.forEach(([, , title, sub], i) => pngs.push({ file: `acc-cap-${i}.png`, html: captionBar(title, sub) }));
  await renderPngs(pngs);

  // 字幕軌：ffconcat 依事件時間串接 PNG；前 TITLE_MS 是標題卡
  const lines = ['ffconcat version 1.0', `file acc-title.png`, `duration ${sec(TITLE_MS)}`];
  let cursor = S0 + TITLE_MS;
  cues.forEach(([from, to], i) => {
    const start = Math.max(from, cursor);
    if (to <= start) return;
    lines.push(`file acc-cap-${i}.png`, `duration ${sec(to - start)}`);
    cursor = to;
  });
  lines.push(`file acc-cap-${cues.length - 1}.png`);
  writeFileSync(`${BUILD}/acc-captions.ffconcat`, `${lines.join('\n')}\n`);
  writeFileSync(`${BUILD}/acc-cues.json`, JSON.stringify(cues.map(([f, t, title]) => ({ from: sec(f - S0), to: sec(t - S0), title })), null, 2));

  const D = sec(END - S0);
  const { a, b } = acceptLayout;
  const place = (input, s, box) => `[${input}:v]setpts=PTS-STARTPTS+${sec(s.start - S0)}/TB,fps=${FPS},scale=${box.w}:${box.h}:flags=lanczos[v${input}]`;
  // 新分頁剛建立時是空白頁；等到頁面就緒的事件前 0.5 秒才疊上，之前維持下層畫面或佔位面板
  const shownFrom = (ms) => sec(Math.max(0, ms - 100 - S0));
  const showA = shownFrom(ev('a', '大廳登入頁'));
  const showAGame = shownFrom(ev('a', '進入自走棋'));
  const showB = shownFrom(ev('b', '大廳登入頁'));
  const showBGame = shownFrom(ev('b', '進入自走棋'));
  const filter = [
    place(1, seg('a', 'lobby'), a), place(2, seg('a', 'game'), a), place(3, seg('b', 'lobby'), b), place(4, seg('b', 'game'), b),
    `[0:v]fps=${FPS},format=rgba[bg]`,
    `[bg][v1]overlay=${a.x}:${a.y}:eof_action=pass:enable='gte(t,${showA})'[o1]`,
    `[o1][v2]overlay=${a.x}:${a.y}:eof_action=pass:enable='gte(t,${showAGame})'[o2]`,
    `[o2][v3]overlay=${b.x}:${b.y}:eof_action=pass:enable='gte(t,${showB})'[o3]`,
    `[o3][v4]overlay=${b.x}:${b.y}:eof_action=pass:enable='gte(t,${showBGame})'[o4]`,
    `[5:v]format=rgba[cap]`,
    `[o4][cap]overlay=0:0:eof_action=pass,format=yuv420p[out]`,
  ].join(';');
  ffmpeg([
    '-loop', '1', '-framerate', String(FPS), '-t', D, '-i', `${BUILD}/acc-bg.png`,
    '-i', `${TAKE}/${seg('a', 'lobby').file}`, '-i', `${TAKE}/${seg('a', 'game').file}`,
    '-i', `${TAKE}/${seg('b', 'lobby').file}`, '-i', `${TAKE}/${seg('b', 'game').file}`,
    '-f', 'concat', '-safe', '0', '-i', `${BUILD}/acc-captions.ffconcat`,
    '-filter_complex', filter, '-map', '[out]', '-t', D, '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    `${OUT}/acceptance.mp4`,
  ]);
}

// ---------- 宣傳片 ----------

/** 每個鏡頭先輸出成獨立片段（無損中間檔），最後用 xfade 串接 */
const XFADE = 0.35;

function shotFile(i) {
  return `${BUILD}/promo-shot-${String(i).padStart(2, '0')}.mkv`;
}

function renderShot(i, inputs, filter, duration) {
  ffmpeg([...inputs, '-filter_complex', filter, '-map', '[out]', '-t', sec(duration), '-r', String(FPS),
    '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', '-pix_fmt', 'yuv444p', shotFile(i)]);
}

/** 從某段錄影切 [fromMs, fromMs+durMs]，fromMs 為 timeline 牆鐘時間 */
const clipInput = (s, fromMs, durMs) => ['-ss', sec(fromMs - s.start), '-t', sec(durMs), '-i', `${TAKE}/${s.file}`];

function promoCaption(kicker, title, sub = '') {
  return `<div style="position:absolute;left:0;right:0;bottom:0;height:230px;background:linear-gradient(transparent,rgba(6,9,15,.92) 45%)"></div>
  <div style="position:absolute;left:72px;bottom:118px;font-size:30px;font-weight:800;color:#ffd27a;letter-spacing:4px">${kicker}</div>
  <div style="position:absolute;left:70px;bottom:46px;font-size:62px;font-weight:900;text-shadow:0 4px 18px rgba(0,0,0,.7)">${title}</div>
  <div style="position:absolute;right:72px;bottom:56px;font-size:30px;color:#c3cad6;text-align:right">${sub}</div>`;
}

const roundLayout = { a: { x: 48, y: 48, w: 984, h: 984, crop: '660:660:20:40' }, b: { x: 1064, y: 48, w: 455, h: 984 } };

function roundPanel(r, i, withResult) {
  const before = i === 0 ? MAX_HP : HP[i - 1];
  const after = HP[i];
  const bar = (label, color, hp, max, prev) => {
    const delta = hp - prev;
    return `<div style="margin-top:26px">
      <div style="display:flex;justify-content:space-between;font-size:32px;font-weight:800"><span style="color:${color}">${label}</span>
      <span>${hp}${withResult && delta ? ` <span style="color:#ff6b6b">${delta}</span>` : ''}</span></div>
      <div style="margin-top:10px;height:16px;border-radius:8px;background:#263045;overflow:hidden"><div style="height:100%;width:${(hp / max) * 100}%;background:${color}"></div></div></div>`;
  };
  const shown = withResult ? after : before;
  return `<div style="position:absolute;left:1551px;top:48px;width:321px;height:984px;border-radius:20px;background:#121a28;padding:34px 28px">
    <div style="font-size:28px;font-weight:800;color:#ffd27a;letter-spacing:6px">ROUND</div>
    <div style="font-size:150px;font-weight:900;line-height:1">${r.n}</div>
    <div style="margin-top:30px;font-size:26px;color:#8fb8ff;font-weight:800">戰士出牌</div>
    <div style="font-size:30px;line-height:1.45">${r.a.join('<br>')}</div>
    <div style="margin-top:22px;font-size:26px;color:#ff9a9a;font-weight:800">法師出牌</div>
    <div style="font-size:30px;line-height:1.45">${r.b.join('<br>')}</div>
    <div style="position:absolute;left:28px;right:28px;bottom:40px">
      <div style="font-size:24px;color:#8b95a7">${withResult ? '結算後生命' : '目前生命'}</div>
      ${bar('戰士', '#5ea2ff', shown[0], MAX_HP[0], before[0])}
      ${bar('法師', '#ff6b6b', shown[1], MAX_HP[1], before[1])}
    </div></div>`;
}

async function buildPromo() {
  const aLobby = seg('a', 'lobby');
  const aGame = seg('a', 'game');
  const bGame = seg('b', 'game');
  const last = roundEvents[roundEvents.length - 1];

  const pngs = [
    { file: 'p-title.png', html: titleCard('自走棋對戰', '5×5 棋盤 ・ 每回合 3 張牌 ・ 雙方同時出招', '戰士、法師、刺客 ── 選角，然後讀懂對手', { dim: 0.7 }) },
    { file: 'p-lobby.png', html: promoCaption('STEP 1', '從遊戲王大廳一鍵進場', '不必另外註冊') },
    { file: 'p-create.png', html: promoCaption('STEP 2', '選角色，建立對局', '畫面給你一組對局代碼') },
    { file: 'p-join.png', html: `<div style="position:absolute;left:840px;top:330px;width:1000px">
        <div style="font-size:30px;font-weight:800;color:#ffd27a;letter-spacing:4px">STEP 3</div>
        <div style="margin-top:16px;font-size:72px;font-weight:900;line-height:1.25">朋友用手機<br>輸入代碼加入</div>
        <div style="margin-top:26px;font-size:32px;color:#c3cad6">桌機、手機同一局，即時同步</div></div>` },
    { file: 'p-final.png', html: promoCaption('FINAL', '同一局，兩種結局', '左：戰士勝利 ・ 右：法師失敗') },
    { file: 'p-end.png', html: titleCard('autochess.yanchen.app', '從 game.yanchen.app 大廳進入', '找個朋友，開一局', { dim: 0.78 }) },
  ];
  roundEvents.forEach((r, i) => {
    pngs.push({ file: `p-round-${r.n}-pre.png`, html: roundPanel(r, i, false) });
    pngs.push({ file: `p-round-${r.n}-post.png`, html: roundPanel(r, i, true) });
  });
  await renderPngs(pngs);

  const shots = [];
  const fullA = (s, from, dur, png) => {
    // 1280×800 放大到 1920×1200，取上方 1920×1080
    const filter = `[0:v]setpts=PTS-STARTPTS,fps=${FPS},scale=1920:1200:flags=lanczos,crop=1920:1080:0:0[v];[1:v]format=rgba[t];[v][t]overlay=0:0,format=yuv444p[out]`;
    return { inputs: [...clipInput(s, from, dur), '-loop', '1', '-i', `${BUILD}/${png}`], filter, dur };
  };

  // 1 標題卡：底圖是第 3 回合結算時的真實棋盤，模糊處理
  {
    const from = roundEvents[2].resolveMark;
    const dur = 3200;
    shots.push({
      inputs: [...clipInput(aGame, from, dur), '-loop', '1', '-i', `${BUILD}/p-title.png`],
      filter: `[0:v]setpts=PTS-STARTPTS,fps=${FPS},scale=1920:1200,crop=1920:1080:0:60,boxblur=12:2[v];[1:v]format=rgba[t];[v][t]overlay=0:0,format=yuv444p[out]`,
      dur,
    });
  }
  // 2 大廳點卡片
  shots.push(fullA(aLobby, ev('a', '大廳登入完成') + 200, 3600, 'p-lobby.png'));
  // 3 選角建局
  shots.push(fullA(aGame, ev('a', '選戰士建立對局') - 4300, 4200, 'p-create.png'));
  // 4 手機加入：左邊手機畫面放大，右邊文字
  {
    const from = ev('both', '法師加入') - 5200;
    const dur = 4800;
    shots.push({
      inputs: [...clipInput(bGame, from, dur), '-loop', '1', '-i', `${BUILD}/p-join.png`],
      filter: `color=c=0x0c1018:s=${W}x${H}:r=${FPS}[bg];[0:v]setpts=PTS-STARTPTS,fps=${FPS},scale=480:1039:flags=lanczos,crop=480:1000:0:0[p];[bg][p]overlay=260:40:shortest=1[v];[1:v]format=rgba[t];[v][t]overlay=0:0,format=yuv444p[out]`,
      dur,
    });
  }
  // 5 各回合：左桌機棋盤特寫、中手機、右回合面板（結算時切換為結算後生命）
  roundEvents.forEach((r) => {
    const from = r.bDone - 2600;
    // 最後一回合：結算視窗與生命變化同時出現，會被棋盤裁切框切掉；
    // 棋盤停在結算前一刻，右側面板照常切到結算後生命，結算視窗由下一個鏡頭完整呈現
    const isLast = r === last;
    const hold = isLast ? 1200 : 0;
    const to = isLast ? r.resolve - 150 : r.resolveMark + 2600;
    const pad = isLast ? `,tpad=stop_mode=clone:stop_duration=${sec(hold)}` : '';
    const dur = to - from + hold;
    const switchAt = sec(r.resolve - from);
    const { a, b } = roundLayout;
    shots.push({
      inputs: [...clipInput(aGame, from, dur - hold), ...clipInput(bGame, from, dur - hold),
        '-loop', '1', '-i', `${BUILD}/p-round-${r.n}-pre.png`, '-loop', '1', '-i', `${BUILD}/p-round-${r.n}-post.png`],
      filter: [
        `color=c=0x0c1018:s=${W}x${H}:r=${FPS}[bg]`,
        `[0:v]setpts=PTS-STARTPTS,fps=${FPS},crop=${a.crop},scale=${a.w}:${a.h}:flags=lanczos${pad}[va]`,
        `[1:v]setpts=PTS-STARTPTS,fps=${FPS},scale=${b.w}:${b.h}:flags=lanczos${pad}[vb]`,
        `[bg][va]overlay=${a.x}:${a.y}:shortest=1[o1]`,
        `[o1][vb]overlay=${b.x}:${b.y}[o2]`,
        `[2:v]format=rgba[pre];[3:v]format=rgba[post]`,
        `[o2][pre]overlay=0:0:enable='lt(t,${switchAt})'[o3]`,
        `[o3][post]overlay=0:0:enable='gte(t,${switchAt})',format=yuv444p[out]`,
      ].join(';'),
      dur,
    });
  });
  // 6 雙方結局並排
  {
    const from = last.resolveMark + 900;
    const dur = 5200;
    const { a, b } = acceptLayout;
    shots.push({
      inputs: [...clipInput(aGame, from, dur), ...clipInput(bGame, from, dur), '-loop', '1', '-i', `${BUILD}/p-final.png`],
      filter: [
        `color=c=0x0c1018:s=${W}x${H}:r=${FPS}[bg]`,
        `[0:v]setpts=PTS-STARTPTS,fps=${FPS},scale=${a.w}:${a.h}:flags=lanczos[va]`,
        `[1:v]setpts=PTS-STARTPTS,fps=${FPS},scale=${b.w}:${b.h}:flags=lanczos[vb]`,
        `[bg][va]overlay=${a.x}:${a.y - 140}:shortest=1[o1]`,
        `[o1][vb]overlay=${b.x}:${b.y - 140}[o2]`,
        `[2:v]format=rgba[t];[o2][t]overlay=0:0,format=yuv444p[out]`,
      ].join(';'),
      dur,
    });
  }
  // 7 結尾卡：底圖是勝利畫面，模糊處理
  {
    const from = last.resolveMark + 2500;
    const dur = 3800;
    shots.push({
      inputs: [...clipInput(aGame, from, dur), '-loop', '1', '-i', `${BUILD}/p-end.png`],
      filter: `[0:v]setpts=PTS-STARTPTS,fps=${FPS},scale=1920:1200,crop=1920:1080:0:60,boxblur=12:2[v];[1:v]format=rgba[t];[v][t]overlay=0:0,format=yuv444p[out]`,
      dur,
    });
  }

  shots.forEach((s, i) => renderShot(i, s.inputs, s.filter, s.dur));

  // xfade 串接
  const inputs = shots.flatMap((_, i) => ['-i', shotFile(i)]);
  const parts = [];
  let offset = 0;
  let prev = '0:v';
  shots.slice(1).forEach((_, k) => {
    const i = k + 1;
    offset += shots[i - 1].dur / 1000 - XFADE;
    const label = i === shots.length - 1 ? 'x' : `x${i}`;
    parts.push(`[${prev}][${i}:v]xfade=transition=fade:duration=${XFADE}:offset=${offset.toFixed(3)}[${label}]`);
    prev = label;
  });
  parts.push('[x]format=yuv420p[out]');
  const total = shots.reduce((sum, s) => sum + s.dur / 1000, 0) - XFADE * (shots.length - 1);
  writeFileSync(`${BUILD}/promo-shots.json`, JSON.stringify(shots.map((s, i) => ({ i, dur: s.dur })), null, 2));
  ffmpeg([...inputs, '-filter_complex', parts.join(';'), '-map', '[out]', '-t', total.toFixed(3), '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/promo.mp4`]);
}

await buildAcceptance();
await buildPromo();
console.log(`合成完成：${OUT}/acceptance.mp4、${OUT}/promo.mp4`);
