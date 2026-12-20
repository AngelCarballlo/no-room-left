import { Client } from 'colyseus.js';
const client = new Client(process.env.ARENA_URL);
let room;
function listen(r) {
  room = r;
  for (const type of ['lobby','snapshot','notice','ping','chat'])
    room.onMessage(type, (data)=>process.send({type,data}));
  room.onLeave((code)=>process.send({type:'left',data:code}));
  process.send({type:'seat',data:{code:room.roomId,id:room.sessionId,token:room.reconnectionToken}});
  room.send('sync');
}
process.on('message', async ({op,data})=>{
 try {
  if(op==='create') listen(await client.create('arena',data));
  else if(op==='queue') listen(await client.joinOrCreate('queue',data));
  else if(op==='join') listen(await client.joinById(data.code,data));
  else if(op==='reconnect') listen(await client.reconnect(data));
  else if(op==='drop') room.connection.close(4001);
  else if(op==='bye') {if(room) await room.leave();process.exit(0);}
  else room.send(op,data);
 } catch(e){process.send({type:'peer-error',data:String(e)});}
});
