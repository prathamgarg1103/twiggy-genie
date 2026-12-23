import { existsSync } from "node:fs";
import { openDb } from "../src/db/client";
import { seed } from "../src/db/seed";

if (existsSync(".env")) process.loadEnvFile(".env");

const db = openDb();
const counts = await seed(db);
await db.close();
console.log(`Seeded ${counts.restaurants} restaurants and ${counts.dishes} dishes.`);
