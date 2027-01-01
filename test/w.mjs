import {encode,testImage,addNoise} from '../docs/encoder.js';import fs from 'fs';
const r=48000,x=addNoise(encode(testImage(),r,{lead:6,tail:25}),9,r),b=Buffer.alloc(44+x.length*2);
b.write('RIFF',0);b.writeUInt32LE(36+x.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(r,24);b.writeUInt32LE(r*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(x.length*2,40);
x.forEach((v,i)=>b.writeInt16LE(Math.max(-1,Math.min(1,v))*32767|0,44+i*2));fs.writeFileSync('/tmp/mic.wav',b);
