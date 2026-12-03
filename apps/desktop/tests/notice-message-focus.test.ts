import assert from "node:assert/strict";
import test from "node:test";
import { centerNoticeInList } from "../src/renderer/src/features/chat/useNoticeMessageFocus";

test("notification focus scrolls only the message list", () => {
  const list = { scrollTop: 100, getBoundingClientRect: () => ({ top: 200, height: 400 }) };
  const row = { getBoundingClientRect: () => ({ top: 650, height: 50 }) };
  centerNoticeInList(list as HTMLElement, row as HTMLElement);
  assert.equal(list.scrollTop, 375);
});
