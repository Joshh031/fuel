import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {validateOperation} from '../supabase/functions/fuel-data/core.mjs';

// Exercise the page's actual auth boundary and date/entry handlers with in-memory records.
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const elements=[];
for(const [,tag] of html.matchAll(/<([a-z0-9]+\b[^<>]*)>/g)){
  const attrs=Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>m.slice(1)));
  const cls=new Set(attrs.class?.split(' ')||[]);
  elements.push({
    attrs,style:{},dataset:{ex:attrs['data-ex'],slot:attrs['data-slot'],fuelView:attrs['data-fuel-view'],viewTarget:attrs['data-view-target'],icon:attrs['data-icon']},
    value:attrs.value||'',classList:{add:(...names)=>names.forEach(n=>cls.add(n)),remove:(...names)=>names.forEach(n=>cls.delete(n)),
      contains:n=>cls.has(n),toggle:(n,t)=>t?cls.add(n):cls.delete(n)},
    setAttribute(k,v){attrs[k]=v},addEventListener(){},insertAdjacentHTML(){},scrollIntoView(){},showModal(){this.open=true},close(){this.open=false},
  });
}
const get=id=>elements.find(el=>el.attrs.id===id);
const find=q=>elements.filter(el=>q.startsWith('.')?el.classList.contains(q.slice(1)):q.slice(1,-1) in el.attrs);
const log=[], rows=[];
let fail=false,duplicate=false;
const context={
  document:{body:elements[0],getElementById:get,querySelector:q=>find(q)[0],querySelectorAll:find,addEventListener(){}},
  window:{scrollTo(){}},navigator:{},location:{search:''},localStorage:{getItem(){},setItem(){}},
  setInterval(){},setTimeout(){},clearTimeout(){},URLSearchParams,confirm(){return duplicate},
  FuelAuth:{request:async op=>{
    validateOperation(op);
    log.push(op);
    if(fail)throw Error('offline');
    if(op.action==='get')return op.table==='meals'?rows.filter(m=>op.filter.includes('date=eq.')?op.filter==='date=eq.'+m.date:true):[];
    if(op.action==='insert'){rows.push(op.data);return [op.data]}
    if(op.action==='delete'){const idx=rows.findIndex(m=>op.filter==='id=eq.'+m.id);assert.ok(idx>=0);return rows.splice(idx,1);}
    return [op.data];
  }}
};
const run=code=>vm.runInContext(code,context);
vm.createContext(context);
run(html.split('<script>')[1].split('</script>')[0]);
const day=run('td()'),prior=run('dateOffset(-1)');
run('init()');
await new Promise(resolve=>setImmediate(resolve));
assert.equal(run('loaded'),true);
assert.equal(get('balance').textContent,'2,100');
assert.equal(get('week-count').textContent,'0 / 21 meals logged');
run('openUsual()');
assert.equal(get('coffee').checked,false);
get('coffee').checked=true;
assert.equal(rows.length,0);
await run('Promise.all([saveUsual(),saveUsual()])');
assert.equal(rows.length,1);
assert.equal(rows[0].date,day);
assert.equal(rows[0].cal,505);
assert.equal(get('balance').textContent,'1,595');
assert.equal(run('calculateProgressStats().calorieAvg'),null);
run('openUsual()');
assert.equal(get('shake').checked,false);
assert.equal(get('coffee').checked,false);
get('coffee').checked=true;
await run('saveUsual()');
assert.equal(rows.length,1);
run('byId("usual").close()');
await run('selectDate(dateOffset(-1))');
run("openLog('dinner');showPick('Dinner',600,40,50,25,5,'dinner')");
assert.match(get('subtotal').textContent,/600 kcal/);
fail=true;
await run('confirmEntry()');
assert.equal(rows.length,1);
assert.equal(run('totals().cal'),0);
assert.ok(run('S.pending'));
fail=false;
await run('confirmEntry()');
assert.equal(rows[1].date,prior);
assert.equal(rows[1].meal_type,'dinner');
assert.equal(get('week-count').textContent,'2 / 21 meals logged');
await run('selectDate(td())');
assert.equal(run('totals().cal'),505);
run("openLog('lunch','history')");
await run('renderHistory()');
run('histAdd(1)');
assert.equal(rows.length,2);
await run('confirmEntry()');
assert.equal(rows[2].meal_type,'lunch');
assert.equal(run('calculateProgressStats().calorieAvg'),null);
run("showPick('Test',480,55,40,17,5)");
await run('confirmEntry()');
assert.equal(run('calculateProgressStats().calorieAvg'),1585);
run('reviewDay();finishReview()');
assert.match(get('review-content').innerHTML,/Large gap · 515 kcal below/);
duplicate=true;
await run('deleteMeal(S.meals.at(-1).id)');
assert.equal(run('totals().cal'),1105);
assert.equal(run('calculateProgressStats().calorieAvg'),null);
assert.equal(get('week-count').textContent,'3 / 21 meals logged');
console.log('Passed: dated reads, presets, opt-in coffee, double taps, duplicates, failed save and retry, backfill, history, trends, day review, removal.');
