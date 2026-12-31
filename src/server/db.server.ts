import "@tanstack/react-start/server-only"
import { mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { applyScheduleSchema } from "./schema.server"

export const DEFAULT_DB_PATH = "data/shift-studio.sqlite"

let cachedDb: DatabaseSync | null = null
let cachedDbPath: string | null = null

/**
 * Resolves the target SQLite path from an explicit override, `SHIFT_STUDIO_DB_PATH`,
 * or the default `data/shift-studio.sqlite`.
 */
export function resolveScheduleDbPath(overridePath?: string): string {
  const configured =
    overridePath ?? process.env.SHIFT_STUDIO_DB_PATH ?? DEFAULT_DB_PATH
  const trimmed = configured.trim()
  if (trimmed === ":memory:") {
    return ":memory:"
  }
  return resolve(process.cwd(), trimmed)
}

/**
 * Opens a new `node:sqlite` DatabaseSync connection and applies the schema.
 */
export function openScheduleDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath = resolveScheduleDbPath(dbPath)

  if (resolvedPath !== ":memory:") {
    mkdirSync(dirname(resolvedPath), { recursive: true })
  }

  const db = new DatabaseSync(resolvedPath, {
    enableForeignKeyConstraints: true,
    timeout: 5000,
  })

  if (resolvedPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;")
    db.exec("PRAGMA synchronous = NORMAL;")
    db.exec("PRAGMA busy_timeout = 5000;")
  }

  applyScheduleSchema(db)
  return db
}

/**
 * Returns the process-wide SQLite connection for the configured `SHIFT_STUDIO_DB_PATH`.
 * Re-opens cleanly if the configured path changes (e.g. across test runs).
 */
export function getScheduleDatabase(): DatabaseSync {
  const resolvedPath = resolveScheduleDbPath()

  if (cachedDb && cachedDbPath === resolvedPath) {
    return cachedDb
  }

  if (cachedDb) {
    try {
      cachedDb.close()
    } catch {
      // Ignore close errors on stale handle
    }
    cachedDb = null
    cachedDbPath = null
  }

  cachedDb = openScheduleDatabase(resolvedPath)
  cachedDbPath = resolvedPath
  return cachedDb
}

/**
 * Closes and clears the cached server database connection.
 */
export function closeScheduleDatabase(): void {
  if (cachedDb) {
    try {
      cachedDb.close()
    } catch {
      // Ignore close errors
    }
    cachedDb = null
    cachedDbPath = null
  }
}
