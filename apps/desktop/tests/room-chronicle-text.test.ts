import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanChronicleSpeech,
  MAX_CHRONICLE_STORY_LENGTH,
  readChronicleStories,
} from "../../../packages/signaling/src/room-chronicle-text";

test("metadata and pure hesitation are skipped, short answers and game words survive", () => {
  assert.equal(cleanChronicleSpeech("🎼 <|BGM|> <|Speech|> 嗯，呃。"), "");
  assert.equal(cleanChronicleSpeech("<|zh|> 先拿小龙 🎼 😊"), "先拿小龙");
  assert.equal(cleanChronicleSpeech("可以。"), "可以。");
  assert.equal(cleanChronicleSpeech("对，开团！"), "对，开团！");
  assert.equal(cleanChronicleSpeech("I'm coming"), "I'm coming");
});

test("a short grounded story survives while unsupported quotes, invalid anchors and walls of text are discarded", () => {
  const evidence = [
    { at: 1000, text: "周六再开黑吧" },
    { at: 25000, text: "先做视野。" },
  ];
  const read = (stories: unknown[]) => readChronicleStories(JSON.stringify({ stories }), evidence);
  assert.deepEqual(
    read([
      { text: "乙说“先做视野”。", sourceIds: [2] },
      { text: "甲说“先做视野”。", sourceIds: [1] },
      { text: "丢弃不存在的编号。", sourceIds: [2, 99] },
    ]),
    [{ at: 25000, text: "乙说“先做视野”。" }],
  );
  assert.deepEqual(
    read([
      { text: "没有依据", sourceIds: [] },
      { text: "字".repeat(MAX_CHRONICLE_STORY_LENGTH + 1), sourceIds: [1] },
      { text: "甲提议周六再开黑。", sourceIds: [1] },
    ]),
    [{ at: 1000, text: "甲提议周六再开黑。" }],
  );
  assert.deepEqual(readChronicleStories('{"text":"甲提议周六再开黑。"}', evidence), [
    { at: 1000, text: "甲提议周六再开黑。" },
  ]);
  assert.throws(
    () => readChronicleStories('{"unexpected":true}', evidence),
    /chronicle_invalid_summary/,
  );
});

test("one story can keep the context, reply and decision from separate minutes", () => {
  const evidence = [
    { at: 1000, text: "我想试试那个新版本，不过安装包是不是很大，会不会耽误晚上开黑？" },
    { at: 61_000, text: "得下九十多 GB。要是带宽不够，先玩原来的版本也行。" },
    { at: 121_000, text: "那等晚上网络空出来再试吧，今天先玩原来的。" },
  ];
  const text =
    "甲本来想试新版本，又担心安装包太大，影响晚上一起玩。" +
    "乙说安装包有九十多 GB，提出带宽紧张时可以先用原来的版本，也能继续原来的安排。" +
    "甲接受了这个办法，决定今天先用原版，等晚上网络空出来再试新版本。";
  const content = JSON.stringify({ stories: [{ text, sourceIds: [1, 2, 3] }] });
  assert.deepEqual(readChronicleStories(content, evidence), [{ at: 1000, text }]);
});
