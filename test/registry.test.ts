import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import type { Schema } from "effect"
import type { ContextOfPlugin } from "../src/context.ts"
import { accept, deliver } from "../src/mail.ts"
import { resolve } from "../src/peers.ts"
import { type Letter, type Peer, listPeers, readInbox, readPeer, saveInbox } from "../src/registry.ts"

/** The storage of the tests: one map, as the storage of the plugin is one for every copy. */
function storage() {
  const map = new Map<string, unknown>()
  return {
    map,
    get: (key: string) => Effect.sync(() => map.get(key) as Schema.Json | undefined),
    set: (key: string, value: Schema.Json) =>
      Effect.sync(() => {
        map.set(key, JSON.parse(JSON.stringify(value)))
      }),
    remove: (key: string) =>
      Effect.sync(() => {
        map.delete(key)
      }),
    scan: (options: { prefix: string }) =>
      Effect.sync(() => ({
        entries: [...map].filter(([key]) => key.startsWith(options.prefix)).map(([key, value]) => ({ key, value: value as Schema.Json })),
      })),
  }
}

const peer = (sessionID: string, fields: Partial<Peer> = {}): Peer => ({
  sessionID,
  name: sessionID,
  title: null,
  directory: "/work/a",
  busy: false,
  updatedAt: Date.now(),
  policy: "accept",
  ...fields,
})

interface Fake {
  storage: ReturnType<typeof storage>
  session: { synthetic: (input: { sessionID: string; text: string; delivery?: string }) => Effect.Effect<void> }
}

/** The map behind the storage of a fake copy. */

/** A copy of the plugin with a fake storage and a list of the messages it was asked to show. */
function plugin(peers: Peer[]) {
  const store = storage()
  const shown: { sessionID: string; text: string; delivery: string | undefined }[] = []
  const ctx = {
    storage: store,
    session: {
      synthetic: (input: { sessionID: string; text: string; delivery?: string }) =>
        Effect.sync(() => {
          shown.push({ sessionID: input.sessionID, text: input.text, delivery: input.delivery })
        }),
    },
  } as unknown as Fake
  /** The effect is run to the end; its failure rejects the promise. */
  const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.orDie(effect))
  const setUp = Effect.forEach(peers, (one) => ctx.storage.set(`peer:${one.sessionID}`, one as unknown as Schema.Json))
  return { ctx: ctx as unknown as ContextOfPlugin, map: store.map, shown, run, setUp }
}

const noError = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.orDie(effect))

describe("the registry", () => {
  test("a peer is listed while its session showed life during the present time, the freshest first", async () => {
    const { ctx, setUp, run } = plugin([])
    await noError(
      Effect.all([
        setUp,
        ctx.storage.set("peer:ses_old", peer("ses_old", { updatedAt: Date.now() - 2 * 24 * 60 * 60 * 1000 }) as unknown as Schema.Json),
        ctx.storage.set("peer:ses_new", peer("ses_new", { updatedAt: Date.now() }) as unknown as Schema.Json),
        ctx.storage.set("peer:ses_mid", peer("ses_mid", { updatedAt: Date.now() - 1000 }) as unknown as Schema.Json),
      ]),
    )
    expect((await run(listPeers(ctx, Date.now()))).map((one) => one.sessionID)).toEqual(["ses_new", "ses_mid"])
    expect((await run(readPeer(ctx, "ses_old")))?.name).toBe("ses_old")
  })

  test("the queue of a session is kept apart from the others and is emptied by an empty list", async () => {
    const { ctx, map, run } = plugin([])
    const letter: Letter = { id: "l1", from: "ses_a", fromName: "a", text: "hi", sentAt: 1 }
    await noError(saveInbox(ctx, "ses_b", [letter]))
    expect(await run(readInbox(ctx, "ses_b"))).toEqual([letter])
    expect(await run(readInbox(ctx, "ses_a"))).toEqual([])
    await noError(saveInbox(ctx, "ses_b", []))
    expect(map.has("inbox:ses_b")).toBe(false)
  })
})

describe("a letter", () => {
  test("reaches a busy session at its next step and a resting one by a new turn", async () => {
    const { ctx, shown, setUp, run } = plugin([peer("ses_a"), peer("ses_b", { busy: true })])
    await noError(setUp)
    const a = (await run(readPeer(ctx, "ses_a")))!
    const b = (await run(readPeer(ctx, "ses_b")))!
    expect(await run(deliver(ctx, a, b, "are you there?"))).toEqual({ kind: "delivered", delivery: "steer" })
    expect(await run(deliver(ctx, b, a, "yes"))).toEqual({ kind: "delivered", delivery: "queue" })
    expect(shown.map((one) => [one.sessionID, one.delivery])).toEqual([
      ["ses_b", "steer"],
      ["ses_a", "queue"],
    ])
    expect(shown[0].text).toContain('from the session "ses_a"')
    expect(shown[0].text).toContain("are you there?")
    expect(shown[0].text).toContain('peer_send with target "ses_a"')
  })

  test("is held by a session with the policy `hold` and is given to it when it is accepted", async () => {
    const { ctx, shown, setUp, run } = plugin([peer("ses_a"), peer("ses_b", { policy: "hold", busy: true })])
    await noError(setUp)
    const a = (await run(readPeer(ctx, "ses_a")))!
    const b = (await run(readPeer(ctx, "ses_b")))!
    expect(await run(deliver(ctx, a, b, "later"))).toEqual({ kind: "held" })
    expect(shown).toEqual([])
    const held = await run(readInbox(ctx, "ses_b"))
    expect(held.map((one) => [one.from, one.text])).toEqual([["ses_a", "later"]])
    expect(await run(accept(ctx, b, held))).toBe(1)
    expect(shown.map((one) => one.delivery)).toEqual(["steer"])
    expect(await run(readInbox(ctx, "ses_b"))).toEqual([])
  })

  test("of another directory is held by the policy `auto` and refused by `refuse`", async () => {
    const { ctx, setUp, run } = plugin([peer("ses_a"), peer("ses_b", { policy: "auto", directory: "/work/b" }), peer("ses_c", { policy: "refuse" })])
    await noError(setUp)
    const a = (await run(readPeer(ctx, "ses_a")))!
    const b = (await run(readPeer(ctx, "ses_b")))!
    const c = (await run(readPeer(ctx, "ses_c")))!
    expect(await run(deliver(ctx, a, b, "hello"))).toEqual({ kind: "held" })
    expect(await run(deliver(ctx, a, c, "hello"))).toEqual({ kind: "refused", reason: 'the session "ses_c" does not accept messages' })
  })
})

describe("an address", () => {
  const peers = [peer("ses_alpha", { name: "frontend" }), peer("ses_beta", { name: "frontend-2", title: "Fix login" }), peer("ses_gamma", { name: "frontend-2" })]
  const find = (address: string) => Effect.runPromise(Effect.orDie(resolve(peers, address, "ses_gamma")))

  test("is the name, the title or the beginning of the id of the receiver", async () => {
    expect((await find("Frontend")).sessionID).toBe("ses_alpha")
    expect((await find("Fix login")).sessionID).toBe("ses_beta")
    expect((await find("ses_be")).sessionID).toBe("ses_beta")
  })
  test("that fits no session is refused", async () => {
    await expect(find("nobody")).rejects.toThrow("there is no session")
  })
  test("that fits several sessions is refused with their names", async () => {
    await expect(find("front")).rejects.toThrow("fits 2 sessions")
  })
})
