export function isStagingOnlyBuild(
  value: string | undefined = process.env.WAYDIDI_STAGING_ONLY,
): boolean {
  return value === "1";
}
