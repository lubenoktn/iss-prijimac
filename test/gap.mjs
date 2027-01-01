// Výpadok signálu uprostred obrazu: šum aj zatvorený squelch (ticho), potom návrat
import {Receiver,Decimator,W,H} from '../docs/decoder.js'; import {encode,testImage,addNoise} from '../docs/encoder.js'; import fs from 'fs';
let seed=5;Math.random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const fsr=48000,src=testImage();
export function run(name,{vis=true,from,to,quiet,snr=12,cut=0}){
  let x=encode(src,fsr,{lead:3,tail:12,ppm:200,vis}); if(cut)x=x.slice(cut*fsr);
  x=addNoise(x,snr,fsr);
  for(let i=from*fsr|0;i<to*fsr&&i<x.length;i++)x[i]=quiet?0:(Math.random()-.5)*.9;
  const d=new Decimator(fsr),ev=[];let last=0,T=0,worst=0;const r=new Receiver(d.fs,m=>{if(m.type==='line'){last=m.lines;ev.push(`${(T/fsr).toFixed(0)}s:${m.lines}`)}else ev.push(`[${m.type}${m.how?' '+m.how:''}${m.lines?' '+m.lines:''} @${(T/fsr).toFixed(1)}]`);if(m.type==='done')run.img=m.rgba});
  for(let i=0;i<x.length;i+=4096){T=i;const t=performance.now();r.push(d.push(x.subarray(i,i+4096)));worst=Math.max(worst,performance.now()-t)}
  r.finish();const e=ev.filter((s,i)=>s[0]==='['||i%6===0);console.log(name.padEnd(26),e.join(' '),'najdlhsi krok',worst.toFixed(0)+'ms');
  if(run.img){const b=Buffer.alloc(W*H*3);for(let i=0;i<W*H;i++)for(let j=0;j<3;j++)b[i*3+j]=run.img[i*4+j];fs.writeFileSync('/tmp/gap_'+name.replace(/\W/g,'_')+'.ppm',Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`),b]))}run.img=null}
run('vis sum 12s',{from:8,to:20});run('vis ticho 12s',{from:8,to:20,quiet:true});
run('grid sum 12s',{vis:false,from:8,to:20});run('grid ticho 12s',{vis:false,from:8,to:20,quiet:true});
run('grid ticho 5s',{vis:false,from:10,to:15,quiet:true});run('pokazeny zaciatok',{from:0,to:3.95,quiet:true});
run('len par riadkov, ticho',{vis:false,from:5.5,to:16,quiet:true});
