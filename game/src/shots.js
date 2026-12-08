// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real
// rules forward from a fresh world, steered by the autopilot, so the frame is
// what a short match really looks like — and the same seed always gives the
// same frame.
//
// start: quarter-final, five seconds in, title card with the cup bracket
//        over a live demo.
// play:  semi-final under floodlights, mid-match, ball in the attacking third.
// goal:  the final, played until Ember score, frozen mid-celebration.
// end:   the whole cup won — three ties played through, frozen on the
//        champions' screen with the trophy.

import { CUP_TIES, PITCH, PITCH_CX, PITCH_CY, STEP, TEAMS } from './config.js';
import { createAutopilot } from './autopilot.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_OVER, goalX, step } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 30;
const GOAL_LIMIT_SECONDS = 110;
const SAMPLE = STEP;

/** Step the world with the autopilot driving Ember, for `seconds` of play. */
function drive(world, pilot, seconds, stopOnGoal = false) {
  let events = 0;
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const input = pilot.input(world, SAMPLE);
    events |= step(world, SAMPLE, input, false);
    if (events & EVENT_OVER) break;
    if (stopOnGoal && (events & EVENT_GOAL)) break;
  }
  return events;
}

/** Replace `world`'s contents with a fresh tie world (same object identity). */
function loadTie(world, tie, seed) {
  const fresh = createWorld(createRandom(seed >>> 0), tie);
  Object.assign(world, fresh);
}

/** Put an Ember forward on the ball, in range, for a scripted chance. */
function setUpChance(world) {
  const fw = world.players.find((p) => p.team === 0 && p.role === 'FW');
  fw.x = goalX(0) - 215;
  fw.y = PITCH_CY + (world.rng.next() - 0.5) * 60;
  fw.vx = 0;
  fw.vy = 0;
  world.ball.owner = fw;
  world.ball.x = fw.x + 17;
  world.ball.y = fw.y;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.lastTouch = 0;
  if (world.phase !== 'play') {
    world.phase = 'play';
    world.phaseT = 0;
  }
}

/** The bracket the title/full-time screens draw, with results filled in. */
function bracket(results, current) {
  return {
    ties: CUP_TIES.map((tie, i) => ({
      short: tie.short,
      home: TEAMS[0].name,
      away: TEAMS[tie.opponent].name,
      result: results[i] || null,
    })),
    current,
  };
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * The world must be fresh (created from the shot's seed).
 */
export function stageShot(name, world) {
  const pilot = createAutopilot();
  const seed = world.rngSeed ?? 1;
  if (name === 'play') {
    // Semi-final under floodlights: drive until the ball is up the attacking
    // end, so the frame is a crowded attack, not an empty midfield.
    loadTie(world, CUP_TIES[1], seed * 17 + 3);
    drive(world, pilot, PLAY_SECONDS);
    let waited = PLAY_SECONDS;
    while (world.ball.x < PITCH_CX + 120 && waited < 50 && world.phase !== 'over') {
      drive(world, pilot, 2);
      waited += 2;
    }
    // A goal banner is the 'goal' shot's job: let any celebration finish first.
    let extra = 0;
    while (world.phase === 'goal' && extra < 5) {
      drive(world, pilot, 0.5);
      extra += 0.5;
    }
    return { screen: SCREEN_PLAY, cup: bracket([], 1) };
  }
  if (name === 'goal') {
    // The final: play until Ember score; if the chances dry up, script one.
    loadTie(world, CUP_TIES[2], seed * 17 + 5);
    let events = 0;
    let waited = 0;
    while (waited < GOAL_LIMIT_SECONDS) {
      events = drive(world, pilot, 4, true);
      waited += 4;
      if (events & EVENT_GOAL) break;
      if (events & EVENT_OVER) break;
      if (waited > 40 && world.score[0] === 0) {
        setUpChance(world);
        events = drive(world, pilot, 6, true);
        if (events & EVENT_GOAL) break;
        if (events & EVENT_OVER) break;
      }
    }
    // Freeze a moment into the celebration, banner up, confetti still thick.
    if (world.phase === 'goal') drive(world, pilot, 0.45);
    return { screen: SCREEN_PLAY, cup: bracket([], 2) };
  }
  if (name === 'end') {
    // The whole cup, won: play each tie until Ember go through, replaying
    // a lost tie with a fresh seed (bounded, deterministic from the seed).
    const results = [];
    let finalWorld = null;
    for (let t = 0; t < CUP_TIES.length; t += 1) {
      let won = false;
      for (let attempt = 0; attempt < 12 && !won; attempt += 1) {
        const s = seed * 101 + t * 13 + attempt;
        const w = createWorld(createRandom(s >>> 0), CUP_TIES[t]);
        drive(w, pilot, 400);
        if (w.cupOutcome === 'champion' || w.cupOutcome === 'advance') {
          won = true;
          results.push(`${w.score[0]}–${w.score[1]}`);
          finalWorld = w;
        }
      }
      if (!won) {
        // Extremely unlikely (12 fresh seeds); fall back to the last try's
        // world so the shot still renders a real tie.
        const w = createWorld(createRandom((seed * 101 + t * 13 + 12) >>> 0), CUP_TIES[t]);
        drive(w, pilot, 400);
        results.push(`${w.score[0]}–${w.score[1]}`);
        finalWorld = w;
      }
    }
    Object.assign(world, finalWorld);
    return { screen: SCREEN_OVER, cup: bracket(results, 2) };
  }
  // start (and any unknown name): a few seconds of demo behind the title card.
  loadTie(world, CUP_TIES[0], seed * 17 + 1);
  drive(world, pilot, START_SECONDS);
  return { screen: SCREEN_TITLE, cup: bracket([], 0) };
}
