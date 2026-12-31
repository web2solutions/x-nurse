# 0088: The package of a release comes from a private repository

- **Status:** Accepted
- **Date:** 2026-12-31
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server, 026-two-ci-providers (XNU-570); decision 0087 (pull request 396)

## Context

On 2026-12-31 the owner decided that the repository is private and that CircleCI is the CI and CD.

- The server reads `main` and downloads the package without a credential. Both fail on a private repository.
- The server accepts a package after `gh attestation verify`. GitHub artifact attestations of a private
  repository need GitHub Enterprise Cloud
  ([documentation](https://docs.github.com/en/actions/concepts/security/artifact-attestations)). This
  repository belongs to a personal account.
- Decision 0087 moves the verification to CircleCI and leaves the package to this change.

## Decision

1. CircleCI builds the package on `main`, after every gate passed, with the same script that builds it today.
2. CircleCI signs it with an SSH key made only for this. The signature covers the file, and the file names
   its commit. The server checks it with the public part that the administrator put there.
3. The package stays a release of this repository. The server reads the commit of `main` and the package
   with a token that can only read the contents of this repository.
4. The first installation of the new scripts uses `setup.sh` with a copy of the commit, as every release
   does today. The repository does not turn public for it.

## Amendment of 2026-12-31

The owner decided that GitHub Actions keeps working and that CircleCI is ready for when the owner selects it.
Points 1 and 2 therefore apply to the provider of `CI_PROVIDER` (spec 026). Both sign with the same SSH key,
kept in the CircleCI context `x-nurse-release` and in the GitHub environment `x-nurse-release`, both limited
to `main`. The attestation of GitHub stays only while the repository is public.

| Risk | Mitigation |
| --- | --- |
| The key is in two places | Both limited to `main`. To revoke it, the public part leaves the server, which stops both |

## Consequences

- The signing key is now the trust of the release. Who holds it can give the server any code.
- The owner makes and renews two secrets: the key in CircleCI and the token on the server.
- A promotion costs CircleCI credits for the package besides the gates.

| Risk | Mitigation |
| --- | --- |
| A branch changes the pipeline and reaches the signing key | The key lives in a context limited to `main`. Without that limit, this decision is not turned on |
| The key leaks | The owner removes the public part from the server, which stops every release, and makes a new pair |
| The token expires and releases stop without notice | The owner is told 14 days before (AC-018.5) |
| The token leaks | It can only read the code. It is revoked and replaced |

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| GitHub attestations | Not available for this private repository |
| Keyless signing with the identity of CircleCI | Writes the names of the private project to a public log, and needs one more tool on the server. Not checked further |
| The server builds from the source | It has 4 GB of memory, and the build would compete with the product |
| CircleCI copies the package to the server | The CI would hold a key of the server, which decision 0055 refuses |
| Stay public | The owner wants the code private |
