#!/usr/bin/env node
'use strict';

/*
 * 分享链接照妖镜 · 本机版
 * 贴一条分享链接，看看它会暴露谁的账号，再给你一条干净的。
 * 全部计算在本机完成：不联网、不上传、没有后端。
 */
const readline = require('node:readline');
const { inspect, registerDecoder, ROLE_LABELS } = require('./core/engine.js');
const RULES = require('./data/rules.js');
const { crackMd5, findTarget } = require('./lib/crack.js');
const { decodeSTrans } = require('./lib/weibo-aes.js');
const { decodeUct, decodeUct2 } = require('./lib/netease-aes.js');
const { isShortUrl, expandShortUrl } = require('./lib/douyin.js');
const { resolveByUid } = require('./lib/douyin-profile.js');
const xhs = require('./lib/xiaohongshu.js');
const bili = require('./lib/bilibili.js');
const { decodeInvite } = require('./lib/telegram.js');
const { decodeOwner } = require('./lib/sharepoint.js');

// 注册需要 Node crypto 的解码器
registerDecoder('weibo-s-trans', function (value) { return decodeSTrans(value); });
registerDecoder('netease-uct2', function (value) { return decodeUct2(value); });
registerDecoder('netease-uct', function (value) { return decodeUct(value); });

const VERSION = '0.2.0';
const USE_COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

function paint(code, text) {
  return USE_COLOR ? '\x1b[' + code + 'm' + text + '\x1b[0m' : text;
}
const bold = function (t) { return paint('1', t); };
const dim = function (t) { return paint('2', t); };
const red = function (t) { return paint('31', t); };
const green = function (t) { return paint('32', t); };
const yellow = function (t) { return paint('33', t); };
const cyan = function (t) { return paint('36', t); };

// 终端里中文占两格，用来对齐标签
function displayWidth(text) {
  let w = 0;
  for (const ch of String(text)) {
    w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1;
  }
  return w;
}

function padRight(text, width) {
  return text + ' '.repeat(Math.max(0, width - displayWidth(text)));
}

function fmt(n) {
  return Number(n).toLocaleString('en-US');
}

function fmtSpeed(n) {
  if (n >= 100000000) return (n / 100000000).toFixed(2) + ' 亿个/秒';
  if (n >= 10000) return Math.round(n / 10000) + ' 万个/秒';
  return n + ' 个/秒';
}

function printHeader() {
  console.log('');
  console.log('  ' + bold('分享链接照妖镜') + dim(' · 本机版 v' + VERSION));
  console.log('  ' + dim('看看你分享出去的链接会暴露谁，再给你一条干净的。解码在本机完成，不上传、不经过第三方。'));
  console.log('');
}

function printHelp() {
  console.log('');
  console.log('  ' + bold('分享链接照妖镜 · 本机版 v' + VERSION));
  console.log('');
  console.log('  用法：');
  console.log('    ' + cyan('node cli.js "<分享链接>"') + '        检查一条链接（整段分享文案也行）');
  console.log('    ' + cyan('node cli.js') + '                        交互模式，粘一条查一条');
  console.log('    ' + cyan('node cli.js --json "<链接>"') + '         输出 JSON，方便脚本处理');
  console.log('    ' + cyan('node cli.js --no-crack "<链接>"') + '     跳过 B 站 UID 穷举');
  console.log('    ' + cyan('node cli.js --no-net "<链接>"') + '        禁止短链联网展开（抖音/小红书/B站，纯本地）');
  console.log('    ' + cyan('node cli.js -t 8 "<链接>"') + '           指定穷举线程数（默认 min(CPU 核心数, 16)）');
  console.log('');
  console.log('  B 站 vd_source 本机穷举、微博 s_trans / 网易云 uct2 本机 AES 解密、Telegram 邀请链接与');
  console.log('  SharePoint 邮箱离线解码，全部不联网；抖音 / 小红书 / B 站短链会联网请求一次官方域名读 302（--no-net 可关闭）。');
  console.log('');
}

function formatReport(r, crackInfo) {
  const lines = [];
  const row = function (label, value) {
    lines.push('  ' + dim(padRight(label, 13)) + value);
  };

  row('平台', r.platform ? r.platform.name : dim('未收录（只做了通用清理）'));

  if (r.identity) {
    row('结论', red('⚠ 这条链接会暴露分享者账号'));
    row('分享者账号', bold(r.identity.uid) + (r.identity.nickname ? dim('（' + r.identity.nickname + '）') : ''));
    if (r.identity.profileUrl) {
      let profileLabel = '';
      if (r.identity.nickname) {
        profileLabel = '（' + r.identity.nickname + '）';
      } else if (!r.identity.profileUrl.includes(String(r.identity.uid))) {
        profileLabel = '（用户ID: ' + r.identity.uid + '）';
      }
      row('主页', cyan(r.identity.profileUrl) + dim(profileLabel));
    } else if (r.identity.profileNote) {
      row('主页', dim(r.identity.profileNote));
    }
    row('来自参数', r.identity.param + (r.identity.note ? dim(' — ' + r.identity.note) : ''));
  } else if (r.suspects.length) {
    row('结论', yellow('疑似会暴露分享者账号'));
    r.suspects.forEach(function (s) {
      row(s.param, dim(s.note));
    });
    if (r.profilePageUrl) {
      row('资料页', cyan(r.profilePageUrl) + dim('  ← 登录后由 QQ 音乐服务端解析分享者'));
      row('说明', dim('反编译官方 APK（com.tencent.qqmusic 21.0.7.8）确认：hosteuin 是服务端签发的不透明令牌，'));
      row('', dim('客户端只做透传比对，没有本地解密算法，无法离线还原明文 QQ 号'));
      row('提示', dim('若资料页显示「服务器繁忙 retcode -26009」，是 GetHomepageHeader 接口要求登录态/完整签名环境的'));
      row('', dim('鉴权失败（前端把除 1000/1306/1234 外的所有错误码都统一弹成「服务器繁忙」），并非服务器真的宕机；'));
      row('', dim('登录 QQ 音乐后重试，或在 App 内打开原分享卡片即可看到分享者'));
    }
  } else if (r.shortLinkUnresolved) {
    row('结论', yellow('? 短链没能展开，无法确认是否暴露账号'));
  } else if (r.shortLink && !r.shortLinkCleaned) {
    row('结论', yellow('? 短链未展开，无法确认是否暴露账号'));
  } else {
    row('结论', green(r.removed.length
      ? '✓ 这条链接很干净（顺手清掉了 ' + r.removed.length + ' 个追踪参数）'
      : '✓ 这条链接很干净'));
  }

  if (crackInfo && crackInfo.uid == null) {
    row('反查', yellow('试到 ' + fmt(crackInfo.scanned) + ' 还没找到，可能不在顺序号段里'));
  }

  lines.push('');
  if (r.shortLinkUnresolved) {
    row('干净链接', dim('短链没能展开，暂时给不出干净链接；请换一条或稍后重试'));
  } else if (r.shortLinkCleaned) {
    row('干净链接', cyan(r.cleanUrl) + dim('  ← 已去掉分享者信息，可直接转发'));
  } else if (r.shortLinkCleanTip) {
    row('干净链接', dim('短链本身绑定了分享者，删参数没用；转发请改用网页版分享或直接截图'));
  } else if (r.cleanUrl === r.originalUrl) {
    row('干净链接', dim('和原链接一样，没有要删的东西'));
  } else {
    row('干净链接', r.cleanUrl);
  }
  if (r.removed.length) {
    row('删掉了 ' + r.removed.length + ' 个', r.removed.map(function (x) {
      return x.param + dim('(' + (ROLE_LABELS[x.role] || x.role) + ')');
    }).join('  '));
  }
  if (r.kept.length) {
    row('保留 ' + r.kept.length + ' 个', r.kept.map(function (x) {
      return x.param + dim('(' + (ROLE_LABELS[x.role] || x.role) + ')');
    }).join('  '));
  }

  r.notes.forEach(function (n) {
    lines.push('  ' + dim('提示：' + n.text));
  });
  if (r.removed.length && r.cleanUrl !== r.originalUrl) {
    lines.push('  ' + dim('提示：发出去之前，把干净链接在无痕窗口点开确认一下还能正常打开。'));
  }
  return lines.join('\n');
}

async function checkOnce(text, opts) {
  const r = inspect(text, RULES);
  if (r.error) {
    console.log('  ' + yellow('没找到链接：') + '请粘贴一条以 http:// 或 https:// 开头的分享链接（整段分享文案也可以）。');
    return null;
  }

  // 抖音短链：身份信息藏在 302 跳转里，需联网请求一次抖音官方域名展开
  let douyinInfo = null;
  if (r.platform && r.platform.id === 'douyin' && isShortUrl(r.originalUrl) && !opts.noNet) {
    if (process.stdout.isTTY) {
      process.stdout.write('  ' + dim('抖音短链，正在联网请求第一跳取 activity_info…'));
    }
    douyinInfo = await expandShortUrl(r.originalUrl);
    if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');
    if (douyinInfo.uid) {
      r.identity = {
        param: 'activity_info（短链 302 展开）',
        uid: douyinInfo.uid,
        profileUrl: douyinInfo.secUid ? 'https://www.douyin.com/user/' + douyinInfo.secUid : null,
        profileNote: douyinInfo.secUid
          ? ''
          : '抖音主页需要 sec_uid，数字 ID 拼不出来；可以拿这个数字 ID 去抖音里搜',
        note: '联网请求抖音短链第一跳，从 Location 的 activity_info 里取到 social_share_user_id'
      };
      r.notes = r.notes.filter(function (n) { return n.type !== 'short-link'; });
      r.notes.push({
        type: 'short-expanded',
        text: '已联网展开短链（只请求抖音官方域名，不经过第三方）'
      });
      if (douyinInfo.cleanUrl) {
        r.cleanUrl = douyinInfo.cleanUrl;
        r.shortLinkCleaned = true;
      } else {
        r.shortLinkCleanTip = true;
      }

    } else if (douyinInfo.error) {
      r.shortLinkUnresolved = true;
      r.notes = r.notes.filter(function (n) { return n.type !== 'short-link'; });
      r.notes.push({ type: 'short-error', text: douyinInfo.error });
      // 即使没拿到分享者，只要 Location 里有内容 ID，就能给出脱敏后的干净链接
      if (douyinInfo.cleanUrl) {
        r.cleanUrl = douyinInfo.cleanUrl;
        r.shortLinkCleaned = true;
      }
    }
  }

  // 抖音数字 UID（短链展开或长链解出）→ 联网反查昵称 + sec_uid 主页
  if (r.platform && r.platform.id === 'douyin' && r.identity
      && /^\d+$/.test(r.identity.uid) && !r.identity.nickname && !opts.noNet) {
    if (process.stdout.isTTY) {
      process.stdout.write('  ' + dim('正在反查昵称与主页…'));
    }
    const profile = await resolveByUid(r.identity.uid);
    if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');
    if (profile) {
      r.identity.profileUrl = profile.profileUrl;
      r.identity.profileNote = '';
      r.identity.nickname = profile.nickname;
      r.identity.note += '；再由数字 UID 反查到昵称与主页';
    }
  }

  // 小红书短链：身份参数藏在 302 跳转后的长链里，需联网请求一次小红书官方域名展开
  let xhsInfo = null;
  if (r.platform && r.platform.id === 'xiaohongshu' && xhs.isShortUrl(r.originalUrl) && !opts.noNet) {
    if (process.stdout.isTTY) {
      process.stdout.write('  ' + dim('小红书短链，正在联网请求第一跳…'));
    }
    xhsInfo = await xhs.expandShortUrl(r.originalUrl);
    if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');
    if (xhsInfo.expandedUrl) {
      // 把展开后的长链交给引擎，复用现有 shareRedId / appuid 解码器
      const inner = inspect(xhsInfo.expandedUrl, RULES);
      if (inner.identity) {
        r.identity = inner.identity;
        r.identity.param = inner.identity.param + '（短链 302 展开）';
        r.identity.note = '联网展开短链，从长链的 ' + inner.identity.param + ' 解出分享者';
      }
      r.notes = r.notes.filter(function (n) { return n.type !== 'short-link'; });
      r.notes.push({
        type: 'short-expanded',
        text: '已联网展开短链（只请求小红书官方域名，不经过第三方）'
      });
      r.cleanUrl = xhsInfo.cleanUrl || inner.cleanUrl;
      r.shortLinkCleaned = true;
      if (!inner.identity) {
        r.notes.push({
          type: 'web-share',
          text: '展开后的链接不带分享者参数，属于网页版/PC 分享（平台设计不带分享者信息）'
        });
      }
    } else if (xhsInfo.error) {
      r.shortLinkUnresolved = true;
      r.notes = r.notes.filter(function (n) { return n.type !== 'short-link'; });
      r.notes.push({ type: 'short-error', text: xhsInfo.error });
    }
  }

  // B 站短链：手机端 b23.tv 短链把 vd_source / mid 等藏在 302 跳转后的长链里
  let biliInfo = null;
  if (r.platform && r.platform.id === 'bilibili' && bili.isShortUrl(r.originalUrl) && !opts.noNet) {
    if (process.stdout.isTTY) {
      process.stdout.write('  ' + dim('B 站短链，正在联网请求第一跳…'));
    }
    biliInfo = await bili.expandShortUrl(r.originalUrl);
    if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');
    if (biliInfo.expandedUrl) {
      // 用展开后的长链重新跑引擎，vd_source 会自动进入下面的穷举流程
      const inner = inspect(biliInfo.expandedUrl, RULES);
      r.suspects = inner.suspects;
      r.removed = inner.removed;
      r.kept = inner.kept;
      r.notes = inner.notes.filter(function (n) { return n.type !== 'short-link'; });
      r.notes.push({
        type: 'short-expanded',
        text: '已联网展开 B 站短链（只请求 B 站官方域名，不经过第三方）'
      });
      r.cleanUrl = biliInfo.cleanUrl || inner.cleanUrl;
      r.shortLinkCleaned = true;
    } else if (biliInfo.error) {
      r.shortLinkUnresolved = true;
      r.notes = r.notes.filter(function (n) { return n.type !== 'short-link'; });
      r.notes.push({ type: 'short-error', text: biliInfo.error });
    }
  }

  // Telegram 旧版邀请链接：离线解出邀请创建者 user_id（纯本机）
  let extraIdentity = null;
  if (r.platform && r.platform.id === 'telegram' && !r.identity) {
    const creatorId = decodeInvite(r.originalUrl);
    if (creatorId) {
      extraIdentity = {
        param: '邀请链接 hash',
        uid: creatorId,
        profileUrl: null,
        profileNote: 'Telegram 数字 ID 没有公开网页主页，可在 App 里用它定位到邀请创建者',
        note: '旧版 16 字节邀请载荷里编码了创建者的 user_id（离线解码）'
      };
    }
  }

  // Microsoft SharePoint / OneDrive 个人分享：离线从路径还原所有者邮箱（纯本机）
  if (r.platform && r.platform.id === 'sharepoint' && !r.identity) {
    const owner = decodeOwner(r.originalUrl);
    if (owner) {
      extraIdentity = {
        param: 'personal 路径',
        uid: owner,
        profileUrl: null,
        profileNote: '这是文件所有者的邮箱，没有可直接打开的公开主页',
        note: '个人分享路径把所有者邮箱按域名规则拼进了 URL（离线解码）'
      };
    }
  }
  if (extraIdentity) {
    r.identity = extraIdentity;
    r.notes = r.notes.filter(function (n) { return n.type !== 'short-link'; });
  }

  // QQ 音乐 hosteuin / encrypt_uin 是服务端加密的 uin，无法离线解出明文 QQ 号，
  // 但可以拼成官方资料页，登录后能看到分享者是谁（与 uid.ejfkdev.com 做法一致）
  if (r.platform && r.platform.id === 'qqmusic' && !r.identity) {
    const enc = (r.suspects || []).find(function (s) {
      return s.param === 'hosteuin' || s.param === 'encrypt_uin';
    });
    if (enc && enc.value) {
      r.profilePageUrl = 'https://y.qq.com/n3/other/pages/share/profile_v2/index.html?encrypt_uin='
        + encodeURIComponent(enc.value);
    }
  }

  let crackInfo = null;
  const target = findTarget(r);
  if (target && !opts.noCrack) {
    if (process.stdout.isTTY) {
      process.stdout.write('  ' + dim('发现 B 站 vd_source，本机穷举 UID 中（Ctrl+C 取消）…'));
    } else {
      console.log('  ' + dim('发现 B 站 vd_source，本机穷举 UID 中…'));
    }

    crackInfo = await crackMd5(target.target, {
      threads: opts.threads || undefined,
      tryRaw: target.tryRaw,
      onProgress: function (p) {
        if (!process.stdout.isTTY) return;
        const line = '  正在穷举 UID：已试 ' + fmt(p.scanned) + ' 个 · ' + fmtSpeed(p.speed)
          + ' · 已用 ' + Math.round(p.seconds) + ' 秒';
        process.stdout.write('\r\x1b[2K' + line);
      }
    });
    if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');

    if (crackInfo.uid != null) {
      r.suspects = r.suspects.filter(function (s) { return s.param !== 'vd_source'; });
      r.identity = {
        param: 'vd_source',
        uid: String(crackInfo.uid),
        profileUrl: 'https://space.bilibili.com/' + crackInfo.uid,
        profileNote: '',
        note: 'vd_source 是 UID 的 MD5，本机穷举 ' + fmt(crackInfo.scanned) + ' 个 UID 试出，用时 '
          + (crackInfo.elapsedMs / 1000).toFixed(1) + ' 秒'
      };
    }
  }

  if (opts.json) {
    console.log(JSON.stringify({
      ok: true,
      platform: r.platform,
      verdict: r.identity ? 'leak'
        : (r.suspects.length ? 'suspect'
          : ((r.shortLinkUnresolved || (r.shortLink && !r.shortLinkCleaned)) ? 'unresolved' : 'clean')),
      originalUrl: r.originalUrl,
      identity: r.identity,
      suspects: r.suspects,
      cleanUrl: r.cleanUrl,
      profilePageUrl: r.profilePageUrl || null,
      removed: r.removed,
      kept: r.kept,
      notes: r.notes,
      crack: crackInfo,
      douyin: douyinInfo,
      xiaohongshu: xhsInfo,
      bilibili: biliInfo
    }, null, 2));
  } else {
    console.log(formatReport(r, crackInfo));
  }
  return r;
}

function readStdin() {
  return new Promise(function (resolve) {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', function (chunk) { data += chunk; });
    process.stdin.on('end', function () { resolve(data); });
  });
}

async function interactive(opts) {
  printHeader();
  console.log('  ' + dim('把 App 里「分享」得到的链接粘进来（整段分享文案也行），回车查看；输入 q 退出。'));
  console.log('');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdout.isTTY)
  });
  rl.setPrompt('  ' + cyan('>') + ' ');
  rl.prompt();
  for await (const line of rl) {
    const text = String(line || '').trim();
    if (text === 'q' || text === 'quit' || text === 'exit') {
      rl.close();
      break;
    }
    if (text) {
      await checkOnce(text, opts);
      console.log('');
    }
    rl.prompt();
  }
  console.log('');
}

function parseArgs(argv) {
  const opts = { json: false, noCrack: false, noNet: false, threads: 0, help: false, version: false, links: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-v' || a === '--version') opts.version = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--no-crack') opts.noCrack = true;
    else if (a === '--no-net') opts.noNet = true;
    else if (a === '-t' || a === '--threads') {
      opts.threads = Number(argv[i + 1]) || 0;
      i += 1;
    } else if (a.startsWith('--threads=')) {
      opts.threads = Number(a.split('=')[1]) || 0;
    } else {
      opts.links.push(a);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    printHelp();
    return;
  }
  if (opts.version) {
    console.log(VERSION);
    return;
  }

  if (opts.links.length) {
    if (process.stdout.isTTY && !opts.json) printHeader();
    for (let i = 0; i < opts.links.length; i += 1) {
      if (i > 0 && !opts.json) console.log('');
      await checkOnce(opts.links[i], opts);
    }
    return;
  }

  // 管道输入：cat link.txt | node cli.js
  if (!process.stdin.isTTY) {
    const text = (await readStdin()).trim();
    if (text) await checkOnce(text, opts);
    return;
  }

  await interactive(opts);
}

main().catch(function (err) {
  console.error('出错：' + (err && err.message ? err.message : err));
  process.exit(1);
});
