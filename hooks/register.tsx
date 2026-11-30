import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import type { Limits, SceneMode } from '../types'
import { makeColors } from './make-colors.js'

// Two backdrops that follow the context window's fill:
//   hmi  a plant-floor HMI screen, a stock blend chest whose level is the fill
//   ufo  a UFO over Georgia pines, taking one more cow per eighth of the fill
// The band toggle switches between HMI and UFO.

const PLUGIN = 'context-scenes'
const percentAtom = atom({ plugin: 'context-scenes', key: 'percent' } as const, null)
const NO_LIMITS: Limits = { five: null, week: null, fiveReset: null, weekReset: null }
const limitsAtom = atom({ plugin: 'context-scenes', key: 'limits' } as const, NO_LIMITS)
const modeAtom = atom({ plugin: 'context-scenes', key: 'mode' } as const, 'hmi')

type Scene = 'hmi' | 'ufo'

const H_ALARM = 80
const HH_ALARM = 95
const UFO_HOT = 85
const COWS = 8

// ---------- looks ----------

const hmiColors = makeColors({
  label: 'Plant HMI',
  only: 'dark',
  roles: { accent: '#4a86e8', danger: '#f04848', success: '#3cc85a', warning: '#f2c200', pro: '#a07ce0' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#181b1e',
        'surface-1': '#1f2326',
        'surface-2': '#25292d',
        'surface-3': '#2a2f33',
        'text-primary': '#e8eaec',
        'text-secondary': '#c2c7cc',
        'text-muted': '#9aa1a8',
      },
    },
  },
})

const ufoColors = makeColors({
  label: 'Georgia night',
  only: 'dark',
  roles: { accent: '#2ec4b6', danger: '#e5484d', success: '#3fbf7f', warning: '#f29b38', pro: '#8b7cf6' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#070f22',
        'surface-1': '#0c1830',
        'surface-2': '#10203b',
        'surface-3': '#142742',
        'text-primary': '#e6f4f4',
        'text-secondary': '#b6d3d6',
        'text-muted': '#8fb0b5',
      },
    },
  },
})

const LOOKS: Record<Scene, ThemeSetArgs> = {
  hmi: {
    colors: hmiColors.theme,
    overrideColorScheme: 'dark',
    backdrop: { scene: 'hmi', glass: { blur: 4, tint: '#1c1f23', opacity: 0.4 } },
  },
  ufo: {
    colors: ufoColors.theme,
    overrideColorScheme: 'dark',
    backdrop: { scene: 'ufo', glass: { blur: 4, tint: '#08132a', opacity: 0.4 } },
  },
}

// ---------- which scene ----------

// Anything else stored (such as the old 'auto') falls back to the HMI.
function pick(mode: string): Scene {
  return mode === 'ufo' ? 'ufo' : 'hmi'
}

// ---------- scene drawing ----------

const clamp = (n: number) => Math.max(0, Math.min(100, n))
const fmt = (n: number) => Math.round(n * 10) / 10

function seeded(seed: number) {
  let s = seed

  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296

    return s / 4294967296
  }
}

type RateLimit = { kind: string; percentUsed: number; resetsAt?: string }

function toLimits(list: RateLimit[]): Limits {
  const five = list.find(l => l.kind === 'five_hour')
  const week = list.find(l => l.kind === 'seven_day')

  return {
    five: five ? five.percentUsed : null,
    week: week ? week.percentUsed : null,
    fiveReset: five?.resetsAt ?? null,
    weekReset: week?.resetsAt ?? null,
  }
}

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

function resetLabel(iso: string | null, withDay: boolean): string {
  if (!iso) {
    return ''
  }
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) {
      return ''
    }
    const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

    return `RESETS ${withDay ? DAYS[d.getDay()] + ' ' : ''}${hhmm}`
  } catch {
    return ''
  }
}

function hmiScene(raw: number | null, limits: Limits = NO_LIMITS): string {
  const p = clamp(raw ?? 0)
  const level = p >= HH_ALARM ? 'hh' : p >= H_ALARM ? 'h' : 'ok'
  const status = level === 'hh' ? '#e01e1e' : level === 'h' ? '#f2c200' : '#22c03e'
  const readout = raw === null ? '---.-' : fmt(p).toFixed(1)

  const top = 240
  const bottom = 715
  const span = bottom - top
  const lvlY = bottom - (span * p) / 100
  const yAt = (pct: number) => bottom - (span * pct) / 100

  const banner =
    level === 'hh'
      ? `<g class="flash">
  <rect x="0" y="50" width="1600" height="46" fill="#d41414"/>
  <rect x="0" y="50" width="1600" height="46" fill="none" stroke="#ffffff" stroke-width="2"/>
  <text x="800" y="81" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="700" fill="#ffffff" letter-spacing="3">HIGH LEVEL – COMPACT</text>
  <text x="1580" y="80" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="15" fill="#ffffff">LT-101 ${readout} %  HH</text>
</g>`
      : level === 'h'
        ? `<g>
  <rect x="0" y="50" width="1600" height="46" fill="#f2c200"/>
  <rect x="0" y="50" width="1600" height="46" fill="none" stroke="#5a4800" stroke-width="2"/>
  <text x="800" y="81" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" fill="#1a1400" letter-spacing="2">LT-101 HIGH LEVEL ALARM</text>
  <text x="1580" y="80" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="15" fill="#1a1400">${readout} %  H</text>
</g>`
        : ''

  const liquid =
    p > 0
      ? `<g clip-path="url(#cavity)">
    <rect x="1095" y="${lvlY}" width="250" height="${bottom - lvlY + 2}" fill="url(#stock)"/>
    <g transform="translate(0 ${lvlY})"><path class="wave" d="M1000 0 q31 -7 62 0 t62 0 t62 0 t62 0 t62 0 t62 0 t62 0 t62 0 t62 0 v14 h-558 z" fill="#c29b66" opacity="0.85"/></g>
  </g>`
      : ''

  const lamp = (x: number, y: number, label: string, color: string) =>
    `<circle cx="${x}" cy="${y}" r="7" fill="${color}" stroke="#1b1d1f" stroke-width="1.5"/><text x="${x + 14}" y="${y + 5}" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#e8e8e8">${label}</text>`

  const navButton = (x: number, label: string, isOn: boolean) =>
    `<rect x="${x}" y="9" width="104" height="28" fill="${isOn ? '#2b5cab' : '#343a40'}" stroke="#4a5158" stroke-width="1"/><path d="M${x} 37 H${x + 104} V9" fill="none" stroke="#08090a" stroke-width="2"/><text x="${x + 52}" y="28" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#ffffff">${label}</text>`

  const numeric = (x: number, y: number, tag: string, value: string, unit: string) =>
    `<g><text x="${x}" y="${y - 6}" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#c9cdd1">${tag}</text><rect x="${x}" y="${y}" width="118" height="28" fill="#08090a" stroke="#3a4046"/><text x="${x + 108}" y="${y + 20}" text-anchor="end" font-family="Consolas, monospace" font-size="17" fill="#3cf05a">${value} <tspan fill="#9aa0a6" font-size="12">${unit}</tspan></text></g>`

  // A plan-limit readout: tag, value box, a fill bar and when it resets.
  const gauge = (x: number, y: number, tag: string, value: number | null, reset: string) => {
    const v = value === null ? null : Math.max(0, Math.min(100, value))
    const color = v === null ? '#5a6066' : v >= HH_ALARM ? '#e01e1e' : v >= H_ALARM ? '#f2c200' : '#22c03e'
    const shown = v === null ? '---.-' : fmt(v).toFixed(1)
    const bar = v === null ? 0 : (114 * v) / 100

    return `<g><text x="${x}" y="${y - 6}" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#c9cdd1">${tag}</text><rect x="${x}" y="${y}" width="118" height="28" fill="#08090a" stroke="#3a4046"/><text x="${x + 108}" y="${y + 20}" text-anchor="end" font-family="Consolas, monospace" font-size="17" fill="${color}">${shown} <tspan fill="#9aa0a6" font-size="12">%</tspan></text><rect x="${x}" y="${y + 33}" width="118" height="8" fill="#0f1215" stroke="#3a4046"/><rect x="${x + 2}" y="${y + 35}" width="${bar.toFixed(1)}" height="4" fill="${color}"/><text x="${x}" y="${y + 56}" font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#9aa1a8">${reset}</text></g>`
  }

  const valve = (x: number, y: number) =>
    `<path d="M${x - 14} ${y - 11} L${x + 14} ${y + 11} V${y - 11} L${x - 14} ${y + 11} Z" fill="#22c03e" stroke="#1b1d1f" stroke-width="2"/><line x1="${x}" y1="${y}" x2="${x}" y2="${y - 22}" stroke="#1b1d1f" stroke-width="3"/><rect x="${x - 9}" y="${y - 30}" width="18" height="9" fill="#5a6066"/>`

  const pipe = (d: string, cls = 'flow') =>
    `<path d="${d}" fill="none" stroke="#2c3136" stroke-width="18" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#454c53" stroke-width="11" stroke-linejoin="round"/><path class="${cls}" d="${d}" fill="none" stroke="#18b83a" stroke-width="4" stroke-dasharray="14 10" stroke-linejoin="round"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<style>
  .flow { animation: flow 1.1s linear infinite; }
  .wave { animation: wave 3.2s linear infinite; }
  .blade { transform-box: view-box; transform-origin: 1220px 0px; animation: spin 1.4s linear infinite; }
  .blade.b2 { animation-delay: -0.35s; }
  .impeller { transform-box: view-box; transform-origin: 1470px 800px; animation: turn 1.6s linear infinite; }
  .flash { animation: flash 1.2s ease-in-out infinite; }
  @keyframes flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -48; } }
  @keyframes wave { from { transform: translateX(0px); } to { transform: translateX(-124px); } }
  @keyframes spin { 0% { transform: scaleX(1); } 25% { transform: scaleX(0.06); } 50% { transform: scaleX(-1); } 75% { transform: scaleX(0.06); } 100% { transform: scaleX(1); } }
  @keyframes turn { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  @keyframes flash { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
</style>
<defs>
  <linearGradient id="stock" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#b48c58"/>
    <stop offset="1" stop-color="#7d5f36"/>
  </linearGradient>
  <linearGradient id="steel" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#3a4046"/>
    <stop offset="0.45" stop-color="#727a82"/>
    <stop offset="1" stop-color="#33393e"/>
  </linearGradient>
  <clipPath id="cavity"><rect x="1095" y="${top}" width="250" height="${span}" rx="8"/></clipPath>
</defs>

<!-- screen -->
<rect width="1600" height="900" fill="#16191c"/>
<rect x="680" y="118" width="910" height="740" fill="#1e2226" stroke="#30363b" stroke-width="2"/>
<path d="M680 858 H1590 V118" fill="none" stroke="#2a2f34" stroke-width="2"/>

<!-- header -->
<rect x="0" y="0" width="1600" height="46" fill="#0d0f11"/>
<text x="20" y="30" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#f0f0f0">STOCK PREP  |  TK-101 BLEND CHEST OVERVIEW</text>
${navButton(1160, 'OVERVIEW', true)}${navButton(1270, 'TRENDS', false)}${navButton(1380, 'ALARMS', level !== 'ok')}${navButton(1490, 'MENU', false)}

${banner}

<!-- tag -->
<text x="1080" y="150" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#c9cdd1">TK-101</text>
<text x="1080" y="172" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#9aa1a8">STOCK BLEND CHEST</text>

<!-- inlet lines -->
<text x="700" y="238" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#c9cdd1">FROM HD TOWER</text>
<text x="700" y="318" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#c9cdd1">BROKE</text>
${pipe('M700 258 H1088')}
${pipe('M700 338 H1088')}
${valve(930, 258)}${valve(960, 338)}
${numeric(790, 380, 'FI-101', '1840', 'GPM')}
${numeric(930, 380, 'FI-102', '612', 'GPM')}

<!-- outlet and pump -->
${pipe('M1220 728 V800 H1440')}
${pipe('M1500 800 H1600')}
<circle cx="1470" cy="800" r="32" fill="#4a5158" stroke="#0a0b0c" stroke-width="3"/>
<g class="impeller">
  <path d="M1470 776 L1478 800 L1470 824 L1462 800 Z" fill="#c9cdd1"/>
  <path d="M1446 800 L1470 792 L1494 800 L1470 808 Z" fill="#c9cdd1"/>
</g>
<circle cx="1470" cy="800" r="6" fill="#22c03e" stroke="#1b1d1f"/>
<text x="1470" y="852" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#c9cdd1">P-101</text>
<text x="1588" y="785" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#c9cdd1">TO MACHINE CHEST</text>

<!-- chest -->
<rect x="1080" y="222" width="280" height="508" rx="16" fill="url(#steel)" stroke="#0a0b0c" stroke-width="3"/>
<rect x="1095" y="${top}" width="250" height="${span}" rx="8" fill="#0f1215" stroke="#4a5158" stroke-width="2"/>
${liquid}
<line x1="1095" y1="${yAt(H_ALARM)}" x2="1345" y2="${yAt(H_ALARM)}" stroke="#f2c200" stroke-width="1.5" stroke-dasharray="6 6"/>
<line x1="1095" y1="${yAt(HH_ALARM)}" x2="1345" y2="${yAt(HH_ALARM)}" stroke="#ff4a4a" stroke-width="1.5" stroke-dasharray="6 6"/>

<!-- agitator -->
<rect x="1196" y="176" width="48" height="40" rx="4" fill="#22c03e" stroke="#1b1d1f" stroke-width="2.5"/>
<rect x="1190" y="214" width="60" height="12" fill="#3a4046" stroke="#0a0b0c" stroke-width="2"/>
<text x="1256" y="198" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#c9cdd1">AG-101</text>
<text x="1256" y="214" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#3cdc5a">RUN</text>
<line x1="1220" y1="226" x2="1220" y2="664" stroke="#7a828a" stroke-width="7"/>
<g class="blade"><rect x="1160" y="652" width="60" height="14" fill="#4d545b"/><rect x="1220" y="652" width="60" height="14" fill="#9aa2a9"/></g>
<g class="blade b2"><rect x="1176" y="560" width="44" height="10" fill="#4d545b"/><rect x="1220" y="560" width="44" height="10" fill="#9aa2a9"/></g>
<circle cx="1220" cy="659" r="9" fill="#7a828a"/>

<!-- level bar -->
<rect x="1384" y="${top}" width="28" height="${span}" fill="#0f1215" stroke="#4a5158" stroke-width="2"/>
<rect x="1386" y="${lvlY}" width="24" height="${Math.max(0, bottom - lvlY - 1)}" fill="${status}"/>
<line x1="1376" y1="${yAt(H_ALARM)}" x2="1420" y2="${yAt(H_ALARM)}" stroke="#f2c200" stroke-width="2"/>
<line x1="1376" y1="${yAt(HH_ALARM)}" x2="1420" y2="${yAt(HH_ALARM)}" stroke="#ff4a4a" stroke-width="2"/>
<text x="1372" y="${yAt(H_ALARM) + 5}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="#f2c200">H</text>
<text x="1372" y="${yAt(HH_ALARM) + 5}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="#ff4a4a">HH</text>

<!-- readout -->
<rect x="1430" y="${top}" width="150" height="96" fill="#08090a" stroke="#3a4046" stroke-width="2"/>
<text x="1442" y="${top + 22}" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#c8c8c8">LT-101 LEVEL</text>
<text x="1568" y="${top + 66}" text-anchor="end" font-family="Consolas, monospace" font-size="34" font-weight="700" fill="${status}">${readout}</text>
<text x="1568" y="${top + 86}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#9aa0a6">% CONTEXT</text>
${gauge(1446, 380, 'RL-5H  5-HOUR LIMIT', limits.five, resetLabel(limits.fiveReset, false))}
${gauge(1446, 476, 'RL-7D  WEEKLY LIMIT', limits.week, resetLabel(limits.weekReset, true))}

<!-- footer -->
<rect x="0" y="866" width="1600" height="34" fill="#0d0f11"/>
${lamp(24, 883, 'PLC COMM OK', '#22c03e')}${lamp(180, 883, 'AG-101 RUN', '#22c03e')}${lamp(330, 883, 'P-101 RUN', '#22c03e')}${lamp(470, 883, level === 'hh' ? 'LT-101 HH ALARM' : level === 'h' ? 'LT-101 H ALARM' : 'NO ACTIVE ALARMS', status)}
</svg>`
}

function cow(x: number, y: number, s: number, flip: boolean, cls = ''): string {
  const sx = flip ? -s : s

  return `<g transform="translate(${x} ${y})"><g class="${cls}"><g transform="scale(${sx} ${s})">
  <rect x="-20" y="-14" width="5" height="14" fill="#aeb9be"/><rect x="-11" y="-14" width="5" height="14" fill="#c3cdd1"/>
  <rect x="9" y="-14" width="5" height="14" fill="#aeb9be"/><rect x="17" y="-14" width="5" height="14" fill="#c3cdd1"/>
  <path d="M-26 -30 q-8 4 -6 16" fill="none" stroke="#aeb9be" stroke-width="2"/>
  <rect x="-26" y="-40" width="52" height="28" rx="11" fill="#d3dcdf"/>
  <path d="M-14 -40 q8 6 2 14 q-8 4 -12 -4 q0 -8 10 -10 z" fill="#141a20"/>
  <path d="M6 -26 q10 -6 14 2 q-2 9 -12 6 z" fill="#141a20"/>
  <g transform="rotate(24 26 -32)"><rect x="22" y="-40" width="17" height="15" rx="5" fill="#d3dcdf"/><rect x="34" y="-34" width="8" height="9" rx="3" fill="#c79ea0"/><path d="M24 -40 l-3 -5 M29 -40 l2 -5" stroke="#aeb9be" stroke-width="2"/></g>
</g></g></g>`
}

// A little green cowboy on a galloping horse, hooves at (x, y), facing right
// unless flipped, swinging a lasso. `ride` names the back-and-forth run.
function horseman(x: number, y: number, s: number, flip: boolean, ride: string, seconds: number, delay: number): string {
  const sx = flip ? -s : s
  const skin = '#7ee36b'
  const shade = '#4fae47'
  const coat = '#7a4a28'
  const dark = '#3a2210'
  const leg = (lx: number, cls: string) =>
    `<rect class="${cls}" x="${lx}" y="-30" width="5" height="28" rx="2" fill="${coat}"/><rect class="${cls}" x="${lx - 1}" y="-4" width="7" height="4" fill="${dark}"/>`

  return `<g transform="translate(${x} ${y})"><g class="${ride}" style="animation-duration:${seconds}s;animation-delay:${delay}s"><g class="trot" style="animation-delay:${delay}s"><g transform="scale(${sx} ${s})">
  ${leg(-24, 'gl')}${leg(-15, 'gl g2')}${leg(14, 'gl g2')}${leg(23, 'gl')}
  <path class="tail" d="M-30 -42 q-16 2 -14 24" fill="none" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="0" cy="-38" rx="32" ry="13" fill="${coat}"/>
  <path d="M18 -46 L32 -72 L44 -66 L30 -34 Z" fill="${coat}"/>
  <path d="M20 -48 L31 -74 L27 -70 L16 -46 Z" fill="${dark}"/>
  <ellipse cx="46" cy="-66" rx="13" ry="7" fill="${coat}" transform="rotate(28 46 -66)"/>
  <path d="M34 -76 l2 -9 l4 8 z" fill="${coat}"/>
  <circle cx="44" cy="-69" r="1.6" fill="#0b1014"/>
  <path d="M38 -62 L28 -50" stroke="#c8322f" stroke-width="1.5"/>
  <rect x="-12" y="-54" width="22" height="7" rx="3" fill="${dark}"/>
  <path d="M-2 -50 L4 -34 L10 -34" fill="none" stroke="${shade}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <g transform="translate(0 -32)">
    <rect x="-10" y="-44" width="20" height="27" rx="8" fill="${skin}"/>
    <path d="M-10 -36 h20 v8 h-20 z" fill="#8a5a2b"/>
    <path d="M-7 -44 h14 l-7 9 z" fill="#c8322f"/>
    <path d="M-8 -40 q-6 8 2 16" fill="none" stroke="${skin}" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="0" cy="-57" rx="14" ry="12" fill="${skin}"/>
    <ellipse cx="0" cy="-48" rx="7" ry="4" fill="${skin}"/>
    <ellipse cx="0" cy="-57" rx="4" ry="6.5" fill="#0b1014" transform="rotate(-18 0 -57)"/>
    <ellipse cx="9" cy="-57" rx="4" ry="6.5" fill="#0b1014" transform="rotate(18 9 -57)"/>
    <circle cx="1" cy="-59" r="1.3" fill="#ffffff"/><circle cx="10" cy="-59" r="1.3" fill="#ffffff"/>
    <path d="M-12 -67 q0 -16 12 -16 q12 0 12 16 z" fill="#8a5a2b"/>
    <rect x="-12" y="-71" width="24" height="4" fill="#3b2412"/>
    <ellipse cx="0" cy="-67" rx="23" ry="4.5" fill="#6e4723"/>
    <path d="M8 -40 L20 -66" stroke="${skin}" stroke-width="4" stroke-linecap="round"/>
    <path d="M20 -66 q4 -8 6 -12" fill="none" stroke="#d9b77a" stroke-width="2"/>
    <g transform="translate(26 -84)"><ellipse class="lasso" cx="0" cy="0" rx="24" ry="6" fill="none" stroke="#d9b77a" stroke-width="2.5"/></g>
  </g>
</g></g></g></g>`
}

// The mothership's readout: context and the plan's two limits, with bars.
function telemetry(context: number | null, limits: Limits, glow: string): string {
  const row = (y: number, tag: string, value: number | null, reset: string) => {
    const v = value === null ? null : Math.max(0, Math.min(100, value))
    const color = v === null ? '#4d6a72' : v >= HH_ALARM ? '#ff4a4a' : v >= H_ALARM ? '#ffb02e' : glow
    const shown = v === null ? '--.-' : fmt(v).toFixed(1)
    const bar = v === null ? 0 : (236 * v) / 100

    return `<text x="352" y="${y}" font-family="Consolas, monospace" font-size="15" fill="#9fdcd6" letter-spacing="2">${tag}</text><text x="592" y="${y}" text-anchor="end" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${color}">${shown}<tspan font-size="13" fill="#9fdcd6"> %</tspan></text><rect x="352" y="${y + 9}" width="240" height="10" rx="5" fill="#04121c" stroke="#1d5a5f"/><rect x="354" y="${y + 11}" width="${bar.toFixed(1)}" height="6" rx="3" fill="${color}"/><text x="352" y="${y + 36}" font-family="Consolas, monospace" font-size="12" fill="#6fa8a6">${reset}</text>`
  }

  return `<g>
  <rect x="330" y="292" width="284" height="262" rx="14" fill="#03101c" fill-opacity="0.72" stroke="${glow}" stroke-opacity="0.55" stroke-width="2"/>
  <text x="352" y="322" font-family="Consolas, monospace" font-size="13" fill="${glow}" letter-spacing="3">MOTHERSHIP TELEMETRY</text>
  <line x1="352" y1="332" x2="592" y2="332" stroke="${glow}" stroke-opacity="0.4"/>
  ${row(362, 'CONTEXT', context, 'CARGO HOLD')}
  ${row(432, '5-HOUR', limits.five, resetLabel(limits.fiveReset, false))}
  ${row(502, 'WEEKLY', limits.week, resetLabel(limits.weekReset, true))}
</g>`
}

function ufoScene(raw: number | null, limits: Limits = NO_LIMITS): string {
  const p = clamp(raw ?? 0)
  const taken = Math.min(COWS, Math.floor(p / (100 / COWS)))
  const isHot = p >= UFO_HOT
  const lamp = isHot ? '#ff8a1f' : '#3ff2df'
  const lampGlow = isHot ? '#ffb46b' : '#9ffcf2'
  const rand = seeded(7)

  let stars = ''
  for (let i = 0; i < 95; i++) {
    const x = Math.round(rand() * 1600)
    const y = Math.round(rand() * 560)
    const r = (0.6 + rand() * 1.3).toFixed(1)
    const dur = (3 + rand() * 5).toFixed(1)
    const delay = (-rand() * 8).toFixed(1)
    stars += `<circle class="tw" cx="${x}" cy="${y}" r="${r}" fill="#e8fbff" style="animation-duration:${dur}s;animation-delay:${delay}s"/>`
  }

  const pine = (x: number, base: number, h: number, color: string) => {
    const trunkTop = base - h
    let crown = ''
    const blobs = 4 + Math.floor(rand() * 4)
    for (let i = 0; i < blobs; i++) {
      const cx = x + (rand() - 0.5) * h * 0.28
      const cy = trunkTop + rand() * h * 0.32
      const rx = h * (0.06 + rand() * 0.07)
      const ry = rx * (0.55 + rand() * 0.3)
      crown += `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}"/>`
    }
    // a few bare limbs up the trunk
    const limb = trunkTop + h * 0.38
    const lean = (rand() - 0.5) * 30

    return `<g fill="${color}" stroke="${color}"><path d="M${x} ${base} L${x} ${trunkTop + h * 0.05}" stroke-width="${(h / 70).toFixed(1)}"/><path d="M${x} ${limb.toFixed(0)} l${lean.toFixed(0)} -18" stroke-width="2" fill="none"/>${crown}</g>`
  }

  let backPines = ''
  for (let x = -20; x < 1640; x += 34 + rand() * 30) {
    backPines += pine(Math.round(x), 716, 170 + rand() * 120, '#0b2442')
  }
  let frontPines = ''
  for (let x = -10; x < 1640; x += 60 + rand() * 70) {
    if (x > 1060 && x < 1440) continue
    frontPines += pine(Math.round(x), 726, 250 + rand() * 160, '#040d1c')
  }

  const slots: [number, number, number, boolean][] = [
    [1168, 800, 0.85, true],
    [1336, 798, 0.85, false],
    [1100, 866, 1.2, false],
    [1395, 872, 1.2, true],
    [1000, 834, 1.05, true],
    [1484, 830, 1.05, false],
    [904, 802, 0.9, false],
    [1556, 804, 0.9, true],
  ]
  // The cows left in the field face the beam and get pushed toward it.
  const field = slots
    .slice(taken)
    .map(([x, y, s]) => cow(x, y, s, x > 1250, x < 1250 ? 'push-l' : 'push-r'))
    .join('')
  // Cowboy aliens ride back and forth on both flanks, working the herd.
  const posseBack = [
    horseman(800, 790, 0.95, false, 'ride-l', 7, 0),
    horseman(1580, 786, 0.95, true, 'ride-r', 8.5, -3),
  ].join('')
  const posseFront = horseman(900, 902, 1.2, false, 'ride-l', 6, -2.2)
  // More context, more cows in the beam at once: 1 at the start, 5 near full.
  const beamed = p > 0 ? Math.min(5, 1 + Math.floor(p / 20)) : 0
  const herd: [number, number, boolean][] = [
    [0, 806, false],
    [-72, 814, true],
    [70, 800, false],
    [-36, 798, true],
    [38, 818, true],
  ]
  const liftSeconds = 8
  const lifting = herd
    .slice(0, beamed)
    .map(([dx, y, f], i) => {
      const delay = -((i * liftSeconds * 0.22) % liftSeconds)
      return `<g class="lift" style="animation-delay:${delay.toFixed(2)}s">${cow(1250 + dx, y, 1, f, 'tumble')}</g>`
    })
    .join('')

  // The UFO strains under the load: it sags and rocks harder per cow.
  const rock = beamed * 0.8
  const sag = beamed * 4
  const sway = beamed * 2.5
  const wobbleSeconds = (2.6 - beamed * 0.22).toFixed(2)

  let lamps = ''
  const n = 9
  for (let i = 0; i < n; i++) {
    const x = -128 + (256 * i) / (n - 1)
    const y = 6 + 18 * Math.sqrt(Math.max(0, 1 - (x / 150) ** 2))
    lamps += `<circle class="lamp" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="${lamp}" style="animation-delay:${(i * 0.17).toFixed(2)}s"/>`
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<style>
  .tw { animation: tw 5s ease-in-out infinite; }
  .hover { animation: hover 5s ease-in-out infinite; }
  .beam { animation: beam 4s ease-in-out infinite; }
  .pool { animation: beam 4s ease-in-out infinite; }
  .ring { transform-box: fill-box; transform-origin: center; animation: ring 4.5s linear infinite; opacity: 0; }
  .ring.r2 { animation-delay: -1.5s; }
  .ring.r3 { animation-delay: -3s; }
  .lamp { animation: lamp ${isHot ? '1.0s' : '1.6s'} ease-in-out infinite; }
  .lift { transform-box: view-box; transform-origin: 1250px 262px; animation: lift ${liftSeconds}s ease-in infinite; }
  .tumble { transform-box: fill-box; transform-origin: center; animation: tumble 2.8s ease-in-out infinite; }
  .wobble { transform-box: view-box; transform-origin: 0px 0px; animation: wobble ${wobbleSeconds}s ease-in-out infinite; }
  .push-l { animation: pushl 6s ease-in-out infinite; }
  .push-r { animation: pushr 6s ease-in-out infinite; }
  .trot { animation: trot 0.45s ease-in-out infinite; }
  .ride-l { animation: ridel 7s linear infinite; }
  .ride-r { animation: rider 8s linear infinite; }
  .gl { transform-box: fill-box; transform-origin: 50% 0%; animation: gallop 0.45s ease-in-out infinite alternate; }
  .gl.g2 { animation-direction: alternate-reverse; }
  .tail { transform-box: fill-box; transform-origin: 100% 0%; animation: swish 0.9s ease-in-out infinite alternate; }
  @keyframes ridel { 0% { transform: translateX(0px) scaleX(1); } 47% { transform: translateX(170px) scaleX(1); } 50% { transform: translateX(170px) scaleX(-1); } 97% { transform: translateX(0px) scaleX(-1); } 100% { transform: translateX(0px) scaleX(1); } }
  @keyframes rider { 0% { transform: translateX(0px) scaleX(1); } 47% { transform: translateX(-170px) scaleX(1); } 50% { transform: translateX(-170px) scaleX(-1); } 97% { transform: translateX(0px) scaleX(-1); } 100% { transform: translateX(0px) scaleX(1); } }
  @keyframes gallop { from { transform: rotate(-28deg); } to { transform: rotate(28deg); } }
  @keyframes swish { from { transform: rotate(-12deg); } to { transform: rotate(14deg); } }
  .lasso { transform-box: fill-box; transform-origin: center; animation: lasso 1.1s linear infinite; }
  @keyframes pushl { 0%, 100% { transform: translateX(0px); } 50% { transform: translateX(34px); } }
  @keyframes pushr { 0%, 100% { transform: translateX(0px); } 50% { transform: translateX(-34px); } }
  @keyframes trot { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-3px); } }
  @keyframes lasso { 0% { transform: scaleX(1); } 25% { transform: scaleX(0.35); } 50% { transform: scaleX(-1); } 75% { transform: scaleX(0.35); } 100% { transform: scaleX(1); } }
  @keyframes tw { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
  @keyframes hover { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-10px); } }
  @keyframes beam { 0%, 100% { opacity: 0.72; } 50% { opacity: 1; } }
  @keyframes ring { 0% { transform: translateY(0px) scale(1); opacity: 0; } 15% { opacity: 0.5; } 100% { transform: translateY(-500px) scale(0.35); opacity: 0; } }
  @keyframes lamp { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
  @keyframes lift { 0% { transform: scale(1); opacity: 0; } 6% { transform: scale(0.98); opacity: 1; } 85% { transform: scale(0.16); opacity: 0.9; } 100% { transform: scale(0.04); opacity: 0; } }
  @keyframes tumble { 0%, 100% { transform: rotate(-8deg); } 50% { transform: rotate(10deg); } }
  @keyframes wobble { 0%, 100% { transform: translate(0px, ${sag}px) rotate(${-rock}deg); } 30% { transform: translate(${sway}px, ${sag + 3}px) rotate(${(rock * 0.7).toFixed(2)}deg); } 55% { transform: translate(${-sway}px, ${sag - 2}px) rotate(${rock}deg); } 80% { transform: translate(${(sway / 2).toFixed(1)}px, ${sag + 2}px) rotate(${(-rock * 0.5).toFixed(2)}deg); } }
</style>
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#02060f"/>
    <stop offset="0.5" stop-color="#071735"/>
    <stop offset="0.8" stop-color="#0c3145"/>
    <stop offset="1" stop-color="#0e3c48"/>
  </linearGradient>
  <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#06231f"/>
    <stop offset="1" stop-color="#020b0c"/>
  </linearGradient>
  <linearGradient id="beamFill" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${lampGlow}" stop-opacity="0.62"/>
    <stop offset="1" stop-color="${lamp}" stop-opacity="0.12"/>
  </linearGradient>
  <linearGradient id="hullTop" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#d6e2e8"/>
    <stop offset="1" stop-color="#6c8494"/>
  </linearGradient>
  <linearGradient id="hullBottom" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4c6272"/>
    <stop offset="1" stop-color="#1c2a36"/>
  </linearGradient>
  <radialGradient id="dome" cx="0.4" cy="0.35" r="0.8">
    <stop offset="0" stop-color="#b8fff6" stop-opacity="0.9"/>
    <stop offset="1" stop-color="#1f8f88" stop-opacity="0.75"/>
  </radialGradient>
  <radialGradient id="haze" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#2ec4b6" stop-opacity="0.22"/>
    <stop offset="1" stop-color="#2ec4b6" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="beamHaze" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="${lamp}" stop-opacity="0.2"/>
    <stop offset="1" stop-color="${lamp}" stop-opacity="0"/>
  </radialGradient>
  <mask id="crescent"><rect width="1600" height="900" fill="#ffffff"/><circle cx="282" cy="136" r="40" fill="#000000"/></mask>
  <clipPath id="beamClip"><polygon points="1214,262 1286,262 1410,824 1090,824"/></clipPath>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
</defs>

<!-- sky -->
<rect width="1600" height="900" fill="url(#sky)"/>
${stars}
<circle cx="260" cy="150" r="95" fill="url(#haze)"/>
<circle cx="260" cy="150" r="42" fill="#e6f4ef" mask="url(#crescent)"/>
<ellipse cx="1250" cy="600" rx="420" ry="190" fill="url(#beamHaze)"/>

<!-- pines -->
${backPines}
<path d="M0 712 Q400 690 800 706 T1600 700 V760 H0 Z" fill="#05141f"/>
${frontPines}

<!-- barn -->
<g transform="translate(770 728)">
  <path d="M0 0 V-46 L40 -74 L80 -46 V0 Z" fill="#040b15"/>
  <rect x="34" y="-50" width="12" height="12" fill="#f3c46b" opacity="0.8"/>
</g>

<!-- pasture -->
<path d="M0 724 Q500 716 900 728 T1600 722 V900 H0 Z" fill="url(#ground)"/>

<!-- beam -->
<polygon class="beam" points="1214,262 1286,262 1410,824 1090,824" fill="url(#beamFill)"/>
<g clip-path="url(#beamClip)">
  <ellipse class="ring" cx="1250" cy="800" rx="150" ry="16" fill="none" stroke="${lampGlow}" stroke-width="3"/>
  <ellipse class="ring r2" cx="1250" cy="800" rx="150" ry="16" fill="none" stroke="${lampGlow}" stroke-width="3"/>
  <ellipse class="ring r3" cx="1250" cy="800" rx="150" ry="16" fill="none" stroke="${lampGlow}" stroke-width="3"/>
</g>
<ellipse class="pool" cx="1250" cy="818" rx="170" ry="22" fill="${lamp}" opacity="0.35"/>

<!-- cows and the posse -->
${posseBack}
${field}
${posseFront}
${lifting}

<!-- telemetry -->
${telemetry(raw === null ? null : p, limits, lamp)}

<!-- ufo -->
<g transform="translate(1250 232)"><g class="hover"><g class="wobble">
  <ellipse cx="0" cy="10" rx="190" ry="48" fill="${lamp}" opacity="0.12" filter="url(#glow)"/>
  <ellipse cx="0" cy="16" rx="150" ry="26" fill="url(#hullBottom)"/>
  <ellipse cx="0" cy="24" rx="110" ry="16" fill="${lamp}" opacity="0.28"/>
  <ellipse cx="0" cy="0" rx="150" ry="28" fill="url(#hullTop)"/>
  <path d="M-60 -6 A60 54 0 0 1 60 -6 Z" fill="url(#dome)" stroke="#9ffcf2" stroke-opacity="0.5"/>
  <ellipse cx="-20" cy="-36" rx="16" ry="8" fill="#ffffff" opacity="0.35"/>
  <ellipse cx="0" cy="-14" rx="9" ry="11" fill="#0b2a2c" opacity="0.7"/>
  <ellipse cx="0" cy="4" rx="150" ry="7" fill="#2b3e4d"/>
  <g filter="url(#glow)" opacity="0.8">${lamps.replace(/r="6"/g, 'r="9"')}</g>
  ${lamps}
  <ellipse cx="0" cy="34" rx="34" ry="8" fill="${lampGlow}" class="pool"/>
</g></g></g>
</svg>`
}

// ---------- applying ----------

let applied: Scene | null = null

// Top level, not inside register: the engine only lets $ be passed to
// functions declared at the top of the module.
async function apply($: EngineInterface) {
  const mode = await read($, modeAtom)
  const scene = pick(mode)
  if (scene === applied) {
    return
  }
  applied = scene
  const set = await $.theme.set(LOOKS[scene])
  if (!set.isDrawn) {
    $.ui.log(`context-scenes: ${set.reason}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    for (const line of [...hmiColors.problems, ...ufoColors.problems]) {
      if (line.startsWith("Desktop won't paint")) {
        $.ui.toast(line)
      }
    }
    await $.command.register({
      name: 'scene',
      description: 'Switch the backdrop between hmi and ufo (or name one)',
    })
    // Seed the level now so the readout isn't blank until the next measure.
    const { context, rateLimits } = await $.session.usage()
    if (context.percent !== undefined) {
      await update($, percentAtom, () => context.percent ?? null)
    }
    await update($, limitsAtom, () => toLimits(rateLimits))
    applied = null
    await apply($)

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('context')) {
      const pct = e.context.percent ?? null
      await update($, percentAtom, () => pct)
    }
    if (e.changed.includes('rateLimits')) {
      await update($, limitsAtom, () => toLimits(e.rateLimits))
    }
    await apply($)

    return next(e)
  })

  on('command.run', { command: 'scene' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    const current = await read($, modeAtom)
    const chosen: SceneMode = arg === 'hmi' || arg === 'ufo' ? arg : pick(current) === 'hmi' ? 'ufo' : 'hmi'
    await update($, modeAtom, () => chosen)
    await apply($)

    return { text: `Backdrop: ${chosen}` }
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }
    if (e.props.plugin !== PLUGIN) {
      return next(e)
    }
    const { Svg } = $.ui.resolve(e)
    const pct = await read($, percentAtom)

    if (e.props.scene === 'hmi') {
      const shown = pct === null ? 'no reading yet' : `${pct}%`
      return (
        <Svg
          source={hmiScene(pct, await read($, limitsAtom))}
          alt={`HMI screen: stock blend chest TK-101 at ${shown} context level, agitator running`}
          isInteractive
        />
      )
    }
    const shown = pct === null ? 'no reading yet' : `${pct}%`
    return (
      <Svg
        source={ufoScene(pct, await read($, limitsAtom))}
        alt={`Night sky over Georgia pines with a hovering UFO; context at ${shown}`}
        isInteractive
      />
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const mode = await read($, modeAtom)
    const { Box, Button, Text } = $.ui.resolve(e)
    const isUfo = pick(mode) === 'ufo'
    const label = isUfo ? 'UFO' : 'HMI'
    const cycle: SceneMode = isUfo ? 'hmi' : 'ufo'

    return (
      <Box>
        <Text dimColor>Backdrop </Text>
        <Button
          key="scene-toggle"
          label={`◐ ${label}`}
          onPress={async () => {
            await update($, modeAtom, () => cycle)
            await apply($)
          }}
        />
      </Box>
    )
  })
}
