const express=require('express'),http=require('http'),os=require('os'),{WebSocketServer}=require('ws');
const app=express();app.use(express.static(__dirname+'/public'));
const WEB=['admin.html','play.html','songs.html','tv.html','s.css','s.js'];
app.get('/:f',(q,res,next)=>WEB.includes(q.params.f)?res.sendFile(__dirname+'/'+q.params.f):next());
const server=http.createServer(app),wss=new WebSocketServer({server});
const PORT=process.env.PORT||3000;
const REVEAL_S=20,RANK_S=45,COUNT_S=5,PIN=process.env.ADMIN_PIN||'0000';
const ip=Object.values(os.networkInterfaces()).flat().find(i=>/4/.test(i.family)&&!i.internal)?.address||'localhost';
const URL_=process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||`http://${ip}:${PORT}`;
const NAMES=['Mélanie','Maxime','Julia','Nicolas','Lina','Gaella','Alexandre','Théodule','Romain','Yann','Simon'];
const TH={Ménage:"LE son que tu chantes à tue-tête quand tu fais du ménage",Sport:"Le son que tu écoutes quand tu pousses à la salle",Sexe:"Le son que tu écoutes pour faire l'amour",Autoroute:"Le son que tu écoutes à 140 sur l'autoroute au coucher du soleil",Travail:"Le son que tu mets au boulot pour te concentrer (ou absolument pas)",Rupture:"Le son que tu écoutes en mode rupture amoureuse",Fête:"Le son qui te fait aller sur la piste de danse DI-RECT",Nostalgie:"Le son qui te rend nostalgique",Moral:"Le son que tu écoutes quand t'as confiance en toi",Réconfort:"Le son que tu écoutes quand t'as besoin de réconfort"};
const A={Théodule:['Ménage','Nostalgie','Sexe'],Mélanie:['Autoroute','Travail','Rupture'],Alexandre:['Autoroute','Nostalgie','Réconfort'],Nicolas:['Réconfort','Nostalgie','Autoroute'],Gaella:['Fête','Moral','Sport'],Lina:['Ménage','Sport','Travail'],Julia:['Autoroute','Réconfort','Rupture'],Simon:['Ménage','Rupture','Moral'],Yann:['Sport','Nostalgie','Fête'],Romain:['Ménage','Sexe','Travail'],Maxime:['Fête','Travail','Sexe']};
const SONGS=["Dancing Queen — ABBA","Billie Jean — Michael Jackson","Bohemian Rhapsody — Queen","Smells Like Teen Spirit — Nirvana","Rolling in the Deep — Adele","Uptown Funk — Bruno Mars","Lose Yourself — Eminem","Hotel California — Eagles","Wonderwall — Oasis","Stayin' Alive — Bee Gees","Alors on danse — Stromae","Les Lacs du Connemara — Michel Sardou","La Bohème — Charles Aznavour","Despacito — Luis Fonsi","Shape of You — Ed Sheeran","Blinding Lights — The Weeknd","Get Lucky — Daft Punk","One More Time — Daft Punk","Take On Me — a-ha","Livin' on a Prayer — Bon Jovi","Don't Stop Believin' — Journey","Mr. Brightside — The Killers","Seven Nation Army — The White Stripes","Back in Black — AC/DC","Africa — Toto","Je veux — ZAZ","Foule sentimentale — Alain Souchon","Aïcha — Khaled","Djadja — Aya Nakamura","Hello — Adele","Someone Like You — Adele","Halo — Beyoncé","Sweet Child O' Mine — Guns N' Roses","Poker Face — Lady Gaga"];
const sh=a=>a.map(x=>[Math.random(),x]).sort((x,y)=>x[0]-y[0]).map(x=>x[1]);
const mkcode=()=>Array.from({length:4},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random()*24|0]).join('');
let G;
function reset(){if(G)clearTimeout(G.to);G={code:mkcode(),phase:'lobby',timer:30,per:3,dur:1000,players:new Map(),qs:[],i:-1,q:null,ans:new Map(),endsAt:0,reveal:null,to:null};}
reset();
function ph(p,sec,fn){clearTimeout(G.to);G.phase=p;G.dur=sec*1000;G.endsAt=Date.now()+G.dur;G.to=setTimeout(fn,G.dur+(p==='question'?400:0));}
function build(){
  let sel;
  if(G.per===3)sel=NAMES.flatMap(n=>A[n].map(t=>({owner:n,theme:t})));
  else for(let k=0;k<500;k++){sel=NAMES.flatMap(n=>sh(A[n]).slice(0,2).map(t=>({owner:n,theme:t})));if(new Set(sel.map(q=>q.theme)).size===10)break;}
  const s=sh(SONGS);G.qs=sh(sel).map((q,k)=>({...q,song:s[k%s.length]}));G.i=-1;
}
function startQ(){
  G.i++;const q=G.qs[G.i];
  G.q={...q,n:G.i+1,total:G.qs.length,text:TH[q.theme],choices:sh([q.owner,...sh(NAMES.filter(n=>n!==q.owner)).slice(0,3)])};
  G.ans=new Map();G.reveal=null;ph('count',COUNT_S,beginQ);push();
}
function beginQ(){
  ph('question',G.timer,endQ);const cur=G.q;
  for(const p of G.players.values())if(p.bot&&p.name!==cur.owner){
    setTimeout(()=>{if(G.q!==cur||G.phase!=='question')return;
      const c=Math.random()<.65?cur.owner:sh(cur.choices.filter(x=>x!==cur.owner))[0];
      answer(p.name,cur.choices.indexOf(c));},2000+Math.random()*(G.timer*750-2000));
  }
  push();
}
function skip(){const p=G.phase;if(p==='reveal')return after();if(p==='ranking')return startQ();}
function answer(name,i){
  if(G.phase!=='question'||!G.players.has(name)||G.q.owner===name||G.ans.has(name)||!(i>=0&&i<4))return;
  G.ans.set(name,{i,t:Date.now()});
  if(G.ans.size>=need())return endQ();
  push();
}
const need=()=>G.players.size-(G.q&&G.players.has(G.q.owner)?1:0);
function endQ(){
  if(G.phase!=='question')return;clearTimeout(G.to);const q=G.q;
  const ok=[...G.ans].filter(([n,a])=>q.choices[a.i]===q.owner).sort((a,b)=>a[1].t-b[1].t).map(x=>x[0]);
  const rows=[...G.players.keys()].filter(n=>n!==q.owner).map(n=>{
    const r=ok.indexOf(n),pts=r<0?0:r===0?3:r===1?2:1;G.players.get(n).score+=pts;
    return{name:n,pts,ok:r>=0,answered:G.ans.has(n)};}).sort((a,b)=>b.pts-a.pts);
  G.reveal={owner:q.owner,song:q.song,rows};ph('reveal',REVEAL_S,after);push();
}
function after(){
  clearTimeout(G.to);const n=G.i+1;
  if(n>=G.qs.length){G.phase='end';return push();}
  if(n%3===0&&G.phase==='reveal'){ph('ranking',RANK_S,startQ);return push();}
  startQ();
}
function view(ws){
  const L=[...G.players.values()].map(p=>({name:p.name,score:p.score,bot:!!p.bot,on:!!p.bot||!!(p.ws&&p.ws.readyState===1)})).sort((a,b)=>b.score-a.score);
  const q=!G.q||G.phase==='lobby'||G.phase==='rules'?null:G.phase==='count'?{n:G.q.n,total:G.q.total}:{n:G.q.n,total:G.q.total,theme:G.q.theme,text:G.q.text,choices:G.q.choices};
  let me=null;
  if(ws.name&&G.players.has(ws.name)){const a=G.ans.get(ws.name);
    me={name:ws.name,excluded:G.phase==='question'&&G.q.owner===ws.name,answer:a?a.i:null,score:G.players.get(ws.name).score,rank:L.findIndex(p=>p.name===ws.name)+1};}
  return JSON.stringify({now:Date.now(),phase:G.phase,code:G.code,url:URL_+'/play.html',timer:G.timer,per:G.per,dur:G.dur,revealS:REVEAL_S,rankS:RANK_S,adm:!!ws.adm,names:NAMES,players:L,q,endsAt:G.endsAt,reveal:G.reveal,me,answered:G.ans.size,need:G.q?need():0});
}
const push=()=>wss.clients.forEach(c=>c.readyState===1&&c.send(view(c)));
wss.on('connection',ws=>{
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw)}catch{return}
    const err=e=>ws.send(JSON.stringify({err:e}));
    if(m.t==='tv')ws.tv=true;
    else if(m.t==='join'){
      if(String(m.code).toUpperCase()!==G.code)return err('Code incorrect');
      if(!NAMES.includes(m.name))return err('Prénom inconnu');
      if(G.players.get(m.name)?.bot&&G.phase==='lobby')G.players.delete(m.name);
      const p=G.players.get(m.name);
      if(p&&(p.bot||p.pid!==m.pid))return err('Prénom déjà pris');
      if(!p&&G.phase!=='lobby')return err('La partie a déjà commencé');
      if(p)p.ws=ws;else G.players.set(m.name,{name:m.name,pid:m.pid,score:0,ws});
      ws.name=m.name;
    }
    else if(m.t==='answer'&&ws.name)return answer(ws.name,m.i);
    else if(m.t==='adm'){if(m.pin!==PIN)return err('Code admin incorrect');ws.adm=true;}
    else if(m.t==='skip'&&(ws.tv||ws.adm))return skip();
    else if(ws.tv){
      if(m.t==='cfg'&&G.phase==='lobby'){if([20,30,45].includes(m.timer))G.timer=m.timer;if([2,3].includes(m.per))G.per=m.per;}
      else if(m.t==='bots'&&G.phase==='lobby')NAMES.forEach(n=>!G.players.has(n)&&G.players.set(n,{name:n,bot:true,score:0}));
      else if(m.t==='start'&&G.phase==='lobby'&&G.players.size){build();G.phase='rules';}
      else if(m.t==='go'&&G.phase==='rules')return startQ();
      else if(m.t==='reset')reset();
    }
    push();
  });
  ws.on('close',()=>push());
  ws.send(view(ws));
});
require('./songs')(app,{NAMES,A,TH,PIN,URL_});
server.listen(PORT,()=>console.log(`\nTV (cet ordinateur) : http://localhost:${PORT}/tv.html\nTéléphones          : ${URL_}/play.html\n`));
