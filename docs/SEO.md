# Search notes

What people look for around this library, and what the site does about it.

## What people type

Measured on 28.12.2026 in Google Trends: average interest over 12 months, worldwide. Numbers compare only inside one group, they are not counts of searches. 0.0 means less than Google shows, not that nobody searches.

| Group | Phrase | Interest | Related searches |
|---|---|---|---|
| 1 | react native zoom | 29.6 | For scale |
| 1 | react native icloud | 2.4 | For scale |
| 1 | react native actioncable | 0.0 |  |

Google shows nothing for "react native actioncable": few people search, and they look for a precise answer. So the pages answer questions (a token, reconnects, Jest) and there is no reason to write many general ones. The name of the library stays "React Native ActionCable", in one word as Rails developers type it.

## Where each phrase is answered

| Phrase | Page |
|---|---|
| react native actioncable, rails actioncable react native | Introduction |
| actioncable auth token, actioncable reconnect | Auth token and reconnects (`docs/guides/auth-and-reconnect.md`) |
| mock actioncable jest | Testing |

## Rules the build checks

`website/plugins/seo.js` stops the build when a page has no title or description of its own, a title over 65 characters, a description outside 110 to 160, no line in `website/static/llms.txt`, or when that file links to a page that does not exist. `yarn typecheck:docs` checks the code samples of the guides against `src/`.

A new guide: a file in `docs/guides`, an entry in `PAGES` of `website/scripts/sync-docs.mjs`, a line in `website/static/llms.txt` and a link in the footer (`website/docusaurus.config.*`). It starts with the answer, has an "Updated" line with the date, and may end with a "Questions" section, which becomes structured data.

The guide names versions of Rails and React Native. Check them again when Rails changes `actioncable/lib/action_cable/connection`.
