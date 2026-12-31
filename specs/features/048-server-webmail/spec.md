# Spec 048: Webmail of the server panel

- **Status:** Implementing (scope approved by the owner on 2026-12-31, XNU-576)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-31
- **Last updated:** 2026-12-31
- **Related:** 040-server-panel, 035-own-server, decisions 0057 and 0092

## 1. Problem

The addresses of `x-coach.app` are forwarded to an outside inbox. The owner wants to read them, and to
answer as `@x-coach.app`, in the panel of the server.

## 2. Goals

- The owner reads the mail of the domain in the panel, and replies from the address that received it.
- The mail is received by the server itself.

## 3. Non-goals

- A mailbox for users of the product.
- A password for each account: the owner put it off on 2026-12-31. The panel's sign-in is the only
  one, and no account can be read from another program.
- Drafts, and the look that a sender gives with styles and images. Each needs its own change.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Signed in to the panel | To read and to reply |

## 5. User scenarios

### Scenario 1: a message to `contato@`

1. The owner opens **E-mail** and sees the newest messages first.
2. The owner opens one and reads it.
3. The owner writes a reply and sends it. It leaves from `contato@x-coach.app`.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The panel lists the received messages with sender, subject, address that received, and date. The newest is first. | Must |
| FR-002 | The list can be searched by sender, subject, address, and the start of the text. | Must |
| FR-003 | Nothing of a message runs, and nothing is loaded from outside. | Must |
| FR-004 | The owner can reply. The reply leaves from the address that received the message, to the address that the message asks to be answered. | Must |
| FR-005 | The server receives mail only for the named addresses of the domain, and never passes mail on for others. | Must |
| FR-006 | A server that receives no mail says so in place of an empty list. | Must |
| FR-008 | The mail is in folders: inbox, sent, archive, spam, and trash. A message moves between them, and is removed for good only from the trash. | Must |
| FR-009 | A message is read or unread, and can be pinned. Unread messages are counted. | Must |
| FR-010 | The owner writes a new message, answers one or all, and forwards it, from any account. What was sent is kept. | Must |
| FR-011 | The screen follows the mail screens of the reference template, with the components of the shared kit (decision 0080). | Must |
| FR-012 | A message marked as spam goes to the spam folder, and the next ones from its sender follow. One that returns to the inbox unblocks the sender. A message that the server marked as spam goes there too. | Must |
| FR-013 | A message can be written with bold, italic, underline, lists, quotes, and links. A received message shows the same marks, and nothing else of its HTML. | Must |
| FR-014 | Files can be attached to what is sent, up to 5 MB together, and the attachments of a received message can be saved. | Must |
| FR-015 | The owner creates and removes accounts of the domain. A new one receives at once. A removed one stops receiving, and its mail is set aside, not destroyed. `postmaster` and `abuse` cannot be removed. | Must |
| FR-016 | The owner sees whether the mail program runs and what waits in its queue, sends the queue again, removes one message of it, restarts the program, unblocks a sender, and opens its log. | Must |
| FR-017 | The owner sees who sends spam or is refused by the mail program, with the address of the connection, and closes it in the firewall of the panel with one press, for the mail and the pages. | Must |
| FR-018 | Indicators with drawings: received, spam, sent, and refused by day; the space and the messages of each account; who sends most. | Must |
| FR-021 | The server that receives limits what a sender outside may ask: the size of a message, the connections, messages and recipients of one address, and closes for a time who is refused many times. Senders can encrypt once the certificate of `mail.x-coach.app` exists. | Must |
| FR-022 | A message is removed from the server 90 days after it arrived, in every folder. | Must |
| FR-023 | The received mail is copied every day, encrypted before it leaves the server, as the database is, and can be restored into a directory. | Must |
| FR-007 | Every account of the domain is listed with its number of messages, also an empty one, and the list can be narrowed to one. | Must |
- **FR-019** The rest of the panel watches the mail service. Visão geral shows the mail of the
  last 24 hours (received, spam, refused connections, queue). Servidor shows the same on the mail
  service and leads to the accounts, the indicators and the queue. A message that waits in the
  queue for more than 30 minutes is a problem, listed with the other problems of the panel.
- **FR-020** The panel watches the process that receives the mail: whether it holds port 25 and on
  which addresses, whether it greets a connection, how many are open, its processes with memory and
  age, and when the last message arrived. A mail service that is up but does not answer is a
  problem. The greeting is asked for at most every 5 minutes while it answers, to keep the log clean.

### Acceptance criteria

- **AC-001.1** — Given two messages to different addresses, when the screen opens, then both are listed, newest first, each with its address.
- **AC-002.1** — Given the list, when a word of one subject is typed, then only that message stays.
- **AC-003.1** — Given a message with HTML, a script, and a remote image, when it opens, then its words and simple marks show and no request leaves the page.
- **AC-004.1** — Given an open message, when a reply is sent, then the mail program of the server holds one message from the receiving address to the sender.
- **AC-005.1** — Given a message to an address that is not named, or to another domain, when it arrives, then it is refused.
- **AC-007.1** — Given accounts with and without messages, when the screen opens, then all are listed with their counts, and choosing one leaves only its messages.
- **AC-008.1** — Given a message in the inbox, when it is archived, then it leaves the inbox, is in the archive, and can return.
- **AC-009.1** — Given an unread message, when it opens, then it is read, and the count goes down.
- **AC-010.1** — Given a new message to two addresses, when it is sent, then the mail program holds it for both, and it is in the sent folder.
- **AC-012.1** — Given a message marked as spam, when another arrives from the same sender, then it is in the spam folder.
- **AC-013.1** — Given HTML with a script, a handler, a style, and a `javascript:` link, when it opens, then none of them is in the page.
- **AC-014.1** — Given a message sent with a file, when it is opened in the sent folder, then the file can be saved with the same bytes.
- **AC-015.1** — Given a new account, when a message is sent to it, then it arrives. After its removal, the next one is refused.
- **AC-016.1** — Given a message that cannot be delivered, when the server tab opens, then it is listed with its reason, and can be removed.
- **AC-017.1** — Given a connection that the mail program refused, when the protection tab opens, then its address is listed with the count and the reason, and one press closes it.
- **AC-018.1** — Given mail of several days, when the indicators open, then each day shows its counts, and the same numbers are in words.
- **AC-021.1** — Given the server is ready, when a sender outside writes to a named address, then it arrives; to another address or domain, it is refused.
- **AC-022.1** — Given a message that arrived 91 days ago and one of today, when the daily removal runs, then only the old one leaves.
- **AC-023.1** — Given a copy of the mail, when it is restored with the key of the owner, then the messages are there.
- **AC-006.1** — Given a server without a mailbox, when the screen opens, then it says that reception is not set up.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | A hostile message cannot run code, forge a header of a reply, or exhaust the agent. | Unit tests; limits of 2 MB read, 200 messages listed in each folder, 500,000 characters of HTML, one pass over it, depth 5, 10,000 characters of text, 12 MB to open a message |
| NFR-002 | No address, subject, or text of a message reaches a log or the record of actions. | Unit test |
| NFR-003 | The screen meets WCAG 2.1 AA. | Panel drill |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Message | A received e-mail, kept as a file on the server |
| Address | One of the named addresses of the domain |

## 9. Health data and privacy

- **Data involved:** whatever a sender writes, which can include health data.
- **Who can see it:** the owner, signed in to the panel.
- **Retention and deletion:** a message is removed after 90 days. A daily copy, encrypted with a key that
  the server cannot open, leaves the server and is kept 30 days, so a removed message can stay in a
  copy for that long.
  The contact page, when it exists, says not to send health data by e-mail (decision 0057).

## 10. Edge cases and errors

- A message without a subject, sender, or text shows what it has and says what is missing.
- A message whose sender cannot be answered has no reply box.
- An unknown character set is read as UTF-8.

## 11. Open questions

None. The release, the records of the domain, and the removal of ImprovMX have their own approval.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-31 | Created from the owner's two choices: the server receives, and read and reply | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-017 and FR-018: the owner asked for spam control with a ban in the firewall, and for indicators with charts | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-015 and FR-016: the owner asked to manage the mailboxes and the mail server | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-012 to FR-014: the owner asked for spam control, rich text, and attachments | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-008 to FR-011: the owner asked for a rich webmail with the components of the reference template | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-007: the owner asked to see all the mail accounts | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-021 to FR-023: reception in production, with the daily encrypted copy of the mail, which reverses "not copied to another place". The owner approved the list (T-005) | Claude Code for Eduardo Almeida |
