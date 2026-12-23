'use strict';

/*
 * B 站 vd_source 穷举 worker（Node worker_threads）
 * 收到 { start, end, target, tryRaw, index }，在 [start, end] 里穷举 UID 比对 MD5。
 * 找到回 { found: uid }，这一段没找到回 { done: true, index }。
 */
const { parentPort } = require('node:worker_threads');
const md5 = require('../core/md5.js');

parentPort.on('message', function (job) {
  if (job === null) {
    parentPort.postMessage(null);
    return;
  }

  const target = md5.hexToWords(job.target);
  if (!target) {
    parentPort.postMessage({ error: 'bad-target' });
    return;
  }

  // 标准 MD5（分享按钮生成的链接）
  let hit = md5.scanRange(job.start, job.end, target, false);
  // 非标准 MD5（地址栏链接：把 UID 的每一位数字当字节）
  if (hit === -1 && job.tryRaw) hit = md5.scanRange(job.start, job.end, target, true);

  if (hit !== -1) parentPort.postMessage({ found: hit });
  else parentPort.postMessage({ done: true, index: job.index });
});
