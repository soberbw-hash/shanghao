import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  almanacStarSigns,
  getPersonalAlmanacLifeNumber,
  getPersonalAlmanacStarSign,
  parsePersonalAlmanacProfile,
} from "@private-voice/shared";
import { AccountHttpController } from "../../../packages/signaling/src/account-http-controller";
import {
  AccountServerError,
  type AccountBackend,
} from "../../../packages/signaling/src/account-service";
import { PersonalAlmanacStore } from "../../../packages/signaling/src/personal-almanac-store";
import { personalAlmanacLine } from "../../../packages/signaling/src/room-chronicle-almanac";
import { getDailyReading, loadDailySky } from "../src/renderer/src/features/account/dailyAstrology";

test("the personal reading follows the Beijing day's sky and changes with the selected sign", async () => {
  const sky = await loadDailySky("2026-12-01");
  // JPL Horizons, geocentric apparent longitudes at 04:00 UTC: Sun 248.96°, Moon 157.84°.
  assert.deepEqual(sky, { date: "2026-12-01", sun: "射手座", moon: "处女座", moonDegree: 7 });
  const cancer = getDailyReading(sky, "巨蟹座");
  assert.notEqual(cancer, getDailyReading(sky, "白羊座"));
  assert.notEqual(cancer, getDailyReading(sky, undefined));
  assert.notEqual(cancer, getDailyReading(await loadDailySky("2026-12-02"), "巨蟹座"));
  assert.doesNotMatch(cancer, /报点|开黑|^[宜忌]/);
});

test("birth details are optional and invalid days are rejected", () => {
  const birth = parsePersonalAlmanacProfile({ birthday: "02-29" }, 2026);
  assert.equal(getPersonalAlmanacStarSign(birth), "双鱼座");
  assert.equal(getPersonalAlmanacStarSign({ ...birth, starSign: "巨蟹座" }), "双鱼座");
  assert.equal(getPersonalAlmanacStarSign({ starSign: "巨蟹座" }), undefined);
  assert.equal(getPersonalAlmanacStarSign({ birthday: "02-29", birthYear: 2001 }), undefined);
  assert.equal(getPersonalAlmanacStarSign({ birthday: "12-22" }), "摩羯座");
  assert.equal(getPersonalAlmanacStarSign({ birthday: "01-20" }), "水瓶座");
  assert.equal(getPersonalAlmanacLifeNumber({ birthYear: 2000, birthday: "02-29" }), 6);
  assert.throws(() => parsePersonalAlmanacProfile({ birthYear: 2001, birthday: "02-29" }, 2026));
  assert.throws(() => parsePersonalAlmanacProfile({ birthday: "04-31", tone: "easy" }, 2026));
  assert.throws(() => parsePersonalAlmanacProfile({ birthYear: 3000 }, 2026));
  assert.throws(() => parsePersonalAlmanacProfile({ tone: "constructor" }, 2026));
  assert.match(personalAlmanacLine({ tone: "game" }, 0, ["英雄联盟"]), /龙/);
  assert.doesNotMatch(personalAlmanacLine({ tone: "game" }, 0, ["其他游戏"]), /龙/);
});

test("daily horoscopes vary across a month for all signs", async () => {
  const skies = await Promise.all(
    Array.from({ length: 30 }, (_, i) => loadDailySky(`2026-12-${String(i + 1).padStart(2, "0")}`)),
  );
  for (const sign of almanacStarSigns) {
    const month = skies.map((sky) => getDailyReading(sky, sign));
    assert.ok(new Set(month).size >= 20, `${sign} should have at least 20 distinct readings`);
    assert.ok(month.slice(1).every((line, i) => line !== month[i]));
  }
});

test("daily sign survives concurrent devices, restart, profile edits and the Shanghai day rolls over", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "shanghao-personal-sign-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new PersonalAlmanacStore(root);
  const day = Date.parse("2026-12-01T23:59:59+08:00");
  let generated = 0;
  assert.equal((await store.access("sober", { kind: "read" }, day)).needsIntro, true);
  await store.access("sober", { kind: "save", profile: { birthday: "03-04", tone: "sharp" } }, day);
  const generate = (title: string) => ({
    kind: "draw" as const,
    line: async () => `${title} ${++generated}`,
  });
  const [first, second] = await Promise.all([
    store.access("sober", generate("room 1"), day),
    store.access("sober", generate("room 2"), day),
  ]);
  assert.deepEqual(first, second);
  assert.equal(generated, 1);
  assert.equal(first.sign?.date, "2026-12-01");
  const restarted = new PersonalAlmanacStore(root);
  assert.deepEqual(await restarted.access("sober", generate("new computer"), day), first);
  assert.equal((await restarted.access("another", { kind: "read" }, day)).sign, undefined);
  const edited = await restarted.access("sober", { kind: "save", profile: { tone: "game" } }, day);
  assert.deepEqual(edited.sign, first.sign);
  const tomorrow = await restarted.access("sober", generate("room 1"), day + 1_000);
  assert.equal(tomorrow.sign?.date, "2026-12-02");
  assert.notEqual(tomorrow.sign?.line, first.sign?.line);
  await restarted.access("sober", { kind: "clear" }, day + 1_000);
  const cleared = await new PersonalAlmanacStore(root).access(
    "sober",
    { kind: "read" },
    day + 1_000,
  );
  assert.equal(cleared.profile.birthYear, undefined);
  assert.equal(cleared.profile.tone, undefined);
  assert.equal(cleared.sign, undefined);
  assert.equal(cleared.needsIntro, false);
});

test("account HTTP only reads and writes the bearer owner's almanac", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "shanghao-personal-sign-http-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const account = {
    configured: true,
    verifyAccessToken: async (token: string) => {
      if (token !== "alice" && token !== "bob")
        throw new AccountServerError("account_session_expired");
      return { userId: token, displayName: token, username: token };
    },
  } as AccountBackend;
  const controller = new AccountHttpController(account, undefined, undefined, {
    store: new PersonalAlmanacStore(root),
    line: async (userId) => `宜和${userId}打个招呼。`,
  });
  const server = createServer((request, response) => void controller.handle(request, response));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api/account/almanac`;
  const request = (method: string, token?: string, data?: unknown) =>
    fetch(url, {
      method,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  assert.equal((await request("GET")).status, 401);
  assert.equal((await request("PUT", "alice", { profile: { birthday: "04-31" } })).status, 400);
  const saved = await request("PUT", "alice", { userId: "bob", profile: { birthday: "03-04" } });
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get("cache-control"), "no-store");
  assert.equal((await saved.json()).profile.birthday, "03-04");
  assert.deepEqual((await (await request("GET", "bob")).json()).profile, {});
  const draw = await (await request("POST", "alice", { userId: "bob", date: "1900-01-01" })).json();
  assert.equal(draw.sign.line, "宜和alice打个招呼。");
  assert.notEqual(draw.sign.date, "1900-01-01");
  assert.equal((await (await request("DELETE", "alice")).json()).sign, undefined);
});
