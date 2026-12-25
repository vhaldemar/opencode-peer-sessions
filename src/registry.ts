/**
 * Peers and their queues in the storage of the plugin. The storage is shared
 * by every copy of the plugin of one server, so a copy of one directory sees
 * the sessions of the others. Everything is read from the storage on use:
 * a copy keeps no registry of its own.
 */
import { Effect, Schema } from "effect"
import type { ContextOfPlugin } from "./context.ts"

export type InboundPolicy = "accept" | "auto" | "hold" | "refuse"

/** One session as other sessions see it. */
export interface Peer {
  readonly sessionID: string
  /** The name other sessions address the peer by. */
  name: string
  title: string | null
  directory: string
  busy: boolean
  /** Milliseconds of the last sign of life. */
  updatedAt: number
  policy: InboundPolicy
}

/** A message that waits in the queue of its receiver. */
export interface Letter {
  readonly id: string
  readonly from: string
  readonly fromName: string
  readonly text: string
  readonly sentAt: number
}

const PEER = "peer:"
const INBOX = "inbox:"

/** A peer is shown while its session showed life during this time. */
export const PRESENT_MS = 24 * 60 * 60 * 1000

const key = (prefix: string, sessionID: string) => prefix + sessionID

function parse<A>(value: unknown): A | undefined {
  return value === undefined ? undefined : (value as A)
}

export function readPeer(ctx: ContextOfPlugin, sessionID: string): Effect.Effect<Peer | undefined> {
  return Effect.map(ctx.storage.get(key(PEER, sessionID)), (value) => parse<Peer>(value))
}

/** Every peer that showed life during `PRESENT_MS`, the freshest first. */
export function listPeers(ctx: ContextOfPlugin, now: number): Effect.Effect<Peer[]> {
  return Effect.map(ctx.storage.scan({ prefix: PEER }), (page) =>
    page.entries
      .map((entry) => parse<Peer>(entry.value))
      .filter((peer): peer is Peer => peer !== undefined && now - peer.updatedAt <= PRESENT_MS)
      .sort((a, b) => b.updatedAt - a.updatedAt),
  )
}

/** Writes or refreshes the record of a session of this copy. */
export function announce(ctx: ContextOfPlugin, peer: Peer): Effect.Effect<void> {
  return ctx.storage.set(key(PEER, peer.sessionID), peer as unknown as Schema.Json)
}

export function readInbox(ctx: ContextOfPlugin, sessionID: string): Effect.Effect<Letter[]> {
  return Effect.map(ctx.storage.get(key(INBOX, sessionID)), (value) => parse<Letter[]>(value) ?? [])
}

export function saveInbox(ctx: ContextOfPlugin, sessionID: string, letters: ReadonlyArray<Letter>): Effect.Effect<void> {
  if (letters.length === 0) return ctx.storage.remove(key(INBOX, sessionID))
  return ctx.storage.set(key(INBOX, sessionID), letters as unknown as Schema.Json)
}
