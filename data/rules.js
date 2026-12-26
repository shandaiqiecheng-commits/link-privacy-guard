/*
 * 分享链接照妖镜 · 规则字典（单一事实来源）
 *
 * 每个平台一条记录：
 *   hosts          匹配哪些域名（含子域名）
 *   shortLinkHosts 哪些是短链域名（短链需要先展开，本页不联网，只提示）
 *   profile        拿到 uid 后怎么拼出主页地址，{uid} 是占位符
 *   profileNote    没有主页地址时的说明
 *   params         每个参数的角色：
 *                    identity  会暴露分享者账号（会被删掉，并尝试解码）
 *                    tracking  纯追踪参数（会被删掉）
 *                    content   定位内容的参数（保留）
 *                    functional 功能参数，如时间点、分 P（保留）
 *                    required  访问凭证 / 签名，删了可能打不开（保留）
 *                  没列出来的参数一律保守保留，显示为「未识别」。
 *   decoder        identity 参数怎么还原：plain / rot-base64 / base64-json / url-json
 *                  不写 decoder 的 identity 参数会显示为「疑似」，但同样会被删掉。
 *
 * 数据来源见 docs/data-sources.md。
 */
(function (root) {
  const RULES = {
    version: 1,
    updated: '2026-12-23',
    platforms: [
      {
        id: 'xiaohongshu',
        name: '小红书',
        hosts: ['xiaohongshu.com', 'xhslink.com', 'xhslink.cn', 'xhs.cn'],
        shortLinkHosts: ['xhslink.com', 'xhslink.cn'],
        profile: 'https://www.xiaohongshu.com/user/profile/{uid}',
        params: {
          shareRedId: {
            role: 'identity',
            decoder: 'rot-base64',
            key: '262035496752980663974569',
            note: 'Base64 + 字符位移编码的分享者 ID，解出来是 24 位用户 ID'
          },
          appuid: { role: 'identity', decoder: 'plain', note: '旧版明文分享者 ID' },
          xsec_token: { role: 'required', note: '打开笔记必需的访问凭证，删了会打不开' },
          type: { role: 'content', note: '内容类型' },
          xsec_source: { role: 'tracking' },
          xhsshare: { role: 'tracking' },
          share_id: { role: 'tracking' },
          app_platform: { role: 'tracking' },
          app_version: { role: 'tracking' },
          apptime: { role: 'tracking' },
          track_code: { role: 'tracking' },
          author_share: { role: 'tracking' },
          share_from_user_hidden: { role: 'tracking' }
        }
      },
      {
        id: 'weibo',
        name: '微博',
        hosts: ['weibo.com', 'weibo.cn', 't.cn'],
        shortLinkHosts: ['t.cn'],
        profile: 'https://weibo.com/u/{uid}',
        params: {
          s_trans: {
            role: 'identity',
            decoder: 'weibo-s-trans',
            note: 'AES-256-CBC 加密的分享者 UID（密钥内嵌在微博 App 里），可本机解出'
          },
          mid: { role: 'content', note: '微博内容 ID' },
          refer_flag: { role: 'tracking' },
          share_source: { role: 'tracking' },
          luicode: { role: 'tracking' },
          lfid: { role: 'tracking' },
          share_id: { role: 'tracking' },
          share_from: { role: 'tracking' },
          share_type: { role: 'tracking' },
          sid: { role: 'tracking' },
          cfs: { role: 'tracking' },
          extparam: { role: 'tracking' },
          display: { role: 'tracking' }
        }
      },
      {
        id: 'qishui',
        name: '汽水音乐',
        // 真实分享域名是 music.douyin.com/qishui/... 与 www.qishui.com/share/...，
        // 必须排在 douyin 规则之前，否则 music.douyin.com 会被抖音规则抢先命中
        hosts: ['qishui.douyin.com', 'music.douyin.com', 'qishui.com'],
        profile: 'https://www.douyin.com/user/{uid}',
        profileNote: '汽水音乐与抖音账号互通，sec_sharer_id 就是抖音的 sec_uid，可直接打开抖音主页',
        params: {
          sec_sharer_id: { role: 'identity', decoder: 'plain', priority: 2, note: '汽水音乐与抖音账号互通，这个 ID 就是抖音 sec_uid，可直接打开抖音主页' },
          sharer_id: { role: 'identity', decoder: 'plain', priority: 1, note: '明文分享者数字 ID（抖音 UID）' },
          track_id: { role: 'content', note: '歌曲 ID' },
          playlist_id: { role: 'content', note: '歌单 ID' },
          hybrid_sdk_version: { role: 'tracking' },
          auto_play_bgm: { role: 'functional', note: '是否自动播放' },
          share_platform: { role: 'tracking' },
          share_from: { role: 'tracking' }
        }
      },
      {
        id: 'douyin',
        name: '抖音',
        hosts: ['douyin.com', 'iesdouyin.com'],
        shortLinkHosts: ['v.douyin.com'],
        profile: null,
        profileNote: '抖音主页地址需要 sec_uid，数字 ID 拼不出来；可以拿这个数字 ID 去抖音里搜',
        params: {
          activity_info: {
            role: 'identity',
            decoder: 'url-json',
            fields: ['social_share_user_id'],
            note: 'URL 编码的 JSON，里面的 social_share_user_id 就是分享者的数字 ID'
          },
          share_user_id: { role: 'identity', decoder: 'plain', note: '明文分享者数字 ID' },
          modal_id: { role: 'content', note: '作品 ID' },
          share_from: { role: 'tracking' },
          share_time: { role: 'tracking' },
          share_link_id: { role: 'tracking' },
          is_copy_url: { role: 'tracking' },
          is_from_webapp: { role: 'tracking' },
          from_aid: { role: 'tracking' }
        }
      },
      {
        id: 'toutiao',
        name: '今日头条',
        hosts: ['toutiao.com'],
        profile: 'https://www.toutiao.com/c/user/token/{uid}',
        params: {
          share_uid: { role: 'identity', decoder: 'plain', note: '明文分享者 ID' },
          from: { role: 'tracking' },
          isappinstalled: { role: 'tracking' },
          share_from: { role: 'tracking' }
        }
      },
      {
        id: 'bilibili',
        name: '哔哩哔哩',
        hosts: ['bilibili.com', 'b23.tv', 'bili2233.cn'],
        shortLinkHosts: ['b23.tv', 'bili2233.cn'],
        profile: 'https://space.bilibili.com/{uid}',
        params: {
          vd_source: {
            role: 'identity',
            note: '分享者 UID 的 MD5（单向哈希），没法直接解，只能一个个试；本机会自动穷举反查'
          },
          mid: {
            role: 'identity',
            note: '手机端分享的加密分享者 ID（服务端 AES 加密，密钥不在客户端 APK 内，反编译确认无本地加解密逻辑），无法暴力还原；但同一人的 mid 恒定，可用来判断两条链接是否同一人分享；会被删掉'
          },
          p: { role: 'functional', note: '分 P' },
          t: { role: 'functional', note: '从第几秒开始播' },
          share_source: { role: 'tracking' },
          share_medium: { role: 'tracking' },
          share_plat: { role: 'tracking' },
          share_tag: { role: 'tracking' },
          share_times: { role: 'tracking' },
          spm_id_from: { role: 'tracking' },
          from_spmid: { role: 'tracking' },
          from_source: { role: 'tracking' },
          buvid: { role: 'tracking', note: '设备指纹，同一台设备分享的链接都带同一个值' },
          unique_k: { role: 'tracking' },
          share_session_id: { role: 'tracking' },
          plat_id: { role: 'tracking' },
          is_story_h5: { role: 'tracking' },
          up_id: { role: 'tracking', note: '视频 UP 主 UID，不是分享者' },
          bbiz: { role: 'tracking' },
          ts: { role: 'tracking' }
        }
      },
      {
        id: 'zhihu',
        name: '知乎',
        hosts: ['zhihu.com'],
        profile: null,
        profileNote: '只有部分开通了咨询功能的用户才有公开主页',
        params: {
          utm_oi: { role: 'identity', decoder: 'plain', note: '分享者用户 ID' },
          utm_ps: { role: 'tracking' },
          utm_pt: { role: 'tracking' },
          utm_source: { role: 'tracking' },
          utm_id: { role: 'tracking' },
          share_code: { role: 'tracking' },
          share_id: { role: 'tracking' },
          share_source: { role: 'tracking' },
          zhida_source: { role: 'tracking' }
        }
      },
      {
        id: 'netease',
        name: '网易云音乐',
        hosts: ['music.163.com', '163cn.tv'],
        shortLinkHosts: ['163cn.tv'],
        profile: 'https://y.music.163.com/m/user?id={uid}',
        params: {
          userid: { role: 'identity', decoder: 'plain', note: '明文分享者用户 ID' },
          uct2: {
            role: 'identity',
            decoder: 'netease-uct2',
            note: 'AES-256-ECB 加密的分享者 UID（密钥内嵌在网易云 App 里），可本机解出'
          },
          uct: {
            role: 'identity',
            decoder: 'netease-uct',
            note: '老版 AES 加密的分享者 UID，可本机解出'
          },
          id: { role: 'content', note: '歌曲 / 歌单 ID' },
          sharetoken: { role: 'tracking' },
          app_version: { role: 'tracking' },
          from: { role: 'tracking' },
          share_from: { role: 'tracking' }
        }
      },
      {
        id: 'qqmusic',
        name: 'QQ 音乐',
        hosts: ['y.qq.com', 'i.y.qq.com', 'c.y.qq.com'],
        profile: null,
        profileNote: 'QQ 音乐主页需要登录后才能查看',
        params: {
          hosteuin: {
            role: 'identity',
            note: 'o...** 形态的服务端加密 uin（反编译官方 APK 确认客户端仅透传、无本地解密算法；可拼官方资料页登录后查看）'
          },
          encrypt_uin: {
            role: 'identity',
            note: '加密的分享者 uin（与 hosteuin 同源，服务端签发；可拼官方资料页登录后查看）'
          },
          uin: { role: 'identity', decoder: 'plain', note: '明文分享者 uin' },
          songmid: { role: 'content', note: '歌曲 / 歌单 ID，定位内容必需' },
          pos: { role: 'functional', note: '播放起始位置' },
          ADTAG: { role: 'tracking' },
          _wv: { role: 'tracking' },
          appshare: { role: 'tracking' },
          appsongtype: { role: 'tracking' },
          appversion: { role: 'tracking' },
          channelId: { role: 'tracking' },
          platform: { role: 'tracking' },
          source: { role: 'tracking' },
          openinqqmusic: { role: 'tracking', note: '唤起 App 用' },
          type: { role: 'tracking' },
          object_type: { role: 'tracking' },
          from: { role: 'tracking' },
          app_type: { role: 'tracking' },
          media_mid: { role: 'tracking' },
          songtype: { role: 'tracking' }
        }
      },
      {
        id: 'quanminkge',
        name: '全民 K 歌',
        hosts: ['kg.qq.com', 'kg3.qq.com'],
        profile: 'https://node.kg.qq.com/personal?uid={uid}',
        params: {
          shareuid: { role: 'identity', decoder: 'plain', note: '明文分享者用户 ID（作品分享链接）' },
          uid: { role: 'identity', decoder: 'plain', note: '明文分享者用户 ID（个人主页链接）' },
          s: { role: 'content', note: '作品 ID' },
          topsource: { role: 'tracking' },
          from: { role: 'tracking' }
        }
      },
      {
        id: 'coolapk',
        name: '酷安',
        hosts: ['coolapk.com'],
        profile: 'https://www.coolapk.com/u/{uid}',
        params: {
          shareUid: { role: 'identity', decoder: 'plain', note: '明文分享者 ID' },
          shareKey: { role: 'tracking' },
          shareFrom: { role: 'tracking' },
          from: { role: 'tracking' }
        }
      },
      {
        id: 'baidu',
        name: '百度',
        hosts: ['baidu.com', 'author.baidu.com'],
        profile: null,
        profileNote: '对应 author.baidu.com 的作者主页，需由百度服务端解析',
        params: {
          ruk: {
            role: 'identity',
            note: '不透明的分享者标识（如 h35FeUm16rRX2QbPF-kVBg），对应百度作者主页，无法离线还原明文账号'
          },
          rs: { role: 'tracking' },
          nid: { role: 'content', note: '内容 ID' },
          _refluxos: { role: 'tracking' },
          context: { role: 'tracking' },
          fr: { role: 'tracking' },
          share_url: { role: 'tracking' },
          u: { role: 'tracking' },
          sourceFrom: { role: 'tracking' },
          from: { role: 'tracking' },
          share_from: { role: 'tracking' }
        }
      },
      {
        id: 'xiaoyuzhou',
        name: '小宇宙',
        hosts: ['xiaoyuzhoufm.com'],
        profile: 'https://oia.xiaoyuzhoufm.com/user/{uid}',
        params: {
          s: {
            role: 'identity',
            decoder: 'base64-json',
            fields: ['u'],
            note: 'Base64 编码的 JSON，u 字段是分享者用户 ID'
          }
        }
      },
      {
        id: 'zsxq',
        name: '知识星球',
        hosts: ['zsxq.com'],
        profile: null,
        profileNote: '需要已安装知识星球才能打开足迹页',
        params: {
          inviter_id: { role: 'identity', decoder: 'plain', note: '邀请人（分享者）用户 ID' },
          inviter_sid: { role: 'tracking' },
          share_from: { role: 'tracking' }
        }
      },
      {
        id: 'jike',
        name: '即刻',
        hosts: ['okjike.com'],
        profile: null,
        profileNote: '暂未发现能直接打开主页的地址',
        params: {
          s: {
            role: 'identity',
            decoder: 'base64-json',
            fields: ['u', 'uid', 'user_id', 'userId', 'id'],
            note: 'Base64 编码的 JSON，里面带着分享者用户 ID'
          }
        }
      },
      {
        id: 'ximalaya',
        name: '喜马拉雅',
        hosts: ['ximalaya.com', 'xima.tv'],
        profile: 'https://m.ximalaya.com/share/authorpage?id={uid}',
        params: {
          jt: {
            role: 'identity',
            decoder: 'url-query',
            fields: ['uid', 'purchaseUserId'],
            note: 'URL 编码的跳转链接，query 里的 uid 就是分享者 ID'
          },
          x_xmly_row_key: { role: 'tracking' },
          x_xmly_order_context: { role: 'tracking' },
          x_xmly_isDistributor: { role: 'tracking' },
          md: { role: 'tracking' },
          _sonic: { role: 'tracking' },
          from: { role: 'tracking' },
          share_from: { role: 'tracking' }
        }
      },
      {
        id: 'keep',
        name: 'Keep',
        hosts: ['gotokeep.com'],
        profile: 'https://show.gotokeep.com/users/{uid}',
        params: {
          _uid: { role: 'identity', decoder: 'plain', note: '明文分享者 ID' }
        }
      },
      {
        id: 'weread',
        name: '微信读书',
        hosts: ['weread.qq.com'],
        profile: 'https://weread.qq.com/wrpage/profile/{uid}',
        profileNote: '需要已安装微信读书才能打开主页',
        params: {
          senderVid: { role: 'identity', decoder: 'plain', note: '分享者用户 ID' },
          wvid: { role: 'identity', decoder: 'plain', note: '分享者微信读书 ID' },
          v: { role: 'content', note: '书籍 ID，定位内容必需' },
          type: { role: 'functional', note: '分享面板类型' },
          wtheme: { role: 'tracking' },
          wfrom: { role: 'tracking' },
          scene: { role: 'tracking', note: '分享场景（如 bottomSheetShare）' }
        }
      },
      {
        id: 'youtube',
        name: 'YouTube',
        hosts: ['youtube.com', 'youtu.be'],
        profile: null,
        profileNote: 'YouTube 分享参数只标记设备会话，无法还原分享者账号',
        params: {
          si: { role: 'tracking', note: '分享来源标识，与设备会话绑定' },
          is: { role: 'tracking' },
          sl: { role: 'tracking' },
          feature: { role: 'tracking' },
          t: { role: 'functional', note: '从第几秒开始播' }
        }
      },
      {
        id: 'x',
        name: 'X（Twitter）',
        hosts: ['x.com', 'twitter.com'],
        profile: null,
        profileNote: 'X 分享参数 t / a 是设备会话令牌，无法还原分享者账号',
        params: {
          t: { role: 'tracking', note: '设备会话令牌' },
          a: { role: 'tracking', note: '新版设备会话令牌' },
          s: { role: 'tracking', note: '设备与分享方式编码（如 s=20 网页复制、s=46 iPhone 复制链接）' },
          cn: { role: 'tracking' },
          refsrc: { role: 'tracking' },
          // X Link sharing 加密分享码：20 个双字符参数名
          '2A': { role: 'tracking', note: '加密分享码' },
          '2N': { role: 'tracking', note: '加密分享码' },
          '5F': { role: 'tracking', note: '加密分享码' },
          '9W': { role: 'tracking', note: '加密分享码' },
          AN: { role: 'tracking', note: '加密分享码' },
          Dk: { role: 'tracking', note: '加密分享码' },
          EC: { role: 'tracking', note: '加密分享码' },
          I9: { role: 'tracking', note: '加密分享码' },
          Ki: { role: 'tracking', note: '加密分享码' },
          LW: { role: 'tracking', note: '加密分享码' },
          M5: { role: 'tracking', note: '加密分享码' },
          Ob: { role: 'tracking', note: '加密分享码' },
          Ow: { role: 'tracking', note: '加密分享码' },
          P7: { role: 'tracking', note: '加密分享码' },
          R5: { role: 'tracking', note: '加密分享码' },
          RO: { role: 'tracking', note: '加密分享码' },
          SJ: { role: 'tracking', note: '加密分享码' },
          WB: { role: 'tracking', note: '加密分享码' },
          wN: { role: 'tracking', note: '加密分享码' },
          Yg: { role: 'tracking', note: '加密分享码' }
        }
      },
      {
        id: 'spotify',
        name: 'Spotify',
        hosts: ['open.spotify.com', 'spotify.link'],
        profile: null,
        profileNote: 'Spotify 的 si / pi 是不透明分享令牌，无法还原分享者账号',
        params: {
          si: { role: 'tracking', note: '分享会话标识' },
          pi: { role: 'tracking', note: '不透明分享上下文令牌' }
        }
      },
      {
        id: 'instagram',
        name: 'Instagram',
        hosts: ['instagram.com'],
        profile: null,
        profileNote: 'Instagram 的 igsh 每次分享都不同，本机无法还原分享者账号',
        params: {
          igshid: { role: 'tracking', note: '旧版分享来源标识' },
          igsh: { role: 'tracking', note: '分享来源标识' },
          igsi: { role: 'tracking' }
        }
      },
      {
        id: 'wechat-mp',
        name: '微信公众号文章',
        hosts: ['mp.weixin.qq.com'],
        profile: null,
        profileNote: '公众号文章参数不含可直接还原的分享者账号',
        params: {
          __biz: { role: 'content', note: '公众号 ID，定位文章必需' },
          mid: { role: 'content', note: '图文消息 ID，定位文章必需' },
          idx: { role: 'content', note: '本次群发的第几条' },
          sn: { role: 'required', note: '防遍历签名，定位文章必需' },
          chksm: { role: 'tracking' },
          scene: { role: 'tracking' },
          srcid: { role: 'tracking' },
          pass_ticket: { role: 'tracking' },
          key: { role: 'tracking' },
          uin: { role: 'tracking' },
          mpshare: { role: 'tracking' },
          subscene: { role: 'tracking' },
          exportkey: { role: 'tracking' }
        }
      },
      {
        id: 'telegram',
        name: 'Telegram',
        hosts: ['t.me'],
        profile: null,
        profileNote: '仅旧版邀请链接（joinchat/ 或 +hash）能离线解出创建者 ID，其余形态无法还原',
        params: {
          start: { role: 'tracking' },
          startapp: { role: 'tracking' }
        }
      },
      {
        id: 'sharepoint',
        name: 'Microsoft SharePoint / OneDrive',
        hosts: ['sharepoint.com', '1drv.ms'],
        profile: null,
        profileNote: '个人分享路径里含所有者邮箱，能从链接离线还原',
        params: {
          e: { role: 'tracking' },
          download: { role: 'functional' }
        }
      }
    ]
  };

  if (typeof module === 'object' && module.exports) module.exports = RULES;
  else root.SHARELINK_RULES = RULES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
