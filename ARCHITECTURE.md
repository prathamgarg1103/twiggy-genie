# Architecture

Twiggy Genie is one Next.js app with three faces: a commerce API, a remote MCP server and a chat agent. All three
call the same service functions, so a rule is written once and holds everywhere.

```mermaid
flowchart TB
  subgraph Clients
    Web["Web app<br/>chat, table, bill"]
    Claude["Claude, Cursor,<br/>MCP Inspector, graders"]
  end

  subgraph App["Next.js app"]
    REST["REST routes<br/>app/api"]
    Genie["Genie<br/>src/genie"]
    MCP["MCP server, Streamable HTTP<br/>app/mcp, src/mcp"]
    Services["Services<br/>src/services"]
    Rules["Rules and order clock<br/>src/domain"]
  end

  Model["Gemini"]
  DB[("Postgres")]

  Web -- "login cookie" --> REST
  Web -- "text in, stream out" --> Genie
  Claude -- "bearer token" --> MCP
  Genie -- "the user's own token" --> MCP
  Genie <--> Model
  REST --> Services
  MCP --> Services
  Services --> Rules
  Services --> DB
```

Genie has no private door into the shop. It is an MCP client like Claude or Cursor and holds only the user's own token.

## The rule that matters: the model proposes, code decides

A language model can be talked into things. So nothing that could hurt the user depends on a prompt.

| Promise | Where it is kept |
|---|---|
| No dish breaks a diet or an allergy | `dishViolations()` in `src/domain/rules.ts`. Search, menu, cart, preview and order all call it. |
| No order without a preview of exactly that order | `placeOrder()` needs an unused confirmation id that still matches the cart |
| Two yeses above ₹2,000 or over budget | `placeOrder()` returns a *new* id the first time and orders nothing |
| The model cannot order at all in Genie | It is never given `place_order`. `src/genie/confirm.ts` recognises a plain yes and code makes the call. |
| Text hidden in restaurant data does nothing | Descriptions never leave the database. Names are the only free text a model sees. |
| One user never reaches another's data | No tool or route takes a user id. It always comes from the token. |

### Why the confirmation id lives in code

If the check were a sentence in the prompt ("always ask before ordering"), a clever menu text or a confused model could
skip it, and we would only find out afterwards. As a database row it cannot be skipped. The id is random, lasts
10 minutes, works once, belongs to one user, and is tied to a fingerprint of exactly what the user was shown: dishes,
quantities, prices, address and budget. If any of that changes, the id no longer matches and the user sees a new preview.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Genie
  participant T as Twiggy (MCP)
  U->>G: Six dosas please
  G->>T: search_restaurants, add_to_cart
  G->>T: preview_order
  T-->>G: conf_A, ₹2,058, valid 10 minutes
  G-->>U: The ticket. Place it?
  U->>G: yes
  Note over G: Code sees a plain yes. No model call.
  G->>T: place_order(conf_A)
  T-->>G: RECONFIRMATION_REQUIRED, conf_B
  G-->>U: That is above ₹2,000. Still go ahead?
  U->>G: haan, kar do
  G->>T: place_order(conf_B)
  T-->>G: PLACED
```

The second step hands out a new id on purpose. If the network repeats the first call, the old id cannot place the order.

### What the id cannot prove

It proves that this exact order was shown, not that a person agreed. In Genie that gap is closed, because code reads the yes itself.
Another MCP client, such as Claude, could confirm on its own. There we can only ask it to ask: the tool descriptions say so, the
second question comes with its own id, and `destructiveHint` tells the client that this tool needs care.

## Asking or acting

Every message takes one of three paths. The first two are code and use no model at all (`runTurn()` in `src/genie/turn.ts`).

```mermaid
flowchart LR
  M["A message"] --> Y{"Plain yes to<br/>a live preview?"}
  Y -- yes --> P["Code calls<br/>place_order"]
  Y -- no --> R{"Review button?"}
  R -- yes --> V["Code calls<br/>preview_order"]
  R -- no --> L["The model talks,<br/>searches, fills the cart"]
  L -- "asked something" --> Q["ask_user: one question,<br/>turn ends"]
  L -- "changed the cart" --> V
```

**Act** when the request gives anything to go on: a dish, a cuisine, a price, a spice level, a time or a mood. Adding to the
cart is cheap to undo and orders nothing, so a good guess beats a question.

**Ask** only when nothing narrows the request ("something nice"), when "make it two" has nothing to refer to, or when the only
way forward would throw away a cart from another restaurant.

The model makes that judgement, but code keeps it honest:

- Asking is a tool, `ask_user`. Calling it ends the turn, so Genie cannot ask and act in one breath.
- If the last reply asked, the next turn does not have that tool, so Genie has to act on the answer.
- After every cart change, code adds the preview and "Shall I place the order?". The model cannot forget it, and because code says it
  last, a yes always answers that question and no other.
- The browser sends along which preview it is showing. A yes from an outdated window shows the order again instead of placing it, and
  a fresh "Place order" button rests for a second, so a double click never counts as a yes.

## One table, everyone's rules

A shared table is one cart that becomes one order from one restaurant. Everybody at it is a full user with their own rules.

| Question | Answer |
|---|---|
| Whose rules apply to a dish? | Those of the person who eats it. For a dish to share: the strictest diet at the table and everyone's allergens. |
| Who may do what? | Guests add and change their own dishes. Only the host chooses for others, switches the restaurant, orders and cancels. |
| Who pays what? | Your own dishes plus an equal part of the shared ones, in whole rupees. The host pays what does not divide. |
| Whose budget counts? | Each person's share against their own budget. Others learn *who* is over, never the amount of the budget. |
| What if a friend changes a dish after the preview? | The fingerprint no longer matches, `place_order` answers `CART_CHANGED`, and the host sees a new preview. |

A parent or a child will not use a link, so the host can seat them: in one sentence to Genie (`add_people`) or by hand. They become users
without a login (`seated_by_host`), so every rule above holds for them as for anybody else. Two things differ. The host pays their share,
and naming them again can add a rule but never remove one. A seat is better than a stricter search: with one filter for all, everybody
would have to eat what the strictest person eats.

Someone eating alone is a table for one, so there is no second code path to keep in step.

Two people can press buttons at the same moment, so changing a cart and placing an order lock two rows, always in this order: your own
user row, then the table (`lockParty()`). Only a host who frees a seat locks a friend's row as well, also before the table. People can
wait for each other, but never in a circle. Cancelling needs only your own row, because only you can cancel your order.

## Data model

```mermaid
erDiagram
  restaurants ||--o{ dishes : serves
  users ||--o{ tokens : "logs in with"
  users ||--o{ cart_items : "will eat"
  dishes ||--o{ cart_items : "is in"
  users }o--o| dining_tables : "sits at"
  users ||--o{ confirmations : "was shown"
  confirmations ||--o| orders : "allowed"
  users ||--o{ orders : places
  orders ||--|{ order_items : contains
  users ||--o| chats : "talked to Genie"

  users { uuid id text diet text[] allergens int budget uuid table_id bool seated_by_host }
  cart_items { uuid user_id "who eats it" text dish_id bool shared int quantity }
  confirmations { text id text fingerprint bool acknowledged timestamptz expires_at timestamptz used_at }
  orders { text id text confirmation_id "unique" int total timestamptz placed_at timestamptz cancelled_at }
  order_items { text order_id uuid eater_id text name int price int quantity }
```

- `orders.confirmation_id` is unique, so the database itself refuses a second order for the same yes.
- `order_items` copies names and prices. A menu change never rewrites an old bill.
- Tokens are stored only as SHA-256 hashes and passwords with scrypt, so a leaked database opens no accounts.
- `restaurants.description` is kept because the dataset has it, but no route or tool returns it: eight of them contain hidden instructions.

## Order status without a worker

There is no background job. An order stores when it was placed, its preparation and travel minutes, and when it was
cancelled. `statusAt()` works out the stage from the clock whenever someone looks. It cannot drift or get stuck, and it needs
no server that is always on. The demo clock runs ten times faster than real life (`SIMULATION_SPEED`).

## Trade-offs

| Choice | Why | What it costs |
|---|---|---|
| Next.js app, API and MCP server in one deployment | One thing to run and one set of rules | They scale together |
| MCP without sessions: each request brings its token and gets its own server | Any serverless instance can answer | A few extra queries per call, and the server cannot push messages |
| Search loads one city's dishes (about 500) and filters them in code | The safety check is the same function everywhere, and `filtered_out` can say which rule removed what | With a real catalogue, price and cuisine would move into SQL first |
| The shared table is polled every 3 seconds, only order status is pushed (SSE) | Six people at a table do not need more, and there is no socket server to run | A friend's change can appear 3 seconds late |
| The browser sends only new text and the id of the preview it shows. The conversation comes from the database. | Nobody can forge a tool result or a preview, and a reload loses nothing | Two writes and a read per message |
| Embedded Postgres (PGlite) when no database is set | Runs after `npm install`, same SQL as production | One process at a time, so stop the app before seeding |
| No fallback model | A silent switch would make the evals meaningless | When the model is down, Genie says so. The cart, the review button and a yes keep working. |
| The login limit counts per email | Stops password guessing without storing IP addresses | A stranger can lock an email out for 15 minutes |
| Addresses are not looked up on a map | No extra service or key | Travel time is measured from the city centre |

The tests run on a single database connection, so they cannot show what happens when people act at the same moment. That was checked by
hand on the live site with Postgres on 24 December: one confirmation id sent ten times at once made one order, eight friends rushing
for five free chairs filled exactly five, and a host and five guests changing one bill together lost no dish. Heavy load was not tested.
