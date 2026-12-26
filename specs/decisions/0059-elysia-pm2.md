# 0059: The API runs on Elysia, in several Bun processes kept by PM2

- **Status:** Proposed
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida, who chose nginx, PM2 in cluster mode, Bun, and Elysia, and asked for the classes `Application` and `Server`
- **Related specs:** 035-own-server, 002-platform-backend. When accepted, it amends 0055 (systemd services of the API and the site) and 0005 (the HTTP adapter), and ends the Vercel function of `apps/api/api`.

## Context

The backend was made to run as a function of the former host: `PreviewServer` rebuilds the path from
the headers of that host and opens the database once for each function. The listening server uses
`node:http`, runs in one process, and imports the guides each time it starts. `Container` builds
about 45 controllers and registers more than 430 routes in one constructor, and also opens the
log, the server, and the database.

The owner asked to look at Jumentix, which follows the same object-oriented hexagonal standard. It
has a port for the web server (`HTTPBaseServer`: register, start, stop), one adapter for each
framework, and one class that owns the life of the application (`RestAPI`). It has no Elysia
adapter, and its PM2 files start one process of each service, so both are new here.

## What was measured

On 2026-12-26, in disposable Linux containers with Bun 1.4.5, PM2 7.1.4, and Elysia 1.4.34, with no
Node installed:

| Test | Result |
| --- | --- |
| Two instances in cluster mode on one port | 2,544 requests, split 1,247 and 1,297 |
| `pm2 reload` with 20 clients | 7,791 answers, no failure |
| New version by changing the `current` link, then reload | The new version answers, no failure |
| One instance killed by force with 20 clients | 11 requests lost, and PM2 started another instance |
| Secrets read by Bun from a file (`--env-file`) | They do not appear in the state or in the saved list of PM2 |
| Reload to a version that fails when it starts | **PM2 prints success and exits with 0, and every instance ends in error** |

## Decision

- **`Application`** orchestrates the backend: settings, database, modules, and server. It injects the
  handlers of the controllers in the `Server`: it asks each module for its routes and gives them to
  the server before it starts. It has
  `start()` and `stop()`, checks the database role before it listens, and closes the requests, then
  the database. Nothing else reads the environment or ends the process.
- **`Server`** orchestrates the web server. It is the port: receive the routes, start, stop. It does
  not import, build, or look for a controller, a use case, or a store.
  `ElysiaServer` is its only adapter, and the only file that imports Elysia. It turns the
  request of the framework into an `ApiRequest`, and an `ApiResponse` into its answer.
- **HTTP handler.** Between the inner layers and the `Server` there is one function for each route. It
  receives our `ApiRequest`, calls the controller, and returns our `ApiResponse`. It imports no web
  framework, so another `Server` serves the same handlers without a change. Jumentix has this layer
  too, but writes each handler again for each framework: 794 files for 11 of them. Here the
  handler is written once, and only the `Server` translates the request and the answer.
- **Modules.** `Container` is deprecated and then deleted: it does not stay beside `Application`.
  Its work goes to one composition class for each area, such as `NutritionModule`, and to
  `SharedServices`, which makes once the adapters that several areas use. Each one builds its stores, use cases, and controllers, and returns its
  routes: method, path, and handler. It does not know the server, and `Application` does not know
  how a controller is built.
- **One pipeline.** The checks of the present `ApiServer` (origin, body limits, correlation, CSRF,
  address, security headers, log) stay one ordered list in our own class. Elysia hooks call it.
  Validation stays in the contracts, with Zod: Elysia does not validate a second time.
- **PM2** runs the API and the site with Bun in cluster mode, one PM2 for each system user, so that
  the site cannot read the settings of the API. systemd only starts PM2 when the machine starts,
  from the file of the repository and never from a saved list.
- **Release.** The result of `pm2 reload` is not proof. The new version answers its health address
  on a spare port before the reload, and after it every instance must report the new version.
  Otherwise the previous version returns.
- **nginx** stays in front. It sends a request again to another instance only when it is safe to
  repeat: `GET` and `HEAD`.

## Consequences

- A release drops no request, and one instance can fail without stopping the product.
- Each instance opens its own database connections, so their sum has a limit in the plan.
- Nothing may live only in the memory of one process. The attempt limits are already in the
  database. The page cache of the site is not: see the plan.
- PM2 is under AGPL-3.0. It is used as a separate program and without a change.
- One more program holds the processes, and it uses about 60 MB for each user.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| systemd with one process | A release interrupts the product, and it uses one processor. |
| PM2 in fork mode with Bun | It passed the same tests. The owner chose cluster mode, and `pm2 scale` treats both alike. |
| Rewrite the controllers with Elysia handlers | The rules would depend on the framework, against 0005, and more than 430 routes would change without a gain. |
| Move everything in one change | It could not be reviewed or undone. |
