import { z } from "zod";
import type { GeoJsonGeometry, JsonObject } from "../types/geojson.js";
import { asJsonObject, validateProperties } from "../utils/json.js";

const longitudeSchema = z
  .number()
  .finite()
  .min(-180, "Longitude must be between -180 and 180")
  .max(180, "Longitude must be between -180 and 180");

const latitudeSchema = z
  .number()
  .finite()
  .min(-90, "Latitude must be between -90 and 90")
  .max(90, "Latitude must be between -90 and 90");

export const positionSchema = z.tuple([longitudeSchema, latitudeSchema]);

const linearRingSchema = z
  .array(positionSchema)
  .min(4, "Linear ring must contain at least 4 positions")
  .superRefine((ring, ctx) => {
    const first = ring[0];
    const last = ring[ring.length - 1];

    if (!first || !last) {
      return;
    }

    if (first[0] !== last[0] || first[1] !== last[1]) {
      ctx.addIssue({
        code: "custom",
        message: "Linear ring must be closed (first and last positions must match)",
      });
    }
  });

const pointGeometrySchema = z.strictObject({
  type: z.literal("Point"),
  coordinates: positionSchema,
});

const multiPointGeometrySchema = z.strictObject({
  type: z.literal("MultiPoint"),
  coordinates: z.array(positionSchema).min(1, "MultiPoint must contain at least 1 position"),
});

const lineStringGeometrySchema = z.strictObject({
  type: z.literal("LineString"),
  coordinates: z
    .array(positionSchema)
    .min(2, "LineString must contain at least 2 positions"),
});

const multiLineStringGeometrySchema = z.strictObject({
  type: z.literal("MultiLineString"),
  coordinates: z
    .array(z.array(positionSchema).min(2, "LineString must contain at least 2 positions"))
    .min(1, "MultiLineString must contain at least 1 line"),
});

const polygonGeometrySchema = z.strictObject({
  type: z.literal("Polygon"),
  coordinates: z.array(linearRingSchema).min(1, "Polygon must contain at least 1 linear ring"),
});

const multiPolygonGeometrySchema = z.strictObject({
  type: z.literal("MultiPolygon"),
  coordinates: z
    .array(z.array(linearRingSchema).min(1, "Polygon must contain at least 1 linear ring"))
    .min(1, "MultiPolygon must contain at least 1 polygon"),
});

export const geometrySchema: z.ZodType<GeoJsonGeometry> = z.discriminatedUnion("type", [
  pointGeometrySchema,
  multiPointGeometrySchema,
  lineStringGeometrySchema,
  multiLineStringGeometrySchema,
  polygonGeometrySchema,
  multiPolygonGeometrySchema,
]);

export const propertiesSchema: z.ZodType<JsonObject> = z
  .unknown()
  .superRefine(validateProperties)
  .transform(asJsonObject);
