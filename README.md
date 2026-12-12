<p align="center">
  <img src="./docs/branding/github-avatar.png" width="88" alt="上号图标" />
</p>

# 上号 ShangHao

**给固定朋友长期挂语音、开黑和聊天的 Windows 桌面语音房。**

进房能看见谁在打游戏、听歌或暂时离开。聊天、分享和纪事都在同一个房间里，录音和精彩片段可以留在本机慢慢回看。

[上号官网](https://soberbw-hash.github.io/shanghao/) · [下载 Windows 版本](https://soberbw-hash.github.io/shanghao/download/) · [最近版本更新](#最近版本更新) · [完整更新历史](./CHANGELOG.md)

![上号 3.5.2 房间，展示工位、游戏状态、聊天和工具箱入口](./docs/assets/releases/v3.5.2/release-room-4k.png)

<sub>房间全景以 3840 × 2160 截取。本文配图使用对应发布版本的界面与隔离演示数据。</sub>

[查看房间 4K 原图](./docs/assets/releases/v3.5.2/release-room-4k.png)

## 好友房间与开黑

- **五人私人房间。** 创建房间后，通过六位频道号或邀请链接找朋友。首页集中显示最近加入、收藏和自己的房间，房主可管理成员。
- **工位显示成员状态。** 支持的游戏和音乐会在座位旁显示。用底栏切换离开、电话、吃饭和厕所，成员可以在角色旁看见状态。
- **聊天、音效和屏幕分享。** 在侧栏发送文字、链接、图片和快捷小曲，常用内容可以收藏。分享前可以预览屏幕或应用窗口，按需开启系统声音。
- **会变化的房间场景。** 窗外随时间、天气发生变化，日历和时钟在场景中显示。日历发光时可以点开今日黄历。

## 语音与音频设备

五人房间使用 WebRTC 和 Opus。成员之间的连接可分别恢复，直连困难时使用 TURN 或兼容的 Relay 服务。麦克风支持本机降噪、回声消除、人声增强和自动增益，降噪有自动、低、强三档。扬声器可按好友调节音量，也可启用约 −16 LUFS 的响度匹配，或在说话时暂时压低背景声音。

从底栏麦克风菜单可切换自由麦或按键说话、做三秒体检、选择输入设备。常用的麦克风和扬声器可以保存成两套配置。手机可以扫码作为电脑的输入设备，支持的 Android 连接也可使用 USB。

![上号 3.5.2 的麦克风面板，含语音处理、说话模式和输入设备](./docs/assets/releases/v3.5.2/release-microphone-detail.png)

## 纪事、回顾与本地录音

- **历史纪事。** 房间里打开「纪事 → 历史纪事」，按日期查看摘要。可识别的英雄联盟对局事件插在同一条时间线上。纪事按北京时间凌晨 **04:30** 换日，深夜的活动仍归到前一晚。
- **昨日回顾与回忆库。** 进房时的昨日回顾、回忆库里的最近回顾只展示房间概况。想找某个时间点或某场对局，可以打开历史纪事。
- **录音库。** 在「设置 → 录音库」回听、收藏和截取精彩片段，查看文字稿、摘要和时间标记。原始录音保存在本机，可按需把整理后的摘要分享给对应房间。

![历史纪事把对局和聊天摘要排在同一条时间线上](./docs/assets/releases/v3.5.2/release-chronicle-timeline-4k.png)

![录音库的播放、时间标记、摘要、文字稿和精彩片段](./docs/assets/releases/v3.5.2/release-recordings-4k.png)

房间可以启用实时纪事和 AI 问答。录音转录可使用云端服务或按需安装的本地模型，具体可用项取决于设置与服务配置。房间记忆按房间保存，可补充成员称呼和习惯供房间内的整理功能参考。

## 峡谷工具箱与多账号登录

在首页或房间右上角打开「工具箱」，安装或打开英雄联盟国服助手「峡谷工具箱」。峡谷工具箱可以独立运行和更新。打开「自动打开工具」后，检测到英雄联盟时，上号会按当前账号会话启动助手。

![峡谷工具箱的更新、卸载与自动打开设置](./docs/assets/releases/v3.5.2/release-toolbox-4k.png)

登录时勾选「记住密码」，之后可从本机账号列表选择已经记住的账号，也可移除单条记录。登录凭据由本机安全存储管理。

## 最近版本更新

| 版本      | 本次重点                                                   | 更新说明                                          |
| --------- | ---------------------------------------------------------- | ------------------------------------------------- |
| **3.5.2** | 峡谷工具箱独立更新、本机多账号、对局时间线、麦克风面板     | [v3.5.2 更新公告](./docs/release-notes/v3.5.2.md) |
| **3.5.1** | 退出先断语音、录音后台收尾、纪事 04:30 换日、对局计时      | [图文说明](./docs/release-notes/v3.5.1.md)        |
| **3.5.0** | 四种临时状态即时关麦、角色动作、自动纪事、英雄联盟大厅展示 | [图文说明](./docs/release-notes/v3.5.0.md)        |

[GitHub 发布记录](https://github.com/soberbw-hash/shanghao/releases) · [完整变更日志](./CHANGELOG.md)

## 下载与使用

当前仓库版本为 **3.5.2**，正式支持 **Windows 10 / 11 x64**。从官网下载后，可以通过 CloudBase 手机号验证注册并登录账号，再创建私人房间或输入好友的频道号。也可通过登录页的「临时联机」加入临时房间。安装包、便携版 ZIP 和 SHA-256 校验文件可在 GitHub Releases 找到。

[最新 Windows 安装包和便携版](https://github.com/soberbw-hash/shanghao/releases/latest)

## 开发与部署

桌面端使用 Electron、React、TypeScript、Vite 和 Zustand。房间通信使用 WebSocket 信令与 WebRTC，部分 Windows 能力和后台进程管理由 Rust Core 提供。

```powershell
corepack pnpm install
corepack pnpm dev
corepack pnpm typecheck
corepack pnpm --dir apps/desktop test:smoke
```

[开发规则](./AGENTS.md) · [架构文档](./docs/architecture.md) · [房间运行时](./docs/architecture/room-runtime.md) · [Relay 部署](./docs/deploy-relay-server.md) · [TURN 部署](./docs/deploy-turn.md) · [私人房间服务](./docs/private-room-server-operations.md)

自研代码按 [AGPL-3.0-or-later](./LICENSE.md) 开源。第三方音频、模型、角色和品牌资源适用各自许可。遇到问题可以在「关于上号 → 维护工具」导出诊断，将脱敏后的日志随反馈提交到 [Issues](https://github.com/soberbw-hash/shanghao/issues)。
