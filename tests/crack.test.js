/*
 * 运行：node tests/crack.test.js
 * 校验 lib/crack.js：目标识别 + 多线程穷举。
 */
const assert = require('node:assert/strict');
const { crackMd5, findTarget } = require('../lib/crack.js');
const { md5Hex } = require('../core/md5.js');
const { inspect } = require('../core/engine.js');
const RULES = require('../data/rules.js');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failed += 1;
    console.error('  FAIL ' + name);
    console.error('       ' + (err && err.message ? err.message : err));
  }
}

(async function main() {
  await test('findTarget：网页分享链接（带 share_source）用标准 MD5', () => {
    const r = inspect('https://www.bilibili.com/video/BV1vQ4y1Z7C2/?share_source=copy_web&vd_source=' + md5Hex('12345678'), RULES);
    assert.deepEqual(findTarget(r), { target: md5Hex('12345678'), tryRaw: false });
  });

  await test('findTarget：地址栏链接（没有 share_source）两种 MD5 都要试', () => {
    const r = inspect('https://www.bilibili.com/video/BV1vQ4y1Z7C2/?vd_source=' + md5Hex('12345678'), RULES);
    assert.deepEqual(findTarget(r), { target: md5Hex('12345678'), tryRaw: true });
  });

  await test('findTarget：非 B 站 / 已经解出的链接不返回目标', () => {
    const xhs = inspect('https://www.xiaohongshu.com/explore/abc?appuid=594527616', RULES);
    assert.equal(findTarget(xhs), null);
    const noParam = inspect('https://www.bilibili.com/video/BV1vQ4y1Z7C2/', RULES);
    assert.equal(findTarget(noParam), null);
  });

  await test('crackMd5：4 线程在 2000 万以内试出 uid 12345678', async () => {
    const res = await crackMd5(md5Hex('12345678'), { threads: 4, maxUid: 20000000 });
    assert.equal(res.uid, 12345678);
    assert.ok(res.scanned >= 12345678 && res.scanned <= 20000000);
    assert.ok(res.elapsedMs >= 0);
  });

  await test('crackMd5：非标准 MD5 模式（tryRaw）能试出 uid 123', async () => {
    const res = await crackMd5(md5Hex('123', true), { threads: 2, maxUid: 2000, tryRaw: true });
    assert.equal(res.uid, 123);
    const std = await crackMd5(md5Hex('123', true), { threads: 2, maxUid: 2000 });
    assert.equal(std.uid, null);
  });

  await test('crackMd5：试完没找到返回 uid=null', async () => {
    const res = await crackMd5('00000000000000000000000000000000', { threads: 2, maxUid: 100000 });
    assert.equal(res.uid, null);
    assert.equal(res.scanned, 100000);
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) process.exit(1);
})();
