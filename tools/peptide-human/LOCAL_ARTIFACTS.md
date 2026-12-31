# Local-only runtime and evidence

The owner explicitly requires all generated artifacts to remain on the owner Mac, including
the active GLB, textures, fitted scalp geometry data and compiled renderer. This source-only
pull request stays in draft. A fresh checkout cannot build or execute this hero without
the local resources; local browser receipts do not satisfy the provider merge gate. Do not
upload those files, attach them to Linear, or create a remote release archive.

The complete entry point for another agent on the same Mac is:

`/Users/eduardoalmeida/apps/XpertMinds/local-artifacts/xnu-552-peptide-hero/README.md`

Its adjacent `inventory.json` records every retained file and its original absolute path,
size and permissions. Authored/source artifacts also have SHA-256 hashes. Dependencies and
reproducible build caches remain locally indexed without hashing. Symlinks expose the
original directories without moving, deleting or duplicating them:

| Entry | Contents |
| --- | --- |
| `previous-session` | Complete earlier session, including rejected candidates, source generators, meshes, materials, checkpoints and visual evidence |
| `current-session` | Camera diagnostics, all 46 audited hand captures, transition sheets, reports and continuation checkpoints |
| `previous-generated-images` | Original generated image references from the earlier session, including the face material input and output |
| `source-worktree` | This branch, local runtime resources and the hot-reload implementation |

The ignored active resources are `apps/site/public/peptide-human/` and
`tools/peptide-human/source/candidate/fitted-scalp-profile.mjs`. They remain present in the
linked source worktree. The immutable V39 checkpoint is
`previous-session/mesh-work/checkpoints/human-v39-provisional-approved.tar.gz`, with SHA-256
`29f74708ddfec0352076e0eb13c782b097575295d0a8f07a0cdfbb76de0707d3`.
Preserve its bytes and refine a new version.

Local agents run as `eduardoalmeida` and can read all indexed regular files. No global
permission change or credentials are needed. Linear XNU-552 records the detailed paths,
owner instruction, verification and open acceptance work. The current session checkpoint
is `current-session/PR_PREPARATION.md`; older no-PR checkpoints are historical.

On this Mac, `rtk proxy bun tools/peptide-human/build.mjs` rebuilds the local renderer using
the retained resources and the pinned dependency license. The local product runs at
`http://127.0.0.1:3100/pt/peptides?frente=water`; reference galleries use ports 8937 and 8938.
These localhost URLs describe this Mac and are not remote review deployments.
