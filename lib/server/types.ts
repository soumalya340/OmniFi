// Server code takes its environment and fetch as arguments so tests can stub both.
export type Env = Record<string, string | undefined>;
export type FetchImpl = (url: URL, init?: RequestInit) => Promise<Response>;

/** A JSON payload from a third-party API. Read defensively: nothing here is trusted. */
export type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
