// The audio thread: 128 frames at a time, straight out of Blood's memory.
registerProcessor("b", class extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.blood = new WebAssembly.Instance(new WebAssembly.Module(processorOptions)).exports;
    const { memory, a_size } = this.blood, size = a_size();
    this.synth = memory.buffer.byteLength;
    memory.grow(Math.ceil(size / 65536));
    this.head = new Float32Array(memory.buffer, this.synth, 3);
    this.note = new Uint32Array(memory.buffer, this.synth + 8, 1);
    this.out = [2, 1].map((i) => new Float32Array(memory.buffer, this.synth + size - i * 512, 128));
    this.head[0] = sampleRate;
    this.cues = 0;
    this.port.onmessage = ({ data: [bits, note, energy] }) => {
      this.cues |= bits;
      this.note[0] = note;
      this.head[1] = energy;
    };
  }
  process(_, [out]) {
    this.blood.a_fill(this.synth, this.cues);
    this.cues = 0;
    out.forEach((channel, i) => channel.set(this.out[i % 2]));
    return true;
  }
});
