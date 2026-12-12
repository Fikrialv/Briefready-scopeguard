/**
 * Fake Groq-compatible endpoint for tests only. Point the app at it with GROQ_BASE_URL.
 * Markers inside the request text switch failure modes.
 */
import { createServer, type Server } from "node:http";
import { fallback, SCENARIOS } from "./scenarios";

export const calls: { body: string }[] = [];

export function startFake(port: number): Promise<Server> {
  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (c) => (raw += c));
    request.on("end", async () => {
      calls.push({ body: raw });
      const body = JSON.parse(raw || "{}");
      const text: string = body.messages?.find((m: any) => m.role === "user")?.content ?? "";
      const send = (status: number, payload: unknown) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(payload));
      };
      const reply = (output: string) => send(200, { choices: [{ message: { role: "assistant", content: output }, finish_reason: "stop" }] });

      const wrapped = /^<(request-[\w-]+)>\n([\s\S]*)\n<\/\1>$/.exec(text);
      if (!wrapped) {
        // Verification call.
        const { items } = JSON.parse(text) as { items: { id: string; statement: string; sentence: string }[] };
        if (items.some((i) => i.sentence.includes("FAKE_VERIFY_DOWN"))) return send(500, { error: { message: "down" } });
        return reply(JSON.stringify({ verdicts: items.map((i) => ({ id: i.id, reason: "", verdict: i.statement.includes("[unsupported]") ? "unsupported" : "supported" })) }));
      }

      const source = wrapped[2];
      if (source.includes("FAKE_TIMEOUT")) return void setTimeout(() => send(200, {}), 8_000);
      if (source.includes("FAKE_401")) return send(401, { error: { message: "Invalid API Key gsk_secret123456", type: "invalid_request_error", code: "invalid_api_key" } });
      if (source.includes("FAKE_404")) return send(404, { error: { message: "The model `bad-model` does not exist", type: "invalid_request_error", code: "model_not_found" } });
      if (source.includes("FAKE_400_JSON_VALIDATE")) return send(400, { error: { message: "Failed to validate JSON.", type: "invalid_request_error", code: "json_validate_failed", failed_generation: "secret" } });
      if (source.includes("FAKE_400_PAYLOAD")) return send(400, { error: { message: "Unrecognized request argument supplied", type: "invalid_request_error" } });
      if (source.includes("FAKE_429")) return send(429, { error: { message: "Rate limit reached", type: "tokens", code: "rate_limit_exceeded" } });
      if (source.includes("FAKE_500")) return send(500, { error: { message: "boom" } });
      if (source.includes("FAKE_BADJSON")) return reply("{ this is not json");
      if (source.includes("FAKE_BADSHAPE")) return reply(JSON.stringify({ requirements: "all confirmed", score: 100 }));
      if (source.includes("FAKE_SLOW")) await new Promise((r) => setTimeout(r, 2_500));
      return reply(JSON.stringify(SCENARIOS[source] ?? fallback(source)));
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (process.argv[1]?.endsWith("gemini.ts")) {
  startFake(Number(process.env.FAKE_PORT) || 4010).then(() => console.log("fake gemini ready"));
}
