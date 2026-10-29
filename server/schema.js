import { z } from "zod";
const text = z.string().trim().min(1).max(5000);
export const briefSchema = z
  .object({
    idea: z.string().trim().min(10).max(3000),
    audience: z.string().trim().min(5).max(2000),
    goal: z.string().trim().max(1000).default(""),
    type: z.enum(["general", "launch", "seasonal", "awareness", "conversion"]),
    budget: z.string().trim().max(200).default(""),
  })
  .strict();
export const planSchema = z
  .object({
    title: text.max(160),
    objective: text,
    audienceInsight: text,
    messaging: z
      .object({
        headlines: z.array(text).min(1).max(5),
        tagline: text,
        coreMessage: text,
        toneOfVoice: text,
      })
      .strict(),
    funnel: z
      .object({ awareness: text, consideration: text, conversion: text })
      .strict(),
    customerJourneyFlow: z
      .array(
        z
          .object({
            step: z.number().int().min(1).max(10),
            touchpoint: text,
            action: text,
            emotion: text,
          })
          .strict(),
      )
      .min(1)
      .max(10),
    channels: z
      .array(
        z
          .object({
            name: text,
            tactic: text,
            priority: z.enum(["High", "Medium", "Low"]),
          })
          .strict(),
      )
      .min(1)
      .max(10),
    kpis: z
      .array(z.object({ metric: text, target: text, timeframe: text }).strict())
      .min(1)
      .max(15),
    optimizations: z.array(text).min(1).max(8),
    budget: z.object({ recommended: text, split: text }).strict(),
  })
  .strict();
export const updateSchema = z
  .object({
    title: text.max(160),
    status: z.enum(["draft", "ready", "archived"]),
    notes: z.string().max(10000),
    version: z.number().int().positive(),
  })
  .strict();
export const importSchema = z
  .object({ inputs: briefSchema, plan: planSchema })
  .strict();
export const planJsonSchema = z.toJSONSchema(planSchema, { target: "draft-7" });
