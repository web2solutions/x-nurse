# 0086: The verification runs once for the same files, and leaves the seeds out

- **Status:** Accepted
- **Date:** 2026-12-30
- **Deciders:** Eduardo Almeida
- **Related specs:** 019-hosted-catalog-seed, 026-two-ci-providers, 035-own-server (XNU-561, XNU-562)

## Context

Each promotion to `main` reached the server and ran `bun run db:migrate && bun run seed`, so a merge
rewrote the catalog and the demo data. The verification also tested the content of the committed seeds.
The product is not officially in production, and the data of clients and users is test data.

In the last six promotions the files of `main` were identical to those of the `dev` commit it merged. The
whole verification ran on `dev`, again on `main`, and once more on `dev` after the synchronization. Each
run uses 120 to 137 minutes of runners.

## Decision

- No pipeline loads the seeds. The release on the server loads them when they changed: `seed:release` compares
  one value of the data, the tool, and the importers with the one that the database keeps, as a comment on
  the table of the migrations. A copy that is restored brings its own value, so the next release is right too.
- `sudo xnurse-release seed` loads them in any case, after a copy of the data.
- The seeds will be validated by another pipeline and arrive validated. Their tests stay here, outside the
  verification, in one list (`tools/affected/src/seed-tests.ts`), and run with `bun run test:seed` and
  `bun run e2e:seed`. The seed tool leaves the 99% line gate with them.
- On GitHub Actions, a merge whose tree equals the tree of its `dev` parent takes the verification of that
  parent. The job `scope` asks for it, and `ci:gate` gives the same answer to the release.
- Any doubt runs everything: another tree, a gate that did not pass, or an answer that failed.

## Consequences

- A promotion waits seconds instead of about 20 minutes, and uses one verification instead of two or three.
- A change of data no longer fails the verification of the product. Until the other pipeline exists, a
  person runs the seed commands before a seed changes.
- A load writes the catalog of the repository over what a person changed in the same rows on the server. A
  release without new seeds no longer does it.
- A change in any class, function, or value that a loader reaches also starts a load, in the seed tool, the
  lake tool, `adapters`, `application`, `domain`, or `contracts` (XNU-565). It is found by its name, so a
  load can start without need, and never the other way around.
- The proof of `dev` must come from a push. A run of the commit itself that failed or was stopped, on any
  branch, asks for the whole verification (XNU-565).
- Migrations that already carry catalog data still run, because a migration that ran is not edited. New
  catalog data enters through the seeds and not through a migration.
- The job `hosted-catalog-seed` stays off (decision 0054). While it is on, no proof is reused.
- This amends decision 0081: `dev` and `main` run everything, once for the same files.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Load the seeds in every release | It rewrites the catalog and the demo data when nothing changed |
| Load them only by the command | The owner wants the data of the server to follow the repository |
| Keep the value in a file of the server | It would stay when an older copy of the database is restored |
| Delete the seed tests | The owner keeps them for the pipeline of the seeds |
| Never verify `main` | A `main` that differs from `dev` would reach the server without a test |
| Copy the green statuses to the commit of `main` | It needs a credential that writes, and a copied status hides where the proof is |
