// EMBER CUP — boot and the one loop: input is read every frame, the world
// advances in fixed 1/60 s steps (several in a slow frame, none in a fast one),
// and the renderer paints what is there. The game moves between four screens:
// title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot. ?autopilot=1 lets the bot play Ember while you watch.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput,
} from './input.js';
import { createAutopilot } from './autopilot.js';
import {
  EVENT_BOUNCE, EVENT_GOAL, EVENT_KICK, EVENT_OVER, EVENT_PASS, EVENT_POST,
  EVENT_SAVE, EVENT_SETPIECE, EVENT_SHOT, EVENT_TACKLE, EVENT_WHISTLE,
  createWorld, resultText, step,
} from './world.js';
import {
  SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createRenderer,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const autopilotOn = params.get('autopilot') === '1';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
const pilot = createAutopilot();

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) || '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function playEvents(events) {
  if (events & EVENT_GOAL) {
    audio.cheer(true);
    audio.whistle(false);
  } else if (events & EVENT_SAVE) {
    audio.save();
    audio.cheer(false);
  } else if (events & EVENT_POST) {
    audio.post();
    audio.groan();
  } else if (events & EVENT_SHOT) {
    audio.kick(0.9);
  } else if (events & EVENT_PASS) {
    audio.pass();
  } else if (events & EVENT_KICK) {
    audio.kick(0.5);
  } else if (events & EVENT_TACKLE) {
    audio.bounce();
  } else if (events & EVENT_BOUNCE) {
    audio.bounce();
  }
  if (events & EVENT_SETPIECE) audio.whistle(false);
  if (events & EVENT_WHISTLE) audio.whistle(true);
  if (events & EVENT_OVER) audio.whistle(true);
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    // A fixed animation time keeps the crowd identical every capture.
    renderer.draw(world, scene.screen, { best: readBest(), muted: false, animT: 1.234 });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let animT = 0;
  let overAnnounced = false;

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    audio.unlock();
    world.time = 0;
    world.score = [0, 0];
    world.scorers = [];
    world.phase = 'kickoff';
    world.phaseT = 0;
    world.banner = '';
    world.bannerSub = '';
    const fresh = createWorld(createRandom(Math.floor(Math.random() * 4294967296)));
    world.players = fresh.players;
    world.ball = fresh.ball;
    world.particles = [];
    world.crowd = 0.25;
    world.controlled = fresh.controlled;
    world.kickoffTeam = 0;
    world.setPiece = null;
    world.lastScorer = null;
    world.lastGoalTeam = -1;
    world.shotsOnTarget = [0, 0];
    accumulator = 0;
    overAnnounced = false;
    screen = SCREEN_PLAY;
    audio.whistle(false);
    announce('Playing. Ember FC against Azure Rovers.');
  }

  function endMatch() {
    screen = SCREEN_OVER;
    const line = `Best result: Ember ${world.score[0]}–${world.score[1]} Azure · ${resultText(world)}`;
    if (world.score[0] > world.score[1]) {
      best = line;
      saveBest(best);
    }
    if (!overAnnounced) {
      overAnnounced = true;
      announce(`Full time. Ember ${world.score[0]}, Azure ${world.score[1]}. ${resultText(world)}`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    animT += dt;
    const presses = input.takePresses();
    if (presses.actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (presses.actions & ACTION_CONFIRM) audio.unlock();

    if (screen === SCREEN_TITLE) {
      if ((presses.actions & ACTION_CONFIRM) || presses.pass) startMatch();
    } else if (screen === SCREEN_PLAY) {
      if (presses.actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (presses.actions & (ACTION_PAUSE | ACTION_CONFIRM) || presses.pass) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_OVER) {
      if ((presses.actions & ACTION_CONFIRM) || presses.pass) startMatch();
    }

    if (screen === SCREEN_TITLE) {
      // Attract mode: the bot plays a demo behind the title card.
      const demo = pilot.input(world, STEP);
      const events = step(world, STEP, demo, false);
      playEvents(events);
      if (world.phase === 'over') {
        const fresh = createWorld(createRandom(Math.floor(Math.random() * 4294967296)));
        world.players = fresh.players;
        world.ball = fresh.ball;
        world.particles = [];
        world.time = 0;
        world.score = [0, 0];
        world.scorers = [];
        world.phase = 'kickoff';
        world.phaseT = 0;
        world.controlled = fresh.controlled;
      }
    } else if (screen === SCREEN_PLAY) {
      accumulator += dt;
      let guard = 0;
      let first = true;
      while (accumulator >= STEP && screen === SCREEN_PLAY && guard < 8) {
        const move = input.moveVector();
        const human = {
          mx: move.x,
          my: move.y,
          // One-shot edges fire on the first sub-step only, never once per step.
          pass: first && presses.pass,
          shootPressed: first && presses.shootPressed,
          shootHeld: input.isShootHeld(),
          shootReleased: first && presses.shootReleased,
          sprint: input.isSprinting(),
          pointer: input.pointer(),
          pointerClicked: first && presses.pointerClicked,
        };
        const frameInput = autopilotOn ? pilot.input(world, STEP) : human;
        const events = step(world, STEP, frameInput, false);
        playEvents(events);
        if (events & EVENT_GOAL) {
          announce(world.bannerSub);
        }
        if (events & EVENT_OVER) endMatch();
        accumulator -= STEP;
        guard += 1;
        first = false;
      }
      if (guard >= 8) accumulator = 0;
    }

    renderer.draw(world, screen, { best, muted: audio.isMuted(), animT });
  }

  // Leaving the tab pauses a running game rather than letting it play unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Cup. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
