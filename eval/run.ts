/**
 * Backwards-compatible entry point. Use `npm run eval` (eval/runner.ts) instead.
 */
import { main } from "./runner";

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
