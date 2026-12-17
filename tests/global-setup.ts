import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";

export default function globalSetup(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (existsSync(envPath)) {
    loadEnvFile(envPath);
  }

  const testDatabaseUrl = process.env.TEST_DATABASE_URL;

  if (!testDatabaseUrl) {
    throw new Error("TEST_DATABASE_URL must be set to run tests");
  }

  const npxCommand = process.platform === "win32" ? "npx.cmd" : "npx";

  execFileSync(npxCommand, ["prisma", "migrate", "deploy"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    stdio: "inherit",
  });
}
