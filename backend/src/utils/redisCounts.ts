/** Redis returns hash values as strings; counts leave the services as numbers. */
export function toCounts(raw: Record<string, string>): Record<string, number> {
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Number(value)]));
}
