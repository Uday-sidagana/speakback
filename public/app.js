const pairView = document.querySelector('#pair');
const appView = document.querySelector('#app');
const toast = document.querySelector('#toast');
let ws, term, fit, activeId = null, output = '', mode = 'summary', audio, pairingCode = '';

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
    if (msg.type === 'error') notify(msg.message);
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
function start(cli){if(!ws||ws.readyState!==1)return notify('Still connecting to the local terminal.');document.querySelector('#start-overlay').classList.add('hidden');ws.send(JSON.stringify({type:'start',cli}));}
function updatePreview(){const plain=output.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g,'').replace(/\r/g,'').trim();const lines=plain.split('\n').filter(x=>x.trim());document.querySelector('#latest-preview').textContent=lines.slice(-5).join(' ').slice(-480)||'Waiting for the next update…';document.querySelector('#update-time').textContent=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
document.querySelector('#pair-form').addEventListener('submit',e=>{e.preventDefault();document.querySelector('#pair-error').textContent='';const code=document.querySelector('#pair-code').value;connect(code);});
document.querySelectorAll('.agent-choice').forEach(b=>b.onclick=()=>start(b.dataset.cli));
document.querySelector('#new-session').onclick=()=>document.querySelector('#start-overlay').classList.remove('hidden');
document.querySelector('#send-command').onclick=()=>{const input=document.querySelector('#command-input');if(!input.value.trim()||!activeId)return;ws.send(JSON.stringify({type:'input',id:activeId,data:input.value+'\r'}));input.value='';term.focus();};
document.querySelector('#command-input').addEventListener('keydown',e=>{if(e.key==='Enter')document.querySelector('#send-command').click();});
document.querySelector('#stop-agent').onclick=()=>{if(activeId)ws.send(JSON.stringify({type:'stop',id:activeId}));};
document.querySelector('#clear-terminal').onclick=()=>{term?.clear();output='';updatePreview();};
document.querySelectorAll('.mode').forEach(b=>b.onclick=()=>{document.querySelectorAll('.mode').forEach(x=>x.classList.remove('active'));b.classList.add('active');mode=b.dataset.mode;});
document.querySelector('#listen').onclick=async()=>{
  if(!output.trim())return notify('There is no output to listen to yet.');
  const btn=document.querySelector('#listen');btn.disabled=true;btn.querySelector('b').textContent='Preparing audio…';
  try{const r=await fetch('/api/listen',{method:'POST',headers:{'Content-Type':'application/json','X-Pair-Code':pairingCode},body:JSON.stringify({text:output,mode})});if(!r.ok){const e=await r.json();throw Error(e.error||'Speko voice request failed.');}const blob=await r.blob();if(audio){audio.pause();URL.revokeObjectURL(audio.src);}audio=new Audio(URL.createObjectURL(blob));document.querySelector('#now-playing').classList.remove('hidden');audio.onended=()=>document.querySelector('#now-playing').classList.add('hidden');audio.play();}
  catch(e){notify(e.message);}finally{btn.disabled=false;btn.querySelector('b').textContent='Listen to latest';}
};
document.querySelector('#pause-audio').onclick=()=>{audio?.pause();document.querySelector('#now-playing').classList.add('hidden');};
document.querySelector('#dictate').onclick=()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return notify('Voice dictation is not supported in this browser. Try Chrome or type below.');
  const rec=new SR();rec.lang='en-US';rec.interimResults=false;rec.onresult=e=>{const phrase=e.results[0][0].transcript;const box=document.querySelector('#dictation-confirm');box.classList.remove('hidden');box.innerHTML=`Heard: “${phrase.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}” <button>Send to agent</button> <button class="cancel-dictation">Cancel</button>`;box.querySelector('button').onclick=()=>{document.querySelector('#command-input').value=phrase;document.querySelector('#send-command').click();box.classList.add('hidden');};box.querySelector('.cancel-dictation').onclick=()=>box.classList.add('hidden');};rec.onerror=()=>notify('Could not capture voice input.');rec.start();notify('Listening. Your words will be shown for confirmation before sending.');
};
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();document.querySelector('#listen').click();}});
pairView.classList.remove('hidden');
