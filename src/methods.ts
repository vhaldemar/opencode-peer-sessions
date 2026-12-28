/**
 * What the server part answers to the window of `/peers` (the contract is
 * `src/rpc.ts`). Every answer is made from the storage of the plugin on the
 * spot: the copy keeps nothing of its own. What cannot be done is said with
 * the error `said` and shown by the window.
 */
import { Effect } from "effect"
import { type ContextOfPlugin, rename } from "./context.ts"
import { accept, drop } from "./mail.ts"
import { others } from "./peers.ts"
import { readInbox, readPeer } from "./registry.ts"

const last = <A>(work: Effect.Effect<A, unknown>) => Effect.orDie(work)
/** The messages held for the session. */
const held = (ctx: ContextOfPlugin, sessionID: string) => Effect.orDie(readInbox(ctx, sessionID))

/** A method as the contract wants it: it reads its input (plain JSON, so it is `unknown` to the type). */
function method<A>(read: (input: unknown) => Promise<A>) {
  return (input: unknown) => Effect.orDie(Effect.tryPromise(() => read(input)))
}

export function methods(ctx: ContextOfPlugin) {
  return {
    list: method(async (raw) => {
      const { sessionID } = raw as { sessionID: string }
      const [sessions, known] = await Effect.runPromise(last(Effect.all([others(ctx, sessionID), readPeer(ctx, sessionID)])))
      return { youAre: known === undefined ? null : known.name, sessions }
    }),

    inbox: method(async (raw) => {
      const { sessionID } = raw as { sessionID: string }
      return { letters: await Effect.runPromise(held(ctx, sessionID)) }
    }),

    rename: method(async (raw) => {
      const { sessionID, directory, name: asked } = raw as { sessionID: string; directory: string; name: string }
      const name = asked.trim()
      if (name === "") return { name: "", said: "The name is empty" }
      if (name.length > 64 || /\s/.test(name)) return { name: "", said: "Use one word of up to 64 signs" }
      // The record begins with the name for a session that did not speak yet;
      // then the directory is the one its window tells.
      await Effect.runPromise(last(rename(ctx, sessionID, name, directory)))
      return { name }
    }),

    accept: method(async (raw) => {
      const { sessionID, number } = raw as { sessionID: string; number: number }
      const receiver = await Effect.runPromise(last(readPeer(ctx, sessionID)))
      if (receiver === undefined) return { letters: await Effect.runPromise(held(ctx, sessionID)), said: "This session did not speak yet: send it a message first" }
      const one = (await Effect.runPromise(held(ctx, sessionID)))[number - 1]
      if (one === undefined) return { letters: await Effect.runPromise(held(ctx, sessionID)), said: `There is no message ${number}` }
      await Effect.runPromise(last(accept(ctx, receiver, [one])))
      return { letters: await Effect.runPromise(held(ctx, sessionID)), said: `Message ${number} was passed to this session` }
    }),

    drop: method(async (raw) => {
      const { sessionID } = raw as { sessionID: string }
      const receiver = await Effect.runPromise(last(readPeer(ctx, sessionID)))
      if (receiver === undefined) return { letters: [], said: "This session has no held messages" }
      const count = await Effect.runPromise(last(drop(ctx, receiver)))
      return { letters: await Effect.runPromise(held(ctx, sessionID)), said: `${count} ${count === 1 ? "message" : "messages"} forgotten` }
    }),
  }
}
