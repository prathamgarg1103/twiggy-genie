import { existsSync } from "node:fs";
import { openDb } from "../src/db/client";
import { seed, seedDemo } from "../src/db/seed";

// Like Next.js: the real environment wins, then .env.local, then .env. A value that is set is never replaced.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const url = process.env.DATABASE_URL;
console.log(`Filling ${url ? new URL(url).hostname : "the embedded database in .pglite"} ...`);

const db = openDb();
const counts = await seed(db);
await seedDemo(db);
await db.close();
console.log(`Seeded ${counts.restaurants} restaurants, ${counts.dishes} dishes and 2 demo logins.`);
