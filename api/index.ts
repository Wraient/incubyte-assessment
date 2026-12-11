import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp, type BuiltApp } from "../server/src/composition";

let builtPromise: Promise<BuiltApp> | undefined;

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  builtPromise ??= buildApp().catch((err) => {
    builtPromise = undefined;
    throw err;
  });
  const { app } = await builtPromise;
  const expressApp = app as unknown as (
    request: IncomingMessage,
    response: ServerResponse,
  ) => void;
  expressApp(req, res);
}
