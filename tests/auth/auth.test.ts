import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createTestApp,
  extractSessionCookie,
  getSetCookieHeaders,
  resetDatabase,
  signUpUser,
  type TestContext,
} from "../helpers/app.js";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestApp();
});

afterAll(async () => {
  await ctx.app.close();
});

beforeEach(async () => {
  await resetDatabase(ctx.app);
});

async function postJson(url: string, payload: unknown, cookie?: string) {
  return ctx.app.inject({
    method: "POST",
    url,
    headers: {
      origin: ctx.config.frontendUrl,
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    payload: payload as Record<string, unknown>,
  });
}

describe("auth", () => {
  it("registers a user and returns an authorized session with HttpOnly cookie", async () => {
    const response = await postJson("/api/auth/sign-up/email", {
      email: "alice@example.com",
      password: "password1234",
    });

    expect(response.statusCode).toBe(200);

    const body = response.json() as {
      user: { id: string; email: string; name: string; emailVerified: boolean };
    };
    expect(body.user.email).toBe("alice@example.com");
    expect(body.user.name).toBe("alice");
    expect(body.user.emailVerified).toBe(false);
    expect(body.user).not.toHaveProperty("password");
    expect(body.user).not.toHaveProperty("passwordHash");

    const cookies = getSetCookieHeaders(response);
    const sessionCookie = cookies.find((cookie) =>
      cookie.startsWith("better-auth.session_token="),
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Lax");
    expect(sessionCookie).not.toContain("Secure");

    const cookie = extractSessionCookie(response);
    const sessionResponse = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie },
    });

    expect(sessionResponse.statusCode).toBe(200);
    const sessionBody = sessionResponse.json() as {
      session: { userId: string };
      user: { id: string; email: string };
    };
    expect(sessionBody.user.id).toBe(body.user.id);
    expect(sessionBody.session.userId).toBe(body.user.id);
    expect(sessionBody.user.email).toBe("alice@example.com");
  });

  it("rejects registration with an existing email", async () => {
    await signUpUser(ctx, "duplicate@example.com");

    const response = await postJson("/api/auth/sign-up/email", {
      email: "duplicate@example.com",
      password: "password1234",
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
    });
  });

  it("rejects registration with an invalid email", async () => {
    const response = await postJson("/api/auth/sign-up/email", {
      email: "not-an-email",
      password: "password1234",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("rejects registration with a password shorter than 8 characters", async () => {
    const response = await postJson("/api/auth/sign-up/email", {
      email: "short@example.com",
      password: "1234567",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "PASSWORD_TOO_SHORT" });
  });

  it("signs in with valid credentials", async () => {
    await signUpUser(ctx, "bob@example.com", "password1234");

    const response = await postJson("/api/auth/sign-in/email", {
      email: "bob@example.com",
      password: "password1234",
    });

    expect(response.statusCode).toBe(200);
    const cookie = extractSessionCookie(response);
    expect(cookie.startsWith("better-auth.session_token=")).toBe(true);

    const sessionResponse = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie },
    });
    expect(sessionResponse.statusCode).toBe(200);
    const sessionBody = sessionResponse.json() as { user: { email: string } };
    expect(sessionBody.user.email).toBe("bob@example.com");
  });

  it("rejects sign in with a wrong password", async () => {
    await signUpUser(ctx, "wrong@example.com", "password1234");

    const response = await postJson("/api/auth/sign-in/email", {
      email: "wrong@example.com",
      password: "wrong-password",
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  });

  it("returns the current session for an authenticated request", async () => {
    const user = await signUpUser(ctx, "session@example.com");

    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie: user.cookie },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      session: { userId: string; id: string };
      user: { id: string; email: string };
    };
    expect(body.user.id).toBe(user.userId);
    expect(body.user.email).toBe("session@example.com");
    expect(body.session.userId).toBe(user.userId);
    expect(typeof body.session.id).toBe("string");
  });

  it("returns null session without a valid cookie", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toBeNull();
  });

  it("signs out and invalidates the session", async () => {
    const user = await signUpUser(ctx, "signout@example.com");

    const response = await postJson("/api/auth/sign-out", {}, user.cookie);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true });
    expect(
      getSetCookieHeaders(response).some(
        (cookie) =>
          cookie.startsWith("better-auth.session_token=") && cookie.includes("Max-Age=0"),
      ),
    ).toBe(true);

    const sessionResponse = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie: user.cookie },
    });
    expect(sessionResponse.statusCode).toBe(200);
    expect(sessionResponse.json()).toBeNull();
    expect(await ctx.app.prisma.session.count()).toBe(0);
  });

  it("rejects protected API access without authorization", async () => {
    const getMap = await ctx.app.inject({ method: "GET", url: "/api/maps/me" });
    expect(getMap.statusCode).toBe(401);
    expect(getMap.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });

    const createMap = await ctx.app.inject({ method: "POST", url: "/api/maps" });
    expect(createMap.statusCode).toBe(401);

    const listObjects = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me/objects",
    });
    expect(listObjects.statusCode).toBe(401);

    const createObject = await postJson("/api/maps/me/objects", {
      geometry: { type: "Point", coordinates: [1, 2] },
    });
    expect(createObject.statusCode).toBe(401);

    const invalidCookie = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: { cookie: "better-auth.session_token=invalid-token" },
    });
    expect(invalidCookie.statusCode).toBe(401);
  });
});
