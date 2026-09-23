let vocabularySets=[];
let vocabularyOpenSetId="";
let vocabularyPlanSetId="";
let vocabularyContextSetId="";
let vocabularyEditingSetId="";
let vocabularyCreatingKind="set";
let vocabularyCreatingParentId=null;
let vocabularySelectedSetIds=new Set();
let vocabularySelectedWordIds=new Set();
let vocabularyContextWordId="";
let vocabularyCalendarFilter="all";

const vocabularyPastels={strawberry:"#f5c4cd",peach:"#f7d0bd",butter:"#f5e7ad",pistachio:"#cfe2b9",mint:"#bfe3d8",sky:"#bfdbea",lavender:"#d8cdf0",cotton:"#efcde4"};

const vocabularyLegacyInit=initVocabulary;
const vocabularyLegacyRefresh=vocabularyRefresh;
const vocabularyLegacyUpdateStats=vocabularyUpdateStats;

vocabularyLoadPlan=function(){vocabularyPlan=null};
vocabularySavePlan=function(){};

function vocabularyGetSet(id){return vocabularySets.find(set=>set.id===id)}
function vocabularySetChildren(parentId=null){return vocabularySets.filter(set=>(set.parentId??null)===(parentId??null)).sort((a,b)=>Number(a.order??0)-Number(b.order??0)||Number(a.createdAt??0)-Number(b.createdAt??0))}
function vocabularySetDescendantIds(id){const found=new Set();const stack=[id];while(stack.length){const current=stack.pop();vocabularySets.filter(set=>set.parentId===current).forEach(child=>{if(!found.has(child.id)){found.add(child.id);stack.push(child.id)}})}return found}
function vocabularyCanMoveSet(id,targetParentId){if(!targetParentId)return true;if(id===targetParentId)return false;return !vocabularySetDescendantIds(id).has(targetParentId)}
function vocabularySetWords(set){const ids=new Set(set?.wordIds||[]);return vocabularyWords.filter(word=>ids.has(word.id))}
function vocabularySetTreeWordIds(set){
  if(!set)return new Set();
  const validIds=new Set(vocabularyWords.map(word=>word.id));
  const ids=new Set((set.wordIds||[]).filter(id=>validIds.has(id)));
  vocabularySetDescendantIds(set.id).forEach(id=>{
    const child=vocabularyGetSet(id);
    (child?.wordIds||[]).forEach(wordId=>{if(validIds.has(wordId))ids.add(wordId)})
  });
  return ids
}
function vocabularySetTreeWordCount(set){return vocabularySetTreeWordIds(set).size}
function vocabularyActivePlans(){return vocabularySets.filter(set=>set.plan?.sessions?.length&&set.plan.status!=="paused")}

function vocabularyPlanWords(set){
  if(!set)return [];
  if(set.kind==="folder"){
    const ids=vocabularySetTreeWordIds(set);
    return vocabularyWords.filter(word=>ids.has(word.id))
  }
  return vocabularySetWords(set)
}

function vocabularyWordPlanAssignments(){
  const byWord=new Map();
  vocabularyActivePlans().forEach(set=>{
    const words=vocabularyPlanWords(set);
    const sessions=Array.isArray(set.plan?.sessions)?set.plan.sessions:[];
    let offset=0;
    sessions.forEach(session=>{
      const count=Math.max(0,Number(session.count||0));
      const assigned=words.slice(offset,offset+count);
      offset+=count;
      assigned.forEach(word=>{
        if(!byWord.has(word.id))byWord.set(word.id,{word,plannedDates:new Set(),sourceSetIds:new Set(),sourcesByDate:new Map()});
        const item=byWord.get(word.id);
        item.plannedDates.add(session.date);
        item.sourceSetIds.add(set.id);
        if(!item.sourcesByDate.has(session.date))item.sourcesByDate.set(session.date,new Set());
        item.sourcesByDate.get(session.date).add(set.id)
      })
    })
  });
  return byWord
}

function vocabularyStudyDatesByWord(){
  const map=new Map();
  const log=typeof vocabularyDailyStudyLog==="function"?vocabularyDailyStudyLog():{};
  Object.entries(log).forEach(([date,ids])=>{
    (Array.isArray(ids)?ids:[]).forEach(id=>{
      if(!map.has(id))map.set(id,[]);
      map.get(id).push(date)
    })
  });
  map.forEach(dates=>dates.sort());
  return map
}

function vocabularyAddDaysKey(dateKey,days){
  const date=vocabularyParseDate(dateKey);
  date.setDate(date.getDate()+Number(days||0));
  return vocabularyDateKey(date)
}

const VOCABULARY_WORD_REVIEW_INTERVALS=[1,2,3,7,14,30];

function vocabularyWordLifecycle(word,assignment,todayKey=vocabularyDateKey(new Date()),studyMap=vocabularyStudyDatesByWord()){
  if(!word||!assignment)return {status:"unscheduled",effectiveDate:null,reviewStep:-1,plannedDates:[],sourceSetIds:new Set()};
  const plannedDates=[...assignment.plannedDates].filter(Boolean).sort();
  const sourceSetIds=new Set(assignment.sourceSetIds||[]);
  if(!plannedDates.length)return {status:"unscheduled",effectiveDate:null,reviewStep:-1,plannedDates,sourceSetIds};

  const firstPlanned=plannedDates[0];
  const allStudyDates=[...(studyMap.get(word.id)||[])].sort();
  const lifecycleStudies=allStudyDates.filter(date=>date>=firstPlanned);
  const firstStudy=lifecycleStudies[0]||null;

  if(!firstStudy){
    const nextPlanned=plannedDates.find(date=>date>=todayKey);
    const effectiveDate=nextPlanned||todayKey;
    return {status:"new",effectiveDate,reviewStep:-1,plannedDates,sourceSetIds,startedAt:null,lastStudied:null}
  }

  let completedAt=firstStudy;
  let searchFrom=1;

  for(let step=0;step<VOCABULARY_WORD_REVIEW_INTERVALS.length;step++){
    const dueDate=vocabularyAddDaysKey(completedAt,VOCABULARY_WORD_REVIEW_INTERVALS[step]);
    let completion=null;
    for(let index=searchFrom;index<lifecycleStudies.length;index++){
      if(lifecycleStudies[index]>=dueDate){
        completion=lifecycleStudies[index];
        searchFrom=index+1;
        break
      }
    }
    if(completion){
      completedAt=completion;
      continue
    }
    return {
      status:"review",
      effectiveDate:dueDate<todayKey?todayKey:dueDate,
      reviewStep:step,
      plannedDates,
      sourceSetIds,
      startedAt:firstStudy,
      lastStudied:completedAt
    }
  }

  return {
    status:"mastered",
    effectiveDate:null,
    reviewStep:VOCABULARY_WORD_REVIEW_INTERVALS.length,
    plannedDates,
    sourceSetIds,
    startedAt:firstStudy,
    lastStudied:completedAt
  }
}

function vocabularyWordSchedulerSnapshot(){
  const assignments=vocabularyWordPlanAssignments();
  const studies=vocabularyStudyDatesByWord();
  const todayKey=vocabularyDateKey(new Date());
  const entries=[];
  assignments.forEach((assignment,wordId)=>{
    const word=vocabularyWords.find(item=>item.id===wordId);
    if(!word)return;
    entries.push({word,...vocabularyWordLifecycle(word,assignment,todayKey,studies)})
  });
  return entries
}

function vocabularySchedulerEntriesForDate(date,filter=vocabularyCalendarFilter){
  const key=vocabularyDateKey(date);
  return vocabularyWordSchedulerSnapshot().filter(entry=>{
    if(entry.effectiveDate!==key)return false;
    if(filter&&filter!=="all"&&!entry.sourceSetIds.has(filter))return false;
    return entry.status==="new"||entry.status==="review"
  })
}

function vocabularyStudiedWordsForCalendarDate(date,filter=vocabularyCalendarFilter){
  const studied=typeof vocabularyStudiedWordsForDate==="function"?vocabularyStudiedWordsForDate(date):[];
  if(!filter||filter==="all")return studied;
  const assignments=vocabularyWordPlanAssignments();
  return studied.filter(word=>assignments.get(word.id)?.sourceSetIds?.has(filter))
}

vocabularyFlashcardPlannedWordsForDate=function(date){
  return vocabularySchedulerEntriesForDate(date).filter(entry=>entry.status==="new").map(entry=>entry.word)
};

vocabularyFlashcardDueWordsForDate=function(date){
  return vocabularySchedulerEntriesForDate(date).filter(entry=>entry.status==="review").map(entry=>entry.word)
};

vocabularyFlashcardCalendarWords=function(date){
  const key=vocabularyDateKey(date);
  const entries=vocabularySchedulerEntriesForDate(date);
  const newEntries=entries.filter(entry=>entry.status==="new");
  const study=newEntries.filter(entry=>(entry.plannedDates||[]).includes(key)).map(entry=>entry.word);
  const carry=newEntries.filter(entry=>!(entry.plannedDates||[]).includes(key)).map(entry=>entry.word);
  const review=entries.filter(entry=>entry.status==="review").map(entry=>entry.word);
  const studied=vocabularyStudiedWordsForCalendarDate(date);
  const all=[...new Map([...study,...carry,...review].map(word=>[word.id,word])).values()];
  return {fresh:study,study,carry,review,studied,all}
};

vocabularyFlashcardDueWords=function(){
  return vocabularyFlashcardCalendarWords(new Date()).all
};

vocabularyScheduleFor=function(date){
  const entries=vocabularySchedulerEntriesForDate(date);
  return {
    newWords:entries.filter(entry=>entry.status==="new").length,
    reviews:entries.filter(entry=>entry.status==="review").length,
    practice:0
  }
};

vocabularyScheduleGroups=function(date){
  const entries=vocabularySchedulerEntriesForDate(date);
  const freshWords=entries.filter(entry=>entry.status==="new").map(entry=>entry.word);
  const reviewWords=entries.filter(entry=>entry.status==="review").map(entry=>entry.word);
  return freshWords.length||reviewWords.length?[{
    set:{id:"word-lifecycle",name:"Word lifecycle",color:"strawberry"},
    newWords:freshWords.length,
    reviews:reviewWords.length,
    practice:0,
    carryoverWords:[],
    freshWords,
    reviewWords
  }]:[]
};

vocabularyRenderSelectedDay=function(){
  const list=vocabularyElement("#vocabularySessionList");
  const dateLabel=vocabularyElement("#vocabularySelectedDate");
  const dayLabel=vocabularyElement("#vocabularySelectedDayLabel");
  const todayBadge=vocabularyElement("#vocabularyTodayBadge");
  if(!list||!dateLabel)return;

  const isToday=vocabularySameDate(vocabularySelectedDate,new Date());
  const groups=vocabularyFlashcardCalendarWords(vocabularySelectedDate);
  dayLabel.textContent=isToday?"TODAY":"DAILY PLAN";
  dateLabel.textContent=vocabularyFormatDate(vocabularySelectedDate);
  todayBadge?.classList.toggle("hidden",!isToday);

  const studyTime=groups.study.length?Math.max(5,groups.study.length):0;
  const carryTime=groups.carry.length?Math.max(3,groups.carry.length):0;
  const reviewTime=groups.review.length?Math.max(4,Math.ceil(groups.review.length*.7)):0;
  const totalEl=vocabularyElement("#vocabularyTotalTime");
  if(totalEl)totalEl.textContent=(studyTime+carryTime+reviewTime)+" phút";

  const renderWords=(title,words,type,emptyCopy,actionLabel)=>{
    const wordMarkup=words.length
      ? '<div class="vocabulary-calendar-word-list">'+words.map(word=>'<button type="button" class="vocabulary-calendar-word '+type+'" data-calendar-word="'+word.id+'"><b>'+vocabularyEscape(word.word)+'</b><small>'+vocabularyEscape(word.meaning||"")+'</small><span>›</span></button>').join("")+'</div>'
      : '<p class="vocabulary-calendar-word-empty">'+emptyCopy+'</p>';
    const action=words.length?'<button type="button" class="vocabulary-calendar-group-action" data-calendar-start="'+type+'"><span aria-hidden="true">▶</span> '+actionLabel+'</button>':'';
    return '<details class="vocabulary-calendar-word-group '+type+'" open><summary><div><span class="vocabulary-calendar-word-dot"></span><strong>'+title+'</strong></div><span class="vocabulary-calendar-group-meta"><em>'+words.length+'</em></span></summary><div class="vocabulary-calendar-group-body">'+wordMarkup+action+'</div></details>'
  };

  if(!groups.study.length&&!groups.carry.length&&!groups.review.length&&!groups.studied.length){
    list.innerHTML='<div class="vocabulary-session-empty"><span class="vocabulary-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3h8l4 4v14H7zM15 3v5h4M10 12h6m-6 4h6"/></svg></span><div><strong>No words scheduled for this day.</strong><span>A word appears only once in its own learning/review lifecycle.</span></div></div>'
  }else{
    list.innerHTML=
      renderWords("Study",groups.study,"study","No new words scheduled.","Start study")+
      renderWords("Carry",groups.carry,"carry","No carried words for this day.","Start carry")+
      renderWords("Due for review",groups.review,"review","No words are due for review.","Start review")+
      renderWords("Studied today",groups.studied,"studied","No words recorded as studied.","Review studied")
  }

  const start=vocabularyElement("#vocabularyStartSession");
  if(start){start.classList.add("hidden");start.disabled=true}

  const summary=vocabularyElement("#vocabularyCalendarPlanSummary");
  if(summary){
    const plans=vocabularyActivePlans();
    summary.querySelector("strong").textContent=plans.length?"Kế hoạch đang hoạt động":"Chưa có kế hoạch học";
    const count=vocabularyElement("#vocabularyCalendarPlanCount");if(count)count.textContent=plans.length+" kế hoạch"
  }
};

vocabularyStartCalendarGroup=function(type="review"){
  const key=vocabularyDateKey(vocabularySelectedDate);
  const groups=vocabularyFlashcardCalendarWords(vocabularySelectedDate);
  const words=type==="study"?groups.study:type==="carry"?groups.carry:type==="studied"?groups.studied:groups.review;
  if(!words.length)return;
  const labels={study:"Study",carry:"Carry",review:"Review",studied:"Studied"};
  vocabularySwitchView("flashcards");
  vocabularyFlashcardReturnView="calendar";
  vocabularyFlashcardSource={type:"calendar",id:key,label:(labels[type]||"Review")+" · "+vocabularySelectedDate.toLocaleDateString("vi-VN"),wordIds:words.map(word=>word.id)};
  vocabularyFlashcardFocus="";
  vocabularyFlashcardModes=new Set();
  vocabularyFlashcardMode="";
  vocabularyFlashcardSize=null;
  vocabularyFlashcardShow("setup");
  vocabularyRenderFlashcardSetup()
};
vocabularyStartCalendarReview=function(){vocabularyStartCalendarGroup("review")};

vocabularyStartTodayReview=function(){
  const words=vocabularyFlashcardCalendarWords(new Date()).all;
  if(!words.length){vocabularyRenderFlashcardsHome();return}
  vocabularyFlashcardSource={type:"calendar",id:vocabularyDateKey(new Date()),label:"Today's Review"};
  vocabularyFlashcardFocus="all";
  vocabularyFlashcardModes=new Set(["flip","listen","spell","speak"]);
  vocabularyFlashcardMode="mixed";
  vocabularyFlashcardSize=words.length;
  vocabularyPrepareCards(true,words)
};

vocabularyUpdateStats=function(){
  vocabularyLegacyUpdateStats();
  const plans=vocabularyActivePlans();const learned=vocabularySets.reduce((sum,set)=>sum+Number(set.plan?.learned||0),0);
  const learnedEl=vocabularyElement("#vocabularyProgressLearned");if(learnedEl)learnedEl.textContent=String(learned);
  const picker=vocabularyElement("#vocabularyActiveSet");if(picker){const current=picker.value||vocabularyCalendarFilter;picker.innerHTML='<option value="all">Tất cả kế hoạch</option>'+plans.map(set=>`<option value="${set.id}">${vocabularyEscape(set.name)}</option>`).join("");picker.value=["all",...plans.map(set=>set.id)].includes(current)?current:"all"}
};

vocabularyRefresh=async function(){
  const [words,sets]=await Promise.all([getVocabularyWords(),getVocabularySets()]);vocabularyWords=words;vocabularySets=sets;
  const validIds=new Set(vocabularyWords.map(word=>word.id));
  const staleSets=[];
  vocabularySets.forEach(set=>{
    const original=Array.isArray(set.wordIds)?set.wordIds:[];
    const cleaned=[...new Set(original.filter(id=>validIds.has(id)))];
    if(cleaned.length!==original.length||cleaned.some((id,index)=>id!==original[index])){
      set.wordIds=cleaned;set.updatedAt=Date.now();staleSets.push(set)
    }
  });
  if(staleSets.length)await Promise.all(staleSets.map(saveVocabularySet));
  vocabularyRenderTopicFilter();vocabularyRenderWordBank();vocabularyRenderFolders();vocabularyUpdateStats();vocabularyRenderCalendar();
  if(vocabularyOpenSetId)vocabularyRenderSetDetail(vocabularyOpenSetId);
  if(vocabularyElement("#vocabularyFlashcardsView")?.classList.contains("active"))vocabularyPrepareCards();
};

function vocabularyFolderMarkup(set,index=0){
  const count=vocabularySetTreeWordCount(set);
  const childCount=vocabularySetChildren(set.id).length;
  const plan=Boolean(set.plan?.sessions?.length);
  const learned=Math.min(count,Number(set.plan?.learned||0));
  const today=vocabularyDateKey(new Date());
  const nextSession=plan?set.plan.sessions.find(session=>session.date>=today):null;
  const nextLabel=nextSession?"Ôn tập: "+vocabularyParseDate(nextSession.date).toLocaleDateString("vi-VN"):(plan?"Chưa có buổi sắp tới":"Chưa thiết lập lịch ôn");
  const progress=count?Math.round(learned/count*100):0;
  const selected=vocabularySelectedSetIds.has(set.id);

  return `<article class="vocabulary-folder ${selected?"selected":""}" tabindex="0" draggable="true" data-set-id="${set.id}" style="--folder-color:${vocabularyPastels[set.color]||vocabularyPastels.strawberry}">
    <div class="vocabulary-folder-shape"></div>
    <div class="vocabulary-folder-copy">
      <div class="vocabulary-folder-tools">
        <button class="vocabulary-folder-select" type="button" data-set-select="${set.id}" aria-label="${selected?"Bỏ chọn":"Chọn"} ${vocabularyEscape(set.name)}"><span>${selected?"✓":""}</span></button>
        <button class="vocabulary-folder-more" type="button" data-set-more="${set.id}" aria-label="Mở menu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7"></circle><circle cx="12" cy="12" r="1.7"></circle><circle cx="19" cy="12" r="1.7"></circle></svg>
        </button>
      </div>
      <h2>${vocabularyEscape(set.name)}</h2>
      <p class="vocabulary-folder-count">${count+" từ"+(set.kind==="folder"&&childCount?" · "+childCount+" mục":"")}</p>
      <div class="vocabulary-folder-progress"><i style="width:${progress}%"></i></div>
      <span class="vocabulary-folder-next">${nextLabel}</span>
    </div>
  </article>`;
}

function vocabularyRenderFolders(){
  const grid=vocabularyElement("#vocabularyFolderGrid");if(!grid)return;
  const detail=vocabularyElement("#vocabularySetDetail");const view=vocabularyElement("#vocabularyWordSetsView");
  grid.classList.toggle("hidden",Boolean(vocabularyOpenSetId));detail?.classList.toggle("hidden",!vocabularyOpenSetId);view?.classList.toggle("set-open",Boolean(vocabularyOpenSetId));
  if(vocabularyOpenSetId)return;
  const roots=vocabularySetChildren(null);
  if(!roots.length){grid.innerHTML='<div class="vocabulary-folder-empty"><span>▱</span><h2>Chưa có Word Set</h2><p>Tạo Word Set hoặc Folder đầu tiên để tổ chức từ vựng.</p><button type="button" id="vocabularyEmptyCreateSet">Tạo mới</button></div>';return}
  grid.innerHTML=roots.map((set,index)=>vocabularyFolderMarkup(set,index)).join("")+ '<div class="vocabulary-lasso" id="vocabularySetLasso"></div>';
}

function vocabularyOpenSet(id){vocabularyOpenSetId=id;vocabularySelectedWordIds.clear();vocabularyRenderFolders();vocabularyRenderSetDetail(id)}
function vocabularyCloseSet(){const current=vocabularyGetSet(vocabularyOpenSetId);const parent=current?.parentId||"";vocabularyOpenSetId=parent;vocabularySelectedWordIds.clear();vocabularySelectedSetIds.clear();vocabularyRenderFolders();if(parent)vocabularyRenderSetDetail(parent)}

function vocabularyRenderSetDetail(id){
  const set=vocabularyGetSet(id);if(!set){vocabularyCloseSet();return}
  const children=vocabularySetChildren(id);
  vocabularyElement("#vocabularySetDetailName").textContent=set.name;
  vocabularyElement("#vocabularySetDetailType").textContent=set.kind==="folder"?"FOLDER":"WORD SET";
  vocabularyElement("#vocabularySetDetailMeta").textContent=set.kind==="folder"?(vocabularySetTreeWordCount(set)+" từ · "+children.length+" mục bên trong"):(vocabularySetTreeWordCount(set)+" từ · "+(set.plan?.sessions?.length?"Đã thiết lập kế hoạch":"Chưa có kế hoạch học"));
  vocabularyElement("#vocabularySetDetailMark").style.background=vocabularyPastels[set.color]||vocabularyPastels.strawberry;
  const crumb=vocabularyElement("#vocabularySetBreadcrumb");
  if(crumb){
    const path=[];let current=set;
    while(current){path.unshift(current);current=vocabularyGetSet(current.parentId)}
    crumb.innerHTML='<button type="button" data-set-breadcrumb-root>Word Sets</button>'+path.map((item,index)=>'<span>›</span><button type="button" data-set-breadcrumb="'+item.id+'" '+(index===path.length-1?'aria-current="page"':'')+'>'+vocabularyEscape(item.name)+'</button>').join("");
  }
  const childGrid=vocabularyElement("#vocabularyChildFolderGrid");
  if(childGrid)childGrid.innerHTML=children.map((child,index)=>vocabularyFolderMarkup(child,index)).join("");
  const grid=vocabularyElement("#vocabularySetWordGrid");
  const words=vocabularySetWords(set);
  if(!words.length){
    grid.innerHTML=children.length?'':'<div class="vocabulary-set-empty vocabulary-set-empty-simple"><h2>Chưa có nội dung</h2><p>Nhấn + để thêm từ, Word Set hoặc Folder bên trong.</p></div>';
  }else{
    grid.innerHTML=words.map(word=>'<article class="vocabulary-set-word '+(vocabularySelectedWordIds.has(word.id)?"selected":"")+'" data-word-id="'+word.id+'"><span>'+vocabularyEscape(word.word)+'</span><strong>'+vocabularyEscape(word.meaning)+'</strong>'+(word.example?'<p>'+vocabularyEscape(word.example)+'</p>':'')+'</article>').join("");
  }
  vocabularyRenderMoveTargets();
}

function vocabularyRenderMoveTargets(){const target=vocabularyElement("#vocabularyMoveTarget");const dropTargets=vocabularyElement("#vocabularySetDropTargets");const options=vocabularySets.filter(set=>set.id!==vocabularyOpenSetId&&set.kind!=="folder");if(target)target.innerHTML=options.length?options.map(set=>`<option value="${set.id}">${vocabularyEscape(set.name)}</option>`).join(""):'<option value="">Không có Word Set khác</option>';if(dropTargets)dropTargets.innerHTML=options.length?'<span>Kéo từ đã chọn vào:</span>'+options.map(set=>`<button type="button" data-word-drop-set="${set.id}" style="--drop-color:${vocabularyPastels[set.color]||vocabularyPastels.strawberry}">${vocabularyEscape(set.name)}</button>`).join(""):''}
function vocabularyOpenSetModal(id="",kind="set",parentId=null){
  const form=vocabularyElement("#vocabularySetForm");form?.reset();
  vocabularyEditingSetId=id;vocabularyCreatingKind=kind;vocabularyCreatingParentId=parentId;
  const set=vocabularyGetSet(id);const actualKind=set?.kind||kind||"set";const isFolder=actualKind==="folder";
  vocabularyElement("#vocabularySetModalEyebrow").textContent=isFolder?"FOLDER":"WORD SET";
  vocabularyElement("#vocabularySetModalTitle").textContent=set?(isFolder?"Edit Folder":"Edit Word Set"):(isFolder?"Create a Folder":"Create a Word Set");
  vocabularyElement("#vocabularySetSubmit").textContent=set?"Lưu thay đổi":(isFolder?"Tạo Folder":"Tạo Word Set");
  const cancelButton=vocabularyElement('#vocabularySetModal [data-close-vocabulary-modal="vocabularySetModal"]');if(cancelButton){cancelButton.textContent="Cancel";cancelButton.classList.add("vocabulary-set-cancel")}
  vocabularyElement("#vocabularySetName").value=set?.name||"";
  if(set){const color=document.querySelector('input[name="setColor"][value="'+set.color+'"]');if(color)color.checked=true}
  vocabularyElement("#vocabularySetModal")?.classList.remove("hidden");vocabularyElement("#vocabularySetName")?.focus()
}
function vocabularyCloseModal(id){vocabularyElement("#"+id)?.classList.add("hidden")}

async function vocabularyCreateSet(event){
  event.preventDefault();const name=vocabularyElement("#vocabularySetName").value.trim();if(!name)return;
  const color=document.querySelector('input[name="setColor"]:checked')?.value||"strawberry";const now=Date.now();const existing=vocabularyGetSet(vocabularyEditingSetId);
  const parentId=existing?.parentId??vocabularyCreatingParentId??null;const siblings=vocabularySetChildren(parentId);
  const payload=existing?{...existing,name,color,updatedAt:now}:{id:createVocabularySetId(),name,color,kind:vocabularyCreatingKind||"set",parentId,order:siblings.length,wordIds:[],createdAt:now,updatedAt:now};
  await saveVocabularySet(payload);vocabularyEditingSetId="";vocabularyCreatingKind="set";vocabularyCreatingParentId=null;vocabularyCloseModal("vocabularySetModal");await vocabularyRefresh()
}

function vocabularyPositionContextMenu(menu,x,y){
  if(!menu)return;
  menu.classList.remove("hidden");
  const gap=12;
  const bounds=menu.getBoundingClientRect();
  menu.style.left=Math.max(gap,Math.min(x,window.innerWidth-bounds.width-gap))+"px";
  menu.style.top=Math.max(gap,Math.min(y,window.innerHeight-bounds.height-gap))+"px";
}

function vocabularyContextSetIds(){
  if(vocabularyContextSetId&&vocabularySelectedSetIds.has(vocabularyContextSetId))return [...vocabularySelectedSetIds];
  return vocabularyContextSetId?[vocabularyContextSetId]:[]
}
function vocabularyOpenContextMenu(id,x,y,preserveSelection=false){
  vocabularyContextSetId=id;vocabularyCloseWordContextMenu();
  const ids=vocabularyContextSetIds();
  const multiple=ids.length>1;const current=vocabularyGetSet(id);const folderOnly=current?.kind==="folder"&&!(current.wordIds||[]).length;
  document.querySelectorAll("#vocabularySetContextMenu [data-single-set-action]").forEach(button=>button.classList.toggle("hidden",multiple));
  document.querySelectorAll('#vocabularySetContextMenu [data-set-menu-action="review"],#vocabularySetContextMenu [data-set-menu-action="plan"]').forEach(button=>button.classList.toggle("hidden",folderOnly||multiple));
  const deleteLabel=vocabularyElement("#vocabularySetContextDelete");if(deleteLabel)deleteLabel.textContent=multiple?"Xóa "+ids.length+" mục":(folderOnly?"Xóa Folder":"Xóa Word Set");
  vocabularyPositionContextMenu(vocabularyElement("#vocabularySetContextMenu"),x,y)
}
function vocabularyCloseContextMenu(){vocabularyElement("#vocabularySetContextMenu")?.classList.add("hidden");vocabularyElement("#vocabularySetContextTargets")?.classList.add("hidden");vocabularyElement("#vocabularySetColorPalette")?.classList.add("hidden")}
function vocabularyRenderSetContextTargets(){
  const box=vocabularyElement("#vocabularySetContextTargets");if(!box)return;
  const ids=vocabularyContextSetIds();
  const invalid=new Set(ids);ids.forEach(id=>vocabularySetDescendantIds(id).forEach(child=>invalid.add(child)));
  const options=vocabularySets.filter(set=>!invalid.has(set.id));
  box.innerHTML='<button type="button" data-set-move-target="">Word Sets</button>'+options.map(set=>'<button type="button" data-set-move-target="'+set.id+'">'+vocabularyEscape(set.name)+'</button>').join("");
}

function vocabularyOpenWordContextMenu(id,x,y,preserveSelection=false){
  vocabularyContextWordId=id;
  vocabularyCloseContextMenu();
  if(!preserveSelection||!vocabularySelectedWordIds.has(id)){vocabularySelectedWordIds.clear();vocabularySelectedWordIds.add(id);vocabularyRenderSetDetail(vocabularyOpenSetId)}
  const multiple=vocabularySelectedWordIds.size>1;
  document.querySelectorAll("#vocabularyWordContextMenu [data-single-word-action]").forEach(button=>button.classList.toggle("hidden",multiple));
  const removeLabel=vocabularyElement("#vocabularyWordContextRemove");if(removeLabel)removeLabel.textContent=multiple?"Xóa "+vocabularySelectedWordIds.size+" từ":"Xóa từ";
    const targets=vocabularyElement("#vocabularyWordContextTargets");
  const options=vocabularySets.filter(set=>set.id!==vocabularyOpenSetId);
  if(targets){
    targets.classList.add("hidden");
    targets.innerHTML=options.length?options.map(set=>`<button type="button" data-word-context-target="${set.id}">${vocabularyEscape(set.name)}</button>`).join(""):'<span>Không có Word Set khác</span>';
  }
  vocabularyPositionContextMenu(vocabularyElement("#vocabularyWordContextMenu"),x,y);
}
function vocabularyCloseWordContextMenu(){vocabularyElement("#vocabularyWordContextMenu")?.classList.add("hidden");vocabularyElement("#vocabularyWordContextTargets")?.classList.add("hidden")}
async function vocabularyMoveWordsToSet(targetId){
  const source=vocabularyGetSet(vocabularyOpenSetId);const target=vocabularyGetSet(targetId);if(!source||!target||!vocabularySelectedWordIds.size)return;
  const ids=[...vocabularySelectedWordIds];target.wordIds=[...new Set([...(target.wordIds||[]),...ids])];source.wordIds=(source.wordIds||[]).filter(id=>!vocabularySelectedWordIds.has(id));source.updatedAt=target.updatedAt=Date.now();
  await Promise.all([saveVocabularySet(source),saveVocabularySet(target)]);vocabularySelectedWordIds.clear();vocabularyCloseWordContextMenu();await vocabularyRefresh()
}
function vocabularyHandleWordContextAction(action){
  const id=vocabularyContextWordId;if(!id)return;
  if(action==="move"){vocabularyElement("#vocabularyWordContextTargets")?.classList.toggle("hidden");return}
  if(action==="bank"){
    const word=vocabularyWords.find(item=>item.id===id);vocabularyCloseWordContextMenu();vocabularySwitchView("word-bank");
    if(word){const search=vocabularyElement("#vocabularySearch");if(search){search.value=word.word;vocabularyRenderWordBank()}}return;
  }
  if(action==="remove"){vocabularyCloseWordContextMenu();vocabularyRemoveSelectedWords();return}
  if(action==="clear"){vocabularySelectedWordIds.clear();vocabularyCloseWordContextMenu();vocabularyRenderSetDetail(vocabularyOpenSetId)}
}

async function vocabularyDeleteSets(ids){
  const allIds=new Set(ids);
  ids.forEach(id=>vocabularySetDescendantIds(id).forEach(child=>allIds.add(child)));
  const sets=[...allIds].map(vocabularyGetSet).filter(Boolean);
  if(!sets.length)return;
  const wordIds=[...new Set(sets.flatMap(set=>set.wordIds||[]))];
  const label=sets.length===1?'“'+sets[0].name+'”':sets.length+' mục';
  const extra=wordIds.length?' và xóa luôn '+wordIds.length+' từ khỏi Word Bank':'';
  if(!window.confirm(`Xóa ${label}${extra}?`))return;
  if(wordIds.length)await vocabularyDeleteWordsEverywhere(wordIds,{confirmDelete:false});
  await Promise.all(sets.map(set=>deleteVocabularySet(set.id)));
  vocabularySelectedSetIds.clear();
  if(allIds.has(vocabularyOpenSetId))vocabularyOpenSetId="";
  await vocabularyRefresh()
}

async function vocabularyCycleSetColor(ids){const names=Object.keys(vocabularyPastels);await Promise.all(ids.map(async id=>{const set=vocabularyGetSet(id);if(!set)return;set.color=names[(names.indexOf(set.color)+1)%names.length];set.updatedAt=Date.now();await saveVocabularySet(set)}));await vocabularyRefresh()}

function vocabularyRenameSet(id){vocabularyOpenSetModal(id)}

function vocabularyToggleAddFab(force){const menu=vocabularyElement("#vocabularyAddFabMenu");const button=vocabularyElement("#openAddWordsMenu");if(!menu||!button)return;const open=typeof force==="boolean"?force:menu.classList.contains("hidden");menu.classList.toggle("hidden",!open);button.classList.toggle("active",open);button.setAttribute("aria-expanded",String(open))}
function vocabularyToggleSetAddFab(force){const menu=vocabularyElement("#vocabularySetAddFabMenu");const button=vocabularyElement("#openCreateVocabularySet");if(!menu||!button)return;const open=typeof force==="boolean"?force:menu.classList.contains("hidden");menu.classList.toggle("hidden",!open);button.classList.toggle("active",open);button.setAttribute("aria-expanded",String(open))}
function vocabularyHandleFabAction(action){
  vocabularyToggleAddFab(false);
  if(action==="set"||action==="folder"){vocabularyOpenSetModal("",action==="folder"?"folder":"set",vocabularyOpenSetId||null);return}
  if(action==="csv"){const input=vocabularyElement("#vocabularyCsvInput");if(input){input.value="";input.click()}return}
  vocabularyShowAddMode(action==="bank"?"bank":"manual")
}
function vocabularyShowAddMode(mode){vocabularyElement("#vocabularyAddWordsModal")?.classList.remove("hidden");vocabularyElement("#vocabularyBankPicker")?.classList.toggle("hidden",mode!=="bank");vocabularyElement("#vocabularyManualWordForm")?.classList.toggle("hidden",mode!=="manual");if(mode==="bank")vocabularyRenderBankPicker();if(mode==="manual"){const set=vocabularyGetSet(vocabularyOpenSetId);const topic=vocabularyElement("#vocabularyManualTopic");if(topic)topic.value=set?.name||"";vocabularyElement("#vocabularyManualWord")?.focus()}}

function vocabularyUpdateBankSelection(){const count=document.querySelectorAll("#vocabularyBankPickerList input:checked").length;const label=vocabularyElement("#vocabularyBankSelectedCount");if(label)label.textContent=count+" word"+(count===1?"":"s")+" selected"}
function vocabularyRenderBankPicker(){const query=vocabularyNormalize(vocabularyElement("#vocabularyBankPickerSearch")?.value);const set=vocabularyGetSet(vocabularyOpenSetId);const existing=new Set(set?.wordIds||[]);const words=vocabularyWords.filter(word=>!existing.has(word.id)&&(!query||vocabularyNormalize(word.word+" "+(word.ipa||"")+" "+word.meaning+" "+word.topic).includes(query)));const list=vocabularyElement("#vocabularyBankPickerList");list.innerHTML=words.length?words.map(word=>`<label><input type="checkbox" value="${word.id}"><i aria-hidden="true">✓</i><span><strong>${vocabularyEscape(word.word)}</strong><small>${vocabularyEscape(word.meaning)}</small>${word.example?`<small>${vocabularyEscape(word.example)}</small>`:""}</span>${word.topic?`<em>${vocabularyEscape(word.topic)}</em>`:""}</label>`).join(""):'<p class="vocabulary-picker-empty">Không còn từ phù hợp trong Word Bank.</p>';vocabularyUpdateBankSelection()}

async function vocabularyAddSelectedFromBank(){const set=vocabularyGetSet(vocabularyOpenSetId);if(!set)return;const ids=[...document.querySelectorAll("#vocabularyBankPickerList input:checked")].map(input=>input.value);set.wordIds=[...new Set([...(set.wordIds||[]),...ids])];set.updatedAt=Date.now();await saveVocabularySet(set);vocabularyCloseModal("vocabularyAddWordsModal");await vocabularyRefresh()}

async function vocabularyAddManualWord(event){event.preventDefault();const set=vocabularyGetSet(vocabularyOpenSetId);if(!set)return;const word=vocabularyElement("#vocabularyManualWord").value.trim();const ipa=vocabularyElement("#vocabularyManualIpa")?.value.trim()||"";const meaning=vocabularyElement("#vocabularyManualMeaning").value.trim();const example=vocabularyElement("#vocabularyManualExample").value.trim();const topic=set.name;if(!word||!meaning)return;const item={id:createVocabularyWordId(),word,ipa,meaning,example,topic,createdAt:Date.now(),updatedAt:Date.now()};await saveVocabularyWord(item);set.wordIds=[...new Set([...(set.wordIds||[]),item.id])];set.updatedAt=Date.now();await saveVocabularySet(set);vocabularyCloseModal("vocabularyAddWordsModal");event.target.reset();await vocabularyRefresh()}

function vocabularyParseCsv(text){
  const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim());
  if(!lines.length)return[];
  const delimiter=lines[0].includes("\t")?"\t":lines[0].includes(";")?";":",";
  const cells=line=>{
    const values=[];let current="";let quoted=false;
    for(let index=0;index<line.length;index++){
      const char=line[index];
      if(char==='"'){
        if(quoted&&line[index+1]==='"'){current+='"';index++}
        else quoted=!quoted;
        continue
      }
      if(char===delimiter&&!quoted){values.push(current.trim());current="";continue}
      current+=char
    }
    values.push(current.trim());
    return values
  };
  const first=cells(lines[0]).map(value=>vocabularyNormalize(value));
  const headerLabels=new Set(["word","english word","từ","từ tiếng anh","ipa","pronunciation","meaning","vietnamese meaning","nghĩa","nghĩa tiếng việt","example","example sentence","câu ví dụ","topic","chủ đề"]);
  const hasHeader=first.some(value=>headerLabels.has(value));
  const rows=hasHeader?lines.slice(1):lines;
  return rows.map(line=>{
    const [word="",ipa="",meaning="",example="",topic=""]=cells(line);
    return {word:word.trim(),ipa:ipa.trim(),meaning:meaning.trim(),example:example.trim(),topic:topic.trim()}
  }).filter(item=>item.word&&item.meaning)
}
async function vocabularyImportCsv(file){const set=vocabularyGetSet(vocabularyOpenSetId);if(!set||!file)return;const rows=vocabularyParseCsv(await file.text());if(!rows.length){window.alert("Không tìm thấy dữ liệu hợp lệ trong tệp CSV.");return}const ids=[];for(const row of rows){const existing=vocabularyWords.find(item=>vocabularyNormalize(item.word)===vocabularyNormalize(row.word));if(existing){ids.push(existing.id);continue}const item={id:createVocabularyWordId(),...row,createdAt:Date.now(),updatedAt:Date.now()};await saveVocabularyWord(item);ids.push(item.id)}set.wordIds=[...new Set([...(set.wordIds||[]),...ids])];set.updatedAt=Date.now();await saveVocabularySet(set);vocabularyCloseModal("vocabularyAddWordsModal");await vocabularyRefresh()}

async function vocabularyMoveSelectedWords(removeSource=true){const source=vocabularyGetSet(vocabularyOpenSetId);const target=vocabularyGetSet(vocabularyElement("#vocabularyMoveTarget")?.value);if(!source||!target||!vocabularySelectedWordIds.size)return;target.wordIds=[...new Set([...(target.wordIds||[]),...vocabularySelectedWordIds])];target.updatedAt=Date.now();if(removeSource){source.wordIds=(source.wordIds||[]).filter(id=>!vocabularySelectedWordIds.has(id));source.updatedAt=Date.now()}await Promise.all([saveVocabularySet(source),saveVocabularySet(target)]);vocabularySelectedWordIds.clear();await vocabularyRefresh()}
async function vocabularyDeleteWordsEverywhere(ids,{confirmDelete=true}={}){
  const unique=[...new Set(ids)].filter(Boolean);if(!unique.length)return false;
  const names=unique.map(id=>vocabularyWords.find(word=>word.id===id)?.word).filter(Boolean);
  if(confirmDelete&&!window.confirm(unique.length===1?`Xóa “${names[0]||"từ này"}” khỏi Word Set và Word Bank?`:`Xóa ${unique.length} từ khỏi tất cả Word Set và Word Bank?`))return false;
  const idSet=new Set(unique);
  const touchedSets=[];
  vocabularySets.forEach(set=>{
    const before=Array.isArray(set.wordIds)?set.wordIds:[];
    const after=before.filter(id=>!idSet.has(id));
    if(after.length!==before.length){set.wordIds=after;set.updatedAt=Date.now();touchedSets.push(set)}
  });
  await Promise.all([...unique.map(id=>deleteVocabularyWord(id)),...touchedSets.map(saveVocabularySet)]);
  return true
}
async function vocabularyRemoveSelectedWords(){
  if(!vocabularySelectedWordIds.size)return;
  const ids=[...vocabularySelectedWordIds];
  if(!await vocabularyDeleteWordsEverywhere(ids))return;
  vocabularySelectedWordIds.clear();vocabularyCloseWordContextMenu();await vocabularyRefresh()
}
vocabularyRemoveWord=async function(id){
  const item=vocabularyWords.find(word=>word.id===id);if(!item)return;
  if(!await vocabularyDeleteWordsEverywhere([id],{confirmDelete:true}))return;
  await vocabularyRefresh();
  if(vocabularyEditingId===id)vocabularyResetForm();
  vocabularyShowMessage("Đã xóa từ khỏi Word Bank và các Word Set.",true)
};

function vocabularyEnsureBankContextMenu(){
  let menu=vocabularyElement("#vocabularyBankContextMenu");
  if(menu)return menu;
  menu=document.createElement("div");
  menu.id="vocabularyBankContextMenu";
  menu.className="vocabulary-context-menu vocabulary-bank-context-menu hidden";
  menu.innerHTML='<button type="button" data-bank-selection-delete>Delete selected</button><button type="button" data-bank-selection-clear>Clear selection</button>';
  document.body.appendChild(menu);
  return menu
}
function vocabularyCloseBankContextMenu(){vocabularyElement("#vocabularyBankContextMenu")?.classList.add("hidden")}
function vocabularyOpenBankContextMenu(x,y){
  if(!vocabularySelectedBankWordIds?.size){vocabularyCloseBankContextMenu();return}
  const menu=vocabularyEnsureBankContextMenu();
  menu.classList.remove("hidden");
  const pad=10,rect=menu.getBoundingClientRect();
  menu.style.left=Math.max(pad,Math.min(x,window.innerWidth-rect.width-pad))+"px";
  menu.style.top=Math.max(pad,Math.min(y,window.innerHeight-rect.height-pad))+"px"
}
async function vocabularyDeleteSelectedBankWords(){
  const ids=[...(vocabularySelectedBankWordIds||[])];if(!ids.length)return;
  if(!await vocabularyDeleteWordsEverywhere(ids))return;
  vocabularySelectedBankWordIds.clear();vocabularyCloseBankContextMenu();await vocabularyRefresh();vocabularyShowMessage("Đã xóa "+ids.length+" từ.",true)
}
function vocabularyClearBankSelection(){vocabularySelectedBankWordIds.clear();vocabularyCloseBankContextMenu();vocabularyRenderWordBank()}


function vocabularyTodayKey(){return vocabularyDateKey(new Date())}
function vocabularyPlanSignature(values){return JSON.stringify({mode:vocabularyPlanMode,start:vocabularyDateKey(values.start),deadline:vocabularyPlanMode==="deadline"?vocabularyDateKey(values.deadline):"",pace:Number(values.pace),weekdays:[...values.weekdays].sort((a,b)=>a-b)})}
function vocabularyPlanHistoryKey(plan,index=0){return String(plan?.id||plan?.createdAt||plan?.startDate||("legacy-"+index))}
function vocabularyPlanHistory(set){const history=Array.isArray(set?.planHistory)?set.planHistory.slice():[];if(set?.plan?.sessions?.length&&!history.some(plan=>plan.id&&plan.id===set.plan.id))history.push({...set.plan,sourceId:set.id,sourceName:set.name});const activeId=set?.plan?.id;return history.map((plan,index)=>({...plan,_historyKey:vocabularyPlanHistoryKey(plan,index),status:activeId&&plan.id===activeId?"active":"archived"})).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0))}
function vocabularyShowPlanToast(message){let toast=vocabularyElement("#vocabularyPlanToast");if(!toast){toast=document.createElement("div");toast.id="vocabularyPlanToast";toast.className="vocabulary-plan-toast";document.body.appendChild(toast)}toast.textContent=message;toast.classList.remove("hidden","is-visible","is-leaving");void toast.offsetWidth;toast.classList.add("is-visible","is-shaking");window.clearTimeout(toast._timer);toast._timer=window.setTimeout(()=>{toast.classList.remove("is-visible","is-shaking");toast.classList.add("is-leaving");window.setTimeout(()=>toast.classList.add("hidden"),320)},2600)}
function vocabularyRenderPlanHistory(){
  const host=vocabularyElement("#vocabularyPlanHistory"),set=vocabularyGetSet(vocabularyPlanSetId);
  if(!host||!set)return;
  const history=vocabularyPlanHistory(set),singlePlan=history.length===1;
  host.innerHTML=history.length?'<details class="vocabulary-plan-history-dropdown"><summary><span><b>PLAN HISTORY</b><small>'+history.length+' saved plan'+(history.length===1?'':'s')+'</small></span><i>⌄</i></summary><div class="vocabulary-plan-history-list">'+history.map(plan=>{
    const active=plan.status==="active",key=vocabularyEscape(plan._historyKey),canDelete=!active||singlePlan;
    return '<article class="vocabulary-plan-history-item"><div><strong>'+vocabularyEscape(active?"Active plan":"Past plan")+'</strong><span>'+vocabularyEscape(plan.mode==="deadline"?"Deadline":"At your pace")+' · '+vocabularyEscape(plan.startDate||plan.sessions?.[0]?.date||"")+'</span></div><div class="vocabulary-plan-history-actions">'+(canDelete?'<button type="button" class="vocabulary-plan-history-delete" data-plan-history-delete-key="'+key+'" aria-label="Delete plan">Delete</button>':'')+(active?'':'<button type="button" data-plan-history-key="'+key+'">Use again</button>')+'</div></article>'
  }).join("")+'</div></details>':'<details class="vocabulary-plan-history-dropdown"><summary><span><b>PLAN HISTORY</b><small>No saved plans yet</small></span><i>⌄</i></summary></details>';
}
async function vocabularyDeletePlanHistory(key){
  const set=vocabularyGetSet(vocabularyPlanSetId);if(!set||key==null)return;
  const history=vocabularyPlanHistory(set),target=history.find(plan=>plan._historyKey===String(key));
  if(!target){vocabularyShowPlanToast("Could not find that plan.");return}
  const active=target.status==="active";
  if(active&&history.length>1)return;
  const targetId=target.id;
  set.planHistory=(Array.isArray(set.planHistory)?set.planHistory:[]).filter((item,index)=>vocabularyPlanHistoryKey(item,index)!==String(key)&&(!targetId||item.id!==targetId));
  if(active)set.plan=null;
  set.updatedAt=Date.now();
  await saveVocabularySet(set);await vocabularyRefresh();vocabularyRenderPlanHistory();vocabularyShowPlanToast(active?"Active plan deleted.":"Plan removed from history.");
}
function vocabularyOpenPlanForSet(id){const set=vocabularyGetSet(id);if(!set)return;vocabularyPlanSetId=id;const start=vocabularyElement("#vocabularyPlanStart"),today=vocabularyTodayKey();if(start){start.min=today;if(!start.value||start.value<today)start.value=today}const deadline=vocabularyElement("#vocabularyPlanDeadline");if(deadline)deadline.min=today;vocabularyElement("#vocabularyPlanPace").max=String(Math.max(1,vocabularySetWords(set).length));vocabularyOpenPlan();vocabularyRenderPlanHistory()}
vocabularyPlanValues=function(){const start=vocabularyParseDate(vocabularyElement("#vocabularyPlanStart").value),weekdays=vocabularySelectedWeekdays(),deadline=vocabularyParseDate(vocabularyElement("#vocabularyPlanDeadline").value),set=vocabularyGetSet(vocabularyPlanSetId),total=Math.max(1,vocabularySetWords(set).length);let pace=Math.max(1,Math.min(total,Number(vocabularyElement("#vocabularyPlanPace").value)||8));if(vocabularyPlanMode==="deadline"&&weekdays.length){let sessions=0;const cursor=new Date(start);while(cursor<=deadline&&sessions<370){if(weekdays.includes(cursor.getDay()))sessions++;cursor.setDate(cursor.getDate()+1)}pace=Math.ceil(total/Math.max(1,sessions))}return {start,weekdays,deadline,pace}};
vocabularyBuildSessions=function(values){const set=vocabularyGetSet(vocabularyPlanSetId),total=Math.max(1,vocabularySetWords(set).length),sessions=[];let remaining=total;const cursor=new Date(values.start);let guard=0;while(remaining>0&&guard<370){if(values.weekdays.includes(cursor.getDay())&&(vocabularyPlanMode!=="deadline"||cursor<=values.deadline)){const count=Math.min(values.pace,remaining);sessions.push({date:vocabularyDateKey(cursor),count});remaining-=count}cursor.setDate(cursor.getDate()+1);guard++}return sessions};
vocabularyUpdatePlanSummary=function(){if(!vocabularyPlanSetId)return;const values=vocabularyPlanValues(),summary=vocabularyElement("#vocabularyPlanSummary"),date=vocabularyElement("#vocabularyPlanSummaryDate");if(!values.weekdays.length){if(summary)summary.textContent="Choose at least one study day to continue.";if(date)date.textContent="—";return}const sessions=vocabularyBuildSessions(values),last=sessions.at(-1),labels={0:"Sun",1:"Mon",2:"Tue",3:"Wed",4:"Thu",5:"Fri",6:"Sat"},ordered=[1,2,3,4,5,6,0].filter(day=>values.weekdays.includes(day)),range=ordered.map(day=>labels[day]).join(", ");if(summary)summary.textContent=(range?range+" · ":"")+values.pace+" new words per session";if(date)date.textContent=last?vocabularyParseDate(last.date).toLocaleDateString("vi-VN"):"—"};
vocabularySubmitPlan=async function(event){event.preventDefault();const set=vocabularyGetSet(vocabularyPlanSetId);if(!set)return;const values=vocabularyPlanValues(),today=vocabularyTodayKey();if(vocabularyDateKey(values.start)<today){vocabularyShowPlanToast("Start date cannot be in the past.");return}if(vocabularyPlanMode==="deadline"&&vocabularyDateKey(values.deadline)<vocabularyDateKey(values.start)){vocabularyShowPlanToast("Finish date must be after start date.");return}if(!values.weekdays.length){vocabularyUpdatePlanSummary();return}const signature=vocabularyPlanSignature(values),history=vocabularyPlanHistory(set);if(history.some(plan=>plan.signature===signature)){vocabularyShowPlanToast("This study plan already exists.");return}const sessions=vocabularyBuildSessions(values);if(!sessions.length){vocabularyShowPlanToast("Choose at least one valid study day.");return}const now=Date.now(),previous=set.plan?.sessions?.length?{...set.plan,status:"archived",archivedAt:now}:null,plan={id:"plan-"+now+"-"+Math.random().toString(36).slice(2,8),signature,mode:vocabularyPlanMode,pace:values.pace,weekdays:values.weekdays,sessions,learned:0,status:"active",createdAt:now,startDate:vocabularyDateKey(values.start),deadline:vocabularyPlanMode==="deadline"?vocabularyDateKey(values.deadline):""};set.planHistory=[...vocabularyPlanHistory(set).filter(item=>item.id!==set.plan?.id),...(previous?[previous]:[])].filter((item,index,array)=>array.findIndex(value=>value.id===item.id)===index);set.plan=plan;set.updatedAt=now;await saveVocabularySet(set);const first=sessions[0];if(first){vocabularySelectedDate=vocabularyParseDate(first.date);vocabularyCalendarCursor=new Date(vocabularySelectedDate);vocabularyCalendarCursor.setDate(1)}vocabularyClosePlan();await vocabularyRefresh()};
function vocabularyUsePlanHistory(key){
  const set=vocabularyGetSet(vocabularyPlanSetId),history=vocabularyPlanHistory(set),plan=history.find(item=>item._historyKey===String(key));
  if(!plan||plan.status==="active")return;
  vocabularyPlanMode=plan.mode||"pace";vocabularySetPlanMode(vocabularyPlanMode);
  const start=vocabularyElement("#vocabularyPlanStart");if(start)start.value=plan.startDate||plan.sessions?.[0]?.date||vocabularyTodayKey();
  const deadline=vocabularyElement("#vocabularyPlanDeadline");if(deadline&&plan.deadline)deadline.value=plan.deadline;
  const pace=vocabularyElement("#vocabularyPlanPace");if(pace)pace.value=String(plan.pace||8);
  document.querySelectorAll(".vocabulary-plan-days input").forEach(input=>input.checked=(plan.weekdays||[]).includes(Number(input.value)));
  vocabularyUpdatePlanSummary();
}
function vocabularyHandleContextAction(action){
  const id=vocabularyContextSetId;const ids=vocabularyContextSetIds();
  if(action==="move"){vocabularyElement("#vocabularySetColorPalette")?.classList.add("hidden");vocabularyRenderSetContextTargets();vocabularyElement("#vocabularySetContextTargets")?.classList.toggle("hidden");return}
  if(action==="color"){
    vocabularyElement("#vocabularySetContextTargets")?.classList.add("hidden");
    const palette=vocabularyElement("#vocabularySetColorPalette");
    if(palette){
      const current=vocabularyGetSet(id)?.color||"strawberry";
      palette.querySelectorAll("[data-set-color]").forEach(button=>button.classList.toggle("active",button.dataset.setColor===current));
      palette.classList.toggle("hidden")
    }
    return
  }
  vocabularyCloseContextMenu();
  if(action==="open")vocabularyOpenSet(id);
  if(action==="review"){vocabularySwitchView("flashcards");vocabularyOpenFlashcardSetup("word-set",id,{returnView:"word-sets"})}
  if(action==="plan")vocabularyOpenPlanForSet(id);
  if(action==="rename")vocabularyOpenSetModal(id);
  if(action==="delete")vocabularyDeleteSets(ids);
  if(action==="clear"){vocabularySelectedSetIds.clear();vocabularyRenderFolders();if(vocabularyOpenSetId)vocabularyRenderSetDetail(vocabularyOpenSetId)}
}
async function vocabularyMoveSets(ids,targetParentId){
  const moving=ids.map(vocabularyGetSet).filter(Boolean);if(!moving.length)return;
  if(moving.some(set=>!vocabularyCanMoveSet(set.id,targetParentId||null)))return;
  const siblings=vocabularySetChildren(targetParentId||null).filter(set=>!ids.includes(set.id));let order=siblings.length;
  moving.forEach(set=>{set.parentId=targetParentId||null;set.order=order++;set.updatedAt=Date.now()});
  await Promise.all(moving.map(saveVocabularySet));vocabularySelectedSetIds.clear();vocabularyCloseContextMenu();await vocabularyRefresh()
}

function vocabularySiblingOrder(parentId){return vocabularySetChildren(parentId||null)}
function vocabularySetDropParentFromElement(element){
  if(!element)return undefined;
  if(element.matches("[data-set-breadcrumb-root],[data-set-drop-parent-root]"))return null;
  if(element.matches("[data-set-breadcrumb],[data-set-drop-parent]"))return element.dataset.setBreadcrumb||element.dataset.setDropParent||null;
  if(element.matches("#closeVocabularySetDetail")){
    const current=vocabularyGetSet(vocabularyOpenSetId);
    return current?.parentId||null;
  }
  return undefined;
}
function vocabularySetPathLabel(set){
  const path=[];let current=set;
  while(current){path.unshift(current.name);current=vocabularyGetSet(current.parentId)}
  return path.join(" / ");
}
function vocabularyRenderSetDropRail(draggedId){
  const rail=vocabularyElement("#vocabularySetDropRail");if(!rail)return;
  const invalid=new Set([draggedId]);vocabularySetDescendantIds(draggedId).forEach(id=>invalid.add(id));
  const options=vocabularySets.filter(set=>!invalid.has(set.id));
  rail.innerHTML='<span>Đến:</span><button type="button" data-set-drop-parent-root>Word Sets</button>'+options.map(set=>'<button type="button" data-set-drop-parent="'+set.id+'">'+vocabularyEscape(vocabularySetPathLabel(set))+'</button>').join("");
  rail.classList.remove("hidden");
}
async function vocabularyMoveSetRelative(id,targetId,mode){
  const moving=vocabularyGetSet(id),target=vocabularyGetSet(targetId);if(!moving||!target||id===targetId)return;
  if(mode==="inside"){
    if(!vocabularyCanMoveSet(id,target.id))return;
    moving.parentId=target.id;moving.order=vocabularySetChildren(target.id).length;moving.updatedAt=Date.now();await saveVocabularySet(moving);await vocabularyRefresh();return
  }
  const parentId=target.parentId||null;if(!vocabularyCanMoveSet(id,parentId))return;
  const siblings=vocabularySetChildren(parentId).filter(set=>set.id!==id);
  const targetIndex=siblings.findIndex(set=>set.id===target.id);const insertAt=Math.max(0,targetIndex+(mode==="after"?1:0));
  siblings.splice(insertAt,0,moving);
  await Promise.all(siblings.map((set,index)=>{set.parentId=parentId;set.order=index;set.updatedAt=Date.now();return saveVocabularySet(set)}));
  await vocabularyRefresh()
}

function vocabularyBindSetEvents(){
  const wordGrid=vocabularyElement("#vocabularySetWordGrid");
  wordGrid?.addEventListener("dragstart",event=>event.preventDefault(),true);
  wordGrid?.addEventListener("contextmenu",event=>{
    const word=event.target.closest("[data-word-id]");if(!word)return;
    event.preventDefault();event.stopPropagation();
    vocabularyOpenWordContextMenu(word.dataset.wordId,event.clientX,event.clientY,vocabularySelectedWordIds.has(word.dataset.wordId));
  },true);
  vocabularyElement("#openCreateVocabularySet")?.addEventListener("click",event=>{event.stopPropagation();vocabularyToggleSetAddFab()});vocabularyElement("#vocabularySetForm")?.addEventListener("submit",vocabularyCreateSet);vocabularyElement("#closeVocabularySetDetail")?.addEventListener("click",vocabularyCloseSet);vocabularyElement("#openAddWordsMenu")?.addEventListener("click",event=>{event.stopPropagation();vocabularyToggleAddFab()});vocabularyElement("#vocabularySetDetailMenu")?.addEventListener("click",event=>vocabularyOpenContextMenu(vocabularyOpenSetId,event.clientX,event.clientY));
  vocabularyElement("#vocabularyBankPickerSearch")?.addEventListener("input",vocabularyRenderBankPicker);vocabularyElement("#vocabularyBankPickerList")?.addEventListener("change",vocabularyUpdateBankSelection);vocabularyElement("#vocabularyAddSelectedWords")?.addEventListener("click",vocabularyAddSelectedFromBank);vocabularyElement("#vocabularyManualWordForm")?.addEventListener("submit",vocabularyAddManualWord);vocabularyElement("#vocabularyCsvInput")?.addEventListener("change",event=>vocabularyImportCsv(event.target.files?.[0]));
  
  vocabularyElement("#vocabularyActiveSet")?.addEventListener("change",event=>{vocabularyCalendarFilter=event.target.value;vocabularyRenderCalendar()});

  const bankList=vocabularyElement("#vocabularyWordList");
  let bankLassoState=null;
  let bankSuppressClick=false;
  let bankLassoOverlay=vocabularyElement("#vocabularyBankLassoGlobal");
  if(!bankLassoOverlay){
    bankLassoOverlay=document.createElement("div");
    bankLassoOverlay.id="vocabularyBankLassoGlobal";
    bankLassoOverlay.className="vocabulary-bank-lasso-global";
    document.body.appendChild(bankLassoOverlay);
  }

  function vocabularyBankLassoAllowedTarget(target){
    const view=vocabularyElement("#vocabularyWordBankView");
    const screen=vocabularyElement("#screenVocabulary");
    if(!view?.classList.contains("active")||!screen?.classList.contains("active"))return false;
    if(target.closest("button,a,input,select,textarea,label,.vocabulary-context-menu,.vocabulary-modal,.vocabulary-plan-overlay,.topbar,.vocabulary-lab-sidebar"))return false;
    return true
  }

  function vocabularyUpdateBankLasso(clientX,clientY){
    if(!bankLassoState)return;
    const dx=clientX-bankLassoState.startX,dy=clientY-bankLassoState.startY;
    if(!bankLassoState.active&&Math.hypot(dx,dy)<5)return;
    bankLassoState.active=true;

    const left=Math.min(bankLassoState.startX,clientX),top=Math.min(bankLassoState.startY,clientY);
    const right=Math.max(bankLassoState.startX,clientX),bottom=Math.max(bankLassoState.startY,clientY);
    Object.assign(bankLassoOverlay.style,{display:"block",left:left+"px",top:top+"px",width:(right-left)+"px",height:(bottom-top)+"px"});

    vocabularySelectedBankWordIds.clear();
    bankList?.querySelectorAll("[data-bank-word-id]").forEach(card=>{
      const box=card.getBoundingClientRect();
      const hit=box.left<right&&box.right>left&&box.top<bottom&&box.bottom>top;
      if(hit)vocabularySelectedBankWordIds.add(card.dataset.bankWordId);
      card.classList.toggle("selected",hit);
      const mark=card.querySelector(".vocabulary-bank-select-mark");if(mark)mark.textContent=hit?"✓":"";
    })
  }

  function vocabularyFinishBankLasso(clientX,clientY,cancelled=false){
    if(!bankLassoState)return;
    const wasActive=bankLassoState.active;
    bankLassoState=null;
    document.body.classList.remove("vocabulary-bank-lassoing");
    bankLassoOverlay.style.display="none";
    if(cancelled||!wasActive)return;
    bankSuppressClick=true;setTimeout(()=>{bankSuppressClick=false},0);
    if(vocabularySelectedBankWordIds.size)vocabularyOpenBankContextMenu(clientX+8,clientY+8);
    else vocabularyCloseBankContextMenu()
  }

  document.addEventListener("mousedown",event=>{
    if(event.button!==0)return;

    const bankCard=event.target.closest("[data-bank-word-id]");
    const clickedCardBody=bankCard&&!event.target.closest("button,a,input,select,textarea,label");
    const clickedSelectedCard=clickedCardBody&&vocabularySelectedBankWordIds?.has(bankCard.dataset.bankWordId);

    if(clickedSelectedCard){
      vocabularySelectedBankWordIds.delete(bankCard.dataset.bankWordId);
      vocabularyCloseBankContextMenu();
      vocabularyRenderWordBank();
      bankSuppressClick=true;
      setTimeout(()=>{bankSuppressClick=false},0);
      return
    }

    if(vocabularySelectedBankWordIds?.size&&!event.target.closest("#vocabularyBankContextMenu")){
      vocabularySelectedBankWordIds.clear();
      vocabularyCloseBankContextMenu();
      vocabularyRenderWordBank();
    }

    if(!vocabularyBankLassoAllowedTarget(event.target))return;
    document.getSelection()?.removeAllRanges();
    vocabularyCloseBankContextMenu();
    document.body.classList.add("vocabulary-bank-lassoing");
    bankLassoState={startX:event.clientX,startY:event.clientY,active:false}
  },true);

  window.addEventListener("mousemove",event=>{
    if(!bankLassoState)return;
    event.preventDefault();
    vocabularyUpdateBankLasso(event.clientX,event.clientY)
  },{passive:false});

  window.addEventListener("mouseup",event=>{
    if(bankLassoState)vocabularyFinishBankLasso(event.clientX,event.clientY,false)
  });

  window.addEventListener("blur",()=>{
    if(bankLassoState)vocabularyFinishBankLasso(0,0,true)
  });

  let wordLassoState=null;
  let suppressWordGridClick=false;

  let wordLassoOverlay=vocabularyElement("#vocabularyWordLassoGlobal");
  if(!wordLassoOverlay){
    wordLassoOverlay=document.createElement("div");
    wordLassoOverlay.id="vocabularyWordLassoGlobal";
    wordLassoOverlay.className="vocabulary-lasso vocabulary-word-lasso vocabulary-word-lasso-global";
    document.body.appendChild(wordLassoOverlay);
  }

  function vocabularyWordLassoAllowedTarget(target){
    const wordSetsView=vocabularyElement("#vocabularyWordSetsView");
    const screen=vocabularyElement("#screenVocabulary");
    if(!wordSetsView?.classList.contains("set-open")||!screen?.classList.contains("active"))return false;
    if(target.closest("button,a,input,select,textarea,label,[data-set-id]"))return false;
    if(target.closest(".vocabulary-context-menu,.vocabulary-modal,.vocabulary-plan-overlay,.vocabulary-add-direct-overlay,.vocabulary-add-fab,.topbar,.vocabulary-lab-sidebar"))return false;
    return true;
  }

  function vocabularyUpdateWordLasso(clientX,clientY){
    if(!wordLassoState)return;
    const dx=clientX-wordLassoState.startClientX;
    const dy=clientY-wordLassoState.startClientY;
    if(!wordLassoState.active&&Math.hypot(dx,dy)<5)return;
    wordLassoState.active=true;

    const left=Math.min(wordLassoState.startClientX,clientX);
    const top=Math.min(wordLassoState.startClientY,clientY);
    const right=Math.max(wordLassoState.startClientX,clientX);
    const bottom=Math.max(wordLassoState.startClientY,clientY);

    Object.assign(wordLassoOverlay.style,{
      display:"block",
      left:left+"px",
      top:top+"px",
      width:(right-left)+"px",
      height:(bottom-top)+"px"
    });

    vocabularySelectedWordIds.clear();
    wordGrid?.querySelectorAll("[data-word-id]").forEach(card=>{
      const box=card.getBoundingClientRect();
      const hit=box.left<right&&box.right>left&&box.top<bottom&&box.bottom>top;
      if(hit)vocabularySelectedWordIds.add(card.dataset.wordId);
      card.classList.toggle("selected",hit);
    });
  }

  function vocabularyFinishWordLasso(clientX,clientY,cancelled=false){
    if(!wordLassoState)return;
    const wasActive=wordLassoState.active;
    wordLassoState=null;
    document.body.classList.remove("vocabulary-word-lassoing");
    wordLassoOverlay.style.display="none";

    if(cancelled||!wasActive)return;

    suppressWordGridClick=true;
    setTimeout(()=>{suppressWordGridClick=false},0);

    if(vocabularySelectedWordIds.size){
      const first=[...vocabularySelectedWordIds][0];
      vocabularyOpenWordContextMenu(first,clientX+8,clientY+8,true);
    }else{
      vocabularyCloseWordContextMenu();
    }
  }

  document.addEventListener("mousedown",event=>{
    if(event.button!==0||!vocabularyWordLassoAllowedTarget(event.target))return;
    document.getSelection()?.removeAllRanges();
    vocabularyCloseWordContextMenu();
    document.body.classList.add("vocabulary-word-lassoing");
    wordLassoState={
      startClientX:event.clientX,
      startClientY:event.clientY,
      active:false
    };
  },true);

  window.addEventListener("mousemove",event=>{
    if(!wordLassoState)return;
    event.preventDefault();
    vocabularyUpdateWordLasso(event.clientX,event.clientY);
  },{passive:false});

  window.addEventListener("mouseup",event=>{
    if(!wordLassoState)return;
    vocabularyFinishWordLasso(event.clientX,event.clientY,false);
  });

  window.addEventListener("blur",()=>{
    if(wordLassoState)vocabularyFinishWordLasso(0,0,true);
  });

  const folderGrid=vocabularyElement("#vocabularyFolderGrid");
  let lassoState=null;
  let suppressFolderGridClick=false;

  function vocabularyFinishLasso(event,cancelled=false){
    if(!lassoState)return;
    const wasActive=lassoState.active;
    if(folderGrid.hasPointerCapture(event.pointerId))folderGrid.releasePointerCapture(event.pointerId);
    lassoState=null;
    const lasso=vocabularyElement("#vocabularySetLasso");if(lasso)lasso.style.display="none";
    if(cancelled||!wasActive)return;
    suppressFolderGridClick=true;
    setTimeout(()=>{suppressFolderGridClick=false},0);
    if(vocabularySelectedSetIds.size){
      vocabularyOpenContextMenu([...vocabularySelectedSetIds][0],event.clientX+8,event.clientY+8,true);
    }else{
      vocabularyCloseContextMenu();
    }
  }

  folderGrid?.addEventListener("pointerdown",event=>{
    if(event.button!==0||!event.isPrimary||event.target.closest("[data-set-id]")||event.target.closest("button,a,input,select,textarea"))return;
    const rect=folderGrid.getBoundingClientRect();
    lassoState={pointerId:event.pointerId,startClientX:event.clientX,startClientY:event.clientY,startX:event.clientX-rect.left,startY:event.clientY-rect.top,rect,active:false};
    vocabularyCloseContextMenu();
    folderGrid.setPointerCapture(event.pointerId);
  });
  folderGrid?.addEventListener("pointermove",event=>{
    if(!lassoState||event.pointerId!==lassoState.pointerId)return;
    const dx=event.clientX-lassoState.startClientX;
    const dy=event.clientY-lassoState.startClientY;
    if(!lassoState.active&&Math.hypot(dx,dy)<6)return;
    lassoState.active=true;
    event.preventDefault();
    const x=event.clientX-lassoState.rect.left;
    const y=event.clientY-lassoState.rect.top;
    const left=Math.min(x,lassoState.startX);
    const top=Math.min(y,lassoState.startY);
    const width=Math.abs(x-lassoState.startX);
    const height=Math.abs(y-lassoState.startY);
    const lasso=vocabularyElement("#vocabularySetLasso");
    if(lasso)Object.assign(lasso.style,{display:"block",left:left+"px",top:top+"px",width:width+"px",height:height+"px"});
    const selection={left:Math.min(lassoState.startClientX,event.clientX),top:Math.min(lassoState.startClientY,event.clientY),right:Math.max(lassoState.startClientX,event.clientX),bottom:Math.max(lassoState.startClientY,event.clientY)};
    vocabularySelectedSetIds.clear();
    folderGrid.querySelectorAll("[data-set-id]").forEach(folder=>{
      const box=folder.getBoundingClientRect();
      const hit=box.left<selection.right&&box.right>selection.left&&box.top<selection.bottom&&box.bottom>selection.top;
      if(hit)vocabularySelectedSetIds.add(folder.dataset.setId);
      folder.classList.toggle("selected",hit);
    });
  });
  folderGrid?.addEventListener("pointerup",event=>vocabularyFinishLasso(event));
  folderGrid?.addEventListener("pointercancel",event=>vocabularyFinishLasso(event,true));
  document.addEventListener("click",event=>{
    const bankDelete=event.target.closest("[data-bank-selection-delete]");if(bankDelete){event.preventDefault();event.stopPropagation();vocabularyDeleteSelectedBankWords();return}
    const bankClear=event.target.closest("[data-bank-selection-clear]");if(bankClear){event.preventDefault();event.stopPropagation();vocabularyClearBankSelection();return}
    if(bankSuppressClick){event.preventDefault();event.stopPropagation();bankSuppressClick=false;return}
    if(event.button===0&&vocabularySelectedBankWordIds?.size&&!event.target.closest("#vocabularyBankContextMenu")){
      vocabularyClearBankSelection();
      return
    }
    const bankCard=event.target.closest("[data-bank-word-id]");
    if(bankCard&&!event.target.closest("button,a,input,select,textarea")){
      vocabularySwitchView("flashcards");
      vocabularyFlashcardOpenSingleWord(bankCard.dataset.bankWordId,{sourceType:"word-bank",sourceId:"all",sourceLabel:"Word Bank",returnView:"word-bank"});
      return
    }
    if(suppressFolderGridClick&&event.target.closest("#vocabularyFolderGrid")){event.preventDefault();suppressFolderGridClick=false;return}
    if(suppressWordGridClick&&event.target.closest("#vocabularySetWordGrid")){event.preventDefault();suppressWordGridClick=false;return}
    const planHistoryDelete=event.target.closest("[data-plan-history-delete-key]");if(planHistoryDelete){event.preventDefault();event.stopPropagation();vocabularyDeletePlanHistory(planHistoryDelete.dataset.planHistoryDeleteKey);return}
    const planHistoryUse=event.target.closest("[data-plan-history-key]");if(planHistoryUse){event.preventDefault();event.stopPropagation();vocabularyUsePlanHistory(planHistoryUse.dataset.planHistoryKey);return}
    const planStep=event.target.closest("[data-plan-step]");if(planStep){
      const input=vocabularyElement("#vocabularyPlanPace");
      if(input){
        const next=Math.max(Number(input.min)||1,Math.min(Number(input.max)||100,(Number(input.value)||8)+Number(planStep.dataset.planStep||0)));
        input.value=String(next);
        input.dispatchEvent(new Event("input",{bubbles:true}));
      }
      return
    }
    const fabAction=event.target.closest("[data-vocabulary-fab-action]");if(fabAction){event.stopPropagation();vocabularyHandleFabAction(fabAction.dataset.vocabularyFabAction);return}
    const createKind=event.target.closest("[data-set-create-kind]");if(createKind){event.stopPropagation();vocabularyToggleSetAddFab(false);vocabularyOpenSetModal("",createKind.dataset.setCreateKind,vocabularyOpenSetId||null);return}
    const setMoveTarget=event.target.closest("[data-set-move-target]");if(setMoveTarget){event.stopPropagation();const ids=vocabularyContextSetIds();vocabularyMoveSets(ids,setMoveTarget.dataset.setMoveTarget||null);return}
    const setColor=event.target.closest("[data-set-color]");if(setColor){event.stopPropagation();const set=vocabularyGetSet(vocabularyContextSetId);if(!set)return;set.color=setColor.dataset.setColor;set.updatedAt=Date.now();saveVocabularySet(set).then(()=>{vocabularyCloseContextMenu();vocabularyRefresh()});return}
    const breadcrumb=event.target.closest("[data-set-breadcrumb]");if(breadcrumb){vocabularyOpenSet(breadcrumb.dataset.setBreadcrumb);return}
    if(event.target.closest("[data-set-breadcrumb-root]")){vocabularyCloseSet();return}
    if(!event.target.closest("#vocabularyAddFab"))vocabularyToggleAddFab(false);
    if(!event.target.closest("#vocabularySetAddFab"))vocabularyToggleSetAddFab(false);
    const close=event.target.closest("[data-close-vocabulary-modal]");if(close){vocabularyCloseModal(close.dataset.closeVocabularyModal);return}
    const emptyCreate=event.target.closest("#vocabularyEmptyCreateSet");if(emptyCreate){vocabularyOpenSetModal();return}
    const more=event.target.closest("[data-set-more]");if(more){event.stopPropagation();vocabularyOpenContextMenu(more.dataset.setMore,event.clientX,event.clientY);return}
    const select=event.target.closest("[data-set-select]");if(select){event.stopPropagation();const id=select.dataset.setSelect;vocabularySelectedSetIds.has(id)?vocabularySelectedSetIds.delete(id):vocabularySelectedSetIds.add(id);vocabularyRenderFolders();return}
    const action=event.target.closest("[data-set-menu-action]");if(action){vocabularyHandleContextAction(action.dataset.setMenuAction);return}
    const wordAction=event.target.closest("[data-word-menu-action]");if(wordAction){vocabularyHandleWordContextAction(wordAction.dataset.wordMenuAction);return}
    const wordTarget=event.target.closest("[data-word-context-target]");if(wordTarget){vocabularyMoveWordsToSet(wordTarget.dataset.wordContextTarget);return}
    const folder=event.target.closest("[data-set-id]");if(folder){const id=folder.dataset.setId;if(event.ctrlKey||event.metaKey||event.shiftKey){vocabularySelectedSetIds.has(id)?vocabularySelectedSetIds.delete(id):vocabularySelectedSetIds.add(id);vocabularyOpenSetId?vocabularyRenderSetDetail(vocabularyOpenSetId):vocabularyRenderFolders()}else vocabularyOpenSet(id);return}
    const word=event.target.closest("[data-word-id]");if(word){
      const id=word.dataset.wordId;
      if(event.ctrlKey||event.metaKey||event.shiftKey){
        vocabularySelectedWordIds.has(id)?vocabularySelectedWordIds.delete(id):vocabularySelectedWordIds.add(id);
        vocabularyRenderSetDetail(vocabularyOpenSetId);
      }else{
        vocabularySelectedWordIds.clear();
        vocabularyRenderSetDetail(vocabularyOpenSetId);
      }
      return
    }
    if(!event.target.closest("#vocabularyBankContextMenu")&&!event.target.closest("[data-bank-word-id]"))vocabularyCloseBankContextMenu();
        if(!event.target.closest("#vocabularySetContextMenu"))vocabularyCloseContextMenu();
    if(!event.target.closest("#vocabularyWordContextMenu"))vocabularyCloseWordContextMenu();
    if(!event.target.closest("[data-set-id]")&&!event.target.closest("#vocabularySetContextMenu")&&event.target.closest("#vocabularyFolderGrid")){vocabularySelectedSetIds.clear();vocabularyRenderFolders()}
  });
  document.addEventListener("contextmenu",event=>{
    const bankWord=event.target.closest("[data-bank-word-id]");if(bankWord&&vocabularyElement("#vocabularyWordBankView")?.classList.contains("active")){event.preventDefault();const id=bankWord.dataset.bankWordId;if(!vocabularySelectedBankWordIds.has(id)){vocabularySelectedBankWordIds.clear();vocabularySelectedBankWordIds.add(id);vocabularyRenderWordBank()}vocabularyOpenBankContextMenu(event.clientX,event.clientY);return}
    const word=event.target.closest("[data-word-id]");if(word){event.preventDefault();vocabularyOpenWordContextMenu(word.dataset.wordId,event.clientX,event.clientY,vocabularySelectedWordIds.has(word.dataset.wordId));return}
    const folder=event.target.closest("[data-set-id]");if(!folder)return;event.preventDefault();vocabularyOpenContextMenu(folder.dataset.setId,event.clientX,event.clientY,true)
  });
  let vocabularyDraggedSetId="";
  document.addEventListener("dragstart",event=>{
    const folder=event.target.closest("[data-set-id]");if(!folder)return;
    vocabularyDraggedSetId=folder.dataset.setId;
    vocabularyRenderSetDropRail(vocabularyDraggedSetId);
    event.dataTransfer.effectAllowed="move";
    event.dataTransfer.setData("text/vocabulary-set",vocabularyDraggedSetId);
    folder.classList.add("dragging");
  });
  document.addEventListener("dragend",event=>{
    event.target.closest("[data-set-id]")?.classList.remove("dragging");
    vocabularyDraggedSetId="";
    vocabularyElement("#vocabularySetDropRail")?.classList.add("hidden");
    document.querySelectorAll(".vocabulary-folder.drag-before,.vocabulary-folder.drag-after,.vocabulary-folder.drag-inside").forEach(el=>el.classList.remove("drag-before","drag-after","drag-inside"));document.querySelectorAll(".vocabulary-drop-parent-active").forEach(el=>el.classList.remove("vocabulary-drop-parent-active"));
  });
  document.addEventListener("dragover",event=>{
    if(!vocabularyDraggedSetId)return;

    const breadcrumbTarget=event.target.closest("[data-set-breadcrumb-root],[data-set-breadcrumb],[data-set-drop-parent-root],[data-set-drop-parent],#closeVocabularySetDetail");
    if(breadcrumbTarget){
      const parentId=vocabularySetDropParentFromElement(breadcrumbTarget);
      if(parentId===undefined||!vocabularyCanMoveSet(vocabularyDraggedSetId,parentId))return;
      event.preventDefault();
      document.querySelectorAll(".vocabulary-folder.drag-before,.vocabulary-folder.drag-after,.vocabulary-folder.drag-inside").forEach(el=>el.classList.remove("drag-before","drag-after","drag-inside"));
      document.querySelectorAll(".vocabulary-drop-parent-active").forEach(el=>el.classList.remove("vocabulary-drop-parent-active"));
      breadcrumbTarget.classList.add("vocabulary-drop-parent-active");
      return;
    }

    const target=event.target.closest("[data-set-id]");if(!target||target.dataset.setId===vocabularyDraggedSetId)return;
    const targetSet=vocabularyGetSet(target.dataset.setId);if(!targetSet)return;
    const box=target.getBoundingClientRect();const ratio=(event.clientX-box.left)/Math.max(1,box.width);
    const mode=ratio>.28&&ratio<.72?"inside":(ratio<=.5?"before":"after");
    const parentId=mode==="inside"?targetSet.id:(targetSet.parentId||null);
    if(!vocabularyCanMoveSet(vocabularyDraggedSetId,parentId))return;
    event.preventDefault();
    document.querySelectorAll(".vocabulary-drop-parent-active").forEach(el=>el.classList.remove("vocabulary-drop-parent-active"));
    document.querySelectorAll(".vocabulary-folder.drag-before,.vocabulary-folder.drag-after,.vocabulary-folder.drag-inside").forEach(el=>el.classList.remove("drag-before","drag-after","drag-inside"));
    target.classList.add("drag-"+mode);target.dataset.dropMode=mode;
  });
  document.addEventListener("drop",event=>{
    if(!vocabularyDraggedSetId)return;

    const breadcrumbTarget=event.target.closest("[data-set-breadcrumb-root],[data-set-breadcrumb],[data-set-drop-parent-root],[data-set-drop-parent],#closeVocabularySetDetail");
    if(breadcrumbTarget){
      const parentId=vocabularySetDropParentFromElement(breadcrumbTarget);
      if(parentId===undefined||!vocabularyCanMoveSet(vocabularyDraggedSetId,parentId))return;
      event.preventDefault();
      breadcrumbTarget.classList.remove("vocabulary-drop-parent-active");
      vocabularyMoveSets([vocabularyDraggedSetId],parentId);
      return;
    }

    const target=event.target.closest("[data-set-id]");if(!target)return;
    event.preventDefault();const mode=target.dataset.dropMode||"after";target.classList.remove("drag-before","drag-after","drag-inside");delete target.dataset.dropMode;
    vocabularyMoveSetRelative(vocabularyDraggedSetId,target.dataset.setId,mode)
  });

}

initVocabulary=function(){vocabularyLegacyInit();vocabularyBindSetEvents();vocabularyRefresh().catch(error=>console.error("Could not load Word Sets:",error))};
