/** A fresh seed for "New puzzle": a random whole number 0–4294967295 (not in src/lib, which stays deterministic). */
export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
