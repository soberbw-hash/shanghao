const luckyColors = [
  { name: "柿子橙", hex: "#cc713e" },
  { name: "松石青", hex: "#438478" },
  { name: "藕荷", hex: "#a3768e" },
  { name: "黛蓝", hex: "#586d94" },
  { name: "桂花黄", hex: "#c2984a" },
  { name: "胭脂红", hex: "#b36060" },
  { name: "柳芽绿", hex: "#849456" },
  { name: "雾紫", hex: "#897ca8" },
  { name: "海棠粉", hex: "#bc7d8c" },
  { name: "竹青", hex: "#657e64" },
  { name: "赤陶", hex: "#ad6c54" },
  { name: "月白", hex: "#bdc9d2" },
  { name: "葡萄紫", hex: "#835b7e" },
  { name: "琥珀", hex: "#b38240" },
  { name: "雨青", hex: "#5b8d95" },
] as const;

const dayNumber = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

export function getAlmanacLuckyColor(date: string) {
  return luckyColors.at(dayNumber(date) % luckyColors.length) ?? luckyColors[0];
}

export async function loadTraditionalAlmanac(date: string) {
  const { Solar } = await import("lunar-typescript");
  const [year, month, day] = date.split("-").map(Number);
  const lunar = Solar.fromYmd(year!, month!, day!).getLunar();
  return {
    caption: `农历${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`,
    term: lunar.getJieQi(),
    luck: lunar.getDayTianShenLuck(),
    zodiacClash: lunar.getDayChongShengXiao(),
    luckyHours: lunar
      .getTimes()
      .filter((time) => time.getTianShenLuck() === "吉")
      .map((time) => `${time.getMinHm()}–${time.getMaxHm()}`),
    good: lunar.getDayYi().filter((word) => word !== "无"),
    avoid: lunar.getDayJi().filter((word) => word !== "无"),
  };
}
