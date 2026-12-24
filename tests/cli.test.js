/*
 * 运行：node tests/cli.test.js
 * 通过子进程跑 cli.js，检查输出（不依赖真实网络，样本里的 UID 都是测试值）。
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'cli.js');

const XHS = 'https://www.xiaohongshu.com/discovery/item/abcdef0123456789abcdef02?app_platform=ios&xsec_source=app_share'
  + '&type=normal&xsec_token=EXAMPLE_TOKEN_VALUE&xhsshare=CopyLink'
  + '&shareRedId=Q0hFREhLNDo4Ojk3Pz84P0dFTEtJSzY6&apptime=1734000000&share_id=abc123';
const BILI = 'https://www.bilibili.com/video/BV1vQ4y1Z7C2/?share_source=copy_web&vd_source=25d55ad283aa400af464c76d713c07ad&p=2';

function run(args, input) {
  return spawnSync(process.execPath, [CLI].concat(args), {
    encoding: 'utf8',
    input: input == null ? '' : input,
    env: Object.assign({}, process.env, { NO_COLOR: '1' }),
    timeout: 60000
  });
}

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

test('小红书链接：输出账号、主页、干净链接，保留 xsec_token', () => {
  const out = run([XHS]);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /这条链接会暴露分享者账号/);
  assert.match(out.stdout, /abcdef0123456789abcdef01/);
  assert.match(out.stdout, /https:\/\/www\.xiaohongshu\.com\/user\/profile\/abcdef0123456789abcdef01/);
  assert.match(out.stdout, /user\/profile\/abcdef0123456789abcdef01（用户ID: abcdef0123456789abcdef01）/);
  assert.match(out.stdout, /xsec_token=EXAMPLE_TOKEN_VALUE/);
  assert.doesNotMatch(out.stdout, /shareRedId=Q0hFREhL/);
});

test('B 站链接：自动穷举出 uid 并给出主页地址', () => {
  const out = run(['-t', '4', BILI]);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /这条链接会暴露分享者账号/);
  assert.match(out.stdout, /12345678/);
  assert.match(out.stdout, /https:\/\/space\.bilibili\.com\/12345678/);
  assert.match(out.stdout, /space\.bilibili\.com\/12345678（用户ID: 12345678）/);
  assert.match(out.stdout, /干净链接\s+https:\/\/www\.bilibili\.com\/video\/BV1vQ4y1Z7C2\/\?p=2/);
});

test('网易云链接：解出 uct2 里的账号并给出主页（裸 + 也兼容）', () => {
  const out = run(['https://y.music.163.com/m/song?id=9000000001&app_version=9.5.50'
    + '&uct2=JAZydr+Q8Gy3mcKyKDpt1w==&dlt=0846']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /这条链接会暴露分享者账号/);
  assert.match(out.stdout, /30000007/);
  assert.match(out.stdout, /https:\/\/y\.music\.163\.com\/m\/user\?id=30000007/);
  assert.match(out.stdout, /user\?id=30000007（用户ID: 30000007）/);
  assert.doesNotMatch(out.stdout, /uct2=JAZydr/);
});

test('微博链接：解出 s_trans 里的账号并给出主页', () => {
  const out = run(['https://weibo.com/9000000000000001/9000000000000001?sourceType=qq'
    + '&s_trans=LujrGq90IN4dlGqwxb6JTw%3D%3D_9000000000000001_s']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /这条链接会暴露分享者账号/);
  assert.match(out.stdout, /20000001/);
  assert.match(out.stdout, /https:\/\/weibo\.com\/u\/20000001/);
  assert.match(out.stdout, /weibo\.com\/u\/20000001（用户ID: 20000001）/);
  assert.doesNotMatch(out.stdout, /s_trans=LujrGq/);
});

test('B 站链接加 --no-crack：只标疑似，不穷举', () => {
  const out = run(['--no-crack', BILI]);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /疑似会暴露分享者账号/);
  assert.doesNotMatch(out.stdout, /space\.bilibili\.com/);
});

test('--no-net：抖音短链保持纯本地提示，不联网', () => {
  const out = run(['--no-net', 'https://v.douyin.com/iD4xMxam/']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /本工具不联网/);
  assert.doesNotMatch(out.stdout, /40000001/);
});

test('QQ 音乐 hosteuin：标疑似并给出官方资料页，清理追踪参数', () => {
  const out = run(['https://i.y.qq.com/n3/other/pages/playsong/index.html?ADTAG=swbshare'
    + '&hosteuin=oFAKE123456%2A%2A&appversion=21000708&songmid=0049WyRF4YelWqz&pos=2']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /疑似会暴露分享者账号/);
  assert.match(out.stdout, /https:\/\/y\.qq\.com\/n3\/other\/pages\/share\/profile_v2\/index\.html\?encrypt_uin=oFAKE123456\*\*/);
  assert.match(out.stdout, /服务端解析分享者/);
  assert.match(out.stdout, /没有本地解密算法/);
  assert.match(out.stdout, /服务器繁忙/);
  assert.doesNotMatch(out.stdout, /hosteuin=oFAKE123456/);
  assert.match(out.stdout, /https:\/\/i\.y\.qq\.com\/n3\/other\/pages\/playsong\/index\.html\?songmid=0049WyRF4YelWqz&pos=2/);
});

test('Telegram 旧版邀请链接：离线解出创建者 user_id', () => {
  const buf = Buffer.alloc(16);
  buf.writeUInt32LE(123456789, 0);
  const hash = buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const out = run(['https://t.me/joinchat/' + hash]);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /这条链接会暴露分享者账号/);
  assert.match(out.stdout, /123456789/);
  assert.match(out.stdout, /邀请链接 hash/);
});

test('SharePoint 个人分享：离线解出所有者邮箱', () => {
  const out = run(['https://company-my.sharepoint.com/:f:/g/personal/john_doe_company_com/EaBcDeFgHiJ']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /这条链接会暴露分享者账号/);
  assert.match(out.stdout, /john\.doe@company\.com/);
});

test('YouTube / X 链接：解不出分享者但清掉追踪参数', () => {
  const out = run(['https://youtu.be/abc123?si=ABCDEFG&t=90']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /si\(追踪\)/);
  assert.match(out.stdout, /https:\/\/youtu\.be\/abc123\?t=90/);
});

test('--no-net：B 站短链保持纯本地提示，不联网', () => {
  const out = run(['--no-net', 'https://b23.tv/qWCGhDo']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /短链未展开，无法确认/);
  assert.match(out.stdout, /本工具不联网/);
});

test('--no-net：小红书短链保持纯本地提示，不联网', () => {
  const out = run(['--no-net', 'https://xhslink.com/o/6L9W3RLZS1']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /本工具不联网/);
  assert.doesNotMatch(out.stdout, /abcdef0123456789abcdef01/);
});

test('--no-net：抖音长链数字 UID 只解出数字 ID，不联网反查昵称', () => {
  const out = run(['--no-net', 'https://www.douyin.com/video/7123456789012345678/?share_user_id=40000001']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /40000001/);
  assert.match(out.stdout, /数字 ID 拼不出来/);
  assert.doesNotMatch(out.stdout, /示例用户/);
});

test('--json：输出可解析的 JSON，字段齐全', () => {
  const out = run(['--json', XHS]);
  assert.equal(out.status, 0);
  const data = JSON.parse(out.stdout);
  assert.equal(data.verdict, 'leak');
  assert.equal(data.platform.id, 'xiaohongshu');
  assert.equal(data.identity.uid, 'abcdef0123456789abcdef01');
  assert.ok(data.cleanUrl.includes('xsec_token='));
  assert.ok(Array.isArray(data.removed) && data.removed.some((x) => x.param === 'shareRedId'));
  assert.ok(Array.isArray(data.kept) && data.kept.some((x) => x.param === 'xsec_token'));
});

test('未收录的网站：清掉 utm 参数并提示未收录', () => {
  const out = run(['https://example.com/post/1?id=42&utm_source=x&fbclid=abc']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /未收录/);
  assert.match(out.stdout, /https:\/\/example\.com\/post\/1\?id=42/);
});

test('不是链接的文本：给出提示而不是崩溃', () => {
  const out = run(['随便一段话']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /没找到链接/);
});

test('--help 打印用法', () => {
  const out = run(['--help']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /用法/);
  assert.match(out.stdout, /node cli\.js/);
});

test('管道输入：从 stdin 读链接也能查', () => {
  const out = run([], XHS + '\n');
  assert.equal(out.status, 0);
  assert.match(out.stdout, /abcdef0123456789abcdef01/);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
