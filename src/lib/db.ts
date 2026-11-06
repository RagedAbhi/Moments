import "server-only";
import mongoose from "mongoose";

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

// One cached connection per server instance, kept on globalThis so dev reloads reuse it.
const globalCache = globalThis as unknown as { __mongoose?: Cache };
const cache: Cache = (globalCache.__mongoose ??= { conn: null, promise: null });

export async function connectDb(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Copy .env.example to .env.local and fill it in.");

  cache.promise ??= mongoose.connect(uri, {
    maxPoolSize: 5,
    bufferCommands: false,
    // Indexes are built by `pnpm db:indexes`, never on app start in production.
    autoIndex: process.env.NODE_ENV !== "production",
  });

  try {
    cache.conn = await cache.promise;
  } catch (error) {
    cache.promise = null; // let the next request retry (Atlas M0 may have been paused)
    throw error;
  }
  return cache.conn;
}
