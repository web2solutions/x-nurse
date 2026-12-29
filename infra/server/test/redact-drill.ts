import { safeText } from '../panel/safe-text.ts';

/** Only redacted output leaves the isolated drill; raw setup output is not an artifact. */
class DrillOutput {
  static async write(destination: string): Promise<void> {
    const input = await Bun.stdin.text();
    const text = safeText(input, input.length);
    await Bun.write(destination, text);
    process.stdout.write(text);
  }
}

const destination = process.argv[2];
if (!destination || !/^panel-reports\/[a-z-]+\.log$/u.test(destination)) {
  throw new Error('A panel report destination is required.');
}
await DrillOutput.write(destination);
