import { config } from "./app/config.js";
import { buildApp } from "./app/server.js";

const app = await buildApp();

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
