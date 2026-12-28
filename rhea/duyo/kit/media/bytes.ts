/** Reads numbers and text out of a part of a file. */
export class Bytes {
  readonly view: DataView;
  readonly all: Uint8Array;
  at = 0;
  constructor(buffer: ArrayBuffer, offset = 0, length = buffer.byteLength - offset) {
    this.view = new DataView(buffer, offset, length);
    this.all = new Uint8Array(buffer, offset, length);
  }
  static async of(blob: Blob, start = 0, end = blob.size): Promise<Bytes> {
    return new Bytes(await blob.slice(start, Math.min(end, blob.size)).arrayBuffer());
  }
  get size() {
    return this.all.length;
  }
  get left() {
    return this.size - this.at;
  }
  u8() {
    return this.view.getUint8(this.at++);
  }
  u16(little = false) {
    return this.view.getUint16((this.at += 2) - 2, little);
  }
  u24() {
    return (this.u16() << 8) | this.u8();
  }
  u32(little = false) {
    return this.view.getUint32((this.at += 4) - 4, little);
  }
  /** Seven bits of each byte, as ID3 writes its sizes. */
  safe32() {
    return [this.u8(), this.u8(), this.u8(), this.u8()].reduce((sum, byte) => (sum << 7) | (byte & 0x7f), 0);
  }
  part(length: number) {
    const part = this.all.subarray(this.at, this.at + length);
    this.at += length;
    return part;
  }
  /** Letters that stand for one byte each, such as the name of a part. */
  name(length: number) {
    return String.fromCharCode(...this.part(length));
  }
  skip(length: number) {
    this.at += length;
    return this;
  }
}

export const utf8 = (bytes: Uint8Array): string => new TextDecoder('utf-8').decode(bytes);
