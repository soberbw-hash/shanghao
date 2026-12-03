export const almanacStarSigns = [
  "摩羯座",
  "水瓶座",
  "双鱼座",
  "白羊座",
  "金牛座",
  "双子座",
  "巨蟹座",
  "狮子座",
  "处女座",
  "天秤座",
  "天蝎座",
  "射手座",
] as const;

export const almanacSignTones = {
  easy: "轻松一点",
  sharp: "嘴毒一点",
  game: "偏游戏",
} as const;

export interface PersonalAlmanacProfile {
  /** Kept for reading profiles saved by older clients. */
  starSign?: (typeof almanacStarSigns)[number];
  birthday?: string;
  birthYear?: number;
  tone?: keyof typeof almanacSignTones;
}

export interface PersonalAlmanacSign {
  date: string;
  luckyNumber: number;
  line: string;
}

export interface PersonalAlmanacState {
  needsIntro: boolean;
  profile: PersonalAlmanacProfile;
  sign?: PersonalAlmanacSign;
}

export type PersonalAlmanacAction =
  | { action: "read" | "clear" }
  | { action: "save"; profile: PersonalAlmanacProfile }
  | { action: "draw"; roomId?: string };

export type PersonalAlmanacRequest = PersonalAlmanacAction & { userId: string };

function isBirthday(value: unknown, year = 2000): value is string {
  if (typeof value !== "string" || !/^\d{2}-\d{2}$/.test(value)) return false;
  const date = `${year}-${value}`;
  const instant = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(instant.valueOf()) && instant.toISOString().slice(0, 10) === date;
}

export function parsePersonalAlmanacProfile(value: unknown, year: number): PersonalAlmanacProfile {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("invalid_almanac_profile");
  const { starSign, birthday, birthYear, tone } = value as PersonalAlmanacProfile;
  if (starSign !== undefined && !almanacStarSigns.includes(starSign))
    throw Error("invalid_almanac_profile");
  if (tone !== undefined && (typeof tone !== "string" || !Object.hasOwn(almanacSignTones, tone)))
    throw Error("invalid_almanac_profile");
  if (
    birthYear !== undefined &&
    (!Number.isInteger(birthYear) || birthYear < 1900 || birthYear > year)
  )
    throw Error("invalid_almanac_profile");
  if (birthday !== undefined && !isBirthday(birthday, birthYear))
    throw Error("invalid_almanac_profile");
  return { starSign, birthday, birthYear, tone };
}

export function getPersonalAlmanacStarSign(profile: PersonalAlmanacProfile) {
  if (!isBirthday(profile.birthday, profile.birthYear)) return undefined;
  const [month, day] = profile.birthday.split("-").map(Number);
  const cutoffs = [20, 19, 21, 20, 21, 22, 23, 23, 23, 23, 23, 22];
  if (!month || !day) return undefined;
  return almanacStarSigns[day >= (cutoffs[month - 1] ?? 32) ? month % 12 : month - 1];
}

export function getPersonalAlmanacLifeNumber(profile: PersonalAlmanacProfile) {
  if (!profile.birthYear || !profile.birthday) return undefined;
  const digits = `${profile.birthYear}${profile.birthday.replace("-", "")}`;
  const sum = [...digits].reduce((total, digit) => total + Number(digit), 0);
  return ((sum - 1) % 9) + 1;
}
