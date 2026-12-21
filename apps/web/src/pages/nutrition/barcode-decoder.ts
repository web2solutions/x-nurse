import {
  BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatOneDReader,
  RGBLuminanceSource,
} from '@zxing/library';

// Loaded only when a camera opens. It runs on the device and calls no address (021/FR-004).

const longestSide = 960;

const hints = new Map<DecodeHintType, unknown>([
  [DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A,
  ]],
  [DecodeHintType.TRY_HARDER, true],
]);

/** Reads the product code of one frame of a video. The frame stays in memory. */
export default class BarcodeDecoder {
  readonly #canvas = document.createElement('canvas');

  readonly #reader = new MultiFormatOneDReader(hints);

  read(video: HTMLVideoElement): string | null {
    const scale = Math.min(1, longestSide / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const context = this.#canvas.getContext('2d', { willReadFrequently: true });
    if (context === null || width === 0 || height === 0) {
      return null;
    }
    this.#canvas.width = width;
    this.#canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const light = new Uint8ClampedArray(width * height).map((_, index) => (
      (data[index * 4]! + 2 * data[index * 4 + 1]! + data[index * 4 + 2]!) / 4
    ));
    try {
      return this.#reader.decode(
        new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(light, width, height))),
        hints,
      ).getText();
    } catch {
      // The decoder answers a frame without a code by throwing.
      return null;
    }
  }
}
