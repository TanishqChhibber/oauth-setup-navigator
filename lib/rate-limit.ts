import { decrementCounter, incrementCounter } from "./agent/store";

/**
 * Budget guard for the public demo: every generation costs real API credit.
 *  - per IP: GEN_LIMIT_PER_IP_HOUR (default 3) per clock hour
 *  - site-wide: GEN_LIMIT_PER_DAY (default 8) per UTC day
 * Cached and library guides don't count; only runs that would call the model.
 */
const PER_IP_HOUR = Number(process.env.GEN_LIMIT_PER_IP_HOUR) || 3;
const PER_DAY = Number(process.env.GEN_LIMIT_PER_DAY) || 8;

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || request.headers.get("x-real-ip") || "local").trim();
}

/** Reserve one generation. Returns null if allowed, or a message explaining the limit. */
export async function reserveGeneration(ip: string): Promise<string | null> {
  const now = new Date();
  const dayKey = `rl:day:${now.toISOString().slice(0, 10)}`;
  const ipKey = `rl:ip:${ip}:${now.toISOString().slice(0, 13)}`;

  const day = await incrementCounter(dayKey, 2 * 86_400);
  if (day > PER_DAY) {
    await decrementCounter(dayKey);
    return `This demo has used its ${PER_DAY} live generations for today, to stay within its API budget. The library guides and any app generated in the last 7 days still open instantly.`;
  }
  const mine = await incrementCounter(ipKey, 3_600);
  if (mine > PER_IP_HOUR) {
    await decrementCounter(ipKey);
    await decrementCounter(dayKey);
    return `You've generated ${PER_IP_HOUR} guides this hour, the per-visitor limit for this demo. Try again later, or open one from the library.`;
  }
  return null;
}
