import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const STUB = pathToFileURL(join(HERE, "stub.mjs")).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@minecraft/server" || specifier === "@minecraft/server-ui") {
    return { url: STUB, shortCircuit: true };
  }
  // Script API อนุญาต import แบบไม่มี .js — Node ต้องการ suffix
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
    try {
      return await nextResolve(specifier + ".js", context);
    } catch {
      try {
        return await nextResolve(specifier + "/index.js", context);
      } catch {
        // fall through ให้ error เดิม
      }
    }
  }
  return nextResolve(specifier, context);
}
