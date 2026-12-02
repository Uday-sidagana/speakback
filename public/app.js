const pairView = document.querySelector('#pair');
const appView = document.querySelector('#app');
const toast = document.querySelector('#toast');
let ws, term, fit, activeId = null, output = '', mode = 'summary', audio, pairingCode = '';
let mediaRecorder = null, recordingChunks = [];

function notify(message) { toast.textContent = message; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 3500); }
function connect(code) {
  pairingCode = code;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?code=${encodeURIComponent(code)}`);
  ws.onopen = () => { pairView.classList.add('hidden'); appView.classList.remove('hidden'); document.querySelector('#start-overlay').classList.remove('hidden'); initTerminal(); fetch('/api/status').then(r => r.json()).then(s => { document.querySelector('#speko-status').textContent = s.spekoReady ? 'Speko voice ready' : 'Add Speko API key to enable voice'; }); };
  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'sessions') msg.sessions.forEach(addSession);
    if (msg.type === 'started') { addSession(msg.session); selectSession(msg.session.id, msg.session.label, msg.session.cli); }
    if (msg.type === 'output') { if (msg.id === activeId) { term.write(msg.data); output = (output + msg.data).slice(-12000); updatePreview(); } }
    if (msg.type === 'snapshot' && msg.id === activeId) { output = msg.data; term.write(msg.data); updatePreview(); }
    if (msg.type === 'exit') { if (msg.id === activeId) document.querySelector('#cli-pill').textContent = 'EXITED'; }
    if (msg.type === 'error') { document.querySelector('#start-overlay').classList.remove('hidden'); notify(msg.message); }
  };
  ws.onclose = () => { if(appView.classList.contains('hidden')){pairView.classList.remove('hidden');document.querySelector('#pair-error').textContent='Could not connect. Check the pairing code and that Speakback is still running.';}else notify('Connection closed. Refresh to reconnect.'); };
}
function initTerminal() {
  if (term) return;
  term = new Terminal({cursorBlink:true,fontFamily:"'DM Mono', monospace",fontSize:12,scrollback:3000,theme:{background:'#111310',foreground:'#dfe4d8',cursor:'#b6f26b',selectionBackground:'#445438'}});
  fit = new FitAddon.FitAddon(); term.loadAddon(fit); term.open(document.querySelector('#terminal')); setTimeout(()=>fit.fit(),100);
  term.onData(data => { if (activeId) ws.send(JSON.stringify({type:'input',id:activeId,data})); });
  new ResizeObserver(()=>{fit.fit();if(activeId)ws.send(JSON.stringify({type:'resize',id:activeId,cols:term.cols,rows:term.rows}));}).observe(document.querySelector('#terminal'));
}
function addSession(s) {
  const list = document.querySelector('#session-list'); if (list.querySelector(`[data-id="${s.id}"]`)) return;
  const b = document.createElement('button'); b.className='session-item'; b.dataset.id=s.id; b.innerHTML=`<i class="session-dot"></i><span>${s.label}</span>`; b.onclick=()=>selectSession(s.id,s.label,s.cli); list.prepend(b);
}
function selectSession(id,label,cli) {
  activeId=id; output=''; term.reset(); document.querySelector('#active-title').textContent=label; document.querySelector('#cli-pill').textContent=cli.toUpperCase(); document.querySelector('#start-overlay').classList.add('hidden');ws.send(JSON.stringify({type:'select',id}));
  document.querySelectorAll('.session-item').forEach(el=>el.classList.toggle('active',el.dataset.id===id));
}
function start(cli,screenName='speakback'){if(!ws||ws.readyState!==1)return notify('Still connecting to the local terminal.');document.querySelector('#start-overlay').classList.add('hidden');ws.send(JSON.stringify({type:'start',cli,screenName}));}
function updatePreview(){const plain=output.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g,'').replace(/\r/g,'').trim();const lines=plain.split('\n').filter(x=>x.trim());document.querySelector('#latest-preview').textContent=lines.slice(-5).join(' ').slice(-480)||'Waiting for the next update…';document.querySelector('#update-time').textContent=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
document.querySelector('#pair-form').addEventListener('submit',e=>{e.preventDefault();document.querySelector('#pair-error').textContent='';const code=document.querySelector('#pair-code').value;connect(code);});
document.querySelectorAll('.agent-choice').forEach(b=>b.onclick=()=>start(b.dataset.cli));
document.querySelector('#attach-screen').onclick=()=>start('screen',document.querySelector('#screen-name').value.trim());
document.querySelector('#new-session').onclick=()=>document.querySelector('#start-overlay').classList.remove('hidden');
document.querySelector('#send-command').onclick=()=>{const input=document.querySelector('#command-input');if(!input.value.trim()||!activeId)return;ws.send(JSON.stringify({type:'input',id:activeId,data:input.value+'\r'}));input.value='';term.focus();};
document.querySelector('#command-input').addEventListener('keydown',e=>{if(e.key==='Enter')document.querySelector('#send-command').click();});
document.querySelector('#stop-agent').onclick=()=>{if(activeId)ws.send(JSON.stringify({type:'stop',id:activeId}));};
document.querySelector('#clear-terminal').onclick=()=>{term?.clear();output='';updatePreview();};
document.querySelectorAll('.mode').forEach(b=>b.onclick=()=>{document.querySelectorAll('.mode').forEach(x=>x.classList.remove('active'));b.classList.add('active');mode=b.dataset.mode;});
document.querySelector('#listen').onclick=async()=>{
  if(!output.trim())return notify('There is no output to listen to yet.');
  const btn=document.querySelector('#listen');btn.disabled=true;btn.querySelector('b').textContent='Preparing audio…';
  try{const r=await fetch('/api/listen',{method:'POST',headers:{'Content-Type':'application/json','X-Pair-Code':pairingCode},body:JSON.stringify({text:output,mode})});if(!r.ok){const e=await r.json();throw Error(e.error||'Speko voice request failed.');}const blob=await r.blob();if(!blob.size)throw Error('Speko returned an empty audio file. Try listening again.');if(audio){audio.pause();URL.revokeObjectURL(audio.src);}audio=new Audio(URL.createObjectURL(blob));const panel=document.querySelector('#now-playing'),toggle=document.querySelector('#pause-audio'),caption=panel.querySelector('small');panel.classList.remove('hidden');audio.onplay=()=>{toggle.textContent='Ⅱ';toggle.setAttribute('aria-label','Pause audio');caption.textContent='Speko voice · tap to pause';};audio.onpause=()=>{if(!audio.ended){toggle.textContent='▶';toggle.setAttribute('aria-label','Play audio');caption.textContent='Audio ready · tap to play';}};audio.onerror=()=>notify(`Browser could not decode generated audio (${blob.type||'unknown format'}).`);audio.onended=()=>panel.classList.add('hidden');try{await audio.play();}catch{toggle.textContent='▶';toggle.setAttribute('aria-label','Play audio');caption.textContent='Audio ready · tap to play';notify('Audio is ready. Tap play to hear it.');}}
  catch(e){notify(e.message);}finally{btn.disabled=false;btn.querySelector('b').textContent='Listen to latest';}
};
document.querySelector('#pause-audio').onclick=async()=>{if(!audio)return;if(audio.paused){try{await audio.play();}catch{notify('Could not play audio. Check your browser audio settings.');}}else audio.pause();};
document.querySelector('#dictate').onclick=()=>{
  if(mediaRecorder?.state==='recording'){mediaRecorder.stop();document.querySelector('#dictate').innerHTML='◉ <span>Voice input</span>';document.querySelector('#dictate').classList.remove('recording');notify('Sending your recording to Speko…');return;}
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return notify('Voice recording is not available in this browser. Try Chrome or Safari.');
  navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}}).then(stream=>{recordingChunks=[];mediaRecorder=new MediaRecorder(stream);mediaRecorder.ondataavailable=e=>{if(e.data.size)recordingChunks.push(e.data);};mediaRecorder.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());try{const blob=new Blob(recordingChunks,{type:mediaRecorder.mimeType});const AudioCtx=window.AudioContext||window.webkitAudioContext;const ctx=new AudioCtx();const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());const wav=toWav(decoded,16000);await ctx.close();const r=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav','X-Pair-Code':pairingCode},body:wav});const body=await r.json();if(!r.ok)throw Error(body.error||'Speko could not hear that.');showDictation(body.text);}catch(err){notify(err.message);}};mediaRecorder.start();document.querySelector('#dictate').innerHTML='◉ <span>Stop recording</span>';document.querySelector('#dictate').classList.add('recording');notify('Listening. Tap the mic again when you finish speaking.');}).catch(()=>notify('Allow microphone access to dictate a follow-up.'));
};
function toWav(audioBuffer,targetRate){const source=audioBuffer.getChannelData(0);const outLength=Math.ceil(source.length*targetRate/audioBuffer.sampleRate);const pcm=new Int16Array(outLength);for(let i=0;i<outLength;i++){const at=i*audioBuffer.sampleRate/targetRate;const lo=Math.floor(at),hi=Math.min(lo+1,source.length-1),frac=at-lo;const sample=source[lo]*(1-frac)+source[hi]*frac;pcm[i]=Math.max(-1,Math.min(1,sample))*0x7fff;}const buffer=new ArrayBuffer(44+pcm.length*2),view=new DataView(buffer);const write=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};write(0,'RIFF');view.setUint32(4,36+pcm.length*2,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,targetRate,true);view.setUint32(28,targetRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,pcm.length*2,true);new Uint8Array(buffer,44).set(new Uint8Array(pcm.buffer));return buffer;}
function showDictation(phrase){const box=document.querySelector('#dictation-confirm');const safe=phrase.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));box.classList.remove('hidden');box.innerHTML=`Heard: “${safe}” <button>Send to agent</button> <button class="cancel-dictation">Cancel</button>`;box.querySelector('button').onclick=()=>{document.querySelector('#command-input').value=phrase;document.querySelector('#send-command').click();box.classList.add('hidden');};box.querySelector('.cancel-dictation').onclick=()=>box.classList.add('hidden');}
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();document.querySelector('#listen').click();}});
pairView.classList.remove('hidden');
