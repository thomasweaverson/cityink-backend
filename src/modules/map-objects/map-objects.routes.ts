import type { FastifyInstance } from "fastify";
import { getAuthSession, requireAuth } from "../../app/plugins/auth.js";
import { parseOrThrow } from "../../shared/validation/parse.js";
import {
  createMapObjectBodySchema,
  mapObjectParamsSchema,
  updateMapObjectBodySchema,
} from "./map-objects.schemas.js";
import {
  createMapObject,
  deleteMapObject,
  getMapObject,
  listMapObjects,
  updateMapObject,
} from "./map-objects.service.js";

export function registerMapObjectRoutes(app: FastifyInstance): void {
  app.get("/api/maps/me/objects", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const objects = await listMapObjects(app.prisma, session.user.id);
    return reply.code(200).send(objects);
  });

  app.post("/api/maps/me/objects", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const body = parseOrThrow(
      createMapObjectBodySchema,
      request.body,
      "Invalid map object data",
    );
    const feature = await createMapObject(app.prisma, session.user.id, body);
    return reply.code(201).send(feature);
  });

  app.get("/api/maps/me/objects/:id", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const { id } = parseOrThrow(mapObjectParamsSchema, request.params, "Invalid object id");
    const feature = await getMapObject(app.prisma, session.user.id, id);
    return reply.code(200).send(feature);
  });

  app.patch("/api/maps/me/objects/:id", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const { id } = parseOrThrow(mapObjectParamsSchema, request.params, "Invalid object id");
    const body = parseOrThrow(
      updateMapObjectBodySchema,
      request.body,
      "Invalid map object data",
    );
    const feature = await updateMapObject(app.prisma, session.user.id, id, body);
    return reply.code(200).send(feature);
  });

  app.delete("/api/maps/me/objects/:id", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const { id } = parseOrThrow(mapObjectParamsSchema, request.params, "Invalid object id");
    await deleteMapObject(app.prisma, session.user.id, id);
    return reply.code(204).send();
  });
}
