export function isNetworkUnavailableError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : String(error);
  return /fetch failed|failed to fetch|network.*(?:lost|fail|unavailable)|connection.*(?:lost|fail)|offline/i.test(
    message
  );
}
