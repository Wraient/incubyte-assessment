export function requireTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DIRECT_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL or DIRECT_URL must be set for integration tests",
    );
  }
  const dbName = new URL(url).pathname.replace(/^\//, "").toLowerCase();
  if (
    !dbName.includes("test") &&
    process.env.ALLOW_NON_TEST_DATABASE !== "1"
  ) {
    throw new Error(
      `Refusing destructive integration tests against database "${dbName}". Use a test database or set ALLOW_NON_TEST_DATABASE=1.`,
    );
  }
  return url;
}
