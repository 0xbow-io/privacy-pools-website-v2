/** Internal Entrypoint/Pool inspection tools; disabled by default. */
export const INTERNAL_TOOLS_ENABLED: boolean =
  process.env.EXPO_PUBLIC_INTERNAL_TOOLS?.toLowerCase() === 'true';
