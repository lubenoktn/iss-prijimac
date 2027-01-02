import {Orbit,SATS,channels,parseTLE,facing,rose} from '../docs/orbit.js';
const SEED=SATS.iss.seed,CHANNELS=channels(SATS.iss);
for(const k in SATS)console.log('tle',k,!!parseTLE(SATS[k].seed.join('\n'),SATS[k].norad));
const o=new Orbit(SEED,{lat:48.894,lon:18.04,alt:210});
console.log(o.at(Date.UTC(2027,0,1,17,19,56)),'cakam lat -32.84 lon 5.74 alt 429 az 190.4 el -39.1 d 8655');
const f=t=>new Date(t).toLocaleString('sk',{timeZone:'Europe/Bratislava'});
const ps=o.passes(Date.UTC(2027,0,1,17,20),11,10,10);
for(const p of ps)if(p.start<Date.UTC(2027,0,3)||p.eye)console.log(f(p.start),'max',p.max.toFixed(1),((p.end-p.start)/60000).toFixed(1)+'m',rose(p.track[0].az),p.track[0].az.toFixed(1),rose(p.track[60].az),p.track[60].az.toFixed(1),p.eye?'OKOM':'',CHANNELS[p.first],p.switches.map(s=>((s.ms-p.start)/1000|0)+'s>'+CHANNELS[s.ch]).join(' '));
// Telefón otočený na východ (alfa 270) naležato, šikmo, kolmo aj zaklonený: vždy 90°
for(const b of [0,30,60,85,90,95,120,150])for(const g of [-15,0,15]){const v=facing(270,b,g);console.log('naklon',b,g,'smer',((Math.atan2(v[0],v[1])*180/Math.PI+360)%360).toFixed(0),'dlzka',Math.hypot(...v).toFixed(2))}

// Kolmo sa alfa a gama rozkmitajú proti sebe, skutočný smer (270) sa však nemení
for(const d of [-60,-20,0,20,60]){const v=facing(270+d,90,-d);console.log('kmit',d,((Math.atan2(v[0],v[1])*180/Math.PI+360)%360).toFixed(0))}
