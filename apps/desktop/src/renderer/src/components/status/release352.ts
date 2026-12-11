import type { ReleaseHistoryEntry } from "./releaseHistory";

export const RELEASE_352: ReleaseHistoryEntry = {
  version: "3.5.2",
  date: "2026-12-11",
  title: "峡谷工具箱与多账号登录",
  highlights: [
    "右上角新增工具箱，峡谷工具箱可安装、打开、卸载和独立自动更新。",
    "退出后可以从下拉列表选择已经记住的账号。",
    "历史纪事把游戏事件排进时间轴，昨日回顾和音频配置更紧凑。",
  ],
  details: [
    {
      title: "峡谷工具箱",
      items: ["支持后台更新，工具也可以单独打开。开启自动启动后，打开英雄联盟会打开工具。"],
    },
    {
      title: "房间与登录",
      items: ["改进日历提示、回顾与音频弹窗的显示，以及注册和找回密码的失败提示。"],
    },
  ],
};
