import { buildApp } from "./composition";
import { loadConfig } from "./config";

async function main(): Promise<void> {
  const config = loadConfig();
  const { app } = await buildApp(config);
  app.listen(config.port, () => {
    console.log(`server listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
