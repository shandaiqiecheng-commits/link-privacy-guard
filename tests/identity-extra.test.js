/*
 * 运行：node tests/identity-extra.test.js
 * 校验 lib/telegram.js / lib/sharepoint.js：纯本机离线解码（不依赖网络）。
 * 算法来自 soxoj/ShareTrace 的 modules/telegram.py 与 modules/microsoft.py。
 */
const assert = require('node:assert/strict');
const { decodeInvite } = require('../lib/telegram.js');
const { decodeOwner } = require('../lib/sharepoint.js');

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

function legacyHash(userId) {
  const buf = Buffer.alloc(16);
  buf.writeUInt32LE(userId, 0);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

test('Telegram 旧版 joinchat 邀请链接：离线解出创建者 user_id', () => {
  assert.equal(decodeInvite('https://t.me/joinchat/' + legacyHash(123456789)), '123456789');
  assert.equal(decodeInvite('https://t.me/joinchat/' + legacyHash(987654321)), '987654321');
});

test('Telegram 旧版 +hash 邀请链接：同样可解', () => {
  assert.equal(decodeInvite('https://t.me/+' + legacyHash(987654321)), '987654321');
});

test('Telegram 新版 opaque token（12 字节）：不硬解，返回 null', () => {
  assert.equal(decodeInvite('https://t.me/+cSEYklbAh0Q5NDM0'), null);
  assert.equal(decodeInvite('https://t.me/somechannel/42'), null);
  assert.equal(decodeInvite('https://example.com/abc'), null);
});

test('SharePoint 个人分享：离线解出所有者邮箱', () => {
  assert.equal(
    decodeOwner('https://company-my.sharepoint.com/:f:/g/personal/john_doe_company_com/EaBcDeFgHiJ'),
    'john.doe@company.com'
  );
  assert.equal(
    decodeOwner('https://org-my.sharepoint.com/:x:/g/personal/alice_smith_org_net/SomeHash'),
    'alice.smith@org.net'
  );
});

test('SharePoint 带连字符域名与无效形态', () => {
  // 与 ShareTrace 一致：域名段含连字符时往前找不含连字符的段作域名
  assert.equal(
    decodeOwner('https://x-my.sharepoint.com/:b:/g/personal/jane_doe_my-company_co_uk/AbCd'),
    'jane.doe.my-company@co.uk'
  );
  assert.equal(decodeOwner('https://example.sharepoint.com/:f:/g/teams/abc/def'), null);
  assert.equal(decodeOwner('https://example.com/foo'), null);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
