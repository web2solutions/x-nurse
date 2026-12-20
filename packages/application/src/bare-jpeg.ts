/**
 * A JPEG with only what draws the picture (021/FR-014). Every application segment and comment is
 * dropped, which is where a camera writes the place, the time, and the device, and so is anything
 * after the image, where phones append a clip. The Adobe segment stays: it only names the color
 * transform, and the picture is wrong without it.
 */
export default class BareJpeg {
  /** Null when the bytes are not one whole JPEG. */
  static of(bytes: Buffer): Buffer | null {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return null;
    }
    const kept = [bytes.subarray(0, 2)];
    let at = 2;
    while (at + 1 < bytes.length && bytes[at] === 0xff) {
      const marker = bytes[at + 1]!;
      if (marker === 0xd9) {
        kept.push(bytes.subarray(at, at + 2));
        return kept.length > 2 ? Buffer.concat(kept) : null;
      }
      const end = BareJpeg.#end(bytes, at, marker);
      if (end === null) {
        return null;
      }
      const adobe = marker === 0xee && bytes.subarray(at + 4, at + 9).toString('latin1') === 'Adobe';
      const metadata = (marker >= 0xe0 && marker <= 0xef && !adobe) || marker === 0xfe;
      if (!metadata && marker !== 0xff) {
        kept.push(bytes.subarray(at, end));
      }
      at = end;
    }
    return null;
  }

  /** Where the segment ends; a scan runs on through its compressed data. */
  static #end(bytes: Buffer, at: number, marker: number): number | null {
    if (marker === 0xff) {
      return at + 1;
    }
    if (at + 4 > bytes.length) {
      return null;
    }
    const length = bytes.readUInt16BE(at + 2);
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) {
      return null;
    }
    if (marker === 0xda) {
      // Inside a scan, 0xff is data when 0x00 or a restart marker follows it.
      while (end + 1 < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0
        && !(bytes[end + 1]! >= 0xd0 && bytes[end + 1]! <= 0xd7))) {
        end += 1;
      }
    }
    return end;
  }
}
