import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AppConfig } from "../config.js";

export function createAuth(appConfig: AppConfig, prisma: PrismaClient) {
  const isTest = appConfig.nodeEnv === "test";

  return betterAuth({
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    secret: appConfig.betterAuthSecret,
    baseURL: appConfig.betterAuthUrl,
    trustedOrigins: [appConfig.frontendUrl],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: isTest ? 1000 : 10 },
        "/sign-up/email": { window: 60, max: isTest ? 1000 : 10 },
      },
    },
    advanced: {
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: appConfig.nodeEnv === "production",
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
export type AuthSession = AuthInstance["$Infer"]["Session"];

declare module "fastify" {
  interface FastifyInstance {
    auth: AuthInstance;
  }

  interface FastifyRequest {
    authSession?: AuthSession;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withDefaultName(body: unknown): unknown {
  if (!isRecord(body)) {
    return body;
  }

  if (typeof body.name === "string" && body.name.trim().length > 0) {
    return body;
  }

  if (typeof body.email !== "string") {
    return body;
  }

  const localPart = body.email.split("@")[0]?.trim();

  return {
    ...body,
    name: localPart && localPart.length > 0 ? localPart : "User",
  };
}

export function registerAuth(
  app: FastifyInstance,
  appConfig: AppConfig,
  prisma: PrismaClient,
): void {
  const auth = createAuth(appConfig, prisma);
  app.decorate("auth", auth);

  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    handler: async (request, reply) => {
      try {
        const url = new URL(request.url, appConfig.betterAuthUrl);
        const headers = fromNodeHeaders(request.headers);
        const isSignUp =
          request.method === "POST" && url.pathname.endsWith("/sign-up/email");

        let body: string | undefined;
        if (request.body !== undefined && request.body !== null) {
          const preparedBody = isSignUp ? withDefaultName(request.body) : request.body;
          body = JSON.stringify(preparedBody);
        }

        const fetchRequest = new Request(url.toString(), {
          method: request.method,
          headers,
          ...(body !== undefined ? { body } : {}),
        });

        const response = await auth.handler(fetchRequest);

        reply.code(response.status);
        response.headers.forEach((value, key) => {
          if (key.toLowerCase() !== "set-cookie") {
            reply.header(key, value);
          }
        });

        const setCookies = response.headers.getSetCookie();
        if (setCookies.length > 0) {
          reply.header("set-cookie", setCookies);
        }

        const responseText = await response.text();
        return reply.send(responseText.length > 0 ? responseText : null);
      } catch (error) {
        request.log.error({ err: error }, "Better Auth handler failed");
        return reply.code(500).send({
          error: { code: "INTERNAL_ERROR", message: "Internal server error" },
        });
      }
    },
  });
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const session = await request.server.auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });

  if (!session) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  request.authSession = session;
}

export function getAuthSession(request: FastifyRequest): AuthSession {
  if (!request.authSession) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  return request.authSession;
}
