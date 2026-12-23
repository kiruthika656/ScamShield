/// <reference types="node" />
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import {
  analyzeFrameSequence,
  inspectTransitionBlocks,
  type SampledFrameInput,
} from '../src/lib/videoChangeCheck';

const W = 96;
const H = 54;
const STEP = 0.25;
const DUR = 11;

function sampleFfmpeg(cmd: string): SampledFrameInput[] {
  const buf = execSync(cmd, { maxBuffer: 50 * 1024 * 1024 });
  const frameBytes = W * H * 4;
  const count = Math.floor(buf.length / frameBytes);
  const frames: SampledFrameInput[] = [];
  for (let i = 0; i < count; i++) {
    const start = i * frameBytes;
    const pixels = new Uint8ClampedArray(buf.subarray(start, start + frameBytes));
    frames.push({ timestampSec: Number((i * STEP).toFixed(2)), width: W, height: H, pixels });
  }
  return frames;
}

function makeHandRaiseFrames(durationSteps: number, twoHands = false): SampledFrameInput[] {
  const frames: SampledFrameInput[] = [];
  for (let i = 0; i < 40; i++) {
    const t = i * STEP;
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      pixels[p * 4] = 35;
      pixels[p * 4 + 1] = 40;
      pixels[p * 4 + 2] = 48;
      pixels[p * 4 + 3] = 255;
    }
    const riseSec = durationSteps * STEP;
    let progress = 0;
    if (t >= 2.0 && t < 2.0 + riseSec) progress = (t - 2.0) / riseSec;
    else if (t >= 2.0 + riseSec && t < 5.0) progress = 1;
    else if (t >= 5.0 && t < 5.0 + riseSec) progress = 1 - (t - 5.0) / riseSec;

    const drawHand = (leftX: number, rightX: number) => {
      const topY = Math.round(38 - progress * 30);
      const botY = topY + 18;
      for (let y = Math.max(0, topY); y < Math.min(H, botY); y++) {
        for (let x = leftX; x < rightX; x++) {
          const o = (y * W + x) * 4;
          pixels[o] = 235;
          pixels[o + 1] = 195;
          pixels[o + 2] = 165;
        }
      }
    };
    drawHand(26, 44);
    if (twoHands) drawHand(52, 70);
    frames.push({ timestampSec: Number(t.toFixed(2)), width: W, height: H, pixels });
  }
  return frames;
}

function makeWaveFrames(): SampledFrameInput[] {
  const frames: SampledFrameInput[] = [];
  for (let i = 0; i < 40; i++) {
    const t = i * STEP;
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      pixels[p * 4] = 35;
      pixels[p * 4 + 1] = 40;
      pixels[p * 4 + 2] = 48;
      pixels[p * 4 + 3] = 255;
    }
    let x = 20;
    if (t >= 2.0 && t <= 4.0) x = Math.round(20 + 28 * Math.sin((t - 2.0) * Math.PI * 1.5));
    for (let y = 12; y < 32; y++) {
      for (let px = Math.max(0, x); px < Math.min(W, x + 16); px++) {
        const o = (y * W + px) * 4;
        pixels[o] = 235;
        pixels[o + 1] = 195;
        pixels[o + 2] = 165;
      }
    }
    frames.push({ timestampSec: Number(t.toFixed(2)), width: W, height: H, pixels });
  }
  return frames;
}

function assertExpectedTimestamps(actual: number[], expected: number[], label: string) {
  assert.equal(
    actual.length,
    expected.length,
    `${label}: expected ${expected.length} flags [${expected.join(', ')}], got ${actual.length} [${actual.join(', ')}]`
  );
  for (let i = 0; i < expected.length; i++) {
    assert.ok(
      Math.abs(actual[i] - expected[i]) <= 0.25,
      `${label}: expected flag near ${expected[i]}s, got ${actual[i]}s`
    );
  }
}

function printInspection(label: string, frames: SampledFrameInput[], targetSec: number) {
  const info = inspectTransitionBlocks(frames, targetSec);
  assert.ok(info, `Could not inspect ${label} at ${targetSec}s`);
  console.log(`\nBlock scores at t=${info.timestampSec.toFixed(2)}s (vs ${info.prevTimestampSec.toFixed(2)}s) — ${label}:`);
  console.log('  4x4 jumpScore (pre -> post):');
  for (let r = 0; r < 4; r++) {
    const vals = info.grid.slice(r * 4, r * 4 + 4).map((b) => b.jumpScore.toFixed(3));
    console.log(`    row ${r}: ${vals.join('  ')}`);
  }
  console.log('  Centre blocks persistence (pre->post, prevStep, nextStep, followFromPre, followFromPost):');
  for (const b of info.grid.filter((x) => x.row >= 1 && x.row <= 2 && x.col >= 1 && x.col <= 2)) {
    console.log(
      `    r${b.row}c${b.col}: jump=${b.jumpScore.toFixed(3)} prevStep=${b.prevStepScore.toFixed(3)} nextStep=${b.nextStepScore.toFixed(3)} fromPre=[${b.followFromPre.map((v) => v.toFixed(3)).join(', ')}] fromPost=[${b.followFromPost.map((v) => v.toFixed(3)).join(', ')}]`
    );
  }
}

// 1. edited_test (testsrc + red 200x160 box x=220,y=100 from 4.0s to 7.0s + full-frame cut at 8.5s)
const editedFrames = sampleFfmpeg(
  `ffmpeg -loglevel error -f lavfi -i "testsrc=size=640x360:rate=12:duration=8.5" -f lavfi -i "color=c=0x1e3a5f:s=640x360:r=12:d=2.5" -filter_complex "[0:v]drawbox=x=220:y=100:w=200:h=160:color=red:t=fill:enable='between(t,4.0,6.99)'[a];[a][1:v]concat=n=2:v=1:a=0,fps=4,scale=${W}:${H}" -f rawvideo -pix_fmt rgba -`
);
const editedRes = analyzeFrameSequence(editedFrames, STEP);
const editedTimes = editedRes.suddenChanges.map((c) => c.timestampSec);
printInspection('edited_test', editedFrames, 4.0);
console.log('  edited_test flags:', editedRes.suddenChanges.map((c) => `${c.timestampSec.toFixed(2)}s (${c.source}, ${c.changedArea})`));
assertExpectedTimestamps(editedTimes, [4.0, 7.0, 8.5], 'edited_test');

// 2. edited_test_moving_bg (animated testsrc2 + red box 4.0..7.0 + cut at 8.5s)
const editedMovingFrames = sampleFfmpeg(
  `ffmpeg -loglevel error -f lavfi -i "testsrc2=size=640x360:rate=12:duration=8.5" -f lavfi -i "color=c=0x1e3a5f:s=640x360:r=12:d=2.5" -filter_complex "[0:v]drawbox=x=220:y=100:w=200:h=160:color=red:t=fill:enable='between(t,4.0,6.99)'[a];[a][1:v]concat=n=2:v=1:a=0,fps=4,scale=${W}:${H}" -f rawvideo -pix_fmt rgba -`
);
const editedMovingRes = analyzeFrameSequence(editedMovingFrames, STEP);
console.log('\n  edited_test_moving_bg flags:', editedMovingRes.suddenChanges.map((c) => `${c.timestampSec.toFixed(2)}s (${c.source}, ${c.changedArea})`));
assertExpectedTimestamps(editedMovingRes.suddenChanges.map((c) => c.timestampSec), [4.0, 7.0, 8.5], 'edited_test_moving_bg');

// 3. normal_test (testsrc, no edits -> 0 flags)
const normalFrames = sampleFfmpeg(
  `ffmpeg -loglevel error -f lavfi -i "testsrc=size=640x360:rate=12:duration=${DUR}" -vf "fps=4,scale=${W}:${H}" -f rawvideo -pix_fmt rgba -`
);
const normalRes = analyzeFrameSequence(normalFrames, STEP);
console.log('\n  normal_test flags:', normalRes.suddenChanges.length);
assert.equal(normalRes.suddenChanges.length, 0, `normal_test expected 0 flags, got ${normalRes.suddenChanges.length}`);

// 4. normal_test_moving_bg (testsrc2, no edits -> 0 flags)
const normalMovingFrames = sampleFfmpeg(
  `ffmpeg -loglevel error -f lavfi -i "testsrc2=size=640x360:rate=12:duration=${DUR}" -vf "fps=4,scale=${W}:${H}" -f rawvideo -pix_fmt rgba -`
);
const normalMovingRes = analyzeFrameSequence(normalMovingFrames, STEP);
console.log('  normal_test_moving_bg flags:', normalMovingRes.suddenChanges.length);
assert.equal(normalMovingRes.suddenChanges.length, 0, `normal_test_moving_bg expected 0 flags, got ${normalMovingRes.suddenChanges.length}`);

// 5. Human hand movements -> 0 flags
const slowHand = analyzeFrameSequence(makeHandRaiseFrames(4, false), STEP);
const fastHand = analyzeFrameSequence(makeHandRaiseFrames(2, false), STEP);
const bothHands = analyzeFrameSequence(makeHandRaiseFrames(3, true), STEP);
const waveHand = analyzeFrameSequence(makeWaveFrames(), STEP);
console.log('  hand_raise_slow flags:', slowHand.suddenChanges.length);
console.log('  hand_raise_fast flags:', fastHand.suddenChanges.length);
console.log('  both_hands_raise flags:', bothHands.suddenChanges.length);
console.log('  hand_wave flags:', waveHand.suddenChanges.length);
assert.equal(slowHand.suddenChanges.length, 0, 'hand_raise_slow expected 0 flags');
assert.equal(fastHand.suddenChanges.length, 0, 'hand_raise_fast expected 0 flags');
assert.equal(bothHands.suddenChanges.length, 0, 'both_hands_raise expected 0 flags');
assert.equal(waveHand.suddenChanges.length, 0, 'hand_wave expected 0 flags');

console.log('\nPASS: All video change check assertions passed.');
