# Yau Lok! 有落

**Drive a red minibus through neon-lit Hong Kong, and pull over when someone shouts.**

### [▶ Play in your browser](https://kim-fung.github.io/yaulok/)

It works on phones and computers, with nothing to install.

![Yau Lok! A red minibus with its headlights on, passing a roast meat shop on a wet Kowloon street at night](public/preview.jpg)

*Yau lok!* (有落, "someone's getting off") is what passengers call out on a Hong Kong minibus. There is no timetable and there are few fixed stops. Pick people up, weave through traffic, and stop when you hear it.

![Driving through Kowloon on a rainy night, with passengers waiting ahead under neon signs](docs/kowloon.jpg)

## What's in it

- **Three routes.** Three minutes around Kowloon, five through a tunnel and along the highway to a village terminus in the New Territories, or four on Hong Kong Island, among the trams and up the hill to the Peak.
- **Eight missions.** Carry soup without spilling it, catch the last ferry, or get everyone home through a typhoon.
- **Combos.** Neat stops, quick drop-offs, near misses and full buses in a row double your tips, then triple them.
- **Regulars.** Six people have stories that move on each time you get them where they are going, and each leaves you a present at the end.
- **A garage.** Spend your takings on the engine, brakes, paint, horns and destination boards.
- **Today's shift.** The same streets, weather and passengers for everyone, new every day.
- **A chatty radio.** What the other drivers say about police and crowds is true.

![Driving through the New Territories at first light, with hills ahead and a floating restaurant by the water](docs/hills.jpg)

![Overtaking a green tram on Hong Kong Island at dusk, under neon signs and overhead wires](docs/island.jpg)

<p align="center">
  <img src="docs/phone.jpg" width="31%" alt="Playing on a phone, with buttons to steer, brake and go" />
  <img src="docs/missions.jpg" width="31%" alt="The list of eight missions, each with up to three stars" />
  <img src="docs/card.jpg" width="35%" alt="The picture you can share after a shift, with the minibus, a rank and the takings" />
</p>

Add it to your home screen and it opens like an app, and plays with no connection.

## How to play

Your first shift shows you how as you go, and its clock waits until someone gets on.

| | Keys | Touch |
| --- | --- | --- |
| Drive | W or ↑ | Go |
| Brake, then again to reverse | S or ↓ | Brake |
| Steer | A and D, or ← and → | ◀ ▶ |
| Slide round a corner | Space | Slide |
| Horn | H | Horn |
| Pause, mute, music | P, M, B | Buttons, and the pause menu |

<details>
<summary><b>The rules in full</b></summary>

- Stop beside people who are waving. Their label shows where they want to go.
- Stop in the lit bay at a landmark to let its passengers off. Quick, smooth rides earn bigger tips.
- People marked **?** have no landmark. They shout when they want to get off, and you have ten seconds to stop by any kerb.
- Filling all 16 seats pays a bonus.
- Three good moves in a row double your tips, and seven triple them. A crash, a fine, a missed stop or too long without one ends the combo.
- Over 80 km/h the speed display beeps and tips fall fast. Police checks fine you $80 for going over 50 in town, or over 80 on the highway.
- People with a name on a gold label are regulars. They wait longer and tip well.
- Rival minibuses take passengers who are left waiting.
- The New Territories open once you have earned $400, and Hong Kong Island at $1,500.
- On the Island, a full bus slows down uphill. Trams can't steer around you, and they stop often.

</details>

## Run it yourself

```
npm install
npm run dev
```

It is written in TypeScript with [three.js](https://threejs.org) and has no server. [CONTRIBUTING.md](CONTRIBUTING.md) explains how the code is laid out, how the pictures are made and how to record passengers' voices.

## Credits

- Scanned surfaces, skies, trees and air conditioners are from [Poly Haven](https://polyhaven.com), which gives them away under CC0.
- Signs use open fonts from [Google Fonts](https://fonts.google.com), under the SIL Open Font License: Yuji Boku, Potta One, Reggae One, Dela Gothic One, M PLUS Rounded 1c, Zen Antique, LXGW WenKai TC, Lobster and Bebas Neue.
- `src/shading.ts` and part of `src/textures.ts` come from [kakueki](https://github.com/kim-fung/kakueki).

The streets, shops, people and landmarks are made up. The code is under the [MIT licence](LICENSE), © 2026 Kim Fung.
