'use strict';

/*
 * B 站 vd_source 本机穷举反查
 *
 * vd_source 是分享者 UID 的 MD5（网页分享按钮 = 标准 MD5，地址栏链接 = 非标准 MD5），
 * 没有逆运算，只能从 1 开始逐个 UID 试。这里用 worker_threads 把 [1, maxUid]
 * 切成 100 万个一段的窗口，所有线程抢着做，试到就停。
 */
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const MAX_UID = 4000000000;
const WINDOW = 1000000;
const WORKER_FILE = path.join(__dirname, 'crack-worker.js');
const HEX32 = /^[0-9a-f]{32}$/i;

// 从 inspect() 的结果里找可穷举的目标（目前只有 B 站 vd_source）
function findTarget(result) {
  if (!result || !result.platform || result.platform.id !== 'bilibili') return null;
  if (result.identity) return null;
  const hit = (result.suspects || []).find(function (s) {
    return s.param === 'vd_source' && HEX32.test(s.value || '');
  });
  if (!hit) return null;
  const all = (result.removed || []).concat(result.kept || []);
  const shared = all.some(function (x) {
    return x.param === 'share_source' || x.param === 'share_medium';
  });
  return { target: hit.value.toLowerCase(), tryRaw: !shared };
}

/*
 * crackMd5(targetHex, { threads, maxUid, tryRaw, onProgress })
 *   -> Promise<{ uid: number|null, scanned: number, elapsedMs: number }>
 */
function crackMd5(targetHex, options) {
  const opts = options || {};
  // 超线程对 MD5 提升有限，默认最多用 16 个线程（可用 -t 覆盖）
  const defaultThreads = Math.min(Math.max(os.cpus().length || 4, 1), 16);
  const threads = Math.min(Math.max(opts.threads || defaultThreads, 1), 32);
  const max = Math.min(opts.maxUid || MAX_UID, MAX_UID);
  const tryRaw = Boolean(opts.tryRaw);
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

  return new Promise(function (resolve, reject) {
    const startedAt = Date.now();
    const startIndex = Math.floor(Math.max(opts.startAt || 0, 0) / WINDOW);
    const state = {
      workers: [],
      nextIndex: startIndex,
      frontier: startIndex,
      completed: new Set(),
      idle: 0,
      done: false,
      timer: null
    };

    function cleanup() {
      if (state.timer) clearInterval(state.timer);
      state.workers.forEach(function (w) { w.terminate().catch(function () { /* 已退出 */ }); });
    }

    function finish(uid) {
      if (state.done) return;
      state.done = true;
      cleanup();
      const scanned = uid == null ? state.frontier * WINDOW : Math.max(state.frontier * WINDOW, uid);
      resolve({
        uid: uid == null ? null : uid,
        scanned: Math.min(scanned, max),
        elapsedMs: Date.now() - startedAt
      });
    }

    function dispatch(worker) {
      if (state.done) return;
      const index = state.nextIndex;
      const start = index * WINDOW + 1;
      if (start > max) {
        worker.postMessage(null);
        return;
      }
      const end = Math.min(max, start + WINDOW - 1);
      state.nextIndex = index + 1;
      worker.postMessage({ start: start, end: end, target: targetHex, tryRaw: tryRaw, index: index });
    }

    for (let i = 0; i < threads; i += 1) {
      const worker = new Worker(WORKER_FILE);
      state.workers.push(worker);

      worker.on('message', function (msg) {
        if (state.done) return;
        if (msg === null) {
          state.idle += 1;
          if (state.idle >= state.workers.length) finish(null);
          return;
        }
        if (msg.found) {
          finish(msg.found);
          return;
        }
        // 只按「连续完成的窗口」算进度，正在跑的窗口不算
        state.completed.add(msg.index);
        while (state.completed.has(state.frontier)) {
          state.completed.delete(state.frontier);
          state.frontier += 1;
        }
        dispatch(worker);
      });

      worker.on('error', function (err) {
        if (state.done) return;
        state.done = true;
        cleanup();
        reject(err);
      });

      dispatch(worker);
    }

    if (onProgress) {
      state.timer = setInterval(function () {
        if (state.done) return;
        const scanned = Math.min(state.frontier * WINDOW, max);
        const seconds = Math.max((Date.now() - startedAt) / 1000, 0.1);
        onProgress({ scanned: scanned, speed: Math.round(scanned / seconds), seconds: seconds, max: max });
      }, 250);
    }
  });
}

module.exports = { crackMd5: crackMd5, findTarget: findTarget, MAX_UID: MAX_UID, WINDOW: WINDOW };
