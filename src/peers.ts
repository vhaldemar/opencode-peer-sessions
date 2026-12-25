/** Peers as the model sees them, and how a letter finds its receiver. */
import { Effect, Option } from "effect"
import { type ContextOfPlugin, nameOf } from "./context.ts"
import { type Peer, listPeers } from "./registry.ts"

/** The peers of a session: the other sessions that showed life, the freshest first. */
export function others(ctx: ContextOfPlugin, self: string): Effect.Effect<Peer[]> {
  return Effect.gen(function* () {
    const peers = (yield* listPeers(ctx, Date.now())).filter((peer) => peer.sessionID !== self)
    // The title is taken from OpenCode for a session whose record has none.
    const titled = yield* Effect.forEach(peers, (peer) =>
      peer.title === null
        ? Effect.map(Effect.option(ctx.session.get({ sessionID: peer.sessionID as never })), (found) =>
            Option.isSome(found) && found.value.title ? { ...peer, title: found.value.title } : peer,
          )
        : Effect.succeed(peer),
    )
    return titled
  })
}

export function describe(peers: ReadonlyArray<Peer>): string {
  if (peers.length === 0) return "No other session is present. A session appears here after it sends one message."
  const lines = peers.map((peer) =>
    [
      peer.busy ? "[busy]" : "[idle]",
      peer.name,
      peer.title === null ? "" : `"${peer.title}"`,
      peer.directory,
      peer.policy === "accept" ? "" : `accepts: ${peer.policy}`,
      `id ${peer.sessionID}`,
    ]
      .filter((part) => part !== "")
      .join("  ·  "),
  )
  return ["Other sessions:", ...lines].join("\n")
}

/**
 * Finds a receiver by its name or title (not case-sensitive), by the
 * beginning of its id, or by the beginning of its name. An address that fits
 * no peer, or more than one, is a mistake of the address.
 */
export function resolve(peers: ReadonlyArray<Peer>, address: string, self: string): Effect.Effect<Peer, string> {
  const wanted = address.trim()
  const low = wanted.toLowerCase()
  const candidates = peers.filter((peer) => peer.sessionID !== self)
  const same = (one: string) => one.toLowerCase() === low
  const ambiguous = (fits: ReadonlyArray<Peer>) =>
    `"${wanted}" fits ${fits.length} sessions: ${fits.map((peer) => `${peer.name} (${peer.sessionID})`).join(", ")}. Name the id.`
  const byName = candidates.filter((peer) => same(peer.name) || same(peer.title ?? ""))
  if (byName.length === 1) return Effect.succeed(byName[0])
  if (byName.length > 1) return Effect.fail(ambiguous(byName))
  const byPart = candidates.filter((peer) => peer.sessionID.startsWith(wanted) || peer.name.toLowerCase().startsWith(low))
  if (byPart.length === 1) return Effect.succeed(byPart[0])
  if (byPart.length > 1) return Effect.fail(ambiguous(byPart))
  return Effect.fail(`there is no session named "${wanted}": call peer_list`)
}
