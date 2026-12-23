/*
 * 真实分享链接核验（node tests/real-links.test.js）
 *
 * 样本均来自公开网页/论坛里真实出现过的分享链接，全部用 --no-crack --no-net
 * 跑纯本机引擎，不联网、不穷举。用来锁定「明文/简单编码」类平台的解码器与主页规则。
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'cli.js');

function run(url) {
  const out = spawnSync(process.execPath, [CLI, url, '--json', '--no-crack', '--no-net'], {
    encoding: 'utf8',
    timeout: 60000
  });
  assert.equal(out.status, 0, 'CLI 退出码非 0: ' + out.stderr);
  return JSON.parse(out.stdout);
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

test('小宇宙 s：Base64 JSON 的 u 字段 → 用户 ID 与主页', () => {
  const r = run('https://www.xiaoyuzhoufm.com/episode/62a6a264d02ea2b34ca88a7c?s=eyJ1IjogIjVlNWE1MzQyOTAxZTJmZmZlNDRhNzllNCJ9');
  assert.equal(r.platform.id, 'xiaoyuzhou');
  assert.equal(r.identity.uid, '5e5a5342901e2fffe44a79e4');
  assert.equal(r.identity.profileUrl, 'https://oia.xiaoyuzhoufm.com/user/5e5a5342901e2fffe44a79e4');
  assert.equal(r.cleanUrl, 'https://www.xiaoyuzhoufm.com/episode/62a6a264d02ea2b34ca88a7c');
});

test('即刻 s：Base64 JSON（带 %3D padding）解出用户 ID，无主页', () => {
  const r = run('https://m.okjike.com/originalPosts/63ff24f687091c4e0beaa710?s=eyJ1IjoiNWM3NTAwNWZiOGFmMGYwMDE2NjE1Yjc5In0%3D');
  assert.equal(r.platform.id, 'jike');
  assert.equal(r.identity.uid, '5c75005fb8af0f0016615b79');
  assert.equal(r.identity.profileUrl, null);
  assert.equal(r.cleanUrl, 'https://m.okjike.com/originalPosts/63ff24f687091c4e0beaa710');
});

test('喜马拉雅 jt：URL 编码跳转链接的 uid 字段（url-query 解码器）', () => {
  const r = run('https://www.ximalaya.com/jt/new_share?x_xmly_row_key=79759389838157327_link_fae5638a76b540e1810ad207139e6924'
    + '&jt=https%3A%2F%2Fm.ximalaya.com%2Fgatekeeper%2Funiversal-gift-card%2Freceiver-and-detail%3F_fix_keyboard%3D1'
    + '%26purchaseUserId%3D8784958%26uid%3D8784958%26shrh5%3Dandroid&md=d7fd14ef3ccdd36fec7debf8986d205e');
  assert.equal(r.platform.id, 'ximalaya');
  assert.equal(r.identity.decoder, 'url-query');
  assert.equal(r.identity.uid, '8784958');
  assert.equal(r.identity.profileUrl, 'https://m.ximalaya.com/share/authorpage?id=8784958');
  assert.equal(r.cleanUrl, 'https://www.ximalaya.com/jt/new_share');
});

test('微信读书 senderVid / wvid：明文 ID，清理分享追踪参数', () => {
  const r = run('https://weread.qq.com/book-detail?type=1&senderVid=43634029'
    + '&v=2873293071900c372879e2a&wtheme=white&wfrom=app&wvid=43634029&scene=bottomSheetShare');
  assert.equal(r.platform.id, 'weread');
  assert.equal(r.identity.uid, '43634029');
  assert.equal(r.identity.profileUrl, 'https://weread.qq.com/wrpage/profile/43634029');
  assert.equal(r.cleanUrl, 'https://weread.qq.com/book-detail?type=1&v=2873293071900c372879e2a');
});

test('酷安 shareUid：明文 ID，清理 shareKey / shareFrom', () => {
  const r = run('https://www.coolapk.com/feed/62807069?shareKey=ZGMwNDgzNjQyYTRmNjdiM2ZjMmU~'
    + '&shareUid=35468527&shareFrom=com.coolapk.market_15.0.3');
  assert.equal(r.platform.id, 'coolapk');
  assert.equal(r.identity.uid, '35468527');
  assert.equal(r.identity.profileUrl, 'https://www.coolapk.com/u/35468527');
  assert.equal(r.cleanUrl, 'https://www.coolapk.com/feed/62807069');
});

test('百度 ruk：不透明标识标疑似，不硬当明文账号', () => {
  const r = run('https://mbd.baidu.com/newspage/data/videocollect?_refluxos=i0'
    + '&nid=sv_9433554065267602582&rs=930190927&ruk=h35FeUm16rRX2QbPF-kVBg');
  assert.equal(r.platform.id, 'baidu');
  assert.equal(r.identity, null);
  assert.equal(r.suspects.length, 1);
  assert.equal(r.suspects[0].param, 'ruk');
  assert.equal(r.cleanUrl, 'https://mbd.baidu.com/newspage/data/videocollect?nid=sv_9433554065267602582');
});

test('汽水音乐 music.douyin.com：优先取 sec_sharer_id（sec_uid）拼抖音主页', () => {
  const r = run('https://music.douyin.com/qishui/share/track?track_id=7164675933901686785'
    + '&sharer_id=85658779054&sec_sharer_id=MS4wLjABAAAAwc7IgG_KZ1gRacCDdO67Jd4LItBarQYqCKE0vQ91aJw'
    + '&hybrid_sdk_version=bullet&auto_play_bgm=1');
  assert.equal(r.platform.id, 'qishui');
  assert.equal(r.identity.param, 'sec_sharer_id');
  assert.equal(r.identity.uid, 'MS4wLjABAAAAwc7IgG_KZ1gRacCDdO67Jd4LItBarQYqCKE0vQ91aJw');
  assert.equal(r.identity.profileUrl, 'https://www.douyin.com/user/MS4wLjABAAAAwc7IgG_KZ1gRacCDdO67Jd4LItBarQYqCKE0vQ91aJw');
});

test('汽水音乐 qishui.com：解出 sec_sharer_id 并清理追踪', () => {
  const r = run('https://www.qishui.com/share/track?track_id=7495319443029493795'
    + '&sec_sharer_id=MS4wLjABAAAAULa-5Hrnu_SwXehlL3RkAOVFBxbx1guyjNzzZNrYFxw'
    + '&hybrid_sdk_version=bullet&auto_play_bgm=1&share_platform=wechat');
  assert.equal(r.platform.id, 'qishui');
  assert.equal(r.identity.uid, 'MS4wLjABAAAAULa-5Hrnu_SwXehlL3RkAOVFBxbx1guyjNzzZNrYFxw');
  assert.equal(r.cleanUrl, 'https://www.qishui.com/share/track?track_id=7495319443029493795&auto_play_bgm=1');
});

test('全民 K 歌 kg3.qq.com：明文 shareuid 与个人主页', () => {
  const r = run('https://kg3.qq.com/node/play?s=7heqow7zhb9qk7gq'
    + '&shareuid=66999c8d252e378d31&topsource=a0_pn201001006_z11_u441803065_l0_t1523332267__');
  assert.equal(r.platform.id, 'quanminkge');
  assert.equal(r.identity.uid, '66999c8d252e378d31');
  assert.equal(r.identity.profileUrl, 'https://node.kg.qq.com/personal?uid=66999c8d252e378d31');
  assert.equal(r.cleanUrl, 'https://kg3.qq.com/node/play?s=7heqow7zhb9qk7gq');
});

test('全民 K 歌 kg.qq.com/node/personal：uid 参数也是分享者 ID', () => {
  const r = run('https://kg.qq.com/node/personal?uid=619a958c25283e88');
  assert.equal(r.platform.id, 'quanminkge');
  assert.equal(r.identity.uid, '619a958c25283e88');
  assert.equal(r.cleanUrl, 'https://kg.qq.com/node/personal');
});

test('知识星球 inviter_id：明文邀请人 ID', () => {
  const r = run('https://m.zsxq.com/groups/28882244544821/topics/45548522415545828/detail.html'
    + '?inviter_id=215254484588181&inviter_sid=r10vlkwvd1&share_from=ShareToWeChat');
  assert.equal(r.platform.id, 'zsxq');
  assert.equal(r.identity.uid, '215254484588181');
  assert.equal(r.cleanUrl, 'https://m.zsxq.com/groups/28882244544821/topics/45548522415545828/detail.html');
});

test('Keep _uid：明文 ID，清理 utm_* 追踪', () => {
  const r = run('https://show.gotokeep.com/course/60c889c991d5f342239cf730?utm_term=60c889c991d5f342239cf730'
    + '&gender=f&utm_campaign=client_share&utm_medium=web&_uid=5b06ffbd1cf3d103efd5904e'
    + '&utm_source=others&utm_content=course');
  assert.equal(r.platform.id, 'keep');
  assert.equal(r.identity.uid, '5b06ffbd1cf3d103efd5904e');
  assert.equal(r.identity.profileUrl, 'https://show.gotokeep.com/users/5b06ffbd1cf3d103efd5904e');
  assert.equal(r.cleanUrl, 'https://show.gotokeep.com/course/60c889c991d5f342239cf730?gender=f');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
