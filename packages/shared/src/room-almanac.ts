import type { RoomAlmanacAdvice } from "./types/chronicle.types";

const generalAdvice = [
  { good: "选角色前先说自己想打哪个位置", avoid: "嘴上都说随便，进游戏才发现三个人想打中路" },
  { good: "要一起上就先说一声，给队友两秒跟上", avoid: "自己先冲进去，倒地了才开始喊人" },
  { good: "真要下线，提前跟大伙说一声", avoid: "把「最后一把」说成今晚的口头禅" },
  { good: "想试新玩法，先问一句大家愿不愿意一起试", avoid: "排位打到一半，队友才知道你在试新套路" },
  { good: "约人打游戏，先说清几点、玩什么", avoid: "别在群里问完「有人吗」，自己却不上线" },
  { good: "打错了就说一声，下一波一起打回来", avoid: "一场游戏输了十分钟，找是谁的锅找了半小时" },
  { good: "想打休闲就说休闲，想上分就直说", avoid: "嘴上说随便玩，输一把开了个追责会" },
  { good: "让吃饭的人吃完再开", avoid: "说着「不急」，每隔两分钟问一次好了没" },
  { good: "想换游戏就提两款，让大家选一款先玩", avoid: "花半小时挑游戏，挑完刚好该睡了" },
  {
    good: "有朋友第一次玩，开局前告诉他怎么跟上大家",
    avoid: "一边喊「跟我走」，一边把新来的朋友甩在半路",
  },
  {
    good: "开局前先试试麦，确认枪声和音乐盖不住队友说话",
    avoid: "直到队友喊第三遍，才发现游戏音量开太大",
  },
  { good: "队友打出好操作，当场夸一句", avoid: "打得好时没声，打歪一枪麦克风立刻修好了" },
] satisfies readonly RoomAlmanacAdvice[];

export const roomAlmanacMicAdvice = {
  good: "开打前试一下麦，问队友能不能听清你说的话",
  avoid: "音乐盖住了你说的话，队友听半句还得猜半句",
} satisfies RoomAlmanacAdvice;

export function getGeneralRoomAlmanacAdvice(date: string): RoomAlmanacAdvice {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  return generalAdvice[day % generalAdvice.length] ?? generalAdvice[0]!;
}
