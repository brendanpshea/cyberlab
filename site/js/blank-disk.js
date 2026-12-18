// A second, empty disk for a machine (/dev/sdb). It only uses memory for the parts that have been
// written, and its contents are part of the machine's saved state. v86 calls these methods.
const BLOCK = 65536;
const isZero = (bytes) => { for (let i = 0; i < bytes.length; i++) if (bytes[i]) return false; return true; };

export class BlankDisk {
  constructor(size) {
    this.byteLength = size;
    this.blocks = new Map(); // block number -> Uint8Array(BLOCK)
    this.onload = this.onprogress = undefined;
  }
  load() { this.onload?.({}); }
  read(start, length) {
    const out = new Uint8Array(length);
    for (let done = 0; done < length;) {
      const at = start + done, offset = at % BLOCK, n = Math.min(BLOCK - offset, length - done);
      const block = this.blocks.get((at - offset) / BLOCK);
      if (block) out.set(block.subarray(offset, offset + n), done);
      done += n;
    }
    return out;
  }
  get(start, length, done) { done(this.read(start, length)); }
  get_and_cache(start, length, done) { done(this.read(start, length)); }
  get_from_cache(start, length) { return this.read(start, length); }
  set(start, data, done) {
    const zero = isZero(data);
    for (let written = 0; written < data.length;) {
      const at = start + written, offset = at % BLOCK, n = Math.min(BLOCK - offset, data.length - written);
      const number = (at - offset) / BLOCK;
      let block = this.blocks.get(number);
      if (!block && !zero) this.blocks.set(number, block = new Uint8Array(BLOCK));
      if (block) {
        block.set(data.subarray(written, written + n), offset);
        if (zero && isZero(block)) this.blocks.delete(number); // wiping the disk gives the memory back
      }
      written += n;
    }
    done();
  }
  get_buffer(done) { done(); }
  get_state() { return [[...this.blocks]]; }
  set_state(state) { this.blocks = new Map(state[0].map(([number, block]) => [number, block.slice()])); }
}
