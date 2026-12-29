# Plan 047: Entry to the server panel by face

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-29

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Approved by the owner on 2026-12-29 |
| II. Spec is source of truth | Pass | 040/FR-027 points to this feature for the entry |
| III. Testable requirements | Pass | One proof for each criterion in `tasks.md` |
| IV. Traceability | Pass | XNU-553 |
| V. Explicit uncertainty | Pass | The defaults are in the spec, section 11 |
| VI. Health data is sensitive | N/A | No health data and no biometric data |
| VII. Simplicity | Pass | No new package, service, or database |
| VIII. Decisions are recorded | Pass | 0083 |
| IX. Public artifacts stay neutral | Pass | |

## 2. Approach

The browser speaks WebAuthn with the device. The program of the panel, which has no rights on the server, checks the
answer with the cryptography of its runtime.

- `devices.ts` has the questions and the devices. A question is 32 random bytes, for one purpose, one address, and, in a
  registration, one session. It leaves the memory before anything else is checked.
- `access.ts` counts the attempts together with the password, and opens the session. A session knows the device that
  opened it.
- `panel.ts` has four addresses: `/entrar/pergunta`, `/entrar/rosto`, `/conta/aparelho/pergunta`, and `/conta/aparelho`,
  and `/conta/aparelho/remover` for the removal. They are inside the limit of the entry that nginx already has.
- `client/porta.ts` is a file of its own for the two pages that need it. The page works without it, with the password.
- The panel asks the agent to send the message (FR-007), because only the agent reads the settings of the mail.
- The devices are in `devices.json`, beside the account, readable by the user of the panel only.

At the registration the browser gives the public key already decoded. The panel does not read the statement of the maker:
who registers has proved the password and the code, so a false key harms only who made it.

## 3. Requirement coverage

| Requirement | Where |
| --- | --- |
| FR-001, FR-003, FR-006 | `Devices.check`, `Access.enterByDevice` |
| FR-002 | `Access.askDevice`, `Devices.add` |
| FR-004 | `Access.removeDevice`, `conta.html` |
| FR-005 | The present entry, without a change; `Access.pair` forgets the devices of a former account |
| FR-007 | `device-notice.ts`, the address `/device` of the agent |
| NFR-001 | The four fields of an answer, and the six fields of a device |
| NFR-002, NFR-003, NFR-005 | `face-entry-proof.ts` in the panel drill |
| NFR-004 | Five questions for each address, and 1,000 in all |

## 4. Risks

- **The message is not sent.** The panel tries three times in two minutes, and then writes it in its log.
- **A wrong check opens the panel.** Each lie of section 6 of the spec has a test that signs it with a real key.
