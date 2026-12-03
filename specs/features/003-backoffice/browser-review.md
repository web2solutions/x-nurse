# Desktop browser review — 003/T-019

Date: 2026-12-03.

On 2026-12-03 the owner set the MVP gate to the two latest desktop Chrome releases. Firefox, Safari, and Edge stay in NFR-003 and are not part of this gate. T-019 is checked for Chrome only.

The page is the Vite production build of the backoffice shell, `apps/backoffice/dist/index.html`, opened as a `file://` URL. A run counts only when the browser returns the page and the text contains `noindex` and `Sign in`.

| Browser | Result |
| --- | --- |
| Chrome 158.0.8127.107 | Ran. Headless `--dump-dom` exited 0 and showed `noindex`, the title, and Sign in. This is the current stable release. |
| Chrome 157.0.8103.78 | Ran. Chrome for Testing `--dump-dom` exited 0 with the same text. This is the previous stable milestone. |
| Firefox 161.0.1 | Did not finish. The official macOS build, started headless from its disk image, timed out and returned no page. |
| Firefox 160.0.1 | Did not finish. Same timeout. |
| Firefox 153.0.1 | Ran earlier from `/Applications`. It is not one of the two latest releases. |
| Edge 158.0.4370.45 | Ran. The official package, started headless, exited 0 and showed `noindex` and Sign in. |
| Edge 152.0.4191.53 | The stable channel lists this older build, and it has no macOS package to download. |
| Safari 26.5.2 | Installed. `safaridriver --enable` stopped because it requires an administrator password. No page was returned. A second Safari release cannot be installed beside this one. |

Chrome is the only pair in which both latest desktop releases returned the page.
