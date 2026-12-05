import { z } from "zod";
import raw from "../data/verification.json";

const Verdict = z.enum(["correct", "wrong", "missed", "partially", "pending"]);

export const VerificationSchema = z.object({
  lastUpdated: z.string(),
  summary: z.string(),
  agentRuns: z.array(
    z.object({
      slug: z.string(),
      app: z.string(),
      seconds: z.number(),
      costUsd: z.number(),
      searches: z.number(),
      pagesRead: z.number(),
      claimsChecked: z.number(),
      downgraded: z.number(),
      confidence: z.string(),
      note: z.string().optional(),
    }),
  ),
  handTests: z.array(
    z.object({
      app: z.string(),
      slug: z.string(),
      date: z.string(),
      whatIDid: z.string(),
      observed: z.string(),
      agentHelped: z.string().optional(),
      screenshots: z.array(z.string()),
    }),
  ),
  comparisons: z.array(
    z.object({
      app: z.string(),
      slug: z.string(),
      claim: z.string(),
      agentSaid: z.string(),
      howToCheck: z.string().optional(),
      reality: z.string(),
      verdict: Verdict,
    }),
  ),
  corrections: z.array(z.object({ app: z.string(), slug: z.string(), what: z.string(), why: z.string() })),
  couldNotVerify: z.array(z.object({ item: z.string(), why: z.string() })),
});
export type Verification = z.infer<typeof VerificationSchema>;
export type VerdictType = z.infer<typeof Verdict>;

/** Throws at build time if data/verification.json is malformed. */
export const verification: Verification = VerificationSchema.parse(raw);

export const isTodo = (s: string | undefined) => !s || s.trim().startsWith("TODO");
