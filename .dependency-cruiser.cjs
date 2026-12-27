/**
 * Architecture rules of decision 0005 and constitution XI (XNU-37).
 *
 * Layers: domain imports nothing; application imports only domain; adapters implement
 * application ports; apps reach the core only through use cases (apps/api composition root)
 * or through contracts (frontends). Known violations of the code written before decision 0005
 * live in tools/architecture/known-violations.json and may only shrink.
 */
const path = require('node:path');

const production = '^(apps|packages|tools)/[^/]+/src/';

module.exports = {
  forbidden: [
    {
      name: 'domain-imports-nothing',
      comment: 'packages/domain holds pure rules: no other package, no npm module, no Node API.',
      severity: 'error',
      from: { path: '^packages/domain/src/' },
      to: { pathNot: '^packages/domain/src/' },
    },
    {
      name: 'application-imports-only-domain',
      comment: 'Use cases depend on the domain and on their own ports only.',
      severity: 'error',
      from: { path: '^packages/application/src/' },
      to: { pathNot: '^packages/(application|domain)/src/' },
    },
    {
      name: 'adapters-do-not-reach-outer-layers',
      comment: 'Adapters implement ports; they never import apps, contracts, the UI kit, or fixtures.',
      severity: 'error',
      from: { path: '^packages/adapters/src/' },
      to: { path: '^(apps/|packages/(contracts|ui|fixtures)/)' },
    },
    {
      name: 'api-reaches-core-through-use-cases',
      comment: 'apps/api talks to the core through packages/application; only its composition root wires adapters.',
      severity: 'error',
      from: { path: '^apps/api/src/' },
      to: { path: '^packages/domain/src/' },
    },
    {
      name: 'server-knows-no-controller',
      comment: 'Application injects the handlers; the web server never looks for one (decision 0059).',
      severity: 'error',
      from: { path: '^apps/api/src/((elysia-)?server|request-pipeline)\\.ts$' },
      to: { path: '^(packages/(application|adapters)/|apps/api/src/(modules/|(application|shared-services|[^/]+-controller)\\.ts$))' },
    },
    {
      name: 'modules-do-not-know-the-server',
      comment: 'A module returns its routes; only Application gives them to the web server (decision 0059).',
      severity: 'error',
      from: { path: '^apps/api/src/(modules/|shared-services\\.ts$)' },
      to: { path: '^apps/api/src/(application|(elysia-)?server|request-pipeline)\\.ts$' },
    },
    {
      name: 'frontends-use-contracts-only',
      comment: 'Frontends reach the backend only through packages/contracts; never domain, application, or adapters.',
      severity: 'error',
      from: { path: '^apps/(?!api/)[^/]+/' },
      to: { path: '^packages/(domain|application|adapters)/' },
    },
    {
      name: 'no-fixtures-in-production',
      comment: 'Fixture data is for tests and the layout prototype only (005/T-002 removes it from the site).',
      severity: 'error',
      from: { path: production },
      to: { path: '^packages/fixtures/' },
    },
    {
      name: 'no-test-database-in-production',
      comment: 'The PGlite test database (@x-nurse/adapters/testing) is for tests only (PR 14 review).',
      severity: 'error',
      from: { path: production, pathNot: '^packages/adapters/src/dry-run-database\\.ts$' },
      to: { path: '^packages/adapters/src/dry-run-database\\.ts$' },
    },
    {
      name: 'apps-are-independent',
      comment: 'An app never imports another app.',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'packages-never-import-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: '(\\.test\\.tsx?$|/dist/|/\\.next/|/node_modules/|^tools/architecture/fixtures/)',
    },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: path.join(__dirname, 'tsconfig.base.json') },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
    combinedDependencies: false,
    preserveSymlinks: false,
  },
};
