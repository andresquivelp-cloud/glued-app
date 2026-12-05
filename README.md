# Altura (app.getglued.co)

The Sales part of Altura, live. Sign-in is Google only, for the people in `ALLOWED_EMAILS` (all on getglued.co).

## How it fits together

- `/` serves the Sales screens. They are built from the prototype by `build_app.py` and sit in `bundle/`, sealed with AES-256-GCM. `BUNDLE_KEY` opens them, so the public repo holds nothing readable.
- Numbers live in one JSON document in the private Vercel Blob store (`glide/sales-daily.json`), one entry per day and channel, with a daily backup in `glide/backups/`.
- `POST /api/refresh` (the refresh button), `POST /api/v1/sync` (Grokbot) and the 6:00 job in `vercel.json` pull Smartlead into it.
- Grokbot writes with `POST /api/v1/days` and the `GLIDE_API_TOKEN`. Signed in, `/api-docs` explains the fields.

## Environment

| Name | What |
| --- | --- |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET` | Google sign-in |
| `ALLOWED_EMAILS` | Who can log in, comma separated |
| `BUNDLE_KEY` | Opens `bundle/` |
| `BLOB_READ_WRITE_TOKEN` | The private Blob store |
| `GLIDE_API_TOKEN` | Grokbot's bearer token |
| `CRON_SECRET` | The daily job |
| `SMARTLEAD_API_KEY` | Smartlead, for sends, positives and inbox health |
| `CALENDLY_API_TOKEN`, `CALENDLY_DS_API_TOKEN` | Calendly, Glued and Digital Socios workspaces, for booked calls (every refresh) |
| `DIRECT_INVITE_CALLS` | First calls booked with a direct invite, not Calendly, by month and brand: `{"2026-05": {"glued": 4, "ds": 1}}`. Every refresh stores them as calls with no channel |
| `FINANCE_SEED_DS` | Optional. Digital Socios finances (built from its Monarch household), gzip + base64, read once into Andrés's private file. Without it he loads the file once from Finances with Digital Socios picked |
| `COMMISSION_RATES` | The share of a won deal each person earns, as `person:percent,person:percent`. Pay, so it is not in the code or the bundle. Andrés and David see every rate in a deal window; anyone else sees only their own. Without it no commission shows |
| `ASANA_TOKEN` | Client Projects: lets Refresh pull the "All Projects" portfolio from Asana. Until it is set, the page shows the sealed copy pulled on Dec 4 |
| `EXPLEE_API_KEY` | Explee (its API has no sending numbers yet) |

## Local

`GLIDE_DEV_USER=andres@getglued.co npm run dev` skips Google (development only) and keeps data in `.data/`.
