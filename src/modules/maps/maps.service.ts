import type { Map as MapRecord, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../shared/errors/app-error.js";
import { isPrismaErrorWithCode } from "../../shared/utils/prisma-errors.js";

export interface MapResponse {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

function toMapResponse(map: MapRecord): MapResponse {
  return {
    id: map.id,
    name: map.name,
    createdAt: map.createdAt,
    updatedAt: map.updatedAt,
  };
}

export async function getMapForUser(prisma: PrismaClient, userId: string): Promise<MapRecord> {
  const map = await prisma.map.findUnique({ where: { userId } });

  if (!map) {
    throw new AppError(404, "MAP_NOT_FOUND", "Map not found");
  }

  return map;
}

export async function getMyMap(prisma: PrismaClient, userId: string): Promise<MapResponse> {
  return toMapResponse(await getMapForUser(prisma, userId));
}

export async function createMap(
  prisma: PrismaClient,
  userId: string,
  name = "My World Map",
): Promise<MapResponse> {
  try {
    const map = await prisma.map.create({
      data: { userId, name },
    });

    return toMapResponse(map);
  } catch (error) {
    if (isPrismaErrorWithCode(error, "P2002")) {
      throw new AppError(409, "MAP_ALREADY_EXISTS", "Map already exists for this user");
    }

    throw error;
  }
}

export async function updateMapName(
  prisma: PrismaClient,
  userId: string,
  name: string,
): Promise<MapResponse> {
  try {
    const map = await prisma.map.update({
      where: { userId },
      data: { name },
    });

    return toMapResponse(map);
  } catch (error) {
    if (isPrismaErrorWithCode(error, "P2025")) {
      throw new AppError(404, "MAP_NOT_FOUND", "Map not found");
    }

    throw error;
  }
}
