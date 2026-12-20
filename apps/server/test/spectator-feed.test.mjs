import test from 'node:test';
import assert from 'node:assert/strict';
import {SpectatorFeed,watchGrant,revokeEndedSpectator} from '../src/spectator.ts';

test('views by invitation, hold every frame for 45 seconds and withhold private fields',()=>{
 let time=0;
 const feed=new SpectatorFeed('2v2',0,()=>time);
 assert.equal(feed.view('view'),null);
 assert.equal(feed.invite('host','view'),true);
 assert.equal(feed.view('view').phase,'waiting');
 const frame={mode:'2v2',tick:10,winner:null,units:[{
  id:'visible',kind:'hero',team:0,hero:'roller',x:1,z:2,hp:3,maxHp:5,gold:100,items:['blade'],cooldowns:{Q:1},mana:50,
 }],effects:[{id:1,actor:'not-visible',type:'flash',x:1,z:2,until:10}]};
 feed.capture(()=>frame);
 time=1000;
 feed.capture(()=>({...frame,tick:20,winner:0}),true);
 time=44999;assert.equal(feed.view('view').phase,'waiting');
 time=45000;
 const eligible=feed.view('view');assert.equal(eligible.phase,'playing');assert.equal(eligible.snapshot.tick,10);
 assert.deepEqual(eligible.snapshot.units,[{id:'view-hero-1',kind:'hero',team:0,hero:'roller',x:1,z:2,hp:3,maxHp:5}]);
 assert.equal(eligible.snapshot.effects[0].actor,undefined);
 time=46000;
 const terminal=feed.view('view');assert.equal(terminal.phase,'ended');assert.equal(terminal.snapshot.winner,0);
 feed.revoke('view');assert.equal(feed.view('view'),null);
});


test('a late invitation cannot read older frames; revoking clears its invitation',()=>{
 let time=0;
 const feed=new SpectatorFeed('3v3',1,()=>time);
 feed.invite('host','first');
 feed.capture(()=>({mode:'3v3',tick:1,winner:null,units:[],effects:[]}));
 time=1000;
 feed.invite('host','late');
 feed.capture(()=>({mode:'3v3',tick:2,winner:null,units:[],effects:[]}));
 time=45000;
 assert.equal(feed.view('first').snapshot.tick,1);
 assert.equal(feed.view('late').phase,'waiting');
 time=46000;
 assert.equal(feed.view('late').snapshot.tick,2);
 feed.clear();
 assert.equal(feed.view('first'),null);
 assert.equal(feed.view('late'),null);
});


test('disposing a completed room keeps only its already-filtered final briefly',()=>{
 let time=0;
 const feed=new SpectatorFeed('2v2',0,()=>time);
 feed.invite('host','first');feed.invite('host','second');
 const first=feed.meta('first'),second=feed.meta('second');
 const frame={mode:'2v2',tick:1,winner:null,units:[],effects:[]};
 feed.capture(()=>frame);
 time=1000;feed.capture(()=>({...frame,tick:20,winner:0}),true);
 feed.retire('ABCDEFGH','host');
 time=45000;assert.equal(feed.view('first').phase,'waiting');
 assert.equal(revokeEndedSpectator('ABCDEFGH','stranger','first'),false);
 time=46000;assert.equal(feed.view('first').snapshot.winner,0);
 assert.equal(revokeEndedSpectator('ABCDEFGH','host','second'),true);
 assert.equal(watchGrant(second.code,'second'),null);
 time=76000;assert.equal(watchGrant(first.code,'first'),null);
});
