/**
 * Interface part: the window of the peers. Its commands are commands of this
 * part, so they do not reach the model and spend no turn of it:
 *
 * - `/peers` and `/peers-inbox` open the window (`peers.tsx`): the other
 * sessions that are present, the name of this session and the messages
 * held for it;
 * - `/peer-name <name>` names this session; asked without a name, a dialog
 * of its own says the name it has now and asks for a new one.
 *
 * Both are in the command palette (Ctrl+P). The server part is asked
 * through the contract (`src/rpc.ts`) and by nothing else.
 */
import { Plugin } from "@opencode/plugin/tui"
import type { LetterSeen, PeersAnswer } from "../rpc.js"
import { PeersDialog } from "./peers.js"
import { serverOf } from "./rpc.js"

const GROUP = "Peer sessions"

/** The session of the window that is on, if it is a session. */
function sessionOf(context: Plugin.Context) {
  const route = context.ui.router.current()
  if (route.type !== "session") return undefined
  return { sessionID: route.sessionID, directory: (context.data.session.get(route.sessionID) as { directory?: string } | undefined)?.directory ?? "" }
}

/** The word a command was given in the prompt, if any: `/peer-name word`. */
function argumentOf(input: string | undefined): string | undefined {
  const words = (input ?? "").trim().split(/\s+/).filter((word) => word !== "" && !word.startsWith("/"))
  return words.pop()
}

export default Plugin.define({
  id: "peer-sessions.tui",
  setup(context) {
    const server = serverOf(context)
    let alive = true
    const life = () => alive

    const open = () => {
      const session = sessionOf(context)
      const window = () => (
        <PeersDialog
          context={context}
          session={session}
          list={(open) => server.call<PeersAnswer>("list", { sessionID: session?.sessionID ?? "" }, open)}
          inbox={(open) => server.call<{ letters: readonly LetterSeen[] }>("inbox", { sessionID: session?.sessionID ?? "" }, open)}
          act={(what, number, open) =>
            server.call<{ letters: readonly LetterSeen[]; said: string }>(
              what,
              { sessionID: session?.sessionID ?? "", ...(number === undefined ? {} : { number }) },
              open,
            )
          }
        />
      )
      context.ui.dialog.show(window)
      context.ui.dialog.set({ size: "xlarge", centered: true })
    }

    const name = async (given: string | undefined) => {
      const session = sessionOf(context)
      if (session === undefined) {
        context.ui.toast.show({ message: "Open a session first: a name is given to a session", variant: "error" })
        return
      }
      // Without a name the dialog says the name the session has now and offers to change it.
      let asked = given
      if (asked === undefined) {
        const known = await server.call<PeersAnswer>("list", { sessionID: session.sessionID }, life)
        const now = known.ok && known.value.youAre !== null ? `This session is now named "${known.value.youAre}".` : "This session has no name yet."
        asked = await context.ui.dialog.prompt({
          title: "Name this session",
          description: `${now} Other sessions address it by this name: one word.`,
          placeholder: "one word",
          value: known.ok ? (known.value.youAre ?? "") : "",
        })
        if (asked === undefined || asked.trim() === "" || !life()) return
      }
      const answer = await server.call<{ name: string; said?: string }>("rename", { sessionID: session.sessionID, directory: session.directory, name: asked }, life)
      if (!life()) return
      context.ui.toast.show({
        message: answer.ok ? (answer.value.said ?? `This session is now named "${answer.value.name}"`) : `The session was not named: ${answer.error}`,
        variant: answer.ok ? "info" : "error",
      })
    }

    const command = (nameOfCommand: "peers" | "peers-inbox" | "peer-name", description: string, run: (input?: string) => void) => ({
      id: `peer-sessions.${nameOfCommand}`,
      title: nameOfCommand === "peer-name" ? "Peer sessions: name this session" : `Peer sessions: ${nameOfCommand === "peers" ? "other sessions" : "held messages"}`,
      description,
      group: GROUP,
      palette: true as const,
      slash: { name: nameOfCommand, arguments: true as const },
      run,
    })

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        command("peers", "The other sessions this one can talk to, and the messages held for it", () => void open()),
        command("peers-inbox", "The messages held for this session: pass one to it or forget them", () => void open()),
        command("peer-name", "Name this session: the name other sessions address it by", (input) => void name(argumentOf(input))),
      ],
    }))

    return () => {
      alive = false
    }
  },
})
