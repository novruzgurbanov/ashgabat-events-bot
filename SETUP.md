# Setting up the Ashgabat Events bot

This guide takes you from nothing to a bot that runs on Cloudflare 24/7. You don't need a server. Plan for about 30 minutes.

**What you'll have at the end:**
- a Telegram bot that answers people in private chats, in Russian, Turkmen or English;
- a daily digest at about 09:00 (Ashgabat time) for people who subscribe;
- optionally, a daily post with today's events in your channel.

**Before you start:**
- a computer with Windows and PowerShell (you already have this);
- Node.js. To check, open PowerShell and run `node -v`. If it prints a version (v20 or newer), you're fine. If not, install the "LTS" version from https://nodejs.org;
- a free Cloudflare account. Sign up at https://dash.cloudflare.com/sign-up if you don't have one.

**Rule for the whole guide:** the bot token is a password. Never paste it into a chat, an email, a file in this folder or a screenshot. You'll type it in exactly one place (step 7).

---

## 1. Create the bot in Telegram

1. In Telegram, open **@BotFather** (it has a blue check mark).
2. Send `/newbot`.
3. Enter a display name, for example `Ashgabat Events`.
4. Enter a username that ends in `bot`, for example `AshgabatEventsBot`.
5. BotFather replies with a **token**. It looks like `1234567890:AAH...`. Keep that chat open; you'll copy the token in step 7.
6. Optional: send `/setdescription` and `/setuserpic` to BotFather to add a description and a logo.

> If the volunteer already created a bot, still make your own here, so that only you control the token.

## 2. Open the project folder in PowerShell

```powershell
cd D:\Projects\ashgabat-events-bot
```

## 3. Install the tools the project needs

This downloads Cloudflare's `wrangler` tool and the test tools into this folder. Run it once:

```powershell
npm install
```

## 4. Log in to Cloudflare

```powershell
npx wrangler login
```

A browser window opens. Log in and click **Allow**. You can then close that browser tab.

## 5. Create the database

The bot stores only two things: who subscribed to the digest (their chat number and language) and the date of the last channel post.

```powershell
npx wrangler d1 create ashgabat-events-bot
```

1. The output contains a line like `database_id = "1a2b3c4d-..."`. Copy that value, without the quotes.
2. If wrangler asks whether it should add the database to your config for you, answer **No** (it's already there).
3. Open `wrangler.toml` in Notepad:

```powershell
notepad wrangler.toml
```

4. Find `REPLACE_WITH_ID_FROM_wrangler_d1_create`, replace it with the value you copied, then save and close.

Then create the tables. Answer **y** if it asks to confirm:

```powershell
npm run db:migrate
```

## 6. Put the bot online

```powershell
npm run deploy
```

- The first time, wrangler may ask you to choose a `workers.dev` subdomain. Pick any short name, for example `ashgabatevents`.
- At the end it prints the bot's address: `https://ashgabat-events-bot.<your-subdomain>.workers.dev`. Write it down; this guide calls it **BOT-URL**.

## 7. Give the bot its token

```powershell
npx wrangler secret put BOT_TOKEN
```

When it asks for the value, paste the token from BotFather and press Enter. The token is stored encrypted at Cloudflare and never appears in this folder.

## 8. Connect Telegram to the bot

Open **BOT-URL/setup** in your browser, for example `https://ashgabat-events-bot.ashgabatevents.workers.dev/setup`.

You should see text that includes `"ok":true` and `"webhook_url":"https://.../telegram"`.

You can open this page again at any time; it's safe. If it shows `"ok":false`, wait a minute and reload. If it still fails, see "If something goes wrong" below.

## 9. Try it

1. In Telegram, find your bot by its username and press **Start**.
2. You should see a menu: Today / Tomorrow / Weekend / This week / Categories / Language / Subscribe.
3. Press **Today**. You should see today's events from the site.

The bot answers in the language of the person's Telegram app (Russian, Turkmen or English; Russian for anything else). People can switch with the 🌐 button.

## 10. Optional: the daily post in your channel

Do this only when you're ready for the bot to **post automatically every morning** in the channel.

**First, try it with a test channel:**
1. In Telegram, create a new **public** channel with a temporary username, for example `@ae_bot_test_123`.
2. Open the channel → its name → **Administrators** → **Add admin** → choose your bot. Give it only **Post messages**, then save.
3. Open `wrangler.toml` in Notepad and set `CHANNEL_ID = "@ae_bot_test_123"`. Save, then run:

```powershell
npm run deploy
```

4. The bot posts between 09:00 and 11:55 Ashgabat time, checking every 5 minutes. If you deploy inside that window, the post appears within 5 minutes; otherwise it appears the next morning. It posts once a day, and not at all on a day with no events.

**Then switch to the real channel:**
1. Add the bot as an admin of **@ashgabat_events** in the same way (only **Post messages**).
2. In `wrangler.toml`, set `CHANNEL_ID = "@ashgabat_events"`, then run:

```powershell
npm run deploy
```

3. Delete the test channel.

To turn channel posts off again, set `CHANNEL_ID = ""` and run `npm run deploy`. The language of channel posts is `CHANNEL_LANG` (`ru`, `tk` or `en`).

---

## How to check that it's alive

- **Quick check:** open **BOT-URL** in a browser. It should say `Ashgabat Events bot is running`.
- **Telegram connection:** open **BOT-URL/setup**.
  - `pending_update_count` should be 0 or close to it.
  - `last_error_message` should be `null`, or show an old date in `last_error_date`.
- **Live log (what the bot is doing right now):**

```powershell
npx wrangler tail
```

  Press the bot's buttons in Telegram and watch the lines appear. Press Ctrl+C to stop. Every morning you'll also see lines like `Digest tick { sent: ... }`.
- **Cloudflare dashboard:** https://dash.cloudflare.com → **Workers & Pages** → **ashgabat-events-bot** → **Metrics** and **Logs**.
- **Number of subscribers:**

```powershell
npx wrangler d1 execute ashgabat-events-bot --remote --command "SELECT lang, COUNT(*) FROM subscribers GROUP BY lang"
```

## If something goes wrong

| What you see | What to do |
|---|---|
| BOT-URL says `bot is not configured` | The token is missing or mistyped. Repeat step 7. |
| `/setup` shows `"ok":false` | The token is wrong, or Telegram is briefly unavailable. Repeat step 7, wait a minute, and open `/setup` again. |
| The bot doesn't answer in Telegram | Open `/setup` again; it re-connects automatically if something changed. Then check `npx wrangler tail` while you press **Start**. |
| The bot says it couldn't get data from the site | ashgabatevents.com was down or slow. The bot tries again on the next button press. |
| No channel post in the morning | Check that the bot is an admin of the channel with **Post messages**, and that `CHANNEL_ID` is spelled exactly like the channel's @username. |
| Errors mentioning "D1" or "no such table" | Run `npm run db:migrate` (step 5). |

## If the token leaks

1. In @BotFather send `/revoke`, choose the bot, and copy the new token.
2. Run `npx wrangler secret put BOT_TOKEN` and paste the new token.
3. Open **BOT-URL/setup** once. It re-registers the bot with the new secret.

## Updating the bot later

After someone changes the code:

```powershell
git pull
```

```powershell
npm install
```

```powershell
npm run db:migrate
```

```powershell
npm run deploy
```

`db:migrate` does nothing if there are no new database changes, so it's safe to run every time.

## Cost and limits (free plan)

All of this fits Cloudflare's free plan:
- 100,000 requests a day;
- 5-minute cron checks;
- the D1 database.

At the current settings, the morning digest reaches about **1,000 subscribers a day**: 30 messages every 5 minutes between 09:00 and 11:55. If the bot grows beyond that, ask a developer to raise `DIGEST_BATCH` or move to the $5/month Workers plan.

**Changing the digest time** means editing two places that must match: `crons` in `wrangler.toml`, which uses UTC (Ashgabat minus 5 hours), and `DIGEST_START_HOUR` in `src/digest.ts`. Ask a developer.

## Good to know

- ashgabatevents.com and Telegram are blocked inside Turkmenistan without a VPN. The bot shows the event information in Telegram itself, but the "Details on the site" links may not open there.
- The bot reads events only from the site's public feed. It has no access to the site's database.
