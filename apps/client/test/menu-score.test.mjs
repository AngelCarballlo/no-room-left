import test from "node:test";
import assert from "node:assert/strict";
import {createMenuScore, menuScoreKey} from "../src/menu-score.ts";

function fixture(initial) {
  const local = new Map(initial ? [[menuScoreKey, JSON.stringify(initial)]] : []);
  let made=0, plays=0;
  let resolve;
  const track={
    paused:true,loop:false,volume:0, listeners:{},
    addEventListener(event,callback) {this.listeners[event]=callback;},
    play() {plays++;this.paused=false;return new Promise(done=>{resolve=done;});},
    pause() {this.paused=true;this.listeners.pause?.();},
  };
  const makeScore=()=>createMenuScore({
    source:"art/arena-theme.ogg",
    make:()=>{made++;return track;},
    store:()=>({getItem:key=>local.get(key)??null,setItem:(key,v)=>local.set(key,v)}),
  });
  return {makeScore,track,made:()=>made,plays:()=>plays,resolve:()=>resolve?.()};
}

test("no track or request until a permitted user gesture",async()=>{
  const f=fixture(), score=f.makeScore();
  assert.equal(f.made(),0);
  assert.equal(score.playing(),false);
  score.stop();
  assert.equal(f.made(),0);
  score.startFromGesture();
  f.resolve();
  await Promise.resolve();
  assert.equal(score.playing(),true);
  assert.equal(f.track.loop,true);
  assert.equal(f.track.volume,.16);
  score.stop();
  assert.equal(score.playing(),false);
});

test("lobby gain and explicit pause persist without affecting gameplay audio",()=>{
  const f=fixture(), score=f.makeScore();
  score.toggle();score.setGain(.23);
  assert.equal(f.track.volume,.23);
  score.toggle(); // explicit user pause
  const fresh=f.makeScore();
  assert.equal(fresh.gain(),.23);
  fresh.startFromGesture();
  assert.equal(f.plays(),1);
  fresh.toggle();
  assert.equal(f.plays(),2);
  assert.equal(f.track.volume,.23);
});

test("entering a different screen prevents a late playing promise from leaking music",async()=>{
  const f=fixture(), score=f.makeScore();
  score.startFromGesture();
  score.stop();
  f.track.paused=false;
  f.resolve();
  await Promise.resolve();
  assert.equal(f.track.paused,true);
  assert.equal(score.playing(),false);
});

test("zero produces silence; explicitly pressing music restores an audible default",()=>{
  const f=fixture(), score=f.makeScore();
  score.toggle();score.setGain(0);
  assert.equal(f.track.volume,0);
  assert.equal(score.playing(),false);
  score.toggle();
  assert.equal(f.track.volume,.16);
  assert.equal(score.playing(),true);
});

test("raising the slider from zero resumes only the track still wanted on this screen",()=>{
  const f=fixture(), score=f.makeScore();
  score.toggle();
  score.setGain(0);assert.equal(score.playing(),false);
  score.setGain(.23);assert.equal(score.playing(),true);
  assert.equal(f.track.volume,.23);
  score.toggle();score.setGain(.42);
  assert.equal(score.playing(),false);
  score.toggle();
  score.stop();score.setGain(.25);
  assert.equal(score.playing(),false);
});

test("a saved zero still waits for a new intentional nonzero slider value",()=>{
  const f=fixture({enabled:true,gain:0}), score=f.makeScore();
  score.startFromGesture();
  assert.equal(f.made(),0);
  score.setGain(.23);
  assert.equal(score.playing(),true);
  assert.equal(f.track.volume,.23);
});
