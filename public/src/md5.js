// MD5 is used only for compatibility with the MessageBank.json checksum field.
const shifts=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
const constants=Uint32Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296));
export async function md5Blob(blob,{signal}={}){
 let a=0x67452301,b=0xefcdab89,c=0x98badcfe,d=0x10325476;
 function blocks(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let offset=0;offset<bytes.length;offset+=64){
   let A=a,B=b,C=c,D=d;
   for(let i=0;i<64;i++){
    let f,g;
    if(i<16){f=(B&C)|(~B&D);g=i;}else if(i<32){f=(D&B)|(~D&C);g=(5*i+1)%16;}
    else if(i<48){f=B^C^D;g=(3*i+5)%16;}else{f=C^(B|~D);g=(7*i)%16;}
    const n=(A+f+constants[i]+view.getUint32(offset+g*4,true))|0,s=shifts[(i>>4)*4+i%4];
    A=D;D=C;C=B;B=(B+((n<<s)|(n>>>(32-s))))|0;
   }
   a=(a+A)|0;b=(b+B)|0;c=(c+C)|0;d=(d+D)|0;
  }
 }
 const chunk=1024*1024,whole=blob.size-(blob.size%64);
 for(let offset=0;offset<whole;offset+=chunk){if(signal?.aborted)throw Error("Export cancelled.");blocks(new Uint8Array(await blob.slice(offset,Math.min(whole,offset+chunk)).arrayBuffer()));}
 const tail=new Uint8Array(await blob.slice(whole).arrayBuffer()),end=new Uint8Array(tail.length<56?64:128);end.set(tail);end[tail.length]=128;
 const bits=BigInt(blob.size)*8n,v=new DataView(end.buffer);v.setUint32(end.length-8,Number(bits&0xffffffffn),true);v.setUint32(end.length-4,Number(bits>>32n),true);blocks(end);
 const result=new DataView(new ArrayBuffer(16));[a,b,c,d].forEach((n,i)=>result.setUint32(i*4,n,true));return Array.from(new Uint8Array(result.buffer),n=>n.toString(16).padStart(2,"0")).join("");
}
