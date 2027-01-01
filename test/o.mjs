import {Orbit,SEED,parseTLE,aim,rose,CHANNELS} from '../docs/orbit.js';
console.log('tle',!!parseTLE(SEED.join('\n')));
const o=new Orbit(SEED,{lat:48.894,lon:18.04,alt:210});
console.log(o.at(Date.UTC(2027,0,1,17,19,56)),'cakam lat -32.84 lon 5.74 alt 429 az 190.4 el -39.1 d 8655');
const f=t=>new Date(t).toLocaleString('sk',{timeZone:'Europe/Bratislava'});
const ps=o.passes(Date.UTC(2027,0,1,17,20),11,10,10);
for(const p of ps)if(p.start<Date.UTC(2027,0,3)||p.eye)console.log(f(p.start),'max',p.max.toFixed(1),((p.end-p.start)/60000).toFixed(1)+'m',rose(p.track[0].az),p.track[0].az.toFixed(1),rose(p.track[60].az),p.track[60].az.toFixed(1),p.eye?'OKOM':'',CHANNELS[p.first],p.switches.map(s=>((s.ms-p.start)/1000|0)+'s>'+CHANNELS[s.ch]).join(' '));
console.log(aim(0,0),aim(270,0),aim(0,45));
