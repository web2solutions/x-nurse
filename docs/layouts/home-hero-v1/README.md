# Home hero, layout v1

Layout prototype of the home opening (XNU-555), for the owner's review. It is not product code: `apps/` and `packages/`
do not import it, and it will be removed when FR-050 to FR-052 of spec 005 are delivered.

The shapes come from `packages/ui`. The counts and facts were copied from the public API with the complete seed on
2026-12-30; the product reads them from published data. The page is only in Portuguese and in the dark appearance.

```sh
bun docs/layouts/home-hero-v1/build.mts /tmp/home-hero-v1.html
```
