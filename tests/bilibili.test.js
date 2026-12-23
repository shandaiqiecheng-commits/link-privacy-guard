/*
 * 运行：node tests/bilibili.test.js
 * 校验 lib/bilibili.js：B 站短链识别 + 302 Location 脱敏（不依赖网络）。
 */
const assert = require('node:assert/strict');
const { isShortUrl, extractCleanLink, expandShortUrl } = require('../lib/bilibili.js');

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

const EXPANDED = 'https://www.bilibili.com/video/BV1Uh411p7r3/?buvid=XXBF6E0BE943914C6FCC270C1BC645FEABF88'
  + '&mid=rD2uXjILlSxisOyhyvffSg%3D%3D&p=2&t=90&share_source=COPY'
  + '&vd_source=812ae8580a1b0a821b76f7eacd5ee677&unique_k=qWCGhDo&up_id=599959906';

(async function () {
  await test('isShortUrl 识别 B 站短链域名', () => {
    assert.equal(isShortUrl('https://b23.tv/qWCGhDo'), true);
    assert.equal(isShortUrl('https://bili2233.cn/abc123'), true);
    assert.equal(isShortUrl('https://www.bilibili.com/video/BV1Uh411p7r3/'), false);
    assert.equal(isShortUrl('not-a-url'), false);
  });

  await test('extractCleanLink：保留 BV 号与 p/t 功能参数，丢掉身份与追踪', () => {
    assert.equal(extractCleanLink(EXPANDED), 'https://www.bilibili.com/video/BV1Uh411p7r3?p=2&t=90');
  });

  await test('extractCleanLink：兼容 av 号、番剧、直播', () => {
    assert.equal(extractCleanLink('https://www.bilibili.com/video/av170001/?vd_source=abc'),
      'https://www.bilibili.com/video/av170001');
    assert.equal(extractCleanLink('https://www.bilibili.com/bangumi/play/ep12345?share_source=copy'),
      'https://www.bilibili.com/bangumi/play/ep12345');
    assert.equal(extractCleanLink('https://live.bilibili.com/12345?share_source=copy'),
      'https://www.bilibili.com/live/12345');
  });

  await test('expandShortUrl 成功路径（mock 302）：返回展开长链与脱敏链接', async () => {
    const res = await expandShortUrl('https://b23.tv/qWCGhDo', {
      request: async function () { return { status: 302, location: EXPANDED }; }
    });
    assert.equal(res.expandedUrl, EXPANDED);
    assert.equal(res.cleanUrl, 'https://www.bilibili.com/video/BV1Uh411p7r3?p=2&t=90');
  });

  await test('expandShortUrl 失效（mock 无 Location）：返回 error 不硬猜', async () => {
    const res = await expandShortUrl('https://b23.tv/qWCGhDo', {
      request: async function () { return { status: 200, location: '' }; }
    });
    assert.equal(res.expandedUrl, undefined);
    assert.match(res.error, /无法确认是否暴露账号/);
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) process.exit(1);
})();
