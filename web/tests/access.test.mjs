import test from "node:test";
import assert from "node:assert/strict";
import {onRequest} from "../functions/api.js";
import {branches} from "../src/branches.js";
test("isolamento, ativação, cobertura e revogação",async t=>{
  const {DatabaseSync}=await import("node:sqlite").catch(()=>({}));
  if(!DatabaseSync)return t.skip("Requer Node 22.13+");
  const db=new DatabaseSync(":memory:");
  const DB={prepare(sql){
    const s=()=>db.prepare(sql);let a=[];
    return {bind(...args){a=args;return this},first:()=>s().get(...a)||null,run:()=>({meta:s().run(...a)}),all:()=>({results:s().all(...a)})};
  },batch:xs=>xs.map(x=>x.run())};
  const origin="https://conferentepro.pages.dev";
  function client(id){
    let cookie="";
    return async(op,args={},expected=200)=>{
      const request=new Request(origin+"/api",{method:"POST",headers:{origin,cookie,"Content-Type":"application/json"},body:JSON.stringify({op,id,...args})});
      const r=await onRequest({request,env:{DB}});
      if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
      assert.equal(r.status,expected,op);
      return r.json();
    };
  }
  const adm=client("Admin"),user=client("PVH01"),sub=client("Ferista"),secret="a".repeat(64),branch="PVH01";
  assert.equal(branches.length,23);
  await adm("session",{},401);
  await adm("login",{secret},403);
  await adm("login",{secret,code:db.prepare("SELECT invite FROM users WHERE id='Admin'").get().invite});
  assert.equal((await adm("panel")).users.length,24);
  for(const target of ["PVH07","PVH13","PVH15","PVH17","PVH20"])await adm("manage",{action:"invite",target},403);
  const {code}=await adm("manage",{action:"invite",target:branch});
  await user("login",{code,secret});
  await user("login",{code,secret},403);
  await user("read",{branch:"PVH02"},403);
  await user("panel",{},403);
  const update={branch,version:0,state:{schema:1,tasks:[],cd:{"2026-12":{notes:"teste"}}}};
  await user("write",update);
  await user("write",update,409);
  await sub("login",{secret,...await adm("manage",{action:"invite",target:"Ferista"})});
  await sub("read",{branch},403);
  await adm("manage",{action:"grant",target:branch,start:"2020-01-01",finish:"2099-01-01"});
  assert.equal((await sub("read",{branch})).state.cd["2026-12"].notes,"teste");
  await adm("manage",{action:"revoke",target:branch});
  await sub("write",{...update,version:1},403);
  await user("logout");
  await user("session",{},401);
  await user("login",{secret});
  await adm("manage",{action:"block",target:branch});
  await user("read",{branch},401);
  db.close();
});
