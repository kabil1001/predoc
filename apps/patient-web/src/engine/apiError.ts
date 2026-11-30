// Single shared error type for the no-backend engine, kept separate from apiClient.ts/session.ts
// so both can import it without a circular dependency. Pages do `instanceof ApiError` checks
// (see InterviewPage.tsx), so this must stay the one definition, re-exported by apiClient.ts.
export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: unknown,
  ) {
    super(`API ${status}`);
  }
}
