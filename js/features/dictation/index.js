let dictationSentences=[];
let dictationIndex=0;
let dictationAttempts=[];
let dictationChecked=false;
let dictationRate=.9;
const DICTATION_HISTORY_KEY="kiwi-dictation-history-v1";

function dictationElement(selector){return document.querySelector(selector)}
function dictationEscape(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[char]))}
function dictationNormalize(value){
  return String(value??"")
    .toLocaleLowerCase("en")
    .replace(/[’‘]/g,"'")
    .replace(/[^a-z0-9'\s]/g," ")
    .replace(/\s+/g," ")
    .trim()
}
function dictationSplitSentences(text){
  const clean=String(text??"").replace(/\s+/g," ").trim();
  if(!clean)return [];
  if("Segmenter" in Intl){
    try{
      const segmenter=new Intl.Segmenter("en",{granularity:"sentence"});
      const parts=[...segmenter.segment(clean)].map(item=>item.segment.trim()).filter(Boolean);
      if(parts.length)return parts
    }catch{}
  }
  return (clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[]).map(item=>item.trim()).filter(Boolean)
}
function dictationDistance(a,b){
  const left=dictationNormalize(a),right=dictationNormalize(b);
  const rows=left.length+1,cols=right.length+1;
  let previous=Array.from({length:cols},(_,i)=>i);
  for(let i=1;i<rows;i++){
    const current=[i];
    for(let j=1;j<cols;j++)current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+(left[i-1]===right[j-1]?0:1));
    previous=current
  }
  return previous[cols-1]
}
function dictationScore(answer,target){
  const expected=dictationNormalize(target),actual=dictationNormalize(answer);
  if(!expected)return 0;
  return Math.max(0,Math.round((1-dictationDistance(actual,expected)/Math.max(expected.length,actual.length,1))*100))
}
function dictationWordDiff(answer,target){
  const expected=dictationNormalize(target).split(" ").filter(Boolean);
  const actual=dictationNormalize(answer).split(" ").filter(Boolean);
  const rows=expected.length+1,cols=actual.length+1;
  const dp=Array.from({length:rows},()=>Array(cols).fill(0));
  for(let i=0;i<rows;i++)dp[i][0]=i;
  for(let j=0;j<cols;j++)dp[0][j]=j;
  for(let i=1;i<rows;i++)for(let j=1;j<cols;j++)dp[i][j]=Math.min(
    dp[i-1][j]+1,
    dp[i][j-1]+1,
    dp[i-1][j-1]+(expected[i-1]===actual[j-1]?0:1)
  );
  const tokens=[];let i=expected.length,j=actual.length;
  while(i>0||j>0){
    if(i>0&&j>0&&expected[i-1]===actual[j-1]&&dp[i][j]===dp[i-1][j-1]){
      tokens.unshift({type:"correct",text:expected[i-1]});i--;j--;continue
    }
    if(i>0&&j>0&&dp[i][j]===dp[i-1][j-1]+1){
      tokens.unshift({type:"wrong",text:actual[j-1],expected:expected[i-1]});i--;j--;continue
    }
    if(j>0&&dp[i][j]===dp[i][j-1]+1){
      tokens.unshift({type:"extra",text:actual[j-1]});j--;continue
    }
    tokens.unshift({type:"missing",text:expected[i-1]});i--
  }
  return tokens
}
function dictationSpeakCurrent(){
  const sentence=dictationSentences[dictationIndex];
  if(!sentence)return;
  if(!("speechSynthesis" in window)){dictationSetMessage("Trình duyệt này chưa hỗ trợ phát audio.");return}
  speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(sentence);
  utterance.lang="en-US";utterance.rate=dictationRate;utterance.pitch=1;
  speechSynthesis.speak(utterance)
}
function dictationStopAudio(){if("speechSynthesis" in window)speechSynthesis.cancel()}
function dictationSetMessage(message,good=false){
  const el=dictationElement("#dictationMessage");if(!el)return;
  el.textContent=message;el.classList.toggle("good",good)
}
function dictationShow(view){
  ["setup","session","summary"].forEach(name=>dictationElement("#dictation"+name[0].toUpperCase()+name.slice(1))?.classList.toggle("hidden",name!==view))
}
function dictationLoadSample(){
  const input=dictationElement("#dictationSourceText");if(!input)return;
  input.value="Attention, passengers. The 6:45 train to Brighton has been delayed by approximately twenty minutes. Please remain on platform three and listen for further announcements.";
  input.focus()
}
function dictationStart(){
  const text=dictationElement("#dictationSourceText")?.value||"";
  dictationSentences=dictationSplitSentences(text);
  if(!dictationSentences.length){dictationSetMessage("Dán ít nhất một câu tiếng Anh để bắt đầu.");return}
  dictationIndex=0;dictationAttempts=[];dictationChecked=false;
  dictationSetMessage("");
  dictationShow("session");
  dictationRenderSentence();
  window.setTimeout(dictationSpeakCurrent,220)
}
function dictationRenderSentence(){
  const total=dictationSentences.length;
  const progress=dictationElement("#dictationProgress");
  const bar=dictationElement("#dictationProgressBar");
  const input=dictationElement("#dictationAnswer");
  const feedback=dictationElement("#dictationFeedback");
  const next=dictationElement("#dictationNext");
  const check=dictationElement("#dictationCheck");
  if(progress)progress.textContent=`Sentence ${dictationIndex+1} of ${total}`;
  if(bar)bar.style.width=((dictationIndex)/Math.max(total,1)*100)+"%";
  if(input){input.value="";input.disabled=false;input.focus()}
  if(feedback){feedback.innerHTML="";feedback.classList.add("hidden")}
  if(next){next.classList.add("hidden");next.textContent=dictationIndex===total-1?"See results":"Next sentence →"}
  if(check){check.classList.remove("hidden");check.disabled=false}
  dictationChecked=false
}
function dictationCheck(){
  if(dictationChecked)return;
  const input=dictationElement("#dictationAnswer");
  const answer=input?.value.trim()||"";
  if(!answer){dictationSetMessage("Gõ lại những gì em nghe được trước nha.");input?.focus();return}
  const target=dictationSentences[dictationIndex];
  const score=dictationScore(answer,target);
  const diff=dictationWordDiff(answer,target);
  dictationAttempts[dictationIndex]={answer,target,score};
  dictationChecked=true;
  if(input)input.disabled=true;
  const feedback=dictationElement("#dictationFeedback");
  if(feedback){
    const words=diff.map(token=>{
      if(token.type==="correct")return `<span class="correct">${dictationEscape(token.text)}</span>`;
      if(token.type==="wrong")return `<span class="wrong" title="Expected: ${dictationEscape(token.expected)}">${dictationEscape(token.text)}</span>`;
      if(token.type==="extra")return `<span class="extra">${dictationEscape(token.text)}</span>`;
      return `<span class="missing">+${dictationEscape(token.text)}</span>`
    }).join(" ");
    feedback.innerHTML=`<div class="dictation-score"><strong>${score}%</strong><span>${score>=90?"Excellent catch.":score>=70?"Almost there.":"Replay it and notice the missing sounds."}</span></div><div class="dictation-diff">${words}</div><div class="dictation-answer-key"><span>Answer</span><p>${dictationEscape(target)}</p></div>`;
    feedback.classList.remove("hidden")
  }
  dictationElement("#dictationCheck")?.classList.add("hidden");
  dictationElement("#dictationNext")?.classList.remove("hidden");
  dictationSetMessage(score===100?"Perfect sentence ✦":`Scored ${score}%`,score>=80)
}
function dictationNext(){
  if(!dictationChecked)return;
  if(dictationIndex>=dictationSentences.length-1){dictationFinish();return}
  dictationIndex++;
  dictationRenderSentence();
  dictationSpeakCurrent()
}
function dictationFinish(){
  dictationStopAudio();
  const average=Math.round(dictationAttempts.reduce((sum,item)=>sum+(item?.score||0),0)/Math.max(dictationAttempts.length,1));
  const perfect=dictationAttempts.filter(item=>item?.score===100).length;
  const score=dictationElement("#dictationFinalScore");
  const copy=dictationElement("#dictationFinalCopy");
  const list=dictationElement("#dictationSummaryList");
  if(score)score.textContent=average+"%";
  if(copy)copy.textContent=`${perfect}/${dictationSentences.length} sentences perfect · ${dictationSentences.length} sentences completed`;
  if(list)list.innerHTML=dictationAttempts.map((item,index)=>`<article><div><span>${String(index+1).padStart(2,"0")}</span><p>${dictationEscape(item?.target||"")}</p></div><strong>${item?.score||0}%</strong></article>`).join("");
  try{
    const history=JSON.parse(localStorage.getItem(DICTATION_HISTORY_KEY)||"[]");
    history.unshift({id:Date.now(),score:average,sentences:dictationSentences.length,createdAt:Date.now()});
    localStorage.setItem(DICTATION_HISTORY_KEY,JSON.stringify(history.slice(0,20)))
  }catch{}
  dictationElement("#dictationProgressBar")?.style.setProperty("width","100%");
  dictationShow("summary")
}
function dictationRestart(){
  dictationStopAudio();dictationShow("setup");dictationSetMessage("");
  dictationElement("#dictationSourceText")?.focus()
}
function initDictation(){
  const screen=dictationElement("#screenDictation");if(!screen||screen.dataset.initialized==="true")return;
  screen.dataset.initialized="true";
  dictationElement("#dictationLoadSample")?.addEventListener("click",dictationLoadSample);
  dictationElement("#dictationStart")?.addEventListener("click",dictationStart);
  dictationElement("#dictationPlay")?.addEventListener("click",dictationSpeakCurrent);
  dictationElement("#dictationCheck")?.addEventListener("click",dictationCheck);
  dictationElement("#dictationNext")?.addEventListener("click",dictationNext);
  dictationElement("#dictationRestart")?.addEventListener("click",dictationRestart);
  dictationElement("#dictationRate")?.addEventListener("change",event=>{dictationRate=Number(event.target.value)||.9;dictationSpeakCurrent()});
  dictationElement("#dictationAnswer")?.addEventListener("keydown",event=>{
    if((event.ctrlKey||event.metaKey)&&event.key==="Enter"){event.preventDefault();dictationCheck()}
  })
}
