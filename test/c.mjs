import {Cycle} from '../docs/cycle.js';import {SATS} from '../docs/orbit.js';
const ok=(n,c)=>console.log(c?'OK ':'CHYBA',n);
let c=new Cycle(SATS.iss);ok('bez obrazka nic',c.next(1e6)===null);
c.seen(1e6,true);ok('157 s',Math.round(c.next(1e6+37e3).left)===120);ok('prave teraz',c.next(1e6+158e3).due);
let n=c.next(1e6+175e3);ok('neprisiel, dalsi',n.missed===1&&Math.round(n.left)===139);
c.seen(1e6+2*159.5e3,true);ok('naucil sa 159,5 cez jeden vynechany',Math.abs(c.P-159.5)<.01);
c.seen(1e6+2*159.5e3+80e3,true);ok('nezmyselny odstup neuci',Math.abs(c.P-159.5)<.01);
c=new Cycle(SATS.umka);c.seen(0+1,true);ok('UmKA caka dlhsie okno',c.next(200e3).due&&c.next(200e3).missed===0);c.seen(206e3,true);ok('UmKA 206',Math.abs(c.P-206)<.01);
ok('po 15 min nic',c.next(206e3+16*60e3)===null);
