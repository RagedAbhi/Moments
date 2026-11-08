/** Up to two letters: the first letter of each of the first two words. No letters at all gives `?`. */
export function initials(displayName: string): string {
  const letters: string[] = [];
  for (const word of displayName.split(/\s+/)) {
    if (letters.length === 2) break;
    const first = Array.from(word).find((char) => /\p{L}/u.test(char));
    if (first) letters.push(first.toLocaleUpperCase());
  }
  return letters.length ? letters.join("") : "?";
}
