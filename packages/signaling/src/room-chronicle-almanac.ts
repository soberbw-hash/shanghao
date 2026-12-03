import {
  getGeneralRoomAlmanacAdvice,
  roomAlmanacMicAdvice,
  type RoomAlmanacAdvice,
  type RoomChronicleDay,
  type PersonalAlmanacProfile,
} from "@private-voice/shared";

const recentProblems = [
  {
    match: /(?:更新|下载|版本|补丁).{0,18}(?:卡住|没下完|不一致|进不去|等了|下不动)/u,
    good: "约好几点开黑，补丁提前下",
    avoid: "人齐了才说「等我一下」，然后打开下载进度条",
  },
  {
    match:
      /(?:爆音|吞字|声音断断续续|听不清|听不到).{0,18}(?:麦克风|队友|说话|报点|语音)|(?:麦克风|队友|说话|报点|语音|音乐).{0,18}(?:爆音|吞字|听不清|听不到|太大声)/u,
    ...roomAlmanacMicAdvice,
  },
  {
    match:
      /(?:游戏|联机|排位|对局|队友|房间).{0,20}(?:掉线了?|断线了?|重连失败|连不上|好几次掉线)/u,
    good: "网刚断过的话先打一把休闲，稳了再开排位",
    avoid: "还在反复掉线就点排位，队友最后只能四打五",
  },
  {
    match:
      /(?:连输|连败).{0,20}(?:着急|烦躁|生气|心态|上头)|(?:连续|连着).{0,8}(?:输了|输掉).{0,18}(?:烦躁|上头|生气)/u,
    good: "连输先去倒杯水，喝完再决定要不要排",
    avoid: "指望下一把把分和脾气一起打回来",
  },
  {
    match: /(?:走散了|被落下了|有人没进|队友还没进|分头走.{0,10}(?:团灭|被抓|没跟上))/u,
    good: "进图先集合，想抄近路也跟队友说一声",
    avoid: "各走各的，等队友倒地了才发现隔着半张地图",
  },
];

const familiarGames = [
  {
    match: /^(?:英雄联盟|league of legends)$/iu,
    game: "英雄联盟",
    pairs: [
      { good: "打赢团先看龙，能拿就拿", avoid: "五个人追一个残血，顺便把龙送给对面" },
      { good: "准备开团前，先看小地图上队友在哪", avoid: "先闪进去，再问「你们人呢」" },
    ],
  },
  {
    match: /^(?:三角洲行动|delta force)$/iu,
    game: "三角洲行动",
    pairs: [
      { good: "出发前先说从哪撤，装满了就走", avoid: "把「再摸一个柜子」说成撤离计划" },
      { good: "要去摸货先报位置，队友好接应", avoid: "包是一个人舔的，救援要全队跑半张图" },
    ],
  },
  {
    match: /^(?:cs2|反恐精英\s*2|counter-strike\s*2)$/iu,
    game: "CS2",
    pairs: [
      { good: "说好谁先出，后面的人准备补枪", avoid: "同一个枪口前排队，挨个交学费" },
      { good: "听见闪爆了再探头", avoid: "闪是自己扔的，第一个白的也是自己" },
    ],
  },
  {
    match: /^(?:绝地求生|pubg(?:: battlegrounds)?)$/iu,
    game: "绝地求生",
    pairs: [
      { good: "只有一辆车就早叫人上车", avoid: "油门踩出二里地，才问最后一位上车没" },
      { good: "进圈先占位置，背包够用就收手", avoid: "在毒里多搜一间房，再用半包药交房租" },
    ],
  },
  {
    match: /^(?:求生之路\s*2|left 4 dead 2)$/iu,
    game: "求生之路 2",
    pairs: [
      { good: "过窄路留个人看后面", avoid: "队友都在地上了，还在问安全屋怎么走" },
      { good: "听见女巫就互相提醒一声", avoid: "嘴上说绕路，手电筒先凑过去打招呼" },
    ],
  },
  {
    // Both optional separators and the edition suffix have bounded length.
    match:
      // eslint-disable-next-line security/detect-unsafe-regex
      /^(?:侠盗猎车手 ?(?:v|5)|gta ?(?:v|5)|grand theft auto v)(?: ?(?:增强版|传承版|enhanced|legacy))?$/iu,
    game: "GTA V",
    pairs: [
      {
        good: "确认大家都进了同一个战局，再开差事",
        avoid: "有人还在看加载画面，语音里已经开始分赃",
      },
      { good: "去接队友，先把车停稳", avoid: "人还没上车，司机已经把接人开成了逃亡" },
    ],
  },
];

export function roomChronicleAdvice(
  today: string,
  recent: readonly RoomChronicleDay[],
  played: Readonly<Record<string, Readonly<Record<string, string[]>>>>,
): RoomAlmanacAdvice {
  for (const day of recent) {
    for (const { text } of [...day.entries].reverse()) {
      // Avoid using hypothetical or quoted banter as an incident.
      if (/(?:如果|万一|可能会|开玩笑|假设|没(?:有)?生气|并不生气)/u.test(text)) continue;
      const problem = recentProblems.find(({ match }) => match.test(text));
      if (problem) return { good: problem.good, avoid: problem.avoid, sourceDate: day.date };
    }
  }
  const favorite = familiarGames
    .map(({ match, ...advice }) => ({
      advice,
      days: Object.values(played).filter((entries) =>
        Object.entries(entries).some(
          ([name, people]) =>
            match.test(name.replace(/\s+/gu, " ")) &&
            Array.isArray(people) &&
            new Set(people).size >= 2,
        ),
      ).length,
    }))
    .filter(({ days }) => days >= 2)
    .sort((a, b) => b.days - a.days)[0]?.advice;
  if (!favorite) return getGeneralRoomAlmanacAdvice(today);

  const dayNumber = Math.floor(Date.parse(today + "T00:00:00Z") / 86_400_000);
  const pair = favorite.pairs[dayNumber % favorite.pairs.length] ?? favorite.pairs[0]!;
  return { ...pair, game: favorite.game };
}

const personalLines = {
  easy: [
    "宜让第一个说「我都行」的人选游戏。今晚就给他三秒。",
    "宜边排队边倒杯水。开了就走，回来正好还在排。",
    "宜当场夸一句刚才打得好的人。别让他只在输的时候听见你。",
    "忌一边找人开黑，一边把麦关着。你在招队友，还是在演默剧？",
    "宜给今晚留一局纯娱乐。明天谁也不会问你这把加了几分。",
  ],
  sharp: [
    "忌把「我这有人」当报点。队友听懂了有人，还是没听懂在哪儿。",
    "忌人齐才更新。你负责的是指挥，进度条负责让大家冷静。",
    "忌三连败还说「我没急」。你的键盘比你先招了。",
    "忌说「最后一把」之后再续四把。这叫开新赛季。",
    "忌输了开复盘会，赢了立刻下线。队友又不是来上班的。",
  ],
  game: [
    "宜开打前说清谁先上、谁跟。两秒钟能省掉一整轮救人。",
    "忌看见残血就追。越追越远的通常是队友，不是对面。",
    "忌等自己倒了才报位置。队友要的是地图，不是遗言。",
    "宜换游戏前确认大家装好了。今天的第一关是进同一个大厅。",
    "忌只喊「救我」。先报位置，再报还剩几秒。",
  ],
};

export function personalAlmanacLine(
  profile: PersonalAlmanacProfile,
  roll: number,
  games: readonly string[],
  incident?: RoomAlmanacAdvice,
) {
  const tone = profile.tone ?? "easy";
  const lines = [...personalLines[tone]];
  const familiar = games.flatMap((name) => {
    const game = familiarGames.find(({ match }) => match.test(name));
    return game ? [game] : [];
  })[0];
  if (familiar && (tone === "game" || roll % 4 !== 0)) {
    const key = tone === "sharp" ? "avoid" : "good";
    return familiar.pairs.map((pair) => `${key === "good" ? "宜" : "忌"}${pair[key]}。`)[
      roll % familiar.pairs.length
    ]!;
  }
  if (incident?.sourceDate && roll % 3 === 0) {
    lines.push(`宜${incident.good}。`, `忌${incident.avoid}。`);
  }
  return lines[roll % lines.length]!;
}
