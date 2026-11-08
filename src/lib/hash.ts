/** FNV-1a, 32 bit, over the UTF-16 code units of the string. Stable, so the same id always lands on the same color. */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Which of the six `--avatar-N` colors an id gets: 1 to 6. */
export function avatarIndex(id: string): number {
  return (fnv1a(id) % 6) + 1;
}
