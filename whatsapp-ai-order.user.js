// ==UserScript==
// @name         匠人潔淨社 AI 開單
// @namespace    https://pestkillerhk.com/
// @version      0.1.19
// @description  WhatsApp Web 對話加「AI 開單」掣：自己填姐姐支出／組別／監工，連同對話送去 n8n。預設「預覽模式」，唔會送出任何嘢。
// @match        https://web.whatsapp.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      pestkiller.app.n8n.cloud
// @run-at       document-idle
// @noframes
// @homepageURL  https://github.com/Pest-Killer-HK/Monkey-whatsapp-ai-order
// @updateURL    https://raw.githubusercontent.com/Pest-Killer-HK/Monkey-whatsapp-ai-order/main/whatsapp-ai-order.user.js
// @downloadURL  https://raw.githubusercontent.com/Pest-Killer-HK/Monkey-whatsapp-ai-order/main/whatsapp-ai-order.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ───────── 設定（改呢度就得） ─────────
  const BRANCH_ID = 2;            // 匠人潔淨社
  const RATE = 850;               // 每位姐姐一日工，只用嚟顯示「幾多人」提示
  const HOME_RATE = 150;          // 家居清潔：每位姐姐每小時人工
  const HOME_MIN_HOURS = 4;       // 家居清潔：最少幾多小時起
  const TEAMS = ['貞', '南'];
  const WORKERS = [               // 職工（CRM 職工 ID）；要加人就喺呢度加一行
    { key: 'sam', id: 4, label: '森🤡' },
    { key: 'sing', id: 2, label: '成🙌🏼' },
    { key: 'jeff', id: 17, label: 'Jeff😈' },
    { key: 'driver', id: 25, label: '🚐魷魚（外判司機）' },
    { key: 'clean', id: 9, label: '清🧹（家居清潔，冇負責人）' },
    { key: 'aircon', id: 6, label: '冷❄️（外判冷氣）' },
  ];
  const AIRCON_KEY = 'aircon';      // 揀冷❄️ 時外判支出預設叫「冷氣」（外判單過數提醒靠呢個名）
  const PEST_WORKERS = ['sam', 'sing', 'jeff'];   // 害蟲防治預約可以揀嘅師傅
  const SALES = [                 // 營業代表（CRM 用戶 ID）
    { id: 1, label: 'Austin' },
    { id: 7, label: 'Candy' },
  ];
  const ALLOWED_WEBHOOK_PREFIX = 'https://pestkiller.app.n8n.cloud/';
  const VERSION = '0.1.19';
  const MAX_MESSAGES = 300;         // 最多讀幾多則
  const MAX_DAYS = 60;              // 最多讀返幾多日
  const MAX_TEXT = 2000;

  // 儲存喺 Tampermonkey（唔寫死喺 script）
  const getUrl = () => GM_getValue('webhook_url', '');
  const getKey = () => GM_getValue('webhook_key', '');
  const isPreview = () => GM_getValue('preview_mode', true);
  // 點解而家只會預覽（空字串 = 會正式送出）。冇設定網址就一定只可以預覽。
  const previewReason = () => !getUrl() ? '未設定 n8n webhook 網址' : (isPreview() ? '選單揀咗預覽模式' : '');
  const statusText = () => '版本：v' + VERSION + '\n模式：' + (previewReason() ? '預覽（' + previewReason() + '）' : '正式送出去 n8n') +
    '\nn8n webhook 網址：' + (getUrl() ? '已設定' : '未設定') + '\n驗證 key：' + (getKey() ? '已設定' : '未設定') +
    '\n選單嘅預覽開關：' + (isPreview() ? '預覽' : '正式送出');

  GM_registerMenuCommand('設定 n8n webhook 網址', () => {
    const v = prompt('n8n webhook 網址（要以 ' + ALLOWED_WEBHOOK_PREFIX + ' 開頭）', getUrl());
    if (v === null) return;
    const url = v.trim();
    if (url && !url.startsWith(ALLOWED_WEBHOOK_PREFIX)) { alert('網址唔啱，冇儲存。'); return; }
    GM_setValue('webhook_url', url);
    alert((url ? '已儲存網址。' : '已清除網址。') + '\n\n' + statusText() + '\n\n如果面板開住，請關咗再開。');
  });
  GM_registerMenuCommand('設定驗證 key', () => {
    const v = prompt('貼上 n8n webhook 嘅驗證 key（只會儲喺呢部電腦嘅 Tampermonkey）', '');
    if (v === null) return;
    GM_setValue('webhook_key', v.trim());
    alert((v.trim() ? '已儲存驗證 key。' : '已清除驗證 key。') + '\n\n' + statusText());
  });
  GM_registerMenuCommand('切換 預覽模式／正式送出', () => {
    const next = !isPreview();
    GM_setValue('preview_mode', next);
    if (next) alert('而家係：預覽模式（唔會送出）\n\n如果面板開住，請關咗再開。');
    else if (!getUrl()) alert('已轉做「正式送出」，但呢部電腦未設定 n8n webhook 網址，所以仍然只會預覽。\n\n請喺 Tampermonkey 選單再做：\n1.「設定 n8n webhook 網址」\n2.「設定驗證 key」');
    else if (!getKey()) alert('已轉做「正式送出」，但未設定驗證 key，送出時會被擋。\n\n請喺 Tampermonkey 選單做「設定驗證 key」。');
    else alert('而家係：正式送出去 n8n\n\n如果面板開住，請關咗再開。');
  });
  GM_registerMenuCommand('睇而家嘅設定狀態', () => alert(statusText()));

  // ───────── 小工具 ─────────
  function el(tag, props, children) {
    const n = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        if (k === 'class') n.className = props[k];
        else if (k === 'text') n.textContent = props[k];
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), props[k]);
        else n.setAttribute(k, props[k]);
      }
    }
    for (const c of children || []) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }
  const digits = s => String(s || '').replace(/\D/g, '');
  function localPhone(d) { return d.length === 11 && d.startsWith('852') ? d.slice(3) : d; }
  // 搵香港 8 位電話（可以有 +852、空格或者 -）
  function findPhones(text) {
    const re = /(?<!\d)(?:\+?852[\s-]?)?([2-9]\d{3})[\s-]?(\d{4})(?!\d)/g;
    const out = [];
    let m;
    while ((m = re.exec(String(text || '')))) out.push(m[1] + m[2]);
    return out;
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const cleanText = x => String(x == null ? '' : x).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\u00a0/g, ' ').trim();
  const TICK_SELECTOR = '[data-icon^="msg-"], [data-icon*="check"], [aria-label="已讀"], [aria-label="已讀取"], [aria-label="已送達"], [aria-label="已傳送"], [aria-label="待處理"], [aria-label="Read"], [aria-label="Delivered"], [aria-label="Sent"], [aria-label="Pending"]';

  // 喺對話同對話列表以外嘅位置（即係右邊「聯絡人資料」面板）搵 +852 xxxx xxxx 呢類號碼
  function sidePanelPhones() {
    const skip = ['#main', '#pane-side', '#side', '#cl-mask'].map(s => document.querySelector(s)).filter(Boolean);
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const t = node.nodeValue.replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/ /g, ' ').trim();
      if (!/^\+\d[\d\s-]{7,18}$/.test(t)) continue;
      if (skip.some(s => s.contains(node))) continue;
      out.push({ num: localPhone(digits(t)), node });
    }
    return out;
  }

  // 讀 WhatsApp 帳號號碼：聯絡人資料開住就直接讀；未開就幫你開一開、讀完再閂返。只讀，唔會發訊息。
  async function lookupWhatsAppPhone() {
    try {
      let found = sidePanelPhones();
      if (found.length) return found[0].num;

      const header = document.querySelector('#main header');
      const title = header && (header.querySelector('span[dir="auto"]') || header);
      if (!title) return '';
      title.click();
      for (let i = 0; i < 20 && !found.length; i++) { await sleep(150); found = sidePanelPhones(); }
      if (!found.length) return '';

      // 係我哋開嘅就閂返：由號碼向上搵最近嗰個「關閉」掣；搵唔到就由得佢開住
      const main = document.querySelector('#main');
      let box = found[0].node.parentElement;
      for (let i = 0; i < 15 && box && !(main && box.contains(main)); i++, box = box.parentElement) {
        const x = box.querySelector('[aria-label="關閉"], [aria-label="关闭"], [aria-label="Close"]');
        if (x) { x.click(); break; }
      }
      return found[0].num;
    } catch (e) {
      console.log('[匠人AI開單] 讀 WhatsApp 號碼失敗', e);
      return '';
    }
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'r' + Date.now() + Math.random().toString(16).slice(2);
  }

  // ───────── 讀取而家開住嘅對話（只讀，唔會打字或者發訊息） ─────────
  function messageRows(main) {
    const rows = Array.from(main.querySelectorAll('div.message-in, div.message-out'));
    if (rows.length) return { rows, fallback: false };
    return { rows: Array.from(main.querySelectorAll('div[data-pre-plain-text]')), fallback: true };   // WhatsApp 改版後備
  }

  // 由訊息上面嘅時間戳讀日期，例如 [20:54, 2026年11月28日] 或者 [20:54, 28/11/2026]
  function metaDate(meta) {
    const m = String(meta || '').match(/^\[([^\]]*)\]/);
    if (!m) return null;
    let y, mo, d;
    let x = m[1].match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
    if (x) { y = +x[1]; mo = +x[2]; d = +x[3]; }
    else if ((x = m[1].match(/(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})/))) { y = +x[1]; mo = +x[2]; d = +x[3]; }
    else if ((x = m[1].match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) { y = +x[3]; d = +x[1]; mo = +x[2]; if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; } }
    else return null;
    const dt = new Date(y, mo - 1, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  // 連埋時間（分鐘）嘅時間戳，用嚟排返先後次序
  function metaTime(meta) {
    const d = metaDate(meta);
    const m = String(meta || '').match(/^\[([^\]]*)\]/);
    if (!d || !m) return null;
    const t = m[1].match(/(\d{1,2})[:：](\d{2})/);
    if (!t) return d.getTime();
    let h = +t[1];
    if (/pm|下午|晚上/i.test(m[1]) && h < 12) h += 12;
    if (/am|上午|凌晨|早上/i.test(m[1]) && h === 12) h = 0;
    return d.getTime() + (h * 60 + (+t[2])) * 60000;
  }
  const cutoffDate = () => { const c = new Date(); c.setHours(0, 0, 0, 0); c.setDate(c.getDate() - MAX_DAYS); return c; };

  function findScroller(main, firstRow) {
    const ok = n => { const o = getComputedStyle(n).overflowY; return (o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 20; };
    const scrollable = n => { const o = getComputedStyle(n).overflowY; return o === 'auto' || o === 'scroll'; };   // 短對話未必碌得郁，但都係呢個容器
    for (let n = firstRow && firstRow.parentElement; n && n !== document.body; n = n.parentElement) { if (scrollable(n)) return n; if (n === main) break; }
    return Array.from(main.querySelectorAll('div')).filter(ok).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || null;
  }

  // 自動向上碌，等 WhatsApp 載入更早嘅訊息：到對話開頭、夠 MAX_DAYS 日或者夠 MAX_MESSAGES 則就停。只碌畫面，唔會發訊息。
  // 讀取「而家頁面上有」嘅訊息。WhatsApp 只會保留一部分訊息喺頁面（碌上去，下面嘅會被收起），所以要邊碌邊收集。
  function snapshot(main) {
    const { rows, fallback } = messageRows(main);
    const out = [];
    const seen = {};
    for (const row of rows) {
      const holder = row.closest('[data-id]');
      const dataId = holder ? holder.getAttribute('data-id') || '' : '';

      let dir = '?';
      if (row.classList.contains('message-in')) dir = 'in';
      else if (row.classList.contains('message-out')) dir = 'out';
      else if (/^true_/.test(dataId)) dir = 'out';
      else if (/^false_/.test(dataId)) dir = 'in';

      const bubble = fallback ? row : row.querySelector('div[data-pre-plain-text]');
      let meta = '';
      let text = '';
      let quote = '';
      if (bubble) {
        meta = (bubble.getAttribute('data-pre-plain-text') || '').trim();
        // 「回覆某則訊息」嘅氣泡入面有兩段字：先係被引用嘅舊訊息，後係真正新打嘅內容。新內容係最後嗰段。
        const spans = Array.from(bubble.querySelectorAll('span.selectable-text')).filter(sp => !sp.parentElement.closest('span.selectable-text'));
        if (spans.length) {
          text = (spans[spans.length - 1].innerText || '').trim();
          if (spans.length > 1) quote = (spans[0].innerText || '').trim();
        } else text = (bubble.innerText || '').trim();
        const qEl = bubble.querySelector('.quoted-mention, [aria-label="引用的訊息"], [aria-label="引用訊息"], [aria-label="Quoted message"], [aria-label="Quoted Message"]');
        if (qEl && !quote) {
          const qt = (qEl.innerText || '').trim();
          if (qt && qt !== text) quote = qt;
          else if (qt) {                              // 只捉到引用嗰段：喺成個氣泡搵返引用之後嘅字
            const full = (bubble.innerText || '').trim();
            const rest = full.slice(full.lastIndexOf(qt) + qt.length).trim();
            quote = qt;
            text = rest || '[非文字回覆]';
          }
        }
      }
      if (!text) {
        if (row.querySelector('[data-icon*="ptt"], [data-icon*="audio"]')) text = '[語音]';
        else if (row.querySelector('img, video')) text = '[圖片／影片]';
        else text = '[非文字訊息]';
      }
      // 後備訊號：我方發出嘅訊息先會有「剔」(已傳送／已讀)。只當正面證據用。
      if (dir === '?' && bubble) {
        let box = bubble;
        while (box.parentElement && box.parentElement !== main &&
               box.parentElement.querySelectorAll('div[data-pre-plain-text]').length === 1) box = box.parentElement;
        if (box.querySelector(TICK_SELECTOR)) dir = 'out';
      }
      const author = cleanText(meta.replace(/^\[[^\]]*\]\s*/, '').replace(/[:：]\s*$/, ''));
      text = text.slice(0, MAX_TEXT);
      let key = dataId || (meta + '|' + text + '|' + quote.slice(0, 40));
      if (!dataId) { const n = (seen[key] = (seen[key] || 0) + 1); if (n > 1) key += '#' + n; }   // 同一分鐘兩則一模一樣嘅訊息都要保留
      out.push({ key, dataId, dir, meta, author, text, quote: quote.slice(0, 300) });
    }
    return out;
  }

  // 將新一批訊息併入已收集嘅清單（同一則唔會重複），回傳今次新加咗幾多則。最後次序由 readChat 按時間排。
  function mergeSnapshot(list, index, snap) {
    let added = 0;
    let pos = -1;                                  // 今批入面最近一則「已收集」訊息喺清單嘅位置
    const head = [];                               // 排喺第一則已收集訊息之前嘅新訊息
    for (const m of snap) {
      const ex = index.get(m.key);
      if (ex) {
        if (ex.dir === '?' && m.dir !== '?') ex.dir = m.dir;
        if (!ex.quote && m.quote) ex.quote = m.quote;
        let at = list.indexOf(ex);
        if (head.length) { list.splice(at, 0, ...head); added += head.length; at += head.length; head.length = 0; }
        pos = at;
      } else {
        index.set(m.key, m);
        if (pos === -1) head.push(m);
        else { list.splice(pos + 1, 0, m); pos++; added++; }
      }
    }
    if (head.length) { list.unshift(...head); added += head.length; }
    return added;
  }

  const rowBubble = row => (row.matches && row.matches('div[data-pre-plain-text]')) ? row : row.querySelector('div[data-pre-plain-text]');
  // 頁面上訊息行嘅「指紋」：行數＋頭尾兩則。用嚟判斷 WhatsApp 畫好未。
  function rowsSig(main) {
    const rows = messageRows(main).rows;
    const s = r => { if (!r) return ''; const b = rowBubble(r); return b ? (b.getAttribute('data-pre-plain-text') || '') + '#' + (b.textContent || '').length : 'x'; };
    return rows.length + '|' + s(rows[0]) + '|' + s(rows[rows.length - 1]);
  }
  // 碌完之後等畫面停定先讀。expectFrom：碌之前嘅指紋，有俾就先等到畫面真係變咗（最多 waitChange 毫秒），再等佢停定。
  // 回傳畫面用咗幾耐先變（毫秒）；冇變就回傳 -1。
  async function settle(main, getScroller, expectFrom, waitChange) {
    const t0 = Date.now();
    let latency = -1;
    await sleep(100);
    if (expectFrom != null) {
      while (rowsSig(main) === expectFrom && Date.now() - t0 < (waitChange || 800)) await sleep(60);
      if (rowsSig(main) !== expectFrom) latency = Date.now() - t0;
    }
    const full = () => { const sc = getScroller(); return rowsSig(main) + '|' + (sc ? sc.scrollHeight + '|' + Math.round(sc.scrollTop) : ''); };
    let last = full(), same = 0;
    const t1 = Date.now();
    while (Date.now() - t1 < 2500) {
      await sleep(100);
      const now = full();
      if (now === last) { if (++same >= 2) break; } else { same = 0; last = now; }
    }
    return latency;
  }

  // 自動載入並收集成個對話：到對話開頭、夠 MAX_DAYS 日或者夠 MAX_MESSAGES 則就停。只碌畫面，唔會發訊息。
  // WhatsApp 只會顯示畫面附近嘅訊息，而且畫面更新有延遲，所以：
  //   第 1 輪（向上）：每次將「頁面最頂嗰則」拉到畫面底，等上面嘅訊息畫好先讀，一則接一則唔會跳過；
  //   之後（核對）：由頂到底再行一次，如果發現有第 1 輪冇讀到嘅訊息，就再由底向上補，直到一輪落嚟冇新發現為止。
  async function loadEarlier(onProgress) {
    const main = document.querySelector('#main');
    if (!main) return { reason: 'nochat', scroller: null, messages: [], gaps: 0, passes: 0, verified: true };
    const cutoff = cutoffDate();
    const started = Date.now();
    const LIMIT = 180000;
    const list = [];
    const index = new Map();
    let gaps = 0;
    let passes = 0;
    let scroller = null;
    const getScroller = () => (scroller = (scroller && document.body.contains(scroller)) ? scroller : findScroller(main, messageRows(main).rows[0]));
    const fire = sc => sc.dispatchEvent(new Event('scroll', { bubbles: true }));
    const timedOut = () => Date.now() - started > LIMIT;
    const collect = () => {
      const snap = snapshot(main);
      const topFresh = !!snap.length && !index.has(snap[0].key);     // 頁面最頂嗰則係咪第一次見（唔係嘅話，可能只係長期留喺頁面嘅舊訊息）
      const added = snap.length ? mergeSnapshot(list, index, snap) : 0;
      if (onProgress) onProgress(list.length, passes);
      return { snap, added, topFresh };
    };
    const oldest = () => { let best = null, bt = Infinity; for (const m of list) { const t = metaTime(m.meta); if (t != null && t < bt) { bt = t; best = m; } } return best; };
    const canScroll = sc => !!sc && sc.scrollHeight > sc.clientHeight + 2;

    // 第 1 輪：向上，兼等 WhatsApp 載入更早嘅訊息
    async function passUp() {
      let prevTop = null, lastMove = '', pxStuck = 0, sigBefore = null;
      let lat = 250;                                 // 觀察到 WhatsApp 畫新訊息要幾耐，用嚟決定等幾耐先當「上面冇嘢」
      const waitFor = () => Math.min(1000, Math.max(450, Math.round(lat * 3 + 150)));
      for (let i = 0; i < 3000; i++) {
        const l = await settle(main, getScroller, sigBefore, waitFor());
        if (l >= 0) lat = Math.max(l, lat * 0.8);
        const { snap, topFresh } = collect();
        const sc = getScroller();
        if (list.length >= MAX_MESSAGES) return 'count';
        const old = oldest();
        const od = old && metaDate(old.meta);
        if (od && od < cutoff) return 'days';
        if (timedOut()) return 'timeout';
        if (!sc) return list.length ? 'noscroll' : 'start';

        const rows = messageRows(main).rows;
        const topKey = snap.length ? snap[0].key : null;
        if (lastMove === 'anchor' && prevTop && !snap.some(m => m.key === prevTop)) gaps++;   // 啱啱拉落畫面底嗰則唔見咗：可能接唔上
        sigBefore = rowsSig(main);
        if (topKey && (topFresh || prevTop === null) && topKey !== prevTop && rows[0] && rows[0].scrollIntoView && canScroll(sc)) {
          // 有新嘅「最頂一則」：將佢嘅頂部放到畫面下方（細訊息成則見到；超長訊息只留頂部一截），等上面嘅訊息畫出嚟
          prevTop = topKey; lastMove = 'anchor'; pxStuck = 0;
          const rh = rows[0].getBoundingClientRect ? rows[0].getBoundingClientRect().height : 0;
          const keep = Math.max(60, Math.min(rh || 60, Math.floor(sc.clientHeight * 0.3)));
          rows[0].scrollIntoView({ block: 'start' });
          const at = sc.scrollTop;
          sc.scrollTop = Math.max(0, at - (sc.clientHeight - keep));
          fire(sc);
          continue;
        }
        const before = sc.scrollTop;
        if (before > 2 && pxStuck < 4) {                                                   // 上面冇新嘢（一堆相／未畫好）：逐半個畫面向上
          sc.scrollTop = Math.max(0, before - Math.max(120, Math.floor(sc.clientHeight * 0.5)));
          fire(sc);
          await sleep(50);
          if (sc.scrollTop >= before - 1) pxStuck++; else pxStuck = 0;
          lastMove = 'pixel';
          continue;
        }
        // 已到頂（或者點都碌唔郁）：等 WhatsApp 載入更早嘅訊息，試 3 次都冇新嘢就當到咗對話開頭
        if (before > 2) gaps++;                                                             // 唔係真係到頂就要硬跳，記低
        lastMove = 'top'; pxStuck = 0;
        let loaded = false;
        for (let k = 0; k < (canScroll(sc) ? 3 : 1) && !loaded; k++) {
          const sizeBefore = list.length;
          const heightBefore = sc.scrollHeight;
          const sig = rowsSig(main);
          sc.scrollTop = 0;
          fire(sc);
          await settle(main, getScroller, sig, 900);
          collect();
          loaded = !(list.length === sizeBefore && sc.scrollHeight === heightBefore && sc.scrollTop <= 2 && rowsSig(main) === sig);
        }
        if (!loaded) {
          const older = Array.from(main.querySelectorAll('button, div[role="button"]')).some(b => /較舊|较旧|older messages/i.test(b.textContent || ''));
          return older ? 'phone' : 'start';
        }
        sigBefore = null;
      }
      return 'timeout';
    }

    // 核對輪：逐段碌（每段唔夠一個畫面），唔會觸發載入更早訊息。回傳今輪新發現幾多則。
    async function sweep(dir) {
      let added = 0, stuck = 0;
      const target = dir < 0 ? oldest() : null;
      for (let i = 0; i < 3000; i++) {
        await settle(main, getScroller);
        const r = collect();
        added += r.added;
        const sc = getScroller();
        if (!sc || timedOut()) break;
        const before = sc.scrollTop;
        if (dir > 0 && before + sc.clientHeight >= sc.scrollHeight - 2) break;
        if (dir < 0 && (before <= 2 || (target && r.snap.length && r.snap[0].key === target.key))) break;
        const step = Math.max(120, Math.floor(sc.clientHeight * 0.8));
        sc.scrollTop = Math.max(0, before + dir * step);
        fire(sc);
        await sleep(50);
        if (Math.abs(sc.scrollTop - before) < 1) { if (++stuck >= 5) break; } else stuck = 0;
      }
      return added;
    }

    const sc0 = getScroller();
    if (sc0) { sc0.scrollTop = sc0.scrollHeight; fire(sc0); }      // 先去最底，確保最新嘅訊息一定收集到
    passes = 1;
    let reason = await passUp();
    let verified = false;
    if (reason === 'timeout') verified = false;
    else if (!canScroll(getScroller())) verified = true;            // 短對話，成個喺畫面
    else {
      let dir = 1;
      while (passes < 6 && !timedOut()) {
        passes++;
        const added = await sweep(dir);
        if (!added && !timedOut()) { verified = true; break; }
        dir = -dir;
      }
      if (!verified && timedOut()) reason = 'timeout';
    }
    return { reason, scroller: getScroller(), messages: list, gaps, passes, verified };
  }

  function readChat(cutoff, collected) {
    const main = document.querySelector('#main');
    if (!main) return null;

    let title = '';
    const header = main.querySelector('header');
    if (header) {
      const t = header.querySelector('span[dir="auto"]');
      title = ((t && t.textContent) || header.innerText.split('\n')[0] || '').trim();
    }

    const raw = (collected && collected.length) ? collected : snapshot(main);
    // 邊碌邊收集嘅次序未必可靠，所以一律按訊息上面嘅時間排返（同一分鐘就保持原本次序）
    let lastTs = 0;
    const messages = raw.map((x, i) => { const ts = metaTime(x.meta); if (ts != null) lastTs = ts; return { x, i, ts: ts != null ? ts : lastTs }; })
      .sort((a, b) => (a.ts - b.ts) || (a.i - b.i)).map(o => o.x);
    const jid = (messages.filter(x => x.dataId)[0] || { dataId: '' }).dataId;

    const isGroup = /@g\.us/.test(jid);

    // 電話：1) WhatsApp 帳號號碼  2) 對話頂部顯示嘅號碼  3) 都冇就留空，由用戶喺下面嘅號碼掣揀
    const headerNums = header ? findPhones(header.innerText) : [];
    let phone = '';
    const m = jid.match(/_(\d{8,15})@c\.us/);
    if (m) phone = localPhone(m[1]);
    else if (headerNums.length) phone = headerNums[0];
    else if (digits(title).length >= 8 && !/[A-Za-z一-鿿]/.test(title)) phone = digits(title);

    // 仲未分到邊個講嘅訊息：用訊息上面嘅發送人名分。
    // 一對一對話只有兩個發送人：同對話標題／客人號碼一樣嗰個係客人，另一個係我方。
    const norm = x => cleanText(x).replace(/\s+/g, '').toLowerCase();
    const isCustomer = a => !!a && (norm(a) === norm(title) ||
      (!!phone && digits(a).length >= 8 && localPhone(digits(a)) === phone));
    const count = (arr) => arr.reduce((o, a) => { if (a) o[a] = (o[a] || 0) + 1; return o; }, {});
    const outAuthors = count(messages.filter(x => x.dir === 'out').map(x => x.author));
    const ourAuthor = Object.keys(outAuthors).sort((x, y) => outAuthors[y] - outAuthors[x])[0] || '';
    const authors = Object.keys(count(messages.map(x => x.author)));
    const customerAuthor = authors.filter(isCustomer)[0] || '';
    for (const msg of messages) {
      if (msg.dir !== '?' || !msg.author) continue;
      if (ourAuthor && msg.author === ourAuthor && !isCustomer(msg.author)) msg.dir = 'out';
      else if (isCustomer(msg.author)) msg.dir = 'in';
      else if (ourAuthor) msg.dir = 'in';
      else if (customerAuthor) msg.dir = 'out';
    }
    // 只留最近 MAX_DAYS 日、最多 MAX_MESSAGES 則（讀唔到日期嘅訊息照留）
    const kept = messages.filter(x => { const d = metaDate(x.meta); return !cutoff || !d || d >= cutoff; }).slice(-MAX_MESSAGES);
    const dirCount = { in: 0, out: 0, unknown: 0 };
    for (const msg of kept) dirCount[msg.dir === 'in' ? 'in' : (msg.dir === 'out' ? 'out' : 'unknown')]++;

    // 對話入面出現過嘅號碼（只計客人發嘅訊息，唔計自己發嘅）
    const numbers = [];
    const push = n => { if (n && !numbers.includes(n)) numbers.push(n); };
    push(phone);
    headerNums.forEach(push);
    for (const msg of kept) if (msg.dir !== 'out') findPhones(msg.text).forEach(push);

    const perDay = [];
    for (const msg of kept) {
      const d = metaDate(msg.meta);
      const label = d ? (d.getDate() + '/' + (d.getMonth() + 1)) : '日期不明';
      if (perDay.length && perDay[perDay.length - 1].label === label) perDay[perDay.length - 1].n++;
      else perDay.push({ label, n: 1 });
    }
    return { title, isGroup, phone, numbers, dirCount, perDay, messages: kept.map(x => ({ dir: x.dir, meta: x.meta, author: x.author, text: x.text, quote: x.quote || '' })), total: messages.length };
  }

  // ───────── 樣式 ─────────
  GM_addStyle(`
    #cl-fab{position:fixed;top:72px;right:24px;z-index:99998;padding:8px 14px;border:0;border-radius:18px;
      background:#0b7a5a;color:#fff;font-size:14px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3);display:none}
    #cl-mask{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
    #cl-fab.cl-min{background:#c77700}
    #cl-panel .cl-head{display:flex;align-items:flex-start;gap:8px}
    #cl-panel .cl-head h3{flex:1}
    #cl-panel .cl-pest{border:1px dashed #c9a227;border-radius:6px;padding:4px 8px;margin-top:10px}
    #cl-panel .cl-air{border:1px dashed #4a90c8;border-radius:6px;padding:4px 8px;margin-top:10px}
    #cl-panel .cl-back{background:#fff3cd;border:1px solid #e0c060;border-radius:6px;padding:6px 8px;margin:6px 0;font-size:12px;color:#7a5b00}
    #cl-panel{width:440px;max-width:94vw;max-height:92vh;overflow:auto;background:#fff;color:#111;border-radius:10px;
      padding:16px 18px;font:14px/1.5 system-ui,sans-serif}
    #cl-panel h3{margin:0 0 8px;font-size:16px}
    #cl-panel label{display:block;margin:10px 0 3px;font-weight:600}
    #cl-panel input,#cl-panel select,#cl-panel textarea{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #bbb;
      border-radius:6px;font:inherit;background:#fff;color:#111}
    #cl-panel .cl-row{display:flex;gap:8px;align-items:center;margin-bottom:6px}
    #cl-panel .cl-row input{flex:0 0 120px}
    #cl-panel .cl-row input.cl-s{flex:0 0 64px}
    #cl-panel .cl-row input.cl-t{flex:0 0 104px}
    #cl-panel .cl-row.cl-wrap{flex-wrap:wrap}
    #cl-panel .cl-row.cl-wrap .cl-hint{flex:1 1 60%}
    #cl-panel input[type=checkbox]{width:auto;margin:0 6px 0 0;vertical-align:middle}
    #cl-panel label.cl-check{font-weight:400;cursor:pointer}
    #cl-panel .cl-hint{flex:1;font-size:12px;color:#555}
    #cl-panel .cl-warn{color:#b26a00}
    #cl-panel .cl-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}
    #cl-panel .cl-chips .cl-hint{flex:0 0 100%}
    #cl-panel .cl-two{display:flex;gap:8px}
    #cl-panel .cl-info{font-size:12px;color:#555;margin:4px 0}
    #cl-panel .cl-err{color:#c62828;margin-top:8px;white-space:pre-wrap}
    #cl-panel .cl-ok{color:#0b7a5a;margin-top:8px;white-space:pre-wrap}
    #cl-panel .cl-btns{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}
    #cl-panel button{padding:7px 14px;border-radius:6px;border:1px solid #bbb;background:#f3f3f3;color:#111;cursor:pointer;font:inherit}
    #cl-panel button.cl-primary{background:#0b7a5a;border-color:#0b7a5a;color:#fff}
    #cl-panel button.cl-mini{padding:2px 8px}
    #cl-panel button:disabled{opacity:.5;cursor:default}
    #cl-panel pre{background:#f6f6f6;border:1px solid #ddd;border-radius:6px;padding:8px;max-height:240px;overflow:auto;
      font-size:12px;white-space:pre-wrap;word-break:break-all}
    #cl-panel .cl-badge{display:inline-block;font-size:12px;padding:1px 8px;border-radius:10px;background:#fff3cd;color:#7a5b00;margin-left:6px}
  `);

  // ───────── 面板 ─────────
  let loading = false;
  let minimized = null;   // 縮細咗嘅面板：{ mask, title, restore }
  function currentChatTitle() {
    const header = document.querySelector('#main header');
    if (!header) return '';
    const t = header.querySelector('span[dir="auto"]');
    return ((t && t.textContent) || header.innerText.split('\n')[0] || '').trim();
  }
  function setFabNormal() { fab.textContent = '🤖 AI 開單'; fab.classList.remove('cl-min'); }
  async function openPanel() {
    if (minimized) {
      const m = minimized;
      const now = currentChatTitle();
      if (now && m.title && now !== m.title) {
        const reread = confirm('你而家開緊「' + now + '」，唔係縮細咗嗰張（「' + m.title + '」）。\n\n撳「確定」：放棄嗰張，重新讀取而家呢個對話。\n撳「取消」：返回「' + m.title + '」嗰張（之前填嘅資料保留）。');
        if (reread) { m.mask.remove(); minimized = null; setFabNormal(); }
        else { m.restore(true); return; }
      } else { m.restore(false); return; }
    }
    if (loading || document.getElementById('cl-mask')) return;
    loading = true;
    let load = { reason: 'nochat', scroller: null, gaps: 0, passes: 0, verified: true };
    let chat = null;
    try {
      fab.textContent = '⏳ 載入緊對話…';
      load = await loadEarlier((n, pass) => { fab.textContent = (pass > 1 ? '⏳ 核對緊有冇讀漏… ' : '⏳ 載入緊對話… ') + n + ' 則'; });
      chat = readChat(cutoffDate(), load.messages);
      if (load.scroller) load.scroller.scrollTop = load.scroller.scrollHeight;
    } catch (e) {
      console.log('[匠人AI開單] 載入對話失敗', e);
      chat = readChat(cutoffDate());
      load = { reason: 'error', scroller: null, gaps: 0, passes: 0, verified: false };
    } finally {
      setFabNormal();
      loading = false;
    }
    if (chat) { chat.load = load.reason; chat.gaps = load.gaps || 0; chat.passes = load.passes || 0; chat.verified = load.verified !== false; }
    buildPanel(chat);
  }

  const LOAD_TEXT = {
    start: '✅ 已讀到對話開頭',
    days: '✅ 已讀返最近 ' + MAX_DAYS + ' 日',
    count: '⚠️ 已到 ' + MAX_MESSAGES + ' 則上限，更早嘅冇讀',
    timeout: '⚠️ 載入太耐，可能未讀齊',
    phone: '⚠️ 更早嘅訊息要先喺 WhatsApp 撳「取得較舊訊息」，之後再開呢個面板',
    noscroll: '⚠️ 未能自動載入更早訊息，請自己向上碌再開',
    error: '⚠️ 自動載入出錯，只讀到畫面已有嘅訊息',
  };

  function buildPanel(chat) {
    const requestId = uuid();
    let sent = false;

    const msgBox = el('div');
    const out = el('pre', { style: 'display:none' });
    const say = (cls, text) => { msgBox.className = cls; msgBox.textContent = text; };

    const phoneIn = el('input', { type: 'text', inputmode: 'numeric', placeholder: '客人電話' });
    const chipsBox = el('div', { class: 'cl-chips' });
    const contactNameIn = el('input', { type: 'text', placeholder: '稱呼，例如：伍太' });
    const contactPhoneIn = el('input', { type: 'text', inputmode: 'numeric', placeholder: '電話' });
    const contactChips = el('div', { class: 'cl-chips' });
    const salesSel = el('select', null, SALES.map(s => el('option', { value: String(s.id), text: s.label })));
    const teamSel = el('select', null, [el('option', { value: '', text: '請選擇' })]
      .concat(TEAMS.map(t => el('option', { value: t, text: t }))));
    const workerSel = el('select', null, [el('option', { value: '', text: '請選擇' })]
      .concat(WORKERS.map(w => el('option', { value: w.key, text: w.label }))));
    const noteIn = el('textarea', { rows: '2', placeholder: '（可以唔填）補充俾 AI 嘅資料，例如：報價 $3200、兩日工' });
    const rowsBox = el('div');

    const lastSales = GM_getValue('last_sales', '');
    if (lastSales) salesSel.value = lastSales;

    // 單類型：一般清潔（姐姐按日計，自己填金額）／家居清潔（姐姐按鐘計，填鐘數同人數，自動計）
    const typeSel = el('select', null, [
      el('option', { value: 'normal', text: '一般清潔（姐姐人工自己填金額）' }),
      el('option', { value: 'home', text: '家居清潔（姐姐人工 $' + HOME_RATE + '／小時，最少 ' + HOME_MIN_HOURS + ' 小時）' }),
      el('option', { value: 'single', text: '單項服務（冇姐姐：冷氣、地氈、梳化、滅蟲、通渠…）' }),
    ]);
    const workerHint = el('div', { class: 'cl-info' });
    const rowsLabel = el('label', { text: '姐姐支出（每次上門一行）' });
    const isHome = () => typeSel.value === 'home';
    const isSingle = () => typeSel.value === 'single';
    // 單項服務（冇姐姐）：一個預約，自己揀師傅；可以填一行外判支出（例如冷❄️ 嘅「冷氣」）
    const singleSel = el('select', null, [el('option', { value: '', text: '請選擇' })]
      .concat(WORKERS.filter(w => w.key !== 'clean').map(w => el('option', { value: w.key, text: w.label }))));
    const singleDate = el('input', { type: 'date', title: '上門日期' });
    const singleTime = el('input', { type: 'time', title: '上門時間' });
    const extName = el('input', { type: 'text', placeholder: '支出名稱（例如：冷氣）' });
    const extAmt = el('input', { type: 'number', min: '0', step: '1', placeholder: '金額' });
    singleSel.addEventListener('change', () => { if (singleSel.value === AIRCON_KEY && !extName.value.trim()) extName.value = '冷氣'; });
    const singleBox = el('div', { class: 'cl-pest', style: 'display:none' }, [
      el('label', { text: '負責師傅' }), singleSel,
      el('label', { text: '上門日期同時間' }),
      el('div', { class: 'cl-two' }, [singleDate, singleTime]),
      el('label', { text: '外判支出（可以唔填；冷❄️ 嘅單請填「冷氣」同金額）' }),
      el('div', { class: 'cl-two' }, [extName, extAmt]),
    ]);
    // 害蟲防治：同一張發票另加一個師傅預約；清潔可以暫時未定日期
    const pestChk = el('input', { type: 'checkbox' });
    const pestSel = el('select', null, [el('option', { value: '', text: '請選擇' })]
      .concat(WORKERS.filter(w => PEST_WORKERS.includes(w.key)).map(w => el('option', { value: w.key, text: w.label }))));
    const pestDate = el('input', { type: 'date', title: '滅蟲日期' });
    const pestTime = el('input', { type: 'time', title: '滅蟲時間' });
    const pendChk = el('input', { type: 'checkbox' });
    const pendLabel = el('label', { class: 'cl-check' }, [pendChk, '清潔日期未定：暫時唔開清潔預約（發票照包清潔服務，之後喺 CRM 自己加預約）']);
    const pestInner = el('div', { style: 'display:none' }, [
      el('label', { text: '滅蟲師傅' }), pestSel,
      el('label', { text: '滅蟲日期同時間' }),
      el('div', { class: 'cl-two' }, [pestDate, pestTime]),
      pendLabel,
    ]);
    const pestChkLabel = el('label', { class: 'cl-check' }, [pestChk, '🐜 另加害蟲防治預約（同一張發票，師傅另外到場）']);
    const pestBox = el('div', { class: 'cl-pest' }, [pestChkLabel, pestInner]);
    const isPending = () => !isSingle() && pestChk.checked && pendChk.checked;
    // 清潔單連冷氣：冷❄️ 同日到場 → 加做清潔預約嘅額外職工，另加一行外判支出「冷氣」
    const airChk = el('input', { type: 'checkbox' });
    const airVisit = el('input', { type: 'number', min: '1', step: '1', value: '1', title: '跟第幾次上門' });
    const airAmt = el('input', { type: 'number', min: '0', step: '50', placeholder: '冷氣外判支出 $（例如 800；師傅現場收現金就留空）' });
    const airInner = el('div', { style: 'display:none' }, [
      el('label', { text: '跟第幾次上門（冷❄️ 會加做嗰個預約嘅額外職工）' }), airVisit,
      el('label', { text: '冷氣外判支出（名稱自動用「冷氣」，排喺姐姐支出後面）' }), airAmt,
      el('div', { class: 'cl-info', text: '家居清潔另有師傅到場嘅話，冷❄️ 會加喺師傅嗰個預約。' }),
    ]);
    const airBox = el('div', { class: 'cl-air' }, [
      el('label', { class: 'cl-check' }, [airChk, '❄️ 連冷氣：冷❄️ 同日到場（加做預約嘅額外職工＋冷氣支出）']),
      airInner,
    ]);
    airChk.addEventListener('change', () => { airInner.style.display = airChk.checked ? '' : 'none'; });
    // 家居清潔＋其他服務（混合單）：姐姐一個預約、師傅另一個預約
    const mixChk = el('input', { type: 'checkbox' });
    const techSel = el('select', null, [el('option', { value: '', text: '請選擇' })]
      .concat(WORKERS.filter(w => w.key !== 'clean').map(w => el('option', { value: w.key, text: w.label }))));
    const techDate = el('input', { type: 'date', title: '師傅到場日期（唔填＝同家居清潔同一日）' });
    const techTime = el('input', { type: 'time', title: '師傅到場時間' });
    const techBox = el('div', { style: 'display:none' }, [
      el('label', { text: '師傅（第二個預約）' }), techSel,
      el('label', { text: '師傅到場日期同時間（日期唔填＝同家居清潔同一日）' }),
      el('div', { class: 'cl-two' }, [techDate, techTime]),
    ]);
    const mixBox = el('div', { style: 'display:none' }, [
      el('label', { class: 'cl-check' }, [mixChk, '同其他服務一齊落單（例如蒸抽床褥、梳化）：師傅另外到場，開兩個預約']),
      techBox,
    ]);
    mixChk.addEventListener('change', () => { techBox.style.display = mixChk.checked ? '' : 'none'; });
    const refreshRows = () => Array.from(rowsBox.children).forEach(r => r.clRefresh && r.clRefresh());

    function addRow() {
      const row = el('div', { class: 'cl-row' });
      const hint = el('span', { class: 'cl-hint' });
      const idx = () => Array.from(rowsBox.children).indexOf(row) + 1;
      const del = el('button', { class: 'cl-mini', type: 'button', text: '✕', onclick: () => {
        if (rowsBox.children.length > 1) { row.remove(); refreshRows(); }
      } });
      if (isHome()) {
        const hrs = el('input', { class: 'cl-s', type: 'number', min: '0', step: '0.5', placeholder: '鐘數' });
        const ppl = el('input', { class: 'cl-s', type: 'number', min: '1', step: '1', value: '1', title: '幾多位姐姐' });
        const st = el('input', { class: 'cl-t', type: 'time', title: '家居清潔開始時間（可以唔填，唔填就用 AI 喺對話讀到嘅）' });
        row.className = 'cl-row cl-wrap';
        row.clRefresh = () => {
          const h = Number(hrs.value), n = Number(ppl.value);
          if (!hrs.value || !(h > 0)) { hint.className = 'cl-hint'; hint.textContent = '第 ' + idx() + ' 次上門｜鐘數 × 幾多位姐姐｜開始時間可以唔填（唔填就用 AI 讀到嘅）'; return; }
          if (!(n >= 1) || n % 1 !== 0) { hint.className = 'cl-hint cl-warn'; hint.textContent = '第 ' + idx() + ' 次上門｜姐姐人數要係 1 或以上嘅整數'; return; }
          const short = h < HOME_MIN_HOURS;
          hint.className = 'cl-hint' + (short ? ' cl-warn' : '');
          hint.textContent = '第 ' + idx() + ' 次上門｜' + h + ' 鐘 × ' + n + ' 位 × $' + HOME_RATE + ' = $' + Math.round(h * n * HOME_RATE) + (st.value ? '｜' + st.value + ' 開始' : '') + (short ? '｜未夠 ' + HOME_MIN_HOURS + ' 小時起' : '');
        };
        row.clGet = () => {
          if (hrs.value === '') return null;
          const h = Number(hrs.value), n = Number(ppl.value);
          if (!Number.isFinite(h) || h <= 0) return { err: '第 ' + idx() + ' 次上門嘅鐘數唔啱' };
          if (!(n >= 1) || n % 1 !== 0) return { err: '第 ' + idx() + ' 次上門嘅姐姐人數唔啱' };
          return { amount: Math.round(h * n * HOME_RATE), hours: h, staff: n, start: st.value || null };
        };
        hrs.addEventListener('input', row.clRefresh);
        ppl.addEventListener('input', row.clRefresh);
        st.addEventListener('input', row.clRefresh);
        row.appendChild(hrs); row.appendChild(el('span', { text: '鐘 ×' })); row.appendChild(ppl); row.appendChild(el('span', { text: '位' })); row.appendChild(st); row.appendChild(el('span', { text: '起' }));
      } else {
        const amt = el('input', { type: 'number', min: '0', step: '50', placeholder: '金額 $' });
        row.clRefresh = () => {
          const v = Number(amt.value);
          if (!amt.value || v <= 0) { hint.className = 'cl-hint'; hint.textContent = '第 ' + idx() + ' 次上門'; return; }
          if (v % RATE === 0) { hint.className = 'cl-hint'; hint.textContent = '第 ' + idx() + ' 次上門｜' + (v / RATE) + ' 人 × $' + RATE; }
          else { hint.className = 'cl-hint cl-warn'; hint.textContent = '第 ' + idx() + ' 次上門｜唔係 $' + RATE + ' 嘅倍數（按鐘計就冇問題）'; }
        };
        row.clGet = () => {
          if (amt.value === '') return null;
          const v = Number(amt.value);
          if (!Number.isFinite(v) || v <= 0) return { err: '第 ' + idx() + ' 次上門嘅金額唔啱' };
          return { amount: Math.round(v) };
        };
        amt.addEventListener('input', row.clRefresh);
        row.appendChild(amt);
      }
      row.appendChild(hint); row.appendChild(del);
      rowsBox.appendChild(row);
      row.clRefresh();
    }
    const cleanParts = [];   // 單項服務時要收埋嘅清潔欄（喺下面砌面板時填入）
    function applyPest() {
      pestBox.style.display = isSingle() ? 'none' : '';
      airBox.style.display = isSingle() ? 'none' : '';
      singleBox.style.display = isSingle() ? '' : 'none';
      const on = !isSingle() && pestChk.checked;
      pestInner.style.display = on ? '' : 'none';
      if (!on) pendChk.checked = false;
      if (isHome()) mixBox.style.display = isPending() ? 'none' : '';   // 清潔未定就唔使揀師傅第二個預約
    }
    pestChk.addEventListener('change', applyPest);
    pendChk.addEventListener('change', applyPest);
    function applyType() {
      while (rowsBox.firstChild) rowsBox.removeChild(rowsBox.firstChild);
      addRow();
      cleanParts.forEach(n => { n.style.display = isSingle() ? 'none' : ''; });
      applyPest();
      if (isSingle()) {
        if (workerSel.value === 'clean') workerSel.value = '';
        teamSel.value = '';
        mixChk.checked = false; techBox.style.display = 'none'; mixBox.style.display = 'none';
        workerHint.textContent = '';
        noteIn.placeholder = '（可以唔填）補充俾 AI 嘅資料，例如：洗兩部分體冷氣 $1300';
      } else if (isHome()) {
        workerSel.value = 'clean';                 // 家居清潔冇負責人：預設清🧹，照樣可以自己改
        rowsLabel.textContent = '姐姐支出（每次上門一行：鐘數 × 幾多位姐姐，開始時間可以唔填）';
        workerHint.textContent = '家居清潔冇負責人，姐姐嗰個預約用「清🧹」。如果同其他服務一齊落單，請剔下面嗰格，再揀師傅同填到場時間。';
        mixBox.style.display = '';
        noteIn.placeholder = '（可以唔填）補充俾 AI 嘅資料，例如：每小時 $250、9:00–13:00';
      } else {
        if (workerSel.value === 'clean') workerSel.value = '';
        mixChk.checked = false; techBox.style.display = 'none'; mixBox.style.display = 'none';
        rowsLabel.textContent = '姐姐支出（每次上門一行）';
        workerHint.textContent = '';
        noteIn.placeholder = '（可以唔填）補充俾 AI 嘅資料，例如：報價 $3200、兩日工';
      }
    }
    typeSel.addEventListener('change', applyType);
    applyType();

    const sendBtn = el('button', { class: 'cl-primary', type: 'button', text: previewReason() ? '👀 預覽（唔會送出）' : '🤖 AI 開單' });
    const close = () => { mask.remove(); if (minimized && minimized.mask === mask) { minimized = null; setFabNormal(); } };
    const backNote = el('div', { class: 'cl-back', style: 'display:none' });
    const minimize = () => {
      mask.style.display = 'none';
      const who = (chat && chat.title) || '';
      minimized = {
        mask: mask,
        title: who,
        restore: (otherChat) => {
          minimized = null;
          setFabNormal();
          backNote.style.display = otherChat ? '' : 'none';
          backNote.textContent = otherChat ? '⚠️ 你而家睇緊另一個對話，但呢張單用嘅仍然係「' + who + '」嘅對話內容同電話。' : '';
          mask.style.display = 'flex';
        },
      };
      fab.textContent = '📋 返回開單' + (who ? '（' + (who.length > 12 ? who.slice(0, 12) + '…' : who) + '）' : '');
      fab.classList.add('cl-min');
    };

    const info = el('div', { class: 'cl-info' });
    if (!chat) {
      info.textContent = '⚠️ 未開任何對話。請先撳入一個客人對話。';
      sendBtn.disabled = true;
    } else if (chat.isGroup) {
      info.textContent = '⚠️ 呢個係群組，唔係客人對話，所以唔會開單。';
      sendBtn.disabled = true;
    } else {
      phoneIn.value = localPhone(chat.phone);
      const fillChips = (box, input) => {
        while (box.firstChild) box.removeChild(box.firstChild);
        if (!chat.numbers.length) return;
        box.appendChild(el('span', { class: 'cl-hint', text: 'WhatsApp 號碼同客人喺對話提過嘅號碼（撳一下填入）：' }));
        for (const n of chat.numbers) {
          box.appendChild(el('button', { class: 'cl-mini', type: 'button', text: n, onclick: () => { input.value = n; } }));
        }
      };
      const renderChips = () => { fillChips(chipsBox, phoneIn); fillChips(contactChips, contactPhoneIn); };
      renderChips();

      // 頂部冇顯示號碼（已儲存嘅聯絡人）→ 去「聯絡人資料」讀 WhatsApp 號碼做預設，之後照樣可以自己改
      if (!chat.phone) {
        phoneIn.placeholder = '搵緊 WhatsApp 號碼…';
        lookupWhatsAppPhone().then(num => {
          phoneIn.placeholder = '客人電話';
          if (!num) return;
          chat.phone = num;
          chat.numbers = [num].concat(chat.numbers.filter(x => x !== num));
          if (!phoneIn.value) phoneIn.value = num;   // 你已經打咗嘢就唔會蓋過
          renderChips();
        });
      }
      const first = chat.messages[0];
      info.textContent = '對話：' + (chat.title || '（讀唔到名）') + '｜讀到 ' + chat.messages.length + ' 則訊息' +
        (first && first.meta ? '，由 ' + (String(first.meta).match(/^\[([^\]]*)\]/) || ['', first.meta])[1] + ' 開始' : '') + '\n' + (LOAD_TEXT[chat.load] || '');
      info.textContent += '\n客人 ' + chat.dirCount.in + ' 則｜我方 ' + chat.dirCount.out + ' 則' + (chat.dirCount.unknown ? '｜分唔到 ' + chat.dirCount.unknown + ' 則' : '');
      info.style.whiteSpace = 'pre-wrap';
      if (chat.perDay && chat.perDay.length) info.textContent += '\n每日則數：' + chat.perDay.map(x => x.label + '（' + x.n + '）').join('、') + '\n↑ 請對一對有冇邊日漏咗。相片同語音唔計在內。';
      if (!chat.verified) info.textContent += '\n⚠️ 核對咗 ' + chat.passes + ' 輪都仲發現有讀漏，今次可能未讀齊。請關咗面板再開一次；仲係咁就影低呢個畫面俾 Austin。';
      else if (chat.passes > 1) info.textContent += '\n✅ 已由頭到尾再核對一次，冇發現讀漏（共 ' + chat.passes + ' 輪）';
      if (chat.messages.length === 0) { info.textContent += '\n⚠️ 一則訊息都讀唔到，WhatsApp 可能改咗版面。'; }
      else if (chat.dirCount.unknown > chat.messages.length / 2) { info.textContent += '\n⚠️ 大部分訊息分唔到係客人定我方講，AI 會讀錯。請先用預覽模式影圖俾 Austin。'; }
      else if (!chat.dirCount.in || !chat.dirCount.out) { info.textContent += '\n⚠️ 只讀到一邊嘅訊息，請核對係咪啱。'; }
    }

    function collect() {
      const errs = [];
      const phone = digits(phoneIn.value);
      if (phone.length < 8) errs.push('請填客人電話');
      const single = isSingle(), pending = isPending();
      if (!single && !pending && !teamSel.value) errs.push('請揀姐姐組別');
      if (!single && !pending && !workerSel.value) errs.push('請揀職工');
      const cName = contactNameIn.value.trim();
      const cPhone = digits(contactPhoneIn.value);
      if ((cName || cPhone) && !(cName && cPhone.length >= 8)) errs.push('當日聯絡人要齊稱呼同電話（唔使就兩格都留空）');
      if (cPhone && cPhone === phone) errs.push('當日聯絡人電話同客人電話一樣，唔使填');
      const expenses = [];
      Array.from(rowsBox.children).forEach(row => {
        const r = row.clGet ? row.clGet() : null;
        if (!r) return;
        if (r.err) { errs.push(r.err); return; }
        expenses.push(Object.assign({ visit: expenses.length + 1, name: '姐姐人工(' + teamSel.value + ')' }, r));
      });
      if (single) {                         // 單項服務：冇姐姐支出，只有（可選）一行外判支出
        expenses.length = 0;
        const en = extName.value.trim();
        const ea = Number(extAmt.value);
        if (extAmt.value !== '' && !(ea > 0)) errs.push('外判支出金額要大過 0');
        else if (ea > 0 && !en) errs.push('外判支出要填名稱（例如：冷氣）');
        else if (ea > 0) expenses.push({ visit: 1, name: en, amount: Math.round(ea) });
      }
      if (!single && expenses.length && !teamSel.value) errs.push('填咗姐姐支出就要揀姐姐組別');
      if (isHome() && !pending && !expenses.length) errs.push('家居清潔請填鐘數');
      let pest = null;
      if (!single && pestChk.checked) {
        const pw = WORKERS.find(x => x.key === pestSel.value);
        if (!pw) errs.push('請揀滅蟲師傅');
        if (!pestDate.value) errs.push('請填滅蟲日期');
        if (!pestTime.value) errs.push('請填滅蟲時間');
        if (pw && pestDate.value && pestTime.value) pest = { worker: { id: pw.id, name: pw.label.replace(/（.*$/, '') }, date: pestDate.value, time: pestTime.value };
      }
      let aircon = null;
      if (!single && airChk.checked) {
        const av = Number(airVisit.value);
        const aa = airAmt.value === '' ? null : Number(airAmt.value);
        const nRows = Math.max(1, rowsBox.children.length);
        if (pending) errs.push('清潔日期未定，冇清潔預約可以加冷❄️：請取消「連冷氣」，之後喺 CRM 自己加');
        else if (!(av >= 1) || av % 1 !== 0 || av > nRows) errs.push('冷❄️ 跟第幾次上門要係 1 至 ' + nRows);
        if (aa !== null && !(aa > 0)) errs.push('冷氣外判支出金額要大過 0（師傅現場收現金就留空）');
        if (!errs.length) aircon = { visit: av, amount: aa === null ? null : Math.round(aa) };
      }
      let tech = null;
      if (isHome() && mixChk.checked && !pending) {
        const tw = WORKERS.find(x => x.key === techSel.value);
        if (!tw) errs.push('請揀到場嘅師傅（第二個預約）');
        if (!techTime.value) errs.push('請填師傅到場時間');
        if (tw && techTime.value) tech = { worker: { id: tw.id, name: tw.label.replace(/（.*$/, '') }, date: techDate.value || null, time: techTime.value };
      }
      if (errs.length) return { errs };
      let sv = null;
      if (single) {
        const sw = WORKERS.find(x => x.key === singleSel.value);
        if (!sw) errs.push('請揀負責師傅');
        if (!singleDate.value) errs.push('請填上門日期');
        if (!singleTime.value) errs.push('請填上門時間');
        if (sw && singleDate.value && singleTime.value) sv = { worker: { id: sw.id, name: sw.label.replace(/（.*$/, '') }, date: singleDate.value, time: singleTime.value };
        if (errs.length) return { errs };
      }
      const w = single ? null : WORKERS.find(x => x.key === workerSel.value);
      const s = SALES.find(x => String(x.id) === salesSel.value);
      return {
        payload: {
          request_id: requestId,
          source: 'whatsapp-web',
          branch_id: BRANCH_ID,
          clicked_at: new Date().toISOString(),
          chat_title: chat.title,
          phone,
          load_status: chat.load || null,
          load_gaps: chat.gaps || 0,
          load_passes: chat.passes || 0,
          load_verified: chat.verified !== false,
          script_version: VERSION,
          per_day: chat.perDay || [],
          wa_phone_detected: localPhone(chat.phone) || null,
          phones_in_chat: chat.numbers,
          form: {
            sales: { id: s.id, name: s.label },
            job_type: single ? 'single' : (isHome() ? 'home' : 'normal'),
            team: single ? '' : teamSel.value,
            worker: w ? { id: w.id, name: w.label.replace(/（.*$/, '') } : null,
            pest_visit: pest,
            single_visit: sv,
            cleaning_pending: pending,
            day_contact: cName ? { name: cName, phone: cPhone } : null,
            tech_visit: tech,
            aircon,
            expenses,
            note: noteIn.value.trim(),
          },
          messages: chat.messages,
        },
      };
    }

    sendBtn.addEventListener('click', () => {
      if (sent) return;
      const r = collect();
      if (r.errs) { say('cl-err', r.errs.join('\n')); return; }
      GM_setValue('last_sales', salesSel.value);
      const f = r.payload.form;
      const noExp = (f.expenses.length === 0 && f.job_type !== 'single') ? '\n（留意：未填姐姐支出，張單會冇姐姐人工' + (f.cleaning_pending ? '；之後加清潔預約時記得補返支出同標題波點' : '') + '）' : '';

      if (previewReason()) {
        out.style.display = 'block';
        out.textContent = JSON.stringify(r.payload, null, 2);
        say('cl-ok', '預覽模式（' + previewReason() + '）：以下係將會送去 n8n 嘅內容，冇送出任何嘢。' + noExp);
        return;
      }
      if (!getKey()) { say('cl-err', '未設定驗證 key（Tampermonkey 選單 →「設定驗證 key」）'); return; }

      sendBtn.disabled = true;
      say('cl-info', '送緊去 n8n…');
      GM_xmlhttpRequest({
        method: 'POST',
        url: getUrl(),
        headers: { 'Content-Type': 'application/json', 'X-CL-Key': getKey() },
        data: JSON.stringify(r.payload),
        timeout: 30000,
        onload: res => {
          if (res.status >= 200 && res.status < 300) {
            sent = true;
            say('cl-ok', '✅ 已送出。請去 Telegram 睇批核卡，批准咗先會開單。' + noExp);
          } else {
            sendBtn.disabled = false;
            say('cl-err', '❌ n8n 回應 ' + res.status + '，冇開單。可以再撳一次（同一個編號，唔會重複）。');
          }
        },
        onerror: () => { sendBtn.disabled = false; say('cl-err', '❌ 連唔到 n8n，冇開單。'); },
        ontimeout: () => { sendBtn.disabled = false; say('cl-err', '❌ n8n 30 秒冇回應。請先睇 Telegram 有冇批核卡，冇先再撳。'); },
      });
    });

    const cleanBlock = [
      el('label', { text: '姐姐組別（清潔日期未定可以留空）' }), teamSel,
      el('label', { text: '職工（監工／送貨）' }), workerSel, workerHint, mixBox,
      rowsLabel, rowsBox,
      el('button', { class: 'cl-mini', type: 'button', text: '＋ 加多一次上門', onclick: addRow }),
    ];
    cleanParts.push(...cleanBlock);
    const panel = el('div', { id: 'cl-panel' }, [
      el('div', { class: 'cl-head' }, [
        el('h3', null, ['匠人潔淨社 AI 開單 v' + VERSION, previewReason() ? el('span', { class: 'cl-badge', text: '預覽模式｜' + previewReason() }) : el('span')]),
        el('button', { class: 'cl-mini', type: 'button', text: '－ 縮細睇對話', title: '暫時收埋面板去睇對話，填咗嘅資料會保留；撳右上角「📋 返回開單」就返嚟', onclick: () => minimize() }),
      ]),
      backNote,
      info,
      !getUrl() ? el('div', { class: 'cl-info cl-warn', text: '呢部電腦未設定 n8n webhook 網址，所以只可以預覽。要正式送出：Tampermonkey 選單 →「設定 n8n webhook 網址」同「設定驗證 key」。' }) : el('span'),
      el('label', { text: '客人電話（WhatsApp 嗰位，標題會用呢個）' }), phoneIn, chipsBox,
      el('label', { text: '當日聯絡人（第二位，可以唔填）' }),
      el('div', { class: 'cl-two' }, [contactNameIn, contactPhoneIn]), contactChips,
      el('label', { text: '營業代表' }), salesSel,
      el('label', { text: '單類型' }), typeSel,
      ...cleanBlock,
      airBox,
      pestBox,
      singleBox,
      el('label', { text: '補充' }), noteIn,
      el('div', { class: 'cl-info', text: '💡 有特別要俾姐姐睇嘅備註，可以每行開頭寫 [姐姐:]，嗰行就會出現喺派單群組。例如：[姐姐:] 客人有狗，到咗先打電話' }),
      el('div', { class: 'cl-info', text: '❄️ 冷氣只收訂金（尾數師傅現場收）：寫一行「冷氣訂金每部200」，發票冷氣就會照部數收訂金。' }),
      msgBox, out,
      el('div', { class: 'cl-btns' }, [el('button', { type: 'button', text: '關閉', onclick: close }), el('button', { type: 'button', text: '－ 縮細睇對話', onclick: () => minimize() }), sendBtn]),
    ]);
    const mask = el('div', { id: 'cl-mask' }, [panel]);
    mask.addEventListener('mousedown', e => { if (e.target === mask) minimize(); });   // 撳面板外面 = 縮細（唔會冇咗填好嘅資料）
    document.body.appendChild(mask);
  }

  // ───────── 浮動掣：開住對話先顯示 ─────────
  const fab = el('button', { id: 'cl-fab', type: 'button', text: '🤖 AI 開單', onclick: openPanel });
  document.body.appendChild(fab);
  setInterval(() => {
    if (!document.body.contains(fab)) document.body.appendChild(fab);
    fab.style.display = document.querySelector('#main') ? 'block' : 'none';
  }, 1500);
})();
