# 数据来源与致谢

这个项目的价值在于「哪些参数会暴露分享者账号」这份知识。它不是我们凭空猜的，而是来自公开的逆向分析与工具，在这里逐条记下来源，方便核对与更新。

## 参考来源

| 来源 | 用到了什么 | 访问日期 |
| --- | --- | --- |
| [uid.ejfkdev.com](https://uid.ejfkdev.com) | 19 个平台「携带分享者账号的参数」对照表、各平台主页地址模板；「哪些参数删了打不开」的经验（如小红书的 `xsec_token` 必须保留） | 2026-12-23 |
| [tu95/FindYou](https://github.com/tu95/FindYou) | 小红书 `shareRedId` 编解码算法（Base64 URL_SAFE 无 padding + 24 位数字密钥逐字符移位，密钥 `262035496752980663974569`）、小红书短链在线展开（`app/api/resolve/route.ts`：curl UA + `redirect: manual` 取第一跳 `Location`）、脱敏用字符串级替换只删 `shareRedId` / `appuid` 以免 `xsec_token` 里的 `=` 被重编码；网易云 `uct2` / `uct` 的 AES-256-ECB 解密算法与密钥（`UCT2_KEY=JwDUI7QfKebyIhZwcWAJu1172eV2CgCD`、`LEGACY_UCT_KEY=y6oV5go8h5Vg31dSetYA3V1dZ2JGG3WF`，PC 端 `Salted__` 用 EVP_BytesToKey(MD5) 派生密钥）；抖音 `activity_info` 里是 URL 编码的 JSON、字段 `social_share_user_id`；短链只取第一跳 302 `Location` 的思路 | 2026-12-23 |
| [jiarandiana0307/bili-uid-crack](https://github.com/jiarandiana0307/bili-uid-crack) | `vd_source` 是分享者 UID 的 MD5（网页分享按钮为标准 MD5，地址栏里为非标准 MD5），不可直接还原，只能碰撞 | 2026-12-23 |
| [少数派：分享链接后面那一长串](https://sspai.com/post/114371) | 参数三分类（定位 / 功能 / 追踪）、短链三类型（纯跳转 / 参数隐藏 / 身份绑定）、`xsec_token` 属于必需参数、`<link rel="canonical">` 与「二分删除法」、各平台参数的具体含义 | 2026-12-23 |
| [ejfkdev/ddc](https://github.com/ejfkdev/ddc) | 用来发现新算法的 DEX 反编译 / 查询工具（MIT），可配合 `findrefs`、`getmethod` 和 LLM 快速定位拼接分享链接的代码 | 2026-12-23 |
| [ClearURLs/Rules](https://github.com/ClearURLs/Rules)、AdGuard URL Tracking Protection | 通用追踪参数名单（`utm_*`、`fbclid`、`gclid`、`igshid` 等） | 2026-12-23 |
| [StopTrackingMe](https://github.com/StopTrackingMe-Dev/rules)、[Clink](https://github.com/Xziip/Clink)、[track.rip](https://github.com/SeimoDev/track.rip) | 同类清理工具，产品形态参考；本项目专注「照出泄露了谁」与规则上游，不重复造清理 App | 2026-12-23 |
| [soxoj/ShareTrace](https://github.com/soxoj/sharetrace) | Telegram 旧版 `joinchat/` / `+` 邀请链接离线解创建者 user_id（16 字节载荷前 4 字节小端 u32）、SharePoint 个人分享 `personal/<encoded>` 离线还原所有者邮箱、YouTube `si`/`is`/`sl`、X `t`/`a`/`s`、Spotify `si`/`pi`、Instagram `igsh` 等海外追踪参数；并确认 Spotify `pi` 经实证不暴露账号、`t` 是设备会话令牌而非用户 ID | 2026-12-23 |
| [Jieoz/share-link-privacy](https://github.com/Jieoz/share-link-privacy) | 14 个平台的 hosts 与身份参数别名（小红书 `xhs.cn`、喜马拉雅 `xima.tv`、微博 `t.cn`、B 站 `bili2233.cn` 等）；确认 QQ 音乐 `encrypt_uin` / B 站手机端 `mid` 无公开本机解密算法 | 2026-12-23 |

## 我们做了哪些取舍

- **内置微博 `s_trans` 的 AES 密钥。** 用 `ddc` 反编译微博官方 APK（com.sina.weibo 16.12.2），定位到 `com.sina.weibo.extlibui.share.d.a`（AESUtil）与 `b`（ShareClientUtils）：AES-256-CBC/PKCS5Padding、16 字节全零 IV、密钥 `UGIFEVCHiAWWZFqG+uVpDDWKHjS9qJTBYBhk7ZMWQEI=` 的 Base64 解码。用户已授权内置该密钥，于是本机直接解密出分享者 UID，无需联网查表。已用虚构样本验证解密结果（`20000001`）。
- **内置网易云 `uct2` / `uct` 的 AES 密钥。** 按 [tu95/FindYou](https://github.com/tu95/FindYou) 的 `lib/platforms/netease/` 实现：两种参数都是 AES-256-ECB/PKCS7，明文即分享者 UID。`uct` 用 `LEGACY_UCT_KEY`；`uct2` 移动端直接用 `UCT2_KEY`，PC 端（密文带 `Salted__` 前缀）用 `EVP_BytesToKey(MD5)` 由 `UCT2_KEY` + 8 字节 salt 派生实际 key。另外 URL query 里的裸 `+` 会被解成空格，解码前需还原。已用虚构样本验证（`uct2=Dxy/07e9FNmpf3pB0vNpVQ==` → `30000001`）。
- **QQ 音乐 `hosteuin` / `encrypt_uin` 无法离线解出明文 QQ 号（已反编译官方 APK 实证）。** 用 `ddc` 反编译官方手机版 `com.tencent.qqmusic 21.0.7.8`（从 `y.qq.com/download` 拿到的 206MB 官方直链），追出完整调用链：
  - 分享链接拼接类 `com.tencent.qqmusic.business.share.f.b()` 直接把 `UserHelper.getMusicEncryptUin()` 的返回值写成 `hosteuin`；
  - `getMusicEncryptUin()` → `y0.Y().b0()` → 从 `UserInfoTable` 的 `encrypt_uin` 列读取一个登录时由服务端下发并落库的字符串，客户端只做「是否等于当前用户 / 是否为空」的透传比对，**没有把明文 QQ 号加密成 `o...**` 或反向解密的代码**；
  - APK 内置 JSON 里有一对明文-密文对照 `"encrypt_uin": "oK4P7wCPNeCq7n**"` ↔ `"uin": "1546648694"`，也印证 `encrypt_uin` 是服务端连同 `uin` 一起下发的 opaque token；
  - 格式 `o` + 密文 + `**` 的末尾掩码长度不固定（不同样例 12/13/14 字符不等），并非简单的 Base64 padding 替换，无法用固定密钥离线还原。
  - 因此公开资料（uid.ejfkdev.com、Jieoz/share-link-privacy、少数派、知乎相关逆向综述）以及本次反编译都指向同一结论：只能把 `encrypt_uin` 交给 QQ 音乐服务端解析。uid.ejfkdev.com 与 Jieoz 都只把它拼成官方资料页 `https://y.qq.com/n3/other/pages/share/profile_v2/index.html?encrypt_uin=<值>`，需登录后查看分享者。本项目据此标「疑似」、删除参数、给出同一资料页链接，不硬猜明文 QQ 号。同时按 [QQ音乐分享链接净化](https://greasyfork.org/cs/scripts/487158-qq%E9%9F%B3%E4%B9%90%E5%88%86%E4%BA%AB%E9%93%BE%E6%8E%A5%E5%87%80%E5%8C%96) 补全了 `ADTAG` / `appshare` / `appversion` / `channelId` 等追踪参数。
- **资料页「服务器繁忙 / retcode -26009」的成因（已查前端 bundle 实证）。** 抓取 `profile_v2/index.*.bundle.js`：页面把 `encrypt_uin` 作为 `Uin` 调 `music.UnifiedHomepage.UnifiedHomepageSrv/GetHomepageHeader`，前端错误处理函数 `L` 只对 `1000`（强制登录）、`1306`（验证码）、`1234`（参数错误）做了专门分支，其余所有非零 code 一律弹窗「服务器繁忙，请稍后重试\nretcode:<code>」。实测用裸 HTTP 请求该接口（连空 `Uin` 也）返回 `code:26009`，说明 `-26009` 是该接口对请求环境（登录态 / `uajaxAsync` 签名 / 设备参数）的校验失败，**不是「服务器真的过载」**，也不是 `encrypt_uin` 参数本身写错；登录 QQ 音乐后重试或在 App 内打开原分享卡片即可查看分享者。
- **B 站的 `vd_source` 用本机穷举而不是服务器查表。** 它是 `MD5(uid)`，没有逆运算；`bili-uid-crack` 给出的两条路是调用第三方查询服务（`api.aicu.cc` 的 `hash2uid`）或在本地用 hashcat 碰撞。第三方服务既不可控（2026-12-23 实测 `api.aicu.cc` 不可达；uid.ejfkdev.com 的 `/api/v1/parse` 对 B 站链接返回的 `id` 为空，连已知 `uid=594527616` 的哈希也解不出），也违背「链接不出本机」的原则。所以本项目做成命令行程序，把穷举放在本机：`core/md5.js` 是专门优化过的单块 MD5 与固定位数扫描器，`lib/crack.js` 用 `worker_threads` 开多个线程从 1 开始试，同时兼容网页分享链接的标准 MD5 和地址栏链接的非标准 MD5。实测约 4000 万～7000 万个/秒（取决于 CPU 和负载），10 位 UID 约 30–50 秒命中，小 UID 秒出。
- **抖音短链联网展开 + 数字 UID 反查主页。** 抖音 `v.douyin.com/xxxx` 短链本身不含身份信息，分享者账号在第一跳 302 的 `Location` 里 `activity_info` 的 `social_share_user_id` 字段。`lib/douyin.js` 只请求抖音官方域名、不跟随重定向、不经过第三方服务器；带 `activity_info` 的长链则纯本机解析。拿到数字 UID 后，`lib/douyin-profile.js` 参考 [tu95/FindYou](https://github.com/tu95/FindYou) 的抖音实现，先经 `ttwid.bytedance.com/ttwid/union/register/` 取 cookie，再请求 `www.douyin.com/aweme/v1/web/user/profile/other/` 带完整浏览器环境参数，反查昵称与 `sec_uid` 主页。抖音风控降级或用户注销时如实返回数字 UID 或「无法确认」，`--no-net` 可完全关闭联网。
- **小红书短链联网展开 + 脱敏。** `xhslink.com` / `xhslink.cn` 短链本身不含身份信息，分享者 ID（`shareRedId` 加密 / `appuid` 明文）在第一跳 302 的 `Location` 里。`lib/xiaohongshu.js` 参考 [tu95/FindYou](https://github.com/tu95/FindYou) 的 `app/api/resolve/route.ts`，用 `curl/8.10.1` UA 请求一次小红书官方短链域名、不跟随重定向、不经过第三方，拿到展开后的长链后交给核心引擎复用现有 `rot-base64` / `plain` 解码器解出分享者与主页。脱敏时用字符串级替换只抹掉 `shareRedId` / `appuid`，保留 `xsec_token` 等访问凭证，且不会把 token 里的 `=` 重编码成 `%3D`。被风控降级到裸首页时如实提示「无法确认」，`--no-net` 可关闭联网。
- **扩充能本机解出身份的平台，但守住「不硬解」的边界。** 参考 [soxoj/ShareTrace](https://github.com/soxoj/sharetrace) 补上两类纯本机离线解码：Telegram 旧版邀请链接（16 字节载荷前 4 字节小端 u32 = 邀请创建者 user_id，新版 12 字节 opaque token 不硬解）与 Microsoft SharePoint / OneDrive 个人分享（路径 `personal/<user>_<domain>_<tld>` 按域名规则拆出所有者邮箱）；再参考 [少数派文章](https://sspai.com/post/114371) 为 B 站 `b23.tv` 短链加第一跳展开，展开后的 `vd_source` 复用本机穷举、脱敏链接只保留 BV 号与 `p`/`t`。与此同时，YouTube `si`、X `t`/`a`、Spotify `si`/`pi`、Instagram `igsh`、B 站手机端 `mid`、快手 / 拼多多 / 脉脉 / BOSS 直聘等，要么是不可逆的设备会话令牌、要么加密且密钥不公开、要么需要联网调官方接口反查，本项目只把它们当追踪参数清理，不硬猜账号——宁可少报，不可误报。
- **不做「验证是不是我」这类自查**，只做两件事：算出泄露了谁、给出干净链接。
- **解不出来就降级，不硬解。** 例如小红书的 `shareRedId` 解码后必须匹配 `^[0-9a-f]{24}$`，否则按「疑似」处理；`plain` 解码器也要求值是 3–64 位的字母数字。宁可少报，不可误报。
- **不确定的参数一律保留。** 只有明确标记为 `identity` 或 `tracking` 的参数才会被删，其余全部保留并在输出里标为「未识别」。

## 怎么验证一条新规则

1. **差分实验**：同一个人、同一条内容连续生成两次链接，每次都变的是请求噪声（nonce、时间戳）；换一个账号分享同一条内容，只有换人才变的是身份参数；同一个人换一条内容，只随内容变的是定位参数。
2. **无痕窗口验证**：把清理后的链接在无痕 / 未登录窗口打开，确认内容还能正常访问。带登录态测出来的结论对别人不成立。
3. **看 canonical**：页面源码里的 `<link rel="canonical">` 通常就是最干净的地址。
4. **解出来要能对上**：解码器必须能把真实链接还原成一个存在的账号，并且和分享者主页一致，否则不要写进字典。

## 发现新平台 / 新算法的流程

1. 用 `ddc` 查询 APK：`ddc findrefs app.apk string <参数名>` 找到拼接链接的代码，`ddc getmethod` 读算法；
2. 用差分实验确认它确实随分享者变化；
3. 在 `data/rules.js` 里补一条规则，在 `tests/engine.test.js` 里补一个用例（真实链接请先把 uid 换成测试值）；
4. 跑 `npm test`，提 PR。

## 真实链接逐一核验与修正（2026-12-23）

按「明文/简单编码」类平台逐个找公开网页/论坛里真实出现过的分享链接，用 `--no-crack --no-net` 跑纯本机引擎核验，结果固化在 `tests/real-links.test.js`（12 条）。核验前这些 decoder 多数只是照 uid.ejfkdev.com 参数表推测，核验中发现并修正了 4 类真实问题：

- **喜马拉雅 `jt` 解码器写错**：真实 `jt` 不是 Base64-JSON，而是 URL 编码的跳转 URL（`https://m.ximalaya.com/gatekeeper/...?uid=8784958&...`）。引擎新增 `url-query` 解码器，从（可能 URL 编码的）URL 的 query 里取 `uid` / `purchaseUserId`，解出 `8784958` → `https://m.ximalaya.com/share/authorpage?id=8784958`。
- **百度 `ruk` 误当明文**：真实值是 `h35FeUm16rRX2QbPF-kVBg` 这类 22 位不透明串，不是明文作者 ID。去掉 `decoder: 'plain'`，降级成「疑似」，不硬猜账号。
- **汽水音乐 / 全民 K 歌域名漏匹配**：真实分享域名是 `music.douyin.com/qishui/...`、`www.qishui.com/share/...` 和 `kg3.qq.com/node/play?...`，原规则只写了 `qishui.douyin.com` / `kg.qq.com`，导致整条链接识别不到。补全 hosts，并把汽水音乐规则排到抖音之前（否则 `music.douyin.com` 会被 `douyin.com` 规则抢先命中）。
- **汽水音乐多身份参数优先级**：真实链接同时带 `sharer_id`（数字 UID）和 `sec_sharer_id`（sec_uid），只有后者能拼出抖音主页。引擎新增 `priority` 字段，规则给 `sec_sharer_id` 设 `priority: 2`、`sharer_id` 设 `priority: 1`，优先展示能定位主页的那个；相同优先级仍按 URL 中出现顺序，默认行为不变。

其余平台经真实链接核验确认无误：小宇宙 `s`（Base64 JSON 的 `u`）、即刻 `s`（同款，带 `%3D` padding）、微信读书 `senderVid`/`wvid`、酷安 `shareUid`、知识星球 `inviter_id`、Keep `_uid`、全民 K 歌 `shareuid`/`uid`。同时补全了各平台分享链接里的追踪参数（`shareKey`、`shareFrom`、`inviter_sid`、`wtheme`、`wfrom`、`scene`、`x_xmly_row_key`、`md`、`_refluxos`、`rs` 等），让干净链接更干净。

## B 站手机端 `mid` 无法暴力还原（反编译实证，2026-12-23）

用户给出两条 `b23.tv` 短链，展开后发现 `mid` 相同，问能否像 `vd_source` 一样暴力算出来（此处不记录具体短链与密文）。

- **与 `vd_source` 本质不同**：`vd_source = MD5(uid)` 是无密钥单向哈希，可以本机枚举 UID 算 MD5 比对；`mid` 是对称加密后的 16 字节密文（一个 AES 分组），没有密钥就没法「枚举 UID 加密后比对密文」，暴力破 AES 密钥更是天文数字。所以暴力穷举这条路对 `mid` 不成立。
- **反编译官方 APK 确认密钥不在客户端**：用 `ddc` 反编译 `tv.danmaku.bili 8.91.1`（从 `app.bilibili.com` 官方直链下载，183MB）。分享链接构造类 `com.bilibili.lib.sharewrapper.basic.ThirdPartyExtraBuilder.targetUrl()` 与 `z23/c.appendTrackParams()` 只拼接 `share_session_id`、`share_medium`、`share_source`、`bbid`、`ts`，**都不生成 `mid`**；APK 里也找不到 `mid` 的本地 AES 加解密逻辑。与知乎（问题 1897042799905453644）、少数派文章一致：手机端分享链接由服务端生成，`mid` 相关字段在服务端 AES 加密后下发，没有公开可复现的密钥。
- **实用价值**：`mid` 是确定性的——同一人分享同一内容多次，`mid` 恒定（截图两条链接 `share_source` 一个 COPY 一个 QQ，但 `mid` 完全相同），因此可用来判断「两条链接是不是同一个人分享的」，但无法还原成 UID 或主页。程序维持标「疑似」并删掉 `mid`，不硬解。
