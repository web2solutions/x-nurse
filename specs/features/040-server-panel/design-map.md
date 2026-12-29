# Design map 040: which component of the kit each part uses

- **Status:** Approved on 2026-12-29, with FR-023 (XNU-547, decision 0080)

All components of the template are in `packages/ui/src/components/kit/`, for the panel now and for the product later.

## Used by the panel

| Panel | Component of the kit | What stays from the panel |
| --- | --- | --- |
| Frame and navigation | Sidebar, separator, button | Addresses, names, focus, and position of each screen |
| `Card` | Card, header, title, action, content | The name of the region |
| `Chip` | Badge | The word beside the color |
| Buttons and links that act | Button: default, outline, link, icon, small | Names and actions |
| Fields | Input, native select | Labels; the checkbox and the range stay native |
| `Tabs` | Button group | `aria-pressed`, because each choice filters and has no panel of its own |
| Tables | Table, header, body, row, head, cell | Order, identifiers, and regions that scroll by keyboard |
| `Dialog`, `Confirm` | Dialog | The code of the phone |
| `Summary` | Dialog at the side or on the whole screen | The address keeps the mode |
| `NoticeBar`, outage | Alert | Roles |
| `Empty`, `Loading` | Empty, spinner | Words |
| Charts, uptime, sizes, ladder, logs | Card and button around them | D3 and the drawings |
| pg-view, flags | None | All |

## Kept for the product

The other components of the kit are not in the page of the panel. An application adopts them with its own spec.

| Group | Before its first use |
| --- | --- |
| Drawer, notifications, one-time code, resizable, scroll area, select | They add styles while the page is open; the page has to give them its nonce, or its policy refuses them |
| Chart | It does not replace the charts of FR-003 |
| Messages, attachment, bubble, questionnaire | They need a conversation in the product |
