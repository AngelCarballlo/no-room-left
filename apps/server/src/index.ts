import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Arena, QueueArena } from './arena.ts';
const app=express();app.disable('x-powered-by');
app.get('/healthz',(_req,res)=>res.json({ok:true,protocol:1}));
app.use(express.static(fileURLToPath(new URL('../../client/dist/',import.meta.url))));
const http=createServer(app);
const server=new Server({greet:false,transport:new WebSocketTransport({server:http,maxPayload:16*1024})});
server.define('arena',Arena);
server.define('queue',QueueArena).filterBy(['mode']);
const port=Number(process.env.PORT??2567);
await server.listen(port,process.env.HOST??'0.0.0.0');
const addr=http.address();if(addr && typeof addr==='object'){
 console.log('Arena listening on port',addr.port);process.send?.({port:addr.port});
}
