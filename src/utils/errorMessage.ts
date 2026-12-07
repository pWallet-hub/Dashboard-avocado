/**
 * The message to show for a failed call. apiClient already turns every API failure
 * (including 400/422 field errors, joined as "field msg; field msg") into error.message,
 * so callers read that and never dig into error.response.data.
 */
export const errorMessage = (e: unknown, fallback: string): string => {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'string' && e) return e;
  return fallback;
};
