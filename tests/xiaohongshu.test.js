/*
 * 运行：node tests/xiaohongshu.test.js
 * 校验 lib/xiaohongshu.js：短链识别 + 302 Location 脱敏（不依赖网络），
 * 并验证展开后的长链能被核心引擎复用现有解码器解出分享者。
 */
const assert = require('node:assert/strict');
const {
  isShortUrl, absoluteLocation, isFallbackHome, extractCleanLink, expandShortUrl, UA_LIST
} = require('../lib/xiaohongshu.js');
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

const EXPANDED = 'https://www.xiaohongshu.com/discovery/item/abcdef0123456789abcdef02'
  + '?xsec_source=app_share&type=normal&xsec_token=EXAMPLE_TOKEN_VALUE='
  + '&xhsshare=CopyLink&shareRedId=Q0hFREhLNDo4Ojk3Pz84P0dFTEtJSzY6'
  + '&apptime=1734000000&share_id=abc123';

(async function () {
  await test('isShortUrl 识别小红书短链域名', () => {
    assert.equal(isShortUrl('https://xhslink.com/o/6L9W3RLZS1'), true);
    assert.equal(isShortUrl('https://xhslink.cn/a/bcD1'), true);
    assert.equal(isShortUrl('https://www.xhslink.com/o/6L9W3RLZS1'), true);
    assert.equal(isShortUrl('https://www.xiaohongshu.com/discovery/item/123'), false);
    assert.equal(isShortUrl('not-a-url'), false);
  });

  await test('isFallbackHome 区分风控裸首页与真实长链', () => {
    assert.equal(isFallbackHome('https://www.xiaohongshu.com'), true);
    assert.equal(isFallbackHome('https://www.xiaohongshu.com/'), true);
    assert.equal(isFallbackHome(EXPANDED), false);
    assert.equal(isFallbackHome('https://www.xiaohongshu.com/user/profile/5f2a9c1b'), false);
    assert.equal(isFallbackHome(''), true);
  });

  await test('absoluteLocation 补全相对 Location', () => {
    assert.equal(
      absoluteLocation('/discovery/item/123?xsec_token=abc', 'https://xhslink.com/o/xxx'),
      'https://xhslink.com/discovery/item/123?xsec_token=abc'
    );
    assert.equal(absoluteLocation('', 'https://xhslink.com/o/xxx'), '');
  });

  await test('extractCleanLink 删掉 shareRedId，保留 xsec_token 里的 = 与其余参数', () => {
    const clean = extractCleanLink(EXPANDED);
    assert.equal(clean.includes('shareRedId='), false);
    assert.equal(clean.includes('xsec_token=EXAMPLE_TOKEN_VALUE='), true);
    assert.equal(clean.includes('xsec_source=app_share'), true);
    assert.equal(clean.includes('/discovery/item/abcdef0123456789abcdef02'), true);
  });

  await test('extractCleanLink 删掉旧版明文 appuid', () => {
    const loc = 'https://www.xiaohongshu.com/explore/abcdef0123456789abcdef02'
      + '?appuid=abcdef0123456789abcdef01&xsec_token=abc%3D';
    const clean = extractCleanLink(loc);
    assert.equal(clean, 'https://www.xiaohongshu.com/explore/abcdef0123456789abcdef02?xsec_token=abc%3D');
  });

  await test('extractCleanLink 对风控裸首页返回 null', () => {
    assert.equal(extractCleanLink('https://www.xiaohongshu.com'), null);
    assert.equal(extractCleanLink(''), null);
  });

  await test('展开后的长链交给核心引擎：解出分享者并生成主页，干净链接保留访问凭证', () => {
    const r = inspect(EXPANDED, RULES);
    assert.equal(r.platform.id, 'xiaohongshu');
    assert.equal(r.identity.uid, 'abcdef0123456789abcdef01');
    assert.equal(r.identity.profileUrl, 'https://www.xiaohongshu.com/user/profile/abcdef0123456789abcdef01');
    assert.equal(r.cleanUrl.includes('shareRedId='), false);
    assert.equal(r.cleanUrl.includes('xsec_token=EXAMPLE_TOKEN_VALUE='), true);
  });

  await test('expandShortUrl 成功路径（mock 302）：返回展开长链与脱敏链接', async () => {
    let usedUa = '';
    const res = await expandShortUrl('https://xhslink.com/o/6L9W3RLZS1', {
      request: async function (url, headers) {
        usedUa = headers['User-Agent'];
        return { status: 302, location: EXPANDED };
      }
    });
    assert.equal(usedUa, UA_LIST[0]);
    assert.equal(res.expandedUrl, EXPANDED);
    assert.equal(res.cleanUrl.includes('shareRedId='), false);
    assert.equal(res.cleanUrl.includes('xsec_token=EXAMPLE_TOKEN_VALUE='), true);
    // 展开长链再交给引擎，能解出分享者
    const r = inspect(res.expandedUrl, RULES);
    assert.equal(r.identity.uid, 'abcdef0123456789abcdef01');
  });

  await test('expandShortUrl 风控降级（mock 302 到裸首页）：返回 error 而不是硬猜', async () => {
    const res = await expandShortUrl('https://xhslink.com/o/6L9W3RLZS1', {
      request: async function () { return { status: 302, location: 'https://www.xiaohongshu.com' }; }
    });
    assert.equal(res.expandedUrl, undefined);
    assert.match(res.error, /无法确认是否暴露账号/);
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) process.exit(1);
})();
