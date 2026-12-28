/**
 * The contract between the interface part and the server part of the plugin
 * (`src/tui/` asks, `src/methods.ts` answers): what the window of `/peers`
 * shows and does. The schemas are plain JSON Schema, so they carry no
 * TypeScript types: the types of the answers are written next to them.
 * A method does not fail for a reason the user can act on: its answer says
 * it in `said` instead.
 */
import { Rpc } from "@opencode/plugin/rpc"

const PEER_PROPERTIES = {
  sessionID: { type: "string" },
  name: { type: "string" },
  title: { type: ["string", "null"] },
  directory: { type: "string" },
  busy: { type: "boolean" },
  updatedAt: { type: "number" },
  policy: { type: "string", enum: ["accept", "auto", "hold", "refuse"] },
} as const

const LETTER_PROPERTIES = {
  id: { type: "string" },
  from: { type: "string" },
  fromName: { type: "string" },
  text: { type: "string" },
  sentAt: { type: "number" },
} as const

const LETTERS = { type: "array", items: { type: "object", properties: LETTER_PROPERTIES, required: Object.keys(LETTER_PROPERTIES), additionalProperties: false } }
const PEERS = { type: "array", items: { type: "object", properties: PEER_PROPERTIES, required: Object.keys(PEER_PROPERTIES), additionalProperties: false } }
const NO_INPUT = { type: "object", properties: {}, additionalProperties: false }
const NAME_INPUT = { type: "object", properties: { sessionID: { type: "string" }, directory: { type: "string" }, name: { type: "string" } }, required: ["sessionID", "directory", "name"], additionalProperties: false }
const SESSION_INPUT = { type: "object", properties: { sessionID: { type: "string" } }, required: ["sessionID"], additionalProperties: false }

/** The id under which the server part of the plugin registers the contract. */
export const PEER_SESSIONS_RPC = "peer-sessions"

export const PeerSessions = Rpc.define({
  id: PEER_SESSIONS_RPC,
  methods: {
    /** The other sessions that are present, and the name of the one that asks. */
    list: {
      input: SESSION_INPUT,
      output: {
        type: "object",
        properties: {
          /** `null` until the session showed life or was named. */
          youAre: { type: ["string", "null"] },
          sessions: PEERS,
        },
        required: ["youAre", "sessions"],
        additionalProperties: false,
      },
    },
    /** The messages held for the session. */
    inbox: {
      input: SESSION_INPUT,
      output: { type: "object", properties: { letters: LETTERS }, required: ["letters"], additionalProperties: false },
    },
    /** Gives the session a name; the name stays through every later refresh of its record. */
    rename: {
      input: NAME_INPUT,
      output: {
        type: "object",
        properties: {
          name: { type: "string" },
          /** Why the session was not named; absent when it was. */
          said: { type: "string" },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
    /** Passes one held message (the first is `1`) to the session; the answer tells what is held after it. */
    accept: {
      input: { type: "object", properties: { sessionID: { type: "string" }, number: { type: "number" } }, required: ["sessionID", "number"], additionalProperties: false },
      output: {
        type: "object",
        properties: { letters: LETTERS, said: { type: "string" } },
        required: ["letters", "said"],
        additionalProperties: false,
      },
    },
    /** Forgets every held message of the session; the answer tells how many there were and what is held after it. */
    drop: {
      input: SESSION_INPUT,
      output: {
        type: "object",
        properties: { letters: LETTERS, said: { type: "string" } },
        required: ["letters", "said"],
        additionalProperties: false,
      },
    },
  },
  events: {},
})

export type PeerSeen = {
  readonly sessionID: string
  readonly name: string
  readonly title: string | null
  readonly directory: string
  readonly busy: boolean
  readonly updatedAt: number
  readonly policy: string
}

export type LetterSeen = {
  readonly id: string
  readonly from: string
  readonly fromName: string
  readonly text: string
  readonly sentAt: number
}

export type PeersAnswer = { readonly youAre: string | null; readonly sessions: readonly PeerSeen[] }
export type LettersAnswer = { readonly letters: readonly LetterSeen[]; readonly said: string }
