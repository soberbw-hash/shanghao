/* global AudioWorkletProcessor, registerProcessor */
class AssistantDictationProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(4096);
    this.length = 0;
    this.port.onmessage = () => {
      if (this.length) {
        const tail = this.samples.slice(0, this.length);
        this.port.postMessage(tail, [tail.buffer]);
      }
      this.port.postMessage(null);
      this.stopped = true;
    };
  }

  process(inputs) {
    if (this.stopped) return false;
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let offset = 0; offset < input.length;) {
      const count = Math.min(input.length - offset, this.samples.length - this.length);
      this.samples.set(input.subarray(offset, offset + count), this.length);
      this.length += count;
      offset += count;
      if (this.length === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Float32Array(4096);
        this.length = 0;
      }
    }
    return true;
  }
}

registerProcessor("assistant-dictation-processor", AssistantDictationProcessor);
