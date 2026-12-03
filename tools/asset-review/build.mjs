import { createRequire } from "node:module";
import { readFile, readdir, mkdir, copyFile, writeFile, stat, cp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const renderer = path.join(root, "apps/desktop/src/renderer/src");
const assetsRoot = path.join(renderer, "assets");
const bundled = process.argv.includes("--bundle");
const output = bundled
  ? path.join(root, "apps/desktop/resources/asset-studio")
  : path.join(os.homedir(), "Desktop", "上号素材审核");
const distAssets = path.join(root, "apps/desktop/dist/assets");
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sharedAssets = new Map();
if (bundled) {
  for (const file of await readdir(distAssets)) {
    if (/\.(png|jpe?g|webp|gif|svg|ico)$/i.test(file))
      sharedAssets.set(digest(await readFile(path.join(distAssets, file))), file);
  }
}
const req = createRequire(path.join(root, "apps/desktop/package.json"));
const esbuild = createRequire(req.resolve("tsup"))("esbuild");
const version = JSON.parse(
  await readFile(path.join(root, "apps/desktop/package.json"), "utf8"),
).version;
const existing = await readFile(path.join(output, "manifest.json"), "utf8").catch(() => undefined);
if (await stat(path.join(output, "index.html")).catch(() => undefined)) {
  if (!existing || JSON.parse(existing).kind !== "shanghao-asset-review")
    throw new Error("Review folder contains an unrelated index.html; refusing to overwrite.");
}
await mkdir(path.join(output, "assets"), { recursive: true });
const files = execFileSync(
  "git",
  [
    "-C",
    root,
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    "apps/desktop/src/renderer/src/assets",
  ],
  { encoding: "utf8" },
)
  .split("\0")
  .filter((file) => /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(file));
const sourceFiles = [];
async function collect(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory() && item.name !== "assets") await collect(file);
    else if (/\.(tsx?|css)$/.test(item.name)) sourceFiles.push(await readFile(file, "utf8"));
  }
}
await collect(renderer);
const source = sourceFiles.join("\n");
const games = JSON.parse(
  await readFile(path.join(assetsRoot, "games/monitor-artwork/catalog.json"), "utf8"),
);
const monitorNames = new Map(games.map(({ id, name }) => [id, name]));
monitorNames.set("unknown", "未知游戏");
const labels = {
  "idle.png": "AI 搭子 · 待机原图",
  "greeting.png": "AI 搭子 · 欢迎原图",
  "thinking.png": "AI 搭子 · 思考原图",
  "gaming.png": "AI 搭子 · 游戏原图",
  "reference-room.png": "AI 搭子 · 房间布局参考备份",
  "clock.png": "时钟表盘原图",
  "calendar-blank-v2.png": "当前空白日历",
  "almanac-paper-slip.webp": "今日黄历 · 宣纸签底图",
  "almanac-sealed-back.webp": "今日黄历 · 云月封签",
  "calendar.png": "旧日历原图",
  "window-frame-v2.png": "当前窗框",
  "window.png": "旧窗户",
  "door.png": "离开区的门",
  "restroom-toilet-v1.webp": "角色动作 · 厕所小马桶",
  "restroom-tissue-v1.webp": "角色动作 · 厕所纸巾",
  "workstation.png": "当前桌面与显示器",
  "environment-neutral.webp": "当前房间底图",
  "environment-v3-extended.png": "旧版带固定光照的房间底图",
  "rabbit-lamp.webp": "兔子灯",
  "accent-cabinet-candle.webp": "回忆柜 · 暖色杯灯",
  "accent-floor-lamp.webp": "旧版落地灯",
  "corner-plant.webp": "墙边盆栽",
  "environment-v2.png": "旧房间底图",
  "curtain-ceiling-v2.png": "淡蓝窗帘 · 收拢",
  "curtain-drawn-v1.webp": "淡蓝窗帘 · 展开",
  "curtain-drawn-arc.webp": "淡蓝窗帘 · 弧形下摆",
  "foreground-leaves-v2.png": "当前前景叶子",
  "weather-day.png": "窗外晴天",
  "weather-dusk.webp": "窗外黄昏",
  "weather-morning.webp": "窗外晨曦",
  "weather-cloudy-v2.webp": "窗外阴天 · 粉紫云光",
  "weather-rain-v2.webp": "窗外雨夜 · 旧版固定满月",
  "weather-rain-night-sky.webp": "窗外雨夜 · 乌云夜景",
  "weather-snow.png": "窗外下雪",
  "weather-night.png": "月面纹理 · 原始场景",
  "weather-night-sky.webp": "窗外晴夜 · 月相底图",
  "weather-partly-cloudy.webp": "窗外多云 · 云隙蓝天",
  "weather-overcast.webp": "窗外阴天 · 柔光云层",
  "weather-fog.webp": "窗外薄雾 · 暖色街灯",
  "weather-light-rain-day.webp": "窗外小雨 · 白天",
  "weather-light-rain-night.webp": "窗外小雨 · 夜晚",
  "weather-heavy-rain-day.webp": "窗外大雨 · 白天",
  "weather-heavy-rain.webp": "窗外大雨 · 夜晚",
  "weather-thunderstorm-day.webp": "窗外雷雨 · 白天",
  "weather-thunderstorm.webp": "窗外雷雨 · 夜晚",
  "weather-snow-night.webp": "窗外下雪 · 夜晚",
  "cabinet.png": "房间收藏柜",
  "window-sky.png": "当前空闲屏保",
  "aquarium.png": "保留的水族箱屏保",
  "water-splashing-prop.webp": "西双版纳傣族泼水节 · 银水碗",
  "water-splashing-window.webp": "西双版纳傣族泼水节 · 窗前水珠",
  "torch-festival-prop.webp": "彝族火把节 · 编织小灯",
  "torch-festival-window.webp": "彝族火把节 · 远山火把",
  "halloween-desk-candle.webp": "万圣节 · 桌面蜡烛",
  "halloween-candy-bowl.webp": "万圣节 · 桌面南瓜糖果碗",
  "halloween-ghost-shadow.webp": "万圣节 · 幽灵墙影",
  "mid-autumn-box-v2.webp": "中秋 · 柜顶月饼礼盒",
  "thanksgiving-side-table.webp": "感恩节 · 靠墙餐桌",
  "festival-water-splashing-day.webp": "泼水节 · 傣寨河岸窗景",
  "sanyuesan-prop.webp": "广西壮族三月三 · 五色糯米饭",
  "sanyuesan-window.webp": "广西壮族三月三 · 绣球",
  "shonton-prop.webp": "拉萨雪顿节 · 两碗酸奶",
  "shonton-window.webp": "拉萨雪顿节 · 窗外赛马",
  "naadam-prop.webp": "内蒙古草原那达慕 · 奶茶壶",
  "naadam-window.webp": "内蒙古草原那达慕 · 锡林郭勒草原",
  "miao-new-year-prop.webp": "黔东南苗年 · 银饰",
  "miao-new-year-window.webp": "黔东南苗年 · 苗寨灯火",
  "little-new-year-broom.webp": "小年 · 靠墙的竹柄扫把",
  "spring-window-lanterns.webp": "春节 · 墙挂红灯笼",
  "spring-lantern-round.webp": "春节 · 圆形挂灯笼",
  "spring-orange-bowl.webp": "春节 · 桌上的橘子",
  "laba-pot-v2.webp": "腊八 · 柜顶砂锅",
  "laba-bowl.webp": "腊八 · 桌上的粥碗",
  "halloween-door.webp": "万圣节 · 门边摆件",
  "halloween-right.webp": "万圣节 · 右侧摆件",
  "mooncake-plate.webp": "中秋 · 月饼盘",
  "new-year-side-table.webp": "元旦 · 小圆桌与跨年翻牌",
  "qingming-window-kite.webp": "清明 · 踏青纸鸢",
  "major-snow-window-frost.webp": "大雪 · 窗台积雪",
  "festival-spring-day.webp": "节庆窗景 · 春日",
  "festival-spring-night.webp": "节庆窗景 · 春夜",
  "festival-summer-day.webp": "节庆窗景 · 夏日",
  "festival-summer-night.webp": "节庆窗景 · 夏夜",
  "festival-autumn-day.webp": "节庆窗景 · 秋日",
  "festival-autumn-night.webp": "节庆窗景 · 秋夜",
  "festival-winter-day.webp": "节庆窗景 · 冬日",
  "festival-winter-night.webp": "节庆窗景 · 冬夜",
  "festival-new-year-day.webp": "元旦 · 晨光里的跨年广场",
  "festival-spring-festival-day.webp": "春节 · 白天的迎春巷",
  "festival-spring-festival-night.webp": "春节 · 灯笼亮起的迎春巷",
  "festival-lantern-day.webp": "元宵节 · 白天的河畔灯会",
  "festival-national-night.webp": "国庆 · 城市红金灯火",
  "festival-midautumn-night.webp": "中秋 · 河畔月夜底图",
  "festival-lantern-night.webp": "元宵节 · 河畔灯会",
  "festival-halloween-night.webp": "万圣节 · 南瓜灯小路",
  "festival-halloween-day.webp": "万圣节 · 白天的南瓜灯小路",
  "festival-christmas-night.webp": "圣诞节 · 飘雪的街区",
  "national.webp": "国庆 · 柜面桌旗",
  "little-new-year.webp": "小年 · 旧版摆件原图",
};
const characterNames = {
  cat: "小猫",
  corgi: "柯基",
  duck: "小鸭",
  fox: "狐狸",
  panda: "熊猫",
  capybara: "水豚",
  penguin: "小企鹅",
  otter: "小海獭",
  owl: "小猫头鹰",
};
const characterAssetLabels = {
  "desk-activities": "吃饭与接电话动作帧",
  "meal-bowls": "桌面食碗",
  "restroom-poses": "侧身坐姿",
  "seat-transitions": "转身入座动作帧",
  "run-cycles-v2": "走路动作帧",
  "rear-v2": "坐姿背面",
};
function characterAssetLabel(relative) {
  const [, front] = /^avatars\/([a-z]+)-scene\.(?:webp|png)$/.exec(relative) ?? [];
  if (characterNames[front]) return `${characterNames[front]} · 房间正面`;
  if (relative === "avatars/seat-transitions/panda-sip.webp") return "熊猫 · 喝水动作帧";
  const [, folder, avatar] = /^avatars\/([^/]+)\/([a-z]+)[.-]/.exec(relative) ?? [];
  if (characterNames[avatar] && characterAssetLabels[folder])
    return `${characterNames[avatar]} · ${characterAssetLabels[folder]}`;
}
const assets = [];
files.push(
  "docs/branding/github-avatar.png",
  "apps/desktop/build/shanghao-icon-v4.ico",
  "tools/asset-review/assets/studio-icon.png",
  "tools/asset-review/assets/studio-icon.ico",
);
for (const file of files) {
  const absolute = path.join(root, file),
    branding =
      file === "docs/branding/github-avatar.png" ||
      file === "apps/desktop/build/shanghao-icon-v4.ico" ||
      file.startsWith("tools/asset-review/assets/studio-icon."),
    relative = branding
      ? `branding/${path.basename(file)}`
      : path.relative(assetsRoot, absolute).replaceAll("\\", "/");
  // The original flat account avatars remain available to existing profiles,
  // while the review library presents the current portrait collection.
  if (/^account-avatars\/\d{2}-[^/]+\.svg$/.test(relative)) continue;
  const sharedFile = sharedAssets.get(digest(await readFile(absolute)));
  const destination = path.join(output, "assets", relative);
  if (!sharedFile) {
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(absolute, destination);
  }
  const name = path.basename(file),
    monitorName = relative.startsWith("games/monitor-artwork/")
      ? monitorNames.get(path.parse(name).name)
      : undefined,
    referenced = source.includes(`/${name}`);
  const festival = relative.startsWith("scenes/shanghao-room/festivals/");
  const almanac = relative.startsWith("scenes/shanghao-room/almanac-");
  const category = branding
    ? "品牌图标"
    : festival
      ? "节日布置"
      : almanac
        ? "抽签黄历"
        : /^restroom-(toilet|tissue)-v1\.webp$/.test(name)
          ? "房间角色与动画"
          : relative.startsWith("scenes/")
            ? "房间与天气"
            : relative.startsWith("games/")
              ? "游戏原图"
              : relative.startsWith("account-avatars/")
                ? "账号头像"
                : relative.startsWith("avatars/")
                  ? "房间角色与动画"
                  : relative.startsWith("ai/")
                    ? "AI 助手"
                    : "其他图片";
  const oldGameScene =
    relative.startsWith("games/screens/") || /^games\/.*-scene\.webp$/.test(relative);
  assets.push({
    relative,
    url: sharedFile ? `../app.asar/dist/assets/${sharedFile}` : `./assets/${relative}`,
    ...(sharedFile ? { bundledFile: sharedFile } : {}),
    sourcePath: file,
    label:
      (file.startsWith("tools/asset-review/assets/studio-icon.")
        ? name.endsWith(".ico")
          ? "上号素材 Windows 图标 · 九档尺寸"
          : "上号素材 · 浅色图标"
        : branding
          ? name.endsWith(".ico")
            ? "上号 Windows 图标 · 九档尺寸"
            : "上号官方图标 · 原稿"
          : (labels[name] ?? characterAssetLabel(relative))) ||
      (monitorName ? `${monitorName} · 高清静态画面` : name),
    group: category,
    note: file.startsWith("tools/asset-review/assets/studio-icon.")
      ? "素材工具专用浅色图标；主软件官方图标保持原样。"
      : branding
        ? "用户提供的官方原稿，保持原样；支持复制和下载。"
        : monitorName
          ? "从 ImageGen 原图制作的 640 × 400 静态 WebP，用于房间显示器和游戏收藏页。"
          : oldGameScene
            ? "保留的上一版场景；当前新画面见游戏显示器。"
            : referenced
              ? "当前源码有引用；最终叠加效果见房间组件或游戏显示器。"
              : "当前 Renderer 未直接引用，保留图片供审核；不代表正在使用。",
  });
}
const audioRoot = path.join(root, "apps/desktop/resources/quick-messages");
const audioPacks = new Map();
for (const file of await readdir(audioRoot, { recursive: true, withFileTypes: true })) {
  if (!file.isFile() || path.extname(file.name).toLowerCase() !== ".aac") continue;
  const absolute = path.join(file.parentPath, file.name);
  const relative = path.relative(audioRoot, absolute).replaceAll("\\", "/");
  const group = path.posix.dirname(relative);
  const url =
    (bundled ? "../quick-messages/" : "./assets/audio/") +
    relative.split("/").map(encodeURIComponent).join("/");
  if (!bundled) {
    const destination = path.join(output, "assets/audio", relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(absolute, destination);
  }
  const items = audioPacks.get(group) ?? [];
  items.push({ title: path.basename(file.name, ".aac"), url });
  audioPacks.set(group, items);
}
const manifest = {
  kind: "shanghao-asset-review",
  version,
  generatedAt: new Date().toISOString(),
  sourceRoot: bundled ? "" : root,
  packaged: bundled,
  assets,
  games,
  audioPacks: [...audioPacks]
    .sort(([a], [b]) => a.localeCompare(b, "zh-CN"))
    .map(([directory, clips]) => ({
      name: directory === "." ? "其他音频" : directory.replaceAll("/", " · "),
      clips: clips.sort((a, b) => a.title.localeCompare(b.title, "zh-CN")),
    })),
};
await writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2));
const assetIndex = new Map(assets.map((asset, index) => [asset.relative, index]));
await esbuild.build({
  entryPoints: [path.join(root, "tools/asset-review/ReviewApp.tsx")],
  outfile: path.join(output, "app.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  jsx: "automatic",
  minify: true,
  nodePaths: [path.join(root, "apps/desktop/node_modules")],
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env": '{"DEV":false,"MODE":"production"}',
  },
  alias: {
    "@private-voice/shared": path.join(root, "packages/shared/src/index.ts"),
    "@private-voice/ui": path.join(root, "packages/ui/src/index.ts"),
  },
  plugins: [
    {
      name: "review-assets",
      setup(build) {
        build.onLoad({ filter: /\.(png|jpe?g|webp|gif|svg|ico)$/ }, (args) => {
          const relative = path.relative(assetsRoot, args.path).replaceAll("\\", "/");
          if (relative.startsWith("../")) throw new Error("Unexpected asset outside review source");
          const index = assetIndex.get(relative);
          return {
            contents:
              index === undefined
                ? `export default ${JSON.stringify(`./assets/${relative}`)}`
                : `export default window.reviewManifest.assets[${index}].url`,
            loader: "js",
          };
        });
        build.onLoad({ filter: /\.(css|wav|mp3|aac)$/ }, () => ({
          contents: 'export default "";',
          loader: "js",
        }));
      },
    },
  ],
});
const cssName = (await readdir(distAssets)).find((name) => /^styles-.*\.css$/.test(name));
if (!cssName)
  throw new Error(
    "Build the current renderer with corepack pnpm --dir apps/desktop build:renderer first.",
  );
let css = await readFile(path.join(distAssets, cssName), "utf8");
for (const match of css.matchAll(/url\(([^)]+)\)/g)) {
  const relative = match[1].replace(/["']/g, "");
  if (/^(?:data:|https?:|#)/.test(relative)) continue;
  const file = path.resolve(distAssets, relative);
  if (!file.startsWith(distAssets + path.sep))
    throw new Error("Unexpected stylesheet resource outside dist/assets");
  const target = path.join(output, "assets", relative);
  if (bundled) {
    css = css.replaceAll(match[0], `url("../../app.asar/dist/assets/${relative}")`);
    continue;
  }
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(file, target);
}
// The standalone review bundles component styles separately from Vite's renderer CSS.
for (const name of ["DeskAnimalActivity.css", "SceneWelcomeDoor.css", "WeatherRain.css"]) {
  css += `\n${await readFile(path.join(renderer, "components/room", name), "utf8")}`;
}
await writeFile(path.join(output, "assets/product.css"), css);
await copyFile(
  path.join(root, "tools/asset-review/review.css"),
  path.join(output, "assets/review.css"),
);
const payload = JSON.stringify(manifest).replaceAll("<", "\\u003c");
await writeFile(
  path.join(output, "index.html"),
  `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>上号素材</title><link rel="stylesheet" href="./assets/product.css"><link rel="stylesheet" href="./assets/review.css"></head><body><div id="root"></div><script>window.reviewManifest=${payload};</script><script src="./app.js"></script></body></html>`,
);
for (const name of ["desktop.cjs", "preload.cjs", "launch.cjs"])
  await copyFile(path.join(root, "tools/asset-review", name), path.join(output, name));
await writeFile(
  path.join(output, "package.json"),
  JSON.stringify({ name: "shanghao-asset-studio", version, main: "launch.cjs" }),
);
await copyFile(
  path.join(root, "tools/asset-review/assets/studio-icon.ico"),
  path.join(output, "studio.ico"),
);
// Keep an independent runtime beside the review snapshot so it survives source cleanup.
if (!bundled) {
  const electronRuntime =
    process.env.ELECTRON_OVERRIDE_DIST_PATH ??
    path.join(path.dirname(req.resolve("electron/package.json")), "dist");
  const runtimeVersion = (await readFile(path.join(electronRuntime, "version"), "utf8")).trim();
  const oldRuntime = path.join(output, "runtime");
  const oldVersion = await readFile(path.join(oldRuntime, "version"), "utf8").catch(() => "");
  const runtime =
    oldVersion.trim() === runtimeVersion
      ? oldRuntime
      : path.join(output, "runtime-" + runtimeVersion);
  if (
    (await readFile(path.join(runtime, "version"), "utf8").catch(() => "")).trim() !==
    runtimeVersion
  )
    await cp(electronRuntime, runtime, { recursive: true, force: false, errorOnExist: true });
  if (process.platform === "win32") {
    const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
    const shortcut = path.join(os.homedir(), "Desktop", "上号素材.lnk");
    const script = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${quote(shortcut)}); $s.TargetPath=${quote(path.join(runtime, "electron.exe"))}; $s.Arguments=${quote('"' + output + '"')}; $s.WorkingDirectory=${quote(output)}; $s.IconLocation=${quote(path.join(output, "assets/branding/studio-icon.ico"))}; $s.Description='查看、复制、下载上号素材并保存审核意见'; $s.Save()`;
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
  }
}
console.log(
  `Created ${assets.length} image previews and ${audioPacks.size} audio packs: ${path.join(output, "index.html")}`,
);
if (process.argv.includes("--serve")) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".ico": "image/x-icon",
    ".json": "application/json",
    ".woff2": "font/woff2",
    ".aac": "audio/aac",
  };
  createServer(async (request, response) => {
    try {
      if (!["GET", "HEAD"].includes(request.method)) {
        response.writeHead(405).end();
        return;
      }
      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const file = path.resolve(output, `.${pathname === "/" ? "/index.html" : pathname}`);
      if (!file.startsWith(output + path.sep)) {
        response.writeHead(403).end();
        return;
      }
      const bytes = await readFile(file);
      response.writeHead(200, {
        "content-type": types[path.extname(file)] || "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      response.end(request.method === "HEAD" ? undefined : bytes);
    } catch {
      response.writeHead(404).end();
    }
  }).listen(45741, "127.0.0.1", () => console.log("Review page: http://127.0.0.1:45741"));
}
