/** The OpenAI-compatible face (streaming, as the provider of the stand asks) of the model without intelligence. */
import { reply } from "./fake-model.ts"

const port = Number(process.argv[2])
Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(request) {
    const path = new URL(request.url).pathname
    if (path === "/v1/models") return Response.json({ object: "list", data: [{ id: "fake", object: "model" }] })
    if (path === "/v1/chat/completions") {
      const body = await request.json()
      await Bun.sleep(400)
      const { content, calls } = reply(body.messages)
      // The answer is streamed as the OpenAI SDK of the provider expects it.
      const chunk = (delta: object, finish: string | null = null) =>
        `data: ${JSON.stringify({ id: "chatcmpl-fake", object: "chat.completion.chunk", created: 0, model: "fake", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      const stream = new ReadableStream({
        start(controller) {
          const encoder = new TextEncoder()
          const emit = (text: string) => controller.enqueue(encoder.encode(text))
          emit(chunk({ role: "assistant", content: "" }))
          if (content !== null) emit(chunk({ content }))
          for (const [index, one] of (calls ?? []).entries()) {
            emit(chunk({ tool_calls: [{ index, ...one }] }))
          }
          emit(chunk({}, calls ? "tool_calls" : "stop"))
          emit("data: [DONE]\n\n")
          controller.close()
        },
      })
      return new Response(stream, { headers: { "content-type": "text/event-stream" } })
    }
    return new Response(`unexpected ${request.method} ${path}`, { status: 404 })
  },
})
console.log(`model on http://127.0.0.1:${port}`)
