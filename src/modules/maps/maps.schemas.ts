import { z } from "zod";

export const mapNameSchema = z
  .string()
  .trim()
  .min(1, "Map name must not be empty")
  .max(100, "Map name must not exceed 100 characters");

export const createMapBodySchema = z.strictObject({
  name: mapNameSchema.optional(),
});

export const updateMapBodySchema = z.strictObject({
  name: mapNameSchema,
});
