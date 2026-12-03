import assert from "node:assert/strict";
import test from "node:test";
import { tuneOpusSdp } from "../../../packages/webrtc/src/createPeer";

test("Opus negotiates full-band audio without removing FEC or the voice bitrate limit", () => {
  const input =
    "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;maxplaybackrate=32000;custom=1\r\n";
  const output = tuneOpusSdp(input)!;
  assert.match(output, /maxplaybackrate=48000/);
  assert.match(output, /sprop-maxcapturerate=48000/);
  assert.match(output, /maxaveragebitrate=24000/);
  assert.match(output, /useinbandfec=1/);
  assert.match(output, /custom=1/);
  assert.doesNotMatch(output, /maxplaybackrate=32000/);
  assert.equal(tuneOpusSdp(output), output);
});
