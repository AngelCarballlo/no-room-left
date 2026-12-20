import {HZ} from '../../../packages/sim/src/index.ts';

/** Only the server records accepted, meaningful commands. No wallet action comes from a client. */
export class MatchParticipation {
 private sessions=new Map<string,{buckets:number,lastBucket:number,lastTick:number}>();
 accepted(seatId:string,tick:number){
  const bucket=Math.floor(tick/(30*HZ));
  const previous=this.sessions.get(seatId);
  this.sessions.set(seatId,{buckets:Math.min(3,(previous?.buckets??0)+Number(previous?.lastBucket!==bucket)),
   lastBucket:bucket,lastTick:tick});
 }
 activeAtEnd(seatId:string,endTick:number,connectedHuman:boolean){
  if(!connectedHuman)return false;
  const activity=this.sessions.get(seatId);
  return !!activity&&activity.buckets>=3&&endTick-activity.lastTick<=90*HZ;
 }
}
