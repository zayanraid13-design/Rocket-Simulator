// SplitMix64 for deterministic Monte Carlo chunk seeds, using BigInt to keep 64-bit parity with Rust.
const MASK64 = (1n << 64n) - 1n;
const GAMMA = 0x9E3779B97F4A7C15n;
const MIX_A = 0xBF58476D1CE4E5B9n;
const MIX_B = 0x94D049BB133111EBn;

export function splitmix64(input) {
  let z = (BigInt(input) + GAMMA) & MASK64;
  z = ((z ^ (z >> 30n)) * MIX_A) & MASK64;
  z = ((z ^ (z >> 27n)) * MIX_B) & MASK64;
  return (z ^ (z >> 31n)) & MASK64;
}

// Chunk c of a run uses splitmix64(baseSeed ^ (c * 0x9E3779B97F4A7C15)).
export function chunkSeed(baseSeed, chunkIndex) {
  const base = BigInt(baseSeed) & MASK64;
  const c = BigInt(chunkIndex);
  return splitmix64(base ^ ((c * GAMMA) & MASK64));
}

export { MASK64, GAMMA };
