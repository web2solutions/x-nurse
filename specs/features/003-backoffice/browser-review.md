# Desktop browser review — 003/T-019

Date: 2026-11-30.

T-019 asks for one run on each of the two latest desktop releases of Chrome, Firefox, Safari, and Edge. This machine does not have that set, so T-019 stays unchecked.

| Browser | Installed | Ran |
| --- | --- | --- |
| Chrome 158.0.8127.107 | yes, one release | yes. Headless `--dump-dom` of `apps/backoffice/dist/index.html` exited 0 and showed `noindex`, the title, and the Sign in button. |
| Firefox 153.0.1 | yes, one release | yes. Headless `--screenshot` of the same file exited 0 and showed the heading "x-nurse backoffice" and the Sign in button. |
| Safari 26.5.2 | yes, one release | no. An AppleScript session timed out and did not return the page. |
| Edge | not installed | no |
| Second-latest Chrome, Firefox, Safari, and Edge | not installed | no |

The page under test was the Vite production build of the backoffice shell, opened as a `file://` URL.
