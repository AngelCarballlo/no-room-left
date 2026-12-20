import {SpectatorFeed} from '../../src/spectator.ts';
// Only a test subprocess preloads this; the real server always uses elapsed monotonic time.
const now=performance.now();
SpectatorFeed.prototype.clockNow=function(){return (performance.now()-now)*40};
