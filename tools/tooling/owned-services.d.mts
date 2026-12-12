import type EngineeringProcess from './engineering-process.mjs';
export default class OwnedServices {
  constructor(engine: EngineeringProcess, exit?: (code: number) => void);
  start(services: [string, string[]][]): void;
  stop(code: number): Promise<void>;
}
