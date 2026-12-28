'use strict';

function decodeWaveform(encoded) {
  const bytes=atob(encoded);
  const samples=new Float32Array(bytes.length/2);
  for(let i=0;i<samples.length;i++) {
    const value=bytes.charCodeAt(i*2) | bytes.charCodeAt(i*2+1)<<8;
    samples[i]=(value<<16>>16)/32768;
  }
  return samples;
}

// Window the last 2048 samples and group FFT peaks into logarithmic bands.
// Reuse the transform buffers and coefficients across frames.
const frequencyBands=(()=>{
  const size=2048, real=new Float32Array(size), imaginary=new Float32Array(size);
  const window=Float32Array.from(real,(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
  const cosine=Float32Array.from(real,(_,i)=>Math.cos(2*Math.PI*i/size));
  const sine=Float32Array.from(real,(_,i)=>-Math.sin(2*Math.PI*i/size));
  const edges=Array.from({length:49},(_,i)=>Math.round(2*400**(i/48)));
  return samples=>{
    imaginary.fill(0);
    for(let i=0,j=0;i<size;i++) {
      real[j]=samples[i]*window[i];
      let bit=size>>1;
      while(j & bit) {j^=bit;bit>>=1;}
      j^=bit;
    }
    for(let span=2;span<=size;span*=2) {
      const half=span/2;
      for(let start=0;start<size;start+=span) {
        for(let i=0;i<half;i++) {
          const a=start+i,b=a+half,k=i*size/span;
          const x=cosine[k]*real[b]-sine[k]*imaginary[b];
          const y=sine[k]*real[b]+cosine[k]*imaginary[b];
          real[b]=real[a]-x;imaginary[b]=imaginary[a]-y;
          real[a]+=x;imaginary[a]+=y;
        }
      }
    }
    const bands=new Float32Array(edges.length-1);
    for(let i=0;i<bands.length;i++) {
      let peak=0;
      for(let j=edges[i];j<=edges[i+1];j++)
        peak=Math.max(peak,real[j]**2+imaginary[j]**2);
      // Map -74 dB to silence and 0 dB to full height, including quiet output devices.
      const amplitude=Math.sqrt(peak)*4/size;
      bands[i]=Math.min(1,Math.max(0,Math.log10(amplitude/.0002)/Math.log10(5000)));
    }
    return bands;
  };
})();

// Shared coordinates for the preset thumbnails and the live canvas.
function drawAuroraField(ctx,w,h,key,t,e,density,thumb,audio) {
  if(['hole','liquid','bolt','waves','spiral','rain'].includes(key))return false;
  const {sin,cos,PI,abs,pow}=Math, tau=PI*2, s=Math.min(w,h), k=Math.max(.35,s/640);
  const count=Math.round((thumb?125:850)*(.2+density/100));
  const hue=(n,a=1,l=65)=>'hsla('+n+',95%,'+l+'%,'+a+')';
  const gradient=ctx.createLinearGradient(0,0,w,0);
  gradient.addColorStop(0,'#b146ff');gradient.addColorStop(.48,'#906aff');gradient.addColorStop(1,'#00cbff');
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  ctx.lineCap='round';
  function line(x,y,u,v,color,width=1) {
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width*k;
    ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  function glow(x,y,r,color) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function circle(x,y,r,color,width) {
    ctx.beginPath();ctx.arc(x,y,r,0,tau);
    if(width){ctx.lineWidth=k*width;ctx.strokeStyle=color;ctx.stroke();}
    else {ctx.fillStyle=color;ctx.fill();}
  }
  const bands=audio?.bands;
  const amplitude=u=>{
    if(!audio) return .07+(.24+.58*e)*(.5+.5*sin(11*u+t*2))*(.6+.4*cos(u*46-t*4));
    if(!bands) return 0;
    const index=u*(bands.length-1), left=Math.floor(index);
    return bands[left]+(bands[Math.ceil(index)]-bands[left])*(index-left);
  };
  switch(key) {
    case 'particle': {
      const rows=thumb?24:Math.round(24+density*.62),cols=thumb?96:Math.min(340,Math.round(w/3));
      ctx.fillStyle=gradient;
      for(let j=0;j<rows;j++){
        const v=j/rows, phase=v*tau, light=pow(.5+.5*sin(phase*3+t),5);
        ctx.globalAlpha=.26+.65*light;
        const d=(1+light*1.5+e)*k;
        for(let i=0;i<cols;i++){
          const u=(i+.32*sin(phase))/cols;
          const y=.5+.105*sin(10*u+t*.9+phase)+(.085+e*.085)*cos(17*u-phase*.6-t)+.10*sin(5*u+phase*.42+t*.5)
            + (bands ? .16*amplitude(i/cols)*cos(phase) : 0);
          ctx.fillRect(u*w,h*y,d,d);
        }
      }
      break;
    }
    case 'aurora': {
      for(let layer=0;layer<3;layer++){
        for(let i=0;i<260;i++){
          const u=i/260, y=h*(.62+(.13+.09*e)*sin(6*u+t*.45+layer)+.07*sin(13*u+t*.9+layer));
          const a=.55+.35*cos(25*u+t+layer)+.1*sin(151*u+t);
          const g=ctx.createLinearGradient(0,y-h*.52,0,y);
          g.addColorStop(0,'transparent');g.addColorStop(.78,hue(195+layer*24,.12*a));
          g.addColorStop(.96,hue(148+layer*10,.54*a));g.addColorStop(1,'transparent');
          ctx.fillStyle=g;ctx.fillRect(u*w,y-h*.52,w/260+1,h*.52);
        }
      }
      break;
    }
    case 'spectrum':case 'edge': {
      const n=36+Math.round(density*.55);
      const behindLyrics=!thumb && active && lyricsMode;
      const baseline=behindLyrics ? .5 : .72;
      const height=behindLyrics ? .52 : .78;
      for(let side=0;side<(key==='edge'?4:1);side++){
        ctx.save();
        const length=side%2?h:w;
        ctx.translate([0,w,w,0][side],[0,0,h,h][side]);ctx.rotate(side*PI/2);
        for(let i=0;i<n;i++){
          const u=i/n, a=audio ? .006+.88*amplitude(u) : amplitude(u+side)*(.65+.35*sin(i*73+t*3));
          ctx.fillStyle=hue(key==='edge'?220+65*u:310-305*u);
          const bar=length/n*.74;
          if(key==='edge')ctx.fillRect(u*length,0,bar,s*a*.4);
          else {
            ctx.fillRect(u*w,h*baseline,bar,-h*a*height);
            ctx.globalAlpha=.17;ctx.fillRect(u*w,h*(baseline+.02),bar,h*a*.34);ctx.globalAlpha=1;
          }
        }
        ctx.restore();
      }
      break;
    }
    case 'ring':case 'plasma': {
      const plasma=key==='plasma';
      const n=plasma?22:164;
      const r=s*(.27+e*.055);
      glow(w/2,h/2,r*.96,hue(plasma?255:333,.23));
      circle(w/2,h/2,r,hue(plasma?270:330),2);
      for(let i=0;i<n;i++){
        const a=i*tau/n+t*.15, length=s*(.02+amplitude(i/n)*.32);
        if(!plasma)line(w/2+r*cos(a),h/2+r*sin(a),w/2+(r+length)*cos(a),h/2+(r+length)*sin(a),'#ff459d',3);
        else {
          ctx.beginPath();ctx.moveTo(w/2,h/2);
          for(let j=1;j<=32;j++){
            const b=a+.27*sin(j*.24+t+i)+.065*sin(j*3.2+t*7+i);
            ctx.lineTo(w/2+r*j/32*cos(b),h/2+r*j/32*sin(b));
          }
          ctx.strokeStyle=hue(250+i*3,.65);ctx.lineWidth=1.5*k;ctx.stroke();
        }
      }
      break;
    }
    case 'scope':case 'smoke': {
      const smoke=key==='smoke';
      for(let i=0;i<(smoke?110:3);i++){
        ctx.beginPath();
        for(let j=0;j<=300;j++){
          const u=j/300, v=i*.022;
          let wave;
          if(smoke) wave=(.18+.09*e)*sin(u*7+v+t*.54)+.1*sin(u*11-v*1.7+t);
          else if(audio) wave=(audio.waveform?.[Math.round(u*2047)] ?? 0)*.46;
          else wave=sin(34*u-t*4)*amplitude(u)*.74+.026*sin(89*u+t);
          ctx.lineTo(u*w,h*(.5+wave));
        }
        ctx.strokeStyle=smoke?gradient:'#38ffa2';ctx.globalAlpha=smoke?.08:[.08,.27,1][i];
        ctx.lineWidth=k*(smoke?1.6:[18,6,2][i]);ctx.stroke();
      }
      break;
    }
    case 'matrix': {
      const d=Math.max(thumb?5:12,s/38);
      ctx.globalAlpha=.65+.35*e;
      ctx.font=d+'px Consolas';
      for(let i=0;i<w/d;i++){
        const [a,b]=visualSeeds[i%1300],y=((a+t*(.09+b*.28))%1)*(h+14*d);
        for(let j=0;j<15;j++){
          ctx.fillStyle=j?hue(142,1-j/15,40):'#e5ffef';
          ctx.fillText(String.fromCharCode(0xff66+Math.floor(52*visualSeeds[(i*31+j+Math.floor(t*4))%1300][0])),i*d,y-j*d);
        }
      }
      break;
    }
    case 'sphere':case 'dna':case 'orbit': {
      ctx.translate(w/2,h/2);ctx.rotate(-.28);
      if(key==='orbit'){
        for(let i=0;i<13;i++){
          ctx.rotate(.26);
          const r=s*(.35+.065*e), a=t*(.35+i*.05)+i;
          ctx.beginPath();ctx.ellipse(0,0,r,r*.38,0,0,tau);ctx.strokeStyle=hue(27+i*2,.32);ctx.lineWidth=k;ctx.stroke();
          glow(r*cos(a),r*.38*sin(a),s*.035,'#ffbe54');
        }
      } else if(key==='dna'){
        for(let i=0;i<90;i++){
          const x=(i/90-.5)*w*1.25,y=sin(i*.18+t)*s*(.18+e*.1);
          line(x,-y,x,y,'#887bff66',1.4);
          circle(x,y,k*4,'#38cfff');circle(x,-y,k*4,'#ec66ff');
        }
      } else for(let i=0;i<count;i++){
        const v=1-2*i/count,r=Math.sqrt(1-v*v),a=i*2.39996+t*.58,z=r*sin(a);
        const size=s*(.34+e*.09)*(1+.09*z);
        circle(size*r*cos(a),size*v,k*(2.2+z),hue(209+v*30,.6+.38*z));
      }
      break;
    }
    case 'tunnel':case 'ripple': {
      for(let i=0;i<24;i++){
        const u=((i+t*2)%24)/24;
        if(key==='tunnel'){
          const r=s*u*u*(.94+.2*e);
          ctx.beginPath();
          for(let j=0;j<=6;j++){
            const a=j*tau/6+t*.3+u*2;
            ctx.lineTo(w/2+r*cos(a),h/2+r*sin(a));
          }
          ctx.strokeStyle=hue(195+u*105,u);ctx.lineWidth=k*(1+u*4);ctx.stroke();
        }else{
          const [a,b]=visualSeeds[i];
          ctx.beginPath();ctx.ellipse(w*a,h*b,s*u*(.28+.1*e),s*u*(.105+.06*e),0,0,tau);
          ctx.strokeStyle=hue(201,.9*(1-u));ctx.lineWidth=k*2;ctx.stroke();
        }
      }
      break;
    }
    case 'grid': {
      glow(w/2,h*.45,s*.42,'#b0147177');
      circle(w/2,h*.42,s*(.12+e*.06),'#fc537d');
      for(let i=-18;i<=18;i++)line(w/2+i*w*.018,h*.56,w/2+i*w*.13,h,'#a138ff',1.3);
      for(let i=0;i<24;i++){
        const y=h*(.56+.44*pow(((i+3*t)%24)/24,3));line(0,y,w,y,'#fa42c6',1.6);
      }
      break;
    }
    default: {
      const n=key==='flies'?Math.ceil(count/6):count;
      for(let i=0;i<n;i++){
        const [a,b,c]=visualSeeds[i],u=(b+t*(.06+c*.17))%1;
        const x=w*a+s*.05*sin(t*c+i);
        if(key==='warp'){
          const angle=a*tau,r=u*u*Math.hypot(w,h)*.52;
          const dx=r*cos(angle),dy=r*sin(angle);
          line(w/2+dx,h/2+dy,w/2+dx*(1.1+e),h/2+dy*(1.1+e),hue(211,u,86),.35+c*2);
        }else if(key==='meteor'){
          if(i%23===0){
            const mx=w*(a+.6-u),my=h*u;
            const tail=ctx.createLinearGradient(mx,my,mx+s*.22,my-s*.16);
            tail.addColorStop(0,'#c8f4ff');tail.addColorStop(1,'transparent');
            line(mx,my,mx+s*(.22+.14*e),my-s*(.16+.1*e),tail,2.5+e*2);
          }else circle(w*a,h*b,k*c,'#89adcd');
        }else if(key==='flies'){
          const y=h*b+cos(t+i)*s*.06;
          ctx.globalAlpha=.56+.43*sin(i+t*2);
          glow(x,y,k*(7+c*14+e*15),'#e9d333');circle(x,y,k*(2+e),'#fff9c7');
        }else if(key==='snow')circle(x,u*h,k*(.7+c*3+e*2),hue(210,.28+c*.7,94));
        else{
          const y=h*(1-u*u);
          ctx.globalAlpha=1-u;
          line(x,y,x+2*k,y+(7+9*e)*k,hue(12+c*31),1+3*c);
        }
      }
    }
  }
  ctx.restore();
  return true;
}
