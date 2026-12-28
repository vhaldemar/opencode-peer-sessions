/**
 * How the interface part speaks to the server part of the plugin: through
 * `serverOf(context)` and nothing else. A call is made again while the
 * server part of the directory is not there yet: OpenCode unloads it for a
 * directory without activity and loads it again at the first request, which
 * it refuses before the copy is there (`rpc.unavailable`). Anything else —
 * an answer or a refusal of the method — is final.
 */
import type { Plugin } from "@opencode/plugin/tui"
import { PeerSessions } from "../rpc.ts"

/** The pauses before the second attempt, the third one and so on; the last one is repeated. */
const PAUSES_MS: readonly number[] = [250, 500, 1_000, 2_000]
/** How long to keep asking in total. */
const LIMIT_MS = 20_000

/** The outcome of a call: the answer, or the text of the refusal. */
export type Attempt<A> = { readonly ok: true; readonly value: A } | { readonly ok: false; readonly error: string }

/** Whether the server part is not there yet, by the shape of the refusal (checked live on 2.5.1). */
export function serverAbsent(error: unknown): boolean {
  const refusal = (error ?? {}) as { type?: unknown; name?: unknown; reason?: unknown }
  return refusal.type === "rpc.unavailable" || (refusal.name === "ClientError" && refusal.reason === "Transport")
}

/** The message of a refusal of any shape. */
export function refusalText(error: unknown): string {
  const message = (error as { message?: unknown } | null | undefined)?.message
  return typeof message === "string" ? message : String(error)
}

export function serverOf(context: Plugin.Context) {
  // The client is taken at every attempt: it is new after the server restarts.
  const methods = () => context.client.rpc(PeerSessions) as unknown as Record<string, (input: object) => Promise<unknown>>
  return {
    async call<A>(method: keyof typeof PeerSessions.methods, input: object, alive: () => boolean = () => true): Promise<Attempt<A>> {
      const startedAt = Date.now()
      for (let attempt = 0; ; attempt++) {
        let outcome: Attempt<A>
        try {
          outcome = { ok: true, value: (await methods()[method](input)) as A }
        } catch (caught) {
          outcome = { ok: false, error: refusalText(caught) }
          const pause = PAUSES_MS[Math.min(attempt, PAUSES_MS.length - 1)]
          if (!serverAbsent(caught) || Date.now() + pause - startedAt > LIMIT_MS) return outcome
          await new Promise((done) => setTimeout(done, pause))
          if (!alive()) return outcome
          continue
        }
        return outcome
      }
    },
  }
}
