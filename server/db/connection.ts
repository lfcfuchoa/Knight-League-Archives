import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type KnightDb = DatabaseSync;

export function resolveDatabasePath(customPath?: string): string {
  if (customPath === ':memory:') {
    return ':memory:';
  }
  const configured = customPath ?? process.env.DATABASE_PATH ?? './data/knight-league-core.db';
  return path.resolve(process.cwd(), configured);
}

export function openDatabase(customPath?: string): KnightDb {
  const dbPath = resolveDatabasePath(customPath);
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    try {
      fs.chmodSync(dbPath, 0o600);
    } catch {
      // Ignore chmod errors on filesystems that do not support POSIX modes
    }
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}

export function withTransaction<T>(db: KnightDb, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if transaction was already closed by SQLite
    }
    throw error;
  }
}
