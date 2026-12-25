/**
 * The commands of the user: to see the peers, to name a session, to read
 * the messages held for it. What a command has to say, the session shows to
 * the user as a notice.
 */
import { Effect, Exit } from "effect"
import { announceSession, notice, rename } from "./context.ts"
import type { ContextOfPlugin } from "./context.ts"
import { accept, drop } from "./mail.ts"
import { describe, others } from "./peers.ts"
import { type Letter, type Peer, readInbox } from "./registry.ts"

// What a command says is shown to the user by the feed; the model reads the same text when it speaks next.
const HEAD = "[the answer of the plugin peer-sessions to a command of the user; the user has seen it already]\n"
const TAIL = ""

function listLetters(letters: ReadonlyArray<Letter>): string {
  if (letters.length === 0) return "The queue of this session is empty."
  return [
    "Messages waiting for a decision:",
    ...letters.map(
      (one, index) =>
        `  ${index + 1}. From "${one.fromName}" (${one.from}), ${new Date(one.sentAt).toISOString()}\n     ${one.text.replace(/\n/g, "\n     ")}`,
    ),
    "To pass a message to this session: /peers-inbox accept N. To forget them: /peers-inbox drop all.",
  ].join("\n")
}

/** A command says what it did; its failure is also said, to the user. */
type Run = (sessionID: string, self: Peer | undefined, args: string) => Effect.Effect<string, unknown>

function command(name: string, description: string, run: Run, ctx: ContextOfPlugin) {
  return {
    name,
    description,
    execute: (input: { sessionID: string; prompt: { text: string } }) =>
      Effect.gen(function* () {
        const sessionID = input.sessionID as string
        const announced = yield* Effect.exit(announceSession(ctx, sessionID, null, true))
        const self = Exit.isSuccess(announced) ? announced.value : undefined
        const args = input.prompt.text.replace(new RegExp(`^/${name}\\s*`), "").trim()
        const done = yield* Effect.exit(run(sessionID, self, args))
        const text = Exit.isSuccess(done) ? done.value : `The command /${name} failed: ${String(done.cause)}`
        yield* Effect.exit(notice(ctx, sessionID, `${HEAD}${text}${TAIL}`, false))
      }),
  }
}

export function commands(ctx: ContextOfPlugin) {
  return [
    command(
      "peers",
      "Show the other sessions this one can talk to",
      (sessionID) => Effect.map(others(ctx, sessionID), describe),
      ctx,
    ),
    command(
      "peer-name",
      "Name this session: the name other sessions address it by",
      (sessionID, self, args) =>
        Effect.gen(function* () {
          const name = args.trim()
          if (name === "") {
            return self === undefined ? "This session has no name yet." : `This session is named "${self.name}". To rename it: /peer-name <name>`
          }
          yield* rename(ctx, sessionID, name)
          return `This session is now named "${name}".`
        }),
      ctx,
    ),
    command(
      "peers-inbox",
      "Messages held for this session: `accept N` passes one to the session, `drop all` forgets them",
      (sessionID, self, args) =>
        Effect.gen(function* () {
          const [action, number] = args.split(/\s+/)
          const letters = yield* readInbox(ctx, sessionID)
          if (action === undefined) return listLetters(letters)
          if (self === undefined) return "This session is not known yet: call /peers first."
          if (action === "accept" && number !== undefined) {
            const one = letters[Number(number) - 1]
            if (one === undefined) return `There is no message ${number}.`
            yield* accept(ctx, self, [one])
            return `Message ${number} was passed to this session.`
          }
          if (action === "drop" && number === "all") {
            return `${yield* drop(ctx, self)} messages forgotten.`
          }
          return "Usage: /peers-inbox [accept N | drop all]"
        }),
      ctx,
    ),
  ]
}
