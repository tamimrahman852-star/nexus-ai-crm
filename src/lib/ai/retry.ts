/** One more try when the provider is rate limiting or briefly failing. */
export async function fetchWithRetry(input: Parameters<typeof fetch>[0], init?: RequestInit, fetchImpl: typeof fetch = fetch, waitMs = 1000): Promise<Response> {
  const first = await fetchImpl(input, init);
  if (first.status !== 429 && first.status < 500) return first;
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  return fetchImpl(input, init);
}
