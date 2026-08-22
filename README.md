# Pour Sheet

Paste a wine list, get sales-ready tasting notes back, and export them as a
Word document — powered by Claude.

This is a small full-stack app: a static frontend (`index.html`) and one
serverless backend function (`api/generate.js`) that calls the Claude API.
It's built for Vercel specifically, using Vercel's zero-config convention —
anything in `api/` becomes a serverless function automatically, and
`index.html` is served as-is.

## What you need before deploying

1. **An Anthropic API key.** Go to [console.anthropic.com](https://console.anthropic.com),
   add a billing method, and create an API key under Settings → API Keys.
   This is separate from a claude.ai subscription — it's billed by usage
   (a batch of tasting notes typically costs a few cents).
2. **The current Claude model ID.** Model names change over time, so don't
   guess — copy the exact ID for a Sonnet-tier model from the "Models &
   pricing" page at [platform.claude.com/docs](https://platform.claude.com/docs).
3. **A Vercel account.** Free — sign up at [vercel.com](https://vercel.com).

## Deploying

The easiest path is through GitHub:

1. Push this folder to a new GitHub repository.
2. In the Vercel dashboard, click **Add New → Project**, and import that repo.
   Vercel will detect it as a plain static + serverless project — no build
   configuration needed.
3. Before the first deploy finishes, open **Settings → Environment Variables**
   on the Vercel project and add:
   - `ANTHROPIC_API_KEY` — your key from step 1 above
   - `ANTHROPIC_MODEL` — the model ID from step 2 above
   - `APP_KEY` — optional, see "Locking it down" below
4. Deploy. Vercel gives you a URL like `pour-sheet.vercel.app` immediately;
   you can attach a custom domain later under Settings → Domains.

Alternatively, from the command line with the [Vercel CLI](https://vercel.com/docs/cli)
installed (`npm i -g vercel`): run `vercel` from inside this folder, follow
the prompts to link/create a project, then `vercel env add` for each
variable above, then `vercel --prod`.

## Testing locally

```
npm install
cp .env.example .env   # fill in ANTHROPIC_API_KEY and ANTHROPIC_MODEL
vercel dev
```

`vercel dev` runs the same routing Vercel uses in production, so `/api/generate`
works locally exactly as it will once deployed.

## Locking it down

By default this endpoint is open to anyone who has the URL — fine while
you're the only one using it, but worth knowing before sharing the link
widely, since every request costs a small amount of API usage.

If you set the `APP_KEY` environment variable, the backend will require a
matching `x-app-key` header before it generates anything. To turn this on,
also open `index.html` and set the same value in the line near the top of
the `<script>` block:

```js
var APP_KEY = "your-passcode-here";
```

Be aware this is a **light deterrent, not real security** — because it's a
static site with no build step, that passcode sits in plain text in the
page's source, viewable by anyone who looks. It stops casual bots and
random visitors from running up your bill; it will not stop someone who
specifically goes looking for it. If you eventually want real login-gated
access, that's a bigger step up (a proper auth provider) worth doing only
once real usage justifies it.

## How notes are generated

`api/generate.js` sends your wine list to Claude with a system prompt that
mirrors the same "4 bullets: varietal & origin, production/aging, winery
hook, unique angle" structure used earlier in this conversation, and asks
for blend percentages whenever the model is genuinely confident of them.
Wines the model can't confidently identify come back flagged
`confidence: "uncertain"` and show a "Double-check this one" badge in the
UI, rather than silently inventing specifics.

## Known limitations of this first version

- No rate limiting beyond the optional `APP_KEY` check — a determined bad
  actor could still run up API costs. Fine for internal/low-traffic use;
  worth revisiting if this gets a public link with real traffic.
- No saved history — each session is stateless; nothing is stored between
  visits.
- The `.docx` export is hand-built in the browser (a minimal ZIP/XML writer,
  no library) rather than using a full docx toolkit, so formatting is
  intentionally simple: headings, wine names, and bullet lists only.
