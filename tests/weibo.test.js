/*
 * 运行：node tests/weibo.test.js
 * 校验 lib/weibo-aes.js：微博 s_trans 的 AES-256-CBC 解密。
 * 密钥来自微博官方 APK com.sina.weibo 16.12.2 的 AESUtil。
 */
const assert = require('node:assert/strict');
const { decodeSTrans, encodeSTrans, aesDecryptSegment } = require('../lib/weibo-aes.js');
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

test('编解码往返：任意数字 UID', () => {
  for (const uid of ['20000001', '123456', '1000000000000000']) {
    assert.equal(decodeSTrans(encodeSTrans(uid) + '_9000000000000001_s'), uid);
  }
});

test('解密 s_trans（URL 编码形式，带 mid 与 _s 后缀）', () => {
  const value = 'LujrGq90IN4dlGqwxb6JTw%3D%3D_9000000000000001_s';
  assert.equal(decodeSTrans(value), '20000001');
});

test('解密 s_trans（已解 URL 编码形式）', () => {
  const value = 'LujrGq90IN4dlGqwxb6JTw==_9000000000000001';
  assert.equal(decodeSTrans(value), '20000001');
});

test('旧版明文 s_trans（第一段就是数字 UID）', () => {
  assert.equal(decodeSTrans('20000002_9000000000000002'), '20000002');
});

test('乱写的密文不会硬解，返回 null', () => {
  assert.equal(decodeSTrans('not_a_cipher_9000000000000001'), null);
  assert.equal(decodeSTrans('AAAAAAAAAAAAAAAAAAAAAA==_x'), null);
  assert.equal(aesDecryptSegment('short'), null);
});

test('整条微博链接：engine 解出账号并给出主页', () => {
  registerDecoder('weibo-s-trans', decodeSTrans);
  const r = inspect('https://weibo.com/9000000000000001/9000000000000002?sourceType=qq'
    + '&s_trans=LujrGq90IN4dlGqwxb6JTw%3D%3D_9000000000000001_s', RULES);
  assert.equal(r.platform.id, 'weibo');
  assert.equal(r.identity.uid, '20000001');
  assert.equal(r.identity.profileUrl, 'https://weibo.com/u/20000001');
  assert.equal(r.suspects.length, 0);
  assert.ok(!r.cleanUrl.includes('s_trans'));
  assert.ok(r.cleanUrl.includes('sourceType=qq'));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
