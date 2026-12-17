import type { MapObject, Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { GeoJsonFeature, GeoJsonGeometry, JsonObject } from "../../shared/types/geojson.js";
import { isPrismaErrorWithCode } from "../../shared/utils/prisma-errors.js";
import { getMapForUser } from "../maps/maps.service.js";

export interface CreateMapObjectInput {
  geometry: GeoJsonGeometry;
  properties?: JsonObject;
}

export interface UpdateMapObjectInput {
  geometry?: GeoJsonGeometry;
  properties?: JsonObject;
}

function toInputJson(value: GeoJsonGeometry | JsonObject): Prisma.InputJsonValue {
  return value as unknown as Prisma.InputJsonValue;
}

function toFeature(record: Pick<MapObject, "id" | "geometry" | "properties">): GeoJsonFeature {
  return {
    type: "Feature",
    id: record.id,
    geometry: record.geometry as unknown as GeoJsonGeometry,
    properties: record.properties as unknown as JsonObject,
  };
}

export async function listMapObjects(
  prisma: PrismaClient,
  userId: string,
): Promise<GeoJsonFeature[]> {
  const map = await getMapForUser(prisma, userId);
  const objects = await prisma.mapObject.findMany({
    where: { mapId: map.id },
    orderBy: { createdAt: "asc" },
  });

  return objects.map(toFeature);
}

export async function getMapObject(
  prisma: PrismaClient,
  userId: string,
  id: string,
): Promise<GeoJsonFeature> {
  const object = await prisma.mapObject.findFirst({
    where: { id, map: { userId } },
  });

  if (!object) {
    throw new AppError(404, "OBJECT_NOT_FOUND", "Object not found");
  }

  return toFeature(object);
}

export async function createMapObject(
  prisma: PrismaClient,
  userId: string,
  input: CreateMapObjectInput,
): Promise<GeoJsonFeature> {
  const map = await getMapForUser(prisma, userId);
  const object = await prisma.mapObject.create({
    data: {
      mapId: map.id,
      geometry: toInputJson(input.geometry),
      properties: toInputJson(input.properties ?? {}),
    },
  });

  return toFeature(object);
}

export async function updateMapObject(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: UpdateMapObjectInput,
): Promise<GeoJsonFeature> {
  const existing = await prisma.mapObject.findFirst({
    where: { id, map: { userId } },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError(404, "OBJECT_NOT_FOUND", "Object not found");
  }

  const data: { geometry?: Prisma.InputJsonValue; properties?: Prisma.InputJsonValue } = {};

  if (input.geometry !== undefined) {
    data.geometry = toInputJson(input.geometry);
  }

  if (input.properties !== undefined) {
    data.properties = toInputJson(input.properties);
  }

  try {
    const object = await prisma.mapObject.update({
      where: { id: existing.id },
      data,
    });

    return toFeature(object);
  } catch (error) {
    if (isPrismaErrorWithCode(error, "P2025")) {
      throw new AppError(404, "OBJECT_NOT_FOUND", "Object not found");
    }

    throw error;
  }
}

export async function deleteMapObject(
  prisma: PrismaClient,
  userId: string,
  id: string,
): Promise<void> {
  const existing = await prisma.mapObject.findFirst({
    where: { id, map: { userId } },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError(404, "OBJECT_NOT_FOUND", "Object not found");
  }

  try {
    await prisma.mapObject.delete({ where: { id: existing.id } });
  } catch (error) {
    if (isPrismaErrorWithCode(error, "P2025")) {
      throw new AppError(404, "OBJECT_NOT_FOUND", "Object not found");
    }

    throw error;
  }
}
