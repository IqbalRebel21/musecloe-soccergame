// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real
// rules forward from a fresh world, steered by the autopilot, so the frame is
// what a short match really looks like — and the same seed always gives the
// same frame.
//
// start: five seconds in, title card over a live demo.
// play:  thirty seconds in, mid-match action.
// goal:  played until Ember score, frozen mid-celebration.
// end:   a whole match, frozen on the full-time card.

import { PITCH, PITCH_CY, STEP } from './config.js';
import { createAutopilot } from './autopilot.js';
import { EVENT_GOAL, EVENT_OVER, goalX, step } from './world.js';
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

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * The world must be fresh (created from the shot's seed).
 */
export function stageShot(name, world) {
  const pilot = createAutopilot();
  if (name === 'play') {
    drive(world, pilot, PLAY_SECONDS);
    // A goal banner is the 'goal' shot's job: let any celebration finish first.
    let extra = 0;
    while (world.phase === 'goal' && extra < 5) {
      drive(world, pilot, 0.5);
      extra += 0.5;
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    // Play until Ember score; if the chances dry up, script one.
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
    // Freeze a moment into the celebration, banner up.
    if (world.phase === 'goal') drive(world, pilot, 0.7);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    drive(world, pilot, 400);
    return { screen: SCREEN_OVER };
  }
  // start (and any unknown name): a few seconds of demo behind the title card.
  drive(world, pilot, START_SECONDS);
  return { screen: SCREEN_TITLE };
}
