export default class FrozenInstaller {
  constructor(root?: string, environment?: NodeJS.ProcessEnv);
  install(): Promise<number>;
}
