/*
 * 运行：node tests/engine.test.js
 * 零依赖，只用 Node 自带的 assert。
 */
const assert = require('node:assert/strict');
const { inspect, extractUrl, encodeShareRedId, DECODERS } = require('../core/engine.js');
const RULES = require('../data/rules.js');

const XHS_KEY = RULES.platforms.find((p) => p.id === 'xiaohongshu').params.shareRedId.key;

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

function platform(id) {
  return RULES.platforms.find((p) => p.id === id);
}

// ---------- 1. 规则字典本身要合法 ----------

test('规则字典：每个平台都有 id / name / hosts / params', () => {
  assert.ok(Array.isArray(RULES.platforms) && RULES.platforms.length >= 15);
  const ids = new Set();
  for (const p of RULES.platforms) {
    assert.ok(p.id && !ids.has(p.id), '重复或缺失的 id: ' + p.id);
    ids.add(p.id);
    assert.ok(p.name, p.id + ' 缺 name');
    assert.ok(Array.isArray(p.hosts) && p.hosts.length > 0, p.id + ' 缺 hosts');
    assert.ok(p.params && typeof p.params === 'object', p.id + ' 缺 params');
  }
});

test('规则字典：参数角色合法，identity 参数的 decoder 必须是已知解码器', () => {
  const roles = new Set(['identity', 'tracking', 'content', 'functional', 'required']);
  for (const p of RULES.platforms) {
    for (const [name, spec] of Object.entries(p.params)) {
      assert.ok(roles.has(spec.role), p.id + '.' + name + ' 角色非法: ' + spec.role);
      if (spec.role === 'identity' && spec.decoder) {
        // 内置解码器，或由宿主通过 registerDecoder 注册的外部解码器（微博 / 网易云 AES）
        const external = ['weibo-s-trans', 'netease-uct2', 'netease-uct'];
        assert.ok(typeof DECODERS[spec.decoder] === 'function' || external.includes(spec.decoder),
          p.id + '.' + name + ' 未知 decoder: ' + spec.decoder);
      }
      if (spec.decoder === 'rot-base64') {
        assert.match(spec.key, /^\d{24}$/, p.id + '.' + name + ' 的 key 必须是 24 位数字');
      }
    }
  }
});

test('规则字典：profile 模板必须带 {uid}', () => {
  for (const p of RULES.platforms) {
    if (p.profile) assert.ok(p.profile.includes('{uid}'), p.id + ' 的 profile 缺 {uid}');
  }
});

// ---------- 2. 链接提取 ----------

test('从整段分享文案里提取链接，并去掉中文标点', () => {
  const text = '【标题】看看这个 https://example.com/a/b?id=1&utm_source=x，超有意思！';
  assert.equal(extractUrl(text), 'https://example.com/a/b?id=1&utm_source=x');
  assert.equal(extractUrl('没有链接'), null);
});

// ---------- 3. 小红书 ----------

test('小红书：shareRedId 编解码往返（随机 30 个 uid）', () => {
  for (let i = 0; i < 30; i += 1) {
    let uid = '';
    for (let j = 0; j < 24; j += 1) uid += '0123456789abcdef'[Math.floor(Math.random() * 16)];
    const encoded = encodeShareRedId(uid, XHS_KEY);
    assert.equal(DECODERS['rot-base64'](encoded, { key: XHS_KEY }), uid);
  }
});

test('url-query 解码器：从（URL 编码的）URL 里取 query 字段', () => {
  const dec = DECODERS['url-query'];
  const spec = { fields: ['uid', 'purchaseUserId'] };
  const raw = 'https://m.ximalaya.com/gatekeeper/universal-gift-card/receiver-and-detail?uid=8784958&shrh5=android';
  assert.equal(dec(raw, spec), '8784958');
  assert.equal(dec(encodeURIComponent(raw), spec), '8784958');
  assert.equal(dec(raw, { fields: ['missing'] }), null);
  assert.equal(dec('not-a-url', spec), null);
});

test('优先级：多个身份参数时 priority 高的胜出', () => {
  const link = 'https://music.douyin.com/qishui/share/track?track_id=1'
    + '&sharer_id=123456&sec_sharer_id=MS4wLjABAAAAexample';
  const r = inspect(link, RULES);
  assert.equal(r.platform.id, 'qishui');
  assert.equal(r.identity.param, 'sec_sharer_id');
  assert.equal(r.identity.uid, 'MS4wLjABAAAAexample');
});

test('小红书：完整链接能解出账号、删掉身份参数、保留 xsec_token', () => {
  const uid = 'abcdef0123456789abcdef01';
  const link = 'https://www.xiaohongshu.com/discovery/item/abcdef0123456789abcdef02'
    + '?app_platform=ios&app_version=9.28&share_from_user_hidden=true&xsec_source=app_share'
    + '&type=normal&xsec_token=EXAMPLE_TOKEN_VALUE&author_share=1&xhsshare=CopyLink'
    + '&shareRedId=' + encodeShareRedId(uid, XHS_KEY)
    + '&apptime=1734000000&share_id=abc123&track_code=xyz';
  const r = inspect(link, RULES);
  assert.equal(r.platform.id, 'xiaohongshu');
  assert.equal(r.identity.uid, uid);
  assert.equal(r.identity.param, 'shareRedId');
  assert.equal(r.identity.profileUrl, 'https://www.xiaohongshu.com/user/profile/' + uid);
  assert.equal(r.suspects.length, 0);
  assert.ok(r.cleanUrl.includes('xsec_token=EXAMPLE_TOKEN_VALUE'));
  assert.ok(!r.cleanUrl.includes('shareRedId'));
  assert.ok(!r.cleanUrl.includes('apptime'));
  assert.ok(r.cleanUrl.includes('type=normal'));
  assert.ok(r.removed.some((x) => x.param === 'shareRedId' && x.role === 'identity'));
});

test('小红书：appuid 明文也能解出来', () => {
  const r = inspect('https://www.xiaohongshu.com/explore/abc?appuid=594527616&xsec_token=t', RULES);
  assert.equal(r.identity.uid, '594527616');
  assert.equal(r.cleanUrl, 'https://www.xiaohongshu.com/explore/abc?xsec_token=t');
});

test('小红书：乱写的 shareRedId 不会被硬解，降级为疑似', () => {
  const r = inspect('https://www.xiaohongshu.com/explore/abc?shareRedId=not-a-real-one&xsec_token=t', RULES);
  assert.equal(r.identity, null);
  assert.equal(r.suspects.length, 1);
  assert.equal(r.suspects[0].param, 'shareRedId');
  assert.ok(!r.cleanUrl.includes('shareRedId'));
});

// ---------- 4. 微博 ----------

test('微博：s_trans 标为疑似并删掉，mid 保留', () => {
  const r = inspect('https://weibo.com/1234567890/Pabcd1234?refer_flag=1001030103_&s_trans=abc123XYZ&luicode=10000011', RULES);
  assert.equal(r.platform.id, 'weibo');
  assert.equal(r.identity, null);
  assert.equal(r.suspects[0].param, 's_trans');
  assert.ok(r.cleanUrl.endsWith('/Pabcd1234'));
  assert.ok(!r.cleanUrl.includes('s_trans'));
  assert.ok(!r.cleanUrl.includes('refer_flag'));
});

// ---------- 5. 哔哩哔哩 ----------

test('B站：vd_source 标为疑似，p 保留，spm_id_from 删掉', () => {
  const r = inspect('https://www.bilibili.com/video/BV1vQ4y1Z7C2/?share_source=copy_web&vd_source=c9c39ea43db536f5fc895e71c18e3a48&p=2&spm_id_from=333.1007', RULES);
  assert.equal(r.platform.id, 'bilibili');
  assert.equal(r.suspects[0].param, 'vd_source');
  assert.equal(r.cleanUrl, 'https://www.bilibili.com/video/BV1vQ4y1Z7C2/?p=2');
});

test('B站：b23.tv 短链给出展开提示', () => {
  const r = inspect('https://b23.tv/abc1234', RULES);
  assert.equal(r.shortLink, true);
  assert.ok(r.notes.some((n) => n.type === 'short-link'));
  assert.equal(r.cleanUrl, 'https://b23.tv/abc1234');
});

// ---------- 6. 抖音 ----------

test('抖音：activity_info 里解出 social_share_user_id，share_user_id 也删掉', () => {
  const activity = encodeURIComponent(JSON.stringify({ social_share_user_id: '594527616', social_share_time: '1700000000' }));
  const link = 'https://www.douyin.com/video/7123456789012345678?activity_info=' + activity
    + '&share_user_id=594527616&modal_id=7123456789012345678&is_from_webapp=1';
  const r = inspect(link, RULES);
  assert.equal(r.platform.id, 'douyin');
  assert.equal(r.identity.uid, '594527616');
  assert.equal(r.identity.param, 'activity_info');
  assert.equal(r.identity.profileUrl, null);
  assert.ok(r.identity.profileNote.length > 0);
  assert.equal(r.cleanUrl, 'https://www.douyin.com/video/7123456789012345678?modal_id=7123456789012345678');
});

// ---------- 7. 网易云音乐 ----------
// 注意：这里测的是零依赖的核心引擎，不注册外部解码器；
// uct2 / uct 的 AES 解码器由 cli.js 注册（见 lib/netease-aes.js、tests/netease.test.js）。

test('网易云：userid 明文解出，uct2 标为疑似，id 保留', () => {
  const r = inspect('https://music.163.com/song?id=1234567&userid=594527616&uct2=AbCdEf==&from=share', RULES);
  assert.equal(r.platform.id, 'netease');
  assert.equal(r.identity.uid, '594527616');
  assert.equal(r.identity.param, 'userid');
  assert.equal(r.suspects[0].param, 'uct2');
  assert.equal(r.cleanUrl, 'https://music.163.com/song?id=1234567');
});

test('网易云：只有 uct2 时不解密，只标疑似', () => {
  const r = inspect('https://y.music.163.com/m/song?id=1234567&uct2=AbCdEf==', RULES);
  assert.equal(r.identity, null);
  assert.equal(r.suspects.length, 1);
  assert.equal(r.cleanUrl, 'https://y.music.163.com/m/song?id=1234567');
});

// ---------- 8. 其他平台 ----------

test('小宇宙：s 是 Base64 JSON，解出 u 字段', () => {
  const s = Buffer.from(JSON.stringify({ u: '60f1a2b3c4d5e6f7a8b9c0d1', t: 1 })).toString('base64').replace(/=+$/, '');
  const r = inspect('https://www.xiaoyuzhoufm.com/episode/abc?s=' + s, RULES);
  assert.equal(r.identity.uid, '60f1a2b3c4d5e6f7a8b9c0d1');
  assert.equal(r.cleanUrl, 'https://www.xiaoyuzhoufm.com/episode/abc');
});

test('今日头条：share_uid 明文', () => {
  const r = inspect('https://www.toutiao.com/article/123/?share_uid=594527616&from=share', RULES);
  assert.equal(r.identity.uid, '594527616');
  assert.equal(r.identity.profileUrl, 'https://www.toutiao.com/c/user/token/594527616');
});

test('酷安 / Keep：明文 uid 都能解出并拼出主页', () => {
  const cases = [
    ['https://www.coolapk.com/feed/1?shareUid=20002', 'https://www.coolapk.com/u/20002'],
    ['https://show.gotokeep.com/1?_uid=30003', 'https://show.gotokeep.com/users/30003']
  ];
  for (const [link, profile] of cases) {
    const r = inspect(link, RULES);
    assert.ok(r.identity, link);
    assert.equal(r.identity.profileUrl, profile);
  }
});

// ---------- 9. 通用规则与边界 ----------

test('未收录的网站：通用 utm 参数照样删，其余保守保留', () => {
  const r = inspect('https://example.com/post/1?id=42&utm_source=x&utm_medium=y&fbclid=abc&foo=bar', RULES);
  assert.equal(r.platform, null);
  assert.ok(r.notes.some((n) => n.type === 'no-rule'));
  assert.equal(r.cleanUrl, 'https://example.com/post/1?id=42&foo=bar');
  assert.equal(r.removed.length, 3);
  assert.ok(r.kept.some((k) => k.param === 'foo' && k.role === 'unknown'));
});

test('保留的参数不改写原始编码（%20 不会变成 +）', () => {
  const r = inspect('https://example.com/p?q=hello%20world&utm_source=x', RULES);
  assert.equal(r.cleanUrl, 'https://example.com/p?q=hello%20world');
});

test('没有链接 / 不是链接时返回错误而不是崩溃', () => {
  assert.equal(inspect('随便一段话', RULES).error, 'no-url');
  assert.equal(inspect('', RULES).error, 'no-url');
  assert.equal(inspect('javascript:alert(1)', RULES).error, 'no-url');
});

test('没有任何 query 的链接：cleanUrl 等于原链接，不误报', () => {
  const r = inspect('https://www.bilibili.com/video/BV1vQ4y1Z7C2/', RULES);
  assert.equal(r.cleanUrl, r.originalUrl);
  assert.equal(r.identity, null);
  assert.equal(r.suspects.length, 0);
});

test('带 fragment 的链接：fragment 原样保留', () => {
  const r = inspect('https://example.com/p?id=1&utm_source=x#section-2', RULES);
  assert.equal(r.cleanUrl, 'https://example.com/p?id=1#section-2');
});

test('重复参数名：同一个参数出现两次都会被处理', () => {
  const r = inspect('https://example.com/p?utm_source=a&id=1&utm_source=b', RULES);
  assert.equal(r.cleanUrl, 'https://example.com/p?id=1');
});

test('X 链接：s 与加密分享码（如 SJ）都作为追踪参数删掉', () => {
  const r = inspect('https://x.com/example/status/1234567890123456789?SJ=EXAMPLE_SHARE_CODE&s=20', RULES);
  assert.equal(r.platform.id, 'x');
  assert.equal(r.identity, null);
  assert.equal(r.cleanUrl, 'https://x.com/example/status/1234567890123456789');
  assert.equal(r.removed.length, 2);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
