export type SceneMode = 'auto' | 'hmi' | 'ufo'

declare module 'claude-code' {
  interface PluginState {
    'context-scenes': { percent: number | null; mode: SceneMode }
  }
}
