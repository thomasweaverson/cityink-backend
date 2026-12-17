import type { FastifyInstance } from "fastify";
import { getAuthSession, requireAuth } from "../../app/plugins/auth.js";
import { parseOrThrow } from "../../shared/validation/parse.js";
import { createMapBodySchema, updateMapBodySchema } from "./maps.schemas.js";
import { createMap, getMyMap, updateMapName } from "./maps.service.js";

export function registerMapRoutes(app: FastifyInstance): void {
  app.get("/api/maps/me", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const map = await getMyMap(app.prisma, session.user.id);
    return reply.code(200).send(map);
  });

  app.post("/api/maps", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const body = parseOrThrow(
      createMapBodySchema,
      request.body === undefined ? {} : request.body,
      "Invalid map data",
    );
    const map = await createMap(app.prisma, session.user.id, body.name);
    return reply.code(201).send(map);
  });

  app.patch("/api/maps/me", { preHandler: requireAuth }, async (request, reply) => {
    const session = getAuthSession(request);
    const body = parseOrThrow(updateMapBodySchema, request.body, "Invalid map data");
    const map = await updateMapName(app.prisma, session.user.id, body.name);
    return reply.code(200).send(map);
  });
}
