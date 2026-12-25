import type { SpawnSyncReturns, StdioOptions } from 'node:child_process';
export type Runtime = 'bun';
export type ApplicationLaunch = { command: string; cwd: string; env: Record<string, string> };
export default class EngineeringProcess {
  constructor(root?: string, environment?: NodeJS.ProcessEnv, bunExecutable?: string);
  readonly root: string;
  readonly bunExecutable: string;
  readonly guard: string;
  readonly applicationGuard: string;
  arguments(args: string[]): string[];
  cliArguments(entry: string, args?: string[]): string[];
  command(args: string[], executable?: string): string;
  run(args: string[], environment?: NodeJS.ProcessEnv, stdio?: StdioOptions): SpawnSyncReturns<Buffer>;
  step(args: string[], environment?: NodeJS.ProcessEnv): void;
  playwright(args: string[], environment?: NodeJS.ProcessEnv): void;
  docker(args: string[], environment?: NodeJS.ProcessEnv): void;
  applicationEnvironment(runtime: Runtime, environment?: NodeJS.ProcessEnv): Record<string, string>;
  api(environment: NodeJS.ProcessEnv, frozenAt?: string): ApplicationLaunch;
  site(environment: NodeJS.ProcessEnv, mode: string, port: number): ApplicationLaunch;
  vite(workspace: string, environment: NodeJS.ProcessEnv, port: number): ApplicationLaunch;
}
