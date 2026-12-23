import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { issueToken, logIn, revokeToken, signUp, userForToken } from "../src/services/users";
import { freshDb, makeUser } from "./helpers";

let db: Db;
beforeAll(async () => void (db = await freshDb()), 60_000);
afterAll(() => db.close());

const code = (expected: string) => expect.objectContaining({ code: expected });

describe("accounts", () => {
  const profile = { name: "Asha", diet: "veg" as const, allergens: ["peanuts"], city: "Pune" as const, address: "12 MG Road", budget: 400 };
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
});
