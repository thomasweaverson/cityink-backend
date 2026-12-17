import { z } from "zod";
import { geometrySchema, propertiesSchema } from "../../shared/schemas/geojson.js";

export const mapObjectParamsSchema = z.strictObject({
  id: z.uuid("Invalid object id"),
});

export const createMapObjectBodySchema = z.strictObject({
  geometry: geometrySchema,
  properties: propertiesSchema.optional(),
});

export const updateMapObjectBodySchema = z
  .strictObject({
    geometry: geometrySchema.optional(),
    properties: propertiesSchema.optional(),
  })
  .refine((data) => data.geometry !== undefined || data.properties !== undefined, {
    message: "At least one of geometry or properties must be provided",
  });
