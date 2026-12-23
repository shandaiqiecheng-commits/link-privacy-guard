/*
 * 运行：node tests/netease.test.js
 * 校验 lib/netease-aes.js：网易云 uct2 / uct 的 AES-256-ECB 解密。
 * 算法与密钥来自 tu95/FindYou 的 lib/platforms/netease/。
 */
const assert = require('node:assert/strict');
const {
  decodeUct, decodeUct2, encodeUct, encodeUct2, encodePcUct2
} = require('../lib/netease-aes.js');
const { inspect, registerDecoder } = require('../core/engine.js');
const RULES = require('../data/rules.js');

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

test('解密移动端 uct2（虚构样本）', () => {
  assert.equal(decodeUct2('JAZydr+Q8Gy3mcKyKDpt1w=='), '30000007');
});

test('URL query 里裸 + 变成空格后仍能解密', () => {
  assert.equal(decodeUct2('JAZydr Q8Gy3mcKyKDpt1w=='), '30000007');
});

test('移动端 uct2 编解码往返：任意数字 UID', () => {
  for (const uid of ['30000001', '123456', '1000000000000000']) {
    assert.equal(decodeUct2(encodeUct2(uid)), uid);
  }
});

test('PC 端 uct2（Salted__ 前缀，EVP_BytesToKey 派生密钥）编解码往返', () => {
  for (const uid of ['30000001', '594527616']) {
    assert.equal(decodeUct2(encodePcUct2(uid)), uid);
  }
});

test('老版 uct 编解码往返', () => {
  for (const uid of ['594527616', '30000001']) {
    assert.equal(decodeUct(encodeUct(uid)), uid);
  }
});

test('乱写的密文不会硬解，返回 null', () => {
  assert.equal(decodeUct2('AbCdEf=='), null);
  assert.equal(decodeUct2('not-base64!!!'), null);
  assert.equal(decodeUct('AAAAAAAAAAAAAAAAAAAAAA=='), null);
  assert.equal(decodeUct2(encodeUct('594527616')), null); // 用错密钥
});

test('整条网易云链接：engine 解出账号并给出主页', () => {
  registerDecoder('netease-uct2', decodeUct2);
  registerDecoder('netease-uct', decodeUct);
  const r = inspect('https://y.music.163.com/m/song?id=9000000001&uct2=JAZydr%2BQ8Gy3mcKyKDpt1w%3D%3D&app_version=9.5.50', RULES);
  assert.equal(r.platform.id, 'netease');
  assert.equal(r.identity.uid, '30000007');
  assert.equal(r.identity.param, 'uct2');
  assert.equal(r.identity.profileUrl, 'https://y.music.163.com/m/user?id=30000007');
  assert.equal(r.suspects.length, 0);
  assert.ok(!r.cleanUrl.includes('uct2'));
  assert.ok(!r.cleanUrl.includes('app_version'));
  assert.ok(r.cleanUrl.includes('id=9000000001'));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
