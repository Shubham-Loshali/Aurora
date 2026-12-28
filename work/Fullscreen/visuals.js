'use strict';
const visualSeeds = (() => {
  const next = rng(85142);
  return Array.from({length:1300},()=>[next(),next(),next()]);
})();

// Paint the dense spiral arms once. A second layer of stars orbits at different speeds.
let spiralTexture;
function spiralDisk() {
  if (spiralTexture) return spiralTexture;
  const disk = document.createElement('canvas');
  disk.width=disk.height=1440;
  const p=disk.getContext('2d'), random=rng(719);
  p.translate(720,720);
  p.globalCompositeOperation='lighter';
  for(let i=0;i<68000;i++) {
    const r=12+640*Math.pow(random(),1.48);
    const angle=(i%3)*Math.PI*2/3+4.7*Math.log(1+r/180)+(random()+random()+random()-1.5)*.61;
    const x=r*Math.cos(angle), y=r*Math.sin(angle);
    const cloud=i%15===0, size=cloud ? 5+random()*28 : .6+random()**4*2.8;
    p.fillStyle=r<140 ? '#ffb98a' : r<300 ? '#e491db' : i%4 ? '#489cff' : '#d3d9ff';
    p.globalAlpha=(cloud ? .009 : .23)*(1-r/695);
    if (cloud) {
      p.beginPath();p.arc(x,y,size,0,2*Math.PI);p.fill();
    } else p.fillRect(x,y,size,size);
  }
  const core=p.createRadialGradient(0,0,0,0,0,340);
  core.addColorStop(0,'#fffdec');core.addColorStop(.16,'#ffd9b5');
  core.addColorStop(.45,'#ff856497');core.addColorStop(1,'#9231e000');
  p.globalAlpha=1;p.fillStyle=core;p.fillRect(-340,-340,680,680);
  spiralTexture=disk;
  return disk;
}

// Store the recent level envelope for the playing track only, never for previews.
const waveHistory=new Float32Array(96);
let waveTrack=null;
function drawStudioField(ctx,w,h,colors,mode,beat,energy,t=engine.sky*motionScale(),waveform=null) {
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const pulse=Math.min(1,beat*.65+energy*.8);
  if (mode==='waves') {
    const live=ctx.canvas===constellation;
    if(live && waveTrack!==currentVideo?.id) {
      waveTrack=currentVideo?.id;
      waveHistory.fill(0);
    }
    if(live && lighting.playing && !reduceStars.matches) {
      waveHistory.copyWithin(1,0,95);
      waveHistory[0]=energy;
    }
    const ink=ctx.createLinearGradient(0,0,w,0);
    ['#25dcff','#4342e9','#bc63ff','#fe469d','#ffa35e'].forEach((c,i)=>ink.addColorStop(i/4,c));
    ctx.strokeStyle=ink;
    for(let k=0;k<52;k++) {
      const z=k/51;
      ctx.beginPath();
      for(let x=0;x<w+4;x+=3) {
        const u=x/w, a=6.28*u, envelope=.26+.74*Math.sin(Math.PI*u)**2;
        const wave=Math.sin(a*1.36+t*.82-z*3.5)+.65*Math.sin(a*2.7-t*.91+z*2.7)+.28*Math.cos(a*4.1+z*2+t*.64);
        const sample=Math.abs(u-.5)*188, n=Math.floor(sample);
        const level=live ? waveHistory[n]+(waveHistory[n+1]-waveHistory[n])*(sample-n) :
          (waveform?.[Math.round(Math.min(1,u)*2047)] ?? 0);
        ctx.lineTo(x,h*(.51+envelope*(.16+.045*pulse+.065*level)*wave+(z-.5)*.16));
      }
      ctx.lineWidth=k%13===0 ? 1.4 : .7;
      ctx.globalAlpha=.18+.44*Math.pow(Math.cos(z*6.28),4);
      ctx.stroke();
    }
  } else if (mode==='rain') {
    ctx.lineCap='round';
    for (let i=0;i<160;i++) {
      const [a,b,c]=visualSeeds[i];
      const speed=.04+c*c*.37;
      const y=((b+t*speed)%1)*(h+65)-32;
      const x=a*w+Math.sin(y*.027+a*169)*1.4;
      ctx.strokeStyle=i%3 ? '#8acaff' : '#ffbdd1';
      ctx.globalAlpha=.09+.4*c+.2*pulse;
      ctx.lineWidth=.6+c;
      const len=2+speed*(64+60*pulse);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+1,y-len);ctx.stroke();
      ctx.fillStyle='#e1f6ff';
      ctx.beginPath();ctx.ellipse(x,y,.7+c,1+2*c,0,0,Math.PI*2);ctx.fill();
    }
  } else {
    const scale=Math.max(h,w/3);
    ctx.translate(w*.5,h*.5);
    if (mode==='spiral') {
      ctx.save();
      ctx.rotate(-.31);ctx.scale(1,.49);
      ctx.rotate(.34+t*.034);
      const r=Math.min(w*.54,h*1.07)*(1+.022*pulse);
      ctx.drawImage(spiralDisk(),-r,-r,r*2,r*2);
      ctx.restore();
    }
    for(const [a,b,c] of visualSeeds) {
      const angle=b*6.283+t*(.05+.32/(1+6*a));
      const r=(mode==='orbit' ? .28 : .06)+a*1.13;
      let x=Math.cos(angle)*r, y=Math.sin(angle)*r;
      if (mode==='orbit') {
        y=y*(.15+.22*c)+.14*x+.035;
        if (x*x+(y+.07)**2<.056 || y>.29) continue;
      } else y=y*(.26+c*.26)-x*.3;
      ctx.fillStyle=c>.8 ? '#fff4ec' : colors[3];
      ctx.globalAlpha=(.23+.46*c+.2*pulse)*(.7+.3*Math.sin(5*t+a*193));
      const size=.35+1.35*c*c+beat*.42;
      ctx.fillRect(x*scale,y*scale,size,size);
    }
    if(mode==='orbit') {
      // Keep the photon ring aligned with the panoramic background as it crops.
      const ring=ctx.createRadialGradient(0,-scale*.071,scale*.217,0,-scale*.071,scale*.48);
      ring.addColorStop(0,'transparent');
      ring.addColorStop(.055,'#e994ff');
      ring.addColorStop(.45,'#842cff');
      ring.addColorStop(1,'transparent');
      ctx.globalAlpha=.075+.045*Math.sin(t*1.7)+.56*pulse;
      ctx.fillStyle=ring;
      ctx.fillRect(-scale*.5,-scale*.57,scale,scale);
      ctx.fillStyle='#e6aaff';
      for(let i=0;i<180;i++) {
        const [a,b,c]=visualSeeds[i];
        ctx.globalAlpha=(.1+.36*pulse)*Math.sin(t*2+b*40)**2;
        ctx.fillRect((a-.5)*scale*1.3,(.296+c*.21)*scale,scale*.034*b,1);
      }
    }
  }
  ctx.restore();
}
