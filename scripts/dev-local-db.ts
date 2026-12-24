import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { seedDatabase } from "@/db/seed";

async function main() {
  const port = Number(process.env.LOCAL_MONGO_PORT || "27018");
  const dbName = process.env.MONGODB_DB_NAME || "twiggy_genie";
  const dbPath = path.join(process.cwd(), ".local-mongo-data");
  fs.mkdirSync(dbPath, { recursive: true });

  const server = await MongoMemoryServer.create({
    instance: {
      port,
      ip: "127.0.0.1",
      dbPath,
      storageEngine: "wiredTiger",
    },
  });

  const uri = server.getUri();
  console.log(`Local MongoDB listening at ${uri} (data: ${dbPath})`);

  const client = new MongoClient(uri);
  await client.connect();
  const res = await seedDatabase(client.db(dbName));
  console.log(`Seeded ${res.restaurantsCount} restaurants and ${res.dishesCount} dishes into '${dbName}'.`);
  await client.close();

  console.log("Local MongoDB ready. Keep this process running while using npm run dev.");

  const shutdown = async () => {
    await server.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start local MongoDB:", err);
  process.exit(1);
});
