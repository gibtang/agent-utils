// Worker bundle replacement for the "server-only" marker package: a no-op.
// (The real package throws only when imported from client code; the worker
// and island bundles import the modules it guards directly.)
export {};
