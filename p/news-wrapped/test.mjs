import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MONTHS, REGIONS, TOPICS, selectStories, counts, safeUrl, readState, SAVED_KEY, toggleSaved } from './model.mjs';

const data = JSON.parse(readFileSync(new URL('./news.json', import.meta.url),'utf8'));
const all = data.stories;
const empty = readState(new URLSearchParams());

test('a broad sourced snapshot covers all twelve months without future entries',()=>{
  assert.ok(all.length >= 1000);
  assert.equal(data.pages.length,12);
  assert.equal(new Set(all.map(s=>s.id)).size,all.length);
  assert.equal(all[0].date,'2026-01-01');
  assert.equal(all.at(-1).date,data.through);
  assert.ok(data.through <= data.generatedAt.slice(0,10));
  const mc = counts(all,'month');
  for (let m=1;m<=12;m++) {
    assert.ok(mc[m]>=100, MONTHS[m-1]);
    const page=data.pages.find(p=>p.month===m);
    assert.equal(page.entries,mc[m]);
    assert.match(page.revision,/^https:\/\/en\.wikipedia\.org\/w\/index\.php\?.*oldid=\d+/);
  }
  assert.equal(data.license,'CC BY-SA 4.0');
});
test('every dispatch has real source pointers, full text, recognized tags, and a dated origin',()=>{
  for(const s of all){
    assert.match(s.id,/^[a-f0-9]{14}$/);
    assert.ok(s.date>='2026-01-01'&&s.date<=data.through);
    assert.ok(s.summary.length>=35);
    assert.ok(TOPICS.includes(s.topic), s.topic);
    assert.ok(s.regions.length && s.regions.every(r=>REGIONS.includes(r)));
    assert.ok(s.sources.length);
    for(const source of s.sources){assert.ok(source.name);assert.ok(safeUrl(source.url));}
    assert.match(s.archive,/^https:\/\/en\.wikipedia\.org\/wiki\/Portal:Current_events\/.*_2026#2026_/);
  }
});
test('filters combine and search includes publishers and context',()=>{
  const state={...empty,month:'4',region:'North America',topic:'Science & technology',q:'Artemis NASA'};
  const result=selectStories(all,state);
  assert.ok(result.length>0);
  assert.ok(result.every(s=>s.date.startsWith('2026-04')&&s.regions.includes('North America')&&s.topic===state.topic&&/Artemis/i.test(s.summary)));
  assert.ok(selectStories(all,{...empty,q:'Reuters'}).every(s=>s.sources.some(src=>/Reuters/i.test(src.name))||/Reuters/i.test(s.summary+' '+s.context.join(' '))));
  assert.equal(selectStories(all,{...state,q:'thisisnotanewssearchterm'}).length,0);
});
test('saved-only filters do not leak unsaved items; pagination order is stable',()=>{
  const picked=all[10];
  assert.deepEqual(selectStories(all,{...empty,saved:true},new Set([picked.id])),[picked]);
  assert.equal(selectStories(all,{...empty,saved:true},new Set()).length,0);
  const newest=selectStories(all,empty), oldest=selectStories(all,{...empty,sort:'oldest'});
  assert.equal(newest[0].date,data.through);
  assert.equal(oldest[0].date,'2026-01-01');
  assert.equal(new Set(newest.map(s=>s.id)).size,all.length);
});
test('malformed URL filters and unsafe source schemes are rejected',()=>{
  const state=readState(new URLSearchParams('month=13&region=Atlantis&topic=bad&saved=false&sort=bad'));
  assert.deepEqual(state,empty);
  assert.equal(readState(new URLSearchParams('month=12&saved=1')).month,'12');
  assert.equal(safeUrl('javascript:alert(1)'),'');
  assert.equal(safeUrl('data:text/html,test'),'');
  assert.equal(safeUrl('not-a-url'),'');
});
test('nested extraction preserves reporting and excludes unsourced and future entries',()=>{
  execFileSync('python3',[fileURLToPath(new URL('./test-import.py',import.meta.url))],{stdio:'pipe'});
});

test('stale tabs preserve each other’s bookmarks and blocked storage remains usable',()=>{
  const valid = new Set(['a','b']);
  let value = '[]';
  const storage = {getItem:key=>{assert.equal(key,SAVED_KEY);return value;},setItem:(key,v)=>{assert.equal(key,SAVED_KEY);value=v;}};
  const tabA = toggleSaved(new Set(),'a',storage,valid);
  const tabB = toggleSaved(new Set(),'b',storage,valid);
  assert.deepEqual(new Set(JSON.parse(value)),new Set(['a','b']));
  assert.deepEqual(tabB.ids,new Set(['a','b']));
  toggleSaved(tabA.ids,'a',storage,valid);
  assert.deepEqual(JSON.parse(value),['b']);
  const blocked = {getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('blocked');}};
  const fallback = toggleSaved(new Set(['a']),'b',blocked,valid);
  assert.deepEqual(fallback.ids,new Set(['a','b']));
  assert.equal(fallback.persisted,false);
  const readOnly = {getItem:()=> '[]',setItem:()=>{throw Error('quota');}};
  const first = toggleSaved(new Set(),'a',readOnly,valid);
  const second = toggleSaved(first.ids,'b',readOnly,valid);
  assert.deepEqual(second.ids,new Set(['a','b']));
  const removed = toggleSaved(second.ids,'a',readOnly,valid);
  assert.deepEqual(removed.ids,new Set(['b']));
  const staleWithA = {getItem:()=> '["a"]',setItem:()=>{throw Error('quota');}};
  const noResurrection = toggleSaved(removed.ids,'b',staleWithA,valid);
  assert.deepEqual(noResurrection.ids,new Set());
});
