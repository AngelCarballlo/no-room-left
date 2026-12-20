/*
 * Preloaded only by the local integration test; there is no production
 * environment switch or network command for this. Deliver five ordinary 20 Hz
 * steps per interval in the first match; all game rules and win hooks still run.
 */
import {Arena} from '../../src/arena.ts';

const schedule = Arena.prototype.setSimulationInterval;
let firstRoom;
Arena.prototype.setSimulationInterval = function (callback, interval) {
  if (callback && !firstRoom) firstRoom = this;
  if (callback && this === firstRoom) {
    return schedule.call(this, () => callback(250), 2);
  }
  return schedule.call(this, callback, interval);
};
