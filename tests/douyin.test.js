/*
 * 运行：node tests/douyin.test.js
 * 校验 lib/douyin.js：URL 识别 + 302 Location 解析（不依赖网络）。
 */
const assert = require('node:assert/strict');
const { isShortUrl, parseLocation, extractCleanLink } = require('../lib/douyin.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failed += 1;
    console.error('  FAIL ' + name);
    console.error('       ' + (err && err.message ? err.message : err));
  }
}

const ACTIVITY = encodeURIComponent(JSON.stringify({
  social_share_time: '1733178696',
  social_author_id: '40000002',
  social_share_id: '40000001_1733178696',
  social_share_user_id: '40000001'
}));

test('isShortUrl 识别抖音短链域名', () => {
  assert.equal(isShortUrl('https://v.douyin.com/iD4xMxam/'), true);
  assert.equal(isShortUrl('https://www.v.douyin.com/abc/'), true);
  assert.equal(isShortUrl('https://www.douyin.com/video/123'), false);
  assert.equal(isShortUrl('https://www.iesdouyin.com/share/video/123'), false);
  assert.equal(isShortUrl('not-a-url'), false);
});

test('parseLocation：从 activity_info 取 social_share_user_id（分享者）而非作者', () => {
  const loc = 'https://www.iesdouyin.com/share/user/MS4wLjABAAAAwXja53kneBqkl2t9Fd8Xf9M0MPDcoi2XPsejCyT8Lwi2juwfpFmzthqBwvTfTFNM'
    + '?sec_uid=MS4wLjABAAAAwXja53kneBqkl2t9Fd8Xf9M0MPDcoi2XPsejCyT8Lwi2juwfpFmzthqBwvTfTFNM'
    + '&activity_info=' + ACTIVITY;
  const r = parseLocation(loc);
  assert.equal(r.uid, '40000001');
  assert.equal(r.secUid, 'MS4wLjABAAAAwXja53kneBqkl2t9Fd8Xf9M0MPDcoi2XPsejCyT8Lwi2juwfpFmzthqBwvTfTFNM');
});

test('parseLocation：只有裸首页时返回 null（风控降级）', () => {
  assert.equal(parseLocation('https://www.douyin.com'), null);
  assert.equal(parseLocation(''), null);
});

test('parseLocation：从路径 /user/<sec_uid> 也能取到 secUid', () => {
  const loc = 'https://www.douyin.com/user/MS4wLjABAAAApRD2t1h3_PzAVH0I-MAnBq6sCx-HZsYhENkFp8kESSxhXYIwUtYwVvI95';
  const r = parseLocation(loc);
  assert.equal(r.secUid, 'MS4wLjABAAAApRD2t1h3_PzAVH0I-MAnBq6sCx-HZsYhENkFp8kESSxhXYIwUtYwVvI95');
  assert.equal(r.uid, null);
});

test('extractCleanLink：从视频分享 Location 提取纯内容链接（去掉分享者参数）', () => {
  const loc = 'https://www.iesdouyin.com/share/video/7123456789012345678/?region=CN'
    + '&mid=7123456789012345600&u_code=f0j000000000000&did=M'
    + '&activity_info=' + ACTIVITY;
  assert.equal(extractCleanLink(loc), 'https://www.douyin.com/video/7123456789012345678/');
});

test('extractCleanLink：从主页分享 Location 提取纯主页链接', () => {
  const loc = 'https://www.iesdouyin.com/share/user/MS4wLjABAAAAwXja53kneBqkl2t9Fd8Xf9M0MPDcoi2XPsejCyT8Lwi2juwfpFmzthqBwvTfTFNM'
    + '?sec_uid=MS4wLjABAAAAwXja53kneBqkl2t9Fd8Xf9M0MPDcoi2XPsejCyT8Lwi2juwfpFmzthqBwvTfTFNM'
    + '&activity_info=' + ACTIVITY;
  assert.equal(extractCleanLink(loc),
    'https://www.douyin.com/user/MS4wLjABAAAAwXja53kneBqkl2t9Fd8Xf9M0MPDcoi2XPsejCyT8Lwi2juwfpFmzthqBwvTfTFNM');
});

test('extractCleanLink：风控空首页返回 null', () => {
  assert.equal(extractCleanLink('https://www.douyin.com'), null);
  assert.equal(extractCleanLink(''), null);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
