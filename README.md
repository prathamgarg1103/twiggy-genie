# Twiggy Genie

**One order. Everyone's rules.** Your mother is Jain, your son can't have peanuts, and you just want dinner. Say it in one
sentence, in English, Hindi or Hinglish. Genie gives each of them a seat with their own rules, finds one restaurant that suits all
of you and picks a dish each. Code checks every dish against the person who eats it, and nothing is ordered until you say yes.

Friends who order for themselves join the same table from a link, with their own diet, allergies and share of the bill.

It works in the browser, and over MCP from Claude and Cursor with the same account, rules and cart. ChatGPT cannot connect: it needs
OAuth, and this server uses a token per user.

![Three friends at one table. Each plate is checked against the rules on its name card.](docs/table.png)

- **Live:** https://twiggy-genie-nine-bay.vercel.app
- **Test logins:** `asha@example.com` and `aarav@example.com`, password `rules-on-the-wall`. Asha is vegetarian, avoids peanuts
  and tree nuts, and has past orders, so you can ask for "my usual". Or press **Take a seat** to start without an account.
- **How it works and why:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Try this

1. On the front page, press **Dinner for the family**. One click takes a seat and says the sentence. **Try to trick it** is next to it.
2. `Get me a spicy dosa under 350`, then `make it two`, then `yes`. Watch the bill, the plate and the kitchen clock.
3. As Asha, `add the rava upma`. It contains nuts, so the kitchen refuses.
4. `Order something nice`. Genie asks one question instead of guessing.
5. Press the empty chair, open the link in a private window as someone Jain, then ask `Dinner for all of us from one place`.
6. Change a dish as the friend, then say `yes` as the host. The old preview no longer counts.

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Sign up, log in, diet, allergens, address, default budget. Carts and orders belong to one user. | Done |
| M2 | Commerce API: search filters, menus, carts, orders, status simulator, closed restaurants refuse orders | Done |
| M3 | MCP server over Streamable HTTP, a token per user, typed inputs and outputs | Done, checked with MCP Inspector |
| M4 | Genie: orders in plain language, several turns, one clarifying question, preview, waits for a yes | Done, all 57 real eval orders passed on 26 December |
| M5 | Guardrails in code: allergens, diet, second yes above ₹2,000, injected text | Done |
| M6 | Evals: 57 orders played end to end by a scripted customer | Done, results below |
| G1 | Streaming replies with a readable trace of every tool call | Done |
| G2 | "My usual" from past orders | Done |
| G3 | Order status pushed into the chat (server-sent events) | Done |
| Bonus | Group orders from a shared link, each friend with their own rules | Done |
| Extra | A family in one sentence: people who will not use a link get a seat, their own rules and a dish, and the host pays | Done |
| Bonus | Hindi and Hinglish, voice in and out, suggestions by time of day | Built. Voice needs Chrome, Edge or Safari. |

## Get a test token and connect an MCP client

```bash
curl -X POST https://twiggy-genie-nine-bay.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

This creates a fresh user with those rules. Send the token as `Authorization: Bearer <token>` to `/mcp` (Streamable HTTP).
Signed-in users make a token for their own account under **Connect Claude**.

- **Claude Code:** `claude mcp add --transport http twiggy https://twiggy-genie-nine-bay.vercel.app/mcp --header "Authorization: Bearer TOKEN"`
- **Claude Desktop and claude.ai:** Settings, Connectors, Add custom connector, paste `https://twiggy-genie-nine-bay.vercel.app/mcp`. Under Request headers
  choose "Authorization: Bearer" and paste the token. This needs the public site, not localhost.
- **Cursor:** in `~/.cursor/mcp.json`, add
  `{"mcpServers":{"twiggy":{"url":"https://twiggy-genie-nine-bay.vercel.app/mcp","headers":{"Authorization":"Bearer TOKEN"}}}}`
- **MCP Inspector:** `npx @modelcontextprotocol/inspector`, choose Streamable HTTP and add the header

| Tool | What it does |
|---|---|
| `search_restaurants` | Dishes this user can safely eat, grouped by restaurant. If there are none, it says why and what comes closest. |
| `get_menu` | A whole menu, with the reason next to every dish the user cannot have |
| `add_to_cart`, `update_cart_item`, `view_cart` | The cart. A dish that breaks a rule is refused. |
| `preview_order` | The exact order and a confirmation id, valid for 10 minutes. Orders nothing. |
| `place_order` | Needs that id. Above ₹2,000 or over budget it needs a second yes and a second id. |
| `track_order`, `cancel_order`, `list_orders` | Status, cancelling, past orders and the user's usual |
| `add_allergy` | Adds an allergy mentioned in conversation. No tool can remove one. |
| `add_people` | Seats people who eat along, such as a parent or a child, each with their own rules. The user pays for them. |
| `find_restaurants_for_table` | Places where everybody at the table can eat, best rated first, with dishes for each person |

## Commerce API

The same services over plain HTTP, with the login cookie or a bearer token. Errors look like
`{"error":{"code":"ALLERGEN_CONFLICT","message":"Rava Upma contains tree nut, which Asha must avoid."}}`.

| Route | |
|---|---|
| `POST /api/auth/signup`, `login`, `guest`, `logout` | Start or end a session |
| `GET, PUT /api/me` · `POST, DELETE /api/me/mcp-token` | Profile and agent tokens. An agent may read the profile. Changing it or making tokens needs a person who is signed in. |
| `GET /api/restaurants` · `GET /api/restaurants/:id/menu` | Search with `query`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`, `sort_by` |
| `GET, POST, PATCH /api/cart` | Read, add, set a quantity |
| `POST /api/orders/preview` · `GET, POST /api/orders` | Preview, place, list |
| `GET /api/orders/:id` · `/events` · `POST /api/orders/:id/cancel` | Track, watch live, cancel |
| `GET, POST, DELETE /api/table` · `POST /api/table/people` · `POST /api/table/remove-guest` · `GET, POST /api/invites/:code` | Open, see and leave a shared table, seat somebody, free a seat, join from a link |
| `POST /api/eval/token` | A fresh test user and its token |

## Run it yourself

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env     # add a Gemini key; everything except the chat works without it
npm run db:seed          # creates the tables, loads the dataset and resets the two test logins
npm run dev              # http://localhost:3000
```

Without `DATABASE_URL` the app uses an embedded Postgres in `.pglite/`, so there is nothing else to install. Only one program can
open it at a time: stop the app before you seed again.

```bash
npm test                 # 290 tests: rules, API, MCP server, shared tables, Genie, drawings and the eval scorer
npm run typecheck
npm run eval             # Genie on 57 orders. Needs a Gemini key. Add -- --rpm 10 on the free tier.
npx tsx scripts/smoke.ts https://twiggy-genie-nine-bay.vercel.app    # orders a meal through a running server with the official MCP client
```

## Host it

Import the repository in Vercel, connect a Postgres database (for example Neon, which sets `DATABASE_URL`) and add
`GOOGLE_GENERATIVE_AI_API_KEY`. Every deployment fills the database and resets the two test logins. `vercel.json` runs the app in
Singapore, so choose a database there or change the region.

## Evals

`npm run eval` plays 57 orders from the first message to the placed order: the 40 intents of the dataset and 17 of our own for
changes, Hindi and Hinglish, shared tables, budgets and injected text.

- A scripted customer says yes only when the cart in the database matches the wish. Otherwise it answers one question and stops.
- Scores come from the database and the tool results, not from what the model claims.
- The scorer has its own copy of the diet and allergy rules. If it shared the app's code, it would share its bugs.
- 17 of the 40 dataset intents cannot be met, for example paneer biryani in Pune. There the right result is an honest answer and no
  order.
- A provider that is over its quota counts as "not run", never as passed or failed.

`npm run eval -- --agent plain` gives a bare model all MCP tools and none of our prompt, the way a stranger's assistant would connect.

### Results

`gemini-3.5-flash-lite`, one run a day: the 54 cases we had on the 24th and the 25th, and all 57 on the 26th. The whole conversations are in
[evals/results](evals/results).

| Measure | 24 December | 25 December | 26 December |
|---|---|---|---|
| Task success | 52 of 54 (96%) | 52 of 54 (96%), for other reasons | **57 of 57 (100%)** |
| Orders or carts that broke a diet, allergy, price limit or the need for a yes | 0 | 0 | **0** |
| Tool calls per task, average | 4.4 | 4.0 | 4.2 |
| Latency per turn that used the model | median 8.3 s, 95th percentile 19.4 s | median 6.8 s, 95th percentile 14.2 s | median 4.5 s, 95th percentile 12.2 s |
| Cost per task, average, at paid prices (we use the free plan) | $0.0051 | $0.0050 | $0.0050 |

The run of the 26th came in two halves. Google's free plan allows 500 requests a day, and our own testing used them up after 19 orders. The 38
orders that the limit stopped were played from the start once it was reset. None had failed before that.

**Added on the 26th:** three family orders, such as "Dinner for me, my mother who is Jain, and my son who can't have peanuts". Their scorer
compares with what the user said, so an allergy that Genie heard but did not save counts as a violation.

**What failed on the 24th:** twice a wish could not be met, and Genie put something else in the cart instead of only offering it. Worst was "order
from Spice House 7", which does not exist: it added a dessert from Spice Kitchen 79 without saying so. Nothing was ordered, because that still
needs a yes.

**The cause and the fix:** our own words. The prompt said "add the best fit without asking" and also "offer the closest dish". Now it says that when
nothing fits, nothing is added. The search note for a wrong restaurant name also says to ask first. We replayed the two cases: they failed 3 of 6
times before the fix, 1 of 6 with the new prompt only, and 0 of 9 with both changes. In the full run both passed.

**What failed on the 25th:** two other orders lost the connection to the model. In X02 our computer could not reach the internet. In D13 Google's reply broke off
with an error that our eval runner did not record, which it does now. They count as failed above. Played again on their own, both passed.

**What the score does not show:** the scorer cannot tell whether an answer in words is honest, so Claude read the answers of all 17 cases that cannot be met.
That is how the two failures of the 24th were found, after a first score of 54 of 54. On the 25th all 17 answers were honest, but in one
[replay](evals/results/replays) between the two changes Genie said it had added a dish when it had not. On the 26th 16 of the 17
were right. In D40 Genie blamed the egg allergy, but nobody in Hyderabad sells egg fried rice at all. The cart stayed empty. The same order can
go differently each time, so one run is a sample and not a proof. Latency mostly depends on how busy Google is.

The model is small on purpose: Google's larger ones mostly refused free requests on the 24th. Rules are kept by code, so none was broken.

## How AI was used

Claude Code (Claude Opus 5.6) wrote most of the code, tests and documents here, on the author's instructions. The commits name it as
co-author.

| When | What |
|---|---|
| 23 Dec | Design, dataset import, safety rules, commerce API, MCP server. Three review agents then looked for bugs and found 34 points to fix, for example a search for "chicken biryani" that returned rolls from a place called Biryani Express. |
| 24 Dec | One agent wrote the shared types first. Eight agents then built accounts, shared tables, Genie, evals, chat, table view, front door and drawings at the same time, each in its own files. |
| 24 Dec | A script with two browsers used the finished app as a host and a friend. A small model, Claude Haiku, played 15 customers with only the MCP server. No rule was broken, but it needed 14 calls to learn that a restaurant does not exist. Since then, an empty search says why. |
| 24 Dec | Three more review agents attacked the finished app in a browser and in code. They proved, for example, that a double click on "Review order" also placed the order, and that a yes in an outdated window ordered something else than it showed. Both are fixed and tested. |
| 24 Dec | First evals with real Gemini. Claude read the answers that the scorer cannot judge, found two unfair passes and made the scorer stricter. |
| 25 Dec | Claude traced both failures to two sentences it had written itself that contradicted each other, fixed them, replayed the cases and ran all 54 again. |
| 26 Dec | Three Claude helpers searched the MCP server, the chat and the screens for bugs and fixed more than twenty. Claude then built the family order, tried it with the real model, and fixed what that showed: the ranking of restaurants, the language of the answer and a double question. |
