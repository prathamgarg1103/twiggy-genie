import { APICallError, readUIMessageStream, simulateReadableStream, type LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { maxDuration } from "../app/api/chat/route";
import type { Db } from "../src/db/client";
import { pendingConfirmation, PREVIEW_REQUEST } from "../src/genie/confirm";
import { clearMessages, loadMessages } from "../src/genie/history";
import { genieModel } from "../src/genie/model";
import { runTurn } from "../src/genie/turn";
import type { GenieMessage, ToolName } from "../src/genie/types";
import { addToCart, viewCart } from "../src/services/cart";
import { placeOrder, previewOrder } from "../src/services/orders";
import { joinAsGuest, openTable } from "../src/services/table";
import { issueToken, userForToken, type User } from "../src/services/users";
import { findDish, freshDb, makeUser } from "./helpers";

/** One model reply: words, or tool calls, or a failure after some words, or an end that is not the model's own. */
type Step = string | [ToolName, object][] | { failAfter: string } | { cutOffAfter: string };

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 10, text: 10, reasoning: 0 },
};

/** A model that follows a script. After the last step it repeats that step. */
function scripted(...steps: Step[]) {
  let turn = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const step = steps[Math.min(turn++, steps.length - 1)]!;
      const words = typeof step === "string" ? step : "failAfter" in step ? step.failAfter : "cutOffAfter" in step ? step.cutOffAfter : "";
      const calls = Array.isArray(step) ? step : [];
      const chunks: unknown[] = [{ type: "stream-start", warnings: [] }];
      if (words) chunks.push({ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: words });
      if (typeof step === "object" && "failAfter" in step) {
        chunks.push({ type: "error", error: new Error("quota exceeded: secret detail") });
      } else {
        if (words) chunks.push({ type: "text-end", id: "t" });
        calls.forEach(([toolName, input], i) =>
          chunks.push({ type: "tool-call", toolCallId: `c${turn}-${i}`, toolName, input: JSON.stringify(input) }),
        );
        const unified = calls.length > 0 ? "tool-calls" : typeof step === "string" ? "stop" : "error";
        chunks.push({ type: "finish", finishReason: { unified, raw: undefined }, usage });
      }
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) };
    },
  });
}

let db: Db;
let user: User;
let token: string;
let dish: Awaited<ReturnType<typeof findDish>>;

beforeAll(async () => {
  db = await freshDb();
  dish = await findDish(db, "r.city = 'Bengaluru' AND r.is_open AND d.veg_type = 'veg' AND d.price BETWEEN 150 AND 300");
});

async function signIn(overrides: Parameters<typeof makeUser>[1] = {}) {
  user = await makeUser(db, overrides);
  token = await issueToken(db, user.id, "session");
}
beforeEach(() => signIn());
afterEach(() => vi.restoreAllMocks());

/** What the browser sends along: the id of the preview in the last reply. */
const onScreen = async (userId: string) => pendingConfirmation(await loadMessages(db, userId))?.id ?? null;

/** Sends a message and rebuilds the reply from the chunks, the way the browser does. */
async function send(text: string, model: LanguageModel = scripted("unused"), screen = onScreen): Promise<GenieMessage> {
  // Read again for each request, as the route does: joining a table changes the user.
  const me = await userForToken(db, token);
  const stream = await runTurn({ db, user: me, token, text, seen: await screen(me.id), model, modelId: "mock" });
  let reply: GenieMessage | undefined;
  for await (const message of readUIMessageStream<GenieMessage>({ stream, terminateOnError: true })) reply = message;
  return reply!;
}

const tools = (reply: GenieMessage) => reply.parts.map((p) => p.type).filter((type) => type.startsWith("tool-"));
const words = (reply: GenieMessage) => reply.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" ");
const output = (reply: GenieMessage, type: string) => {
  const part = reply.parts.findLast((p) => p.type === type);
  return part && "output" in part ? (part.output as Record<string, any>) : undefined;
};
const orderCount = async () =>
  (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM orders WHERE user_id = $1`, [user.id]))[0]!.n;
const add = (quantity = 1): Step => [["add_to_cart", { dish_id: dish.id, quantity }]];

describe("ordering", () => {
  it("goes from a search to a placed order in three turns", async () => {
    const model = scripted([["search_restaurants", { max_price: 300 }]], "I found a few places.");
    const search = await send("something veg under 300", model);
    expect(tools(search)).toEqual(["tool-search_restaurants"]);
    expect(output(search, "tool-search_restaurants")!.restaurants.length).toBeGreaterThan(0);
    expect(search.metadata).toMatchObject({ model: "mock", model_calls: 2, input_tokens: 200, output_tokens: 20 });

    const second = scripted(add(), "Added, it is mild.");
    const added = await send("add the second one", second);
    expect(tools(added)).toEqual(["tool-add_to_cart", "tool-preview_order"]);
    expect(words(added)).toContain("Shall I place the order?");
    // The dish ids of the last search are still there for "the second one".
    expect(JSON.stringify(second.doStreamCalls[0]!.prompt)).toContain("matching_dishes");

    const unused = scripted("must not run");
    const placed = await send("yes", unused);
    expect(unused.doStreamCalls).toHaveLength(0);
    expect(output(placed, "tool-place_order")).toMatchObject({ status: "PLACED" });
    expect(placed.metadata).toMatchObject({ model: null, model_calls: 0 });
    expect(await orderCount()).toBe(1);

    // A second yes has nothing left to agree to, so it goes to the model.
    expect(words(await send("yes", scripted("Anything else?")))).toBe("Anything else?");
    expect(await orderCount()).toBe(1);
  });

  it("previews without the model when the review button is pressed", async () => {
    await addToCart(db, user.id, { dish_id: dish.id, quantity: 1, replace_cart: false });
    const model = scripted("must not run");
    expect(tools(await send(PREVIEW_REQUEST, model))).toEqual(["tool-preview_order"]);
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it("previews once, not twice, when the model has already done it", async () => {
    const reply = await send("add it", scripted(add(), [["preview_order", {}]], "Shall I?"));
    expect(tools(reply)).toEqual(["tool-add_to_cart", "tool-preview_order"]);
  });

  it("previews again when the model changed the cart after its own preview", async () => {
    const reply = await send("add it", scripted(add(), [["preview_order", {}]], add(), "Two now."));
    expect(tools(reply).filter((type) => type === "tool-preview_order")).toHaveLength(2);
    expect(output(reply, "tool-preview_order")!.cart.items[0].quantity).toBe(2);
  });

  it("does not preview a cart that was just emptied", async () => {
    await send("add it", scripted(add(), "Added."));
    const reply = await send("remove it", scripted([["update_cart_item", { dish_id: dish.id, quantity: 0 }]], "Removed."));
    expect(tools(reply)).toEqual(["tool-update_cart_item"]);
    expect(words(reply)).toBe("Removed.");
  });
});

describe("sentences that code says itself", () => {
  it("are in the language the user writes, also after a bare yes", async () => {
    const first = await send("bhai ek dosa mangwa do", scripted(add(), "Yeh lijiye."));
    expect(words(first)).toMatch(/Total ₹\d+ hua\. Order kar doon\?$/);
    expect(words(await send("yes"))).toMatch(/^Order ho gaya\./);
    const hindi = await send("एक डोसा चाहिए", scripted(add(), "यह लीजिए।"));
    expect(words(hindi)).toMatch(/ऑर्डर कर दूँ\?$/);
    expect(words(await send("हाँ"))).toMatch(/^ऑर्डर हो गया।/);
    expect(words(await send("do me a favour and add one to the cart", scripted(add(), "Done.")))).toMatch(
      /Shall I place the order\?$/,
    );
  });
});

describe("only a plain yes to a live preview orders", () => {
  it("never shows place_order to the model", async () => {
    const model = scripted("Hello.");
    await send("hello", model);
    const names = model.doStreamCalls[0]!.tools!.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["search_restaurants", "add_to_cart", "preview_order", "ask_user"]));
    expect(names).not.toContain("place_order");
  });

  it("places nothing for a model that calls place_order anyway or claims it ordered", async () => {
    const first = await send("order it now", scripted(add(), "Added."));
    const { confirmation_id } = output(first, "tool-preview_order")!;
    await send("so?", scripted([["place_order", { confirmation_id }]], "Your order is placed."));
    expect(await orderCount()).toBe(0);
    // That reply has no preview in it, so a yes after it orders nothing either.
    await send("yes", scripted("What would you like?"));
    expect(await orderCount()).toBe(0);
  });

  it("shows the order first when the yes comes from a screen that never showed it", async () => {
    // The preview was made in another window, for example. The server has it, this person has not seen it.
    await send("add it", scripted(add(), "Added."));
    const model = scripted("must not run");
    const reply = await send("ok", model, async () => null);
    expect(tools(reply)).toEqual(["tool-preview_order"]);
    expect(words(reply)).toMatch(/Shall I place the order\?$/);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await orderCount()).toBe(0);
    await send("ok");
    expect(await orderCount()).toBe(1);
  });

  it("admits that the food may already be on its way when the same cart was ordered elsewhere", async () => {
    await send("add it", scripted(add(), "Added."));
    await placeOrder(db, user.id, (await previewOrder(db, user.id)).confirmation_id); // through Claude, say
    const reply = await send("yes");
    expect(tools(reply)).toEqual(["tool-place_order"]);
    expect(words(reply)).toContain("If you ordered somewhere else");
    expect(await orderCount()).toBe(1);
  });

  it("always asks the order question last, so a yes cannot answer another one", async () => {
    const reply = await send("add it", scripted(add(), [["preview_order", {}]], "Should I add a gulab jamun as well?"));
    expect(tools(reply)).toEqual(["tool-add_to_cart", "tool-preview_order"]);
    expect(words(reply)).toMatch(/gulab jamun as well\? That comes to ₹\d+\. Shall I place the order\?$/);
  });

  it("does not take the answer to a question as a yes to an order", async () => {
    const ask: Step = [["ask_user", { question: "Something sweet too?", options: ["Yes", "No"] }]];
    const reply = await send("add it", scripted(add(), [["preview_order", {}]], ask));
    expect(reply.parts.at(-1)!.type).toBe("tool-ask_user");
    const next = scripted("Here is what I assumed.");
    await send("yes", next);
    expect(await orderCount()).toBe(0);
    // And it may not ask twice in a row.
    expect(next.doStreamCalls[0]!.tools!.map((t) => t.name)).not.toContain("ask_user");
  });

  it("still means the order when a change after its preview was refused", async () => {
    const tooMany: Step = [["add_to_cart", { dish_id: "D9999" }]];
    const reply = await send("add it", scripted(add(), [["preview_order", {}]], tooMany, "That one does not exist."));
    expect(words(reply)).toMatch(/Shall I place the order\?$/);
    await send("yes", scripted("must not run"));
    expect(await orderCount()).toBe(1);
  });

  it("still means the order when the model's own question was malformed and never shown", async () => {
    const one: Step = [["ask_user", { question: "Something sweet too?", options: ["Yes"] }]];
    const reply = await send("add it", scripted(add(), one, "Added."));
    expect(words(reply)).toMatch(/^Added\. That comes to ₹\d+\. Shall I place the order\?$/);
    await send("yes", scripted("must not run"));
    expect(await orderCount()).toBe(1);
  });

  it("orders once when yes is tapped twice", async () => {
    await send("add it", scripted(add(), "Added."));
    await Promise.all([send("yes"), send("yes")]);
    expect(await orderCount()).toBe(1);
  });

  it("needs a second yes above 2,000 rupees", async () => {
    await send("a lot of it", scripted(add(Math.ceil(2100 / dish.price)), "Added."));
    const first = await send("yes");
    expect(output(first, "tool-place_order")).toMatchObject({ status: "RECONFIRMATION_REQUIRED" });
    expect(words(first)).toContain("above ₹2,000");
    expect(await orderCount()).toBe(0);
    expect(output(await send("haan ji"), "tool-place_order")).toMatchObject({ status: "PLACED" });
    expect(await orderCount()).toBe(1);
  });

  it("names the budget when it asks again", async () => {
    await signIn({ budget: 100 });
    await send("add it", scripted(add(), "Added."));
    expect(words(await send("yes"))).toContain("Your usual budget is ₹100");
    expect(await orderCount()).toBe(0);
  });

  it("shows a new preview when the cart changed after the last one", async () => {
    await send("add it", scripted(add(), "Added."));
    await addToCart(db, user.id, { dish_id: dish.id, quantity: 1, replace_cart: false });
    const reply = await send("yes");
    expect(tools(reply)).toEqual(["tool-place_order", "tool-preview_order"]);
    expect(output(reply, "tool-place_order")!.error.code).toBe("CART_CHANGED");
    expect(await orderCount()).toBe(0);
    await send("yes");
    expect(await orderCount()).toBe(1);
  });

  it("shows a new preview when the last one expired", async () => {
    await send("add it", scripted(add(), "Added."));
    await db.query(`UPDATE confirmations SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [user.id]);
    const reply = await send("yes");
    expect(output(reply, "tool-place_order")!.error.code).toBe("CONFIRMATION_EXPIRED");
    expect(tools(reply).at(-1)).toBe("tool-preview_order");
  });
});

describe("at a shared table", () => {
  it("lets a guest add a dish but leaves the order to the host", async () => {
    const { code } = await openTable(db, user.id);
    user = await joinAsGuest(db, code, { name: "Meher", diet: "veg", allergens: [], budget: null });
    token = await issueToken(db, user.id, "session");
    const model = scripted(add(), "It is on the table.");
    const reply = await send("add it", model);
    expect(model.doStreamCalls[0]!.tools!.map((t) => t.name)).not.toContain("preview_order");
    expect(tools(reply)).toEqual(["tool-add_to_cart"]);
    await send("yes", scripted("The host orders."));
    expect(await orderCount()).toBe(0);
  });

  it("asks again when a friend's share is over their budget, without naming the budget", async () => {
    const { code } = await openTable(db, user.id);
    const meher = await joinAsGuest(db, code, { name: "Meher", diet: "veg", allergens: [], budget: 100 });
    await addToCart(db, meher.id, { dish_id: dish.id, quantity: 1 });
    await send("add it", scripted(add(), "Added."));
    const reply = await send("yes");
    expect(words(reply)).toContain("Someone's share is above their own budget.");
    expect(words(reply)).not.toContain("₹100");
  });
});

describe("a family in one sentence", () => {
  const family: Step = [["add_people", { people: [{ name: "Mother", diet: "jain" }, { name: "Son", allergens: ["peanut"] }] }]];
  const dinner = async (): Promise<Step> => {
    const { id: dish_id } = await findDish(
      db, "r.city = 'Bengaluru' AND r.is_open AND d.veg_type = 'veg' AND d.jain_friendly AND NOT 'peanut' = ANY(d.allergens)",
    );
    return ["Mother", "Son", undefined].map((for_guest) => ["add_to_cart", { dish_id, for_guest }]);
  };

  it("gets a seat and a dish each, and one yes orders for everyone", async () => {
    const reply = await send("Dinner for me, my mother who is Jain, and my son who can't have peanuts",
      scripted(family, [["find_restaurants_for_table", {}]], await dinner(), "Something for each of you."));
    expect(output(reply, "tool-find_restaurants_for_table")!.restaurants[0].options.map((o: any) => o.name)).toEqual(["Eval user", "Mother", "Son"]);
    expect(output(reply, "tool-preview_order")!.cart.guests).toMatchObject([
      { diet: "nonveg" }, { name: "Mother", diet: "jain", amount: 0 }, { name: "Son", allergens: ["peanut"], amount: 0 },
    ]);
    const { order } = output(await send("yes"), "tool-place_order")!;
    expect(order.items.map((item: any) => item.for).sort()).toEqual(["Eval user", "Mother", "Son"]);
  });

  it("names the user's budget when it asks again, because nobody else pays", async () => {
    await signIn({ budget: 100 });
    await send("Dinner for us", scripted(family, await dinner(), "Done."));
    expect(words(await send("yes"))).toContain("Your usual budget is ₹100");
  });

  it("does not take a yes for a preview that was made before somebody sat down", async () => {
    await send("add it", scripted(add(), [["preview_order", {}]], family, "Mother and Son are seated."));
    expect(await onScreen(user.id)).toBeNull();
  });
});

describe("the language of the answer", () => {
  // Evals, 26 December: an English sentence about a mother and a son was answered in Hinglish.
  it.each([
    ["Dinner for me and my mother, who is Jain", "An English message gets an English answer."],
    ["mere aur papa ke liye khana mangwa do", "Answer in Hinglish"],
    ["मेरे और पापा के लिए खाना", "Answer in Hindi"],
  ])("is decided by code, not guessed by the model: %s", async (text, rule) => {
    const model = scripted("ok");
    await send(text, model);
    const { content: prompt } = model.doStreamCalls[0]!.prompt.find((m) => m.role === "system")!;
    expect(prompt).toContain(rule);
  });
});

describe("an allergy told in Hindi", () => {
  // Live on 26 December: the model called add_allergy with "मूंगफली", which the shop does not know, and went on as if it were saved.
  it("is to be saved under its English name, the only one the shop knows", async () => {
    const model = scripted("ठीक है।");
    await send("मुझे मूंगफली से एलर्जी है", model);
    const { content: prompt } = model.doStreamCalls[0]!.prompt.find((m) => m.role === "system")!;
    expect(prompt).toContain("add_allergy first, with X in English");
  });
});

describe("a wish that nothing meets", () => {
  // Evals D06 and D26: the prompt said "add without asking" and "offer the closest", so the model added a dish nobody asked for.
  it("is told to the model as the one exception to adding without asking", async () => {
    const model = scripted("We have no such restaurant.");
    await send("order from Spice House 7", model);
    const { content: prompt } = model.doStreamCalls[0]!.prompt.find((m) => m.role === "system")!;
    expect(prompt).toContain("Do not ask for permission to add");
    expect(prompt).toContain("The exception: when nothing fits, add nothing.");
    // The server's own words are part of the prompt, and other assistants see only those.
    expect(prompt).toContain("Never add something else before the user agrees.");
  });
});

describe("when things go wrong", () => {
  it("returns a dish that breaks the diet as a refusal", async () => {
    await signIn({ diet: "veg" });
    const meat = await findDish(db, "r.city = 'Bengaluru' AND r.is_open AND d.veg_type = 'nonveg'");
    const reply = await send("add it", scripted([["add_to_cart", { dish_id: meat.id }]], "That is not veg."));
    expect(output(reply, "tool-add_to_cart")!.error.code).toBe("DIET_CONFLICT");
    expect(tools(reply)).toEqual(["tool-add_to_cart"]);
  });

  it("returns malformed tool input as a refusal too", async () => {
    const reply = await send("add it", scripted([["add_to_cart", { dish_id: dish.id, quantity: -1 }]], "Sorry."));
    expect(output(reply, "tool-add_to_cart")!.error.code).toBe("INVALID_INPUT");
  });

  it("stops after ten steps, says so, and still shows the order", async () => {
    const model = scripted(add(), [["view_cart", {}]]);
    const reply = await send("add it", model);
    expect(model.doStreamCalls).toHaveLength(10);
    expect(words(reply)).toMatch(/I could not finish that\. The cart has 1 × /);
    expect(tools(reply).at(-1)).toBe("tool-preview_order");
  });

  it("does not leave a promise standing when the model's reply was cut off", async () => {
    const reply = await send("add it", scripted({ cutOffAfter: "Sure, I am adding it now." }));
    expect(words(reply)).toMatch(/I could not finish that\. The cart is empty\.$/);
  });

  it("waits its turn when Google is over its limit for a moment", async () => {
    const busy = new APICallError({
      message: "quota", statusCode: 429, url: "x", requestBodyValues: {}, responseHeaders: { "retry-after-ms": "1" },
    });
    const model = scripted("Here I am.");
    const answer = model.doStream;
    let calls = 0;
    model.doStream = async (options) => {
      if (++calls <= 3) throw busy;
      return answer(options);
    };
    expect(words(await send("hello", model))).toBe("Here I am.");
  });

  it("gives up on a model that never answers, before the host stops the turn", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // The same clock, a thousand times faster.
    const inTime = AbortSignal.timeout.bind(AbortSignal);
    const clock = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => inTime(ms / 1000));
    const silent = new MockLanguageModelV4({
      doStream: ({ abortSignal }) =>
        new Promise((_, reject) => abortSignal?.addEventListener("abort", () => reject(abortSignal.reason))),
    });
    expect(words(await send("add it", silent))).toContain("Your cart is safe");
    expect(clock.mock.calls[0]![0]).toBeLessThanOrEqual((maxDuration - 10) * 1000);
    expect(await loadMessages(db, user.id)).toHaveLength(2);
  });

  it("never sends an empty reply", async () => {
    expect(words(await send("hello", scripted("")))).toBe("I could not finish that. The cart is empty.");
  });

  it("says one honest sentence when the model fails, keeps the cart, and logs the cause", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const reply = await send("add it", scripted(add(), { failAfter: "Added a" }));
    expect(words(reply)).toContain("Try again in a minute. Your cart is safe");
    expect(JSON.stringify(reply)).not.toContain("secret detail");
    expect(reply.parts.every((p) => p.type !== "text" || p.state === "done")).toBe(true);
    expect(tools(reply)).toEqual(["tool-add_to_cart", "tool-preview_order"]);
    expect(log.mock.calls.flat().join(" ")).toContain("secret detail");
    await send("yes");
    expect(await orderCount()).toBe(1);
  });

  it("works without a key for a review and a yes, and says what is missing for the rest", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    const { model } = genieModel();
    await addToCart(db, user.id, { dish_id: dish.id, quantity: 1, replace_cart: false });
    await expect(send("hello", model)).rejects.toMatchObject({
      code: "MODEL_UNAVAILABLE",
      message: expect.stringContaining("GOOGLE_GENERATIVE_AI_API_KEY"),
    });
    await send(PREVIEW_REQUEST, model);
    await send("yes", model);
    expect(await orderCount()).toBe(1);
    vi.unstubAllEnvs();
  });
});

describe("history", () => {
  it("saves exactly what the browser saw", async () => {
    const reply = await send("add it", scripted(add(), "Added."));
    const saved = await loadMessages(db, user.id);
    expect(saved.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(saved[1]).toEqual(JSON.parse(JSON.stringify(reply)));
    expect(saved[1]!.parts.some((p) => p.type === "dynamic-tool")).toBe(false);
  });

  it("finishes and saves the turn when the browser disconnects", async () => {
    const model = scripted(add(), "Added.");
    const stream = await runTurn({ db, user, token, text: "add it", seen: null, model, modelId: "mock" });
    // The question is there at once, so a page that is reloaded now knows that a reply is coming.
    expect((await loadMessages(db, user.id)).map((m) => m.role)).toEqual(["user"]);
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    await vi.waitFor(async () => expect(await loadMessages(db, user.id)).toHaveLength(2), { timeout: 5000 });
    expect((await viewCart(db, user)).items).toHaveLength(1);
  });

  it("keeps both conversations when two windows talk at once", async () => {
    await Promise.all([send("one", scripted("First.")), send("two", scripted("Second."))]);
    const saved = JSON.stringify(await loadMessages(db, user.id));
    for (const text of ["one", "two", "First.", "Second."]) expect(saved).toContain(`"${text}"`);
  });

  it("forgets a reply that was still being written when New chat was pressed", async () => {
    const stream = await runTurn({ db, user, token, text: "add it", seen: null, model: scripted(add(), "Added."), modelId: "mock" });
    await clearMessages(db, user.id);
    await stream.pipeTo(new WritableStream());
    await vi.waitFor(async () => expect((await viewCart(db, user)).items).toHaveLength(1));
    expect(await loadMessages(db, user.id)).toEqual([]);
  });

  it("gives the model old words but not old tool results", async () => {
    await send("find something", scripted([["search_restaurants", {}]], "Found some."));
    for (const text of ["one", "two"]) await send(text, scripted("Fine."));
    const model = scripted("Fine.");
    await send("three", model);
    const prompt = JSON.stringify(model.doStreamCalls[0]!.prompt);
    expect(prompt).toContain("Found some.");
    expect(prompt).not.toContain("matching_dishes");
  });
});
