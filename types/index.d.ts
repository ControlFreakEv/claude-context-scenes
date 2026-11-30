export type SceneMode = 'hmi' | 'ufo'

// Plan usage from the last response: percent used and the ISO reset time.
export type Limits = {
  five: number | null
  week: number | null
  fiveReset: string | null
  weekReset: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'context-scenes': { percent: number | null; mode: SceneMode; limits: Limits }
  }
}
