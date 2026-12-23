const express=require('express'),http=require('http'),fs=require('fs'),crypto=require('crypto'),{WebSocketServer}=require('ws');
const app=express();app.use(express.static(__dirname+'/public'));
const server=http.createServer(app),wss=new WebSocketServer({server,maxPayload:2048});
const load=f=>{try{return JSON.parse(fs.readFileSync(f))}catch{return {}}};
const users=load('users.json'),blocks=load('world.json'),online=new Map();
let dirty=false;
setInterval(()=>{if(!dirty)return;dirty=false;fs.writeFileSync('users.json',JSON.stringify(users));fs.writeFileSync('world.json',JSON.stringify(blocks))},3000);
const send=(ws,m)=>ws.readyState===1&&ws.send(JSON.stringify(m));
const all=(m,not)=>online.forEach(ws=>ws!==not&&send(ws,m));
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
const friends=n=>send(online.get(n),{t:'friends',list:users[n].friends.map(f=>({name:f,on:online.has(f)}))});
wss.on('connection',ws=>{
  let me=null,tries=0,count=0;
  const timer=setInterval(()=>count=0,1000);
  ws.on('message',raw=>{
    if(++count>60)return;
    let m;try{m=JSON.parse(raw)}catch{return}
    if(!m)return;
    if(m.t==='login'&&!me){
      if(++tries>5)return ws.close();
      const n=String(m.name||'').trim(),p=String(m.pass||'');
      if(!/^[\p{L}\p{N}_]{3,16}$/u.test(n)||n in Object.prototype||p.length<6||p.length>64)return send(ws,{t:'err',msg:'الاسم 3 أحرف على الأقل، وكلمة المرور 6 على الأقل'});
      let u=Object.hasOwn(users,n)?users[n]:null;
      if(!u){const salt=crypto.randomBytes(16).toString('hex');u=users[n]={salt,hash:hash(p,salt),friends:[]};dirty=true}
      else if(u.hash!==hash(p,u.salt))return send(ws,{t:'err',msg:'كلمة المرور غلط أو الاسم مأخوذ'});
      if(online.has(n))return send(ws,{t:'err',msg:'الحساب مفتوح من جهاز ثاني'});
      me=n;online.set(n,ws);send(ws,{t:'ok',blocks});
      online.forEach((_,k)=>friends(k));
      return;
    }
    if(!me)return;
    if(m.t==='pos'&&[m.x,m.z,m.r].every(Number.isFinite))all({t:'pos',name:me,x:m.x,z:m.z,r:m.r,car:!!m.car},ws);
    if(m.t==='block'&&/^-?\d{1,2},\d{1,2},-?\d{1,2}$/.test(m.k)){
      const c=Number.isInteger(m.c)&&m.c>=0&&m.c<5?m.c:null;
      if(c===null)delete blocks[m.k];else if(Object.keys(blocks).length<20000)blocks[m.k]=c;else return;
      dirty=true;all({t:'block',k:m.k,c},ws);
    }
    if(m.t==='add'){const f=String(m.name);
      if(f!==me&&Object.hasOwn(users,f)&&!users[me].friends.includes(f)){users[me].friends.push(f);dirty=true;friends(me)}
      else send(ws,{t:'note',msg:'ما في لاعب بهذا الاسم أو مضاف من قبل'});}
  });
  ws.on('close',()=>{clearInterval(timer);if(me){online.delete(me);all({t:'bye',name:me});online.forEach((_,k)=>friends(k))}});
});
server.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
