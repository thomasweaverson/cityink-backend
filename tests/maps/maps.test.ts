import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  apiHeaders,
  createMapForUser,
  createTestApp,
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

describe("maps", () => {
  it("creates the user's map with the default name", async () => {
    const user = await signUpUser(ctx, "map-default@example.com");

    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/maps",
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as {
      id: string;
      name: string;
      createdAt: string;
      updatedAt: string;
    };
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(body.name).toBe("My World Map");
    expect(typeof body.createdAt).toBe("string");
    expect(typeof body.updatedAt).toBe("string");
    expect(body).not.toHaveProperty("userId");
  });

  it("creates a map with a custom name when provided", async () => {
    const user = await signUpUser(ctx, "map-custom@example.com");

    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/maps",
      headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
      payload: { name: "  My Europe  " },
    });

    expect(response.statusCode).toBe(201);
    expect((response.json() as { name: string }).name).toBe("My Europe");
  });

  it("rejects creating a second map with 409", async () => {
    const user = await signUpUser(ctx, "map-conflict@example.com");
    await createMapForUser(ctx, user);

    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/maps",
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: { code: "MAP_ALREADY_EXISTS" },
    });
  });

  it("returns the current user's map and 404 before creation", async () => {
    const user = await signUpUser(ctx, "map-get@example.com");

    const missing = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: apiHeaders(ctx, user),
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: { code: "MAP_NOT_FOUND" } });

    const created = await createMapForUser(ctx, user, "Travels");
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { id: string; name: string };
    expect(body.id).toBe(created.id);
    expect(body.name).toBe("Travels");
  });

  it("renames the map and validates the payload", async () => {
    const user = await signUpUser(ctx, "map-rename@example.com");
    await createMapForUser(ctx, user);

    const renamed = await ctx.app.inject({
      method: "PATCH",
      url: "/api/maps/me",
      headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
      payload: { name: "  New Map Name  " },
    });
    expect(renamed.statusCode).toBe(200);
    expect((renamed.json() as { name: string }).name).toBe("New Map Name");

    const emptyName = await ctx.app.inject({
      method: "PATCH",
      url: "/api/maps/me",
      headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
      payload: { name: "   " },
    });
    expect(emptyName.statusCode).toBe(400);
    expect(emptyName.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });

    const extraField = await ctx.app.inject({
      method: "PATCH",
      url: "/api/maps/me",
      headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
      payload: { name: "Valid", userId: "attacker" },
    });
    expect(extraField.statusCode).toBe(400);

    const persisted = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: apiHeaders(ctx, user),
    });
    expect((persisted.json() as { name: string }).name).toBe("New Map Name");
  });

  it("returns 404 when renaming a map that does not exist", async () => {
    const user = await signUpUser(ctx, "map-rename-missing@example.com");

    const response = await ctx.app.inject({
      method: "PATCH",
      url: "/api/maps/me",
      headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
      payload: { name: "No Map" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: "MAP_NOT_FOUND" } });
  });

  it("isolates maps between two users", async () => {
    const alice = await signUpUser(ctx, "map-alice@example.com");
    const bob = await signUpUser(ctx, "map-bob@example.com");
    const aliceMap = await createMapForUser(ctx, alice, "Alice Map");

    const bobGetBefore = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: apiHeaders(ctx, bob),
    });
    expect(bobGetBefore.statusCode).toBe(404);

    const bobPatch = await ctx.app.inject({
      method: "PATCH",
      url: "/api/maps/me",
      headers: { ...apiHeaders(ctx, bob), "content-type": "application/json" },
      payload: { name: "Bob Tried" },
    });
    expect(bobPatch.statusCode).toBe(404);

    const bobMap = await createMapForUser(ctx, bob, "Bob Map");
    expect(bobMap.id).not.toBe(aliceMap.id);

    const bobGetOwn = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: apiHeaders(ctx, bob),
    });
    expect(bobGetOwn.statusCode).toBe(200);
    expect((bobGetOwn.json() as { id: string; name: string }).id).toBe(bobMap.id);
    expect((bobGetOwn.json() as { name: string }).name).toBe("Bob Map");

    const aliceGetOwn = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me",
      headers: apiHeaders(ctx, alice),
    });
    expect(aliceGetOwn.statusCode).toBe(200);
    expect((aliceGetOwn.json() as { id: string; name: string }).id).toBe(aliceMap.id);
    expect((aliceGetOwn.json() as { name: string }).name).toBe("Alice Map");
  });
});
