# node-ts

Lets Node run the workspace TypeScript sources directly (`--experimental-strip-types`)
by adding the `.ts` extension to relative imports. Used by `pnpm db:migrate` and the API
start script: `node --experimental-strip-types --import <repo>/tools/node-ts/register.mjs <file>`.
