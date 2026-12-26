import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import { CITIES, type City } from "../domain/geo";
import { normalizeAllergens, type Allergen, type Diet } from "../domain/rules";

export interface User {
  id: string;
  email: string | null;
  name: string;
  diet: Diet;
  allergens: Allergen[];
  city: City;
  address: string;
  lat: number;
  lng: number;
  budget: number | null;
  /** The shared table this user sits at. Null when eating alone or after the host closed it. */
  table_id: string | null;
  /** Somebody the host orders for, such as a child. They have no login, and the host pays. */
  seated_by_host: boolean;
}

export interface ProfileInput {
  name: string;
  diet: Diet;
  allergens: string[];
  city: City;
  address: string;
  budget: number | null;
}

export type TokenKind = "session" | "mcp" | "eval";

const TOKEN_DAYS: Record<TokenKind, number> = { session: 30, mcp: 60, eval: 7 };
const USER_COLUMNS = `
  id, email, name, diet, allergens, city, address, lat, lng, budget, seated_by_host,
  (SELECT t.id FROM dining_tables t WHERE t.id = users.table_id AND t.closed_at IS NULL) AS table_id`;

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":") as [string, string];
  const expected = Buffer.from(key, "hex");
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, "hex"), 64), expected);
}

async function insertUser(db: Db, profile: ProfileInput, email: string | null, passwordHash: string | null) {
  // Addresses are not geocoded: ETA is measured from the centre of the user's city.
  const { lat, lng } = CITIES[profile.city];
  // clock_timestamp(), because now() is the same for a whole family seated at once, and a table lists people by age here.
  const [user] = await db.query<User>(
    `INSERT INTO users (email, password_hash, name, diet, allergens, city, address, lat, lng, budget, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, clock_timestamp())
     ON CONFLICT (email) DO NOTHING
     RETURNING ${USER_COLUMNS}`,
    [
      email, passwordHash, profile.name, profile.diet, normalizeAllergens(profile.allergens),
      profile.city, profile.address, lat, lng, profile.budget,
    ],
  );
  if (!user) throw new AppError("EMAIL_TAKEN", "An account with this email already exists.");
  return user;
}

export async function signUp(db: Db, email: string, password: string, profile: ProfileInput): Promise<User> {
  return insertUser(db, profile, email.toLowerCase(), await hashPassword(password));
}

/** Compared against when the email is unknown, so timing does not reveal who has an account. */
const DUMMY_HASH = `${"00".repeat(16)}:${"00".repeat(64)}`;

const MAX_FAILURES = 10;
const FAILURE_MINUTES = 15;

/**
 * Counts this try as a failure before the password is checked, and a correct password
 * clears the count. Counting afterwards would let many guesses sent at once all slip through.
 */
async function countLoginTry(db: Db, email: string): Promise<void> {
  await db.query(`DELETE FROM login_failures WHERE at <= now() - make_interval(mins => $1)`, [FAILURE_MINUTES]);
  await db.tx(async (tx) => {
    // Tries for the same email take turns here.
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [email]);
    const counted = await tx.query(
      `INSERT INTO login_failures (email)
       SELECT $1 WHERE (SELECT count(*) FROM login_failures WHERE email = $1) < $2
       RETURNING email`,
      [email, MAX_FAILURES],
    );
    if (counted.length === 0) {
      throw new AppError("TOO_MANY_ATTEMPTS", `Too many wrong passwords. Try again in ${FAILURE_MINUTES} minutes.`);
    }
  });
}

export async function logIn(db: Db, typedEmail: string, password: string): Promise<User> {
  const email = typedEmail.toLowerCase();
  await countLoginTry(db, email);
  const [row] = await db.query<User & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = $1`,
    [email],
  );
  const ok = await passwordMatches(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new AppError("UNAUTHENTICATED", "Wrong email or password.");
  await db.query(`DELETE FROM login_failures WHERE email = $1`, [email]);
  const { password_hash: _, ...user } = row;
  return user;
}

/** A user without a login: a friend who joined by link, or someone trying the app. */
export async function createGuest(db: Db, profile: ProfileInput): Promise<User> {
  return insertUser(db, profile, null, null);
}

export async function createEvalUser(
  db: Db,
  input: { diet: Diet; allergens: string[]; city: City; budget: number | null },
): Promise<User> {
  return createGuest(db, { ...input, name: "Eval user", address: `Test address, ${input.city}` });
}

export async function updateProfile(db: Db, userId: string, profile: ProfileInput): Promise<User> {
  const [sameName] = await db.query(
    `SELECT 1 FROM users me
     JOIN dining_tables t ON t.id = me.table_id AND t.closed_at IS NULL
     JOIN users other ON other.table_id = t.id AND other.id <> me.id
     WHERE me.id = $1 AND lower(other.name) = lower($2)`,
    [userId, profile.name],
  );
  if (sameName) throw new AppError("NAME_TAKEN", `Someone at your table is already called ${profile.name}.`);
  const { lat, lng } = CITIES[profile.city];
  const [user] = await db.query<User>(
    `UPDATE users SET name = $2, diet = $3, allergens = $4, city = $5, address = $6, lat = $7, lng = $8, budget = $9
     WHERE id = $1 RETURNING ${USER_COLUMNS}`,
    [
      userId, profile.name, profile.diet, normalizeAllergens(profile.allergens),
      profile.city, profile.address, lat, lng, profile.budget,
    ],
  );
  if (!user) throw new AppError("NOT_FOUND", "User not found.");
  return user;
}

export async function issueToken(db: Db, userId: string, kind: TokenKind): Promise<string> {
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  await db.query(
    `INSERT INTO tokens (token_hash, user_id, kind, expires_at) VALUES ($1, $2, $3, now() + make_interval(days => $4))`,
    [sha256(token), userId, kind, TOKEN_DAYS[kind]],
  );
  return token;
}

export async function revokeToken(db: Db, token: string): Promise<void> {
  await db.query(`DELETE FROM tokens WHERE token_hash = $1`, [sha256(token)]);
}

export async function userForToken(db: Db, token: string | null): Promise<User> {
  const [user] = token
    ? await db.query<User>(
        `SELECT ${USER_COLUMNS} FROM users
         WHERE id = (SELECT user_id FROM tokens WHERE token_hash = $1 AND expires_at > now())`,
        [sha256(token)],
      )
    : [];
  if (!user) throw new AppError("UNAUTHENTICATED", "Missing, invalid or expired token.");
  return user;
}

/** Disconnects every agent this user has connected. Logins stay valid. */
export async function revokeMcpTokens(db: Db, userId: string): Promise<void> {
  await db.query(`DELETE FROM tokens WHERE user_id = $1 AND kind = 'mcp'`, [userId]);
}

/** Refuses tokens made for agents, so an agent tricked by injected text cannot edit the rules it must obey. */
export async function requireSession(db: Db, token: string | null): Promise<void> {
  const [session] = token
    ? await db.query(`SELECT 1 FROM tokens WHERE token_hash = $1 AND kind = 'session'`, [sha256(token)])
    : [];
  if (!session) throw new AppError("FORBIDDEN", "Only you can do this, signed in on the website. An agent cannot.");
}

/**
 * Re-reads the user and locks the row until the transaction ends. Cart and order
 * changes for one user therefore run one at a time, on the current profile.
 *
 * NO KEY, because inserting a cart row for a guest takes a key lock on that guest's row.
 * A plain FOR UPDATE would block it, and a host and a guest could wait for each other forever.
 */
export async function lockUser(tx: Db, userId: string): Promise<User> {
  const [user] = await tx.query<User>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 FOR NO KEY UPDATE`,
    [userId],
  );
  if (!user) throw new AppError("NOT_FOUND", "User not found.");
  return user;
}
