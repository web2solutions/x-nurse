# Spec 018: Account active sessions

- **Status:** Draft
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-18
- **Last updated:** 2026-12-18
- **Related:** 001 (FR-048, AC-048.1, T-129), 002 (FR-029, FR-030, AC-030.1, T-139), decision 0006, XNU-213

> FR-048 (001) and FR-030 (002) are approved but stop at one sentence each: the account
> screen lists active sessions and ends one or all after re-authentication. This slice
> details that interaction so 001/T-129 and 002/T-139 can be implemented. It adds no new
> product behavior beyond those requirements. Two defaults were chosen where the parent
> specs are silent (section 6 notes); the owner confirms or reverts them with this spec.

## 1. Problem

A person signed in on several devices has no way to see where their account is open or to
close a session they no longer trust — a stolen or forgotten device stays signed in until
the 7-day idle or 30-day limit of decision 0006. The traceability of spec 001 records the
gap: the FR-048 screen does not exist, so AC-048.1 has no proof.

## 2. Goals

- The account settings screen lists the person's active sessions, each with a device
  description and the last use.
- The person ends one session or all of them, after re-authentication as 002/FR-029
  requires.
- An ended session cannot renew: the device is signed out and must sign in again
  (002/FR-030, 001/AC-048.1).

## 3. Non-goals

- The password form and strength indicator of 001/T-129; that is a separate slice.
- Data export (001/FR-049, T-130).
- Operator and backoffice sessions (003).
- Security event logging and owner alerts (002/FR-032, T-141) — unchanged by this slice.
- A password or second-factor change ending every other session (002/AC-030.1) — already
  implemented; this slice does not touch it.
- Renaming or noting sessions; blocking new sign-ins; per-device passcodes.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Account owner | Signed-in customer on any device | See where the account is open, end a session they do not recognize, recover from a lost device |

## 5. User scenarios

### Scenario 1: Two devices are open

1. The person signs in on a phone and later on a desktop.
2. On the desktop, they open the account settings and find a Security section listing two
   sessions, each with a device description and last use.
3. The desktop session is marked as the current one.

### Scenario 2: The phone is ended from the desktop

1. From the list, the person chooses to end the phone session.
2. The screen asks for the current password again (002/FR-029).
3. After the correct password, the phone session ends; the list no longer shows it.
4. On the phone, the next use is signed out and the phone must sign in again
   (001/AC-048.1).

### Scenario 3: A wrong password ends nothing

1. The person confirms the re-authentication dialog with a wrong password.
2. An error appears and no session ends.

### Scenario 4: Everything is ended at once

1. The person chooses to end all sessions and re-authenticates.
2. Every session ends, including the current one; the device they are using signs out too
   and they sign in again (default D1, section 6).

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The account settings screen must list the person's active sessions, each showing a device description and the last use time. | Must |
| FR-002 | The list must mark which session is the current one. | Must |
| FR-003 | The person must be able to end one session or all sessions, and either action must require re-authentication with the current password per 002/FR-029 (a fresh Google sign-in for Google accounts when that path exists). | Must |
| FR-004 | An ended session must not be able to renew; the device is signed out and must sign in again (002/FR-030). | Must |

**Defaults chosen (owner confirms or reverts with approval):**

- **D1** — "End all" ends every session including the current one. FR-048 says "ends one
  or all of them" without exempting the current session, and ending everything is the
  recovery path for a compromised account.
- **D2** — The Security section lives on the existing account settings screen, next to the
  other account-level actions (profile, close account).

### Acceptance criteria

- **AC-001.1** — Given sign-in on a phone and a desktop, when the person opens account
  settings on the desktop, then both sessions appear with a device description and last
  use, and the desktop session is marked as current.
- **AC-002.1** — Given the list, when the person ends the phone session after the correct
  password, then the phone session ends and its next use is signed out: the phone must
  sign in again.
- **AC-002.2** — Given a wrong password in the re-authentication dialog, when the person
  confirms, then no session ends and an error appears.
- **AC-003.1** — Given the list, when the person ends all sessions after the correct
  password, then every session including the current one ends and the person signs in
  again.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | A person can list and end only their own sessions; the API exposes no session of another account and answers another account's id as not found. | API test that a second account cannot read or end the first account's sessions |
| NFR-002 | The device description is derived from the recorded user agent; when the agent is not recognized, the raw value is shown truncated. No new device fingerprint is collected. | Unit test of the label derivation, including the fallback |
| NFR-003 | The re-authentication dialog sends the password once to the endpoint that ends the session; the password is not stored and appears in no log. | API test that a wrong password ends nothing and the request body is not logged |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Session | One signed-in device, created at sign-in, renewed on use, dead when replaced, revoked, idle for 7 days, or older than 30 days (decision 0006) |
| Session family | The chain of renewals of one sign-in; reuse of a replaced credential ends every session of the family (002/FR-026) |
| Active session | A session with no replaced or revoked mark, inside both lifetime limits |
| Last use | The most recent renewal of the session |
| Device description | A short readable label derived from the user agent recorded at sign-in |
