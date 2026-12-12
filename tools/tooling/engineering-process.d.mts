import type { SpawnSyncReturns, StdioOptions } from 'node:child_process';
export type Runtime = 'node' | 'bun';
export type ApplicationLaunch = { command: string; cwd: string; env: Record<string, string> };
export default class EngineeringProcess {
  constructor(root?: string, environment?: NodeJS.ProcessEnv, bunExecutable?: string);
  readonly root: string;
  readonly bunExecutable: string;
  readonly guard: string;
  arguments(args: string[]): string[];
  cliArguments(entry: string, args?: string[]): string[];
  command(args: string[], executable?: string): string;
  run(args: string[], environment?: NodeJS.ProcessEnv, stdio?: StdioOptions): SpawnSyncReturns<Buffer>;
  step(args: string[], environment?: NodeJS.ProcessEnv): void;
  playwright(args: string[], environment?: NodeJS.ProcessEnv): void;
  docker(args: string[], environment?: NodeJS.ProcessEnv): void;
  toolingEnvironment(environment?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
  applicationEnvironment(runtime: Runtime, environment?: NodeJS.ProcessEnv): Record<string, string>;
  nodeApplicationPath(environment?: NodeJS.ProcessEnv): string;
  nodeExecutable(): string;
  runtime(): Runtime;
  api(environment: NodeJS.ProcessEnv): ApplicationLaunch;
  site(environment: NodeJS.ProcessEnv, mode: string, port: number): ApplicationLaunch;
  vite(workspace: string, environment: NodeJS.ProcessEnv, port: number): ApplicationLaunch;
}
