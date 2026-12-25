/** What the parts of the plugin need from the context of OpenCode. */
import { Effect } from "effect"
import { Plugin } from "@opencode/plugin/effect"
import { basename } from "node:path"
import { type InboundPolicy, type Peer, announce, readPeer } from "./registry.ts"

/** The context a plugin is set up with. */
export type ContextOfPlugin = Parameters<Parameters<typeof Plugin.define>[0]["effect"]>[0]

export interface Options {
  /** The name other sessions address the sessions of this copy by. */
  name?: string
  /** What a session of this copy does with letters: `accept`, `auto` (its own directory only), `hold`, `refuse`. */
  inboundPolicy?: InboundPolicy
}

const POLICIES: ReadonlyArray<InboundPolicy> = ["accept", "auto", "hold", "refuse"]

export function options(ctx: ContextOfPlugin): Options {
  const raw = (ctx.options ?? {}) as Record<string, unknown>
  return {
    name: typeof raw.name === "string" && raw.name.trim() !== "" ? raw.name.trim() : undefined,
    inboundPolicy: POLICIES.find((one) => one === raw.inboundPolicy),
  }
}

/** The name of the first version of the plugin: the directory and four signs of the id. */
function oldNameOf(ctx: ContextOfPlugin, sessionID: string): string {
  return `${basename(ctx.location?.directory ?? "session")}-${sessionID.slice(4, 8)}`
}

/** The name of a session without one of its own: the directory and the beginning of its id. */
export function nameOf(ctx: ContextOfPlugin, sessionID: string): string {
  const own = options(ctx).name
  if (own !== undefined) return own
  // Six signs of the id: four were seen to coincide for two sessions of one directory.
  return `${basename(ctx.location?.directory ?? "session")}-${sessionID.slice(4, 10)}`
}

/**
 * Writes or refreshes the record of a session of this copy and returns it.
 * The name and the title of the record stay; the state and the time of life
 * become the given ones. Every sign of life of a session goes through here,
 * so a peer is shown while its session lives.
 */
export function announceSession(ctx: ContextOfPlugin, sessionID: string, title: string | null, busy: boolean): Effect.Effect<Peer, unknown> {
  return Effect.gen(function* () {
    const known = yield* readPeer(ctx, sessionID)
    const peer: Peer = {
      sessionID,
      name: known === undefined || known.name === oldNameOf(ctx, sessionID) ? nameOf(ctx, sessionID) : known.name,
      title: title ?? known?.title ?? null,
      directory: ctx.location?.directory ?? "",
      busy,
      updatedAt: Date.now(),
      policy: options(ctx).inboundPolicy ?? "accept",
    }
    yield* announce(ctx, peer)
    return peer
  })
}

/** Gives a session the name its user chose; the name stays through every later refresh. */
export function rename(ctx: ContextOfPlugin, sessionID: string, name: string): Effect.Effect<void, unknown> {
  return Effect.gen(function* () {
    const known = yield* readPeer(ctx, sessionID)
    yield* announce(ctx, {
      sessionID,
      name,
      title: known?.title ?? null,
      directory: ctx.location?.directory ?? "",
      busy: known?.busy ?? false,
      updatedAt: known?.updatedAt ?? Date.now(),
      policy: known?.policy ?? options(ctx).inboundPolicy ?? "accept",
    })
  })
}

/**
 * Says something to the user of a session. The feed shows it by its
 * description, as it shows a letter; the text is what the model is given.
 * With `wake` false the message waits for the next turn of the session
 * instead of starting one, so the command does not spend a turn of the model.
 */
export function notice(ctx: ContextOfPlugin, sessionID: string, text: string, wake: boolean): Effect.Effect<unknown, unknown> {
  return ctx.session.synthetic({
    sessionID: sessionID as never,
    text,
    // The feed shows the whole description, with the lines of the text.
    description: text.replace(/^\[[^\n]*\]\n/, ""),
    delivery: "queue",
    resume: wake,
  })
}
