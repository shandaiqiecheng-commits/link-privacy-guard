# 分享链接照妖镜 · 本机版

贴一条分享链接，它告诉你会暴露**谁的账号**（ID + 主页），再给你一条删掉身份 / 追踪参数后的**干净链接**。

**解码全在本机：不上传、不经过第三方服务器、没有后端。** 只有抖音 / 小红书 / B 站短链需要联网请求一次各自官方域名取 302 跳转，加 `--no-net` 可完全关闭。只需 Node.js 18+。

和 [uid.ejfkdev.com](https://uid.ejfkdev.com) 相比，本项目的优势是**能在本机反查 B 站主页**（`vd_source` 是 UID 的 MD5，本机穷举出 UID 并拼出 `space.bilibili.com/<uid>`），还能本机解出**微博主页**（`s_trans` 密钥来自官方 APK）。只做两件事：算出泄露了谁、给出干净链接，不做「验证是不是我」这类自查。

## 快速开始

先装 [Node.js](https://nodejs.org/) 18+，在仓库目录里运行：

```bash
# 交互模式：粘一条查一条（Windows 可直接双击 start.bat）
node cli.js

# 直接查一条（整段分享文案也行）
node cli.js "https://www.bilibili.com/video/BV1a2b3c4d5e/?share_source=copy_web&vd_source=536e798a6b4ff16f87e8fbebde347f50"

# 给脚本用 / 常用开关
node cli.js --json "<链接>"          # 输出 JSON
node cli.js --no-crack "<链接>"      # 跳过 B 站穷举，只标疑似
node cli.js --no-net "<链接>"        # 禁止短链联网，纯本地
node cli.js -t 8 "<链接>"            # 指定穷举线程数
```

## 输出示例

以下均为**虚构演示数据**（UID、ID、token 都是编造的），仅说明输出格式。

```
  平台         哔哩哔哩
  结论         ⚠ 这条链接会暴露分享者账号
  分享者账号   10000001
  主页         https://space.bilibili.com/10000001（用户ID: 10000001）
  来自参数     vd_source — vd_source 是 UID 的 MD5，本机穷举 10,000,001 个 UID 试出，用时不到 1 秒

  干净链接     https://www.bilibili.com/video/BV1a2b3c4d5e/
  删掉了 2 个  share_source(追踪)  vd_source(身份)
```

```
  平台         小红书
  结论         ⚠ 这条链接会暴露分享者账号
  分享者账号   abcdef0123456789abcdef01
  主页         https://www.xiaohongshu.com/user/profile/abcdef0123456789abcdef01（用户ID: abcdef0123456789abcdef01）
  来自参数     shareRedId — Base64 + 字符位移编码的分享者 ID，解出来是 24 位用户 ID

  干净链接     https://www.xiaohongshu.com/discovery/item/abcdef0123456789abcdef02?type=normal&xsec_token=EXAMPLE_TOKEN_VALUE
  删掉了 6 个  app_platform(追踪)  xsec_source(追踪)  xhsshare(追踪)  shareRedId(身份)  apptime(追踪)  share_id(追踪)
  保留 2 个    type(定位内容)  xsec_token(访问凭证)
```

## 支持哪些平台

| 平台 | 身份参数 | 能解出账号 | 只标「疑似」 |
| --- | --- | --- | --- |
| 小红书 | `shareRedId`、`appuid` | ✅ 长链本机解 / 短链联网展开 | |
| 抖音 | `activity_info`、`share_user_id` | ✅ 长链本机解 / 短链联网展开 | |
| 哔哩哔哩 | `vd_source`、`mid` | 🔄 `vd_source` 本机穷举 | `mid`（手机端 AES，无法还原） |
| 微博 | `s_trans` | ✅ 本机 AES 解密 | |
| 网易云音乐 | `userid`、`uct2`、`uct` | ✅ 本机 AES 解密 | |
| QQ 音乐 | `hosteuin`、`encrypt_uin`、`uin` | `uin` | `hosteuin`、`encrypt_uin`（加密，给出官方资料页登录后查看） |
| 今日头条 | `share_uid` | ✅ | |
| 知乎 | `utm_oi` | ✅ | |
| 全民 K 歌 | `shareuid`、`uid` | ✅ | |
| 汽水音乐 | `sec_sharer_id`、`sharer_id` | ✅ | |
| 酷安 | `shareUid` | ✅ | |
| 百度 | `ruk` | | `ruk`（不透明标识） |
| 小宇宙 | `s` | ✅ | |
| 知识星球 | `inviter_id` | ✅ | |
| 即刻 | `s` | ✅ | |
| 喜马拉雅 | `jt` | ✅ | |
| Keep | `_uid` | ✅ | |
| 微信读书 | `senderVid`、`wvid` | ✅ | |
| Telegram | 邀请链接 hash | ✅ 旧版 `joinchat/` / `+` 离线解创建者 ID | 新版 opaque token |
| SharePoint / OneDrive | `personal` 路径 | ✅ 离线解所有者邮箱 | |

此外，YouTube、X、Spotify、Instagram、微信公众号文章，以及任何网站上的 `utm_*`、`fbclid`、`gclid` 等通用追踪参数，会顺手清掉但**不硬猜账号**——这些是不可逆的设备会话令牌或加密串。解不出来一律降级成「疑似」，宁可少报，不可误报。

## 原理速览

- **B 站 `vd_source` = UID 的 MD5**：单向不可逆，只能本机多线程穷举（约 4000 万～7000 万个/秒，10 位 UID 约 30–50 秒命中，小 UID 秒出；16 位新号段试不到）。
- **微博 `s_trans` / 网易云 `uct2`、`uct`**：内置从官方 APK 或 [tu95/FindYou](https://github.com/tu95/FindYou) 得到的 AES 密钥，本机直接解密出 UID，无需联网。
- **抖音 / 小红书 / B 站短链**：短链本身不含身份信息，藏在 302 跳转的 `Location` 里；程序只请求一次官方域名第一跳（不跟随重定向、不经过第三方），展开后交给核心引擎。抖音还会联网反查数字 UID 的昵称与主页。
- **Telegram 旧版邀请链接 / SharePoint 个人分享**：按 [soxoj/ShareTrace](https://github.com/soxoj/sharetrace) 的算法离线解出创建者 ID / 所有者邮箱。

算法细节、密钥、数据来源与致谢见 [`docs/data-sources.md`](docs/data-sources.md)；想看完整的开发故事和踩坑记录，可以读这篇技术博客：[`docs/blog-finding-the-sharer.md`](docs/blog-finding-the-sharer.md)（[在线版](https://shandaiqiecheng-commits.github.io/link-privacy-guard/)，源码在 `docs/index.html`）。

## 已知限制

- **其他平台短链不展开**：`163cn.tv`、`t.cn`、`1drv.ms` 等提示你先在浏览器打开、再复制地址栏长链回来。
- **短链风控**：部分短链被降级到空首页或已过期，此时如实提示「无法确认」，不会误报「干净」。
- **QQ 音乐 `hosteuin` 无法离线解明文 QQ 号**：反编译官方 APK 确认客户端只透传、无本地加解密算法。程序标「疑似」、删掉它，并给出官方资料页 `y.qq.com/n3/other/pages/share/profile_v2/index.html?encrypt_uin=<值>`，登录后可见分享者。若资料页提示「服务器繁忙 / retcode -26009」，是接口要求登录态与签名的鉴权失败，登录 QQ 音乐后重试即可。
- **解不出账号的加密 / 海外平台**：YouTube `si`、X `t`/`a`、Spotify `si`/`pi`、Instagram `igsh`、B 站手机端 `mid`、快手 / 拼多多 / 脉脉 / BOSS 直聘等，只清理追踪参数。
- **不处理的形态**：`#fragment` 里的参数、嵌套在 `redirect=` 里的链接、淘口令 / 抖音口令码。删了参数打不开时，退回原链接或改用网页版分享 / 截图。

## 开发

所有规则集中在 [`data/rules.js`](data/rules.js)（单一事实来源，25 个平台）；核心引擎是 [`core/engine.js`](core/engine.js)，也可作为库调用 `inspect(url)`。改完跑：

```bash
npm test
```

## 请只用来检查你自己的链接

这个工具是让你在点「发送」前知道自己会暴露什么。请不要用它去反查、骚扰或跟踪别人。

## License

[MIT](LICENSE)
