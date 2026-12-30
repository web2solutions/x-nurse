# Spec 047: Entry to the server panel by face

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-29
- **Last updated:** 2026-12-30
- **Related:** 035-own-server (FR-017), 040-server-panel (FR-027), XNU-553

## 1. Problem

The owner enters the server panel with an e-mail, a password of at least 14 characters, and a code of the phone. It is
slow for a person who enters many times a day, and a false page can ask for all three. The owner decided on 2026-12-29
that facial recognition authorizes the administrator.

## 2. Goals

- The owner enters with one look at their own device, and types nothing.
- A false page, a copied answer, or a photo of the owner opens nothing.
- The loss of the device never locks the owner out.

## 3. Non-goals

- No comparison of a face by the server or by the page, and no use of a webcam. A photo can deceive it, and the server
  would keep biometric data.
- No second account and no roles. The panel has one owner.
- No new check inside an open session (040/FR-027).
- No change to the entry of the product, for a coach or a client.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the server | To enter with the face, to see and remove devices, and to recover the access |

## 5. User scenarios

### Scenario 1: Register a device

1. The owner enters with the password and the code, and opens "Minha conta".
2. The owner gives the device a name, the present password, and a new code, and chooses "Cadastrar este aparelho".
3. The device checks the face. The device is in the list, and a message goes to the owner by e-mail.

### Scenario 2: Enter

1. The owner opens the panel and chooses "Entrar com o rosto".
2. The device checks the face, and the panel opens on the screen that was asked for.

### Scenario 3: Enter on a computer that has no camera for the face

1. The owner chooses "Entrar com o rosto" on the computer. The browser shows a code to scan.
2. The owner scans it with the registered phone, which checks the face. The panel opens on the computer.

### Scenario 4: The device was lost

1. The owner chooses "Entrar com senha", and enters with the password and the code.
2. The owner removes the lost device in "Minha conta". It opens nothing from then on.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A registered device opens the session after it checked the person. The owner types nothing. | Must |
| FR-002 | A device is registered only inside an open session, with the present password and a new code. At most ten devices are registered. | Must |
| FR-003 | The panel accepts an answer of a device only when the device says that it checked the person, the answer is for the address of the panel, the question was asked by the panel and is new, and the key is registered. | Must |
| FR-004 | "Minha conta" lists each device with its name, the day of its registration, and its last use. The owner can remove each one. | Must |
| FR-005 | The password with the code stays as the way of recovery, also when devices are registered. | Must |
| FR-006 | A refused answer counts in the limits of attempts that the password already has, and the answer does not say what was wrong. | Must |
| FR-007 | The owner receives an e-mail when a device is registered or removed. | Must |

### Acceptance criteria

- **AC-001.1** — Given a registered device, when it checks the person, then the panel opens with a session that has the
  same limits as one opened with the password: 30 minutes without use, and 12 hours in all.
- **AC-001.2** — Given an open session that began with the face, when the owner uses an action, then nothing more is asked.
- **AC-001.3** — Given a browser that can ask a device, then the entry offers the face and the password together, whether
  or not a device is registered, so a stranger does not learn it. Given a browser that cannot, it shows the password only.
- **AC-002.1** — Given a wrong password or a used code, then no device is registered.
- **AC-002.2** — Given ten devices, then another one is refused with the reason.
- **AC-002.3** — Given a device that is already registered, then it is not registered twice.
- **AC-003.1** — Given an answer without the check of the person, then it is refused.
- **AC-003.2** — Given an answer made for another address, then it is refused.
- **AC-003.3** — Given an answer that was used once, or whose question is older than two minutes, then it is refused.
- **AC-003.4** — Given a key that is unknown or was removed, then it is refused.
- **AC-003.5** — Given a device that counts its uses, when the count does not grow, then the answer is refused, because
  the key may be a copy.
- **AC-004.1** — Given a removed device, then it opens nothing, and every session that it opened ends at once.
- **AC-005.1** — Given registered devices, when the owner enters with the password and the code, then the panel opens.
- **AC-005.2** — Given an account made again by a new link of the server, then every former device is removed.
- **AC-006.1** — Given five refused entries from one address, by face or by password together, then the address waits 15
  minutes, and the firewall sees the same line of the log as for a wrong password.
- **AC-006.2** — Given a person who closes the window of the device, or an answer to a question that the panel does not
  have any more, then no attempt is counted, and nothing opens.
- **AC-007.1** — Given a registration or a removal, then the message has the name of the device and the time, and no key.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The face, an image of it, or a measure of it never reaches the server. | Test over every field that the server receives and keeps |
| NFR-002 | The entry works by keyboard and on a phone, and meets WCAG 2.1 AA. | Browser suite with an accessibility check |
| NFR-003 | The entry works while the product is down. | Panel drill |
| NFR-004 | Questions that wait for an answer have a limit, so that a flood of them does not take the memory. | Unit test |
| NFR-005 | The security policy of the page does not become weaker: no script of another address, and none inside the page. | Panel drill |

The proof of FR-001 to FR-006 is a browser test with a virtual device against the real panel. A real face on a real
phone cannot be in a test, so the owner does it once after the installation.

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Device | A phone or computer that keeps a private key and checks the person before it uses the key |
| Key | The public half that the server keeps. It opens nothing by itself |
| Question | A random value that the panel asks a device to sign, once |
| Recovery | The entry with the e-mail, the password, and the code of the phone |

## 9. Health data and privacy

- **Data involved:** the name that the owner gives the device, its public key, the count of its uses, and the days of
  registration and last use. No health data and no biometric data.
- **Who can see it:** the owner.
- **Retention and deletion:** until the owner removes the device, or the account is made again.

## 10. Edge cases and errors

- **The device accepts its own passcode when the face fails.** The panel cannot tell one from the other: the device only
  says that it checked the person. Mitigation: a passcode is worth nothing without the registered device in the hand, and
  "Minha conta" says it before the registration.
- **The maker of the device copies the key to the other devices of the same account.** Mitigation: the page says it at
  the registration, and the removal of the key closes all of them together.
- **The address of the panel changes.** The devices do not work at another address. The recovery opens the panel, and the
  owner registers them again.
- **The password changes.** Every session ends, as today. The devices stay, because the owner proved who they are to
  change it.
- **Two pages ask at the same time.** Each one has its own question.
- **The answer of a device arrives after the panel started again.** Its question no longer exists. The page asks for a
  new one (AC-006.2).

## 11. Open questions

None. The defaults of this spec are safe. The owner may reverse one of them in writing:

- The password with the code stays (FR-005). Without it, a lost phone would need a new link made on the server.
- A device that has only a fingerprint or a passcode is accepted, because the panel cannot tell it from a face.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-29 | Created from the decision of the owner in XNU-553 | Claude Code for Eduardo Almeida |
| 2026-12-29 | Approved by the owner, with the defaults of section 11. The number is 047, because 041 to 046 are in use on another branch | Claude Code for Eduardo Almeida |
| 2026-12-30 | Done. The owner registered a phone and entered by face in production, on release 190d7eb2 (T-006) | Claude Code for Eduardo Almeida |
