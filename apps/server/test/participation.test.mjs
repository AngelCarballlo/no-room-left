import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MatchParticipation} from '../src/participation.ts';

test('cosmetic rewards require distinct periods of real play and a human still connected at finish',()=>{
  const game=new MatchParticipation();
  for(let i=1;i<=80;i++)game.accepted('seat',i);
  assert.equal(game.activeAtEnd('seat',200,true),false);
  game.accepted('seat',900);
  game.accepted('seat',1500);
  assert.equal(game.activeAtEnd('seat',2200,true),true);
  assert.equal(game.activeAtEnd('seat',2200,false),false);
  assert.equal(game.activeAtEnd('seat',3400,true),false);
  assert.equal(game.activeAtEnd('unrelated',2200,true),false);
});
