let S=null,off=0,ws;
function conn(onOpen){ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host);
 ws.onopen=()=>onOpen&&onOpen();
 ws.onmessage=e=>{const d=JSON.parse(e.data);if(d.err)return window.onerr&&window.onerr(d.err);S=d;off=d.now-Date.now();render();};
 ws.onclose=()=>setTimeout(()=>conn(onOpen),1500);}
const send=o=>ws&&ws.readyState===1&&ws.send(JSON.stringify(o));
const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const rem=()=>S.endsAt-(Date.now()+off);
function tick(){if(!S||!S.endsAt)return;const r=rem(),c=document.getElementById('cd'),b=document.getElementById('bar');if(c)c.textContent=Math.max(0,Math.ceil(r/1000));if(b)b.style.width=Math.max(0,r/S.dur*100)+'%';if(S.phase==='count'&&window.onCount)onCount(Math.max(0,Math.ceil(r/1000)));}
setInterval(tick,250);
const prog=q=>`<b>Question ${q.n}/${q.total}</b><div class=b0><div class=fill style="width:${q.n/q.total*100}%"></div></div>`;
const rules=t=>`<h2>📜 Règles</h2><ol class=rules><li>Un morceau passe : devine <b>qui l'a choisi</b> pour le thème affiché.</li><li>Tu as <b>${t} secondes</b>. 4 prénoms sont proposés (pas forcément ceux qui ont reçu le thème).</li><li>Bonne réponse : <b>3 pts</b> pour le 1er, <b>2 pts</b> pour le 2e, <b>1 pt</b> pour les suivants. Erreur : 0.</li><li>Si c'est <b>ton</b> morceau : écran grisé, tu ne joues pas ce tour. <b>Reste discret(e)</b> 🤫 pas un sourire, pas un mot !</li><li>Classement toutes les 3 questions… sauf dans la dernière ligne droite : suspense jusqu'au podium final ! 🥁</li></ol>`;
const rowsH=(l,a,b)=>l.slice(a,b).map((p,i)=>`<div class=row><b>${a+i+1}</b><span>${esc(p.name)}</span><em>${p.score} pt</em></div>`).join('');
