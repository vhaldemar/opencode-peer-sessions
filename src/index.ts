/**
 * peer-sessions: messages between the OpenCode sessions of one server. The
 * sessions are equal: any of them can name any other and send it a letter.
 */
import { Effect, Option } from "effect"
import { Plugin } from "@opencode/plugin/effect"
import { methods } from "./methods.ts"
import { announceSession } from "./context.ts"
import * as journal from "./journal.ts"
import { PeerSessions } from "./rpc.ts"
import { tools } from "./tools.ts"

export default Plugin.define({
  id: "peer-sessions",
  effect: (ctx) =>
    Effect.gen(function* () {
      yield* journal.info("plugin loaded", { directory: ctx.location?.directory })

      yield* ctx.tool.transform((editor) => {
        for (const tool of tools(ctx)) editor.add(tool)
      })
      // The window of `/peers` (the interface part) asks through this contract.
      yield* Effect.orDie(ctx.rpc.register(PeerSessions, methods(ctx)))

      // A sign of life of a session: its turn began or is going on. The
      // letters of the plugin wake the receiver the same way, and such a
      // turn is a sign of life too.
      yield* ctx.session.hook("prompt", (input) =>
        Effect.gen(function* () {
          const sessionID = input.sessionID as string
          const found = yield* Effect.option(ctx.session.get({ sessionID: input.sessionID }))
          const title = Option.isSome(found) ? (found.value.title ?? null) : null
          yield* journal.debug("turn of a session began", { session: sessionID, title })
          yield* Effect.orDie(announceSession(ctx, sessionID, title, true))
        }),
      )

      // The turn of a session ended: the session is idle, unless work of
      // another kind still goes on in it.
      yield* ctx.session.hook("experimental.idle", (input) =>
        Effect.orDie(announceSession(ctx, input.sessionID as string, null, input.background.length > 0)),
      )
    }),
})
