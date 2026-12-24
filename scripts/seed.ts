import fs from "fs";
import path from "path";
import { closeMongoClient, getDb } from "@/db/client";
import { seedDatabase } from "@/db/seed";

function loadEnvFile(filename: string) {
  const fullPath = path.join(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  for (const line of fs.readFileSync(fullPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");
  const db = await getDb();
  const result = await seedDatabase(db);
  console.log(
    `Seeded ${result.restaurantsCount} restaurants and ${result.dishesCount} dishes into MongoDB.`
  );
  await closeMongoClient();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
