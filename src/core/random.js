export function hashSeed(seed) {
  const text = String(seed);
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  return (4294967296 * (2097151 & h2) + (h1 >>> 0)) >>> 0;
}

export function createPRNG(seed) {
  let t = hashSeed(seed);
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomRange(rand, min, max) {
  return min + rand() * (max - min);
}

export function randomInt(rand, min, maxExclusive) {
  return Math.floor(randomRange(rand, min, maxExclusive));
}

export function pick(rand, items) {
  return items[randomInt(rand, 0, items.length)];
}

export function maybe(rand, chance) {
  return rand() < chance;
}

export function randomSeedString() {
  const rand = createPRNG(`${Date.now()}-${performance.now()}`);
  const parts = ["helio", "umbra", "verdant", "titan", "ember", "cinder", "rime", "aurora", "vanta", "sol"];
  return `${pick(rand, parts)}-${Math.floor(100 + rand() * 900)}`;
}
