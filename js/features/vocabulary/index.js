let vocabularyWords=[];
let vocabularyEditingId="";
let vocabularyCurrentCard=0;
let vocabularyCardOrder=[];
let vocabularyCardFlipped=false;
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
  if(view==="flashcards")vocabularyPrepareCards();if(view==="calendar")vocabularyRenderCalendar();vocabularyFocusView(view);
}

function vocabularyPrepareCards(shuffle=false){vocabularyCardOrder=vocabularyWords.map(item=>item.id);if(shuffle){for(let index=vocabularyCardOrder.length-1;index>0;index--){const target=Math.floor(Math.random()*(index+1));[vocabularyCardOrder[index],vocabularyCardOrder[target]]=[vocabularyCardOrder[target],vocabularyCardOrder[index]]}}vocabularyCurrentCard=0;vocabularyCardFlipped=false;vocabularyRenderFlashcard()}
function vocabularyCurrentWord(){const id=vocabularyCardOrder[vocabularyCurrentCard];return vocabularyWords.find(item=>item.id===id)}
function vocabularyRenderFlashcard(){
  const stage=vocabularyElement("#vocabularyFlashcardStage");const counter=vocabularyElement("#vocabularyCardCounter");if(!stage||!counter)return;
  const item=vocabularyCurrentWord();const hasCards=Boolean(item);document.querySelectorAll("[data-vocabulary-card-action]").forEach(button=>button.disabled=!hasCards);
  if(!item){counter.textContent="0 / 0";stage.innerHTML='<div class="vocabulary-empty flashcard-empty"><span aria-hidden="true">Aa</span><strong>Chưa có flashcard</strong><p>Hãy thêm một vài từ vào Word Bank trước khi bắt đầu phiên ôn tập.</p><button class="btn" type="button" data-vocabulary-view="word-bank">Mở Word Bank</button></div>';return}
  counter.textContent=(vocabularyCurrentCard+1)+" / "+vocabularyCardOrder.length;
  stage.innerHTML=`<button class="vocabulary-flashcard ${vocabularyCardFlipped?"flipped":""}" type="button" data-vocabulary-flip aria-label="Lật flashcard"><span class="vocabulary-flashcard-side front"><small>${vocabularyEscape(item.topic||"My Vocabulary")}</small><strong>${vocabularyEscape(item.word)}</strong><em>Nhấn để xem nghĩa</em></span><span class="vocabulary-flashcard-side back"><small>${vocabularyEscape(item.word)}</small><strong>${vocabularyEscape(item.meaning)}</strong>${item.example?`<p>“${vocabularyEscape(item.example)}”</p>`:"<p>Thêm câu ví dụ trong Word Bank để ghi nhớ từ trong ngữ cảnh.</p>"}<em>Nhấn để xem lại từ</em></span></button>`;
}
function vocabularyMoveCard(direction){if(!vocabularyCardOrder.length)return;vocabularyCurrentCard=(vocabularyCurrentCard+direction+vocabularyCardOrder.length)%vocabularyCardOrder.length;vocabularyCardFlipped=false;vocabularyRenderFlashcard()}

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

async function vocabularyRefresh(){vocabularyWords=await getVocabularyWords();vocabularyRenderTopicFilter();vocabularyRenderWordBank();vocabularyUpdateStats();if(vocabularyElement("#vocabularyFlashcardsView")?.classList.contains("active"))vocabularyPrepareCards()}

function initVocabulary(){
  const screen=vocabularyElement("#screenVocabulary");if(!screen||screen.dataset.initialized==="true")return;screen.dataset.initialized="true";vocabularyCalendarCursor=new Date();vocabularyCalendarCursor.setDate(1);vocabularySelectedDate=new Date();vocabularyLoadPlan();
  vocabularyElement("#vocabularyForm")?.addEventListener("submit",vocabularySubmitWord);vocabularyElement("#vocabularyCancelEdit")?.addEventListener("click",vocabularyResetForm);vocabularyElement("#vocabularySearch")?.addEventListener("input",vocabularyRenderWordBank);vocabularyElement("#vocabularyTopicFilter")?.addEventListener("change",vocabularyRenderWordBank);
  vocabularyElement("#vocabularyMenuButton")?.addEventListener("click",event=>{const shell=vocabularyElement(".vocabulary-lab-shell");shell?.classList.toggle("menu-open");event.currentTarget.setAttribute("aria-expanded",String(shell?.classList.contains("menu-open")))});
  vocabularyElement("#vocabularyPreviousMonth")?.addEventListener("click",()=>{vocabularyCalendarCursor.setMonth(vocabularyCalendarCursor.getMonth()-1);vocabularyRenderCalendar()});vocabularyElement("#vocabularyNextMonth")?.addEventListener("click",()=>{vocabularyCalendarCursor.setMonth(vocabularyCalendarCursor.getMonth()+1);vocabularyRenderCalendar()});
  vocabularyElement("#openVocabularyPlan")?.addEventListener("click",vocabularyOpenPlan);vocabularyElement("#closeVocabularyPlan")?.addEventListener("click",vocabularyClosePlan);vocabularyElement("#cancelVocabularyPlan")?.addEventListener("click",vocabularyClosePlan);vocabularyElement("#vocabularyPlanForm")?.addEventListener("submit",vocabularySubmitPlan);vocabularyElement("#vocabularyPlanForm")?.addEventListener("input",vocabularyUpdatePlanSummary);
  vocabularyElement("#vocabularyStartSession")?.addEventListener("click",()=>vocabularySwitchView(vocabularyWords.length?"flashcards":"word-bank"));
  document.addEventListener("click",event=>{
    const calendarDay=event.target.closest("[data-calendar-date]");if(calendarDay){vocabularySelectedDate=vocabularyParseDate(calendarDay.dataset.calendarDate);vocabularyRenderCalendar();return}
    const modeButton=event.target.closest("[data-plan-mode]");if(modeButton){vocabularySetPlanMode(modeButton.dataset.planMode);return}
    const viewButton=event.target.closest("[data-vocabulary-view]");if(viewButton){vocabularySwitchView(viewButton.dataset.vocabularyView);return}
    const editButton=event.target.closest("[data-vocabulary-edit]");if(editButton){vocabularyEditWord(editButton.dataset.vocabularyEdit);return}
    const deleteButton=event.target.closest("[data-vocabulary-delete]");if(deleteButton){vocabularyRemoveWord(deleteButton.dataset.vocabularyDelete);return}
    const speakButton=event.target.closest("[data-vocabulary-speak]");if(speakButton){vocabularySpeak(speakButton.dataset.vocabularySpeak);return}
    if(event.target.closest("[data-vocabulary-flip]")){vocabularyCardFlipped=!vocabularyCardFlipped;vocabularyRenderFlashcard();return}
    const cardAction=event.target.closest("[data-vocabulary-card-action]");if(!cardAction)return;const action=cardAction.dataset.vocabularyCardAction;if(action==="previous")vocabularyMoveCard(-1);if(action==="next")vocabularyMoveCard(1);if(action==="shuffle")vocabularyPrepareCards(true);if(action==="speak"){const item=vocabularyCurrentWord();if(item)vocabularySpeak(item.word)}
  });
  document.addEventListener("keydown",event=>{if(event.key==="Escape")vocabularyClosePlan()});
  vocabularyRenderCalendar();vocabularyRefresh().catch(error=>{console.error("Could not load vocabulary:",error);vocabularyShowMessage("Không thể tải dữ liệu Vocabulary Lab.")});
}
