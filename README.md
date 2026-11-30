# context-scenes

A Claude Code mod with two animated backdrops that track how full your context window is.

**HMI** — a dark plant-floor HMI screen with a stock blend chest (TK-101). The chest level is your context fill. The agitator turns, the pump spins and the flow lines run. A yellow high-level alarm shows at 80%, and a flashing red **HIGH LEVEL – COMPACT** banner at 95%. Beside the chest, two gauges show your plan's 5-hour and weekly limits, with when each resets.

**UFO** — a night sky over Georgia pines. A UFO hovers with a tractor beam that matches its underside lights. As context fills, more cows leave the pasture and more ride the beam at once, and the UFO sags and wobbles under the load. Near the limit (85%) its lights and beam turn orange. Cowboy aliens on galloping horses swing lassos and herd the cows toward the beam. The row above the prompt shows context and your plan's 5-hour and weekly limits while the UFO is up.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install context-scenes --marketplace ControlFreakEv/claude-context-scenes
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install context-scenes --marketplace ControlFreakEv/claude-context-scenes
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `ControlFreakEv/claude-context-scenes`, then **Add plugin**.

## Use

- A small **Backdrop ◐ HMI** button above the prompt switches between **HMI** and **UFO**.
- `/scene` does the same; `/scene hmi` or `/scene ufo` picks one.

The backdrops draw in the Claude desktop and mobile apps. The terminal shows only the toggle.
