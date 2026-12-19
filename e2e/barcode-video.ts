import { writeFileSync } from 'node:fs';

const left = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const inverse = (bits: string) => [...bits].map((bit) => (bit === '0' ? '1' : '0')).join('');

/** The 95 modules of an EAN-13, from the published tables of the standard. */
function modules(code: string): string {
  const digits = [...code].map(Number);
  const first = digits.slice(1, 7).map((digit, index) => (
    parity[digits[0]!]![index] === 'L'
      ? left[digit]! : [...inverse(left[digit]!)].reverse().join('')
  )).join('');
  const second = digits.slice(7).map((digit) => inverse(left[digit]!)).join('');
  return `101${first}01010${second}101`;
}

/** Writes the video a Chromium fake camera plays: one printed barcode, held still. */
export default function writeBarcodeVideo(file: string, code: string): void {
  const [width, height, bar, frames] = [640, 480, 4, 5];
  const bars = modules(code);
  const start = Math.floor((width - bars.length * bar) / 2);
  const light = Buffer.alloc(width * height, 235);
  Array.from({ length: 240 }, (_, row) => row + 120).forEach((y) => {
    [...bars].forEach((bit, index) => {
      if (bit === '1') {
        light.fill(16, y * width + start + index * bar, y * width + start + (index + 1) * bar);
      }
    });
  });
  const color = Buffer.alloc((width * height) / 2, 128);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), light, color]);
  writeFileSync(file, Buffer.concat([
    Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420\n`),
    ...Array.from({ length: frames }, () => frame),
  ]));
}
