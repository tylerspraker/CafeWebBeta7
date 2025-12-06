/* Hardened site: fetch with inline fallback + all features */
const DATA_URL = "./data/menu_allergens.json";

function slugify(s){return String(s||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");}
const $=(q,c=document)=>c.querySelector(q), $$=(q,c=document)=>[...c.querySelectorAll(q)];
function h(t,p={},...children){const e=document.createElement(t);for(const [k,v] of Object.entries(p)){if(k==="class")e.className=v;else if(k==="aria-pressed")e.setAttribute("aria-pressed",String(v));else if(k.startsWith("aria-")||k==="role"||k==="id"||k==="title"||k==="href")e.setAttribute(k,v);else if(k==="onClick")e.addEventListener("click",v);else e[k]=v;}for(const ch of children.flat()){if(ch==null)continue;e.appendChild(typeof ch==="string"?document.createTextNode(ch):ch);}return e;}
function groupByCategory(items){const m=new Map();for(const it of items){const k=it.category||"Uncategorized";if(!m.has(k))m.set(k,[]);m.get(k).push(it);}for(const [k,a] of m)a.sort((x,y)=>x.item.localeCompare(y.item));return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0]));}
function reasonLabel(code){if(code==="modifiable")return "can be modified to avoid allergen";if(code==="cross")return "contains allergen because of cross contamination";if(code==="cannot")return "cannot be modified to avoid allergen";return null;}

function accordion(title, items, badgeClass, reasonGetter){
  if(!items.length) return null;
  let open=true;
  const btn=h("button",{class:"acc-btn",role:"button","aria-expanded":open,onClick:()=>{
    open=!open; btn.setAttribute("aria-expanded", String(open)); content.style.display=open?"":"none"; caret.textContent=open?"▾":"▸";
  }}, title, h("span",{id:""},"▾"));
  const caret=btn.lastChild;
  const content=h("div",{class:"acc-content"});
  for(const it of items){
    const chip=h("div",{class:`badge ${badgeClass}`});
    let titleAttr=null, shortText="";
    if(reasonGetter){
      const info=reasonGetter(it);
      if(info){ if(typeof info==="object"){ titleAttr=info.tooltip||""; shortText=info.inline||""; } else { titleAttr=info; shortText=info; } }
    }
    const link=h("a",{href:"#item/"+slugify(it.item),title:"View details for "+it.item}, it.item);
    chip.appendChild(link);
    if(shortText){
      chip.appendChild(document.createTextNode(" * "));
      const em=document.createElement("em"); em.textContent=shortText; chip.appendChild(em);
    }
    if(titleAttr) chip.setAttribute("title", titleAttr);
    content.appendChild(chip);
  }
  return h("div",{class:"accordion"}, h("div",{class:"acc-item"}, btn, content));
}

function renderLists(container,title,items,badgeClass,reasonGetter){
  const card=h("section",{class:"card"});
  card.appendChild(h("h2",{}, title, h("span",{class:"count"}, ` ${items.length} items`)));
  const section=h("div",{class:"section"});
  const groups=groupByCategory(items);
  for(const [cat,list] of groups){
    const acc=accordion(cat,list,badgeClass,reasonGetter);
    if(acc) section.appendChild(acc);
  }
  if(!items.length){
    section.appendChild(h("p",{class:"section muted"},"No items."));
  }
  card.appendChild(section);
  container.appendChild(card);
}

function listLabel(sel){if(sel.size===0)return"";const a=[...sel];return a.length===1?a[0]:a.slice(0,-1).join(", ")+" + "+a[a.length-1];}

async function loadData(){
  try{
    const res = await fetch(DATA_URL, {cache:"no-store"});
    if(!res.ok) throw new Error("fetch failed: " + res.status);
    const data = await res.json();
    if(!data || !Array.isArray(data.items) || !Array.isArray(data.allergens)) throw new Error("invalid data file");
    return data;
  }catch(e){
    const tag = document.getElementById("INLINE_DATA");
    if(tag){
      try{
        const inline = JSON.parse(tag.textContent||"{}");
        if(inline && Array.isArray(inline.items) && Array.isArray(inline.allergens)) return inline;
      }catch(_){}
    }
    throw e;
  }
}

async function main(){
  $("#year").textContent = new Date().getFullYear();
  let data;
  try {
    data = await loadData();
  } catch(err){
    const mount=$("#app");
    mount.innerHTML="";
    mount.appendChild(h("div",{class:"error"}, "Failed to load data file. Using inline fallback failed as well. Please ensure ", h("code",{},"data/menu_allergens.json"), " exists."));
    return;
  }

  // Remove any "Print Date..." rows
  if(Array.isArray(data.items)){ data.items = data.items.filter(x => !/^\s*print\s+date\b/i.test(x.item||"")); }

  const state = {
    allergens: data.allergens || [],
    items: data.items || [],
    selected: new Set(),
    query: ""
  };

  const bySlug=new Map(); for(const it of state.items){ bySlug.set(slugify(it.item), it); }

  // Pills
  const btnWrap=$("#allergenButtons");
  function rebuildButtons(){
    btnWrap.innerHTML="";
    const clear=h('button',{id:'clearFiltersBtn',class:'pill focus-ring',role:'button',title:'Clear all filters',onClick:()=>{state.selected.clear(); rebuildButtons(); renderOrRoute();}},'Clear all');
    if(state.selected.size===0){ clear.setAttribute('disabled','true'); clear.style.opacity='0.5'; clear.style.cursor='not-allowed'; }
    btnWrap.appendChild(clear);
    for(const a of state.allergens){
      const pressed=state.selected.has(a);
      const btn=h("button",{class:"pill focus-ring",role:"button","aria-pressed":pressed,title:pressed?"Remove filter":"Add filter",onClick:()=>{
        if(state.selected.has(a)) state.selected.delete(a); else state.selected.add(a);
        rebuildButtons(); renderOrRoute();
      }}, a);
      if(pressed) btn.setAttribute("aria-pressed","true");
      btnWrap.appendChild(btn);
    }
  }

  // Search + suggestions
  const search=$("#search");
  const suggBox=document.createElement("div"); suggBox.className="suggestions"; suggBox.style.display="none"; document.getElementById("searchWrap").appendChild(suggBox);
  let suggIndex=-1;
  function buildSuggestions(){
    const q=state.query.trim();
    if(!q){ suggBox.style.display="none"; suggBox.innerHTML=""; return; }
    const ql=q.toLowerCase();
    const results=state.items.filter(x=>x.item.toLowerCase().includes(ql)).slice(0,8);
    if(!results.length){ suggBox.style.display="none"; suggIndex=-1; suggBox.innerHTML=""; return; }
    suggBox.innerHTML="";
    const safe=q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    for(const it of results){
      const hl=it.item.replace(new RegExp(safe,"ig"), m=>`<em>${m}</em>`);
      const el=document.createElement("div");
      el.className="sugg-item"; el.setAttribute("role","option");
      el.innerHTML=`<span>${hl}<span class="sugg-cat">• ${it.category||"Uncategorized"}</span></span>`;
      el.addEventListener("mousedown",(ev)=>{ev.preventDefault(); goToItem(it);});
      suggBox.appendChild(el);
    }
    suggIndex=-1; suggBox.style.display="";
  }
  search.addEventListener("input",(e)=>{ state.query=e.target.value.toLowerCase(); buildSuggestions(); renderOrRoute(); });
  search.addEventListener("keydown",(e)=>{
    const items=[...suggBox.children];
    if(e.key==="ArrowDown"){e.preventDefault(); if(items.length){suggIndex=(suggIndex+1)%items.length; updateActive();}}
    else if(e.key==="ArrowUp"){e.preventDefault(); if(items.length){suggIndex=(suggIndex-1+items.length)%items.length; updateActive();}}
    else if(e.key==="Enter"){ if(suggIndex>=0 && items[suggIndex]){ items[suggIndex].dispatchEvent(new MouseEvent("mousedown")); } else if(state.query.trim()){ const pick=state.items.find(x=>x.item.toLowerCase()===state.query.trim().toLowerCase()); if(pick) goToItem(pick);} }
    else if(e.key==="Escape"){ suggBox.style.display="none"; }
    function updateActive(){ items.forEach((el,i)=> el.setAttribute("aria-selected", i===suggIndex ? "true" : "false")); }
  });

  function goToItem(it){ location.hash = "#item/" + slugify(it.item); suggBox.style.display="none"; }

  // Filtering helpers
  function hasPresent(it,a){ return it.allergens?.[a]?.present === true; }
  function isFree(it,a){ return it.allergens?.[a]?.present === false; }

  function containsReasonInfo(it){
    const sel=[...state.selected]; const parts=[]; let hasMod=false, hasCross=false;
    for(const a of sel){
      const cell=it.allergens?.[a];
      if(cell?.present===true){
        const rcode=cell?.reason||null;
        const label = rcode==="modifiable" ? "can be modified to avoid allergen"
                    : rcode==="cross" ? "contains allergen because of cross contamination"
                    : rcode==="cannot" ? "cannot be modified to avoid allergen" : null;
        if(label) parts.push(a+": "+label);
        if(rcode==="modifiable") hasMod=true;
        if(rcode==="cross") hasCross=true;
      }
    }
    const inline=[];
    if(hasMod) inline.push("can be modified to avoid allergen");
    if(hasCross) inline.push("contains allergen because of cross contamination");
    return { tooltip: parts.length? parts.join("; ") : null, inline: inline.join("; ") };
  }

  function splitItems(items){
    if(state.selected.size===0) return {contains:[], free:[]};
    const sel=[...state.selected];
    const contains = items.filter(x => sel.some(a => hasPresent(x,a)));
    const free     = items.filter(x => sel.every(a => isFree(x,a)));
    return {contains, free};
  }

  function renderListView(){
    const mount=$("#app"); mount.innerHTML="";
    if(!state.allergens.length){
      mount.appendChild(h("div",{class:"error"},"No allergens found in data. Please check the JSON file or sheet."));
      return;
    }
    const items = !state.query ? state.items : state.items.filter(x=>x.item.toLowerCase().includes(state.query) || (x.category||"").toLowerCase().includes(state.query));
    if(state.selected.size===0){
      mount.appendChild(h("div",{class:"card"}, h("h2",{},"Pick allergen(s)"), h("div",{class:"section"},
        h("p",{class:"muted"},"Tap one or more allergen buttons to see items that contain ANY of them vs items that are free of ALL of them—grouped by category.")
      )));
      return;
    }
    const split = splitItems(items);
    const selLabel = listLabel(state.selected);

    // Legend
    const legendCard=h("div",{class:"card"});
    const legendSec=h("div",{class:"section"});
    legendSec.innerHTML='<p class="muted">Items marked with <strong>*</strong> include inline notes in <em>italics</em>: <em>can be modified to avoid allergen</em> or <em>contains allergen because of cross contamination</em>.</p>';
    legendCard.appendChild(legendSec);
    mount.appendChild(legendCard);

    const grid=h("div",{class:"columns"});
    renderLists(grid, `Contains (any): ${selLabel}`, split.contains, "yes", containsReasonInfo);
    renderLists(grid, `Free of (all): ${selLabel}`, split.free, "no", null);
    mount.appendChild(grid);
  }

  function renderItemDetail(slug){
    const it = bySlug.get(slug);
    const mount=$("#app"); mount.innerHTML="";
    if(!it){ mount.appendChild(h('div',{class:'card'}, h('h2',{},'Item not found'), h('div',{class:'section'}, 'Please check the name.'))); return; }
    const card=h('div',{class:'card'});
    card.appendChild(h('h2',{}, it.item, h('span',{class:'count'}, ` ${it.category || 'Uncategorized'}`)));
    const sec=h('div',{class:'section'});
    sec.appendChild(h('a',{href:'#', class:'back-link'}, '← Back to list'));
    const table=h('table',{class:'table', role:'table'});
    const thead=h('thead',{}, h('tr',{}, h('th',{},'Allergen'), h('th',{},'Status')));
    const tbody=h('tbody',{});
    for(const a of state.allergens){
      const cell=it.allergens?.[a];
      const present=cell?.present===true;
      const reasonText = reasonLabel(cell?.reason||null);
      const badgeClass = present ? 'badge contain' : (cell?.present===false ? 'badge free' : 'badge');
      if(present && reasonText){
        const row=h('tr',{});
        row.appendChild(h('td',{}, a));
        const td=h('td',{});
        const span=h('span',{class:badgeClass});
        span.appendChild(document.createTextNode('Contains * '));
        const em=document.createElement('em'); em.textContent=reasonText; span.appendChild(em);
        td.appendChild(span); row.appendChild(td); tbody.appendChild(row);
      } else {
        const status = present ? 'Contains' : (cell?.present===false ? 'Free' : 'Unknown');
        tbody.appendChild(h('tr',{}, h('td',{}, a), h('td',{}, h('span',{class:badgeClass}, status))));
      }
    }
    table.appendChild(thead); table.appendChild(tbody);
    sec.appendChild(table); card.appendChild(sec); mount.appendChild(card);
  }

  function route(){ const m=(location.hash||'').match(/^#item\/([a-z0-9\-]+)$/i); if(m){ renderItemDetail(m[1]); return; } renderListView(); }
  function renderOrRoute(){ route(); }
  window.addEventListener('hashchange', route);
  rebuildButtons();
  route();
}

main().catch(err=>{
  const mount=document.getElementById("app");
  mount.innerHTML="";
  mount.appendChild(h("div",{class:"error"},"Unexpected error: ", String(err)));
});
