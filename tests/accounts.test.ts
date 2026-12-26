import { EventEmitter } from "node:events";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { mergeRules } from "../components/door/use-rules-form";
import { poolDb, type Db } from "../src/db/client";
import { AppError } from "../src/domain/errors";
import { readBody, requireJson, sessionRoute, startSession, userRoute } from "../src/http/api";
import { evalTokenBody, guestBody, profileBody } from "../src/http/schemas";
import {
  issueToken, logIn, revokeMcpTokens, revokeToken, signUp, updateProfile, userForToken, type TokenKind,
} from "../src/services/users";
import { freshDb, makeUser } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await freshDb();
  // Routes ask getDb() for the database. This is where it keeps the open one.
  (globalThis as { twiggyDb?: Db }).twiggyDb = db;
}, 60_000);
afterAll(() => db.close());

const code = (expected: string) => expect.objectContaining({ code: expected });

const profile = { name: "Asha", diet: "veg" as const, allergens: ["peanuts"], city: "Pune" as const, address: "12 MG Road", budget: 400 };

describe("accounts", () => {
  it("signs up, logs in, and rejects a wrong password or a taken email", async () => {
    const user = await signUp(db, "Asha@example.com", "correct horse", profile);
    expect(user.allergens).toEqual(["peanut"]);
    expect(user).not.toHaveProperty("password_hash");
    const again = await logIn(db, "asha@example.com", "correct horse");
    expect(again.id).toBe(user.id);
    expect(again).not.toHaveProperty("password_hash");
    await expect(logIn(db, "asha@example.com", "wrong")).rejects.toEqual(code("UNAUTHENTICATED"));
    await expect(logIn(db, "nobody@example.com", "wrong")).rejects.toEqual(code("UNAUTHENTICATED"));
    await expect(signUp(db, "asha@example.com", "another one", profile)).rejects.toEqual(code("EMAIL_TAKEN"));
  });
  it("stores only token hashes, and honours expiry and logout", async () => {
    const user = await makeUser(db);
    const token = await issueToken(db, user.id, "session");
    expect(await db.query(`SELECT 1 FROM tokens WHERE token_hash = $1`, [token])).toEqual([]);
    expect((await userForToken(db, token)).id).toBe(user.id);
    await db.query(`UPDATE tokens SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [user.id]);
    await expect(userForToken(db, token)).rejects.toEqual(code("UNAUTHENTICATED"));
    const second = await issueToken(db, user.id, "session");
    await revokeToken(db, second);
    await expect(userForToken(db, second)).rejects.toEqual(code("UNAUTHENTICATED"));
    await expect(userForToken(db, null)).rejects.toEqual(code("UNAUTHENTICATED"));
  });
  it("disconnects every agent at once and leaves the login alone", async () => {
    const [user, other] = [await makeUser(db), await makeUser(db)];
    const session = await issueToken(db, user.id, "session");
    const agents = [await issueToken(db, user.id, "mcp"), await issueToken(db, user.id, "mcp")];
    const otherAgent = await issueToken(db, other.id, "mcp");
    await revokeMcpTokens(db, user.id);
    for (const token of agents) await expect(userForToken(db, token)).rejects.toEqual(code("UNAUTHENTICATED"));
    expect((await userForToken(db, session)).id).toBe(user.id);
    expect((await userForToken(db, otherAgent)).id).toBe(other.id);
  });
  it("does not let someone take the name of a friend at the same table", async () => {
    const [host, friend] = [await makeUser(db), await makeUser(db)];
    await db.query(`UPDATE users SET name = 'Meher' WHERE id = $1`, [friend.id]);
    const [table] = await db.query<{ id: string }>(
      `INSERT INTO dining_tables (code, host_id) VALUES ('test', $1) RETURNING id`, [host.id],
    );
    await db.query(`UPDATE users SET table_id = $1 WHERE id = ANY($2)`, [table!.id, [host.id, friend.id]]);
    await expect(updateProfile(db, host.id, { ...profile, name: "meher" })).rejects.toEqual(code("NAME_TAKEN"));
    expect((await updateProfile(db, host.id, profile)).name).toBe("Asha");
  });
});

describe("password guessing", () => {
  const failures = (email: string) => db.query(`SELECT 1 FROM login_failures WHERE email = $1`, [email]);

  it("stops after ten wrong passwords, and starts again after 15 minutes", async () => {
    const email = "meher@example.com";
    await signUp(db, email, "correct horse", profile);
    for (let i = 0; i < 10; i++) {
      await expect(logIn(db, email, "wrong")).rejects.toEqual(code("UNAUTHENTICATED"));
    }
    await expect(logIn(db, email, "correct horse")).rejects.toEqual(code("TOO_MANY_ATTEMPTS"));
    // A refused try is not counted, so nobody can keep an account locked by trying on.
    expect(await failures(email)).toHaveLength(10);

    await db.query(`UPDATE login_failures SET at = at - interval '15 minutes' WHERE email = $1`, [email]);
    expect((await logIn(db, email, "correct horse")).email).toBe(email);
  });
  it("forgets the failures after a correct password", async () => {
    const email = "kabir@example.com";
    await signUp(db, email, "correct horse", profile);
    for (let i = 0; i < 9; i++) await expect(logIn(db, email, "wrong")).rejects.toEqual(code("UNAUTHENTICATED"));
    await logIn(db, email, "correct horse");
    expect(await failures(email)).toEqual([]);
  });
  it("counts guesses that arrive at the same moment, also for an unknown email", async () => {
    const guesses = Array.from({ length: 25 }, () => logIn(db, "nobody-here@example.com", "wrong"));
    const codes = (await Promise.allSettled(guesses)).map((r) => (r as PromiseRejectedResult).reason.code);
    expect(codes.filter((c) => c === "UNAUTHENTICATED")).toHaveLength(10);
    expect(codes.filter((c) => c === "TOO_MANY_ATTEMPTS")).toHaveLength(15);
  });
  it("deletes old failures of every email along the way", async () => {
    await db.query(`INSERT INTO login_failures VALUES ('old@example.com', now() - interval '1 hour')`);
    await expect(logIn(db, "someone@example.com", "wrong")).rejects.toEqual(code("UNAUTHENTICATED"));
    expect(await failures("old@example.com")).toEqual([]);
  });
});

describe("HTTP", () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) =>
    new Request("http://localhost/api", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  const context = { params: Promise.resolve({}) };

  it("stops reading a body as soon as it passes 16 KB, whatever Content-Length says", async () => {
    let sent = 0;
    const endless = new ReadableStream({
      pull(controller) {
        sent += 1024;
        controller.enqueue(new Uint8Array(1024));
      },
    });
    await expect(readBody(post(endless, { "Content-Length": "2" }), z.unknown())).rejects.toEqual(code("INVALID_INPUT"));
    expect(sent).toBeLessThanOrEqual(18 * 1024);
  });
  it("reads JSON up to the limit, including letters that need several bytes", async () => {
    const name = "आशा ".repeat(300);
    expect(await readBody(post(JSON.stringify({ name })), z.object({ name: z.string() }))).toEqual({ name });
    await expect(readBody(post("{"), z.unknown())).rejects.toEqual(code("INVALID_INPUT"));
    await expect(readBody(post(""), z.unknown())).rejects.toEqual(code("INVALID_INPUT"));
  });
  it("refuses a login that a form on another website could have sent", () => {
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"]) {
      expect(() => requireJson(post("{}", { "Content-Type": type }))).toThrow(AppError);
    }
    expect(() => requireJson(post("{}", { "Content-Type": "Application/JSON; charset=utf-8" }))).not.toThrow();
  });
  it("starts a session with a cookie that scripts cannot read, and the cookie logs the user in", async () => {
    const user = await makeUser(db);
    const response = await startSession(db, user, 201);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ user });
    const cookie = response.headers.get("Set-Cookie")!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax/);

    const whoAmI = userRoute(async ({ user }) => Response.json({ id: user.id }));
    const request = new Request("http://localhost/api", { headers: { Cookie: cookie.split(";")[0]! } });
    expect(await (await whoAmI(request, context)).json()).toEqual({ id: user.id });
  });
  it("lets only a login change the account, not a token given to an agent", async () => {
    const user = await makeUser(db);
    const route = sessionRoute(async ({ user }) => Response.json({ id: user.id }));
    const status = async (kind: TokenKind) => {
      const headers = { Authorization: `Bearer ${await issueToken(db, user.id, kind)}` };
      return (await route(new Request("http://localhost/api", { headers }), context)).status;
    };
    expect(await status("session")).toBe(200);
    expect(await status("mcp")).toBe(403);
    expect(await status("eval")).toBe(403);
    expect((await route(new Request("http://localhost/api"), context)).status).toBe(401);
  });
});

describe("request bodies", () => {
  it("accepts the contest's sample body, where city is empty", () => {
    const body = { diet: "veg", allergens: [], city: "", budget: 500 };
    expect(evalTokenBody.parse(body).city).toBe("Bengaluru");
    expect(evalTokenBody.parse({ diet: "veg" })).toEqual({ diet: "veg", allergens: [], city: "Bengaluru", budget: null });
  });
  it.each([["Bangalore", "Bengaluru"], [" mumbai ", "Mumbai"], ["New Delhi", "Delhi"], ["Bombay", "Mumbai"], ["Madras", "Chennai"]])(
    "reads the city %j as %s", (typed, city) => expect(evalTokenBody.parse({ diet: "veg", city: typed }).city).toBe(city),
  );
  it("refuses a city we do not serve and a budget the database cannot store", () => {
    expect(evalTokenBody.safeParse({ diet: "veg", city: "Kolkata" }).success).toBe(false);
    expect(evalTokenBody.safeParse({ diet: "veg", budget: 3_000_000_000 }).success).toBe(false);
  });
  it("answers a huge allergen list with one short error", () => {
    const { error } = evalTokenBody.safeParse({ diet: "veg", allergens: Array(100_000).fill(1) });
    expect(error!.issues).toHaveLength(1);
  });
  it("never fills in a missing allergy list or budget when a profile is saved", () => {
    const { allergens: _, ...withoutAllergens } = profile;
    const { budget: __, ...withoutBudget } = profile;
    expect(profileBody.safeParse(profile).success).toBe(true);
    expect(profileBody.safeParse(withoutAllergens).success).toBe(false);
    expect(profileBody.safeParse(withoutBudget).success).toBe(false);
    expect(guestBody.safeParse({ name: "Meher", diet: "jain", city: "Pune", budget: null }).success).toBe(false);
  });
});

describe("database transactions", () => {
  /** A pool with one connection. It is lost while running the statement that starts with `lostDuring`. */
  function fakePool(lostDuring?: string) {
    const client = Object.assign(new EventEmitter(), {
      statements: [] as string[],
      releasedWith: "not released" as unknown,
      async query(sql: string) {
        client.statements.push(sql);
        if (lostDuring === undefined || !sql.startsWith(lostDuring)) return { rows: [] };
        const lost = new Error(`connection lost during ${sql}`);
        client.emit("error", lost);
        throw lost;
      },
      release(error?: Error) {
        client.releasedWith = error;
      },
    });
    return { client, db: poolDb({ connect: async () => client } as unknown as Pool) };
  }

  it("waits for a locked row for a few seconds at most, then commits", async () => {
    const { client, db } = fakePool();
    expect(await db.tx(async () => "done")).toBe("done");
    expect(client.statements).toEqual([expect.stringMatching(/^BEGIN; SET LOCAL lock_timeout/), "COMMIT"]);
    expect(client.releasedWith).toBeUndefined();
    expect(client.listenerCount("error")).toBe(0);
  });
  it("rolls back when a rule is broken, and keeps the connection", async () => {
    const { client, db } = fakePool();
    const refused = new AppError("CART_EMPTY", "The cart is empty.");
    await expect(db.tx(() => Promise.reject(refused))).rejects.toBe(refused);
    expect(client.statements.at(-1)).toBe("ROLLBACK");
    expect(client.releasedWith).toBeUndefined();
  });
  it("drops a lost connection without a rollback, and reports what really happened", async () => {
    const { client, db } = fakePool("SELECT");
    await expect(db.tx((tx) => tx.query("SELECT 1"))).rejects.toThrow("connection lost during SELECT 1");
    expect(client.statements).not.toContain("ROLLBACK");
    expect(client.releasedWith).toBeInstanceOf(Error);
  });
  it("still reports the first error when the rollback fails too", async () => {
    const { client, db } = fakePool("ROLLBACK");
    await expect(db.tx(() => Promise.reject(new Error("the first error")))).rejects.toThrow("the first error");
    expect(client.releasedWith).toBeInstanceOf(Error);
  });
});

describe("the settings form", () => {
  const shown = { ...profile, allergens: ["fish", "soy"] };

  it("keeps an allergy and a diet that were changed elsewhere while it was open", () => {
    const now = { ...shown, diet: "jain" as const, allergens: ["fish", "soy", "peanut"] };
    const typed = { ...shown, allergens: ["soy", "egg"], budget: null };
    expect(mergeRules(shown, typed, now)).toEqual({ ...now, allergens: ["soy", "peanut", "egg"], budget: null });
  });

  it("saves nothing new when nothing was changed", () => {
    expect(mergeRules(shown, shown, shown)).toEqual(shown);
  });
});
