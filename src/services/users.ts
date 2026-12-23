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
  id, email, name, diet, allergens, city, address, lat, lng, budget,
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
  const [user] = await db.query<User>(
    `INSERT INTO users (email, password_hash, name, diet, allergens, city, address, lat, lng, budget)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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

export async function logIn(db: Db, email: string, password: string): Promise<User> {
  const [row] = await db.query<User & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = $1`,
    [email.toLowerCase()],
  );
  const ok = await passwordMatches(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new AppError("UNAUTHENTICATED", "Wrong email or password.");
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

/**
 * Re-reads the user and locks the row until the transaction ends. Cart and order
 * changes for one user therefore run one at a time, on the current profile.
 */
export async function lockUser(tx: Db, userId: string): Promise<User> {
  const [user] = await tx.query<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`, [userId]);
  if (!user) throw new AppError("NOT_FOUND", "User not found.");
  return user;
}
