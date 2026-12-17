import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  apiHeaders,
  createMapForUser,
  createTestApp,
  resetDatabase,
  signUpUser,
  type TestContext,
  type TestUser,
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

const POINT_GEOMETRY = { type: "Point", coordinates: [13.405, 52.52] };
const LINE_GEOMETRY = {
  type: "LineString",
  coordinates: [
    [13.405, 52.52],
    [12.373, 51.339],
    [11.582, 48.135],
  ],
};
const POLYGON_GEOMETRY = {
  type: "Polygon",
  coordinates: [
    [
      [13.0, 52.0],
      [14.0, 52.0],
      [14.0, 53.0],
      [13.0, 53.0],
      [13.0, 52.0],
    ],
  ],
};

async function createObject(
  user: TestUser,
  payload: unknown,
  raw = false,
) {
  return ctx.app.inject({
    method: "POST",
    url: "/api/maps/me/objects",
    headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
    payload: raw ? (payload as string) : (payload as Record<string, unknown>),
  });
}

async function patchObject(user: TestUser, id: string, payload: unknown) {
  return ctx.app.inject({
    method: "PATCH",
    url: `/api/maps/me/objects/${id}`,
    headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
    payload: payload as Record<string, unknown>,
  });
}

async function setupUserWithMap(email: string): Promise<TestUser> {
  const user = await signUpUser(ctx, email);
  await createMapForUser(ctx, user);
  return user;
}

describe("map objects", () => {
  it("creates a Point with geometry and properties", async () => {
    const user = await setupUserWithMap("obj-point@example.com");
    const properties = { color: "#e74c3c", width: 4, opacity: 1, tags: ["visited"], meta: { city: "Berlin" } };

    const response = await createObject(user, {
      geometry: POINT_GEOMETRY,
      properties,
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as {
      type: string;
      id: string;
      geometry: unknown;
      properties: unknown;
    };
    expect(body.type).toBe("Feature");
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(body.geometry).toEqual(POINT_GEOMETRY);
    expect(body.properties).toEqual(properties);
    expect(body).not.toHaveProperty("mapId");
  });

  it("creates a LineString", async () => {
    const user = await setupUserWithMap("obj-line@example.com");

    const response = await createObject(user, {
      geometry: LINE_GEOMETRY,
      properties: { color: "#3498db", width: 4, opacity: 1 },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as { type: string; geometry: unknown };
    expect(body.type).toBe("Feature");
    expect(body.geometry).toEqual(LINE_GEOMETRY);
  });

  it("creates a Polygon", async () => {
    const user = await setupUserWithMap("obj-polygon@example.com");

    const response = await createObject(user, {
      geometry: POLYGON_GEOMETRY,
      properties: { color: "#2ecc71", fillOpacity: 0.4 },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as { type: string; geometry: unknown };
    expect(body.type).toBe("Feature");
    expect(body.geometry).toEqual(POLYGON_GEOMETRY);
  });

  it("creates an object with default empty properties", async () => {
    const user = await setupUserWithMap("obj-empty-props@example.com");

    const response = await createObject(user, { geometry: POINT_GEOMETRY });

    expect(response.statusCode).toBe(201);
    expect((response.json() as { properties: unknown }).properties).toEqual({});
  });

  it("lists all objects of the current user's map as GeoJSON Features", async () => {
    const user = await setupUserWithMap("obj-list@example.com");
    const point = await createObject(user, { geometry: POINT_GEOMETRY });
    const line = await createObject(user, { geometry: LINE_GEOMETRY });

    const pointId = (point.json() as { id: string }).id;
    const lineId = (line.json() as { id: string }).id;

    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me/objects",
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Array<{ type: string; id: string }>;
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(2);
    expect(body.every((feature) => feature.type === "Feature")).toBe(true);
    expect(body.map((feature) => feature.id).sort()).toEqual([pointId, lineId].sort());
  });

  it("returns a single object by id", async () => {
    const user = await setupUserWithMap("obj-get@example.com");
    const created = await createObject(user, {
      geometry: POINT_GEOMETRY,
      properties: { color: "#e74c3c" },
    });
    const id = (created.json() as { id: string }).id;

    const response = await ctx.app.inject({
      method: "GET",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(created.json());
  });

  it("returns 404 for a non-existent object id", async () => {
    const user = await setupUserWithMap("obj-get-missing@example.com");

    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me/objects/00000000-0000-4000-8000-000000000000",
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: "OBJECT_NOT_FOUND" } });
  });

  it("updates object geometry", async () => {
    const user = await setupUserWithMap("obj-update-geom@example.com");
    const created = await createObject(user, {
      geometry: POINT_GEOMETRY,
      properties: { color: "#e74c3c" },
    });
    const id = (created.json() as { id: string }).id;

    const response = await patchObject(user, id, {
      geometry: { type: "Point", coordinates: [2.3522, 48.8566] },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { geometry: unknown; properties: unknown };
    expect(body.geometry).toEqual({ type: "Point", coordinates: [2.3522, 48.8566] });
    expect(body.properties).toEqual({ color: "#e74c3c" });
  });

  it("updates object properties", async () => {
    const user = await setupUserWithMap("obj-update-props@example.com");
    const created = await createObject(user, {
      geometry: POINT_GEOMETRY,
      properties: { color: "#e74c3c", width: 4 },
    });
    const id = (created.json() as { id: string }).id;

    const response = await patchObject(user, id, {
      properties: { color: "#000000", opacity: 0.5 },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { geometry: unknown; properties: unknown };
    expect(body.geometry).toEqual(POINT_GEOMETRY);
    expect(body.properties).toEqual({ color: "#000000", opacity: 0.5 });
  });

  it("deletes an object and returns 204", async () => {
    const user = await setupUserWithMap("obj-delete@example.com");
    const created = await createObject(user, { geometry: POINT_GEOMETRY });
    const id = (created.json() as { id: string }).id;

    const response = await ctx.app.inject({
      method: "DELETE",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, user),
    });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");

    const afterDelete = await ctx.app.inject({
      method: "GET",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, user),
    });
    expect(afterDelete.statusCode).toBe(404);

    const secondDelete = await ctx.app.inject({
      method: "DELETE",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, user),
    });
    expect(secondDelete.statusCode).toBe(404);
  });

  it("rejects object creation without authorization", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/maps/me/objects",
      headers: { origin: ctx.config.frontendUrl, "content-type": "application/json" },
      payload: { geometry: POINT_GEOMETRY },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  it("returns 404 when the map does not exist", async () => {
    const user = await signUpUser(ctx, "obj-no-map@example.com");

    const list = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me/objects",
      headers: apiHeaders(ctx, user),
    });
    expect(list.statusCode).toBe(404);
    expect(list.json()).toMatchObject({ error: { code: "MAP_NOT_FOUND" } });

    const create = await createObject(user, { geometry: POINT_GEOMETRY });
    expect(create.statusCode).toBe(404);
    expect(create.json()).toMatchObject({ error: { code: "MAP_NOT_FOUND" } });
  });

  it("does not allow another user to read, update or delete an object", async () => {
    const alice = await setupUserWithMap("obj-alice@example.com");
    const bob = await setupUserWithMap("obj-bob@example.com");

    const created = await createObject(alice, {
      geometry: POINT_GEOMETRY,
      properties: { color: "#e74c3c" },
    });
    const id = (created.json() as { id: string }).id;

    const bobGet = await ctx.app.inject({
      method: "GET",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, bob),
    });
    expect(bobGet.statusCode).toBe(404);
    expect(bobGet.json()).toMatchObject({ error: { code: "OBJECT_NOT_FOUND" } });

    const bobPatch = await patchObject(bob, id, { properties: { hacked: true } });
    expect(bobPatch.statusCode).toBe(404);

    const bobDelete = await ctx.app.inject({
      method: "DELETE",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, bob),
    });
    expect(bobDelete.statusCode).toBe(404);

    const bobList = await ctx.app.inject({
      method: "GET",
      url: "/api/maps/me/objects",
      headers: apiHeaders(ctx, bob),
    });
    expect(bobList.statusCode).toBe(200);
    expect(bobList.json()).toEqual([]);

    const aliceGet = await ctx.app.inject({
      method: "GET",
      url: `/api/maps/me/objects/${id}`,
      headers: apiHeaders(ctx, alice),
    });
    expect(aliceGet.statusCode).toBe(200);
    expect((aliceGet.json() as { properties: unknown }).properties).toEqual({
      color: "#e74c3c",
    });
  });

  it("rejects unexpected fields and empty updates", async () => {
    const user = await setupUserWithMap("obj-strict@example.com");
    const created = await createObject(user, { geometry: POINT_GEOMETRY });
    const id = (created.json() as { id: string }).id;

    const createWithOwner = await createObject(user, {
      geometry: POINT_GEOMETRY,
      mapId: "forged-map-id",
      userId: "forged-user-id",
    });
    expect(createWithOwner.statusCode).toBe(400);

    const patchWithMapId = await patchObject(user, id, { mapId: "forged-map-id" });
    expect(patchWithMapId.statusCode).toBe(400);

    const patchEmpty = await patchObject(user, id, {});
    expect(patchEmpty.statusCode).toBe(400);

    const invalidId = await ctx.app.inject({
      method: "PATCH",
      url: "/api/maps/me/objects/not-a-uuid",
      headers: { ...apiHeaders(ctx, user), "content-type": "application/json" },
      payload: { properties: {} },
    });
    expect(invalidId.statusCode).toBe(400);
  });

  it.each([
    ["unsupported geometry type", { geometry: { type: "Circle", coordinates: [1, 2] } }],
    ["missing coordinates", { geometry: { type: "Point" } }],
    ["geometry is null", { geometry: null }],
    ["missing geometry", { properties: { color: "red" } }],
    ["extra geometry field", { geometry: { type: "Point", coordinates: [1, 2], bbox: [1, 2, 1, 2] } }],
    ["unknown top-level field", { geometry: POINT_GEOMETRY, extra: true }],
  ])("rejects invalid geometry: %s", async (_name, payload) => {
    const user = await setupUserWithMap(`obj-badgeom-${Math.random().toString(36).slice(2)}@example.com`);

    const response = await createObject(user, payload);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it.each([
    ["longitude above 180", { type: "Point", coordinates: [181, 10] }],
    ["longitude below -180", { type: "Point", coordinates: [-181, 10] }],
    ["latitude above 90", { type: "Point", coordinates: [10, 91] }],
    ["latitude below -90", { type: "Point", coordinates: [10, -91] }],
    ["string coordinates", { type: "Point", coordinates: ["10", "20"] }],
    ["extra coordinate dimension", { type: "Point", coordinates: [10, 20, 30] }],
    ["LineString with one position", { type: "LineString", coordinates: [[1, 2]] }],
    ["LineString with out-of-range position", { type: "LineString", coordinates: [[1, 2], [200, 2]] }],
    ["unclosed Polygon ring", { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }],
    ["Polygon ring with fewer than four positions", { type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 0]]] }],
    ["empty Polygon", { type: "Polygon", coordinates: [] }],
    ["MultiPoint with invalid position", { type: "MultiPoint", coordinates: [[1, 2], [3, 95]] }],
  ])("rejects invalid coordinates: %s", async (_name, geometry) => {
    const user = await setupUserWithMap(`obj-badcoords-${Math.random().toString(36).slice(2)}@example.com`);

    const response = await createObject(user, { geometry });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it.each([
    ["properties is null", { geometry: POINT_GEOMETRY, properties: null }],
    ["properties is an array", { geometry: POINT_GEOMETRY, properties: [] }],
    ["properties is a string", { geometry: POINT_GEOMETRY, properties: "red" }],
    ["properties is too large", { geometry: POINT_GEOMETRY, properties: { blob: "x".repeat(17000) } }],
    [
      "properties is nested too deeply",
      { geometry: POINT_GEOMETRY, properties: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } } },
    ],
  ])("rejects invalid properties: %s", async (_name, payload) => {
    const user = await setupUserWithMap(`obj-badprops-${Math.random().toString(36).slice(2)}@example.com`);

    const response = await createObject(user, payload);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it("rejects forbidden __proto__ key in properties", async () => {
    const user = await setupUserWithMap("obj-proto@example.com");
    const rawBody =
      '{"geometry":{"type":"Point","coordinates":[1,2]},"properties":{"__proto__":{"polluted":true}}}';

    const response = await createObject(user, rawBody, true);

    expect(response.statusCode).toBe(400);
    const body = response.json() as { error: { code: string } };
    expect(["VALIDATION_ERROR", "BAD_REQUEST"]).toContain(body.error.code);
  });
});
