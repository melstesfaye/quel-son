const fs=require('fs'),express=require('express');
module.exports=(app,{NAMES,A,TH,PIN,URL_})=>{
  app.use(express.json());
  const CID=process.env.SPOTIFY_CLIENT_ID,SEC=process.env.SPOTIFY_CLIENT_SECRET,RED=URL_+'/spotify/callback';
  const UP=process.env.UPSTASH_REDIS_REST_URL,UT=process.env.UPSTASH_REDIS_REST_TOKEN,FILE=__dirname+'/data.json';
  let mem={};try{mem=JSON.parse(fs.readFileSync(FILE))}catch{}
  const up=async cmd=>{const j=await(await fetch(UP,{method:'POST',headers:{Authorization:'Bearer '+UT},body:JSON.stringify(cmd)})).json();if(j.error)throw new Error('Stockage Upstash : '+j.error);return j.result};
  const kget=async k=>{if(UP){const r=await up(['GET',k]);return r?JSON.parse(r):null}return mem[k]??null};
  const kset=async(k,v)=>{if(UP)return up(['SET',k,JSON.stringify(v)]);mem[k]=v;fs.writeFileSync(FILE,JSON.stringify(mem))};
  const bad=(res,c,e)=>res.status(c).json({err:e});
  const okName=n=>NAMES.includes(n);
  // --- Spotify (compte de l'animateur)
  let tok={a:null,exp:0},state='';
  const basic='Basic '+Buffer.from(`${CID}:${SEC}`).toString('base64');
  async function token(){
    if(tok.a&&Date.now()<tok.exp)return tok.a;
    const rt=await kget('spotify:rt');if(!rt)throw new Error('Spotify pas encore connecté par l\'animateur');
    const j=await(await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:basic,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:rt})})).json();
    if(!j.access_token)throw new Error('Connexion Spotify refusée');
    if(j.refresh_token)await kset('spotify:rt',j.refresh_token);
    tok={a:j.access_token,exp:Date.now()+(j.expires_in-60)*1000};return tok.a;
  }
  app.get('/spotify/login',(q,res)=>{
    if(q.query.pin!==PIN)return res.status(403).send('Code admin incorrect');
    if(!CID||!SEC)return res.status(500).send('SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET manquants dans la configuration');
    state=Math.random().toString(36).slice(2);
    res.redirect('https://accounts.spotify.com/authorize?'+new URLSearchParams({response_type:'code',client_id:CID,redirect_uri:RED,state,scope:'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state'}));
  });
  app.get('/spotify/callback',async(q,res)=>{
    try{
      if(!state||q.query.state!==state)throw new Error('état invalide');
      const j=await(await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:basic,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code:q.query.code,redirect_uri:RED})})).json();
      if(!j.refresh_token)throw new Error(j.error_description||'pas de jeton');
      await kset('spotify:rt',j.refresh_token);tok={a:null,exp:0};state='';
      res.send('<meta charset=utf-8><body style="font-family:sans-serif;padding:30px">✅ Spotify connecté. Tu peux fermer cet onglet et retourner sur <a href="/admin.html">la page animateur</a>.');
    }catch(e){res.status(400).send('Échec de la connexion Spotify : '+e.message)}
  });
  // --- Questionnaire
  app.get('/api/search',async(q,res)=>{
    try{
      if(!okName(q.query.name))return bad(res,400,'Prénom inconnu');
      const s=String(q.query.q||'').trim();if(s.length<2)return res.json([]);
      const r=await fetch('https://api.spotify.com/v1/search?type=track&limit=10&market=FR&q='+encodeURIComponent(s),{headers:{Authorization:'Bearer '+await token()}});
      if(!r.ok)return bad(res,502,'Recherche Spotify indisponible ('+r.status+')');
      const j=await r.json();
      res.json((j.tracks?.items||[]).map(t=>({id:t.id,uri:t.uri,title:t.name,artist:t.artists.map(a=>a.name).join(', '),album:t.album.name,year:(t.album.release_date||'').slice(0,4),cover:(t.album.images.slice(-1)[0]||{}).url||'',big:(t.album.images[0]||{}).url||'',dur:t.duration_ms})));
    }catch(e){bad(res,500,e.message)}
  });
  app.get('/api/me',async(q,res)=>{
    const{name,pid}=q.query;if(!okName(name))return bad(res,400,'Prénom inconnu');
    const r=(await kget('ans:'+name))||{pid:null,picks:{}};
    if(r.pid&&r.pid!==pid)return bad(res,403,'Ce prénom est déjà utilisé sur un autre appareil. Demande à l\'animateur de le débloquer.');
    res.json({themes:A[name].map(t=>({theme:t,text:TH[t],pick:r.picks[t]||null}))});
  });
  app.post('/api/pick',async(q,res)=>{
    try{
      const{name,pid,theme,track,start}=q.body||{};
      if(!okName(name)||!A[name].includes(theme)||!track||!track.id||!track.uri||String(pid||'').length<6)return bad(res,400,'Requête invalide');
      const r=(await kget('ans:'+name))||{pid:null,picks:{}};
      if(r.pid&&r.pid!==pid)return bad(res,403,'Ce prénom est utilisé sur un autre appareil');
      let st=null;const m=String(start||'').match(/^(\d{1,2}):(\d{2})$/);if(m)st=+m[1]*60+ +m[2];
      const{id,uri,title,artist,cover,dur,big}=track;
      r.pid=pid;r.picks[theme]={id,uri,title,artist,cover:big||cover,dur,start:st};
      await kset('ans:'+name,r);res.json({ok:true,pick:r.picks[theme]});
    }catch(e){bad(res,500,e.message)}
  });
  // --- Suivi animateur (prénoms seulement, jamais les morceaux)
  app.get('/api/status',async(q,res)=>{
    if(q.query.pin!==PIN)return bad(res,403,'Code admin incorrect');
    try{
    const names=await Promise.all(NAMES.map(async n=>{const r=await kget('ans:'+n);return{name:n,n:r?Object.keys(r.picks).length:0,need:A[n].length,bound:!!(r&&r.pid)}}));
    res.json({names,spotify:!!(await kget('spotify:rt')),store:UP?'Upstash':'fichier local'});
    }catch(e){bad(res,500,e.message)}
  });
  app.post('/api/unbind',async(q,res)=>{
    const{pin,name}=q.body||{};if(pin!==PIN)return bad(res,403,'Code admin incorrect');
    const r=await kget('ans:'+name);if(r){r.pid=null;await kset('ans:'+name,r)}res.json({ok:true});
  });
  app.get('/api/token',async(q,res)=>{if(q.query.pin!==PIN)return bad(res,403,'Code admin incorrect');try{res.json({token:await token()})}catch(e){bad(res,500,e.message)}});
  app.get('/api/sample',async(q,res)=>{
    if(q.query.pin!==PIN)return bad(res,403,'Code admin incorrect');
    try{const r=await fetch('https://api.spotify.com/v1/search?type=track&limit=1&market=FR&q='+encodeURIComponent('Daft Punk One More Time'),{headers:{Authorization:'Bearer '+await token()}});
      const t=(await r.json()).tracks?.items?.[0];if(!t)return bad(res,404,'Aucun morceau de test');res.json({uri:t.uri,dur:t.duration_ms});}catch(e){bad(res,500,e.message)}
  });
  app.get('/api/check',async(q,res)=>{
    if(q.query.pin!==PIN)return bad(res,403,'Code admin incorrect');
    try{const t=await token(),out=[];
      for(const n of NAMES){const r=await kget('ans:'+n);let nb=0,tot=0;
        for(const p of Object.values((r&&r.picks)||{})){tot++;const x=await fetch('https://api.spotify.com/v1/tracks/'+p.id+'?market=FR',{headers:{Authorization:'Bearer '+t}});if(!x.ok){nb++;continue}const j=await x.json();if(j.is_playable===false)nb++;}
        out.push({name:n,tot,bad:nb});}
      res.json(out);}catch(e){bad(res,500,e.message)}
  });
  return{kget};
};
