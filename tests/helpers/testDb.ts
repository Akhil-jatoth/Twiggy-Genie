import fs from "fs";
import path from "path";
import crypto from "crypto";
import { MongoClient, type Db } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { setDbOverride } from "@/db/client";

export interface TestDbHandle {
  db: Db;
  client: MongoClient;
  server: MongoMemoryServer;
  dbPath: string;
  stop: () => Promise<void>;
  clear: () => Promise<void>;
}

/**
 * Starts an isolated in-memory MongoDB instance inside the workspace directory
 * (so tests work reliably even when the OS temp drive C: is low on space).
 */
export async function startTestDb(dbName = "twiggy_genie_test"): Promise<TestDbHandle> {
  const dbPath = path.join(
    process.cwd(),
    `.tmp-mongo-${crypto.randomBytes(6).toString("hex")}`
  );
  fs.mkdirSync(dbPath, { recursive: true });

  const server = await MongoMemoryServer.create({
    instance: {
      dbPath,
      storageEngine: "wiredTiger",
    },
  });

  const client = new MongoClient(server.getUri());
  await client.connect();
  const db = client.db(dbName);
  setDbOverride(db);

  return {
    db,
    client,
    server,
    dbPath,
    async clear() {
      const cols = await db.collections();
      for (const col of cols) {
        await col.deleteMany({});
      }
    },
    async stop() {
      setDbOverride(undefined);
      await client.close();
      await server.stop();
      fs.rmSync(dbPath, { recursive: true, force: true });
    },
  };
}
