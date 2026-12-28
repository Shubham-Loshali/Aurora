'use strict';

function monoWave(audio) {
  const bytes = new ArrayBuffer(44 + audio.length * 2);
  const header = new DataView(bytes);
  for (const [offset,text] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])
    for (let i=0;i<text.length;i++) header.setUint8(offset+i,text.charCodeAt(i));
  for (const [offset,value] of [[4,bytes.byteLength-8],[16,16],[24,16000],[28,32000],[40,bytes.byteLength-44]])
    header.setUint32(offset,value,true);
  for (const [offset,value] of [[20,1],[22,1],[32,2],[34,16]]) header.setUint16(offset,value,true);
  const channels = Array.from({length:audio.numberOfChannels},(_,index)=>audio.getChannelData(index));
  const pcm = new Int16Array(bytes,44);
  for (let i=0;i<pcm.length;i++) {
    let sum=0;
    for (const channel of channels) sum+=channel[i];
    pcm[i]=Math.round(Math.min(1,Math.max(-1,sum/channels.length))*32767);
  }
  return bytes;
}

function transcriptLyrics(body, seconds) {
  const cues=[];
  if (!Array.isArray(body?.transcription)) return null;
  for (const segment of body.transcription) {
    if (typeof segment?.text !== 'string' || !Array.isArray(segment.tokens)) continue;
    const text=segment.text.trim();
    const start=Number(segment.offsets?.from)/1000, end=Number(segment.offsets?.to)/1000;
    const tokens=segment.tokens.filter(token=>typeof token?.text === 'string' && /\p{L}/u.test(token.text) && !token.text.startsWith('[_'));
    if (!tokens.length || !/\p{L}/u.test(text) || /^[[(].*[\])]$/u.test(text) ||
        !Number.isFinite(start) || !Number.isFinite(end) || start<0 || end<=start || end>seconds+1 ||
        tokens.reduce((sum,token)=>sum+(Number(token.p)||0),0)/tokens.length<.65 ||
        /(.{3,24})\1{3}/iu.test(text)) continue;
    cues.push({time:start,end:Math.min(seconds,end),text});
  }
  if (new Set(cues.map(cue=>normalizedSongText(cue.text))).size<2) return null;
  cues.sort((a,b)=>a.time-b.time);
  const lines=[];
  for (let i=0;i<cues.length;i++) {
    const cue=cues[i];
    lines.push(cue);
    if (cue.end+.12 < (cues[i+1]?.time ?? Infinity)) lines.push({time:cue.end,text:''});
  }
  return {source:timedLyricSource(lines),transcribed:true};
}

async function transcribeRecording(id, seconds, signal) {
  if (signal.aborted || seconds<5 || seconds>audioDurationLimit) return null;
  const job=crypto.randomUUID();
  const headers={'X-Aurora-Job':job};
  const cancel=()=>{ fetch('/catalog/transcription',{method:'DELETE',headers}).catch(()=>{}); };
  try {
    if (!(await fetch('/catalog/transcription',{method:'HEAD',signal})).ok) return null;
    if (currentVideo?.id===id) {
      lyricMessage.textContent='Listening for lyrics on this device…';
      publishSceneDisplay();
    }
    const response=await fetch('/catalog/alignment-audio?'+new URLSearchParams({id}),{signal});
    if (!response.ok) return null;
    const decoder=new OfflineAudioContext(1,1,16000);
    const audio=await decoder.decodeAudioData(await response.arrayBuffer());
    if (signal.aborted || audio.duration>audioDurationLimit || Math.abs(seconds-audio.duration)>5) return null;
    signal.addEventListener('abort',cancel,{once:true});
    const result=await fetch('/catalog/transcription',{method:'POST',headers,signal,body:monoWave(audio)});
    return result.ok ? transcriptLyrics(await result.json(),audio.duration) : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  } finally {
    signal.removeEventListener('abort',cancel);
  }
}
