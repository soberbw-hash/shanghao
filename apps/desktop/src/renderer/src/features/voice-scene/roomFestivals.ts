import {
  chineseFestivalDates,
  chineseFestivalKinds,
  chineseRegionalFestivalDates,
} from "./chineseFestivalDates";

const dayMs = 86_400_000;
export const roomFestivalTimeOffset = 8 * 3_600_000;
const fixedDates = {
  "new-year": 101,
  "tree-planting": 312,
  labor: 501,
  youth: 504,
  children: 601,
  teachers: 910,
  national: 1001,
  halloween: 1031,
  christmas: 1225,
  "water-splashing": 413,
} as const;

// These are room display dates for the named venues, not national holidays.
// Lhasa opening and races: https://wlt.xizang.gov.cn/xccx/lytg/202608/t20260813_553847.html
// https://www.lasa.gov.cn/lasa/lsyw/202608/26314d91e4cc4d1ea77bf83fd2a632de.shtml
// Xilinhot venue: https://www.xilinhaote.gov.cn/xilinhaote/zwgk/zfxxgkzl/fdzdgknr/zcjd/zcjd/2026061216480376081/index.html
// Qiandongnan festival day: https://app.guizhou.gov.cn/qdnzqy/tzgg/gstg/202512/t20251203_89010658.html
const announcedRegionalDates = {
  2026: [
    ["shonton", 812, 815],
    ["naadam", 718, 720],
    ["miao-new-year", 1115, 1115],
  ],
} as const;
type AnnouncedRegionalFestival = (typeof announcedRegionalDates)[2026][number][0];
const regionalDates: Readonly<
  Partial<Record<number, ReadonlyArray<readonly [AnnouncedRegionalFestival, number, number]>>>
> = announcedRegionalDates;

export type RoomFestival =
  | keyof typeof fixedDates
  | (typeof chineseFestivalKinds)[number]
  | AnnouncedRegionalFestival
  | "torch-festival"
  | "sanyuesan"
  | "easter"
  | "thanksgiving"
  | "eid-fitr"
  | "eid-adha";

export const roomFestivalNames: Record<RoomFestival, string> = {
  "new-year": "元旦",
  laba: "腊八",
  "little-new-year": "小年",
  "spring-festival": "春节",
  lantern: "元宵节",
  "tree-planting": "植树节",
  qingming: "清明",
  labor: "五一劳动节",
  youth: "青年节",
  children: "儿童节",
  "dragon-head": "二月二·龙抬头",
  "dragon-boat": "端午",
  qixi: "七夕",
  zhongyuan: "中元节",
  teachers: "教师节",
  "mid-autumn": "中秋",
  national: "国庆",
  "winter-solstice": "冬至",
  "spring-start": "立春",
  "summer-solstice": "夏至",
  "autumn-start": "立秋",
  "major-snow": "大雪",
  "eid-adha": "古尔邦节",
  "eid-fitr": "开斋节（肉孜节）",
  harvest: "中国农民丰收节",
  easter: "复活节",
  halloween: "万圣节",
  thanksgiving: "美国感恩节",
  christmas: "圣诞节",
  "water-splashing": "西双版纳傣族泼水节",
  "torch-festival": "彝族火把节",
  sanyuesan: "广西壮族三月三",
  shonton: "拉萨雪顿节",
  naadam: "内蒙古草原那达慕",
  "miao-new-year": "黔东南苗年",
};

// The published festival days, separate from any days off surrounding them.
// https://www.xinjiang.gov.cn/xinjiang/tzgg/202512/aaece21b6906443e8d50b981070764a8.shtml
const confirmedEidDates: Partial<Record<number, readonly [number, number]>> = {
  2026: [321, 527],
};

// Days shown before/after the festival. A second 小年 day covers the common southern date.
const displayWindows: Partial<Record<RoomFestival, readonly [number, number]>> = {
  "new-year": [1, 1],
  "little-new-year": [0, 1],
  "spring-festival": [1, 6],
  lantern: [1, 1],
  qingming: [0, 1],
  labor: [0, 2],
  children: [0, 1],
  "dragon-boat": [1, 1],
  "mid-autumn": [1, 1],
  national: [0, 6],
  "winter-solstice": [0, 1],
  easter: [1, 0],
  halloween: [2, 1],
  thanksgiving: [0, 3],
  christmas: [5, 1],
  "water-splashing": [0, 2],
};

const importance: Partial<Record<RoomFestival, number>> = {
  "spring-festival": 3,
  "mid-autumn": 3,
  "eid-fitr": 2,
  "eid-adha": 2,
  qixi: 2,
  national: 1,
};

// Gregorian computus for Western Easter (Meeus/Jones/Butcher).
function westernEaster(year: number): number {
  const a = year % 19;
  const century = Math.floor(year / 100);
  const y = year % 100;
  const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const epact = (19 * a + century - Math.floor(century / 4) - correction + 15) % 30;
  const weekday = (32 + 2 * (century % 4) + 2 * Math.floor(y / 4) - epact - (y % 4)) % 7;
  const offset = epact + weekday - 7 * Math.floor((a + 11 * epact + 22 * weekday) / 451) + 114;
  return 100 * Math.floor(offset / 31) + (offset % 31) + 1;
}

export function roomFestivalDays(year: number): Array<readonly [RoomFestival, number]> {
  const days = Object.entries(fixedDates) as Array<readonly [keyof typeof fixedDates, number]>;
  const chinese = chineseFestivalDates[year];
  const novemberWeekday = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  const eid = confirmedEidDates[year];
  const lunarRegional = chineseRegionalFestivalDates[year];
  return [
    ...days,
    ...chineseFestivalKinds.flatMap((festival, index) => {
      const date = chinese?.[index] ?? [];
      return (Array.isArray(date) ? date : [date]).map((value) => [festival, value] as const);
    }),
    ["easter", westernEaster(year)],
    ["thanksgiving", 1122 + ((4 - novemberWeekday + 7) % 7)],
    ...(lunarRegional
      ? ([
          ["sanyuesan", lunarRegional[0]],
          ["torch-festival", lunarRegional[1]],
        ] as const)
      : []),
    ...(regionalDates[year] ?? []).map(([festival, start]) => [festival, start] as const),
    ...(eid
      ? ([
          ["eid-fitr", eid[0]],
          ["eid-adha", eid[1]],
        ] as const)
      : []),
  ];
}

export function roomFestivalDate(year: number, monthDay: number): string {
  const month = String(Math.floor(monthDay / 100)).padStart(2, "0");
  const day = String(monthDay % 100).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function roomFestivalPreviewInstant(date: string, phase: "day" | "night" = "night"): number {
  return Date.parse(`${date}T${phase === "day" ? "12" : "20"}:00:00+08:00`);
}

export function getRoomFestival(instant: number): RoomFestival | undefined {
  const local = new Date(instant + roomFestivalTimeOffset);
  const year = local.getUTCFullYear();
  const today = Date.UTC(year, local.getUTCMonth(), local.getUTCDate());
  let chosen: { festival: RoomFestival; score: number } | undefined;
  for (const calendarYear of [year - 1, year, year + 1]) {
    const announced = regionalDates[calendarYear];
    for (const [festival, date] of roomFestivalDays(calendarYear)) {
      if (festival === "qixi" && local.getUTCHours() < 18) continue;
      const offset =
        (today - Date.UTC(calendarYear, Math.floor(date / 100) - 1, date % 100)) / dayMs;
      const event = announced?.find(([name]) => name === festival);
      const [before, after] = displayWindows[festival] ?? [
        0,
        event
          ? (Date.parse(roomFestivalDate(calendarYear, event[2])) -
              Date.parse(roomFestivalDate(calendarYear, event[1]))) /
            dayMs
          : 0,
      ];
      if (offset < -before || offset > after) continue;
      const score = -10 * Math.abs(offset) + (importance[festival] ?? 0);
      if (!chosen || score > chosen.score) chosen = { festival, score };
    }
  }
  return chosen?.festival;
}
