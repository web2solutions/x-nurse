# 0083: The device checks the face, and the panel checks a signature

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Eduardo Almeida
- **Related specs:** 047-panel-face-entry, 040-server-panel, 035-own-server

## Context

The owner decided that facial recognition authorizes the administrator of the server panel. The panel is a small program
without packages, outside the releases, and it is the door to every action on the server.

## Decision

1. **WebAuthn with the check of the person required.** The phone or computer compares the face. The panel receives a
   signature, and keeps a public key.
2. **No library.** The panel checks the origin, the name, the question, the flags, the count, and the signature with the
   cryptography of its runtime. The browser gives the public key decoded, so no other format is read.
3. **The password with the code stays** as the way of recovery and as the condition to register a device.
4. **The statement of the maker of the device is not asked.** It would tell the model, and it protects from nothing here.

## Consequences

- A false page gets nothing that it can use, and nothing on the server can be stolen to enter.
- A device may accept its own passcode when the face fails. The panel cannot tell the difference, and says so to the owner.
- A key belongs to the address of the panel. Another address needs a new registration.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Compare the face with a webcam | A photo can deceive it, and the server would keep biometric data |
| A library for WebAuthn | The panel is built without packages, and the part that it needs is short and has a test for each lie |
| The face in place of the password | A lost phone would need a new link made on the server |
