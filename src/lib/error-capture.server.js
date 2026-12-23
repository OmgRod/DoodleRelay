// src/lib/error-capture.server.js
// Local error capture - logs errors to console without Base44 integration.

export const recordFunctionError = (error, serverFnMeta) => {
  console.error("[server fn error]", error);
};

export const recordRequestError = (request, error) => {
  console.error("[request error]", error);
};

export const recordRouteError = (request, error, route) => {
  console.error("[route error]", error, { route });
};

export const recordErrorResponse = (request, result) => {
  // No-op: error responses are passed through as-is.
};
