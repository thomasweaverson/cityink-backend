import Fastify, { type FastifyInstance } from "fastify";
import { config as defaultConfig, type AppConfig } from "./config.js";
import { registerAuth } from "./plugins/auth.js";
import { registerCors } from "./plugins/cors.js";
import { registerErrorHandling } from "./plugins/error-handler.js";
import { createPrismaClient } from "./plugins/prisma.js";
import { registerMapObjectRoutes } from "../modules/map-objects/map-objects.routes.js";
import { registerMapRoutes } from "../modules/maps/maps.routes.js";
import type { PrismaClient } from "../generated/prisma/client.js";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
    config: AppConfig;
  }
}

export async function buildApp(appConfig: AppConfig = defaultConfig): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      appConfig.nodeEnv === "test"
        ? false
        : {
            redact: {
              paths: ["req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]'],
              censor: "[redacted]",
            },
          },
    bodyLimit: 1024 * 1024,
  });

  const prisma = createPrismaClient(appConfig);

  app.decorate("prisma", prisma);
  app.decorate("config", appConfig);

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  registerErrorHandling(app);
  await registerCors(app, appConfig);
  registerAuth(app, appConfig, prisma);
  registerMapRoutes(app);
  registerMapObjectRoutes(app);

  app.get("/health", async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return reply.code(200).send({ status: "ok", database: "ok" });
    } catch (error) {
      app.log.error({ error }, "Health check failed");
      return reply.code(503).send({ status: "error", database: "unavailable" });
    }
  });

  return app;
}
