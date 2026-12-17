import type { z } from "zod";
import type { JsonObject } from "../types/geojson.js";

export const MAX_PROPERTIES_DEPTH = 5;
export const MAX_PROPERTIES_BYTES = 16 * 1024;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

function validateValue(
  value: unknown,
  depth: number,
  path: (string | number)[],
  ctx: z.RefinementCtx,
): void {
  if (depth > MAX_PROPERTIES_DEPTH) {
    ctx.addIssue({
      code: "custom",
      path,
      message: `properties nesting must not exceed ${MAX_PROPERTIES_DEPTH} levels`,
    });
    return;
  }

  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      ctx.addIssue({
        code: "custom",
        path,
        message: "properties numbers must be finite",
      });
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      validateValue(item, depth + 1, [...path, index], ctx);
    });
    return;
  }

  if (isPlainJsonObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, key],
          message: `properties must not contain key "${key}"`,
        });
        continue;
      }

      validateValue(item, depth + 1, [...path, key], ctx);
    }
    return;
  }

  ctx.addIssue({
    code: "custom",
    path,
    message: "properties must contain only JSON values",
  });
}

export function validateProperties(value: unknown, ctx: z.RefinementCtx): void {
  if (!isPlainJsonObject(value)) {
    ctx.addIssue({
      code: "custom",
      message: "properties must be a JSON object",
    });
    return;
  }

  const serialized = JSON.stringify(value);

  if (Buffer.byteLength(serialized, "utf8") > MAX_PROPERTIES_BYTES) {
    ctx.addIssue({
      code: "custom",
      message: `properties must not exceed ${MAX_PROPERTIES_BYTES} bytes`,
    });
  }

  validateValue(value, 0, [], ctx);
}

export function asJsonObject(value: unknown): JsonObject {
  return value as JsonObject;
}
