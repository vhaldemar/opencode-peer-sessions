/**
 * A model without intelligence, for the stand: it answers by the state of the
 * conversation. Session "ping" lists the peers and sends a letter; the
 * session that got a letter answers with a line of its own.
 */
import { createHash } from "node:crypto"

type Call = { id: string; type: "function"; function: { name: string; arguments: string } }
type Message = { role: string; content?: unknown; tool_call_id?: string }

const call = (name: string, args: object): Call => ({
  id: "call_" + createHash("sha256").update(name + JSON.stringify(args)).digest("hex").slice(0, 16),
  type: "function",
  function: { name, arguments: JSON.stringify(args) },
})

/** Decides what the model says; exported so the driver can say what it expects. */
export function reply(messages: Message[]): { content: string | null; calls?: Call[] } {
  const whole = JSON.stringify(messages)
  // A session that got a letter says so and stops.
  if (whole.includes("[message from the session")) return { content: "PONG: the letter was read" }
  const user = messages.find((one) => one.role === "user")
  // Only the session asked to ping talks to the peers; the other one rests after its answer.
  if (!JSON.stringify(user).includes("ping")) return { content: "HERE: I am resting" }
  const results = messages.filter((one) => one.role === "tool")
  if (results.length === 0) return { content: null, calls: [call("peer_list", {})] }
  const listed = results.find((one) => JSON.stringify(one).includes("youAre"))
  const body = listed ? String(listed.content) : ""
  const start = body.indexOf('{')
  let sessions: { name: string }[] = []
  try {
    sessions = start < 0 ? [] : JSON.parse(body.slice(start)).sessions
  } catch {
    sessions = []
  }
  const sent = results.some((one) => JSON.stringify(one).includes("kind"))
  if (!sent && sessions.length > 0) {
    return { content: null, calls: [call("peer_send", { target: sessions[0].name, text: "hello from the other session" })] }
  }
  return { content: "SENT" }
}

export function answer(body: { messages: Message[] }) {
  const { content, calls } = reply(body.messages)
  return {
    id: "chatcmpl-fake",
    object: "chat.completion",
    created: 0,
    model: "fake",
    choices: [{ index: 0, message: { role: "assistant", content, tool_calls: calls }, finish_reason: calls ? "tool_calls" : "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }
}
