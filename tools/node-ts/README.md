# node-ts

Lets Node run the workspace TypeScript sources directly (`--experimental-strip-types`)
by adding the `.ts` extension to relative imports. Used by `bun run db:migrate` and the API
start script: `node --experimental-strip-types --import <repo>/tools/node-ts/register.mjs <file>`.

The production API retains this Node loader. Engineering scripts and development use the
pinned Bun runtime directly; do not add this loader to Bun tooling commands.
