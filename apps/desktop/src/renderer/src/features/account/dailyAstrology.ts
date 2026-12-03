import { almanacStarSigns, type PersonalAlmanacProfile } from "@private-voice/shared";

type StarSign = (typeof almanacStarSigns)[number];
type DailySky = { date: string; sun: StarSign; moon: StarSign; moonDegree: number };

const moonMoods: Record<StarSign, string> = {
  白羊座: "行动力上升，停滞的事务有机会重新推进。与人沟通时容易显得急切。",
  金牛座: "整体运势平稳。日常事务容易按计划进行，熟悉的人际关系也会带来安全感。",
  双子座: "交流运较好，容易接触新消息。想法虽多，注意力也容易被分散。",
  巨蟹座: "感受比平时细腻，对亲近的人格外在意。家人和好友能带来安定感。",
  狮子座: "表现运上升，才华与努力容易受到关注。心情也较容易被外界的评价牵动。",
  处女座: "思路清楚，容易发现平时忽略的细节。手头积压的小事有望逐一理顺。",
  天秤座: "人际运回暖，意见不合的双方比较容易达成共识。做决定时仍可能有些犹豫。",
  天蝎座: "洞察力较强，适合深入了解一件事。情绪起伏稍大，容易在意言外之意。",
  射手座: "探索欲增强，新领域容易带来好心情。原有安排也可能临时发生变化。",
  摩羯座: "事务运稳步上升，需要耐心的事情容易见到进展。感情上显得较为含蓄。",
  水瓶座: "灵感较多，讨论中容易碰到可取的新思路。独立做事时也更有发挥空间。",
  双鱼座: "直觉与感受力增强，创作和情感交流较顺。也比平时容易受到环境影响。",
};

const readings: Record<StarSign, readonly [string, string, string, string]> = {
  白羊座: [
    "整体运势走高，行动力与判断力较协调。此前停滞的事情有机会打开局面。",
    "事务进展略有反复，临时变化容易打乱节奏。人际上容易因语气直接引起误会。",
    "主动争取时容易遇到机会，新的合作也有进展。感情方面的步调较慢。",
    "感情运小幅回暖，主动表达心意比较容易得到回应。",
  ],
  金牛座: [
    "整体运势平稳向好，积压的事务逐渐有了结果。亲近的人也更容易理解你的想法。",
    "工作或学业节奏略慢，原有安排可能需要调整。感情上比平时更看重确定感。",
    "状态逐渐稳定，熟悉的事务完成得较顺。感情上容易从细节中感受到对方的在意。",
    "人际运平稳，与老朋友联系时容易听到有用的消息。",
  ],
  双子座: [
    "人际与学习运较好，交流中容易得到有用的消息。新的想法也有机会得到回应。",
    "资讯往来频繁，容易遗漏细节。感情方面，彼此对同一件事的理解可能有偏差。",
    "思路活跃，停留较久的问题可能出现新方向。原定事务容易被临时的消息打断。",
    "感情运有起色，平常聊不深的话题今天容易顺势聊开。",
  ],
  巨蟹座: [
    "感情运回暖，与亲近的人相处自然。之前说不明白的事，今天有机会谈开。",
    "情绪略敏感，容易在意对方的态度。工作和学业运相对平稳，原定计划能继续推进。",
    "整体运势平稳，感情上比较敏感，容易在意语气和细节。和熟悉的人相处会更自在。",
    "事业与学业运平稳向上，原来一直拖延的安排有望重新推进。",
  ],
  狮子座: [
    "事业与表现运走高，容易获得认可。感情上更愿意表达，也容易得到正面回应。",
    "外界的反馈可能不及预期，情绪容易有所波动。需要独立完成的事务反而比较顺利。",
    "今天有发挥个人长处的机会，与人合作也较有默契。感情运保持平稳。",
    "感情运回升，之前略显疏远的关系有机会恢复往来。",
  ],
  处女座: [
    "工作和学习的节奏顺畅，容易发现关键细节。原本复杂的事情有望理出头绪。",
    "容易因细节反复而拉长办事时间。感情上表达偏理性，细微的关心可能未被察觉。",
    "整体运势渐稳，日常琐事处理起来较顺。人际相处自然，合作中容易有实质进展。",
    "感情运平稳，相处越自然，越容易察觉平常忽略的关心。",
  ],
  天秤座: [
    "人际运较旺，讨论与合作比较顺利。感情上有机会拉近距离，旧误会也容易缓解。",
    "在不同意见之间容易犹豫，计划进展可能放慢。感情方面，双方的期待略有差异。",
    "社交气氛缓和，之前难开口的事比较容易谈成。个人事务的进展仍需要一些耐心。",
    "事业运渐好，合作中的分歧有机会解决，搁置的安排容易重新谈拢。",
  ],
  天蝎座: [
    "专注力较强，复杂的事情容易看出头绪。感情方面，彼此的信任感有所增强。",
    "心思较重，容易在意一时的冷淡。工作和学业上仍能保持效率，独处时状态更稳。",
    "整体运势稳中有进，悬而未决的事情可能出现线索。感情状态也比前些时候明朗。",
    "人际运有所转暖，平常联系不多的人或许会送来一句问候。",
  ],
  射手座: [
    "整体运势上扬，接触新事物时容易有收获。人际交流自然，容易认识谈得来的人。",
    "想做的事较多，容易分散精力。感情上有热情，不过双方的时间和节奏未必一致。",
    "事业和学习方面容易出现新方向，原先模糊的计划逐渐清晰。感情运较为平稳。",
    "感情运偏轻松，相处时容易找到共同话题。",
  ],
  摩羯座: [
    "事务运较强，持续付出的事情有机会看到成果。感情进展平稳，承诺更容易落实。",
    "任务叠加时容易感觉吃力，计划进度略慢。感情上较含蓄，需要时间才能感到亲近。",
    "整体运势稳中向好，旧事务有望收尾。感情上对实际的陪伴和支持感受更明显。",
    "人际关系比前些天顺畅，有人愿意主动分担你手上的事务。",
  ],
  水瓶座: [
    "创意和人际运较好，新想法容易得到理解。合作中也有机会接触到不同的做法。",
    "思路走得较快，交流时容易出现理解上的落差。自己熟悉的事务仍有稳定进展。",
    "整体运势平稳，尝试不同方法容易有所收获。感情上需要多一点相处空间。",
    "感情运平稳，原来难以开口的感受有机会自然表达出来。",
  ],
  双鱼座: [
    "感情运较柔和，关心容易得到回应。想象力也比较丰富，创作时更容易找到感觉。",
    "情绪容易随周围气氛起伏，人际关系里会比较敏感。独立处理事务时状态更稳定。",
    "整体运势平稳，感情有小幅回暖。之前难以理清的想法，今天有机会慢慢沉淀下来。",
    "学习与创作运渐强，积累下来的想法容易在今天串成一条线。",
  ],
};

const lunarNotes: Record<StarSign, string> = {
  白羊座: "临场判断较快，节奏容易比预期更紧。",
  金牛座: "熟悉的环境比较容易让状态稳定下来。",
  双子座: "今天消息较多，往往要留意遗漏的细节。",
  巨蟹座: "与亲近的人相处时，体贴和回应都会更明显。",
  狮子座: "心情对外界的回应较敏感，也容易被一句鼓励带动。",
  处女座: "分辨细节的能力较强，琐事逐渐能理出头绪。",
  天秤座: "周围的气氛较缓和，沟通时更容易找到共同点。",
  天蝎座: "对细微的变化感受更明显，想法也比平时深入。",
  射手座: "新鲜的见闻容易改善心情，也会带来新的思路。",
  摩羯座: "专注力逐渐回稳，事情越有条理，进展越顺。",
  水瓶座: "遇到不同的想法时，比较容易产生新的灵感。",
  双鱼座: "感受力比平时细腻，安静的环境容易让思路清晰。",
};

const skies = new Map<string, Promise<DailySky>>();

export function loadDailySky(date: string): Promise<DailySky> {
  const existing = skies.get(date);
  if (existing) return existing;
  const request = import("lunar-typescript")
    .then(({ ShouXingUtil }) => {
      const noon = Date.parse(`${date}T12:00:00+08:00`);
      if (!Number.isFinite(noon)) throw Error("invalid_astrology_date");
      const days = (noon - Date.UTC(2000, 0, 1, 12)) / 86_400_000;
      const time = (days + ShouXingUtil.dtT(days)) / 36_525;
      const longitude = (radians: number) => ((((radians * 180) / Math.PI) % 360) + 360) % 360;
      const sign = (degrees: number) => {
        // The shared list begins at Capricorn. Ecliptic longitude starts at Aries.
        return almanacStarSigns[(Math.floor(degrees / 30) + 3) % 12]!;
      };
      const sun = ShouXingUtil.saLon(time, -1);
      const moon = longitude(sun + ShouXingUtil.msaLon(time, -1, -1));
      return {
        date,
        sun: sign(longitude(sun)),
        moon: sign(moon),
        moonDegree: Math.floor(moon % 30),
      };
    })
    .catch((error: unknown) => {
      skies.delete(date);
      throw error;
    });
  skies.set(date, request);
  if (skies.size > 4) skies.delete(skies.keys().next().value!);
  return request;
}

export function getDailyReading(sky: DailySky, starSign: PersonalAlmanacProfile["starSign"]) {
  if (!starSign) return moonMoods[sky.moon];
  const day = Math.floor(Date.parse(`${sky.date}T00:00:00Z`) / 86_400_000);
  const options = readings[starSign];
  const focus = options[((day % options.length) + options.length) % options.length]!;
  // Keep the whole reading when the lunar note would echo the personal focus.
  if (starSign === sky.moon) return focus;
  return `${focus.split("。", 1)[0]}。${lunarNotes[sky.moon]}`;
}
