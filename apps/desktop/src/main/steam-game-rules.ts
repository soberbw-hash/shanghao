import type { GameRule } from "./game-rule";

const sharedForzaProcesses = ["forza_x64_profile", "forza_x64_release", "forza_x64_release_final"];

const forzaHorizonRule = (version: 4 | 5 | 6): GameRule => ({
  name: `极限竞速：地平线 ${version}`,
  processNames: [`forzahorizon${version}`, `forza horizon ${version}`, ...sharedForzaProcesses],
  titleNeedles: [`forza horizon ${version}`, `地平线 ${version}`, `地平线${version}`],
  pathNeedles: [`\\forzahorizon${version}\\`, `\\forza horizon ${version}\\`],
  evidenceRequiredProcessNames: sharedForzaProcesses,
});

export const STEAM_GAME_RULES: GameRule[] = [
  ...([4, 5, 6] as const).map(forzaHorizonRule),
  { name: "崩坏3", processNames: ["bh3"] },
  { name: "七日杀", processNames: ["7daystodie", "7daystodie_eac"] },
  { name: "造梦西游：无双", processNames: ["造梦西游：无双"] },
  { name: "Aimlabs", processNames: ["aimlab_tb", "aimlabs"] },
  { name: "禁闭求生", processNames: ["grounded", "maine-win64-shipping", "maine-wingdk-shipping"] },
  {
    name: "禁闭求生 2",
    processNames: [
      "grounded2",
      "grounded2-win64-shipping",
      "maine2-win64-shipping",
      "maine2-wingdk-shipping",
    ],
  },
  { name: "空洞骑士", processNames: ["hollow_knight"] },
  { name: "空洞骑士：丝之歌", processNames: ["hollow knight silksong"] },
  { name: "求生之路", processNames: ["left4dead"] },
  { name: "求生之路 2", processNames: ["left4dead2"] },
  {
    name: "PEAK",
    processNames: ["peak"],
    titleNeedles: ["peak"],
    pathNeedles: ["\\steamapps\\common\\peak\\"],
    evidenceRequiredProcessNames: ["peak"],
  },
  {
    name: "光·遇",
    processNames: ["sky"],
    titleNeedles: ["sky: children of the light", "sky children of the light", "光·遇", "光遇"],
    pathNeedles: ["\\sky children of the light\\"],
    evidenceRequiredProcessNames: ["sky"],
  },
  { name: "007 初露锋芒", processNames: ["007firstlight"] },
  { name: "生化危机：安魂曲", processNames: ["re9"] },
  { name: "影之刃零", processNames: ["pbz", "pbz-win64-shipping"] },
];
