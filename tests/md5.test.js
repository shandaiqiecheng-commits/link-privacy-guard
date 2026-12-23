/*
 * 运行：node tests/md5.test.js
 * 校验 core/md5.js：与 Node 自带 crypto 对比、B 站两种 MD5、以及模拟一次反查。
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { md5Words, md5Hex, hexToWords, wordsToHex, scanRange } = require('../core/md5.js');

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

test('md5Hex 与 Node crypto 结果一致（200 个随机数字串）', () => {
  for (let i = 0; i < 200; i += 1) {
    const s = String(Math.floor(Math.random() * 1e12));
    assert.equal(md5Hex(s), crypto.createHash('md5').update(s).digest('hex'));
  }
});

test('B 站标准 MD5：md5("594527616") 等于已知 vd_source', () => {
  assert.equal(md5Hex('594527616'), 'c9c39ea43db536f5fc895e71c18e3a48');
});

test('B 站非标准 MD5：把 UID 的每一位数字当字节', () => {
  assert.equal(md5Hex('594527616', true), '59b2b2238efdc2ce7c9c270be38e38d2');
});

test('hexToWords / wordsToHex 往返一致', () => {
  for (let i = 0; i < 50; i += 1) {
    const hex = crypto.randomBytes(16).toString('hex');
    const w = hexToWords(hex);
    assert.equal(wordsToHex(w[0], w[1], w[2], w[3]), hex);
  }
  assert.equal(hexToWords('not-a-hash'), null);
});

test('模拟反查：scanRange 在 1..20000000 里能试出 md5("12345678") 的 UID', () => {
  const target = hexToWords(md5Hex('12345678'));
  assert.equal(scanRange(1, 20000000, target, false), 12345678);
});

test('scanRange：跨位数（9 位 → 10 位）也能找到', () => {
  const target = hexToWords(md5Hex('1000000000'));
  assert.equal(scanRange(999999990, 1000000010, target, false), 1000000000);
});

test('scanRange：非标准 MD5 模式（数字当字节）', () => {
  const target = hexToWords(md5Hex('123', true));
  assert.equal(scanRange(1, 2000, target, true), 123);
  // 标准模式在同样范围里找不到这个哈希
  assert.equal(scanRange(1, 2000, target, false), -1);
});

test('scanRange：找不到时返回 -1', () => {
  const target = hexToWords('00000000000000000000000000000000');
  assert.equal(scanRange(1, 100000, target, false), -1);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
