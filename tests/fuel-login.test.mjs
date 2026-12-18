import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../fuel-auth.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

async function screen(){
  const nodes={},timers=[],events={};
  for(const [,id] of html.matchAll(/ id="([^"]+)"/g)){
    nodes[id]={hidden:false,disabled:false,addEventListener(name,fn){events[id+name]=fn;}};
  }
  const auth={currentUser:null};
  let starts=0;
  const env={
    window:{init(){starts++;}},location:{},document:{body:{classList:{add(){},remove(){}}},
      getElementById:id=>nodes[id],querySelector:()=>nodes.app??={},querySelectorAll:()=>[]},
    getApps:()=>[{}],getApp:()=>({}),getAuth:()=>auth,GoogleAuthProvider:class{setCustomParameters(){}},
    setPersistence:async()=>{throw Error('storage unavailable');},indexedDBLocalPersistence:{},browserLocalPersistence:{},
    onIdTokenChanged:(_,fn)=>{env.handler=fn;},setTimeout:fn=>timers.push(fn),clearTimeout(){},
  };
  vm.createContext(env);
  await vm.runInContext('(async()=>{'+source.slice(source.indexOf('const app ='))+';return OWNER})()',env)
    .then(id=>{env.owner=id;});
  await env.handler(null);
  return {nodes,timers,env,auth,starts:()=>starts,login:events['fuel-sign-inclick']};
}
test('blocked popup offers recovery with no navigation; retry accepts a verified Google owner',async()=>{
  const {nodes,env,login,auth,starts}=await screen();
  assert.doesNotMatch(source,/signInWithRedirect|getRedirectResult/);
  nodes['fuel-recovery'].hidden=true;
  env.signInWithPopup=async()=>{throw {code:'auth/popup-blocked'};};
  await login();
  assert.equal(nodes['fuel-recovery'].hidden,false);
  assert.match(nodes['fuel-auth-status'].textContent,/blocked/);
  assert.equal(nodes['fuel-sign-in'].disabled,false);
  assert.equal(starts(),0);
  auth.currentUser={uid:env.owner,emailVerified:true,getIdTokenResult:async()=>({claims:{firebase:{sign_in_provider:'google.com'}}})};
  env.signInWithPopup=async()=>({user:auth.currentUser});
  await login();
  await env.handler(auth.currentUser);
  assert.equal(starts(),1);
  assert.equal(nodes['fuel-auth-panel'].hidden,true);
});
test('interrupted window can retry but cannot unlock the dashboard',async()=>{
  const {nodes,timers,env,login,starts,auth}=await screen();
  env.signInWithPopup=()=>new Promise(()=>{});
  void login();
  assert.equal(nodes['fuel-sign-in'].disabled,true);
  timers.at(-1)();
  assert.equal(nodes['fuel-sign-in'].disabled,false);
  auth.currentUser={uid:'other',emailVerified:true};
  await env.handler(auth.currentUser);
  assert.equal(starts(),0);
  assert.equal(nodes['fuel-auth-panel'].hidden,false);
});
