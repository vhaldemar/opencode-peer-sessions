/**
 * The journal of the plugin: one JSON line per fact, in a file of its own. The
 * plugin has no access to the log of OpenCode, and its console is forbidden.
 */
import { Effect } from "effect"
import { appendFileSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"

export type Level = "debug" | "info" | "warn" | "error"

/** The file is overridable for tests and stands. */
export function journalPath(): string {
  const override = process.env.PEER_SESSIONS_LOG
  if (override !== undefined && override !== "") return override
  const data = process.env.XDG_DATA_HOME ?? join(process.env.HOME ?? "~", ".local", "share")
  return join(data, "opencode", "log", "opencode-plugin-peer-sessions.log")
}

export function write(level: Level, message: string, fields: Record<string, unknown> = {}): Effect.Effect<void> {
  return Effect.sync(() => {
    try {
      const path = journalPath()
      mkdirSync(dirname(path), { recursive: true })
      appendFileSync(path, JSON.stringify({ ts: new Date().toISOString(), level, message, ...fields }) + "\n")
    } catch {
      // The journal is a diagnostic: a plugin without it keeps working.
    }
  })
}

export const info = (message: string, fields?: Record<string, unknown>) => write("info", message, fields)
export const warn = (message: string, fields?: Record<string, unknown>) => write("warn", message, fields)
export const error = (message: string, fields?: Record<string, unknown>) => write("error", message, fields)
export const debug = (message: string, fields?: Record<string, unknown>) => write("debug", message, fields)
