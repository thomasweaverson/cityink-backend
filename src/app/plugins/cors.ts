import cors from "@fastify/cors";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";

export async function registerCors(app: FastifyInstance, appConfig: AppConfig): Promise<void> {
  await app.register(cors, {
    origin: [appConfig.frontendUrl],
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  });
}
