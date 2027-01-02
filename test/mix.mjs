import {prepare,align,mix,recognize} from '../docs/mix.js';import {Receiver,Decimator,W,H} from '../docs/decoder.js';import {encode,testImage,addNoise} from '../docs/encoder.js';import fs from 'fs';
let seed=3;Math.random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const area=[18,10,258,180],fsr=48000;
const load=f=>{const b=fs.readFileSync(f);return new Uint8ClampedArray(b.buffer.slice(b.byteOffset,b.byteOffset+W*H*4))};
const psnr=(a,s)=>{let e=0;for(let i=0;i<W*H*4;i++)if(i%4<3)e+=(a[i]-s[i])**2;return 10*Math.log10(65025/(e/(W*H*3)))};
function rx(src,{snr,vis=true,gap,cut=0}){let x=encode(src,fsr,{lead:2,tail:2,vis});x=addNoise(x,snr,fsr);if(gap)for(let i=gap[0]*fsr|0;i<gap[1]*fsr;i++)x[i]=gap[2]?0:(Math.random()-.5);if(cut)x=x.slice(cut*fsr);const d=new Decimator(fsr);let o;const r=new Receiver(d.fs,m=>{if(m.type==='done')o=m});for(let i=0;i<x.length;i+=4096)r.push(d.push(x.subarray(i,i+4096)));r.finish();return o}
const dump=(n,a)=>fs.writeFileSync(n,Buffer.from(a.buffer));
const A=process.argv[2]?load(process.argv[2]):testImage(),B=process.argv[3]?load(process.argv[3]):null;
const c=[rx(A,{snr:6}),rx(A,{snr:4,gap:[8,18]}),rx(A,{snr:3,gap:[20,28,1]}),rx(A,{snr:6,vis:false,cut:12})];
const p=c.map(m=>prepare(m.rgba,m.lines));c.forEach((m,i)=>console.log('kopia',i,m.how,m.lines,'psnr',psnr(m.rgba,A).toFixed(1),'zhoda s 0:',JSON.stringify(align(p[0],p[i],area),(k,v)=>typeof v==='number'?+v.toFixed(2):v)));
for(const s of [[0,1],[0,1,2],[0,1,2,3]]){const t=Date.now(),m=mix(s.map(i=>p[i]));console.log('zlozene',s.join(),m?`psnr ${psnr(m.rgba,A).toFixed(1)} pouzite ${m.used} ${Date.now()-t}ms`:'nezhoda');if(m&&s.length===4)dump('/tmp/mix.rgba',m.rgba)}
c.forEach((m,i)=>dump(`/tmp/mx${i}.rgba`,m.rgba));
if(B){const b=[rx(B,{snr:5}),rx(B,{snr:0}),rx(B,{snr:5,vis:false,cut:10})].map(m=>prepare(m.rgba,m.lines)),pa=prepare(A),pb=prepare(B),K=[{no:2,p:pa},{no:3,p:pb}];
 console.log('rozne obrazky: cely',align(pa,pb,area).c.toFixed(2),'foto',align(pa,pb,area).area.toFixed(2));
 console.log('rozpoznane (cakam 2 2 2 2):',p.map(x=>recognize(x,K,area)).join(' '),'(cakam 3 3 3):',b.map(x=>recognize(x,K,area)).join(' '),'neznamy pri albume len s 3 (cakam 0):',recognize(p[0],[{no:3,p:pb}],area),recognize(p[1],[{no:3,p:pb}],area),'skusobny (0):',recognize(prepare(testImage()),K,area));
 console.log('mix roznych (cakam nezhodu):',mix([pa,pb])?'CHYBA':'ok')}
