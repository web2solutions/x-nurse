import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ToolchainPolicy from './toolchain-policy.ts';

/** Small entry composition for the 010/AC-002.1 engineering gate. */
export default class ToolchainCli {
  static execute(root: string): string {
    const result = new ToolchainPolicy(root).check();
    return `Bun ${result.bunVersion}: ${result.manifests} manifests and ${result.productionFiles} production files verified.\n`;
  }
}

if (import.meta.main) {
  try {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
    process.stdout.write(ToolchainCli.execute(root));
  } catch (error) {
    process.stderr.write(`toolchain: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
