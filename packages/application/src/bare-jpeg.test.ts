import { describe, expect, it } from 'bun:test';
import BareJpeg from './bare-jpeg';

const segment = (marker: number, data: string | Buffer): Buffer => {
  const body = Buffer.from(data as string, 'latin1');
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};
const start = Buffer.from([0xff, 0xd8]);
const end = Buffer.from([0xff, 0xd9]);
const table = segment(0xdb, 'table');
const adobe = segment(0xee, 'Adobe12');
const scan = Buffer.concat([segment(0xda, 'scan'), Buffer.from([1, 0xff, 0, 2, 0xff, 0xd3, 4])]);

describe('BareJpeg (021/FR-014, AC-014.1)', () => {
  it('drops the place, the comment, and what follows the image', () => {
    const photo = Buffer.concat([
      start, segment(0xe0, 'JFIF'), segment(0xe1, 'Exif GPS -23.5'), adobe, Buffer.from([0xff]), table,
      segment(0xfe, 'note'), segment(0xee, 'other'), scan, segment(0xc4, 'more'), scan, end,
      Buffer.from('a clip after the image'),
    ]);
    const bare = BareJpeg.of(photo)!;
    expect(bare).toEqual(Buffer.concat([
      start, adobe, table, scan, segment(0xc4, 'more'), scan, end,
    ]));
    expect(BareJpeg.of(bare)).toEqual(bare);
  });

  it('refuses what is not one whole JPEG', () => {
    [
      Buffer.alloc(0),
      Buffer.from('GIF89a image'),
      Buffer.concat([start, end]),
      Buffer.concat([start, table, scan]),
      Buffer.concat([start, table, Buffer.from('lost')]),
      Buffer.concat([start, Buffer.from([0xff, 0xdb, 0xff, 0xff]), end]),
      Buffer.concat([start, Buffer.from([0xff, 0xdb, 0, 1]), end]),
      Buffer.concat([start, Buffer.from([0xff, 0xdb, 0])]),
    ].forEach((bytes) => expect(BareJpeg.of(bytes)).toBeNull());
  });
});
