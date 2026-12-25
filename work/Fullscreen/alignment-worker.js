'use strict';

// Compare changes in the spectrum so that mixing volume and compression have little effect.
const sampleRate = 12000;
const hop = 480, fftSize = 1024, bands = 16;
const frameSeconds = hop / sampleRate;
const stride = 75, radius = 28;

const windowWeights = Float32Array.from({length:fftSize},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(fftSize-1)));
const cosine = Float32Array.from({length:fftSize/2},(_,i)=>Math.cos(-2*Math.PI*i/fftSize));
const sine = Float32Array.from({length:fftSize/2},(_,i)=>Math.sin(-2*Math.PI*i/fftSize));
const reversed = Uint16Array.from({length:fftSize},(_,i)=>{
  let value=i, result=0;
  for(let bit=1;bit<fftSize;bit*=2){result=(result<<1)|(value&1);value>>=1;}
  return result;
});
const bandEdges = Uint16Array.from({length:bands+1},(_,i)=>Math.round(75*Math.pow(5300/75,i/bands)*fftSize/sampleRate));

function spectrum(audio, start, real, imaginary) {
  for (let i=0;i<fftSize;i++) {
    real[reversed[i]]=(audio[start+i] || 0)*windowWeights[i];
    imaginary[reversed[i]]=0;
  }
  for(let size=2;size<=fftSize;size*=2) {
    const half=size/2, factor=fftSize/size;
    for(let base=0;base<fftSize;base+=size)
      for(let i=0;i<half;i++){
        const j=base+i, k=j+half, c=cosine[i*factor], s=sine[i*factor];
        const r=real[k]*c-imaginary[k]*s, x=real[k]*s+imaginary[k]*c;
        real[k]=real[j]-r; imaginary[k]=imaginary[j]-x;
        real[j]+=r; imaginary[j]+=x;
      }
  }
}

function fingerprint(samples) {
  const count=Math.floor(samples.length/hop);
  const raw=new Float32Array(count*bands), features=new Float32Array(raw.length);
  const real=new Float32Array(fftSize), imaginary=new Float32Array(fftSize);
  for(let frame=0;frame<count;frame++) {
    spectrum(samples,frame*hop-fftSize/2,real,imaginary);
    for(let band=0;band<bands;band++){
      let energy=0;
      for(let k=bandEdges[band];k<bandEdges[band+1];k++) energy+=real[k]**2+imaginary[k]**2;
      raw[frame*bands+band]=Math.log(.002+energy);
    }
  }
  for(let band=0;band<bands;band++){
    const sums=new Float32Array(count+1);
    for(let i=0;i<count;i++) sums[i+1]=sums[i]+raw[i*bands+band];
    let power=0;
    for(let i=0;i<count;i++){
      const start=Math.max(0,i-12), end=Math.min(count,i+13);
      const change=raw[i*bands+band]-(sums[end]-sums[start])/(end-start);
      features[i*bands+band]=change;
      power+=change*change;
    }
    const scale=1/Math.max(.32,Math.sqrt(power/count));
    for(let i=0;i<count;i++) features[i*bands+band]*=scale;
  }
  for(let i=0;i<features.length;i+=bands){
    let power=0;
    for(let j=i;j<i+bands;j++) power+=features[j]**2;
    const scale=1/Math.max(1.25,Math.sqrt(power));
    for(let j=i;j<i+bands;j++) features[j]*=scale;
  }
  return features;
}

function dot(a,ai,b,bi) {
  let score=0;
  for(let j=0;j<bands;j++) score+=a[ai+j]*b[bi+j];
  return score;
}

function collectAnchors(target, reference, rate) {
  const anchors=[];
  const targetFrames=target.length/bands, referenceFrames=reference.length/bands;
  for(let middle=radius+1;middle<targetFrames-radius;middle+=stride){
    const options=[];
    const maxMargin=Math.ceil(radius*rate);
    const fine=(center,step)=>{
      let score=0,count=0;
      for(let shift=-radius;shift<=radius;shift+=step){
        score+=dot(target,(middle+shift)*bands,reference,(center+Math.round(shift*rate))*bands);
        count++;
      }
      return score/count;
    };
    let best=-1, bestScore=-1;
    for(let center=maxMargin;center<referenceFrames-maxMargin;center+=2){
      const score=fine(center,4);
      if(score<.50) continue;
      if(score>bestScore){ bestScore=score; best=center; }
      options.push([center,score]);
    }
    if(best<0) continue;
    // Refine the best local peaks. Nearby peaks often belong to a single note or beat.
    options.sort((a,b)=>b[1]-a[1]);
    const candidates=[];
    for(const [center] of options){
      if(candidates.some(candidate=>Math.abs(candidate.center-center)<=12)) continue;
      let peak=center, score=-1;
      for(let p=Math.max(maxMargin,center-2);p<=Math.min(referenceFrames-maxMargin-1,center+2);p++){
        const value=fine(p,1);
        if(value>score){peak=p;score=value;}
      }
      if(score>=.58) candidates.push({center:peak, score});
      if(candidates.length===3) break;
    }
    candidates.sort((a,b)=>b.score-a.score);
    if(candidates.length) anchors.push({middle,candidates});
  }
  return anchors;
}

function findRuns(anchors, rate) {
  const sequences=[];
  for(const {middle,candidates} of anchors) {
    for(const {center,score} of candidates) {
      const offset=center-middle*rate;
      let match=sequences.filter(run=>Math.abs(run.offset-offset)<=4 && middle-run.last<=stride*2.2 &&
        run.last!==middle).sort((a,b)=>b.count-a.count)[0];
      if(!match) { sequences.push({first:middle,last:middle,offset,count:1,score});continue; }
      match.offset=(match.offset*match.count+offset)/(match.count+1);
      match.last=middle; match.count++; match.score+=score;
    }
  }
  const usable=sequences.filter(run=>run.count>=3 && run.score/run.count>=.63);
  const chosen=[];
  for(const run of usable.sort((a,b)=>b.score-a.score)) {
    if(chosen.some(other=>Math.min(other.last,run.last)-Math.max(other.first,run.first)>=0))continue;
    chosen.push(run);
  }
  return chosen.sort((a,b)=>a.first-b.first);
}

function cutBetween(target, reference, left, right, rate) {
  const start=left.last, end=right.first;
  if(end-start>stride*2.2)return null;
  const similarity=(i,offset)=>{
    const pos=Math.round(i*rate+offset);
    return pos<0 || pos>=reference.length/bands ? 0 : dot(target,i*bands,reference,pos*bands);
  };
  let balance=0,best=-Infinity,cut=Math.round((start+end)/2);
  for(let i=start;i<=end;i++) {
    balance+=similarity(i,left.offset)-similarity(i,right.offset);
    if(balance>best){best=balance;cut=i+1;}
  }
  return cut;
}

function align(targetPcm, referencePcm) {
  if(Math.min(targetPcm.length,referencePcm.length)<sampleRate*18)return null;
  const target=fingerprint(targetPcm), reference=fingerprint(referencePcm);
  const duration=targetPcm.length/sampleRate;
  let selected=null;
  for(const rate of [1,1.041667,.96]){
    const runs=findRuns(collectAnchors(target,reference,rate),rate);
    const quality=runs.reduce((sum,run)=>sum+run.score,0);
    if(!selected || quality>selected.quality*1.06)selected={rate,runs,quality};
    if(rate===1 && quality>duration/3*.60 && runs.some(run=>run.last-run.first>=stride*8))break;
  }
  const {rate,runs}=selected;
  const endFrame=duration/frameSeconds;
  const segments=runs.map((run,i)=>{
    const previous=runs[i-1], next=runs[i+1];
    const start=previous ? cutBetween(target,reference,previous,run,rate) : null;
    const end=next ? cutBetween(target,reference,run,next,rate) : null;
    const first=start ?? (run.first<=stride*1.45 ? 0 : run.first-radius);
    const last=end ?? (endFrame-run.last<=stride*1.45 ? endFrame : run.last+radius);
    const validStart=Math.max(0,first,-run.offset/rate);
    const validEnd=Math.min(endFrame,last,(reference.length/bands-run.offset)/rate);
    return {time:validStart*frameSeconds, until:validEnd*frameSeconds,
      reference:(validStart*rate+run.offset)*frameSeconds, rate};
  }).filter(segment=>segment.until-segment.time>=5);
  const covered=segments.reduce((sum,segment)=>sum+segment.until-segment.time,0);
  return covered>=Math.max(18,duration*.64) && segments.length<=32 ? segments : null;
}

self.onmessage=({data})=>{
  try { self.postMessage(align(new Float32Array(data.target),new Float32Array(data.reference))); }
  catch { self.postMessage(null); }
};