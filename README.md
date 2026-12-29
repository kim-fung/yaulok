# Yau Lok 有落

### [▶ Play in your browser](https://kim-fung.github.io/yaulok/)

![A red minibus turning into a rainy, neon-lit street beside a night market](public/street.jpg)

A browser game about driving a red minibus through a wet, neon-lit corner of Kowloon. There is no timetable and there are few fixed stops. Pick people up, weave through traffic, and pull over when someone shouts.

*Yau lok!* (有落, "someone's getting off") is what passengers call out on a Hong Kong minibus. The district, its shops and its landmarks are made up.

This is a playable prototype with one district, one bus and a three-minute shift.

## Run it

```
npm install
npm run dev
```

`npm test` checks the rules and plays 42 whole shifts with three kinds of automatic driver, to check the difficulty. `npm run build` makes a production build in `dist`.

## How to play

| Action | Keys | Touch |
| --- | --- | --- |
| Drive, brake | W and S, or ↑ and ↓ | Go and Brake |
| Steer | A and D, or ← and → | ◀ ▶ |
| Slide round a corner | Space | Slide |
| Horn | H | Horn |
| Pause, mute | P, M | Buttons |

- Stop beside people who are waving. Their label shows where they want to go.
- Stop in the lit bay at a landmark to let its passengers off. Quick, smooth rides earn bigger tips.
- People marked **?** have no landmark. Within half a minute they shout, and you have ten seconds to stop by any kerb.
- Fill all 16 seats for a bonus.
- Over 80 km/h the speed display beeps and tips fall fast. Over about 50 km/h at a police check costs $80.
- Rival minibuses take passengers who are left waiting.

Hold the brake to stop, then press it again to reverse.

## Code

Everything is made in code: there are no model, texture or sound files. Shouts use the device's Cantonese voice if it has one.

- `src/plan.ts`: the map, with streets, landmarks and stops
- `src/sim.ts`: the rules, with no graphics. Fares, tips, fines and handling are set here
- `src/traffic.ts`: other vehicles, traffic lights and rivals
- `src/bot.ts`: the automatic driver, used by the tests and the title screen
- `src/city.ts`, `src/landmarks.ts`, `src/vehicles.ts` and `src/people.ts`: everything you see
- `src/materials.ts`, `src/stage.ts` and `src/shading.ts`: neon light, rain and wet reflections
- `src/sound.ts`: engine, alarms and shouts
- `src/map.ts` and `src/main.ts`: the map, display, controls and game loop

`src/shading.ts` and part of `src/textures.ts` come from [kakueki](https://github.com/kim-fung/kakueki).

## Licence

[MIT](LICENSE) © 2026 Kim Fung
