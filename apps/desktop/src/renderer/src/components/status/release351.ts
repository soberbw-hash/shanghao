import type { ReleaseHistoryEntry } from "./releaseHistory";

export const RELEASE_351: ReleaseHistoryEntry = {
  version: "3.5.1",
  date: "2026-12-05",
  title: "房间纪事、游戏状态与录音退出",
  highlights: [
    "退出房间时先断开语音，再在后台保存录音。",
    "历史纪事按天查看，聊天与纪事可以设置默认页签。",
    "补齐英雄联盟的对局计时，游戏提供数据时可显示当前英雄。",
  ],
  details: [
    {
      title: "纪事与弹窗",
      items: [
        "房间回顾、历史纪事、保存刚才对话和导出纪事使用统一的日夜模糊弹窗。",
        "常用纪事操作合到一行，可在软件内选择文档、下载或桌面导出 JSON。",
      ],
    },
    {
      title: "房间体验",
      items: [
        "调整快捷消息、工位音乐标志、敲一敲通知以及鸭子的厕所坐姿。",
        "图片预览的箭头固定在窗口两侧，支持滚轮翻图。",
      ],
    },
  ],
};
