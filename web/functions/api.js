import {accounts,branches} from "../src/branches.js";
import {normalizeState,isDate} from "../src/model.js";

const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
const bytes=s=>new TextEncoder().encode(s);
const digest=async s=>hex(await crypto.subtle.digest("SHA-256",bytes(s)));
async function derive(secret,salt){
  const key=await crypto.subtle.importKey("raw",bytes(secret),"PBKDF2",false,["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:bytes(salt),iterations:100000},key,256));
}
const reply=(body,status=200,cookie)=>Response.json(body,{status,headers:{
  "Cache-Control":"private, no-store",...(cookie?{"Set-Cookie":cookie}:{})
}});
const error=(status,message)=>reply({error:message},status);
const cookie=(token,age)=>"__Host-cp="+token+"; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age="+age;
async function init(db,q){
  await db.batch([
    q("CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, salt TEXT, pwd TEXT, invite TEXT, until_ms INTEGER, blocked INTEGER DEFAULT 0, rev INTEGER DEFAULT 0)"),
    q("CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, id TEXT, rev INTEGER, expires INTEGER)"),
    q("CREATE TABLE IF NOT EXISTS coverage(branch TEXT PRIMARY KEY,start TEXT,finish TEXT)"),
    q("CREATE TABLE IF NOT EXISTS records(branch TEXT PRIMARY KEY,version INTEGER,data TEXT)"),
    q("CREATE TABLE IF NOT EXISTS attempts(ip TEXT PRIMARY KEY,n INTEGER,expires INTEGER)"),
    q("INSERT OR IGNORE INTO users(id,invite,until_ms) VALUES('Admin',?,?)",random(),Date.now()+7*86400000),
    ...accounts.slice(0,-1).map(id=>q("INSERT OR IGNORE INTO users(id) VALUES(?)",id))
  ]);
}
export async function onRequest({request:r,env:{DB:db}}){
 try{
  const origin=new URL(r.url).origin;
  if(origin!=="https://conferentepro.pages.dev"||r.method!=="POST"||r.headers.get("Origin")!==origin||
    r.headers.get("Content-Type")!=="application/json")return error(403,"Origem inválida.");
  if(!db)return error(503,"Banco indisponível.");
  const b=await r.json(),{op,id,branch}=b,now=Date.now();
  const q=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
  try{await q("SELECT id FROM users WHERE id='Admin'").first()}
  catch(e){if(!String(e).includes("no such table"))throw e;await init(db,q)}
  const token=await digest(r.headers.get("Cookie")?.match(/(?:^|; *)__Host-cp=([a-f0-9]{48})(?:;|$)/)?.[1]||"");
  if(op==="logout"){
    await q("DELETE FROM sessions WHERE token=?",token).run();
    return reply({},200,cookie("",0));
  }
  if(op==="login"){
    if(!accounts.includes(id)||typeof b.secret!=="string"||!/^[a-f0-9]{64}$/.test(b.secret))return error(400,"Dados inválidos.");
    const ip=await digest(r.headers.get("CF-Connecting-IP")||"unknown");
    const attempt=await q("INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET n=CASE WHEN expires<=? THEN 1 ELSE n+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING n",ip,now+600000,now,now).first();
    if(attempt.n>15)return error(429,"Muitas tentativas. Aguarde 10 minutos.");
    const u=await q("SELECT * FROM users WHERE id=?",id).first();
    const denied=error(403,"Confira a conta, a senha ou o código de ativação.");
    if(!u||u.blocked)return denied;
    if(!u.pwd){
      if(!u.invite||u.invite!==b.code||u.until_ms<=now)return denied;
      const salt=random(),pwd=await derive(b.secret,salt);
      if(!(await q("UPDATE users SET salt=?,pwd=?,invite=NULL,until_ms=NULL WHERE id=? AND invite=? AND rev=? AND blocked=0",salt,pwd,id,u.invite,u.rev).run()).meta.changes)return denied;
    }else if(b.code||await derive(b.secret,u.salt)!==u.pwd)return denied;
    const raw=random(),age=id==="Admin"?43200:2592000;
    await db.batch([q("DELETE FROM attempts WHERE expires<=?",now),q("DELETE FROM sessions WHERE expires<=? OR token=?",now,token),
      q("INSERT INTO sessions VALUES(?,?,?,?)",await digest(raw),id,u.rev,now+age*1000)]);
    return reply({},200,cookie(raw,age));
  }
  const user=await q("SELECT s.id FROM sessions s JOIN users u ON u.id=s.id AND u.rev=s.rev WHERE s.token=? AND s.expires>? AND u.blocked=0",token,now).first();
  if(!user||!accounts.includes(user.id)||(id&&user.id!==id))return error(401,"Entre novamente.");
  const admin=user.id==="Admin",ferista=user.id==="Ferista";
  const today=new Date(now-14400000).toISOString().slice(0,10);
  if(op==="manage"){
    const target=b.target;
    if(!admin||id!=="Admin"||!accounts.includes(target)||target==="Admin")return error(403,"Acesso negado.");
    let code;
    if(b.action==="invite"){
      code=random().slice(0,24);
      await q("UPDATE users SET pwd=NULL,salt=NULL,invite=?,until_ms=?,blocked=0,rev=rev+1 WHERE id=?",code,now+86400000,target).run();
    }else if(b.action==="block"){
      await q("UPDATE users SET blocked=1,invite=NULL,rev=rev+1 WHERE id=?",target).run();
    }else if(branches.includes(target)&&b.action==="grant"&&isDate(b.start)&&isDate(b.finish)&&b.start<=b.finish&&b.finish>=today){
      await q("INSERT OR REPLACE INTO coverage VALUES(?,?,?)",target,b.start,b.finish).run();
    }else if(branches.includes(target)&&b.action==="revoke"){
      await q("DELETE FROM coverage WHERE branch=?",target).run();
    }else return error(400,"Confira a filial e o período.");
    return reply({code});
  }
  if(op==="panel"&&admin)return reply({users:(await q("SELECT id,blocked,pwd IS NOT NULL AS active,until_ms,start,finish FROM users LEFT JOIN coverage ON branch=id WHERE id!='Admin' ORDER BY id").all()).results});
  const allowed=ferista?(await q("SELECT branch FROM coverage JOIN users ON id=branch WHERE blocked=0 AND start<=? AND finish>=? ORDER BY branch",today,today).all()).results.map(x=>x.branch).filter(x=>branches.includes(x)):admin?branches:[user.id];
  if(op==="session")return reply({id:user.id,allowed});
  if(id!==user.id||!allowed.includes(branch))return error(403,"Filial sem autorização.");
  if(op==="read"){
    const row=await q("SELECT version,data FROM records WHERE branch=?",branch).first();
    return reply({version:row?.version||0,state:row&&JSON.parse(row.data)});
  }
  if(op==="write"&&Number.isSafeInteger(b.version)&&b.version>=0){
    let data;
    try{const {tasks,cd}=normalizeState(b.state);data=JSON.stringify({schema:1,tasks,cd})}catch{return error(400,"Registros inválidos.")}
    if(bytes(data).length>1500000)return error(413,"Limite da filial atingido. Exporte um backup.");
    const result=await (b.version===0?q("INSERT OR IGNORE INTO records VALUES(?,1,?)",branch,data):
      q("UPDATE records SET version=version+1,data=? WHERE branch=? AND version=?",data,branch,b.version)).run();
    if(!result.meta.changes)return error(409,"Outra pessoa salvou primeiro. Copie seu rascunho e recarregue.");
    return reply({version:b.version+1});
  }
  return error(400,"Ação inválida.");
 }catch(e){console.error(e.name);return error(503,"Falha de conexão com o banco. Tente novamente.")}
}
