import {Receiver,Decimator,W,H} from '../docs/decoder.js'; import {encode,testImage,addNoise} from '../docs/encoder.js'; import fs from 'fs';
const src=testImage();
const psnr=(a,n=H)=>{let e=0;for(let i=0;i<W*n*4;i++)if(i%4<3)e+=(a[i]-src[i])**2;return 10*Math.log10(65025/(e/(W*n*3)))};
const ppm=(n,a)=>{const b=Buffer.alloc(W*H*3);for(let i=0;i<W*H;i++)for(let j=0;j<3;j++)b[i*3+j]=a[i*4+j];fs.writeFileSync(n,Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`),b]))};
ppm('/tmp/src.ppm',src);
function run(name,x,rate,opt={}){const t=Date.now(),d=new Decimator(rate),out=[];const r=new Receiver(d.fs,m=>{if(m.type!='line')out.push(m)},opt);
 for(let i=0;i<x.length;i+=4096)r.push(d.push(x.subarray(i,i+4096)));r.finish();
 const done=out.filter(m=>m.type=='done');console.log(name.padEnd(24),(Date.now()-t)+'ms',done.length?done.map(m=>`${m.how} t0=${m.t0.toFixed(4)} ppm=${((m.T/.15-1)*1e6).toFixed(0)} lines=${m.lines} q=${m.q.toFixed(2)} par=${m.parity} psnr=${psnr(m.rgba,Math.min(m.lines,H)).toFixed(1)}`).join(' | '):'ŽIADNY');
 if(done[0])ppm('/tmp/'+name.replace(/\W/g,'_')+'.ppm',done[0].rgba);return done}
for(const rate of [48000,44100]){run('clean'+rate,encode(src,rate),rate)}
for(const s of [20,10,5,0,-3,-6]){const x=addNoise(encode(src,48000,{ppm:180,lead:3}),s,48000);run('snr'+s,x,48000,{smooth:s<10?2:1})}
const full=encode(src,48000,{ppm:-250});
run('late', addNoise(full.subarray(48000*12),10,48000),48000);
run('late0', addNoise(full.subarray(48000*12),0,48000),48000);
{let fa=0;for(let k=0;k<5;k++)fa+=run('noise only 120s',addNoise(new Float32Array(48000*120),0,48000),48000).length;console.log('false',fa)}
{const g=encode(src,48000,{lead:5,tail:5}),x=new Float32Array(g.length*2);x.set(g);x.set(g,g.length);run('two',addNoise(x,8,48000),48000)}
{const x=addNoise(full,12,48000);for(let i=48000*15;i<48000*20;i++)x[i]=(Math.random()-.5);run('fade5s',x,48000)}
