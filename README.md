# Yau Lok! 有落

### [▶ Play in your browser](https://kim-fung.github.io/yaulok/)

![A red minibus on a wet Kowloon street at night, passing a roast meat shop under neon signs](public/street.jpg)

A browser game about driving a red minibus through neon-lit Kowloon and out to the New Territories. There is no timetable and there are few fixed stops. Pick people up, weave through traffic, and pull over when someone shouts.

*Yau lok!* (有落, "someone's getting off") is what passengers call out on a Hong Kong minibus. The streets, shops, people and landmarks are made up.

![The minibus on a country road at dusk, with trees and hills around it](public/highway.jpg)

- **Two routes.** Kowloon is a three-minute shift. The New Territories run takes five, through a tunnel and along a fast road to a village terminus. It opens once you have earned $400.
- **Eight missions.** Carry soup without spilling it, catch the last ferry, or drive home through a typhoon. Each has three stars to win, and every star pays.
- **A garage.** Takings are saved. Spend them on the engine, brakes, paint, horns and destination boards.
- **Today's shift.** The same streets, weather and passengers for everyone, on a standard bus. It changes every day.
- **Combos.** Neat stops, quick drop-offs, near misses and full buses in a row double your tips, then triple them.
- **Regulars.** Four people have stories that move on each time you get them where they are going. Each leaves you a present at the end.
- **A picture to share** after every shift, and it can be added to your home screen and played with no connection.
- **Weather, times of day and a chatty radio.** Heavy rain makes the road slippery. What the radio says about police and crowds is true.

## Run it

```
npm install
npm run dev
```

`npm test` checks the rules and plays 60 whole shifts with automatic drivers on both routes, to check the difficulty. `npm run build` makes a production build in `dist`.

## How to play

| Action | Keys | Touch |
| --- | --- | --- |
| Drive, brake | W and S, or ↑ and ↓ | Go and Brake |
| Steer | A and D, or ← and → | ◀ ▶ |
| Slide round a corner | Space | Slide |
| Horn | H | Horn |
| Pause, mute | P, M | Buttons |
| Music on or off | B | In the pause menu |

Your first shift shows you how as you go, and its clock waits until someone gets on. "How to play" is on the title and pause screens after that.

- Stop beside people who are waving. Their label shows where they want to go.
- Stop in the lit bay at a landmark to let its passengers off. Quick, smooth rides earn bigger tips.
- People marked **?** have no landmark. Within half a minute they shout, and you have ten seconds to stop by any kerb.
- Fill all 16 seats for a bonus.
- Three good moves in a row double your tips, and seven triple them. A crash, a fine, a missed stop or too long without one ends the combo.
- Over 80 km/h the speed display beeps and tips fall fast. Police checks fine you $80 for going over 50 in town, or over 80 on the highway.
- People with a name on a gold label are regulars. They wait longer and tip well.
- Rival minibuses take passengers who are left waiting.

Hold the brake to stop, then press it again to reverse.

## Code

Vehicles, people and landmarks are built in code. Shops, building fronts and trees are detailed 3D scenes, photographed ahead of time into the pictures in `public/scans`, along with scanned surfaces and skies. The neon signs are drawn ahead of time too, as one picture of their paint and one of their light. The minibus follows the 16-seaters that Hong Kong used for decades. There are no sound files: the music is made up as it plays, and shouts use the device's Cantonese voice if it has one.

- `src/plan.ts`: the maps, with streets, landmarks, stops and each route's settings
- `src/shift.ts`: times of day, weather and today's shift
- `src/save.ts`: savings, prices and everything sold in the garage
- `src/stories.ts` and `src/radio.ts`: what the regulars and other drivers say
- `src/sim.ts`: the rules, with no graphics. Fares, tips, fines and handling are set here
- `src/traffic.ts`: other vehicles, traffic lights and rivals
- `src/bot.ts`: the automatic driver, used by the tests and the title screen
- `src/city.ts`, `src/hills.ts`, `src/landmarks.ts`, `src/bodies.ts`, `src/vehicles.ts` and `src/people.ts`: everything you see
- `src/materials.ts`, `src/scans.ts`, `src/stage.ts` and `src/shading.ts`: surfaces, light, rain and wet reflections
- `src/sight.ts` and `src/pace.ts`: what keeps it smooth, by leaving out what buildings hide and choosing how sharp to draw
- `src/sound.ts` and `src/music.ts`: engine, alarms, shouts and music
- `src/missions.ts`: the missions and how they are scored
- `src/card.ts`: the picture to share
- `src/voices.ts` and `tools/record.html`: recorded shouts, made with `npm run voices`
- `public/sw.js`: keeps the game for playing with no connection
- `src/loader.ts` and `src/lessons.ts`: the loading screen, and what new drivers are told
- `src/map.ts` and `src/main.ts`: the map, display, controls and game loop

To remake the pictures, run `node tools/bake.mjs --fetch` and `npm run dev`, open `/tools/bake.html` and call `bake(name)` in the console for each job in `tools/bake.ts`. Run `bake("phones")` last, which makes the smaller copies that phones use.

The scanned surfaces, skies, trees and air conditioners are from [Poly Haven](https://polyhaven.com), which gives them away under CC0. The lettering on the signs uses open fonts from [Google Fonts](https://fonts.google.com), under the SIL Open Font License: Yuji Boku, Potta One, Reggae One, Dela Gothic One, M PLUS Rounded 1c, Zen Antique, LXGW WenKai TC, Lobster and Bebas Neue.

`src/shading.ts` and part of `src/textures.ts` come from [kakueki](https://github.com/kim-fung/kakueki).

## Licence

[MIT](LICENSE) © 2026 Kim Fung
