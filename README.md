# EMBER CUP

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/IqbalRebel21/musecloe-soccergame/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/IqbalRebel21/musecloe-soccergame/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Five-a-side sunset soccer for the make.fun "Make the best soccer game" bounty.
**Win 3 knock-out ties. Lift the cup.** Ember FC (red, you) fight through the
Ember Cup: quarter-final against Azure Rovers, semi-final against Coral
Strikers under floodlights, and the final against Jade United — 4 teams,
20 players, 3 stadiums, 2:00 a tie, golden-goal extra time when a tie is
level, and a trophy at the end.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

- **WASD / arrows** — move (the ringed player is yours; control switches to the
  Ember player nearest the ball)
- **Space** — pass to the best-placed team-mate
- **X (hold, release)** — charge and shoot; aim up or down with the move keys
- **Shift** — sprint (drains stamina; tired legs run slower)
- **Click** — pass toward the click; hold to steer toward the cursor
- **P** — pause · **M** — mute

## What is in the game

- **The cup**: 3 knock-out ties — quarter-final, semi-final, final — against
  3 different teams (Azure Rovers, Coral Strikers, Jade United), each faster
  than the last, each in its own stadium (sunset, floodlights, cup final).
  A level tie goes to 30 seconds of golden-goal extra time, then to shots
  on target. Win all three and lift the trophy.
- **Passing, pressing, shooting and stamina**: passes lead the receiver, shots
  rise off the ground, defenders poke the ball loose with tackles, and sprinting
  costs stamina that has to be managed.
- **Real match rules**: kick-off, throw-ins, corners, goal kicks, goalkeeper
  saves, posts, and a full-time whistle at 2:00 with the scorers listed.
- **A crowd that reacts**: the stands bounce and confetti falls when the ball
  crosses the line; the scoreboard pops and the camera shakes on a goal.
- **An autopilot** (`game/src/autopilot.js`) plays Ember through the same inputs
  a human uses — it drives the title-screen demo and the screenshot scenes, so
  the game always finishes a match on its own.
- **Synthesised sound**: kicks, whistles and crowd cheers from WebAudio, no
  audio files; everything runs offline from static files.
- **Numbers**: 4 teams · 20 named players · 3 knock-out ties · 3 stadiums ·
  2:00 a tie · 30-second golden-goal extra time · 1 trophy.

## Layout

```
game/
  index.html            # canvas + status line
  src/
    config.js           # tuning, pitch geometry, teams, palette
    random.js           # seeded PRNG + helpers
    audio.js            # WebAudio synth SFX
    input.js            # keyboard + pointer → actions
    world.js            # match state, ball physics, AI, rules
    render.js           # all drawing: pitch, crowd, HUD, screens
    autopilot.js        # bot that plays Ember like a human
    shots.js            # deterministic screenshot scenes
    main.js             # boot, fixed-step loop, screens
main.ts                 # hand-in program (writes /output + dossier.json)
vendor/makefun-game.ts  # kit library, unchanged
screenshots/           # 4 real renders of the game's own code
```

## Screenshots

Taken from the game's own code at `?shot=start|play|goal|end&seed=1`, 1280×720:

1. `1-start.jpg` — title card with the cup bracket over a live demo
2. `2-play.jpg` — semi-final under floodlights, Ember pressing high
3. `3-goal.jpg` — the final: an Ember goal, mid-celebration
4. `4-end.jpg` — champions: Ember lift the cup

## License

MIT — see [LICENSE](LICENSE).
