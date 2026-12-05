import { runPipeline } from "@/lib/agent/pipeline";
import type { PipelineEvent } from "@/lib/agent/types";
import { clientIp, reserveGeneration } from "@/lib/rate-limit";

// The agent takes ~60–120s; Vercel's default is 300s, set explicitly so it's visible.
export const maxDuration = 300;

/**
 * POST /api/generate  { query: string, force?: boolean }
 * → text/event-stream of PipelineEvent JSON, one per `data:` line, ending with a
 *   "done" | "cached" | "not_found" | "error" event.
 */
export async function POST(request: Request) {
  let body: { query?: unknown; force?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected a JSON body: { query }" }, { status: 400 });
  }
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query || query.length > 200) {
    return Response.json({ error: "Enter an app name or website (max 200 characters)." }, { status: 400 });
  }
  const force = body.force === true;
  const ip = clientIp(request);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const send = (e: PipelineEvent) => write(`data: ${JSON.stringify(e)}\n\n`);
      // Research can be silent for ~30s while the model reads results; keep proxies from timing out.
      const ping = setInterval(() => write(": ping\n\n"), 10_000);

      try {
        // Aborts the pipeline (and stops spending tokens) if the browser goes away.
        await runPipeline(query, { force, emit: send, signal: request.signal, gate: () => reserveGeneration(ip) });
      } finally {
        clearInterval(ping);
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed by a disconnect
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
