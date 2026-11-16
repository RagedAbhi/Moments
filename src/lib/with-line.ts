// Spec 0013 AC-5: the quiet "with ..." line under an author's name. `companions` are everyone except the
// author. The viewer comes first as "you", names follow up to two in all, the rest are counted.

export function withLine(
  companions: { id: string; displayName: string }[],
  viewerId: string,
): string | null {
  const names: string[] = [];
  if (companions.some((c) => c.id === viewerId)) names.push("you");
  for (const c of companions) {
    if (c.id !== viewerId) names.push(c.displayName);
  }
  if (names.length === 0) return null;
  if (names.length === 1) return `with ${names[0]}`;
  if (names.length === 2) return `with ${names[0]} and ${names[1]}`;
  const rest = names.length - 2;
  return `with ${names[0]}, ${names[1]} and ${rest} ${rest === 1 ? "other" : "others"}`;
}
