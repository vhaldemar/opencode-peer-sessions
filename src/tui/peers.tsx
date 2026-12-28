/**
 * The window of `/peers`: the other sessions that are present, the name of
 * this session and the messages held for it. A held message is passed to
 * this session by its number and all are forgotten with `d`; what was done
 * is said under them. The lines are made from the answers of the server
 * part; this only draws them.
 */
import { TextAttributes, type ScrollBoxRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { For, Show, createSignal, onCleanup } from "solid-js"
import { type LetterSeen, type PeersAnswer } from "../rpc.ts"
import type { Attempt } from "./rpc.js"

export type Line = { readonly kind: "text"; readonly text: string; readonly error?: true } | { readonly kind: "heading"; readonly text: string }

/** The last part of a path: the name of the directory. */
const short = (path: string) => path.split("/").filter((part) => part !== "").pop() ?? path

export function linesOf(
  peers: PeersAnswer | undefined,
  letters: readonly LetterSeen[] | undefined,
  said: string | undefined,
  home: boolean,
): Line[] {
  const lines: Line[] = []
  if (home) {
    lines.push({ kind: "text", text: "This is the home screen. The name of a session and the messages held for it are shown inside the session." })
  } else {
    lines.push({ kind: "heading", text: "This session" })
    if (peers === undefined) lines.push({ kind: "text", text: "Asking the plugin…" })
    else lines.push({ kind: "text", text: peers.youAre === null ? "Has no name yet: /peer-name <name>" : `Named "${peers.youAre}"` })
  }

  lines.push({ kind: "heading", text: "Other sessions" })
  if (peers !== undefined && peers.sessions.length === 0) {
    lines.push({ kind: "text", text: "No other session is present. A session appears here after it sends one message." })
  }
  for (const peer of peers?.sessions ?? []) {
    const facts = [peer.title === null ? "" : `"${peer.title}"`, short(peer.directory), `id ${peer.sessionID}`].filter((part) => part !== "")
    lines.push({ kind: "text", text: `${peer.busy ? "[busy] " : "[idle] "}${peer.name} — ${facts.join(" — ")}` })
  }

  if (home) return lines
  lines.push({ kind: "heading", text: "Held messages" })
  if (letters === undefined) lines.push({ kind: "text", text: "Asking the plugin…" })
  else if (letters.length === 0) lines.push({ kind: "text", text: "None." })
  for (const [index, letter] of (letters ?? []).entries()) {
    lines.push({ kind: "text", text: `${index + 1}. From "${letter.fromName}": ${letter.text.replace(/\s+/g, " ")}` })
  }
  if (said !== undefined) lines.push({ kind: "text", text: said })
  return lines
}

/** The whole window as text, for the clipboard. */
export function textOf(lines: readonly Line[]): string {
  return lines.map((line) => line.text).join("\n")
}

export function PeersDialog(props: {
  context: Plugin.Context
  /** The session of the window; `undefined` on the home screen. */
  session: { readonly sessionID: string; readonly directory: string } | undefined
  list: (alive: () => boolean) => Promise<Attempt<PeersAnswer>>
  inbox: (alive: () => boolean) => Promise<Attempt<{ letters: readonly LetterSeen[] }>>
  act: (what: "accept" | "drop", number: number | undefined, alive: () => boolean) => Promise<Attempt<{ letters: readonly LetterSeen[]; said: string }>>
}) {
  const [peers, setPeers] = createSignal<PeersAnswer>()
  const [letters, setLetters] = createSignal<readonly LetterSeen[]>()
  const [said, setSaid] = createSignal<string>()
  const [failure, setFailure] = createSignal<string>()
  const [scroller, setScroller] = createSignal<ScrollBoxRenderable>()
  const [rows, setRows] = createSignal(props.context.renderer.height)
  let open = true
  const alive = () => open

  const read = async () => {
    const [listed, held] = await Promise.all([props.list(alive), props.session === undefined ? Promise.resolve<Attempt<{ letters: readonly LetterSeen[] }>>({ ok: true, value: { letters: [] } }) : props.inbox(alive)])
    if (!open) return
    setPeers(listed.ok ? listed.value : undefined)
    setLetters(held.ok ? held.value.letters : undefined)
    setFailure(listed.ok ? (held.ok ? undefined : held.error) : listed.error)
  }
  const act = async (what: "accept" | "drop", number?: number) => {
    const answer = await props.act(what, number, alive)
    if (!open) return
    setSaid(answer.ok ? answer.value.said : answer.error)
    if (answer.ok) setLetters(answer.value.letters)
  }
  void read()

  const renderer = props.context.renderer
  const resized = () => setRows(renderer.height)
  renderer.on("resize", resized)
  onCleanup(() => {
    open = false
    renderer.off("resize", resized)
  })

  // The keys act only while the window is open: the layer is modal.
  props.context.keymap.layer(() => ({
    mode: "modal",
    enabled: () => true,
    priority: 1000,
    commands: [
      { id: "peer-sessions.peers.refresh", title: "Peers: ask again", bind: "r", run: () => void read() },
      { id: "peer-sessions.peers.drop", title: "Peers: forget the held messages", bind: "d", run: () => void act("drop") },
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => ({
        id: `peer-sessions.peers.accept-${number}`,
        title: `Peers: pass message ${number} to this session`,
        bind: String(number),
        run: () => void act("accept", number),
      })),
      { id: "peer-sessions.peers.up", title: "Peers: line up", bind: "up", run: () => scroller()?.scrollBy(-1) },
      { id: "peer-sessions.peers.down", title: "Peers: line down", bind: "down", run: () => scroller()?.scrollBy(1) },
      { id: "peer-sessions.peers.top", title: "Peers: to the start", bind: "home", run: () => scroller()?.scrollTo(0) },
      {
        id: "peer-sessions.peers.bottom",
        title: "Peers: to the end",
        bind: "end",
        run: () => {
          const box = scroller()
          if (box !== undefined) box.scrollTo(box.scrollHeight)
        },
      },
    ],
  }))

  const lines = () => {
    const failureNow = failure()
    const shown = linesOf(peers(), letters(), said(), props.session === undefined)
    return failureNow === undefined ? shown : [...shown, { kind: "text" as const, text: failureNow, error: true as const }]
  }
  const theme = () => props.context.theme

  return (
    <box paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}>
      <box flexDirection="row" justifyContent="space-between" gap={2}>
        <text attributes={TextAttributes.BOLD} fg={theme().text.base}>
          Peer sessions
        </text>
        <text fg={theme().text.muted} flexShrink={0}>
          esc
        </text>
      </box>
      <scrollbox ref={setScroller} maxHeight={Math.max(1, rows() - 8)} contentOptions={{ minHeight: 0 }}>
        <For each={lines()}>
          {(line) => (
            <Show when={line.kind === "heading"} fallback={<text fg={line.kind === "text" && line.error ? theme().text.feedback.error.base : theme().text.base} wrapMode="word">{line.text}</text>}>
              <text fg={theme().text.muted} attributes={TextAttributes.BOLD}>
                {line.text}
              </text>
            </Show>
          )}
        </For>
      </scrollbox>
      <text fg={theme().text.muted} flexShrink={0}>
        {props.session === undefined ? "r ask again" : "r ask again · 1–9 pass a held message to this session · d forget them all"}
      </text>
    </box>
  )
}
