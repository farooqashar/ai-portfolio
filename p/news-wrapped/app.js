import { MONTHS, REGIONS, TOPICS, selectStories, counts, safeUrl, readState, SAVED_KEY, toggleSaved } from './model.mjs';
import { createMotion } from './motion.mjs';
import { FEATURE_ART } from './feature-art.mjs';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => n.toLocaleString('en-US');
const prettyDate = value => new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', {month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
const shortDate = value => new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', {month:'short',day:'numeric',timeZone:'UTC'});
const colors = ['#9b3b30','#65548b','#356d79','#ab6d34','#8a7630','#46735d','#6b7e35','#8a5364','#8c5c37','#397276'];
const bookmark = '<svg viewBox="0 0 18 21" aria-hidden="true"><path d="M3 2h12v17l-6-4-6 4V2z" stroke-width="1.3"/></svg>';
const STORAGE_KEY = SAVED_KEY;
const motion = createMotion();
let data, stories = [], byId, state = readState(new URLSearchParams(location.search)), shown = 24, filtered = [], monthCounts, saved = new Set(), recapIndex = 0, highlights = [];
let toastTimer, searchTimer;
let activeStory = null;

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 2800);
}
function syncUrl() {
  const url = new URL(location.href);
  for (const key of ['q','month','region','topic','saved','sort']) url.searchParams.delete(key);
  for (const [key,value] of Object.entries(state)) if (value && !(key === 'sort' && value === 'newest')) url.searchParams.set(key, value === true ? '1' : value);
  history.replaceState(null, '', url);
}
function setState(patch, scroll = false) {
  const active = document.activeElement;
  const focusKey = ['data-topic','data-region','data-clear'].find(key=>active.hasAttribute(key));
  const focusValue = focusKey ? active.getAttribute(focusKey) : null;
  state = {...state, ...patch};
  shown = 24;
  render();
  if (!active.isConnected && (focusKey || active.hasAttribute('data-reset'))) {
    const replacement = focusKey ? [...document.querySelectorAll('['+focusKey+']')].find(el=>el.getAttribute(focusKey)===focusValue) : null;
    const origin = focusKey === 'data-clear' ? {
      month:$('#month-select'), region:document.querySelector('[data-region=""]'),
      topic:document.querySelector('[data-topic=""]'), q:$('#search'), saved:$('#saved-filter')
    }[focusValue] : null;
    (replacement || origin || $('#reset')).focus();
  }
  syncUrl();
  if (scroll) $('#archive').scrollIntoView({behavior: motion.scrollBehavior()});
}
function saveButton(story) {
  return '<button type="button" class="save-button" data-save="'+story.id+'" aria-pressed="'+saved.has(story.id)+'" aria-label="'+(saved.has(story.id) ? 'Unsave' : 'Save')+' dispatch: '+esc(story.headline)+'">'+bookmark+'</button>';
}
function sourceLink(source, css = '') {
  const href = safeUrl(source.url);
  return href ? '<a class="'+css+'" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(source.name)+' <span aria-hidden="true">↗</span></a>' : '';
}
function storyCard(s) {
  const color = colors[Math.max(0, TOPICS.indexOf(s.topic))];
  return '<article class="story-card"><div class="story-meta"><span class="topic-label" style="--topic-color:'+color+'">'+esc(s.topic)+'</span><time datetime="'+s.date+'">'+shortDate(s.date)+'</time></div><h3><button type="button" class="story-title" data-story="'+s.id+'">'+esc(s.headline)+'</button></h3><p class="story-context">'+esc(s.context.slice(-2).join(' / ') || s.regions.join(' / '))+'</p><div class="story-bottom">'+sourceLink(s.sources[0], 'story-source')+saveButton(s)+'</div></article>';
}
function render() {
  if (!data) return;
  $('#search').value = state.q;
  $('#month-select').value = state.month;
  $('#sort').value = state.sort;
  $('#saved-filter').setAttribute('aria-pressed', state.saved);
  $('#saved-count').textContent = saved.size;
  const topicCounts = counts(selectStories(stories, {...state, topic:''}, saved), 'topic');
  $('#topic-chips').innerHTML = ['', ...TOPICS].map(t => '<button type="button" class="chip" data-topic="'+esc(t)+'" aria-pressed="'+(state.topic === t)+'">'+esc(t || 'All stories')+'<span>'+fmt(t ? topicCounts[t] || 0 : Object.values(topicCounts).reduce((a,b)=>a+b,0))+'</span></button>').join('');
  const regionalBase = selectStories(stories, {...state, region:''}, saved);
  const regionCounts = counts(regionalBase, 'regions');
  $('#region-filters').innerHTML = ['', ...REGIONS].map(r => '<button type="button" class="region-button" data-region="'+esc(r)+'" aria-pressed="'+(state.region === r)+'">'+esc(r || 'Everywhere')+'<span>'+fmt(r ? regionCounts[r] || 0 : regionalBase.length)+'</span></button>').join('');
  document.querySelectorAll('.month-button').forEach(button => button.setAttribute('aria-pressed', button.dataset.month === state.month));
  filtered = selectStories(stories, state, saved);
  $('#results-count').textContent = fmt(filtered.length) + (filtered.length === 1 ? ' dispatch' : ' dispatches') + (state.month ? ' · '+MONTHS[+state.month-1] : ' · the whole year');
  const badges = [['month',state.month ? MONTHS[+state.month-1] : ''],['region',state.region],['topic',state.topic],['q',state.q ? '“'+state.q+'”' : ''],['saved',state.saved ? 'Saved only' : '']];
  $('#active-filters').innerHTML = badges.filter(([,v])=>v).map(([key,v])=>'<button class="active-filter" type="button" data-clear="'+key+'" aria-label="Remove '+esc(v)+' filter">'+esc(v)+' ×</button>').join('');
  $('#stories').innerHTML = filtered.length ? filtered.slice(0,shown).map(storyCard).join('') : '<div class="empty-state"><h3>'+ (state.saved && !saved.size ? 'Your own little time capsule.' : 'A different perspective?') +'</h3><p>'+ (state.saved && !saved.size ? 'Save dispatches with the bookmark button. They stay in this browser.' : 'No dispatches match these filters. Try a wider search or another month.') +'</p><button type="button" data-reset>Explore the whole archive</button></div>';
  $('#stories').setAttribute('aria-busy', 'false');
  $('#load-more').hidden = filtered.length <= shown;
  $('#shown-count').textContent = filtered.length ? 'Showing '+fmt(Math.min(shown,filtered.length))+' of '+fmt(filtered.length)+' dispatches' : '';
  motion.reveal();
}
function toggleSave(id) {
  if (!byId.has(id)) return;
  const adding = !saved.has(id);
  const focusInDetail = $('#story-dialog').contains(document.activeElement);
  let storage;
  try { storage = localStorage; } catch { /* Browser storage is optional. */ }
  const result = toggleSaved(saved, id, storage, byId);
  saved = result.ids;
  render();
  if (activeStory) renderDetail(byId.get(activeStory));
  const replacement = document.querySelector((focusInDetail ? '#story-detail' : '#stories')+' [data-save="'+id+'"]');
  (replacement || $('#saved-filter')).focus({preventScroll:true});
  toast(result.persisted ? (adding ? 'Saved to your time capsule' : 'Removed from saved dispatches') : 'Saved for this visit only; browser storage is unavailable');
}
function renderDetail(s) {
  const label = s.context.at(-1) || s.topic;
  const related = s.context.length ? stories.filter(other => other.id !== s.id && other.context.some(c => s.context.includes(c))).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3) : [];
  $('#story-detail').innerHTML = '<p class="detail-date">'+prettyDate(s.date)+' / '+esc(s.topic)+'</p><h2 class="detail-title" id="story-title">'+esc(label)+'</h2><p class="detail-region">'+esc(s.regions.join(' · '))+' <span> / automated region tags</span></p><p class="detail-summary">'+esc(s.summary)+'</p>'+(s.context.length > 1 ? '<p class="detail-context">In context: '+esc(s.context.join(' / '))+'</p>' : '')+'<div class="detail-actions"><button type="button" data-save="'+s.id+'">'+(saved.has(s.id)?'Unsave dispatch':'Save dispatch')+'</button><button type="button" data-copy="'+s.id+'">Copy story link ↗</button></div><div class="source-list"><h3>FOLLOW THE REPORTING</h3>'+s.sources.map(src=>sourceLink(src)).join('')+'<a href="'+esc(safeUrl(s.archive))+'" target="_blank" rel="noopener noreferrer">Wikipedia’s dated entry <span aria-hidden="true">↗</span></a></div><p class="detail-foot">Adapted from Wikipedia contributors, CC BY-SA 4.0. Reporting reflects the dated archive entry and may have been revised since. Read the linked sources for context.</p>'+(related.length ? '<div class="related-list"><h3>Keep following the story</h3>'+related.map(other=>'<button type="button" data-story="'+other.id+'">'+esc(other.headline)+'<time datetime="'+other.date+'">'+prettyDate(other.date)+'</time></button>').join('')+'</div>' : '');
}
function openStory(id, updateUrl = true) {
  const s = byId.get(id);
  if (!s) { toast('This dispatch is not in the snapshot'); return; }
  activeStory = id;
  renderDetail(s);
  if (!$('#story-dialog').open) $('#story-dialog').showModal();
  $('#story-dialog').scrollTop = 0;
  if (updateUrl) {
    const url = new URL(location.href); url.searchParams.set('story',id);
    history.replaceState(null,'',url);
  }
}
function clearStoryUrl() {
  activeStory = null;
  const url = new URL(location.href);
  if (url.searchParams.has('story')) { url.searchParams.delete('story'); history.replaceState(null,'',url); }
}
function renderRecap() {
  const month = recapIndex + 1;
  const s = highlights[recapIndex];
  const monthStories = stories.filter(s=>+s.date.slice(5,7)===month);
  const topics = Object.entries(counts(monthStories,'topic')).sort((a,b)=>b[1]-a[1]).slice(0,3);
  $('#recap-progress').innerHTML = MONTHS.map((_,i)=>'<span class="'+(i<=recapIndex?'done':'')+'"></span>').join('');
  $('#recap-content').innerHTML = '<p class="eyebrow">CHAPTER '+String(month).padStart(2,'0')+' / 2026'+(month===12?' · THROUGH DEC 21':'')+'</p><h2 id="recap-title">'+MONTHS[recapIndex]+'.</h2><p class="recap-stat">'+fmt(monthCounts[month])+' dispatches. Many perspectives.</p><p class="recap-topics">Most represented in this month’s archive: '+topics.map(([t,n])=>esc(t)+' ('+fmt(n)+')').join(' · ')+'</p><p class="eyebrow">ONE MOMENT TO REVISIT / '+shortDate(s.date).toUpperCase()+'</p><p class="recap-story">'+esc(s.summary)+'</p><p class="recap-source">'+sourceLink(s.sources[0])+'</p><button class="recap-explore" type="button" data-explore="'+month+'">Explore all '+fmt(monthCounts[month])+' '+MONTHS[recapIndex]+' dispatches ↗</button>';
  $('#recap-prev').disabled = recapIndex === 0;
  $('#recap-next').textContent = recapIndex === 11 ? 'Explore the archive ↗' : 'Next chapter →';
  $('#recap-page').textContent = String(month).padStart(2,'0')+' / 12';
  $('#recap-dialog').scrollTop = 0;
  if ($('.recap-controls').contains(document.activeElement)) {
    const control = document.activeElement.disabled ? $('#recap-next') : document.activeElement;
    control.focus({preventScroll:true});
    control.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  motion.chapter(recapIndex);
}
function chooseHighlights() {
  const ids = ['77d5ef8efc5d64','73e325244b75a0','51557dc50b3755','3d5f5d25089c43','c218805d7dc3a2','00333e7e4bbc97','a61cd752682d6d','76579054483a54','bf04ee7694d591','69c3654af74afa','651ab391900275','070e0fc506973d'];
  highlights = MONTHS.map((_,i)=>byId.get(ids[i]) || stories.find(s=>+s.date.slice(5,7)===i+1));
  const feature = [highlights[0],highlights[3],highlights[6]];
  const labels = ['A new chapter for the euro.','A little closer to the Moon.','The world, on one pitch.'];
  const numbers = ['21','II','02'];
  const captions = ['Bulgaria joins the eurozone','Artemis II takes flight','Spain’s second World Cup title'];
  $('#moments').innerHTML = feature.map((s,i)=>'<button type="button" class="moment-card" data-story="'+s.id+'" aria-label="'+esc(captions[i]+'. '+s.summary)+'"><span class="moment-top"><span>'+esc(s.topic.toUpperCase())+'</span><span>'+shortDate(s.date).toUpperCase()+'</span></span><span class="moment-art" aria-hidden="true">'+FEATURE_ART[i]+'</span><span class="moment-number" aria-hidden="true">'+numbers[i]+'</span><h3>'+labels[i]+'</h3><span class="moment-bottom"><span>'+captions[i]+'</span><span aria-hidden="true">↗</span></span></button>').join('');
}
async function boot() {
  try {
    const response = await fetch('./news.json');
    if (!response.ok) throw new Error('Snapshot unavailable');
    data = await response.json();
    if (!Array.isArray(data.stories) || !data.stories.length || !Array.isArray(data.pages)) throw new Error('Invalid snapshot');
    stories = data.stories.map(s=>({...s,search:[s.summary,...s.context,...s.regions,s.topic,...s.sources.map(x=>x.name)].join(' ').toLocaleLowerCase()}));
    byId = new Map(stories.map(s=>[s.id,s]));
    try { const values = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); if (Array.isArray(values)) saved = new Set(values.filter(id=>byId.has(id))); } catch { /* Storage is optional. */ }
    monthCounts = counts(stories,'month');
    $('#stat-stories').textContent = fmt(stories.length);
    $('#stat-topics').textContent = new Set(stories.map(s=>s.topic)).size;
    const domains = new Set(stories.flatMap(s=>s.sources.map(src=>{try{return new URL(src.url).hostname.replace(/^www\./,'');}catch{return '';}})).filter(Boolean));
    $('#stat-publishers').textContent = fmt(domains.size);
    motion.countStats({'#stat-stories':stories.length, '#stat-topics':new Set(stories.map(s=>s.topic)).size, '#stat-publishers':domains.size});
    $('#scope-line').textContent = 'JAN 1 — DEC 21, 2026 · A SOURCED SNAPSHOT, NOT A LIVE FEED';
    $('#footer-coverage').textContent = 'Snapshot through '+prettyDate(data.through)+'.';
    $('#method-coverage').textContent = fmt(stories.length)+' dispatches from January 1 through '+prettyDate(data.through)+'. Snapshot prepared '+prettyDate(data.generatedAt.slice(0,10))+'.';
    $('#source-pages').innerHTML = data.pages.map(p=>'<a href="'+esc(safeUrl(p.revision))+'" target="_blank" rel="noopener noreferrer">'+MONTHS[p.month-1]+' · '+fmt(p.entries)+' entries ↗</a>').join('');
    const max = Math.max(...Object.values(monthCounts));
    $('#month-chart').innerHTML = MONTHS.map((name,i)=>'<button type="button" class="month-button" data-month="'+(i+1)+'" aria-pressed="false" aria-label="'+name+': '+fmt(monthCounts[i+1] || 0)+' dispatches'+(i===11?', partial month through December 21':'')+'"><span class="month-bar" style="--height:'+((monthCounts[i+1] || 0)/max*162)+'px"><span class="month-count">'+fmt(monthCounts[i+1] || 0)+'</span></span><span class="month-label">'+name.slice(0,3).toUpperCase()+(i===11?'*':'')+'</span></button>').join('');
    $('#month-select').insertAdjacentHTML('beforeend',MONTHS.map((name,i)=>'<option value="'+(i+1)+'">'+name+(i===11?' (through Dec 21)':'')+'</option>').join(''));
    chooseHighlights();
    render();
    $('#start-recap').disabled = false;
    motion.intro();
    const initialStory = new URLSearchParams(location.search).get('story');
    if (initialStory) openStory(initialStory,false);
  } catch (error) {
    console.error('Could not load the news snapshot:',error);
    $('#scope-line').textContent = 'The news snapshot could not be loaded. Please try again.';
    $('#results-count').textContent = 'Archive unavailable';
    $('#stories').setAttribute('aria-busy','false');
    $('#stories').innerHTML = '<div class="error-message">The static news snapshot did not load. Check your connection and <button type="button" data-retry>reload the page</button>, or <a href="https://en.wikipedia.org/wiki/Portal:Current_events" target="_blank" rel="noopener noreferrer">browse the source archive</a>.</div>';
    $('#month-chart').textContent = 'Monthly chapters are unavailable until the snapshot loads.';
  }
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-close')) { button.closest('dialog').close(); return; }
  if (button.hasAttribute('data-method')) { $('#method-dialog').showModal(); return; }
  if (button.hasAttribute('data-retry')) { location.reload(); return; }
  if (!data) return;
  if (button.hasAttribute('data-save')) { toggleSave(button.dataset.save); return; }
  if (button.hasAttribute('data-story')) { openStory(button.dataset.story); return; }
  if (button.hasAttribute('data-topic')) { setState({topic:button.dataset.topic}); return; }
  if (button.hasAttribute('data-region')) { setState({region:button.dataset.region}); return; }
  if (button.hasAttribute('data-month')) { setState({month:button.dataset.month},true); return; }
  if (button.hasAttribute('data-clear')) { setState({[button.dataset.clear]:button.dataset.clear==='saved'?false:''}); return; }
  if (button.hasAttribute('data-reset') || button.id === 'reset') { setState(readState(new URLSearchParams())); return; }
  if (button.hasAttribute('data-explore')) { $('#recap-dialog').close(); setState({month:button.dataset.explore,q:'',topic:'',region:'',saved:false},true); return; }
  if (button.hasAttribute('data-copy')) {
    const url = new URL(location.href); url.searchParams.set('story',button.dataset.copy);
    try { await navigator.clipboard.writeText(url.href); toast('Story link copied'); } catch { toast('Copy the story link from your address bar'); }
    return;
  }
  if (button.id === 'saved-filter') setState({saved:!state.saved});
  if (button.id === 'load-more') { const index = shown; shown += 24; render(); const next = $('#stories').children[index]?.querySelector('[data-story]'); next?.focus({preventScroll:true}); }
  if (button.id === 'start-recap') { recapIndex=0; renderRecap(); $('#recap-dialog').showModal(); }
  if (button.id === 'recap-prev' && recapIndex>0) { recapIndex--; renderRecap(); }
  if (button.id === 'recap-next') { if (recapIndex<11) { recapIndex++; renderRecap(); } else { $('#recap-dialog').close(); setState(readState(new URLSearchParams()),true); } }
});
$('#search').addEventListener('input',event=>{ clearTimeout(searchTimer); const value=event.target.value; searchTimer=setTimeout(()=>setState({q:value}),160); });
$('#month-select').addEventListener('change',event=>setState({month:event.target.value}));
$('#sort').addEventListener('change',event=>setState({sort:event.target.value}));
$('#story-dialog').addEventListener('close',clearStoryUrl);
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}}));
document.addEventListener('keydown',event=>{
  if (event.key==='/' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName) && !document.querySelector('dialog[open]')) {event.preventDefault();$('#search').focus();$('#archive').scrollIntoView();}
  if ($('#recap-dialog').open && !['A','BUTTON'].includes(document.activeElement.tagName)) {
    if(event.key==='ArrowRight')$('#recap-next').click();
    if(event.key==='ArrowLeft')$('#recap-prev').click();
  }
});
window.addEventListener('popstate',()=>{state=readState(new URLSearchParams(location.search));shown=24;render();const id=new URLSearchParams(location.search).get('story');if(id)openStory(id,false);else if($('#story-dialog').open)$('#story-dialog').close();});
boot();
