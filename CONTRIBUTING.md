# Working on Yau Lok!

```
npm install
npm run dev      # play it, with changes showing as you save
npm test         # check the rules
npm run build    # check the types and build into dist
```

The tests also play 90 whole shifts with automatic drivers across the three routes, and print what they earned. Look at those numbers after changing fares, tips, traffic or handling, as they show whether the game has become easier or harder.

Every push and pull request is tested and built. Anything pushed to `main` is published if that passes.

## Where things are

| Files | What they do |
| --- | --- |
| `src/sim.ts`, `src/traffic.ts` | The rules, handling, other vehicles, traffic lights and rivals. No graphics, so tests can run them |
| `src/plan.ts`, `src/shift.ts` | The maps and each route's settings, times of day, weather and today's shift |
| `src/missions.ts` | The missions and how they are scored |
| `src/save.ts` | Savings, stars, prices and everything sold in the garage |
| `src/stories.ts`, `src/radio.ts` | What the regulars and other drivers say |
| `src/bot.ts` | The automatic driver, for the tests and the title screen |
| `src/main.ts` | The game loop, controls, camera and labels over the street |
| `src/screens.ts`, `src/lessons.ts`, `src/loader.ts` | Menus, what new drivers are told, and the loading screen |
| `src/map.ts`, `src/card.ts` | The street map, speed display and the picture to share |
| `src/city.ts`, `src/hills.ts`, `src/island.ts`, `src/landmarks.ts`, `src/signs.ts` | Streets, countryside, tram tracks, landmarks and neon |
| `src/bodies.ts`, `src/vehicles.ts` | Vehicles |
| `src/figures.ts`, `src/people.ts` | What people look like, and how they walk, wait and wave |
| `src/stage.ts`, `src/materials.ts`, `src/shading.ts`, `src/scans.ts`, `src/textures.ts` | Light, rain, wet reflections and surfaces |
| `src/sight.ts`, `src/pace.ts` | What keeps it smooth: leaving out what buildings hide, and choosing how sharp to draw |
| `src/sound.ts`, `src/music.ts`, `src/voices.ts` | Engine, alarms, music and shouts |
| `public/sw.js` | Keeps the game for playing with no connection |

Vehicles, people and landmarks are built in code. The minibus follows the 16-seaters that Hong Kong used for decades. The music is made up as it plays.

## Pictures

Shops, building fronts and trees are detailed 3D scenes, photographed ahead of time into `public/scans`. The neon signs are drawn ahead of time too, as one picture of their paint and one of their light. To make them again:

1. Run `node tools/bake.mjs --fetch`, which downloads the scans and saves what the next steps make.
2. Run `npm run dev` and open `/tools/bake.html`.
3. In the browser's console, call `bake(name)` for each job in `tools/bake.ts`.
4. Call `bake("phones")` last, which makes the smaller copies that phones use.

## Voices

Passengers shout with recordings if there are any, then the device's Cantonese voice, then two notes. To add recordings, run `npm run voices` and press Record beside each line, or choose a sound file. They are saved in `public/voices` and published with the game, so only record people who are happy with that.
