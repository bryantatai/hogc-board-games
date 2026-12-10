// Provided by weightsPlugin() in scripts/weights-file.ts (dev mock and tests only).
declare module 'virtual:hogc-weights' {
  /** The weights CSV: private/weights.csv when present, else data/weights.sample.csv. */
  export const csv: string;
  export const kind: 'private' | 'sample';
}

// Provided by coversPlugin() in scripts/covers-file.ts: game_id → publisher cover URL (from data/games.csv).
declare module 'virtual:hogc-covers' {
  export const covers: Record<string, string>;
  /** game_id → title, players, minutes and mood as of the last build (shown while the server is still answering). */
  export const basics: Record<string, { title: string; players: string; minutes: string; mood: string }>;
}
