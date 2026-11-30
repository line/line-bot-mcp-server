/**
 * Whether an error thrown by the LINE SDK is an HTTP 404 response.
 * LINE returns 404 for "nothing is assigned" lookups, which is a normal state.
 */
export const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { status?: number }).status === 404;
