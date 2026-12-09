import { createRequire } from "node:module";
import type { Context, Hono } from "hono";
import type { matchedRoutes } from "hono/route";
import { logDebug } from "../logger.js";
import type { RoutePath } from "../startup.js";

interface MatchedRouteEntry {
  path?: unknown;
  method?: unknown;
  handler?: unknown;
}

// Handlers composed at app.route() mount time hold the original under this
// property (Hono's own convention).
const COMPOSED_HANDLER_PROPERTY = "__COMPOSED_HANDLER";

let matchedRoutesHelper: typeof matchedRoutes | undefined;

// Hono match entries include app.route() mount prefixes. Handler arity
// distinguishes route handlers from middleware.
export function resolveMatchedRoute(c: Context): string | undefined {
  const entries = readMatchedRouteEntries(c);
  if (!entries) {
    return undefined;
  }
  // Scanning from `routeIndex` finds the matched route when middleware responds
  // before its handler.
  for (let index = c.req.routeIndex; index < entries.length; index++) {
    const entry = entries[index];
    if (entry && isRouteHandler(entry.handler)) {
      return typeof entry.path === "string" ? entry.path : undefined;
    }
  }
  return undefined;
}

export function resolveStartupPaths(app: Hono): RoutePath[] {
  const paths: RoutePath[] = [];
  for (const route of app.routes) {
    if (isRouteHandler(route.handler)) {
      paths.push({ method: route.method, path: route.path });
    }
  }
  return paths;
}

// Hono 4 route helpers use build-private Symbols, so ESM helpers cannot read CJS
// requests, while the request getter always uses the matching build. Hono 5
// removed the getter and ships only an ESM build, which the helper can read.
function readMatchedRouteEntries(c: Context): MatchedRouteEntry[] | undefined {
  try {
    let entries: unknown;
    if ("matchedRoutes" in c.req) {
      entries = (c.req as { matchedRoutes?: unknown }).matchedRoutes;
    } else {
      matchedRoutesHelper ??= (
        createRequire(import.meta.url)("hono/route") as { matchedRoutes: typeof matchedRoutes }
      ).matchedRoutes;
      entries = matchedRoutesHelper(c);
    }
    return Array.isArray(entries) ? (entries as MatchedRouteEntry[]) : undefined;
  } catch (error) {
    logDebug(`Error reading the matched hono routes: ${String(error)}`);
    return undefined;
  }
}

function isRouteHandler(handler: unknown): boolean {
  let target = handler;
  while (typeof target === "function") {
    const composed = (target as unknown as Record<string, unknown>)[COMPOSED_HANDLER_PROPERTY];
    if (composed === undefined) {
      break;
    }
    target = composed;
  }
  return typeof target === "function" && target.length <= 1;
}
