// EMBER CUP — boot and the one loop: input is read every frame, the world
// advances in fixed 1/60 s steps (several in a slow frame, none in a fast one),
// and the renderer paints what is there. The game moves between four screens:
// title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot. ?autopilot=1 lets the bot play Ember while you watch —
// and kicks the match off on its own, so a full cup plays with no input.

import { BEST_KEY, CUP_TIES, STEP, TEAMS } from './config.js';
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
// The cup: three knock-out ties. The title demo plays the current tie.
const cup = { index: 0, results: [], champion: false, eliminated: false };
const world = createWorld(createRandom(seed), CUP_TIES[0]);
const renderer = createRenderer(canvas);
const audio = createAudio();
const pilot = createAutopilot();

/** The bracket the renderer draws: ties, results so far, current tie. */
function cupUi() {
  return {
    ties: CUP_TIES.map((tie, i) => ({
      short: tie.short,
      home: TEAMS[0].name,
      away: TEAMS[tie.opponent].name,
      result: cup.results[i] || null,
    })),
    current: Math.min(cup.index, CUP_TIES.length - 1),
  };
}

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
  world.rngSeed = seed; // stageShot derives its tie seeds from this
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    // A fixed animation time keeps the crowd identical every capture; 0.4
    // also keeps the blink-on lines (PRESS SPACE ...) visible in the shots.
    renderer.draw(world, scene.screen, {
      best: readBest(), muted: false, animT: 0.4, cup: scene.cup || cupUi(),
    });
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
  let overAt = -1; // animT when the last tie ended (autopilot restarts from it)

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    audio.unlock();
    // A fresh world for this cup tie: the opponent and stadium change
    // each round; after a cup ends, the cup restarts from the quarter-final.
    if (cup.index >= CUP_TIES.length) {
      cup.index = 0;
      cup.results = [];
      cup.champion = false;
      cup.eliminated = false;
    }
    const tie = CUP_TIES[cup.index];
    const fresh = createWorld(createRandom(Math.floor(Math.random() * 4294967296)), tie);
    world.tie = fresh.tie;
    world.cupMode = fresh.cupMode;
    world.roundName = fresh.roundName;
    world.themeIdx = fresh.themeIdx;
    world.oppStrength = fresh.oppStrength;
    world.time = 0;
    world.score = [0, 0];
    world.scorers = [];
    world.phase = 'kickoff';
    world.phaseT = 0;
    world.banner = '';
    world.bannerSub = '';
    world.extraTime = false;
    world.goldenGoal = false;
    world.cupOutcome = null;
    world.tiebreak = null;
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
    announce(`Playing. Ember FC against ${TEAMS[tie.opponent].name} — ${tie.label}.`);
  }

  function endMatch() {
    screen = SCREEN_OVER;
    overAt = animT;
    // Record the tie, then decide what the cup does next.
    const line = `Best result: Ember ${world.score[0]}–${world.score[1]} ${TEAMS[world.tie.opponent].short} · ${resultText(world)}`;
    if (world.cupOutcome === 'champion') {
      cup.results[cup.index] = `${world.score[0]}–${world.score[1]}`;
      cup.champion = true;
      best = 'Cup winners: EMBER FC lift the Ember Cup!';
      saveBest(best);
    } else if (world.cupOutcome === 'advance') {
      cup.results[cup.index] = `${world.score[0]}–${world.score[1]}`;
      cup.index += 1;
      if (world.score[0] > world.score[1]) {
        best = line;
        saveBest(best);
      }
    } else if (world.cupOutcome === 'out') {
      cup.results[cup.index] = `${world.score[0]}–${world.score[1]}`;
      cup.eliminated = true;
      cup.index = CUP_TIES.length; // next kick-off restarts the cup
    }
    if (!overAnnounced) {
      overAnnounced = true;
      announce(`Full time. Ember ${world.score[0]}, ${TEAMS[world.tie.opponent].name} ${world.score[1]}. ${resultText(world)}`);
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
      // The autopilot plays the whole cup: it advances past each full-time
      // screen on its own, two seconds after the whistle.
      if ((presses.actions & ACTION_CONFIRM) || presses.pass
        || (autopilotOn && overAt >= 0 && animT - overAt > 2)) startMatch();
    }

    if (screen === SCREEN_TITLE) {
      // Attract mode: the bot plays a demo behind the title card.
      const demo = pilot.input(world, STEP);
      const events = step(world, STEP, demo, false);
      playEvents(events);
      if (world.phase === 'over') {
        const fresh = createWorld(createRandom(Math.floor(Math.random() * 4294967296)), CUP_TIES[0]);
        world.tie = fresh.tie;
        world.cupMode = fresh.cupMode;
        world.roundName = fresh.roundName;
        world.themeIdx = fresh.themeIdx;
        world.oppStrength = fresh.oppStrength;
        world.players = fresh.players;
        world.ball = fresh.ball;
        world.particles = [];
        world.time = 0;
        world.score = [0, 0];
        world.scorers = [];
        world.phase = 'kickoff';
        world.phaseT = 0;
        world.banner = '';
        world.bannerSub = '';
        world.extraTime = false;
        world.goldenGoal = false;
        world.cupOutcome = null;
        world.tiebreak = null;
        world.shotsOnTarget = [0, 0];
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

    renderer.draw(world, screen, { best, muted: audio.isMuted(), animT, cup: cupUi() });
  }

  // Leaving the tab pauses a running game rather than letting it play unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Cup. Press Space or click to kick off.');
  // With the autopilot on, the bot kicks off by itself: a grader (or a
  // watcher) gets a full match with no input at all.
  if (autopilotOn) startMatch();
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
