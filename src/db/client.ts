import { Db, MongoClient } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var __twiggyMongoClientPromise: Promise<MongoClient> | undefined;
  // eslint-disable-next-line no-var
  var __twiggyDbOverride: Db | undefined;
}

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to .env.local.");
  }
  return uri;
}

function getDbName(): string {
  return process.env.MONGODB_DB_NAME || "twiggy_genie";
}

export async function getDb(): Promise<Db> {
  if (global.__twiggyDbOverride) {
    return global.__twiggyDbOverride;
  }

  if (!global.__twiggyMongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
    global.__twiggyMongoClientPromise = client.connect();
  }

  const client = await global.__twiggyMongoClientPromise;
  return client.db(getDbName());
}

/** Used by automated tests to inject an isolated in-memory MongoDB instance. */
export function setDbOverride(db: Db | undefined): void {
  global.__twiggyDbOverride = db;
}

export async function closeMongoClient(): Promise<void> {
  if (global.__twiggyMongoClientPromise) {
    const client = await global.__twiggyMongoClientPromise;
    await client.close();
    global.__twiggyMongoClientPromise = undefined;
  }
}
