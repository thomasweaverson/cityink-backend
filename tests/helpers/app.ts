import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { parseConfig, type AppConfig } from "../../src/app/config.js";
import { buildApp } from "../../src/app/server.js";

export interface TestContext {
  app: FastifyInstance;
  config: AppConfig;
}

export async function createTestApp(): Promise<TestContext> {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL;

  if (!testDatabaseUrl) {
    throw new Error("TEST_DATABASE_URL is required");
  }

  const config = parseConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: testDatabaseUrl,
  });

  const app = await buildApp(config);
  await app.ready();

  return { app, config };
}

export async function resetDatabase(app: FastifyInstance): Promise<void> {
  await app.prisma.mapObject.deleteMany();
  await app.prisma.map.deleteMany();
  await app.prisma.session.deleteMany();
  await app.prisma.account.deleteMany();
  await app.prisma.verification.deleteMany();
  await app.prisma.user.deleteMany();
}

export function getSetCookieHeaders(response: LightMyRequestResponse): string[] {
  const header = response.headers["set-cookie"];

  if (!header) {
    return [];
  }

  return Array.isArray(header) ? header : [header];
}

export function extractSessionCookie(response: LightMyRequestResponse): string {
  for (const cookie of getSetCookieHeaders(response)) {
    const pair = cookie.split(";")[0];

    if (pair && pair.startsWith("better-auth.session_token=")) {
      return pair;
    }
  }

  throw new Error("Session cookie not found in response");
}

export interface TestUser {
  email: string;
  password: string;
  userId: string;
  cookie: string;
}

export async function signUpUser(
  ctx: TestContext,
  email: string,
  password = "password1234",
): Promise<TestUser> {
  const response = await ctx.app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: {
      origin: ctx.config.frontendUrl,
      "content-type": "application/json",
    },
    payload: { email, password },
  });

  if (response.statusCode !== 200) {
    throw new Error(`Sign up failed: ${response.statusCode} ${response.body}`);
  }

  const body = response.json() as { user: { id: string } };

  return {
    email,
    password,
    userId: body.user.id,
    cookie: extractSessionCookie(response),
  };
}

export interface TestMap {
  id: string;
  name: string;
}

export async function createMapForUser(
  ctx: TestContext,
  user: TestUser,
  name?: string,
): Promise<TestMap> {
  const response = await ctx.app.inject({
    method: "POST",
    url: "/api/maps",
    headers: {
      cookie: user.cookie,
      origin: ctx.config.frontendUrl,
      ...(name !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(name !== undefined ? { payload: { name } } : {}),
  });

  if (response.statusCode !== 201) {
    throw new Error(`Create map failed: ${response.statusCode} ${response.body}`);
  }

  return response.json() as TestMap;
}

export function apiHeaders(ctx: TestContext, user: TestUser): Record<string, string> {
  return {
    cookie: user.cookie,
    origin: ctx.config.frontendUrl,
  };
}
