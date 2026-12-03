/** Stateful, band-limited mono conversion for the 16 kHz voice relay. */
export class StreamingVoiceResampler {
  private sourceRate = 0;
  private phase = 0;
  private position = 0;
  private previousSample?: number;
  private history = new Float32Array(63);
  private coefficients = new Float64Array(63);

  constructor(private readonly targetRate: number) {}

  reset(): void {
    this.sourceRate = 0;
    this.phase = 0;
    this.position = 0;
    this.previousSample = undefined;
    this.history.fill(0);
  }

  process(input: Float32Array, sourceRate: number): Float32Array {
    if (!input.length || !Number.isFinite(sourceRate) || sourceRate <= 0) return new Float32Array();
    if (this.sourceRate !== sourceRate) this.configure(sourceRate);
    if (sourceRate === this.targetRate) return input.slice();

    if (sourceRate < this.targetRate) {
      const output = new Float32Array(Math.ceil((input.length * this.targetRate) / sourceRate) + 1);
      let count = 0;
      for (const sample of input) {
        const previous = this.previousSample ?? sample;
        this.phase += this.targetRate;
        while (this.phase >= sourceRate) {
          this.phase -= sourceRate;
          const fraction = 1 - this.phase / this.targetRate;
          output[count++] = previous + (sample - previous) * fraction;
        }
        this.previousSample = sample;
      }
      return output.slice(0, count);
    }

    const output = new Float32Array(Math.ceil((input.length * this.targetRate) / sourceRate) + 1);
    let count = 0;
    for (const sample of input) {
      this.history[this.position] = sample;
      this.position = (this.position + 1) % this.history.length;
      this.phase += this.targetRate;
      if (this.phase < sourceRate) continue;
      this.phase -= sourceRate;
      let sum = 0;
      let index = this.position;
      for (let tap = 0; tap < this.history.length; tap++) {
        index = (index + this.history.length - 1) % this.history.length;
        sum += this.history[index]! * this.coefficients[tap]!;
      }
      output[count++] = sum;
    }
    return output.slice(0, count);
  }

  private configure(sourceRate: number): void {
    this.reset();
    this.sourceRate = sourceRate;
    // Keep the filter duration stable for 96/192 kHz devices as well as 48 kHz.
    const taps = Math.min(255, Math.max(63, Math.ceil((63 * sourceRate) / 48_000))) | 1;
    this.history = new Float32Array(taps);
    this.coefficients = new Float64Array(taps);
    const cutoff = (this.targetRate * 0.45) / sourceRate;
    const middle = (this.coefficients.length - 1) / 2;
    let sum = 0;
    for (let tap = 0; tap < this.coefficients.length; tap++) {
      const offset = tap - middle;
      const sinc =
        offset === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * offset) / (Math.PI * offset);
      const window =
        0.42 -
        0.5 * Math.cos((2 * Math.PI * tap) / (this.coefficients.length - 1)) +
        0.08 * Math.cos((4 * Math.PI * tap) / (this.coefficients.length - 1));
      this.coefficients[tap] = sinc * window;
      sum += this.coefficients[tap]!;
    }
    for (let tap = 0; tap < this.coefficients.length; tap++)
      this.coefficients[tap] = this.coefficients[tap]! / sum;
  }
}
