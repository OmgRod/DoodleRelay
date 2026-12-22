import { createClientFromRequest, getAccessToken } from "@base44/sdk";
import { createMiddleware } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";

// Both middlewares hand handlers the same lazy `context.getBase44()`: a
// function, not the client, because the client needs the session token and
// a handler that never touches auth must still answer without it.
const withGetBase44 = (next, request = getRequest()) => {
  let client;
  return next({ context: { getBase44: () => (client ??= createClientFromRequest(request)) } });
};

// Applied to every server function by src/start.js: sends the visitor's session
// token with the call so `context.getBase44()` acts as the visitor.
export const authMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const token = typeof window === "undefined" ? null : getAccessToken();
    return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
  })
  .server(({ next }) => withGetBase44(next));

// Applied to every request by src/start.js, so a server route handler
// (`server.handlers`) receives the same `context.getBase44()` as a server function.
export const base44RequestMiddleware = createMiddleware({ type: "request" }).server(({ next, request }) =>
  withGetBase44(next, request),
);

// Neither middleware authenticates anyone. Add this to a server function that
// needs a signed-in caller; it rejects anonymous callers and sets `context.user`:
//   createServerFn().middleware([requireUser]).handler(({ context }) => context.user.id)
export const requireUser = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  const user = await context.getBase44().auth.me().catch(() => null);
  if (!user) {
    setResponseStatus(401);
    throw Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" });
  }
  return next({ context: { user } });
});

// The same for a server route: `server: { middleware: [requireUserRoute], handlers }` answers
// anonymous callers with 401 and sets `context.user`.
export const requireUserRoute = createMiddleware({ type: "request" }).server(async ({ next, context }) => {
  const user = await context.getBase44().auth.me().catch(() => null);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return next({ context: { user } });
});

// Routes under src/routes/api/public-routes/ answer anyone. One whose caller can prove itself
// uses this middleware. `verify({ request, context })` checks a signature/secret/token and
// returns the caller, or null for a 401.
export const verifyCaller = (verify) =>
  createMiddleware({ type: "request" }).server(async ({ next, request, context }) => {
    const caller = await verify({ request: request.clone(), context });
    if (!caller) return Response.json({ error: "Unauthorized" }, { status: 401 });
    return next({ context: { caller } });
  });
