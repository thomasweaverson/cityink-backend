import type { z } from "zod";
import { AppError } from "../errors/app-error.js";

export interface ValidationIssue {
  path: string;
  message: string;
}

export function parseOrThrow<S extends z.ZodType>(
  schema: S,
  value: unknown,
  message = "Validation failed",
): z.output<S> {
  const result = schema.safeParse(value);

  if (!result.success) {
    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    }));

    throw new AppError(400, "VALIDATION_ERROR", message, { issues });
  }

  return result.data;
}
