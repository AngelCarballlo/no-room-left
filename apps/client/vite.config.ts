import {defineConfig} from 'vite';
// 0.16.22 tries Node's options-object overload on every browser socket first.
// WebKit reports that invalid subprotocol even when the SDK catches the throw.
// Select the SDK's own browser call at build time, never touch global WebSocket.
const browserSockets={name:'colyseus-native-browser-socket',transform(code:string,id:string){
  if(!/\/colyseus\.js\/build\/(?:cjs|esm)\/transport\/WebSocketTransport\.(?:mjs|js)$/.test(id))return;
  const nodeForm='new WebSocket(url, { headers, protocols: this.protocols })';
  if(!code.includes(nodeForm))throw Error('Colyseus SDK changed: recheck its browser transport and remove this adapter if fixed');
  return {code:code.replace(nodeForm,'new WebSocket(url, this.protocols)'),map:null};
}};
export default defineConfig({base:'./',plugins:[{...browserSockets,enforce:'pre'}],optimizeDeps:{rolldownOptions:{plugins:[browserSockets]}},server:{proxy:{
  '/matchmake': 'http://127.0.0.1:2567', '/api':'http://127.0.0.1:2567', '/healthz':'http://127.0.0.1:2567',
  '^/[^/]+/[^/?]+\\?sessionId=':{target:'ws://127.0.0.1:2567',ws:true}
}}});
