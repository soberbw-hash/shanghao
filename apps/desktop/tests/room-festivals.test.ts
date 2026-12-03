import assert from "node:assert/strict";
import test from "node:test";
import {
  getRoomFestival,
  roomFestivalDate,
  roomFestivalDays,
  roomFestivalNames,
  roomFestivalPreviewInstant,
} from "../src/renderer/src/features/voice-scene/roomFestivals";

const festivalAt = (iso: string) => getRoomFestival(Date.parse(iso));

test("published dates, western holidays, and shifted lunar dates are resolved offline", () => {
  const days = new Map(roomFestivalDays(2027));
  assert.equal(Object.keys(roomFestivalNames).length, 35);
  assert.equal(days.get("spring-festival"), 206);
  assert.equal(days.get("dragon-boat"), 609);
  assert.equal(days.get("mid-autumn"), 915);
  assert.equal(days.get("qingming"), 405);
  assert.equal(days.get("harvest"), 923);
  assert.equal(days.get("easter"), 328);
  assert.equal(days.get("thanksgiving"), 1125);
  assert.equal(new Map(roomFestivalDays(2025)).get("mid-autumn"), 1006);
  assert.equal(new Map(roomFestivalDays(2025)).get("dragon-boat"), 531);
  assert.equal(new Map(roomFestivalDays(2026)).get("eid-fitr"), 321);
  assert.equal(new Map(roomFestivalDays(2026)).get("eid-adha"), 527);
  assert.equal(days.has("eid-fitr"), false, "2027 stays off until a date is confirmed");
});

test("regional scenes follow public dates, lunar dates and announced regional schedules", () => {
  const dates = new Map(roomFestivalDays(2026));
  assert.equal(dates.get("water-splashing"), 413);
  assert.equal(dates.get("sanyuesan"), 419);
  assert.equal(dates.get("torch-festival"), 806);
  assert.equal(dates.get("naadam"), 718);
  assert.equal(dates.get("shonton"), 812);
  assert.equal(dates.get("miao-new-year"), 1115);
  const next = new Map(roomFestivalDays(2027));
  assert.equal(next.get("sanyuesan"), 409);
  assert.equal(next.get("torch-festival"), 727);
  for (const festival of ["naadam", "shonton", "miao-new-year"] as const) {
    assert.equal(next.has(festival), false);
  }

  assert.equal(festivalAt("2026-04-12T15:59:59Z"), undefined);
  assert.equal(festivalAt("2026-04-12T16:00:00Z"), "water-splashing");
  assert.equal(festivalAt("2026-04-15T15:59:59Z"), "water-splashing");
  assert.equal(festivalAt("2026-04-15T16:00:00Z"), undefined);
  for (const [first, last, festival] of [
    [718, 720, "naadam"],
    [812, 815, "shonton"],
    [1115, 1115, "miao-new-year"],
  ] as const) {
    assert.equal(
      getRoomFestival(roomFestivalPreviewInstant(roomFestivalDate(2026, first), "day")),
      festival,
    );
    const end = roomFestivalPreviewInstant(roomFestivalDate(2026, last), "night");
    assert.equal(getRoomFestival(end), festival);
    assert.notEqual(getRoomFestival(end + 4 * 3_600_000), festival);
  }
});

test("preview time follows the same civil calendar and night-only rules as the room", () => {
  assert.equal(
    new Date(roomFestivalPreviewInstant("2026-08-06", "night")).toISOString(),
    "2026-08-06T12:00:00.000Z",
  );
  assert.equal(getRoomFestival(roomFestivalPreviewInstant("2026-08-19", "day")), undefined);
  assert.equal(getRoomFestival(roomFestivalPreviewInstant("2026-08-19", "night")), "qixi");
});

test("decorations switch on Beijing dates, respect collision precedence and clear after the display window", () => {
  assert.equal(festivalAt("2026-12-30T15:59:59Z"), undefined);
  assert.equal(festivalAt("2026-12-30T16:00:00Z"), "new-year");
  assert.equal(festivalAt("2027-02-05T10:00:00Z"), "spring-festival");
  assert.equal(festivalAt("2025-10-06T11:00:00Z"), "mid-autumn");
  assert.equal(festivalAt("2027-08-08T09:59:00Z"), "autumn-start");
  assert.equal(festivalAt("2027-08-08T10:00:00Z"), "qixi");
  assert.equal(festivalAt("2026-12-08T11:00:00Z"), undefined);
  assert.equal(festivalAt("2026-12-22T10:00:00Z"), "winter-solstice");
});
