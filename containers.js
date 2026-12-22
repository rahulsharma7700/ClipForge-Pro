/* Real Matroska and AVI containers, with no runtime dependency. */
const ClipForgeContainers=(()=>{
 const str=s=>Uint8Array.from(s,c=>c.charCodeAt(0)), u32=n=>{let b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n,true);return b}, cat=(...a)=>{let r=new Uint8Array(a.reduce((n,x)=>n+x.length,0)),o=0;for(let x of a){r.set(x,o);o+=x.length}return r};
 function vint(a,p,id=false){let first=a[p], n=1, mask=128;if(!first)throw Error('Invalid EBML header');while(!(first&mask)&&n<8){n++;mask>>=1}let v=id?first:first&(mask-1);for(let i=1;i<n;i++)v=v*256+a[p+i];return{v,n}}
 function size(n){for(let l=1;l<=6;l++){if(n<2**(7*l)-1){let b=new Uint8Array(l);for(let j=l-1;j>=0;j--){b[j]=n%256;n=Math.floor(n/256)}b[0]|=1<<(8-l);return b}}throw Error('EBML element too large')}
 async function matroska(blob){let a=new Uint8Array(await blob.slice(0,4096).arrayBuffer());let id=vint(a,0,true),s=vint(a,id.n);if(id.v!==0x1a45dfa3)throw Error('Not an EBML stream');let start=id.n+s.n,end=start+s.v;if(end>a.length)throw Error('Invalid header');let parts=[],found=false;for(let p=start;p<end;){let x=vint(a,p,true),z=vint(a,p+x.n),q=p+x.n+z.n+z.v;if(q>end)throw Error('Invalid EBML field');if(x.v===0x4282){let t=str('matroska');parts.push(cat(a.slice(p,p+x.n),size(t.length),t));found=true}else parts.push(a.slice(p,q));p=q}if(!found)throw Error('Missing container type');let body=cat(...parts);return new Blob([a.slice(0,id.n),size(body.length),body,blob.slice(end)],{type:'video/x-matroska'})}
 // MediaRecorder commonly omits the Info Duration. For streaming segments
 // whose Info is first (no SeekHead to invalidate), insert a correct duration.
 async function webmDuration(blob,seconds){try{let a=new Uint8Array(await blob.slice(0,8192).arrayBuffer()),id=vint(a,0,true),h=vint(a,id.n),p=id.n+h.n+h.v,sid=vint(a,p,true),ss=vint(a,p+sid.n);if(sid.v!==0x18538067||ss.v<blob.size)return blob;p+=sid.n+ss.n;let inf=vint(a,p,true),iz=vint(a,p+inf.n),q=p+inf.n+iz.n,end=q+iz.v;if(inf.v!==0x1549a966||end>a.length)return blob;let scale=1000000;for(let i=q;i<end;){let f=vint(a,i,true),z=vint(a,i+f.n),k=i+f.n+z.n;if(f.v===0x4489)return blob;if(f.v===0x2ad7b1){scale=0;for(let j=k;j<k+z.v;j++)scale=scale*256+a[j]}i=k+z.v}let f=new Uint8Array(8);new DataView(f.buffer).setFloat64(0,seconds*1e9/scale,false);let body=cat(a.slice(q,end),Uint8Array.of(0x44,0x89,0x88),f);return new Blob([a.slice(0,p+inf.n),size(body.length),body,blob.slice(end)],{type:blob.type})}catch{return blob}}
 const chunk=(id,body)=>cat(str(id),u32(body.length),body,...(body.length%2?[new Uint8Array(1)]:[]));
 const list=(id,...body)=>chunk('LIST',cat(str(id),...body));
 function field(n,writer){let a=new Uint8Array(n),d=new DataView(a.buffer);writer({u16:(p,v)=>d.setUint16(p,v,true),i16:(p,v)=>d.setInt16(p,v,true),u32:(p,v)=>d.setUint32(p,v,true),four:(p,s)=>a.set(str(s),p)});return a}
 // AVI 1.0 Motion JPEG frames + optional interleaved 16-bit mono PCM.
 function avi(frames,w,h,fps,pcm=null,sr=16000){let n=frames.length;if(!n)throw Error('No AVI frames');let max=Math.max(...frames.map(f=>f.size)),audio=!!pcm,bytes=audio?pcm.byteLength:0;
 const avih=field(56,d=>{d.u32(0,Math.round(1e6/fps));d.u32(4,max*fps+sr*2);d.u32(12,0x110);d.u32(16,n);d.u32(24,audio?2:1);d.u32(28,max);d.u32(32,w);d.u32(36,h)});
 const vh=field(56,d=>{d.four(0,'vids');d.four(4,'MJPG');d.u32(20,1);d.u32(24,fps);d.u32(32,n);d.u32(36,max);d.u32(40,0xffffffff);d.i16(52,w);d.i16(54,h)});
 const vf=field(40,d=>{d.u32(0,40);d.u32(4,w);d.u32(8,h);d.u16(12,1);d.u16(14,24);d.four(16,'MJPG');d.u32(20,w*h*3)});
 let streams=[list('strl',chunk('strh',vh),chunk('strf',vf))];if(audio){let ah=field(56,d=>{d.four(0,'auds');d.u32(20,2);d.u32(24,sr*2);d.u32(32,bytes/2);d.u32(36,Math.ceil(sr/fps)*2);d.u32(40,0xffffffff);d.u32(44,2)}),af=field(16,d=>{d.u16(0,1);d.u16(2,1);d.u32(4,sr);d.u32(8,sr*2);d.u16(12,2);d.u16(14,16)});streams.push(list('strl',chunk('strh',ah),chunk('strf',af)))}
 let hd=list('hdrl',chunk('avih',avih),...streams),parts=[],idx=[],off=4;
 function media(id,data,key){let len=data instanceof Blob?data.size:data.byteLength;let pad=len%2;parts.push(str(id),u32(len),data);if(pad)parts.push(new Uint8Array(1));idx.push(field(16,d=>{d.four(0,id);d.u32(4,key?16:0);d.u32(8,off);d.u32(12,len)}));off+=8+len+pad}
 for(let i=0;i<n;i++){media('00dc',frames[i],true);if(audio){let a=Math.min(bytes,Math.round(i*sr/fps)*2),b=Math.min(bytes,Math.round((i+1)*sr/fps)*2);if(b>a)media('01wb',new Uint8Array(pcm.buffer,pcm.byteOffset+a,b-a),true)}}
 let ix=chunk('idx1',cat(...idx)),total=4+hd.length+8+off+ix.length;if(total>0xffffffff)throw Error('AVI exceeds 4 GB');return new Blob([str('RIFF'),u32(total),str('AVI '),hd,str('LIST'),u32(off),str('movi'),...parts,ix],{type:'video/x-msvideo'})
 }
 return {matroska,avi,webmDuration}
})();
if(typeof module!=='undefined')module.exports=ClipForgeContainers;
