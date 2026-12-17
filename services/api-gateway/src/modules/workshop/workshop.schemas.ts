import { z } from "zod";
import { LAYOUT_MODULES } from "../../lib/layout.js";

const layoutModuleSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().min(1).max(12),
  h: z.number().int().min(1),
  visible: z.boolean(),
});

/** Раскладка модулей «Мастерской» (допускается частичная — нехватающие модули сохраняются). */
export const layoutConfigSchema = z.record(z.enum(LAYOUT_MODULES), layoutModuleSchema);

export const getLayoutResponseSchema = z.object({
  layout: layoutConfigSchema,
});

export const putLayoutBodySchema = z.object({
  layout: layoutConfigSchema,
});
