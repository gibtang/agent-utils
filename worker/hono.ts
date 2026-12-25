// Must run before the app graph (react-dom/server.browser) initializes.
import "./messagechannel-polyfill";
import { createHonoApp, type WorkerEnv } from "./app";

/**
 * Hono Worker entry replacing the OpenNext worker for agent-utils. The app
 * is rebuilt per request so env bindings/vars always line up; route setup is
 * negligible work.
 */
type MinimalExecutionContext = { waitUntil(promise: Promise<unknown>): void };

async function fetch(request: Request, env: WorkerEnv, ctx: MinimalExecutionContext): Promise<Response> {
  try {
    const app = createHonoApp(env);
    return await app.fetch(request, env, ctx as unknown as Parameters<typeof app.fetch>[2]);
  } catch (error) {
    console.error("[hono] unhandled error", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}

const worker = { fetch };

export default worker;
