import assert from "node:assert/strict";
import test from "node:test";
import { StreamingVoiceResampler } from "../src/renderer/src/features/audio/StreamingVoiceResampler";

const tone = (frequency: number, rate: number, length: number) =>
  Float32Array.from({ length }, (_, index) => Math.sin((2 * Math.PI * frequency * index) / rate));
const rms = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);

test("relay resampling preserves voice frequencies while rejecting aliased high frequencies", () => {
  const convert = (frequency: number, rate = 48_000) => {
    const resampler = new StreamingVoiceResampler(16_000);
    return resampler.process(tone(frequency, rate, rate), rate).slice(64);
  };
  const speech = rms(convert(3_000));
  const alias = rms(convert(12_000));
  assert.ok(speech > 0.69 && speech < 0.72, `speech RMS ${speech}`);
  assert.ok(alias < 0.005, `out-of-band RMS ${alias}`);
  assert.ok(rms(convert(12_000, 192_000)) < 0.005, "high-rate capture must reject aliases too");
});

test("chunk boundaries retain filter history and fractional sample count", () => {
  const input = tone(3000, 44_100, 44_100);
  const continuous = new StreamingVoiceResampler(16_000).process(input, 44_100);
  const resampler = new StreamingVoiceResampler(16_000);
  const chunks: number[] = [];
  for (let offset = 0; offset < input.length; offset += 1024)
    chunks.push(...resampler.process(input.slice(offset, offset + 1024), 44_100));
  assert.equal(chunks.length, 16_000);
  assert.deepEqual(chunks, [...continuous]);
});

test("low-rate devices keep the right playback speed across capture blocks", () => {
  const rate = 8000;
  const input = tone(1000, rate, rate);
  const resampler = new StreamingVoiceResampler(16_000);
  const output = [
    ...resampler.process(input.slice(0, 3001), rate),
    ...resampler.process(input.slice(3001), rate),
  ];
  assert.equal(output.length, 16_000);
  assert.ok(rms(Float32Array.from(output.slice(32))) > 0.6);
});
