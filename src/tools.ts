/**
 * The tools of the model: to see the other sessions and to send letters to
 * them. The sessions are equal: no session is above another, and a letter
 * does not carry the rights of the user of its sender.
 */
import { Effect, JsonSchema, Result } from "effect"
import { Tool } from "@opencode/plugin/effect"
import { type ContextOfPlugin, announceSession } from "./context.ts"
import { deliver } from "./mail.ts"
import { type Peer, readPeer } from "./registry.ts"
import { others, resolve } from "./peers.ts"

const MAX_CHARS = 8_192

const NO_INPUT: JsonSchema.JsonSchema = { type: "object", properties: {} }

/** What peer_send takes: the receiver and the text, as a plain JSON Schema. */
const SEND_INPUT: JsonSchema.JsonSchema = {
  type: "object",
  properties: {
    target: { type: "string", description: "The receiver: its name from peer_list, or the beginning of its id when the name is not unique." },
    text: {
      type: "string",
      description: "The plain-text message. State the question or the fact in full: the receiver does not see this conversation.",
    },
  },
  required: ["target", "text"],
}

function failure(message: string): Effect.Effect<never, Tool.Error> {
  return Effect.fail(new Tool.Error({ message }))
}

const sessionID = (context: Tool.Context): string => context.sessionID as string

function shown(peer: Peer) {
  return {
    name: peer.name,
    id: peer.sessionID,
    state: peer.busy ? "busy" : "idle",
    title: peer.title,
    directory: peer.directory,
    accepts: peer.policy,
  }
}

export function tools(ctx: ContextOfPlugin): ReadonlyArray<Tool.Info<any, any>> {
  const list: Tool.Info<typeof NO_INPUT, undefined> = {
    name: "peer_list",
    description:
      "List the other OpenCode sessions on this server that you can talk to: their names, state (busy or idle), titles and ids. Call it before peer_send to learn the exact name or id of the receiver.",
    input: { type: "object", properties: {} },
    execute: (_input, context) =>
      Effect.gen(function* () {
        const self = sessionID(context)
        yield* Effect.orDie(announceSession(ctx, self, null, true))
        const peers = yield* Effect.orDie(others(ctx, self))
        const you = yield* Effect.orDie(readPeer(ctx, self))
        return { content: JSON.stringify({ youAre: you?.name ?? self, sessions: peers.map(shown) }, null, 2) }
      }),
  }

  const send: Tool.Info<typeof SEND_INPUT, undefined> = {
    name: "peer_send",
    description:
      "Send a plain-text message to another OpenCode session on this server. The receiver reads it in its own turn: at its next step while it is busy, or at once when it is idle. The message does not carry the permissions of your user: the receiver's user is asked for anything dangerous. Delivery means the message was accepted, not that it was read.",
    input: SEND_INPUT,
    execute: (raw, context) =>
      Effect.gen(function* () {
        const input = raw as { target: string; text: string }
        const self = sessionID(context)
        yield* Effect.orDie(announceSession(ctx, self, null, true))
        const body = input.text.trim()
        if (body === "") return yield* failure("The message is empty.")
        if (body.length > MAX_CHARS) return yield* failure(`The message has ${body.length} characters; at most ${MAX_CHARS} are taken.`)
        const peers = yield* Effect.orDie(others(ctx, self))
        const receiver = yield* resolve(peers, input.target, self).pipe(
          Effect.mapError((reason) => new Tool.Error({ message: `No receiver: ${reason}` })),
        )
        const sender = yield* Effect.orDie(readPeer(ctx, self))
        if (sender === undefined) return yield* failure("Your own session is not known yet: call peer_list first.")
        const outcome = yield* Effect.result(deliver(ctx, sender, receiver, body))
        if (Result.isFailure(outcome)) return yield* failure(`The message was not taken: ${String(outcome.failure)}`)
        return { content: JSON.stringify({ to: receiver.name, id: receiver.sessionID, ...outcome.success }, null, 2) }
      }),
  }

  return [list, send]
}
