const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = __dirname;
const read = file => fs.readFileSync(path.join(root,file));
const artNames = ['arena','coal','mist','watch','captive','pier','clamp','lantern','evac','crossing','refuge','beacon','breakwater','crusher','trawl','spool','cabinet','lock','bank','cimbra','sonda','reunion','second-crate','drag-dock','buril','roldana','farero-bay'];
const files = ['index.html','style.css','combat.js','game.js',...artNames.map(name=>'art/'+name+'.svg')];
const art = Object.fromEntries(artNames.map(name=>[name,'data:image/svg+xml;base64,'+read('art/'+name+'.svg').toString('base64')]));
const js = name => read(name).toString().replaceAll('</script','<\\/script');
const offline = read('index.html').toString()
  .replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css').toString().replace(/art\/([a-z0-9-]+)\.svg/g,(file,name)=>art[name]||file)+'</style>')
  .replace('<script defer src="combat.js"></script><script defer src="game.js"></script>','')
  .replace('</body>','<script>globalThis.MAREA_ART='+JSON.stringify(art)+';\n'+js('combat.js')+'\n'+js('game.js')+'</script></body>');
const marker = {title:'Marea Ciega',files:Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(read(file)).digest('hex')]))};
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
fs.writeFileSync(path.join(root,'dist','marea-ciega.html'),offline);
fs.writeFileSync(path.join(root,'marea-release.json'),JSON.stringify(marker,null,2)+'\n');
console.log('Compiled standalone offline HTML ('+Buffer.byteLength(offline)+' bytes) and '+files.length+' source hashes.');
