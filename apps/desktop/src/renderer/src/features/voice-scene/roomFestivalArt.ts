import type { RoomFestival } from "./roomFestivals";

import newYearArt from "../../assets/scenes/shanghao-room/festivals/new-year-side-table.webp";
import labaPot from "../../assets/scenes/shanghao-room/festivals/laba-pot-v2.webp";
import labaBowl from "../../assets/scenes/shanghao-room/festivals/laba-bowl.webp";
import orangeBowl from "../../assets/scenes/shanghao-room/festivals/spring-orange-bowl.webp";
import littleNewYearBroom from "../../assets/scenes/shanghao-room/festivals/little-new-year-broom.webp";
import lanternArt from "../../assets/scenes/shanghao-room/festivals/lantern.webp";
import treePlantingArt from "../../assets/scenes/shanghao-room/festivals/tree-planting.webp";
import qingmingArt from "../../assets/scenes/shanghao-room/festivals/qingming.webp";
import laborArt from "../../assets/scenes/shanghao-room/festivals/labor.webp";
import youthArt from "../../assets/scenes/shanghao-room/festivals/youth-radio-table.webp";
import childrenArt from "../../assets/scenes/shanghao-room/festivals/children.webp";
import dragonHeadArt from "../../assets/scenes/shanghao-room/festivals/dragon-head.webp";
import dragonBoatArt from "../../assets/scenes/shanghao-room/festivals/dragon-boat.webp";
import qixiArt from "../../assets/scenes/shanghao-room/festivals/qixi.webp";
import zhongyuanArt from "../../assets/scenes/shanghao-room/festivals/zhongyuan.webp";
import teachersArt from "../../assets/scenes/shanghao-room/festivals/teachers.webp";
import winterSolsticeArt from "../../assets/scenes/shanghao-room/festivals/winter-solstice.webp";
import springStartArt from "../../assets/scenes/shanghao-room/festivals/spring-start.webp";
import summerSolsticeArt from "../../assets/scenes/shanghao-room/festivals/summer-solstice.webp";
import autumnStartArt from "../../assets/scenes/shanghao-room/festivals/autumn-start.webp";
import majorSnowArt from "../../assets/scenes/shanghao-room/festivals/major-snow-coat-rack.webp";
import eidAdhaArt from "../../assets/scenes/shanghao-room/festivals/eid-adha.webp";
import eidFitrArt from "../../assets/scenes/shanghao-room/festivals/eid-fitr.webp";
import easterArt from "../../assets/scenes/shanghao-room/festivals/easter.webp";
import thanksgivingTableArt from "../../assets/scenes/shanghao-room/festivals/thanksgiving-side-table.webp";
import christmasArt from "../../assets/scenes/shanghao-room/festivals/christmas.webp";
import nationalFlagArt from "../../assets/scenes/shanghao-room/festivals/national.webp";
import halloweenCandleArt from "../../assets/scenes/shanghao-room/festivals/halloween-desk-candle.webp";
import halloweenCandyArt from "../../assets/scenes/shanghao-room/festivals/halloween-candy-bowl.webp";
import halloweenGhostShadow from "../../assets/scenes/shanghao-room/festivals/halloween-ghost-shadow.webp";
import harvestArt from "../../assets/scenes/shanghao-room/festivals/harvest.webp";
import jadeRabbitArt from "../../assets/scenes/shanghao-room/festivals/jade-rabbit.webp";
import halloweenArt from "../../assets/scenes/shanghao-room/festivals/halloween.webp";
import halloweenDoorArt from "../../assets/scenes/shanghao-room/festivals/halloween-door.webp";
import halloweenRightArt from "../../assets/scenes/shanghao-room/festivals/halloween-right.webp";
import mooncakePlateArt from "../../assets/scenes/shanghao-room/festivals/mooncake-plate.webp";
import midAutumnArt from "../../assets/scenes/shanghao-room/festivals/mid-autumn-box-v2.webp";
import fireworksArt from "../../assets/scenes/shanghao-room/festivals/fireworks.webp";
import waterBowlArt from "../../assets/scenes/shanghao-room/festivals/water-splashing-prop.webp";
import yiBasketArt from "../../assets/scenes/shanghao-room/festivals/torch-festival-prop.webp";
import yiTorchesArt from "../../assets/scenes/shanghao-room/festivals/torch-festival-window.webp";
import zhuangRiceArt from "../../assets/scenes/shanghao-room/festivals/sanyuesan-prop.webp";
import zhuangBallsArt from "../../assets/scenes/shanghao-room/festivals/sanyuesan-window.webp";
import tibetanYogurtArt from "../../assets/scenes/shanghao-room/festivals/shonton-prop.webp";
import shontonRaceArt from "../../assets/scenes/shanghao-room/festivals/shonton-window.webp";
import milkTeaArt from "../../assets/scenes/shanghao-room/festivals/naadam-prop.webp";
import miaoSilverArt from "../../assets/scenes/shanghao-room/festivals/miao-new-year-prop.webp";
import miaoVillageArt from "../../assets/scenes/shanghao-room/festivals/miao-new-year-window.webp";
import springLanterns from "../../assets/scenes/shanghao-room/festivals/spring-lantern-round.webp";
import qingmingKite from "../../assets/scenes/shanghao-room/festivals/qingming-window-kite.webp";
import sillFrost from "../../assets/scenes/shanghao-room/festivals/major-snow-window-frost.webp";

export const regionalFestivalArt = {
  "water-bowl": waterBowlArt,
  "yi-basket": yiBasketArt,
  "yi-torches": yiTorchesArt,
  "zhuang-rice": zhuangRiceArt,
  "zhuang-balls": zhuangBallsArt,
  "tibetan-yogurt": tibetanYogurtArt,
  "shonton-race": shontonRaceArt,
  "milk-tea": milkTeaArt,
  "miao-silver": miaoSilverArt,
  "miao-village": miaoVillageArt,
};

export const festivalArt = {
  ...regionalFestivalArt,
  "new-year": newYearArt,
  "laba-pot": labaPot,
  "laba-bowl": labaBowl,
  "orange-bowl": orangeBowl,
  "little-new-year": littleNewYearBroom,
  lantern: lanternArt,
  "tree-planting": treePlantingArt,
  qingming: qingmingArt,
  labor: laborArt,
  youth: youthArt,
  children: childrenArt,
  "dragon-head": dragonHeadArt,
  "dragon-boat": dragonBoatArt,
  qixi: qixiArt,
  zhongyuan: zhongyuanArt,
  teachers: teachersArt,
  "winter-solstice": winterSolsticeArt,
  "spring-start": springStartArt,
  "summer-solstice": summerSolsticeArt,
  "autumn-start": autumnStartArt,
  "major-snow": majorSnowArt,
  "eid-adha": eidAdhaArt,
  "eid-fitr": eidFitrArt,
  easter: easterArt,
  thanksgiving: thanksgivingTableArt,
  national: nationalFlagArt,
  "halloween-candle": halloweenCandleArt,
  "halloween-candy": halloweenCandyArt,
  "halloween-ghost": halloweenGhostShadow,
  christmas: christmasArt,
  harvest: harvestArt,
  "jade-rabbit": jadeRabbitArt,
  halloween: halloweenArt,
  "halloween-door": halloweenDoorArt,
  "halloween-right": halloweenRightArt,
  "mooncake-plate": mooncakePlateArt,
  "mid-autumn": midAutumnArt,
  fireworks: fireworksArt,
  "spring-lanterns": springLanterns,
  "qingming-kite": qingmingKite,
  "sill-frost": sillFrost,
};

type Prop = readonly [
  asset: keyof typeof festivalArt,
  location: "shelf" | "floor" | "wall" | "window" | "desk",
  x: number,
  base: number,
  width: number,
  light?: "warm",
];

// Percentages measured from the opaque base of each sprite: bottom padding,
// center of the grounding area, and width of that area.
export const festivalPropFootprint: Partial<
  Record<keyof typeof festivalArt, readonly [inset: number, center: number, width: number]>
> = {
  "autumn-start": [6.6, 47, 58],
  children: [8, 65, 44],
  christmas: [0, 51, 66],
  "dragon-boat": [9.7, 48, 43],
  easter: [14.6, 50, 50],
  "eid-adha": [17, 48, 56],
  "eid-fitr": [13.5, 49, 58],
  halloween: [9.7, 52, 56],
  "halloween-candle": [1, 50, 71],
  "halloween-candy": [2.8, 49, 51],
  "halloween-door": [12.5, 49, 67],
  "halloween-right": [6.6, 48, 51],
  harvest: [0, 46, 40],
  "laba-pot": [0.5, 49, 59],
  "laba-bowl": [0.9, 50, 44],
  "orange-bowl": [0.7, 50, 45],
  labor: [13.5, 77, 41],
  lantern: [10.4, 56, 60],
  "little-new-year": [0.4, 55, 63],
  "major-snow": [5.56, 17, 17],
  "mid-autumn": [2.4, 50, 87],
  "miao-silver": [3.1, 50, 83],
  "milk-tea": [3.4, 70, 43],
  "mooncake-plate": [14.6, 49, 52],
  national: [14.24, 26, 30],
  "new-year": [0.8, 13, 23],
  qingming: [10.1, 46, 66],
  "sill-frost": [3.3, 50, 97],
  "spring-start": [4.9, 51, 26],
  "summer-solstice": [6.2, 45, 38],
  teachers: [12.8, 51, 64],
  thanksgiving: [0.88, 87, 25],
  "tibetan-yogurt": [4.2, 54, 84],
  "tree-planting": [12.8, 52, 70],
  "water-bowl": [2.9, 50, 52],
  "winter-solstice": [20.1, 44, 43],
  "yi-basket": [3.2, 50, 71],
  youth: [14.58, 15, 16],
  zhongyuan: [18.4, 50, 42],
  "zhuang-balls": [2.5, 53, 68],
  "zhuang-rice": [2.91, 50, 63],
};

// Raised and separated feet share the floor plane in perspective. Each tuple
// gives its height above the primary contact, horizontal center, and width.
export const festivalFloorContacts: Partial<
  Record<
    keyof typeof festivalArt,
    readonly (readonly [rise: number, center: number, width: number])[]
  >
> = {
  children: [[7.5, 32, 54]],
  harvest: [
    [5.5, 20, 27],
    [9.5, 76, 37],
  ],
  labor: [[5.7, 27, 57]],
  "major-snow": [[0, 83, 17]],
  "new-year": [[0.3, 86, 23]],
  thanksgiving: [[0.3, 11, 25]],
  youth: [[0, 82, 16]],
};

const cabinetLeft = 32;
const cabinetTop = 38;
const leftWallX = 7.2;
const leftWallBase = 47;
const deskTop = 69.8;
const windowSill = 67;

export const festivalProps: Record<RoomFestival, readonly Prop[]> = {
  "new-year": [["new-year", "floor", 9.2, 47.4, 8.9]],
  laba: [
    ["laba-pot", "shelf", cabinetLeft, cabinetTop, 28],
    ["laba-bowl", "desk", 22, deskTop, 11.5],
  ],
  "little-new-year": [["little-new-year", "floor", 95, 36, 3.1]],
  "spring-festival": [
    ["spring-lanterns", "wall", 50, 0, 100, "warm"],
    ["orange-bowl", "desk", 22, deskTop, 11.5],
  ],
  lantern: [["lantern", "shelf", cabinetLeft, cabinetTop, 31, "warm"]],
  "tree-planting": [["tree-planting", "floor", leftWallX, leftWallBase, 7.3]],
  qingming: [["qingming", "shelf", cabinetLeft, cabinetTop, 31]],
  labor: [["labor", "floor", 18.4, 87.5, 6.6]],
  youth: [["youth", "floor", 8.5, 51, 9.8]],
  children: [["children", "floor", 8.2, 51, 7.6]],
  "dragon-head": [],
  "dragon-boat": [["dragon-boat", "window", 64, windowSill, 12.4, "warm"]],
  qixi: [],
  zhongyuan: [["zhongyuan", "floor", leftWallX, leftWallBase, 5.9, "warm"]],
  teachers: [["teachers", "shelf", cabinetLeft, cabinetTop, 31]],
  "mid-autumn": [
    ["mid-autumn", "shelf", cabinetLeft, cabinetTop + 0.7, 34],
    ["mooncake-plate", "desk", 23, deskTop, 16.5],
  ],
  national: [["national", "shelf", cabinetLeft, cabinetTop, 37]],
  "winter-solstice": [["winter-solstice", "desk", 23, deskTop, 17]],
  "spring-start": [["spring-start", "window", 61, windowSill, 11]],
  "summer-solstice": [["summer-solstice", "desk", 23, deskTop, 16.5]],
  "autumn-start": [["autumn-start", "shelf", cabinetLeft, cabinetTop, 34]],
  "major-snow": [
    ["major-snow", "floor", 9, 53, 13.2],
    ["sill-frost", "window", 48, windowSill + 0.6, 57],
  ],
  "eid-adha": [["eid-adha", "shelf", cabinetLeft, cabinetTop, 34]],
  "eid-fitr": [["eid-fitr", "shelf", cabinetLeft, cabinetTop, 32]],
  harvest: [["harvest", "floor", 8.8, 52, 8]],
  easter: [
    ["easter", "floor", leftWallX, leftWallBase, 4.7],
    ["easter", "shelf", cabinetLeft, cabinetTop, 19],
  ],
  halloween: [
    ["halloween-ghost", "wall", 64, 25.5, 14],
    ["halloween", "floor", 10.4, 53.5, 6.8, "warm"],
    ["halloween-door", "floor", 15.8, 87.5, 4.8, "warm"],
    ["halloween-right", "shelf", cabinetLeft, cabinetTop, 28, "warm"],
    ["halloween-candle", "desk", 22, deskTop, 10, "warm"],
    ["halloween-candy", "desk", 83, deskTop, 14],
  ],
  thanksgiving: [["thanksgiving", "floor", 11.5, 53, 10.4]],
  christmas: [["christmas", "floor", 9.3, 48, 9.3, "warm"]],
  "water-splashing": [["water-bowl", "window", 64, windowSill, 12]],
  "torch-festival": [["yi-basket", "shelf", cabinetLeft, cabinetTop, 27]],
  sanyuesan: [
    ["zhuang-rice", "shelf", cabinetLeft, cabinetTop, 24],
    ["zhuang-balls", "window", 64, windowSill, 11.5],
  ],
  shonton: [["tibetan-yogurt", "desk", 23, deskTop, 17]],
  naadam: [["milk-tea", "shelf", cabinetLeft, cabinetTop, 32]],
  "miao-new-year": [["miao-silver", "shelf", cabinetLeft, cabinetTop, 29]],
};
