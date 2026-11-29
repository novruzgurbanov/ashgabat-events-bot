# What changed and why

Review and rework of the volunteer's bot (https://github.com/VVS8002/ashgabat-events-bot, last commit `164ca8d`), done 30 Nov 2026 on the local branch `cloudflare-worker`. Nothing has been pushed to the volunteer's GitHub.

## 1. What I found in the volunteer's code

**Safe to use.** I read every file before running anything:
- no hidden tokens, in the files or in the git history;
- no install scripts, no unusual network calls, no `eval`/`subprocess`;
- every network call goes to Telegram or to `www.ashgabatevents.com`.

The code was careful and well tested: it escaped HTML, allowed only links to our own site, stripped hidden Unicode characters, bounded its cache, detected cursor loops, and pinned its dependencies. I kept all of that.

**It could not run on Cloudflare as written.** It's a Python program that has to stay running:
- long polling through aiogram;
- a SQLite file on disk;
- an in-process scheduler (APScheduler).

Cloudflare Workers have no always-on process and no local disk. Cloudflare's Python Workers can't run aiogram, aiosqlite or APScheduler either. The free plan also gives each request only 10 ms of CPU, which is tight for Python's start-up.

So I ported it to TypeScript with the same module layout (`config`, `feed`, `models`, `ordering`, `render`, `keyboards`, `service`, `handlers`, `digest`, `storage`) and the same behaviour. The Python and Docker files are removed on this branch; they remain in the git history (`main`, commit `164ca8d`).

**Bugs against our feed contract** (`docs/PUBLIC_EVENTS_FEED.md` in the site repo):

| # | Problem | Effect | Fixed |
|---|---|---|---|
| 1 | `category` was required, but the feed allows `null`. | Any event without a category was silently dropped. | Kept; such events appear in period lists, just not under a category. |
| 2 | Language was hard-coded to `ru`. | No Turkmen or English, although the site and feed have all three. | Full ru/tk/en: buttons, texts, dates and prices from the feed, and links to the page in that language. |
| 3 | Events that had already started weren't marked. The feed keeps an event up to 3 hours after its start, plus multi-day events in progress. | The digest could present a started event as upcoming. | Marked "▶️ Уже идёт" / "Eýýäm başlandy" / "Already started". |
| 4 | `429`/`503` and `Retry-After` from the feed were ignored. | Every button press retried at once. | The bot pauses for `Retry-After` (max 10 min) and shows the last good data with a warning, or an error. It never treats a failure as "no events". |
| 5 | Redirects from the feed were refused. | Any future canonical-URL redirect from the site would break every request. | Redirects followed, but only within `www.ashgabatevents.com`. |
| 6 | Its README said old messages (over 48 h) are re-sent as new, but the code only logged the "can't be edited" error. | Tapping a button under an old digest did nothing. | The bot now sends a new message instead. |
| 7 | No channel posting at all. | It couldn't post to @ashgabat_events. | Optional daily channel post (off until you set `CHANNEL_ID`). |

## 2. What the bot does now

- **Private chat:**
  - menu with Today / Tomorrow / Weekend / This week;
  - 🗂 Categories (built from current events);
  - 🌐 Language, and 🔔 subscribe / 🔕 unsubscribe;
  - five events per page with Back/Next;
  - `/start`, `/help`, `/menu` and `/stop`.
- **Groups:** ignored, as before.
- **Daily digest** of today's events for subscribers, in their language. It runs between 09:00 and 11:55 Ashgabat time, every 5 minutes, up to 30 messages per run. Each subscriber gets it once a day. If the site is down, it waits instead of sending "nothing today".
- **Channel post** (optional): today's events in one message, once a day, with an "All events on the site" button.
- **Recurring events** are shown once, at their next date, the same way the site shows them.
- **Data sources:** only the public feed `https://www.ashgabatevents.com/api/public/v1/events`. No database access to the site. Results are cached for 5 minutes, like the site's CDN.
- **Stored data:** only subscribers' chat number, language and last digest date, plus the date of the last channel post. No messages and no names.

## 3. How it runs on Cloudflare

| Piece | What it is |
|---|---|
| `src/index.ts` | Entry point. `POST /telegram` receives messages from Telegram. `GET /setup` connects Telegram to the bot. `GET /` is a health check. A 5-minute **Cron Trigger** runs the morning digest. |
| Webhook security | Every call to `/telegram` must carry Telegram's `X-Telegram-Bot-Api-Secret-Token` header. It's compared in constant time; anything else gets `401`. Bodies over 1 MB are refused. |
| The secret | Calculated from the bot token (HMAC-SHA256), so you manage only one secret, `BOT_TOKEN`, stored with `wrangler secret put`. Nothing secret is in the repo. |
| Database | Cloudflare **D1**. Schema in `migrations/0001_init.sql`. |
| Free-plan limits | At most 50 outgoing requests per run (enforced in code). Database updates are batched into single statements. |

## 4. Testing done

- **Type check:** clean.
- **Unit tests:** 26 tests, all passing. They cover the feed client, parsing, sorting, rendering and HTML safety, keyboards, storage (on a real SQLite file using the same migration), handlers, digest and channel logic, and webhook security.
- **Build:** `wrangler deploy --dry-run` builds fine, 13 KB gzipped.
- **Live run against the real site** (`wrangler dev`, with a stand-in for Telegram so no real bot was involved):
  - every menu path in ru, tk and en;
  - categories;
  - paging;
  - subscribe and language switch;
  - an old uneditable message;
  - bad button data;
  - a group message;
  - the cron digest, sent once and not repeated, and skipped outside the morning window;
  - the channel post: 3,851 characters, under Telegram's 4,096 limit, posted once a day.
- **Found by the live run:** the code first used a fetch option (`redirect: "error"`) that Cloudflare's runtime doesn't support, although Node accepts it. That would have broken every Telegram call in production. Fixed.
- **Not tested yet:** the real Telegram bot and a real deployment. They need your token and Cloudflare login, so they happen when you follow SETUP.md.

## 5. Things to know (risks and limits)

1. **The site and Telegram are blocked in Turkmenistan** (DNS and SNI). People there need a VPN for Telegram anyway, but "Details on the site" links may not open even for them. The bot shows all the key information (date, time, place, price) in the message itself, so it's still useful. I didn't try to work around the block.
2. **The Turkmen texts should be checked by a native speaker** before launch. They're all in `src/i18n.ts`, in one table.
3. **The 10 ms CPU limit** on the free plan. Today's feed (about 70 events) is far inside it. If the site grows to several hundred upcoming events and the logs show "Exceeded CPU", the $5/month Workers plan removes the problem.
4. **Digest capacity** is about 1,000 subscribers a day at the current settings. Raising `DIGEST_BATCH` or moving to the paid plan increases it.
5. **The language choice is remembered only for subscribers.** For others the bot follows the language of their Telegram app each time they press `/start`. This is deliberate: it stores nothing about people who don't subscribe.
6. **`/setup` is a public address.** It can only point Telegram at the bot's own address, with the correct secret, so opening it is harmless. Per-version preview addresses are switched off (`preview_urls = false`) so it can't be pointed at one. If you later add a custom domain, turn off the `workers.dev` address at the same time.
7. **Anti-flood protection** (one button press per second per person) is best-effort, because Cloudflare may run several copies of the bot.
8. **The volunteer's Docker/VPS version is gone on this branch.** If you'd rather run the original Python bot on your own server, it's still on `main` and works there, but it has the bugs listed above.

## 6. Who did the work

- **Review, design, all fixes after the port, live testing and these documents:** Claude (Claude Code).
- **The TypeScript port and its tests:** Codex CLI, model `gpt-6.1-sol` at high reasoning effort, from a written spec. Claude reviewed the whole diff and fixed:
  - the redirect option;
  - link normalisation;
  - error logging that dropped useful details;
  - re-registering the webhook after a token change;
  - preview URLs.
