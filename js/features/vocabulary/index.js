let vocabularyWords=[];
let vocabularyEditingId="";
let vocabularyCurrentCard=0;
let vocabularyCardOrder=[];
let vocabularyCardFlipped=false;
let vocabularyFlashcardSource={type:"word-bank",id:"all",label:"Word Bank"};
let vocabularyFlashcardFocus="all";
let vocabularyFlashcardMode="mixed";
let vocabularyFlashcardSize=10;
let vocabularyFlashcardSession=[];
let vocabularyFlashcardResults={again:0,hard:0,good:0,easy:0};
let vocabularyFlashcardSessionStartedAt=0;
let vocabularyFlashcardDifficultIds=[];
let vocabularyCalendarCursor=new Date();
let vocabularySelectedDate=new Date();
let vocabularyPlanMode="pace";
let vocabularyPlan=null;
const VOCABULARY_PLAN_KEY="kiwi-vocabulary-plan-v1";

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
  return vocabularyWords.filter(item=>{const matchesTopic=topic==="all"||item.topic===topic;const searchable=[item.word,item.meaning,item.example,item.topic].map(vocabularyNormalize).join(" ");return matchesTopic&&(!query||searchable.includes(query))});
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
  list.innerHTML=words.map(item=>`<article class="vocabulary-word-card"><div class="vocabulary-word-main"><div class="vocabulary-word-heading"><h3>${vocabularyEscape(item.word)}</h3>${item.topic?`<span>${vocabularyEscape(item.topic)}</span>`:""}</div><p class="vocabulary-meaning">${vocabularyEscape(item.meaning)}</p>${item.example?`<p class="vocabulary-example">“${vocabularyEscape(item.example)}”</p>`:""}</div><div class="vocabulary-word-actions"><button class="vocabulary-icon-button" type="button" data-vocabulary-speak="${vocabularyEscape(item.word)}" aria-label="Nghe phát âm ${vocabularyEscape(item.word)}">▶</button><button class="vocabulary-text-button" type="button" data-vocabulary-edit="${item.id}">Sửa</button><button class="vocabulary-text-button danger" type="button" data-vocabulary-delete="${item.id}">Xóa</button></div></article>`).join("");
}

function vocabularyResetForm(){vocabularyElement("#vocabularyForm")?.reset();vocabularyEditingId="";const submit=vocabularyElement("#vocabularySubmit");if(submit)submit.textContent="Thêm vào Word Bank";vocabularyElement("#vocabularyCancelEdit")?.classList.add("hidden")}
function vocabularyEditWord(id){const item=vocabularyWords.find(word=>word.id===id);if(!item)return;vocabularyEditingId=id;vocabularyElement("#vocabularyWord").value=item.word||"";vocabularyElement("#vocabularyMeaning").value=item.meaning||"";vocabularyElement("#vocabularyExample").value=item.example||"";vocabularyElement("#vocabularyTopic").value=item.topic||"";vocabularyElement("#vocabularySubmit").textContent="Lưu thay đổi";vocabularyElement("#vocabularyCancelEdit").classList.remove("hidden");vocabularyElement("#vocabularyWord").focus()}

async function vocabularySubmitWord(event){
  event.preventDefault();
  const word=vocabularyElement("#vocabularyWord").value.trim();const meaning=vocabularyElement("#vocabularyMeaning").value.trim();const example=vocabularyElement("#vocabularyExample").value.trim();const topic=vocabularyElement("#vocabularyTopic").value.trim();
  if(!word||!meaning){vocabularyShowMessage("Vui lòng nhập từ và nghĩa trước khi lưu.");return}
  const existing=vocabularyWords.find(item=>item.id===vocabularyEditingId);
  const item={id:existing?.id||createVocabularyWordId(),word,meaning,example,topic,createdAt:existing?.createdAt||Date.now(),updatedAt:Date.now()};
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
  const labels={calendar:"Calendar","word-bank":"Word Bank","word-sets":"Word Sets",flashcards:"Flashcards",practice:"Practice",progress:"Progress"};
  document.querySelectorAll("[data-vocabulary-panel]").forEach(panel=>panel.classList.toggle("active",panel.dataset.vocabularyPanel===view));
  document.querySelectorAll(".vocabulary-nav-item").forEach(button=>{const active=button.dataset.vocabularyView===view;button.classList.toggle("active",active);button.setAttribute("aria-current",active?"page":"false")});
  const label=vocabularyElement("#vocabularyCurrentViewLabel");if(label)label.textContent=labels[view]||"Vocabulary Lab";
  vocabularyElement(".vocabulary-lab-shell")?.classList.remove("menu-open");vocabularyElement("#vocabularyMenuButton")?.setAttribute("aria-expanded","false");
  if(view==="flashcards")vocabularyRenderFlashcardsHome();if(view==="calendar")vocabularyRenderCalendar();vocabularyFocusView(view);
}

function vocabularyFlashcardMemory(word){
  const memory=word?.memory||{};
  return {status:memory.status||"new",lastReviewed:memory.lastReviewed||null,nextReview:memory.nextReview||null,difficulty:memory.difficulty||"new",reviewCount:Number(memory.reviewCount||0),correctStreak:Number(memory.correctStreak||0),starred:Boolean(memory.starred)};
}
function vocabularyFlashcardIsDue(word){const memory=vocabularyFlashcardMemory(word);if(!memory.nextReview)return false;return new Date(memory.nextReview).getTime()<=Date.now()}
function vocabularyFlashcardSourceWords(){
  if(vocabularyFlashcardSource.type==="word-set"){const set=typeof vocabularyGetSet==="function"?vocabularyGetSet(vocabularyFlashcardSource.id):null;return set&&typeof vocabularySetWords==="function"?vocabularySetWords(set):[]}
  if(vocabularyFlashcardSource.type==="topic")return vocabularyWords.filter(word=>(word.topic||"")===vocabularyFlashcardSource.id);
  return [...vocabularyWords]
}
function vocabularyFlashcardFocusWords(words=vocabularyFlashcardSourceWords()){
  return words.filter(word=>{const memory=vocabularyFlashcardMemory(word);if(vocabularyFlashcardFocus==="new")return memory.reviewCount===0;if(vocabularyFlashcardFocus==="learning")return memory.reviewCount>0&&memory.status!=="mastered";if(vocabularyFlashcardFocus==="due")return vocabularyFlashcardIsDue(word);if(vocabularyFlashcardFocus==="difficult")return memory.difficulty==="hard"||memory.difficulty==="again";if(vocabularyFlashcardFocus==="mastered")return memory.status==="mastered";if(vocabularyFlashcardFocus==="starred")return memory.starred;return true})
}
function vocabularyFlashcardDueWords(){
  const due=vocabularyWords.filter(vocabularyFlashcardIsDue);if(due.length)return due;
  const todayKey=vocabularyDateKey(new Date());const planned=[];
  if(typeof vocabularyActivePlans==="function"&&typeof vocabularySetWords==="function"){vocabularyActivePlans().forEach(set=>{const session=set.plan?.sessions?.find(item=>item.date===todayKey);if(session)planned.push(...vocabularySetWords(set).slice(0,session.count))})}
  return [...new Map(planned.map(word=>[word.id,word])).values()]
}
function vocabularyFlashcardShow(step){["Home","Setup","Session","Complete"].forEach(name=>vocabularyElement("#vocabularyFlashcards"+name)?.classList.toggle("hidden",name.toLowerCase()!==step))}
function vocabularyRenderFlashcardsHome(){
  vocabularyFlashcardShow("home");const hour=new Date().getHours();const greeting=hour<12?"Good morning ☀️":hour<18?"Good afternoon 🌿":"Good evening 🌙";const greetingEl=vocabularyElement("#vocabularyFlashcardsGreeting");if(greetingEl)greetingEl.textContent=greeting;
  const due=vocabularyFlashcardDueWords();const dueEl=vocabularyElement("#vocabularyTodayReviewCount");if(dueEl)dueEl.textContent=String(due.length);
  const recipes=vocabularyElement("#vocabularyFlashcardRecipes");if(recipes){let saved=[];try{saved=JSON.parse(localStorage.getItem("kiwi-vocabulary-recipes-v1")||"[]")}catch{}recipes.innerHTML=saved.length?saved.map((recipe,index)=>'<button type="button" data-fc-recipe="'+index+'"><span>🔖</span><div><strong>'+vocabularyEscape(recipe.name||"Practice recipe")+'</strong><small>'+vocabularyEscape(recipe.summary||"Saved practice")+'</small></div><i>›</i></button>').join(""):'<div class="vocabulary-fc-empty-recipe"><strong>No recipes yet</strong><span>Save a session setup to start faster next time.</span></div>'}
}
function vocabularyFlashcardSourceOptions(type){
  if(type==="word-set"){const sets=typeof vocabularySets!=="undefined"?vocabularySets:[];return sets.map(set=>({id:set.id,label:set.name,count:typeof vocabularySetWords==="function"?vocabularySetWords(set).length:0}))}
  if(type==="topic")return [...new Set(vocabularyWords.map(word=>word.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi")).map(topic=>({id:topic,label:topic,count:vocabularyWords.filter(word=>word.topic===topic).length}));
  return [{id:"all",label:"Word Bank",count:vocabularyWords.length}]
}
function vocabularyOpenFlashcardSetup(type="word-bank",id=null){
  const options=vocabularyFlashcardSourceOptions(type);const selected=options.find(option=>option.id===id)||options[0]||{id:"all",label:type==="topic"?"Topic":type==="word-set"?"Word Set":"Word Bank",count:0};
  vocabularyFlashcardSource={type,id:selected.id,label:selected.label};vocabularyFlashcardFocus="all";vocabularyFlashcardMode="mixed";vocabularyFlashcardSize=10;vocabularyFlashcardShow("setup");vocabularyRenderFlashcardSetup()
}
function vocabularyRenderFlashcardSetup(){
  const options=vocabularyFlashcardSourceOptions(vocabularyFlashcardSource.type);const select=vocabularyElement("#vocabularyFlashcardSourceSelect");
  if(select){select.innerHTML=options.length?options.map(option=>'<option value="'+vocabularyEscape(option.id)+'">'+vocabularyEscape(option.label)+'</option>').join(""):'<option value="">Chưa có dữ liệu</option>';if(options.some(option=>option.id===vocabularyFlashcardSource.id))select.value=vocabularyFlashcardSource.id}
  const selected=options.find(option=>option.id===vocabularyFlashcardSource.id)||options[0];if(selected){vocabularyFlashcardSource.id=selected.id;vocabularyFlashcardSource.label=selected.label}
  const name=vocabularyElement("#vocabularyFlashcardSourceName");const count=vocabularyElement("#vocabularyFlashcardSourceCount");const icon=vocabularyElement("#vocabularyFlashcardSourceIcon");if(name)name.textContent=selected?.label||"No source";if(count)count.textContent=(selected?.count||0)+" words";if(icon)icon.textContent=vocabularyFlashcardSource.type==="word-set"?"📕":vocabularyFlashcardSource.type==="topic"?"🌿":"📘";
  const words=vocabularyFlashcardSourceWords();const counts={all:words.length,due:words.filter(vocabularyFlashcardIsDue).length,new:words.filter(word=>vocabularyFlashcardMemory(word).reviewCount===0).length,learning:words.filter(word=>{const m=vocabularyFlashcardMemory(word);return m.reviewCount>0&&m.status!=="mastered"}).length,difficult:words.filter(word=>["hard","again"].includes(vocabularyFlashcardMemory(word).difficulty)).length,mastered:words.filter(word=>vocabularyFlashcardMemory(word).status==="mastered").length,starred:words.filter(word=>vocabularyFlashcardMemory(word).starred).length};
  const focus=vocabularyElement("#vocabularyFlashcardFocusChoices");if(focus)focus.innerHTML=[["due","Due"],["new","New"],["learning","Learning"],["difficult","Difficult"],["mastered","Mastered"],["starred","Starred"],["all","All"]].map(([key,label])=>'<button type="button" data-fc-focus="'+key+'" class="'+(vocabularyFlashcardFocus===key?"active":"")+'" '+(counts[key]===0&&key!=="all"?"disabled":"")+'><b>'+label+'</b><span>'+counts[key]+'</span></button>').join("");
  document.querySelectorAll("[data-fc-mode]").forEach(button=>button.classList.toggle("active",button.dataset.fcMode===vocabularyFlashcardMode));document.querySelectorAll("[data-fc-size]").forEach(button=>button.classList.toggle("active",String(button.dataset.fcSize)===String(vocabularyFlashcardSize)));const start=vocabularyElement("[data-fc-start]");if(start)start.disabled=!vocabularyFlashcardFocusWords().length
}
function vocabularyPrepareCards(shuffle=false,words=null){
  let source=words?[...words]:vocabularyFlashcardFocusWords();if(shuffle||vocabularyFlashcardMode==="mixed"){for(let index=source.length-1;index>0;index--){const target=Math.floor(Math.random()*(index+1));[source[index],source[target]]=[source[target],source[index]]}}
  const limit=vocabularyFlashcardSize==="all"?source.length:Math.min(Number(vocabularyFlashcardSize)||10,source.length);vocabularyFlashcardSession=source.slice(0,limit).map((word,index)=>({id:word.id,mode:vocabularyFlashcardMode==="mixed"?["flip","listen","spell","speak","context","reverse"][index%6]:vocabularyFlashcardMode,rating:null}));vocabularyCardOrder=vocabularyFlashcardSession.map(item=>item.id);vocabularyCurrentCard=0;vocabularyCardFlipped=false;vocabularyFlashcardResults={again:0,hard:0,good:0,easy:0};vocabularyFlashcardDifficultIds=[];vocabularyFlashcardSessionStartedAt=Date.now();if(vocabularyFlashcardSession.length){vocabularyFlashcardShow("session");vocabularyRenderFlashcard()}else vocabularyRenderFlashcardSetup()
}
function vocabularyCurrentWord(){const id=vocabularyFlashcardSession[vocabularyCurrentCard]?.id||vocabularyCardOrder[vocabularyCurrentCard];return vocabularyWords.find(item=>item.id===id)}
function vocabularyCurrentFlashcardMode(){return vocabularyFlashcardSession[vocabularyCurrentCard]?.mode||vocabularyFlashcardMode}
function vocabularyFlashcardContextSentence(item){const example=item.example||("I want to use "+item.word+" naturally in a sentence.");const escaped=item.word.replace(/[.*+?^$()|[\]\\{}]/g,"\\$&");return example.replace(new RegExp(escaped,"ig"),"________")}
function vocabularyRenderFlashcard(){
  const stage=vocabularyElement("#vocabularyFlashcardStage");const counter=vocabularyElement("#vocabularyCardCounter");const progress=vocabularyElement("#vocabularyFlashcardProgress");const modeLabel=vocabularyElement("#vocabularyFlashcardModeLabel");if(!stage||!counter)return;const item=vocabularyCurrentWord();if(!item){vocabularyRenderFlashcardsHome();return}
  const mode=vocabularyCurrentFlashcardMode();counter.textContent=(vocabularyCurrentCard+1)+" / "+vocabularyFlashcardSession.length;if(progress)progress.style.width=((vocabularyCurrentCard+1)/Math.max(1,vocabularyFlashcardSession.length)*100)+"%";if(modeLabel)modeLabel.textContent=({flip:"Flip",listen:"Listening",spell:"Spelling",speak:"Speaking",context:"Context",reverse:"Reverse"})[mode]||"Mixed";
  const meaning=vocabularyEscape(item.meaning);const word=vocabularyEscape(item.word);const example=vocabularyEscape(item.example||"Add an example in Word Bank to study this word in context.");
  if(mode==="listen"){stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-listen"><span class="vocabulary-fc-card-label">LISTEN</span><button class="vocabulary-fc-audio-orb" type="button" data-fc-listen>🔊</button><h2>Listen, then recall the word.</h2><button class="vocabulary-fc-reveal" type="button" data-fc-reveal>Reveal answer</button><div class="vocabulary-fc-answer hidden"><strong>'+word+'</strong><p>'+meaning+'</p></div></div>';setTimeout(()=>vocabularySpeak(item.word),220);return}
  if(mode==="spell"){stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-input-task"><span class="vocabulary-fc-card-label">SPELLING</span><button class="vocabulary-fc-mini-audio" type="button" data-fc-listen>🔊 Hear word</button><h2>'+meaning+'</h2><form data-fc-answer-form><input data-fc-answer-input autocomplete="off" placeholder="Type the English word…"><button type="submit">Check</button></form><div class="vocabulary-fc-feedback" data-fc-feedback></div></div>';return}
  if(mode==="speak"){stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-speak"><span class="vocabulary-fc-card-label">SPEAKING</span><h2>'+word+'</h2><p>'+example+'</p><button class="vocabulary-fc-mini-audio" type="button" data-fc-listen>🔊 Hear it</button><button class="vocabulary-fc-mic" type="button" data-fc-speak>🎙</button><span class="vocabulary-fc-mic-copy">Tap to speak</span><div class="vocabulary-fc-feedback" data-fc-feedback></div></div>';return}
  if(mode==="context"){stage.innerHTML='<div class="vocabulary-fc-card vocabulary-fc-input-task"><span class="vocabulary-fc-card-label">CONTEXT</span><h2 class="vocabulary-fc-context">'+vocabularyEscape(vocabularyFlashcardContextSentence(item))+'</h2><form data-fc-answer-form><input data-fc-answer-input autocomplete="off" placeholder="Complete the sentence…"><button type="submit">Check</button></form><div class="vocabulary-fc-feedback" data-fc-feedback></div></div>';return}
  if(mode==="reverse"){stage.innerHTML='<button class="vocabulary-fc-card vocabulary-fc-flip-card '+(vocabularyCardFlipped?"flipped":"")+'" type="button" data-vocabulary-flip><span class="vocabulary-flashcard-side front"><small>REVERSE RECALL</small><strong>'+meaning+'</strong><em>Tap to reveal the English word</em></span><span class="vocabulary-flashcard-side back"><small>'+meaning+'</small><strong>'+word+'</strong><p>'+example+'</p><em>Tap to flip back</em></span></button>';return}
  stage.innerHTML='<button class="vocabulary-fc-card vocabulary-fc-flip-card '+(vocabularyCardFlipped?"flipped":"")+'" type="button" data-vocabulary-flip><span class="vocabulary-flashcard-side front"><small>'+vocabularyEscape(item.topic||"MY VOCABULARY")+'</small><strong>'+word+'</strong><span class="vocabulary-fc-card-sound" role="button" tabindex="0" data-fc-listen aria-label="Nghe từ">🔊</span><em>Tap to reveal</em></span><span class="vocabulary-flashcard-side back"><small>'+word+'</small><strong>'+meaning+'</strong><p>'+example+'</p><em>Tap to flip back</em></span></button>'
}
async function vocabularyRateFlashcard(rating){
  const item=vocabularyCurrentWord();if(!item)return;const now=new Date();const memory=vocabularyFlashcardMemory(item);const days={again:0,hard:1,good:3,easy:7}[rating]??1;const next=new Date(now);if(rating==="again")next.setMinutes(next.getMinutes()+20);else next.setDate(next.getDate()+days);const streak=rating==="again"?0:memory.correctStreak+1;const status=rating==="easy"&&streak>=3?"mastered":"learning";item.memory={...memory,status,lastReviewed:now.toISOString(),nextReview:next.toISOString(),difficulty:rating,reviewCount:memory.reviewCount+1,correctStreak:streak};item.updatedAt=Date.now();await saveVocabularyWord(item);vocabularyFlashcardResults[rating]=(vocabularyFlashcardResults[rating]||0)+1;if(rating==="again"||rating==="hard")vocabularyFlashcardDifficultIds.push(item.id);vocabularyFlashcardSession[vocabularyCurrentCard].rating=rating;if(vocabularyCurrentCard<vocabularyFlashcardSession.length-1){vocabularyCurrentCard++;vocabularyCardFlipped=false;vocabularyRenderFlashcard()}else vocabularyCompleteFlashcardSession()
}
function vocabularyCompleteFlashcardSession(){vocabularyFlashcardShow("complete");const total=vocabularyFlashcardSession.length;const good=vocabularyFlashcardResults.good+vocabularyFlashcardResults.easy;const copy=vocabularyElement("#vocabularyFlashcardCompleteCopy");if(copy)copy.textContent="You practiced "+total+" words.";const g=vocabularyElement("#vocabularyResultGood"),h=vocabularyElement("#vocabularyResultHard"),a=vocabularyElement("#vocabularyResultAgain");if(g)g.textContent=String(good);if(h)h.textContent=String(vocabularyFlashcardResults.hard);if(a)a.textContent=String(vocabularyFlashcardResults.again)}
function vocabularyStartTodayReview(){const words=vocabularyFlashcardDueWords();if(!words.length){vocabularyOpenFlashcardSetup("word-bank");vocabularyFlashcardFocus="all";vocabularyRenderFlashcardSetup();return}vocabularyFlashcardSource={type:"word-bank",id:"all",label:"Today's Review"};vocabularyFlashcardFocus="all";vocabularyFlashcardMode="mixed";vocabularyFlashcardSize=words.length;vocabularyPrepareCards(true,words)}
function vocabularyReviewDifficultAgain(){const words=vocabularyFlashcardDifficultIds.map(id=>vocabularyWords.find(word=>word.id===id)).filter(Boolean);if(!words.length){vocabularyRenderFlashcardsHome();return}vocabularyFlashcardMode="mixed";vocabularyFlashcardSize="all";vocabularyPrepareCards(true,words)}
function vocabularyCheckFlashcardAnswer(form){const input=form.querySelector("[data-fc-answer-input]");const feedback=form.parentElement.querySelector("[data-fc-feedback]");const item=vocabularyCurrentWord();if(!input||!item)return;const correct=vocabularyNormalize(input.value)===vocabularyNormalize(item.word);if(feedback){feedback.textContent=correct?"✓ Correct":"Answer: "+item.word;feedback.className="vocabulary-fc-feedback "+(correct?"good":"needs-work")}input.disabled=true;form.querySelector("button").disabled=true}
function vocabularyTrySpeaking(){const feedback=vocabularyElement("#vocabularyFlashcardStage [data-fc-feedback]");const item=vocabularyCurrentWord();const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition){if(feedback)feedback.textContent="Voice recognition isn't available in this browser yet.";return}const recognition=new Recognition();recognition.lang="en-US";recognition.interimResults=false;recognition.maxAlternatives=1;if(feedback)feedback.textContent="Listening…";recognition.onresult=event=>{const heard=event.results[0][0].transcript;const match=vocabularyNormalize(heard).includes(vocabularyNormalize(item.word));if(feedback){feedback.textContent=match?"✓ Heard: "+heard:"Heard: "+heard+" · Try once more";feedback.className="vocabulary-fc-feedback "+(match?"good":"needs-work")}};recognition.onerror=()=>{if(feedback)feedback.textContent="Couldn't hear that clearly. Try again."};recognition.start()}
function vocabularySaveFlashcardRecipe(){let recipes=[];try{recipes=JSON.parse(localStorage.getItem("kiwi-vocabulary-recipes-v1")||"[]")}catch{}const source=vocabularyFlashcardSource.label||"Word Bank";const focus=vocabularyFlashcardFocus;const mode=vocabularyFlashcardMode;const size=vocabularyFlashcardSize;const recipe={name:source+" Practice",summary:String(size)+" words · "+mode,source:{...vocabularyFlashcardSource},focus,mode,size};recipes.unshift(recipe);recipes=recipes.slice(0,6);localStorage.setItem("kiwi-vocabulary-recipes-v1",JSON.stringify(recipes));vocabularyRenderFlashcardsHome()}
function vocabularyLoadFlashcardRecipe(index){let recipes=[];try{recipes=JSON.parse(localStorage.getItem("kiwi-vocabulary-recipes-v1")||"[]")}catch{}const recipe=recipes[index];if(!recipe)return;vocabularyFlashcardSource=recipe.source||{type:"word-bank",id:"all",label:"Word Bank"};vocabularyFlashcardFocus=recipe.focus||"all";vocabularyFlashcardMode=recipe.mode||"mixed";vocabularyFlashcardSize=recipe.size||10;vocabularyFlashcardShow("setup");vocabularyRenderFlashcardSetup()}

function vocabularyRenderCalendar(){
  const grid=vocabularyElement("#vocabularyCalendarGrid");const monthLabel=vocabularyElement("#vocabularyCalendarMonth");if(!grid||!monthLabel)return;
  monthLabel.textContent=vocabularyFormatMonth(vocabularyCalendarCursor);
  const first=new Date(vocabularyCalendarCursor.getFullYear(),vocabularyCalendarCursor.getMonth(),1);const offset=(first.getDay()+6)%7;const start=new Date(first);start.setDate(1-offset);
  grid.innerHTML="";
  for(let index=0;index<42;index++){const date=new Date(start);date.setDate(start.getDate()+index);const schedule=vocabularyScheduleFor(date);const button=document.createElement("button");button.type="button";button.className="vocabulary-calendar-day"+(date.getMonth()!==first.getMonth()?" outside":"")+(vocabularySameDate(date,vocabularySelectedDate)?" selected":"")+(vocabularySameDate(date,new Date())?" today":"");button.dataset.calendarDate=vocabularyDateKey(date);const tags=[];if(schedule.newWords)tags.push(`<span class="vocabulary-calendar-tag">${schedule.newWords} từ mới</span>`);if(schedule.reviews)tags.push(`<span class="vocabulary-calendar-tag review">${schedule.reviews} ôn lại</span>`);button.innerHTML=`<span class="vocabulary-day-number">${date.getDate()}</span><span class="vocabulary-calendar-tags">${tags.join("")}</span>`;grid.appendChild(button)}
  vocabularyRenderSelectedDay();vocabularyRenderWeekOverview();vocabularyUpdateStats();
}

function vocabularyRenderSelectedDay(){
  const schedule=vocabularyScheduleFor(vocabularySelectedDate);const list=vocabularyElement("#vocabularySessionList");const dateLabel=vocabularyElement("#vocabularySelectedDate");const dayLabel=vocabularyElement("#vocabularySelectedDayLabel");const todayBadge=vocabularyElement("#vocabularyTodayBadge");if(!list||!dateLabel)return;
  const isToday=vocabularySameDate(vocabularySelectedDate,new Date());dayLabel.textContent=isToday?"TODAY":"DAILY PLAN";dateLabel.textContent=vocabularyFormatDate(vocabularySelectedDate);todayBadge.classList.toggle("hidden",!isToday);
  const tasks=[];if(schedule.newWords)tasks.push({type:"new",title:`Học ${schedule.newWords} từ mới`,copy:"Học nghĩa, cách dùng và phát âm trong ngữ cảnh.",time:Math.max(5,schedule.newWords)+" phút"});if(schedule.reviews)tasks.push({type:"review",title:`Ôn lại ${schedule.reviews} từ đến hạn`,copy:"Củng cố trí nhớ theo lịch lặp lại ngắt quãng.",time:Math.max(4,Math.ceil(schedule.reviews*.7))+" phút"});if(schedule.practice)tasks.push({type:"practice",title:"Luyện dùng từ",copy:"Vận dụng từ vựng trong câu và ngữ cảnh thực tế.",time:"3 phút"});
  const total=tasks.reduce((sum,item)=>sum+Number.parseInt(item.time,10),0);vocabularyElement("#vocabularyTotalTime").textContent=total+" phút";
  if(!tasks.length){list.innerHTML='<div class="vocabulary-session-empty"><span class="vocabulary-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3h8l4 4v14H7zM15 3v5h4M10 12h6m-6 4h6"/></svg></span><div><strong>Chưa có lịch ôn tập hôm nay.</strong><span>Hãy thêm từ mới hoặc ôn lại các từ trong Word Set để duy trì tiến độ học tập.</span></div></div>'}else{list.innerHTML=tasks.map((item,index)=>`<div class="vocabulary-session-item ${item.type}"><span class="vocabulary-session-step">${index+1}</span><div class="vocabulary-session-copy"><strong>${item.title}</strong><span>${item.copy}</span></div><span class="vocabulary-session-time">~ ${item.time}</span></div>`).join("")}
  const start=vocabularyElement("#vocabularyStartSession");if(start){start.disabled=!tasks.length;start.innerHTML='▶ Start review'}
}

function vocabularyRenderWeekOverview(){
  const bars=vocabularyElement("#vocabularyWeekBars");const title=vocabularyElement("#vocabularyWeekTitle");if(!bars||!title)return;
  const start=new Date(vocabularySelectedDate);start.setDate(start.getDate()-((start.getDay()+6)%7));
  const days=[];for(let index=0;index<7;index++){const date=new Date(start);date.setDate(start.getDate()+index);const schedule=vocabularyScheduleFor(date);days.push({date,schedule,active:(schedule.newWords+schedule.reviews+Number(Boolean(schedule.practice)))>0})}
  const completed=days.filter(day=>day.active&&day.date<=new Date()).length;
  const ring=vocabularyElement("#vocabularyWeekRingProgress");const count=vocabularyElement("#vocabularyWeekProgressCount");const message=vocabularyElement("#vocabularyWeekProgressMessage");
  if(count)count.textContent=`${completed}/7`;
  if(message)message.textContent=completed>0?"Bạn đang đi đúng hướng!":"Bắt đầu nhịp học tuần này";
  if(ring){const circumference=138.23;ring.style.strokeDasharray=String(circumference);ring.style.strokeDashoffset=String(circumference*(1-completed/7))}
  title.textContent="Weekly Progress";
  const labels=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  bars.innerHTML=days.map((day,index)=>`<div class="vocabulary-week-day ${day.active?"active":""}"><span class="vocabulary-week-dot">${day.active?"✓":""}</span><b>${labels[index]}</b></div>`).join("");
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
  vocabularyElement("#vocabularyForm")?.addEventListener("submit",vocabularySubmitWord);vocabularyElement("#vocabularyCancelEdit")?.addEventListener("click",vocabularyResetForm);vocabularyElement("#vocabularySearch")?.addEventListener("input",vocabularyRenderWordBank);vocabularyElement("#vocabularyTopicFilter")?.addEventListener("change",event=>{vocabularyRenderWordBank();vocabularyElement("#vocabularyReviewTopic")?.classList.toggle("hidden",event.target.value==="all")});vocabularyElement("#vocabularyReviewTopic")?.addEventListener("click",()=>{const topic=vocabularyElement("#vocabularyTopicFilter")?.value;if(!topic||topic==="all")return;vocabularySwitchView("flashcards");vocabularyOpenFlashcardSetup("topic",topic)});
  vocabularyElement("#vocabularyMenuButton")?.addEventListener("click",event=>{const shell=vocabularyElement(".vocabulary-lab-shell");shell?.classList.toggle("menu-open");event.currentTarget.setAttribute("aria-expanded",String(shell?.classList.contains("menu-open")))});
  vocabularyElement("#vocabularyPreviousMonth")?.addEventListener("click",()=>{vocabularyCalendarCursor.setMonth(vocabularyCalendarCursor.getMonth()-1);vocabularyRenderCalendar()});vocabularyElement("#vocabularyNextMonth")?.addEventListener("click",()=>{vocabularyCalendarCursor.setMonth(vocabularyCalendarCursor.getMonth()+1);vocabularyRenderCalendar()});
  vocabularyElement("#openVocabularyPlan")?.addEventListener("click",vocabularyOpenPlan);vocabularyElement("#closeVocabularyPlan")?.addEventListener("click",vocabularyClosePlan);vocabularyElement("#cancelVocabularyPlan")?.addEventListener("click",vocabularyClosePlan);vocabularyElement("#vocabularyPlanForm")?.addEventListener("submit",vocabularySubmitPlan);vocabularyElement("#vocabularyPlanForm")?.addEventListener("input",vocabularyUpdatePlanSummary);
  vocabularyElement("#vocabularyStartSession")?.addEventListener("click",()=>{if(!vocabularyWords.length){vocabularySwitchView("word-bank");return}vocabularySwitchView("flashcards");vocabularyStartTodayReview()});
  document.addEventListener("click",event=>{
    const calendarDay=event.target.closest("[data-calendar-date]");if(calendarDay){vocabularySelectedDate=vocabularyParseDate(calendarDay.dataset.calendarDate);vocabularyRenderCalendar();return}
    const modeButton=event.target.closest("[data-plan-mode]");if(modeButton){vocabularySetPlanMode(modeButton.dataset.planMode);return}
    const viewButton=event.target.closest("[data-vocabulary-view]");if(viewButton){vocabularySwitchView(viewButton.dataset.vocabularyView);return}
    const editButton=event.target.closest("[data-vocabulary-edit]");if(editButton){vocabularyEditWord(editButton.dataset.vocabularyEdit);return}
    const deleteButton=event.target.closest("[data-vocabulary-delete]");if(deleteButton){vocabularyRemoveWord(deleteButton.dataset.vocabularyDelete);return}
    const speakButton=event.target.closest("[data-vocabulary-speak]");if(speakButton){vocabularySpeak(speakButton.dataset.vocabularySpeak);return}
    const fcSource=event.target.closest("[data-fc-source]");if(fcSource){vocabularyOpenFlashcardSetup(fcSource.dataset.fcSource);return}
    if(event.target.closest("[data-fc-start-today]")){vocabularyStartTodayReview();return}
    if(event.target.closest("[data-fc-home]")){vocabularyRenderFlashcardsHome();return}
    if(event.target.closest("[data-fc-open-setup]")){vocabularyOpenFlashcardSetup("word-bank");return}
    const fcFocus=event.target.closest("[data-fc-focus]");if(fcFocus){vocabularyFlashcardFocus=fcFocus.dataset.fcFocus;vocabularyRenderFlashcardSetup();return}
    const fcMode=event.target.closest("[data-fc-mode]");if(fcMode){vocabularyFlashcardMode=fcMode.dataset.fcMode;vocabularyRenderFlashcardSetup();return}
    const fcSize=event.target.closest("[data-fc-size]");if(fcSize){vocabularyFlashcardSize=fcSize.dataset.fcSize==="all"?"all":Number(fcSize.dataset.fcSize);vocabularyRenderFlashcardSetup();return}
    if(event.target.closest("[data-fc-start]")){vocabularyPrepareCards();return}
    if(event.target.closest("[data-fc-save-recipe]")){vocabularySaveFlashcardRecipe();return}
    const fcRecipe=event.target.closest("[data-fc-recipe]");if(fcRecipe){vocabularyLoadFlashcardRecipe(Number(fcRecipe.dataset.fcRecipe));return}
    const fcRating=event.target.closest("[data-fc-rating]");if(fcRating){vocabularyRateFlashcard(fcRating.dataset.fcRating);return}
    if(event.target.closest("[data-fc-review-difficult]")){vocabularyReviewDifficultAgain();return}
    if(event.target.closest("[data-fc-exit]")){vocabularyRenderFlashcardsHome();return}
    if(event.target.closest("[data-fc-listen]")){event.stopPropagation();const item=vocabularyCurrentWord();if(item)vocabularySpeak(item.word);return}
    const fcReveal=event.target.closest("[data-fc-reveal]");if(fcReveal){fcReveal.classList.add("hidden");fcReveal.parentElement.querySelector(".vocabulary-fc-answer")?.classList.remove("hidden");return}
    if(event.target.closest("[data-fc-speak]")){vocabularyTrySpeaking();return}
    if(event.target.closest("[data-vocabulary-flip]")){vocabularyCardFlipped=!vocabularyCardFlipped;vocabularyRenderFlashcard();return}
    const cardAction=event.target.closest("[data-vocabulary-card-action]");if(!cardAction)return;const action=cardAction.dataset.vocabularyCardAction;if(action==="previous")vocabularyMoveCard(-1);if(action==="next")vocabularyMoveCard(1);if(action==="shuffle")vocabularyPrepareCards(true);if(action==="speak"){const item=vocabularyCurrentWord();if(item)vocabularySpeak(item.word)}
  });
  document.addEventListener("submit",event=>{const form=event.target.closest("[data-fc-answer-form]");if(!form)return;event.preventDefault();vocabularyCheckFlashcardAnswer(form)});
  vocabularyElement("#vocabularyFlashcardSourceSelect")?.addEventListener("change",event=>{vocabularyFlashcardSource.id=event.target.value;const option=vocabularyFlashcardSourceOptions(vocabularyFlashcardSource.type).find(item=>item.id===event.target.value);if(option)vocabularyFlashcardSource.label=option.label;vocabularyFlashcardFocus="all";vocabularyRenderFlashcardSetup()});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"){vocabularyClosePlan();if(vocabularyElement("#vocabularyFlashcardsSession")&&!vocabularyElement("#vocabularyFlashcardsSession").classList.contains("hidden"))vocabularyRenderFlashcardsHome()}});
  vocabularyRenderCalendar();vocabularyRefresh().catch(error=>{console.error("Could not load vocabulary:",error);vocabularyShowMessage("Không thể tải dữ liệu Vocabulary Lab.")});
}
