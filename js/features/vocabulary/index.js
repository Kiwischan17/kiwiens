let vocabularyWords=[];
let vocabularyEditingId="";
let vocabularyCurrentCard=0;
let vocabularyCardOrder=[];
let vocabularyCardFlipped=false;
let vocabularyFlashcardSource={type:"word-bank",id:"all",label:"Word Bank"};
let vocabularyFlashcardReturnView=null;
let vocabularyFlashcardFocus="";
let vocabularyFlashcardMode="";
let vocabularyFlashcardModes=new Set();
let vocabularyFlashcardSize=null;
let vocabularyRecipeBuilderActive=false;
let vocabularyRecipeSelectedWordIds=new Set();
let vocabularyRecipeWordPickerOpen=false;
let vocabularyFlashcardSession=[];
let vocabularyFlashcardResults={again:0,hard:0,good:0,easy:0};
let vocabularyFlashcardSessionStartedAt=0;
let vocabularyFlashcardDifficultIds=[];
let vocabularyFlashcardAnswered=false;
let vocabularySelectedBankWordIds=new Set();
let vocabularyFlashcardRecorder=null;
let vocabularyFlashcardRecorderStream=null;
let vocabularyFlashcardRecorderChunks=[];
let vocabularyFlashcardRecordingUrl="";
let vocabularyFlashcardRecordingWordId="";
let vocabularyFlashcardIsRecording=false;
let vocabularyCalendarCursor=new Date();
let vocabularySelectedDate=new Date();
let vocabularyPlanMode="pace";
let vocabularyPlan=null;
const VOCABULARY_PLAN_KEY="kiwi-vocabulary-plan-v1";
const VOCABULARY_RECIPE_KEY="kiwi-vocabulary-recipes-v1";
const VOCABULARY_DAILY_STUDY_KEY="kiwi-vocabulary-daily-study-v1";

function vocabularyElement(selector){return document.querySelector(selector)}
function vocabularyEscape(value){return escapeHtml(String(value??""))}
function vocabularyNormalize(value){return String(value??"").trim().toLocaleLowerCase("en")}
function vocabularyDateKey(date){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-")}
function vocabularyParseDate(value){const [year,month,day]=String(value).split("-").map(Number);return new Date(year,month-1,day)}
function vocabularySameDate(a,b){return vocabularyDateKey(a)===vocabularyDateKey(b)}
function vocabularyFormatDate(date){return new Intl.DateTimeFormat("vi-VN",{weekday:"long",day:"numeric",month:"long"}).format(date)}
function vocabularyFormatMonth(date){const value=new Intl.DateTimeFormat("vi-VN",{month:"long",year:"numeric"}).format(date);return value.charAt(0).toUpperCase()+value.slice(1)}

function vocabularyLoadPlan(){try{vocabularyPlan=JSON.parse(localStorage.getItem(VOCABULARY_PLAN_KEY)||"null")}catch{vocabularyPlan=null}}
function vocabularySavePlan(){localStorage.setItem(VOCABULARY_PLAN_KEY,JSON.stringify(vocabularyPlan))}
function vocabularyDailyStudyLog(){
  try{return JSON.parse(localStorage.getItem(VOCABULARY_DAILY_STUDY_KEY)||"{}")||{}}catch{return {}}
}
function vocabularyStudiedIdsForDate(date){
  const log=vocabularyDailyStudyLog(),key=vocabularyDateKey(date);
  return new Set(Array.isArray(log[key])?log[key]:[])
}
function vocabularyMarkWordStudied(wordId,date=new Date()){
  if(!wordId)return;
  const log=vocabularyDailyStudyLog(),key=vocabularyDateKey(date);
  const ids=new Set(Array.isArray(log[key])?log[key]:[]);
  ids.add(wordId);log[key]=[...ids];
  localStorage.setItem(VOCABULARY_DAILY_STUDY_KEY,JSON.stringify(log))
}
function vocabularyStudiedWordsForDate(date){
  const ids=vocabularyStudiedIdsForDate(date);
  return vocabularyWords.filter(word=>ids.has(word.id))
}
function vocabularyScheduleFor(date){
  const key=vocabularyDateKey(date);
  const session=vocabularyPlan?.sessions?.find(item=>item.date===key);
  if(!session)return {newWords:0,reviews:0,practice:0};
  const index=vocabularyPlan.sessions.indexOf(session);
  return {newWords:session.count,reviews:index?Math.min(12,4+index*2):0,practice:index?3:0};
}

function vocabularyFilteredWords(){
  const query=vocabularyNormalize(vocabularyElement("#vocabularySearch")?.value);
  const topic=vocabularyElement("#vocabularyTopicFilter")?.value||"all";
  return vocabularyWords.filter(item=>{const matchesTopic=topic==="all"||item.topic===topic;const searchable=[item.word,item.ipa,item.meaning,item.example,item.topic].map(vocabularyNormalize).join(" ");return matchesTopic&&(!query||searchable.includes(query))});
}

function vocabularyUpdateStats(){
  const count=vocabularyWords.length;
  const topics=new Set(vocabularyWords.map(item=>item.topic).filter(Boolean)).size;
  const learned=Math.min(count,vocabularyPlan?.learned||0);
  const selectedSchedule=vocabularyScheduleFor(vocabularySelectedDate);
  [["#vocabularyWordCount",count],["#vocabularyTopicCount",topics],["#vocabularyProgressWords",count],["#vocabularyProgressLearned",learned],["#vocabularyProgressDue",selectedSchedule.reviews],["#vocabularyLearnedCount",learned]].forEach(([selector,value])=>{const element=vocabularyElement(selector);if(element)element.textContent=String(value)});
  const flashcardCount=vocabularyElement("#flashcardCount");if(flashcardCount)flashcardCount.textContent=count?count+" thẻ trong Word Bank":"Chưa có thẻ";
  const progress=vocabularyElement("#vocabularyProgressBar");if(progress)progress.style.width=Math.min(100,Math.round(learned/40*100))+"%";
}

function vocabularyRenderTopicFilter(){
  const select=vocabularyElement("#vocabularyTopicFilter");if(!select)return;
  const current=select.value||"all";
  const topics=[...new Set(vocabularyWords.map(item=>item.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi"));
  select.innerHTML=['<option value="all">Tất cả chủ đề</option>',...topics.map(topic=>'<option value="'+vocabularyEscape(topic)+'">'+vocabularyEscape(topic)+"</option>")].join("");
  select.value=topics.includes(current)?current:"all";
}

function vocabularyRenderWordBank(){
  const list=vocabularyElement("#vocabularyWordList");if(!list)return;
  const words=vocabularyFilteredWords();
  if(!words.length){list.innerHTML=`<div class="vocabulary-empty"><span aria-hidden="true">Aa</span><strong>${vocabularyWords.length?"Không tìm thấy từ phù hợp":"Word Bank chưa có từ nào"}</strong><p>${vocabularyWords.length?"Hãy thử một từ khóa khác hoặc thay đổi bộ lọc chủ đề.":"Thêm từ đầu tiên để bắt đầu xây dựng bộ flashcards và lịch ôn tập."}</p></div>`;return}
  list.innerHTML=words.map(item=>`<article class="vocabulary-word-card ${vocabularySelectedBankWordIds.has(item.id)?"selected":""}" data-bank-word-id="${item.id}"><span class="vocabulary-bank-select-mark" aria-hidden="true">${vocabularySelectedBankWordIds.has(item.id)?"✓":""}</span><div class="vocabulary-word-main"><div class="vocabulary-word-heading"><h3>${vocabularyEscape(item.word)}</h3>${item.topic?`<span>${vocabularyEscape(item.topic)}</span>`:""}</div><p class="vocabulary-meaning">${vocabularyEscape(item.meaning)}</p>${item.example?`<p class="vocabulary-example">“${vocabularyEscape(item.example)}”</p>`:""}</div><div class="vocabulary-word-actions"><button class="vocabulary-icon-button" type="button" data-vocabulary-speak="${vocabularyEscape(item.word)}" aria-label="Nghe phát âm ${vocabularyEscape(item.word)}">▶</button><button class="vocabulary-text-button" type="button" data-vocabulary-edit="${item.id}">Sửa</button><button class="vocabulary-text-button danger" type="button" data-vocabulary-delete="${item.id}">Xóa</button></div></article>`).join("");
}

function vocabularyResetForm(){vocabularyElement("#vocabularyForm")?.reset();vocabularyEditingId="";const submit=vocabularyElement("#vocabularySubmit");if(submit)submit.textContent="Thêm vào Word Bank";vocabularyElement("#vocabularyCancelEdit")?.classList.add("hidden")}
function vocabularyEditWord(id){const item=vocabularyWords.find(word=>word.id===id);if(!item)return;vocabularyEditingId=id;vocabularyElement("#vocabularyWord").value=item.word||"";const ipaInput=vocabularyElement("#vocabularyIpa");if(ipaInput)ipaInput.value=item.ipa||"";vocabularyElement("#vocabularyMeaning").value=item.meaning||"";vocabularyElement("#vocabularyExample").value=item.example||"";vocabularyElement("#vocabularyTopic").value=item.topic||"";vocabularyElement("#vocabularySubmit").textContent="Lưu thay đổi";vocabularyElement("#vocabularyCancelEdit").classList.remove("hidden");vocabularyElement("#vocabularyWord").focus()}

async function vocabularySubmitWord(event){
  event.preventDefault();
  const word=vocabularyElement("#vocabularyWord").value.trim();const ipa=vocabularyElement("#vocabularyIpa")?.value.trim()||"";const meaning=vocabularyElement("#vocabularyMeaning").value.trim();const example=vocabularyElement("#vocabularyExample").value.trim();const topic=vocabularyElement("#vocabularyTopic").value.trim();
  if(!word||!meaning){vocabularyShowMessage("Vui lòng nhập từ và nghĩa trước khi lưu.");return}
  const existing=vocabularyWords.find(item=>item.id===vocabularyEditingId);
  const item={id:existing?.id||createVocabularyWordId(),word,ipa,meaning,example,topic,createdAt:existing?.createdAt||Date.now(),updatedAt:Date.now()};
  try{await saveVocabularyWord(item);await vocabularyRefresh();vocabularyResetForm();vocabularyShowMessage(existing?"Đã cập nhật từ vựng.":"Đã thêm từ vào Word Bank.",true)}catch(error){console.error("Could not save vocabulary word:",error);vocabularyShowMessage("Không thể lưu từ vựng. Vui lòng thử lại.")}
}

async function vocabularyRemoveWord(id){const item=vocabularyWords.find(word=>word.id===id);if(!item||!window.confirm(`Xóa “${item.word}” khỏi Word Bank?`))return;try{await deleteVocabularyWord(id);await vocabularyRefresh();if(vocabularyEditingId===id)vocabularyResetForm();vocabularyShowMessage("Đã xóa từ khỏi Word Bank.",true)}catch(error){console.error("Could not delete vocabulary word:",error);vocabularyShowMessage("Không thể xóa từ vựng. Vui lòng thử lại.")}}
function vocabularySpeak(word){if(!("speechSynthesis" in window)){vocabularyShowMessage("Trình duyệt hiện tại chưa hỗ trợ phát âm.");return}speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(word);utterance.lang="en-US";utterance.rate=.9;speechSynthesis.speak(utterance)}
function vocabularyShowMessage(message,good=false){const element=vocabularyElement("#vocabularyMessage");if(!element)return;element.textContent=message;element.className="vocabulary-message"+(good?" good":"");window.clearTimeout(vocabularyShowMessage.timer);vocabularyShowMessage.timer=window.setTimeout(()=>{element.textContent="";element.className="vocabulary-message"},2800)}

function vocabularyFocusView(view){
  const panel=document.querySelector(`[data-vocabulary-panel="${view}"]`);if(!panel)return;
  requestAnimationFrame(()=>{
    const globalTopbar=document.querySelector(".topbar");const topbarHeight=globalTopbar?.getBoundingClientRect().height||72;
    const target=Math.max(0,window.scrollY+panel.getBoundingClientRect().top-topbarHeight-10);
    window.scrollTo({top:target,behavior:"smooth"});
  });
}

function vocabularySwitchView(view){
  if(view!=="word-bank"&&vocabularySelectedBankWordIds?.size){vocabularySelectedBankWordIds.clear()}
  const labels={calendar:"Calendar","word-bank":"Word Bank","word-sets":"Word Sets",flashcards:"Flashcards",practice:"Practice",progress:"Progress"};
  document.querySelectorAll("[data-vocabulary-panel]").forEach(panel=>panel.classList.toggle("active",panel.dataset.vocabularyPanel===view));
  document.querySelectorAll(".vocabulary-nav-item").forEach(button=>{const active=button.dataset.vocabularyView===view;button.classList.toggle("active",active);button.setAttribute("aria-current",active?"page":"false")});
  const label=vocabularyElement("#vocabularyCurrentViewLabel");if(label)label.textContent=labels[view]||"Vocabulary Lab";
  vocabularyElement(".vocabulary-lab-shell")?.classList.remove("menu-open");vocabularyElement("#vocabularyMenuButton")?.setAttribute("aria-expanded","false");
  if(view==="flashcards")vocabularyRenderFlashcardsHome();if(view==="calendar")vocabularyRenderCalendar();vocabularyFocusView(view);
}

function vocabularyFlashcardIcon(name){
  const icons={
    folder:'<svg viewBox="0 0 32 32" fill="none"><path d="M4 10a4 4 0 0 1 4-4h6l3 3h7a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V10Z" fill="#F8DDE5" stroke="#C95D79" stroke-width="1.6"/><path d="M5 13h22" stroke="#C95D79" stroke-width="1.6"/></svg>',
    leaf:'<svg viewBox="0 0 32 32" fill="none"><path d="M16 27V15M16 20c-6 0-10-4-10-10 6 0 10 4 10 10Zm0-5c0-6 4-10 10-10 0 6-4 10-10 10Z" fill="#DDEBDA" stroke="#72906B" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    cards:'<svg viewBox="0 0 32 32" fill="none"><rect x="8" y="5" width="18" height="22" rx="4" fill="#E6EEF7" stroke="#58779A" stroke-width="1.6"/><path d="M8 9H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h12" stroke="#8AA0BA" stroke-width="1.6"/><path d="M13 12h8M13 17h8M13 22h5" stroke="#58779A" stroke-width="1.6" stroke-linecap="round"/></svg>',
    bookmark:'<svg viewBox="0 0 32 32" fill="none"><path d="M8 5h16v23l-8-5-8 5V5Z" fill="#F8DDE5" stroke="#C95D79" stroke-width="1.6"/><path d="M12 10h8" stroke="#C95D79" stroke-width="1.6" stroke-linecap="round"/></svg>',
    audio:'<svg viewBox="0 0 28 28" fill="none"><path d="M5 11h5l6-5v16l-6-5H5v-6Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 10a6 6 0 0 1 0 8M23 7a10 10 0 0 1 0 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    mic:'<svg viewBox="0 0 28 28" fill="none"><rect x="10" y="4" width="8" height="14" rx="4" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 14a7.5 7.5 0 0 0 15 0M14 21.5V25M10 25h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };
  return icons[name]||icons.cards
}
function vocabularyFlashcardMemory(word){
  const memory=word?.memory||{};
  return {status:memory.status||"new",lastReviewed:memory.lastReviewed||null,nextReview:memory.nextReview||null,difficulty:memory.difficulty||"new",reviewCount:Number(memory.reviewCount||0),correctStreak:Number(memory.correctStreak||0),intervalDays:Number(memory.intervalDays||0),starred:Boolean(memory.starred)}
}
function vocabularyFlashcardIsDue(word){
  const next=vocabularyFlashcardMemory(word).nextReview;if(!next)return false;
  const time=new Date(next).getTime();return Number.isFinite(time)&&time<=Date.now()
}
function vocabularyFlashcardSourceWords(){
  let words;
  if(Array.isArray(vocabularyFlashcardSource.wordIds)){
    const ids=new Set(vocabularyFlashcardSource.wordIds);
    words=vocabularyWords.filter(word=>ids.has(word.id))
  }else if(vocabularyFlashcardSource.type==="calendar")words=vocabularyFlashcardCalendarWords(vocabularyParseDate(vocabularyFlashcardSource.id)).all;
  else if(vocabularyFlashcardSource.type==="word-set"){const set=typeof vocabularyGetSet==="function"?vocabularyGetSet(vocabularyFlashcardSource.id):null;words=set&&typeof vocabularySetWords==="function"?vocabularySetWords(set):[]}
  else if(vocabularyFlashcardSource.type==="topic")words=vocabularyWords.filter(word=>(word.topic||"")===vocabularyFlashcardSource.id);
  else words=[...vocabularyWords];
  if(vocabularyRecipeBuilderActive&&vocabularyRecipeSelectedWordIds.size){
    words=words.filter(word=>vocabularyRecipeSelectedWordIds.has(word.id))
  }
  return words
}
function vocabularyFlashcardFocusWords(words=vocabularyFlashcardSourceWords()){
  return words.filter(word=>{
    const memory=vocabularyFlashcardMemory(word);
    if(vocabularyFlashcardFocus==="new")return memory.reviewCount===0;
    if(vocabularyFlashcardFocus==="due")return vocabularyFlashcardIsDue(word);
    if(vocabularyFlashcardFocus==="difficult")return memory.difficulty==="hard"||memory.difficulty==="again";
    return true
  })
}
function vocabularyFlashcardDueWords(){return vocabularyWords.filter(vocabularyFlashcardIsDue)}
function vocabularyFlashcardPlannedWordsForDate(date){
  const key=vocabularyDateKey(date);const planned=[];
  if(typeof vocabularyActivePlans==="function"&&typeof vocabularySetWords==="function"){
    vocabularyActivePlans().forEach(set=>{
      const sessions=[...(set.plan?.sessions||[])].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
      const index=sessions.findIndex(item=>item.date===key);if(index<0)return;
      const offset=sessions.slice(0,index).reduce((sum,item)=>sum+Number(item.count||0),0);
      const count=Number(sessions[index]?.count||0);
      planned.push(...vocabularySetWords(set).slice(offset,offset+count))
    })
  }
  return [...new Map(planned.map(word=>[word.id,word])).values()]
}
function vocabularyFlashcardPlannedWordsForToday(){return vocabularyFlashcardPlannedWordsForDate(new Date())}
function vocabularyFlashcardDueWordsForDate(date){
  const end=new Date(date);end.setHours(23,59,59,999);
  return vocabularyWords.filter(word=>{
    const next=vocabularyFlashcardMemory(word).nextReview;if(!next)return false;
    const parsed=new Date(next);return Number.isFinite(parsed.getTime())&&parsed.getTime()<=end.getTime()
  })
}
function vocabularyFlashcardCalendarWords(date){
  const studied=vocabularyStudiedWordsForDate(date);
  const studiedIds=new Set(studied.map(word=>word.id));
  const review=vocabularyFlashcardDueWordsForDate(date).filter(word=>!studiedIds.has(word.id));
  const reviewIds=new Set(review.map(word=>word.id));
  const planned=vocabularyFlashcardPlannedWordsForDate(date);
  const fresh=planned.filter(word=>!reviewIds.has(word.id)&&!studiedIds.has(word.id)&&vocabularyFlashcardMemory(word).reviewCount===0);
  return {review,fresh,studied,all:[...new Map([...review,...fresh].map(word=>[word.id,word])).values()]}
}
function vocabularyFlashcardOpenSingleWord(wordId,{sourceType="word-bank",sourceId="all",sourceLabel="Word Bank",returnView=null}={}){
  const word=vocabularyWords.find(item=>item.id===wordId);if(!word)return;
  vocabularyFlashcardCleanupRecording(true);
  vocabularyFlashcardReturnView=returnView;
  vocabularyFlashcardSource={type:sourceType,id:sourceId,label:sourceLabel,wordIds:[word.id]};
  vocabularyFlashcardFocus="all";
  vocabularyFlashcardMode="flip";
  vocabularyFlashcardModes=new Set(["flip"]);
  vocabularyFlashcardSize=1;
  vocabularyFlashcardSession=[{id:word.id,mode:"flip",rating:null}];
  vocabularyCardOrder=[word.id];
  vocabularyCurrentCard=0;
  vocabularyCardFlipped=false;
  vocabularyFlashcardAnswered=false;
  vocabularyFlashcardResults={again:0,hard:0,good:0,easy:0};
  vocabularyFlashcardDifficultIds=[];
  vocabularyFlashcardSessionStartedAt=Date.now();
  vocabularyFlashcardShow("session");
  vocabularyRenderFlashcard()
}
function vocabularyFlashcardShow(step){
  ["Home","Setup","Session","Complete"].forEach(name=>vocabularyElement("#vocabularyFlashcards"+name)?.classList.toggle("hidden",name.toLowerCase()!==step))
}
function vocabularyRenderFlashcardsHome(){
  vocabularyFlashcardShow("home");
  const hour=new Date().getHours();const greeting=hour<12?"Good morning ☀️":hour<18?"Good afternoon 🌿":"Good evening 🌙";
  const greetingEl=vocabularyElement("#vocabularyFlashcardsGreeting");if(greetingEl)greetingEl.textContent=greeting;
  const due=vocabularyFlashcardDueWords();const status=vocabularyElement("#vocabularyTodayReviewStatus");const start=vocabularyElement("[data-fc-start-today]");
  if(status)status.innerHTML=due.length?'<b id="vocabularyTodayReviewCount">'+due.length+'</b> words are ready':'You’re all caught up for today.';
  if(start){start.disabled=!due.length;start.innerHTML=due.length?'Start Review <span>→</span>':'Nothing due today'}
  const recipes=vocabularyElement("#vocabularyFlashcardRecipes");if(recipes){
    let saved=[];try{saved=JSON.parse(localStorage.getItem(VOCABULARY_RECIPE_KEY)||"[]")}catch{}
    recipes.innerHTML=saved.length?saved.map((recipe,index)=>'<button type="button" data-fc-recipe="'+index+'" data-fc-recipe-id="'+vocabularyEscape(recipe.id||String(index))+'" data-recipe-color="'+vocabularyEscape(recipe.color||"strawberry")+'"><span>'+vocabularyFlashcardIcon("bookmark")+'</span><div><strong>'+vocabularyEscape(recipe.name||"Practice recipe")+'</strong><small>'+vocabularyEscape(recipe.summary||"Saved practice")+'</small></div><i>›</i></button>').join(""):'<div class="vocabulary-fc-empty-recipe"><strong>No recipes yet</strong><span>Save a setup to begin faster next time.</span></div>'
  }
}
function vocabularyFlashcardSourceOptions(type){
  if(type==="calendar"){const date=vocabularyParseDate(vocabularyFlashcardSource.id);const words=vocabularyFlashcardCalendarWords(date).all;return [{id:vocabularyFlashcardSource.id,label:vocabularyFlashcardSource.label||"Daily Review",count:words.length}]}
  if(type==="word-set"){const sets=typeof vocabularySets!=="undefined"?vocabularySets:[];return sets.map(set=>({id:set.id,label:set.name,count:typeof vocabularySetWords==="function"?vocabularySetWords(set).length:0}))}
  if(type==="topic")return [...new Set(vocabularyWords.map(word=>word.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"en")).map(topic=>({id:topic,label:topic,count:vocabularyWords.filter(word=>word.topic===topic).length}));
  return [{id:"all",label:"Word Bank",count:vocabularyWords.length}]
}
function vocabularyOpenFlashcardSetup(type="word-bank",id=null,{recipe=false,returnView=null}={}){
  const options=vocabularyFlashcardSourceOptions(type);const selected=options.find(option=>option.id===id)||options[0]||{id:"all",label:type==="topic"?"Topic":type==="word-set"?"Word Set":"Word Bank",count:0};
  vocabularyRecipeBuilderActive=Boolean(recipe);
  vocabularyRecipeSelectedWordIds.clear();
  vocabularyRecipeWordPickerOpen=false;
  vocabularyFlashcardReturnView=returnView;
  vocabularyFlashcardSource={type,id:selected.id,label:selected.label};
  vocabularyFlashcardFocus="";
  vocabularyFlashcardModes=new Set();
  vocabularyFlashcardMode="";
  vocabularyFlashcardSize=null;
  vocabularyFlashcardShow("setup");vocabularyRenderFlashcardSetup()
}
function vocabularyReturnFromFlashcards(){
  vocabularyFlashcardCleanupRecording(true);
  if(vocabularyFlashcardReturnView&&vocabularyFlashcardReturnView!=="flashcards"){
    const target=vocabularyFlashcardReturnView;
    vocabularyFlashcardReturnView=null;
    vocabularySwitchView(target);
    return
  }
  vocabularyFlashcardReturnView=null;
  vocabularyRenderFlashcardsHome()
}
function vocabularyRenderFlashcardSetup(){
  const options=vocabularyFlashcardSourceOptions(vocabularyFlashcardSource.type);
  const selected=options.find(option=>option.id===vocabularyFlashcardSource.id)||options[0];if(selected){vocabularyFlashcardSource.id=selected.id;vocabularyFlashcardSource.label=selected.label}
  const sourceCard=vocabularyElement("#vocabularyFlashcardSourceCard");
  const sourceType=vocabularyFlashcardSource.type;
  const dropdownSource=sourceType==="topic"||sourceType==="word-set";
  const sourceIconHtml=vocabularyFlashcardIcon(sourceType==="word-set"?"folder":sourceType==="topic"?"leaf":"cards");
  if(sourceCard){
    sourceCard.className="vocabulary-fc-source-card "+(dropdownSource?"vocabulary-fc-source-dropdown":"vocabulary-fc-source-static");
    if(dropdownSource){
      sourceCard.innerHTML='<button class="vocabulary-fc-source-trigger" type="button" data-fc-source-toggle aria-expanded="false"><span class="vocabulary-fc-source-icon">'+sourceIconHtml+'</span><span class="vocabulary-fc-source-copy"><strong>'+vocabularyEscape(selected?.label||"No source")+'</strong><small>'+Number(selected?.count||0)+' words</small></span><span class="kiwi-chevron" aria-hidden="true"></span></button><div class="vocabulary-fc-source-options hidden" data-fc-source-options>'+options.map(option=>'<button type="button" data-fc-source-option="'+vocabularyEscape(option.id)+'" class="'+(option.id===vocabularyFlashcardSource.id?"active":"")+'"><span><b>'+vocabularyEscape(option.label)+'</b><small>'+Number(option.count||0)+' words</small></span><i>'+(option.id===vocabularyFlashcardSource.id?"✓":"")+'</i></button>').join("")+'</div>';
    }else{
      sourceCard.innerHTML='<div class="vocabulary-fc-source-static-row"><span class="vocabulary-fc-source-icon">'+sourceIconHtml+'</span><span class="vocabulary-fc-source-copy"><strong>'+vocabularyEscape(selected?.label||"No source")+'</strong><small>'+Number(vocabularyRecipeSelectedWordIds.size||selected?.count||0)+' words</small></span>'+(vocabularyRecipeBuilderActive&&sourceType==="word-bank"?'<button class="vocabulary-fc-choose-words" id="vocabularyRecipeChooseWords" type="button">Choose words</button>':'')+'</div>';
    }
  }
  const recipeBuilder=vocabularyElement("#vocabularyRecipeBuilder"),picker=vocabularyElement("#vocabularyRecipeWordPicker"),wordGrid=vocabularyElement("#vocabularyRecipeWordGrid");
  recipeBuilder?.classList.toggle("hidden",!vocabularyRecipeBuilderActive);
  if(picker)picker.classList.toggle("hidden",!(vocabularyRecipeBuilderActive&&vocabularyRecipeWordPickerOpen));
  if(wordGrid&&vocabularyRecipeBuilderActive){
    const sourcePool=vocabularyWords;
    wordGrid.innerHTML=sourcePool.map(word=>'<button type="button" class="vocabulary-recipe-word-card '+(vocabularyRecipeSelectedWordIds.has(word.id)?"selected":"")+'" data-recipe-word-id="'+word.id+'"><span class="vocabulary-recipe-word-check">'+(vocabularyRecipeSelectedWordIds.has(word.id)?"✓":"")+'</span><b>'+vocabularyEscape(word.word)+'</b><small>'+vocabularyEscape(word.meaning||"")+'</small></button>').join("");
  }
  const words=vocabularyFlashcardSourceWords();const counts={all:words.length,due:words.filter(vocabularyFlashcardIsDue).length,new:words.filter(word=>vocabularyFlashcardMemory(word).reviewCount===0).length,difficult:words.filter(word=>["hard","again"].includes(vocabularyFlashcardMemory(word).difficulty)).length};
  const focus=vocabularyElement("#vocabularyFlashcardFocusChoices");if(focus)focus.innerHTML=[["due","Due"],["new","New"],["difficult","Difficult"],["all","All"]].map(([key,label])=>'<button type="button" data-fc-focus="'+key+'" class="'+(vocabularyFlashcardFocus===key?"active":"")+'" '+(counts[key]===0&&key!=="all"?"disabled":"")+'><b>'+label+'</b><span>'+counts[key]+'</span></button>').join("");
  document.querySelectorAll("[data-fc-mode]").forEach(button=>{
    const mode=button.dataset.fcMode;
    const active=mode==="mixed"?vocabularyFlashcardModes.size===4:vocabularyFlashcardModes.has(mode);
    button.classList.toggle("active",active)
  });
  document.querySelectorAll("[data-fc-size]").forEach(button=>button.classList.toggle("active",String(button.dataset.fcSize)===String(vocabularyFlashcardSize)));
  const ready=Boolean(vocabularyFlashcardFocus)&&vocabularyFlashcardModes.size>0&&vocabularyFlashcardSize!==null&&vocabularyFlashcardFocusWords().length>0;
  const start=vocabularyElement("[data-fc-start]");if(start)start.disabled=!ready;
  const save=vocabularyElement("[data-fc-save-recipe]");if(save)save.disabled=!ready
}
function vocabularyFlashcardMixedMode(word,index){
  const modes=[...vocabularyFlashcardModes];
  if(!modes.length)return "flip";
  const memory=vocabularyFlashcardMemory(word);
  if(modes.length===4&&["again","hard"].includes(memory.difficulty))return index%2?"spell":"speak";
  return modes[index%modes.length]
}
function vocabularyPrepareCards(shuffle=false,words=null){
  vocabularyFlashcardCleanupRecording(true);
  if(!words&&(!vocabularyFlashcardFocus||!vocabularyFlashcardModes.size||vocabularyFlashcardSize===null)){vocabularyRenderFlashcardSetup();return}
  let source=words?[...words]:vocabularyFlashcardFocusWords();
  if(shuffle||vocabularyFlashcardModes.size>1){for(let index=source.length-1;index>0;index--){const target=Math.floor(Math.random()*(index+1));[source[index],source[target]]=[source[target],source[index]]}}
  const limit=vocabularyFlashcardSize==="all"?source.length:Math.min(Number(vocabularyFlashcardSize)||10,source.length);
  vocabularyFlashcardSession=source.slice(0,limit).map((word,index)=>({id:word.id,mode:vocabularyFlashcardMixedMode(word,index),rating:null}));
  vocabularyCardOrder=vocabularyFlashcardSession.map(item=>item.id);vocabularyCurrentCard=0;vocabularyCardFlipped=false;vocabularyFlashcardAnswered=false;
  vocabularyFlashcardResults={again:0,hard:0,good:0,easy:0};vocabularyFlashcardDifficultIds=[];vocabularyFlashcardSessionStartedAt=Date.now();
  if(vocabularyFlashcardSession.length){vocabularyFlashcardShow("session");vocabularyRenderFlashcard()}else vocabularyRenderFlashcardSetup()
}
function vocabularyCurrentWord(){const id=vocabularyFlashcardSession[vocabularyCurrentCard]?.id||vocabularyCardOrder[vocabularyCurrentCard];return vocabularyWords.find(item=>item.id===id)}
function vocabularyCurrentFlashcardMode(){return vocabularyFlashcardSession[vocabularyCurrentCard]?.mode||vocabularyFlashcardMode}
function vocabularySetFlashcardAnswered(answered=true){
  vocabularyFlashcardAnswered=answered;
  const ratings=vocabularyElement("#vocabularyFlashcardRatings");
  if(!ratings)return;
  ratings.classList.remove("hidden");
  ratings.classList.toggle("is-visible",answered)
}
function vocabularyFitFlashcardBack(){
  const back=vocabularyElement("#vocabularyFlashcardStage .vocabulary-flashcard-side.back");
  const content=back?.querySelector(".vocabulary-fc-back-content");
  if(!back||!content)return;
  content.style.setProperty("--fc-back-scale","1");
  requestAnimationFrame(()=>{
    const styles=getComputedStyle(back);
    const availableHeight=Math.max(1,back.clientHeight-parseFloat(styles.paddingTop||0)-parseFloat(styles.paddingBottom||0)-8);
    const availableWidth=Math.max(1,back.clientWidth-parseFloat(styles.paddingLeft||0)-parseFloat(styles.paddingRight||0)-8);
    const neededHeight=Math.max(1,content.scrollHeight);
    const neededWidth=Math.max(1,content.scrollWidth);
    const scale=Math.min(1,availableHeight/neededHeight,availableWidth/neededWidth);
    content.style.setProperty("--fc-back-scale",String(Math.max(.38,scale)));
  })
}
function vocabularyRenderFlashcard(){
  const stage=vocabularyElement("#vocabularyFlashcardStage");const counter=vocabularyElement("#vocabularyCardCounter");const progress=vocabularyElement("#vocabularyFlashcardProgress");const modeLabel=vocabularyElement("#vocabularyFlashcardModeLabel");if(!stage||!counter)return;
  const item=vocabularyCurrentWord();if(!item){vocabularyRenderFlashcardsHome();return}
  const mode=vocabularyCurrentFlashcardMode();counter.textContent=(vocabularyCurrentCard+1)+" / "+vocabularyFlashcardSession.length;
  if(progress)progress.style.width=(vocabularyCurrentCard/Math.max(1,vocabularyFlashcardSession.length)*100)+"%";
  if(modeLabel)modeLabel.textContent=({flip:"Flip",listen:"Listening",spell:"Spelling",speak:"Speaking"})[mode]||"Mixed";
  vocabularySetFlashcardAnswered(vocabularyFlashcardAnswered);
  const meaning=vocabularyEscape(item.meaning);const word=vocabularyEscape(item.word);const example=vocabularyEscape(item.example||"Add an example in Word Bank to study this word in context.");const ipa=vocabularyEscape(item.ipa||"");
  if(mode==="listen"){stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-listen"><span class="vocabulary-fc-card-label">LISTEN & RECALL</span><button class="vocabulary-fc-audio-orb" type="button" data-fc-listen>'+vocabularyFlashcardIcon("audio")+'</button><h2>What word do you hear?</h2><button class="vocabulary-fc-reveal" type="button" data-fc-reveal>Reveal answer</button><div class="vocabulary-fc-answer hidden"><strong>'+word+'</strong><p>'+meaning+'</p></div></div>';setTimeout(()=>vocabularySpeak(item.word),220);return}
  if(mode==="spell"){stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-input-task"><span class="vocabulary-fc-card-label">SPELL</span><button class="vocabulary-fc-mini-audio" type="button" data-fc-listen>'+vocabularyFlashcardIcon("audio")+'<span>Hear word</span></button><h2>'+meaning+'</h2><form data-fc-answer-form><input data-fc-answer-input autocomplete="off" placeholder="Type the English word…"><button type="submit">Check</button></form><div class="vocabulary-fc-feedback" data-fc-feedback></div></div>';return}
  if(mode==="speak"){
    const hasRecording=vocabularyFlashcardRecordingUrl&&vocabularyFlashcardRecordingWordId===item.id;
    stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-speak"><span class="vocabulary-fc-card-label">SPEAK</span><h2>'+word+'</h2>'+(ipa?'<span class="vocabulary-fc-ipa">'+ipa+'</span>':'')+'<p>'+example+'</p><button class="vocabulary-fc-mini-audio" type="button" data-fc-listen>'+vocabularyFlashcardIcon("audio")+'<span>Hear model</span></button><button class="vocabulary-fc-mic'+(vocabularyFlashcardIsRecording?' recording':'')+'" type="button" data-fc-speak>'+vocabularyFlashcardIcon("mic")+'</button><span class="vocabulary-fc-mic-copy">'+(vocabularyFlashcardIsRecording?'Recording… tap to stop':(hasRecording?'Record again':'Tap to speak'))+'</span><div class="vocabulary-fc-recording '+(hasRecording?'':'hidden')+'" data-fc-recording-panel>'+(hasRecording?'<audio controls preload="metadata" src="'+vocabularyEscape(vocabularyFlashcardRecordingUrl)+'"></audio><div class="vocabulary-fc-recording-actions"><button type="button" data-fc-record-again>Record again</button><button type="button" data-fc-record-delete>Delete</button></div>':'')+'</div><div class="vocabulary-fc-feedback" data-fc-feedback></div></div>';return
  }
  stage.innerHTML='<button class="vocabulary-fc-card vocabulary-fc-flip-card '+(vocabularyCardFlipped?"flipped":"")+'" type="button" data-vocabulary-flip aria-pressed="'+String(vocabularyCardFlipped)+'"><span class="vocabulary-flashcard-side front"><small>'+vocabularyEscape(item.topic||"ACTIVE RECALL")+'</small><strong>'+word+'</strong>'+(ipa?'<span class="vocabulary-fc-ipa">'+ipa+'</span>':'')+'<span class="vocabulary-fc-card-sound" role="button" tabindex="0" data-fc-listen>'+vocabularyFlashcardIcon("audio")+'</span><em>Tap to reveal</em></span><span class="vocabulary-flashcard-side back"><span class="vocabulary-fc-back-content"><small>'+word+'</small><strong>'+meaning+'</strong><p>'+example+'</p><em>How well did you remember it?</em></span></span></button>';
  vocabularyFitFlashcardBack()
}
async function vocabularyRateFlashcard(rating){
  if(!vocabularyFlashcardAnswered)return;
  const item=vocabularyCurrentWord();if(!item)return;
  const now=new Date();const memory=vocabularyFlashcardMemory(item);
  const reviewIntervals=[1,2,3,7,14,30];
  const previousReviews=Math.max(0,Number(memory.reviewCount)||0);
  const step=rating==="again"?0:rating==="hard"?Math.max(0,previousReviews-1):rating==="easy"?Math.min(reviewIntervals.length-1,previousReviews+1):Math.min(reviewIntervals.length-1,previousReviews);
  const interval=reviewIntervals[step];
  const next=new Date(now);next.setDate(next.getDate()+interval);
  const streak=rating==="again"?0:memory.correctStreak+1;
  const status=rating==="again"||rating==="hard"?"learning":rating==="easy"&&streak>=3?"mastered":streak>=2?"familiar":"learning";
  item.memory={...memory,status,lastReviewed:now.toISOString(),nextReview:next.toISOString(),difficulty:rating,reviewCount:previousReviews+1,correctStreak:streak,intervalDays:interval};
  item.updatedAt=Date.now();await saveVocabularyWord(item);vocabularyMarkWordStudied(item.id,new Date());vocabularyRenderCalendar();vocabularyFlashcardResults[rating]=(vocabularyFlashcardResults[rating]||0)+1;
  if(rating==="again"||rating==="hard")vocabularyFlashcardDifficultIds.push(item.id);
  vocabularyFlashcardSession[vocabularyCurrentCard].rating=rating;
  vocabularyFlashcardCleanupRecording(true);
  if(vocabularyCurrentCard<vocabularyFlashcardSession.length-1){vocabularyCurrentCard++;vocabularyCardFlipped=false;vocabularyFlashcardAnswered=false;vocabularyRenderFlashcard()}else vocabularyCompleteFlashcardSession()
}
function vocabularyCompleteFlashcardSession(){
  vocabularyFlashcardShow("complete");const total=new Set(vocabularyFlashcardSession.map(item=>item.id)).size;const good=vocabularyFlashcardResults.good+vocabularyFlashcardResults.easy;
  const copy=vocabularyElement("#vocabularyFlashcardCompleteCopy");if(copy)copy.textContent="You practiced "+total+" word"+(total===1?"":"s")+".";
  const g=vocabularyElement("#vocabularyResultGood"),h=vocabularyElement("#vocabularyResultHard"),a=vocabularyElement("#vocabularyResultAgain");
  if(g)g.textContent=String(good);if(h)h.textContent=String(vocabularyFlashcardResults.hard);if(a)a.textContent=String(vocabularyFlashcardResults.again);
  vocabularyElement("[data-fc-review-difficult]")?.classList.toggle("hidden",!vocabularyFlashcardDifficultIds.length)
}
function vocabularyStartTodayReview(){
  const words=vocabularyFlashcardDueWords();if(!words.length){vocabularyRenderFlashcardsHome();return}
  vocabularyFlashcardSource={type:"word-bank",id:"all",label:"Today's Review"};
  vocabularyFlashcardFocus="all";vocabularyFlashcardMode="mixed";vocabularyFlashcardSize=words.length;vocabularyPrepareCards(true,words)
}
function vocabularyStartCalendarReview(){
  const key=vocabularyDateKey(vocabularySelectedDate);const words=vocabularyFlashcardCalendarWords(vocabularySelectedDate).all;
  if(!words.length)return;
  vocabularySwitchView("flashcards");
  vocabularyFlashcardSource={type:"calendar",id:key,label:vocabularySameDate(vocabularySelectedDate,new Date())?"Today's Review":"Review · "+vocabularySelectedDate.toLocaleDateString("vi-VN")};
  vocabularyFlashcardFocus="";
  vocabularyFlashcardModes=new Set();
  vocabularyFlashcardMode="";
  vocabularyFlashcardSize=null;
  vocabularyFlashcardShow("setup");
  vocabularyRenderFlashcardSetup()
}
function vocabularyReviewDifficultAgain(){
  const words=[...new Set(vocabularyFlashcardDifficultIds)].map(id=>vocabularyWords.find(word=>word.id===id)).filter(Boolean);
  if(!words.length){vocabularyRenderFlashcardsHome();return}vocabularyFlashcardMode="mixed";vocabularyFlashcardSize="all";vocabularyPrepareCards(true,words)
}
function vocabularyCheckFlashcardAnswer(form){
  const input=form.querySelector("[data-fc-answer-input]");const feedback=form.parentElement.querySelector("[data-fc-feedback]");const item=vocabularyCurrentWord();if(!input||!item)return;
  const correct=vocabularyNormalize(input.value)===vocabularyNormalize(item.word);if(feedback){feedback.textContent=correct?"✓ Correct":"Answer: "+item.word;feedback.className="vocabulary-fc-feedback "+(correct?"good":"needs-work")}
  input.disabled=true;form.querySelector("button").disabled=true;vocabularySetFlashcardAnswered(true)
}
function vocabularyFlashcardCleanupRecording(revoke=true){
  if(vocabularyFlashcardRecorder&&vocabularyFlashcardRecorder.state!=="inactive"){
    try{vocabularyFlashcardRecorder.stop()}catch{}
  }
  vocabularyFlashcardRecorderStream?.getTracks?.().forEach(track=>track.stop());
  vocabularyFlashcardRecorderStream=null;
  vocabularyFlashcardRecorder=null;
  vocabularyFlashcardRecorderChunks=[];
  vocabularyFlashcardIsRecording=false;
  if(revoke&&vocabularyFlashcardRecordingUrl){
    URL.revokeObjectURL(vocabularyFlashcardRecordingUrl);
    vocabularyFlashcardRecordingUrl="";
    vocabularyFlashcardRecordingWordId="";
  }
}
function vocabularyFlashcardRunRecognition(item){
  const feedback=vocabularyElement("#vocabularyFlashcardStage [data-fc-feedback]");
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition||!item)return;
  try{
    const recognition=new Recognition();
    recognition.lang="en-US";recognition.interimResults=false;recognition.maxAlternatives=1;
    recognition.onresult=event=>{
      const heard=event.results?.[0]?.[0]?.transcript||"";
      const match=vocabularyNormalize(heard).includes(vocabularyNormalize(item.word));
      if(feedback){
        feedback.textContent=match?"✓ Heard: "+heard:"Heard: "+heard+" · You can record again";
        feedback.className="vocabulary-fc-feedback "+(match?"good":"needs-work");
      }
    };
    recognition.onerror=()=>{};
    recognition.start();
  }catch{}
}
async function vocabularyTrySpeaking(forceRestart=false){
  const feedback=vocabularyElement("#vocabularyFlashcardStage [data-fc-feedback]");
  const item=vocabularyCurrentWord();if(!item)return;

  if(vocabularyFlashcardIsRecording&&vocabularyFlashcardRecorder){
    try{vocabularyFlashcardRecorder.stop()}catch{}
    return
  }

  if(forceRestart&&vocabularyFlashcardRecordingUrl){
    URL.revokeObjectURL(vocabularyFlashcardRecordingUrl);
    vocabularyFlashcardRecordingUrl="";
    vocabularyFlashcardRecordingWordId="";
  }

  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){
    if(feedback)feedback.textContent="Recording is not available in this browser.";
    vocabularySetFlashcardAnswered(true);
    return
  }

  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    vocabularyFlashcardRecorderStream=stream;
    vocabularyFlashcardRecorderChunks=[];
    const recorder=new MediaRecorder(stream);
    vocabularyFlashcardRecorder=recorder;
    vocabularyFlashcardIsRecording=true;
    vocabularyFlashcardRecordingWordId=item.id;
    if(feedback){feedback.textContent="Recording… tap the microphone to stop.";feedback.className="vocabulary-fc-feedback"}
    vocabularyRenderFlashcard();

    recorder.ondataavailable=event=>{if(event.data&&event.data.size)vocabularyFlashcardRecorderChunks.push(event.data)};
    recorder.onerror=()=>{
      if(feedback)feedback.textContent="Couldn’t record that. Please try again.";
      vocabularyFlashcardRecorderStream?.getTracks?.().forEach(track=>track.stop());
      vocabularyFlashcardRecorderStream=null;
      vocabularyFlashcardIsRecording=false;
      vocabularyRenderFlashcard();
    };
    recorder.onstop=()=>{
      const mime=recorder.mimeType||"audio/webm";
      const blob=new Blob(vocabularyFlashcardRecorderChunks,{type:mime});
      if(vocabularyFlashcardRecordingUrl)URL.revokeObjectURL(vocabularyFlashcardRecordingUrl);
      vocabularyFlashcardRecordingUrl=blob.size?URL.createObjectURL(blob):"";
      vocabularyFlashcardRecordingWordId=item.id;
      vocabularyFlashcardRecorderChunks=[];
      vocabularyFlashcardIsRecording=false;
      vocabularyFlashcardRecorderStream?.getTracks?.().forEach(track=>track.stop());
      vocabularyFlashcardRecorderStream=null;
      vocabularyFlashcardRecorder=null;
      vocabularySetFlashcardAnswered(true);
      vocabularyRenderFlashcard();
    };

    recorder.start();
    vocabularyFlashcardRunRecognition(item);
  }catch(error){
    console.error("Could not start flashcard recording:",error);
    if(feedback)feedback.textContent="Microphone permission is needed to record your voice.";
    vocabularyFlashcardIsRecording=false;
    vocabularyFlashcardRecorderStream?.getTracks?.().forEach(track=>track.stop());
    vocabularyFlashcardRecorderStream=null;
  }
}
function vocabularyDeleteFlashcardRecording(){
  vocabularyFlashcardCleanupRecording(true);
  vocabularyFlashcardAnswered=false;
  vocabularySetFlashcardAnswered(false);
  vocabularyRenderFlashcard();
}

function vocabularySaveFlashcardRecipe(){
  if(!vocabularyFlashcardFocus||!vocabularyFlashcardModes.size||vocabularyFlashcardSize===null)return;
  const recipes=vocabularyRecipeStore()
  const source=vocabularyFlashcardSource.label||"Word Bank";
  const size=vocabularyFlashcardSize;
  const name=(vocabularyElement("#vocabularyRecipeName")?.value||"").trim()||source+" Practice";
  const color=document.querySelector('input[name="vocabularyRecipeColor"]:checked')?.value||"strawberry";
  const modes=[...vocabularyFlashcardModes];
  const wordIds=vocabularyRecipeSelectedWordIds.size?[...vocabularyRecipeSelectedWordIds]:[];
  const recipe={id:"recipe-"+Date.now(),name,color,summary:(wordIds.length||String(size))+" words · "+modes.map(mode=>mode[0].toUpperCase()+mode.slice(1)).join(" + "),source:{...vocabularyFlashcardSource},wordIds,focus:vocabularyFlashcardFocus,modes,size,createdAt:Date.now()};
  recipes.unshift(recipe);localStorage.setItem(VOCABULARY_RECIPE_KEY,JSON.stringify(recipes.slice(0,12)));vocabularyRecipeBuilderActive=false;vocabularyRenderFlashcardsHome()
}
function vocabularyRecipeStore(){
  try{return JSON.parse(localStorage.getItem(VOCABULARY_RECIPE_KEY)||"[]")}catch{return []}
}
function vocabularyCloseRecipeContextMenu(){
  vocabularyElement("#vocabularyRecipeContextMenu")?.classList.add("hidden")
}
function vocabularyOpenRecipeContextMenu(recipeId,x,y){
  const menu=vocabularyElement("#vocabularyRecipeContextMenu");if(!menu)return;
  menu.dataset.recipeId=String(recipeId);
  menu.classList.remove("hidden");
  const width=menu.offsetWidth||205,height=menu.offsetHeight||52,pad=8;
  menu.style.left=Math.max(pad,Math.min(x,window.innerWidth-width-pad))+"px";
  menu.style.top=Math.max(pad,Math.min(y,window.innerHeight-height-pad))+"px";
}
function vocabularyDeleteFlashcardRecipe(recipeId){
  const recipes=vocabularyRecipeStore(),next=recipes.filter((recipe,index)=>String(recipe.id||index)!==String(recipeId));
  if(next.length===recipes.length)return;
  localStorage.setItem(VOCABULARY_RECIPE_KEY,JSON.stringify(next));
  vocabularyCloseRecipeContextMenu();
  vocabularyRenderFlashcardsHome()
}
function vocabularyLoadFlashcardRecipe(index){
  const recipes=vocabularyRecipeStore(),recipe=recipes[index];if(!recipe)return;
  vocabularyRecipeBuilderActive=true;
  vocabularyRecipeWordPickerOpen=false;
  vocabularyRecipeSelectedWordIds=new Set((recipe.wordIds||[]).filter(id=>vocabularyWords.some(word=>word.id===id)));
  vocabularyFlashcardSource=recipe.source||{type:"word-bank",id:"all",label:"Word Bank"};
  vocabularyFlashcardFocus=["due","new","difficult","all"].includes(recipe.focus)?recipe.focus:"all";
  const legacy=recipe.mode&&recipe.mode!=="mixed"?[recipe.mode]:["flip","listen","spell","speak"];
  vocabularyFlashcardModes=new Set((recipe.modes||legacy).filter(mode=>["flip","listen","spell","speak"].includes(mode)));
  if(!vocabularyFlashcardModes.size)vocabularyFlashcardModes.add("flip");
  vocabularyFlashcardMode=vocabularyFlashcardModes.size===4?"mixed":[...vocabularyFlashcardModes][0];
  vocabularyFlashcardSize=recipe.size||10;
  vocabularyFlashcardShow("setup");vocabularyRenderFlashcardSetup();
  const name=vocabularyElement("#vocabularyRecipeName");if(name)name.value=recipe.name||"";
  const color=document.querySelector('input[name="vocabularyRecipeColor"][value="'+(recipe.color||"strawberry")+'"]');if(color)color.checked=true
}

function vocabularyRenderCalendar(){
  const grid=vocabularyElement("#vocabularyCalendarGrid");const monthLabel=vocabularyElement("#vocabularyCalendarMonth");if(!grid||!monthLabel)return;
  monthLabel.textContent=vocabularyFormatMonth(vocabularyCalendarCursor);
  const first=new Date(vocabularyCalendarCursor.getFullYear(),vocabularyCalendarCursor.getMonth(),1);const offset=(first.getDay()+6)%7;const start=new Date(first);start.setDate(1-offset);
  grid.innerHTML="";
  for(let index=0;index<42;index++){const date=new Date(start);date.setDate(start.getDate()+index);const groups=typeof vocabularyFlashcardCalendarWords==="function"?vocabularyFlashcardCalendarWords(date):{study:[],carry:[],review:[],studied:[]};const button=document.createElement("button");button.type="button";button.className="vocabulary-calendar-day"+(date.getMonth()!==first.getMonth()?" outside":"")+(vocabularySameDate(date,vocabularySelectedDate)?" selected":"")+(vocabularySameDate(date,new Date())?" today":"");button.dataset.calendarDate=vocabularyDateKey(date);const tags=[];if(groups.study?.length)tags.push(`<span class="vocabulary-calendar-tag study"><svg class="vocabulary-calendar-tag-dot" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4"></circle></svg>${groups.study.length} học mới</span>`);if(groups.carry?.length)tags.push(`<span class="vocabulary-calendar-tag carry"><svg class="vocabulary-calendar-tag-dot" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4"></circle></svg>${groups.carry.length} carry</span>`);if(groups.review?.length)tags.push(`<span class="vocabulary-calendar-tag review"><svg class="vocabulary-calendar-tag-dot" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4"></circle></svg>${groups.review.length} ôn lại</span>`);if(groups.studied?.length)tags.push(`<span class="vocabulary-calendar-tag studied"><svg class="vocabulary-calendar-tag-dot" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4"></circle></svg>✓ ${groups.studied.length} đã học</span>`);button.innerHTML=`<span class="vocabulary-day-number">${date.getDate()}</span><span class="vocabulary-calendar-tags">${tags.join("")}</span>`;grid.appendChild(button)}
  vocabularyRenderSelectedDay();vocabularyRenderWeekOverview();vocabularyUpdateStats();
}

function vocabularyRenderSelectedDay(){
  const schedule=vocabularyScheduleFor(vocabularySelectedDate);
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

  const estimated=Math.max(0,Math.max(5,groups.fresh.length)+(groups.review.length?Math.max(4,Math.ceil(groups.review.length*.7)):0));
  const totalEl=vocabularyElement("#vocabularyTotalTime");if(totalEl)totalEl.textContent=groups.all.length?estimated+" phút":"0 phút";

  const renderWords=(title,words,type,emptyCopy)=>{
    const wordMarkup=words.length
      ? '<div class="vocabulary-calendar-word-list">'+words.map(word=>'<button type="button" class="vocabulary-calendar-word '+type+'" data-calendar-word="'+word.id+'"><b>'+vocabularyEscape(word.word)+'</b><small>'+vocabularyEscape(word.meaning||"")+'</small><span>›</span></button>').join('')+'</div>'
      : '<p class="vocabulary-calendar-word-empty">'+emptyCopy+'</p>';
    return '<section class="vocabulary-calendar-word-group '+type+'"><div class="vocabulary-calendar-word-head"><div><span class="vocabulary-calendar-word-dot"></span><strong>'+title+'</strong></div><em>'+words.length+'</em></div>'+wordMarkup+'</section>'
  };

  if(!groups.all.length&&!groups.studied.length&&!schedule.newWords&&!schedule.reviews){
    list.innerHTML='<div class="vocabulary-session-empty"><span class="vocabulary-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3h8l4 4v14H7zM15 3v5h4M10 12h6m-6 4h6"/></svg></span><div><strong>Chưa có từ nào cho ngày này.</strong><span>Khi Study Plan hoặc lịch ôn tạo từ cho ngày này, chúng sẽ hiện rõ ở đây.</span></div></div>';
  }else{
    list.innerHTML=renderWords("Từ mới",groups.fresh,"new","Không có từ mới cụ thể cho ngày này.")+renderWords("Ôn lại / còn sót",groups.review,"review","Chưa có từ nào cần ôn vào ngày này.")+renderWords("Đã học hôm nay",groups.studied,"studied","Chưa ghi nhận từ nào đã học.");
  }

  const start=vocabularyElement("#vocabularyStartSession");
  if(start){
    start.disabled=!groups.all.length;
    start.innerHTML=groups.all.length?'▶ Set up review':'No words to review';
  }
}
function vocabularyRenderWeekOverview(){
  const bars=vocabularyElement("#vocabularyWeekBars");const title=vocabularyElement("#vocabularyWeekTitle");if(!bars||!title)return;
  const start=new Date(vocabularySelectedDate);start.setDate(start.getDate()-((start.getDay()+6)%7));
  const days=[];for(let index=0;index<7;index++){const date=new Date(start);date.setDate(start.getDate()+index);const studied=vocabularyStudiedWordsForDate(date);days.push({date,studied,active:studied.length>0})}
  const completed=days.filter(day=>day.active).length;
  const ring=vocabularyElement("#vocabularyWeekRingProgress");const count=vocabularyElement("#vocabularyWeekProgressCount");const message=vocabularyElement("#vocabularyWeekProgressMessage");
  if(count)count.textContent=`${completed}/7`;
  if(message)message.textContent=completed>0?"Bạn đang đi đúng hướng!":"Bắt đầu nhịp học tuần này";
  if(ring){const circumference=138.23;ring.style.strokeDasharray=String(circumference);ring.style.strokeDashoffset=String(circumference*(1-completed/7))}
  title.textContent="Weekly Progress";
  const labels=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  bars.innerHTML=days.map((day,index)=>`<div class="vocabulary-week-day ${day.active?"active":""}" title="${day.studied.length} word${day.studied.length===1?"":"s"} studied"><span class="vocabulary-week-dot">${day.active?"✓":""}</span><b>${labels[index]}</b></div>`).join("");
}


function vocabularyOpenPlan(){
  const overlay=vocabularyElement("#vocabularyPlanOverlay");const start=vocabularyElement("#vocabularyPlanStart");const deadline=vocabularyElement("#vocabularyPlanDeadline");const today=new Date();if(start)start.value=vocabularyDateKey(today);const target=new Date(today);target.setDate(today.getDate()+10);if(deadline)deadline.value=vocabularyDateKey(target);overlay?.classList.remove("hidden");vocabularyUpdatePlanSummary();start?.focus();
}
function vocabularyClosePlan(){vocabularyElement("#vocabularyPlanOverlay")?.classList.add("hidden")}
function vocabularySetPlanMode(mode){vocabularyPlanMode=mode;document.querySelectorAll("[data-plan-mode]").forEach(button=>button.classList.toggle("active",button.dataset.planMode===mode));vocabularyElement("#vocabularyPaceField")?.classList.toggle("hidden",mode!=="pace");vocabularyElement("#vocabularyDeadlineField")?.classList.toggle("hidden",mode!=="deadline");vocabularyUpdatePlanSummary()}
function vocabularySelectedWeekdays(){return [...document.querySelectorAll(".vocabulary-plan-days input:checked")].map(input=>Number(input.value))}
function vocabularyPlanValues(){
  const start=vocabularyParseDate(vocabularyElement("#vocabularyPlanStart").value);const weekdays=vocabularySelectedWeekdays();const deadline=vocabularyParseDate(vocabularyElement("#vocabularyPlanDeadline").value);let pace=Math.max(1,Math.min(40,Number(vocabularyElement("#vocabularyPlanPace").value)||8));
  if(vocabularyPlanMode==="deadline"&&weekdays.length){let sessions=0;const cursor=new Date(start);while(cursor<=deadline&&sessions<100){if(weekdays.includes(cursor.getDay()))sessions++;cursor.setDate(cursor.getDate()+1)}pace=Math.ceil(40/Math.max(1,sessions))}
  return {start,weekdays,deadline,pace};
}
function vocabularyBuildSessions(values){const sessions=[];let remaining=40;const cursor=new Date(values.start);let guard=0;while(remaining>0&&guard<370){if(values.weekdays.includes(cursor.getDay())){const count=Math.min(values.pace,remaining);sessions.push({date:vocabularyDateKey(cursor),count});remaining-=count}cursor.setDate(cursor.getDate()+1);guard++}return sessions}
function vocabularyUpdatePlanSummary(){const values=vocabularyPlanValues();if(!values.weekdays.length){vocabularyElement("#vocabularyPlanSummary").textContent="Chọn ít nhất một ngày học để tiếp tục.";return}const sessions=vocabularyBuildSessions(values);const last=sessions.at(-1);vocabularyElement("#vocabularyPlanSummary").textContent=`${sessions.length} buổi học · ${values.pace} từ mới mỗi buổi${last?` · hoàn thành ${vocabularyParseDate(last.date).toLocaleDateString("vi-VN")}`:""}`}
function vocabularySubmitPlan(event){event.preventDefault();const values=vocabularyPlanValues();if(!values.weekdays.length){vocabularyUpdatePlanSummary();return}const sessions=vocabularyBuildSessions(values);vocabularyPlan={mode:vocabularyPlanMode,pace:values.pace,weekdays:values.weekdays,sessions,learned:vocabularyPlan?.learned||0,createdAt:Date.now()};vocabularySavePlan();vocabularyCalendarCursor=new Date(values.start);vocabularySelectedDate=new Date(values.start);vocabularyClosePlan();vocabularyRenderCalendar()}

async function vocabularyRefresh(){vocabularyWords=await getVocabularyWords();vocabularyRenderTopicFilter();vocabularyRenderWordBank();vocabularyUpdateStats();if(vocabularyElement("#vocabularyFlashcardsView")?.classList.contains("active"))vocabularyRenderFlashcardsHome()}

function initVocabulary(){
  const screen=vocabularyElement("#screenVocabulary");if(!screen||screen.dataset.initialized==="true")return;screen.dataset.initialized="true";vocabularyCalendarCursor=new Date();vocabularyCalendarCursor.setDate(1);vocabularySelectedDate=new Date();vocabularyLoadPlan();
  vocabularyElement("#vocabularyForm")?.addEventListener("submit",vocabularySubmitWord);vocabularyElement("#vocabularyCancelEdit")?.addEventListener("click",vocabularyResetForm);vocabularyElement("#vocabularySearch")?.addEventListener("input",vocabularyRenderWordBank);vocabularyElement("#vocabularyTopicFilter")?.addEventListener("change",event=>{vocabularyRenderWordBank();vocabularyElement("#vocabularyReviewTopic")?.classList.toggle("hidden",event.target.value==="all")});vocabularyElement("#vocabularyReviewTopic")?.addEventListener("click",()=>{const topic=vocabularyElement("#vocabularyTopicFilter")?.value;if(!topic||topic==="all")return;vocabularySwitchView("flashcards");vocabularyOpenFlashcardSetup("topic",topic,{returnView:"word-bank"})});
  vocabularyElement("#vocabularyMenuButton")?.addEventListener("click",event=>{const shell=vocabularyElement(".vocabulary-lab-shell");shell?.classList.toggle("menu-open");event.currentTarget.setAttribute("aria-expanded",String(shell?.classList.contains("menu-open")))});
  vocabularyElement("#vocabularyPreviousMonth")?.addEventListener("click",()=>{vocabularyCalendarCursor.setMonth(vocabularyCalendarCursor.getMonth()-1);vocabularyRenderCalendar()});vocabularyElement("#vocabularyNextMonth")?.addEventListener("click",()=>{vocabularyCalendarCursor.setMonth(vocabularyCalendarCursor.getMonth()+1);vocabularyRenderCalendar()});
  vocabularyElement("#openVocabularyPlan")?.addEventListener("click",vocabularyOpenPlan);vocabularyElement("#closeVocabularyPlan")?.addEventListener("click",vocabularyClosePlan);vocabularyElement("#cancelVocabularyPlan")?.addEventListener("click",vocabularyClosePlan);vocabularyElement("#vocabularyPlanForm")?.addEventListener("submit",vocabularySubmitPlan);vocabularyElement("#vocabularyPlanForm")?.addEventListener("input",vocabularyUpdatePlanSummary);
  vocabularyElement("#vocabularyStartSession")?.addEventListener("click",()=>{if(!vocabularyWords.length){vocabularySwitchView("word-bank");return}vocabularyStartCalendarReview()});
  document.addEventListener("click",event=>{
    const calendarWord=event.target.closest("[data-calendar-word]");if(calendarWord){const wordId=calendarWord.dataset.calendarWord;vocabularyMarkWordStudied(wordId,new Date());vocabularyRenderCalendar();vocabularySwitchView("flashcards");vocabularyFlashcardOpenSingleWord(wordId,{sourceType:"calendar",sourceId:vocabularyDateKey(vocabularySelectedDate),sourceLabel:"Calendar",returnView:"calendar"});return}
    const calendarStart=event.target.closest("[data-calendar-start]");if(calendarStart){if(typeof vocabularyStartCalendarGroup==="function")vocabularyStartCalendarGroup(calendarStart.dataset.calendarStart);return}
    const calendarDay=event.target.closest("[data-calendar-date]");if(calendarDay){vocabularySelectedDate=vocabularyParseDate(calendarDay.dataset.calendarDate);vocabularyRenderCalendar();return}
    const modeButton=event.target.closest("[data-plan-mode]");if(modeButton){vocabularySetPlanMode(modeButton.dataset.planMode);return}
    const viewButton=event.target.closest("[data-vocabulary-view]");if(viewButton){vocabularySwitchView(viewButton.dataset.vocabularyView);return}
    const editButton=event.target.closest("[data-vocabulary-edit]");if(editButton){vocabularyEditWord(editButton.dataset.vocabularyEdit);return}
    const deleteButton=event.target.closest("[data-vocabulary-delete]");if(deleteButton){vocabularyRemoveWord(deleteButton.dataset.vocabularyDelete);return}
    const speakButton=event.target.closest("[data-vocabulary-speak]");if(speakButton){vocabularySpeak(speakButton.dataset.vocabularySpeak);return}
    if(!event.target.closest("#vocabularyFlashcardSourceCard")){
      const card=vocabularyElement("#vocabularyFlashcardSourceCard"),trigger=card?.querySelector("[data-fc-source-toggle]"),panel=card?.querySelector("[data-fc-source-options]");
      trigger?.setAttribute("aria-expanded","false");panel?.classList.add("hidden");card?.classList.remove("open");
    }
    const fcSource=event.target.closest("[data-fc-source]");if(fcSource){vocabularyOpenFlashcardSetup(fcSource.dataset.fcSource,null,{recipe:false,returnView:null});return}
    if(event.target.closest("[data-fc-start-today]")){vocabularyStartTodayReview();return}
    if(event.target.closest("[data-fc-home]")){vocabularyReturnFromFlashcards();return}
    if(event.target.closest("[data-fc-open-setup]")){vocabularyOpenFlashcardSetup("word-bank",null,{recipe:true});return}
    const fcFocus=event.target.closest("[data-fc-focus]");if(fcFocus){vocabularyFlashcardFocus=fcFocus.dataset.fcFocus;vocabularyRenderFlashcardSetup();return}
    const fcMode=event.target.closest("[data-fc-mode]");if(fcMode){
      const mode=fcMode.dataset.fcMode;
      if(mode==="mixed")vocabularyFlashcardModes=new Set(["flip","listen","spell","speak"]);
      else if(vocabularyFlashcardModes.has(mode)){if(vocabularyFlashcardModes.size>1)vocabularyFlashcardModes.delete(mode)}
      else vocabularyFlashcardModes.add(mode);
      vocabularyFlashcardMode=vocabularyFlashcardModes.size===4?"mixed":[...vocabularyFlashcardModes][0];
      vocabularyRenderFlashcardSetup();return
    }
    const sourceToggle=event.target.closest("[data-fc-source-toggle]");if(sourceToggle){
      const card=sourceToggle.closest("#vocabularyFlashcardSourceCard"),panel=card?.querySelector("[data-fc-source-options]");
      const open=sourceToggle.getAttribute("aria-expanded")==="true";
      sourceToggle.setAttribute("aria-expanded",String(!open));
      panel?.classList.toggle("hidden",open);
      card?.classList.toggle("open",!open);
      return
    }
    const sourceOption=event.target.closest("[data-fc-source-option]");if(sourceOption){
      vocabularyFlashcardSource.id=sourceOption.dataset.fcSourceOption;
      const option=vocabularyFlashcardSourceOptions(vocabularyFlashcardSource.type).find(item=>item.id===vocabularyFlashcardSource.id);
      if(option)vocabularyFlashcardSource.label=option.label;
      vocabularyFlashcardFocus="";
      vocabularyRecipeSelectedWordIds.clear();
      vocabularyRenderFlashcardSetup();
      return
    }
    if(event.target.closest("#vocabularyRecipeChooseWords")){vocabularyRecipeWordPickerOpen=!vocabularyRecipeWordPickerOpen;vocabularyRenderFlashcardSetup();return}
    if(event.target.closest("#vocabularyRecipeClearWords")){vocabularyRecipeSelectedWordIds.clear();vocabularyRenderFlashcardSetup();return}
    const recipeWord=event.target.closest("[data-recipe-word-id]");if(recipeWord){
      if(recipeSuppressClick){recipeSuppressClick=false;event.preventDefault();return}
      const id=recipeWord.dataset.recipeWordId;
      vocabularyRecipeSelectedWordIds.has(id)?vocabularyRecipeSelectedWordIds.delete(id):vocabularyRecipeSelectedWordIds.add(id);
      vocabularyRenderFlashcardSetup();return
    }
        const fcSize=event.target.closest("[data-fc-size]");if(fcSize){vocabularyFlashcardSize=fcSize.dataset.fcSize==="all"?"all":Number(fcSize.dataset.fcSize);vocabularyRenderFlashcardSetup();return}
    if(event.target.closest("[data-fc-start]")){vocabularyPrepareCards();return}
    if(event.target.closest("[data-fc-save-recipe]")){vocabularySaveFlashcardRecipe();return}
    if(event.target.closest("[data-fc-recipe-delete]")){vocabularyDeleteFlashcardRecipe(vocabularyElement("#vocabularyRecipeContextMenu")?.dataset.recipeId);return}
    const fcRecipe=event.target.closest("[data-fc-recipe]");if(fcRecipe){vocabularyCloseRecipeContextMenu();vocabularyLoadFlashcardRecipe(Number(fcRecipe.dataset.fcRecipe));return}
    if(!event.target.closest("#vocabularyRecipeContextMenu"))vocabularyCloseRecipeContextMenu();
    const fcRating=event.target.closest("[data-fc-rating]");if(fcRating){vocabularyRateFlashcard(fcRating.dataset.fcRating);return}
    if(event.target.closest("[data-fc-review-difficult]")){vocabularyReviewDifficultAgain();return}
    if(event.target.closest("[data-fc-exit]")){vocabularyReturnFromFlashcards();return}
    if(event.target.closest("[data-fc-listen]")){event.stopPropagation();const item=vocabularyCurrentWord();if(item)vocabularySpeak(item.word);return}
    const fcReveal=event.target.closest("[data-fc-reveal]");if(fcReveal){fcReveal.classList.add("hidden");fcReveal.parentElement.querySelector(".vocabulary-fc-answer")?.classList.remove("hidden");vocabularySetFlashcardAnswered(true);return}
    if(event.target.closest("[data-fc-record-again]")){vocabularyTrySpeaking(true);return}
    if(event.target.closest("[data-fc-record-delete]")){vocabularyDeleteFlashcardRecording();return}
    if(event.target.closest("[data-fc-speak]")){vocabularyTrySpeaking(false);return}
    const flipCard=event.target.closest("[data-vocabulary-flip]");if(flipCard){
      if(flipCard.classList.contains("is-flipping"))return;
      vocabularyCardFlipped=!vocabularyCardFlipped;
      flipCard.classList.add("is-flipping");
      requestAnimationFrame(()=>requestAnimationFrame(()=>flipCard.classList.toggle("flipped",vocabularyCardFlipped)));
      flipCard.setAttribute("aria-pressed",String(vocabularyCardFlipped));
      if(vocabularyCardFlipped)vocabularyFlashcardAnswered=true;
      window.setTimeout(()=>vocabularySetFlashcardAnswered(vocabularyFlashcardAnswered),360);
      const finishFlip=event=>{
        if(event.target!==flipCard.querySelector(".back")&&event.target!==flipCard.querySelector(".front"))return;
        flipCard.classList.remove("is-flipping");
        flipCard.removeEventListener("transitionend",finishFlip)
      };
      flipCard.addEventListener("transitionend",finishFlip);
      window.setTimeout(()=>{flipCard.classList.remove("is-flipping");flipCard.removeEventListener("transitionend",finishFlip)},720);
      return
    }
    const cardAction=event.target.closest("[data-vocabulary-card-action]");if(!cardAction)return;const action=cardAction.dataset.vocabularyCardAction;if(action==="previous")vocabularyMoveCard(-1);if(action==="next")vocabularyMoveCard(1);if(action==="shuffle")vocabularyPrepareCards(true);if(action==="speak"){const item=vocabularyCurrentWord();if(item)vocabularySpeak(item.word)}
  });
  document.addEventListener("contextmenu",event=>{
    const recipe=event.target.closest("[data-fc-recipe]");
    if(!recipe||!vocabularyElement("#vocabularyFlashcardsView")?.classList.contains("active"))return;
    event.preventDefault();
    vocabularyOpenRecipeContextMenu(recipe.dataset.fcRecipeId,event.clientX,event.clientY)
  });
  document.addEventListener("keydown",event=>{if(event.key==="Escape")vocabularyCloseRecipeContextMenu()});

  let recipeLasso=null;
  let recipeLassoOverlay=null;
  let recipeSuppressClick=false;
  function vocabularyRecipeLassoAllowed(target){
    if(!vocabularyRecipeBuilderActive||!vocabularyRecipeWordPickerOpen)return false;
    if(vocabularyElement("#vocabularyFlashcardsSetup")?.classList.contains("hidden"))return false;
    if(target.closest("button,a,input,select,textarea,label,.vocabulary-context-menu"))return false;
    return true
  }
  document.addEventListener("mousedown",event=>{
    if(event.button!==0||!vocabularyRecipeLassoAllowed(event.target))return;
    document.getSelection()?.removeAllRanges();
    if(vocabularyRecipeSelectedWordIds.size){
      const card=event.target.closest("[data-recipe-word-id]");
      if(card&&vocabularyRecipeSelectedWordIds.has(card.dataset.recipeWordId)){
        vocabularyRecipeSelectedWordIds.delete(card.dataset.recipeWordId);
        recipeSuppressClick=true;
        vocabularyRenderFlashcardSetup();
        return
      }
      vocabularyRecipeSelectedWordIds.clear();vocabularyRenderFlashcardSetup()
    }
    recipeLasso={x:event.clientX,y:event.clientY,active:false};
    recipeLassoOverlay=document.createElement("div");recipeLassoOverlay.className="vocabulary-recipe-lasso";document.body.appendChild(recipeLassoOverlay)
  },true);
  window.addEventListener("mousemove",event=>{
    if(!recipeLasso)return;
    const dx=event.clientX-recipeLasso.x,dy=event.clientY-recipeLasso.y;
    if(!recipeLasso.active&&Math.hypot(dx,dy)<5)return;
    recipeLasso.active=true;event.preventDefault();
    const left=Math.min(recipeLasso.x,event.clientX),top=Math.min(recipeLasso.y,event.clientY),right=Math.max(recipeLasso.x,event.clientX),bottom=Math.max(recipeLasso.y,event.clientY);
    Object.assign(recipeLassoOverlay.style,{display:"block",left:left+"px",top:top+"px",width:(right-left)+"px",height:(bottom-top)+"px"});
    vocabularyRecipeSelectedWordIds.clear();
    document.querySelectorAll("[data-recipe-word-id]").forEach(card=>{
      const box=card.getBoundingClientRect(),hit=box.left<right&&box.right>left&&box.top<bottom&&box.bottom>top;
      if(hit)vocabularyRecipeSelectedWordIds.add(card.dataset.recipeWordId);
      card.classList.toggle("selected",hit);
      const check=card.querySelector(".vocabulary-recipe-word-check");if(check)check.textContent=hit?"✓":""
    })
  },{passive:false});
  window.addEventListener("mouseup",()=>{
    if(!recipeLasso)return;
    const active=recipeLasso.active;recipeLasso=null;recipeLassoOverlay?.remove();recipeLassoOverlay=null;
    if(active)vocabularyRenderFlashcardSetup()
  });
    document.addEventListener("submit",event=>{const form=event.target.closest("[data-fc-answer-form]");if(!form)return;event.preventDefault();vocabularyCheckFlashcardAnswer(form)});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"){vocabularyClosePlan();if(vocabularyElement("#vocabularyFlashcardsSession")&&!vocabularyElement("#vocabularyFlashcardsSession").classList.contains("hidden"))vocabularyRenderFlashcardsHome()}});
  vocabularyRenderCalendar();vocabularyRefresh().catch(error=>{console.error("Could not load vocabulary:",error);vocabularyShowMessage("Không thể tải dữ liệu Vocabulary Lab.")});
}
