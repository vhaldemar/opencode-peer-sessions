/**
 * Delivery of letters to their receiver. The policy is the receiver's: the
 * copy of the sender acts on a letter, and the policy is read from the record
 * of the receiver.
 */
import { Effect } from "effect"
import { type ContextOfPlugin } from "./context.ts"
import { type Letter, type Peer, readInbox, saveInbox } from "./registry.ts"
import * as journal from "./journal.ts"
import { letter } from "./text.ts"

export type Outcome =
  | { readonly kind: "delivered"; readonly delivery: "steer" | "queue" }
  | { readonly kind: "held" }
  | { readonly kind: "refused"; readonly reason: string }

/** Gives letters to the receiver: each one becomes a message of its session. */
export function give(ctx: ContextOfPlugin, receiver: Peer, letters: ReadonlyArray<Letter>): Effect.Effect<void, unknown> {
  return Effect.forEach(letters, (one) =>
    Effect.gen(function* () {
      yield* journal.info("letter given to a session", { to: receiver.sessionID, from: one.from, delivery: receiver.busy ? "steer" : "queue" })
      yield* ctx.session.synthetic({
        sessionID: receiver.sessionID as never,
        text: letter({ name: one.fromName, sessionID: one.from }, { name: receiver.name, sessionID: receiver.sessionID }, one.text),
        // While the receiver works, a letter reaches it at its next step; a
        // resting session starts a turn for it.
        delivery: receiver.busy ? "steer" : "queue",
        // The feed of the session shows this description: the sender and the whole letter.
        description: feedLine(one),
        metadata: { peerMessage: { from: one.from, fromName: one.fromName, id: one.id } },
      })
    }),
  )
}

export function deliver(ctx: ContextOfPlugin, sender: Peer, receiver: Peer, text: string): Effect.Effect<Outcome, unknown> {
  return Effect.gen(function* () {
    const verdict = gate(receiver, sender)
    if (verdict !== undefined) {
      if (verdict.kind === "refused") return verdict
      const sentAt = Date.now()
      const held: Letter = {
        id: `${sender.sessionID.slice(0, 8)}-${sentAt.toString(36)}`,
        from: sender.sessionID,
        fromName: sender.name,
        text,
        sentAt,
      }
      const inbox = yield* readInbox(ctx, receiver.sessionID)
      yield* saveInbox(ctx, receiver.sessionID, [...inbox, held])
      return verdict
    }
    yield* give(ctx, receiver, [
      { id: `${sender.sessionID.slice(0, 8)}-${Date.now().toString(36)}`, from: sender.sessionID, fromName: sender.name, text, sentAt: Date.now() },
    ])
    return { kind: "delivered", delivery: receiver.busy ? "steer" : "queue" } as const
  })
}

/** What the feed of the session shows for a letter: the sender and the whole letter. */
function feedLine(one: Letter): string {
  return `letter from "${one.fromName}":\n${one.text.trim()}`
}

/** `accept` takes everything, `auto` takes the letters of its own directory. */
function gate(receiver: Peer, sender: Peer): Outcome | undefined {
  switch (receiver.policy) {
    case "accept":
      return undefined
    case "auto":
      return receiver.directory === sender.directory ? undefined : { kind: "held" }
    case "hold":
      return { kind: "held" }
    case "refuse":
      return { kind: "refused", reason: `the session "${receiver.name}" does not accept messages` }
  }
}

/** Passes the chosen letters of the queue to the receiver and forgets them. */
export function accept(ctx: ContextOfPlugin, receiver: Peer, chosen: ReadonlyArray<Letter>): Effect.Effect<number, unknown> {
  return Effect.gen(function* () {
    const rest = (yield* readInbox(ctx, receiver.sessionID)).filter((one) => !chosen.includes(one))
    yield* saveInbox(ctx, receiver.sessionID, rest)
    yield* give(ctx, receiver, chosen)
    return chosen.length
  })
}

export function drop(ctx: ContextOfPlugin, receiver: Peer): Effect.Effect<number, unknown> {
  return Effect.gen(function* () {
    const count = (yield* readInbox(ctx, receiver.sessionID)).length
    yield* saveInbox(ctx, receiver.sessionID, [])
    return count
  })
}
