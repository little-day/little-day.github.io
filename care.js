"use strict";

const $ = selector => document.querySelector(selector);
const app = $("#app");
const marks = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
const esc = value => String(value ?? "").replace(/[&<>"']/g, mark => marks[mark]);
const dateNow = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
const formatDate = date => esc(date?.replaceAll("-","."));
const menu = {home:"홈", cards:"부모님 돌봄 카드", visits:"방문 인계", people:"가족·돌봄 담당자"};
const roles = {family:"보호자",care:"돌봄 담당자",next:"다음 담당자"};
const paths = {
 home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
 cards:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-4 3 2 4-5 5 6"/>',
 visits:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 9h8m-8 5h8m-8 4h5"/>',
 people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-15a3 3 0 1 1 0 6m1 3a4 4 0 0 1 4 4v2"/>',
 check:'<path d="m4 12 5 5 11-11"/>'};
const icon = name => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
const people = {family:{name:"이지연",description:"방문 인계를 보고 챙길 일을 확인해요."},care:{name:"김수진",description:"방문 후 달라진 점과 이어서 챙길 일을 남겨요."},next:{name:"박정희",description:"이전 인계와 도움이 됐던 돌봄 방법을 봐요."}};
let db;
let cards = [];
let visits = [];
let previousRecords = [];
let sourceCards = [];
let role = "family";
let space = "엄마의 돌봄 공간";
let urls = [];
let toastTimer;
let busy = false;

function connect() {
 return new Promise((resolve,reject) => {
  const req = indexedDB.open("little-day",2);
  req.onupgradeneeded = () => {
   for (const name of ["photos","records","settings","careCards","handovers"]) {
    if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name,{keyPath:"id"});
   }
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
 });
}
function store(name,operation,value) {
 return new Promise((resolve,reject) => {
  const tx = db.transaction(name,operation==="getAll"?"readonly":"readwrite");
  const table = tx.objectStore(name);
  const req = operation==="getAll" ? table.getAll() : table[operation](value);
  tx.oncomplete = () => resolve(req.result);
  tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
 });
}
function fileUrl(blob) {
 if (typeof blob === "string") return blob;
 const value = URL.createObjectURL(blob);
 urls.push(value);
 return value;
}
function image(card) {
 return card.picture ? fileUrl(card.picture) : card.image;
}
function toast(message) {
 clearTimeout(toastTimer);
 $("#notice").textContent = message;
 toastTimer = setTimeout(() => $("#notice").textContent = "",3000);
}
function setRole(value) {
 if (!Object.hasOwn(roles,value)) return;
 role = value;
 try { sessionStorage.setItem("little-day-role",role); } catch {}
 render();
}
function findCard(id) {return cards.find(card => card.id === id);}
function cardLink(id) {return "#cards/"+encodeURIComponent(id);}
function intro(title,description) {
 return '<div class="intro"><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':"")+'</div>';
}
function audio(blob,label) {
 return '<audio controls preload="metadata" src="'+fileUrl(blob)+'" aria-label="'+esc(label)+'"></audio>';
}
function visitCard(visit) {
 const related = findCard(visit.cardId);
 const status = visit.isExample ? "" : visit.read ? '<span class="tag">보호자 확인 완료</span>' : '<span class="tag warm">보호자 확인 전</span>';
 const section = (label,body,cls="") => body?'<div class="'+cls+'"><strong>'+label+'</strong><p>'+esc(body)+'</p></div>':'';
 const media = (visit.pictures ?? []).map((picture,index)=>'<figure><img src="'+fileUrl(picture)+'" alt="돌봄 사진 '+(index+1)+'"></figure>').join("");
 return '<article class="panel report visit-detail" id="visit-'+esc(visit.id)+'"><div class="row"><span class="meta">'+formatDate(visit.date)+(!visit.isExample&&visit.author?' · '+esc(visit.author):"")+'</span>'+status+'</div>'+
 (visit.startTime&&visit.endTime?'<p class="meta">함께한 시간 '+esc(visit.startTime)+'–'+esc(visit.endTime)+'</p>':"")+
 '<div class="contents">'+section(visit.isExample?"내용":"함께한 일",visit.activity)+section("평소와 달랐던 점",visit.change)+section("도움이 된 방법",visit.helped)+
 section("보호자에게 전할 말",visit.next,"priority")+'</div>'+
 (media?'<section class="report-media" aria-label="돌봄 사진"><div>'+media+'</div></section>':'')+
 '<div class="actions">'+(role==="family"&&!visit.read&&!visit.isExample?'<button class="primary" data-confirm="'+esc(visit.id)+'">'+icon("check")+' 확인했어요</button>':'')+
 (related?'<a class="btn secondary" href="'+cardLink(related.id)+'">연결된 돌봄 카드</a>':'')+'</div></article>';
}

function home() {
 return intro("돌봄 기록","돌봄자나 간병인이 남긴 기록을 볼 수 있어요.")+
 '<div class="actions"><a class="btn primary" href="./#records">모든 기록 보기</a><a class="btn secondary" href="./#records/new/caregiver">기록 남기기</a></div>';
}

function cardTile(card) {
 return '<a class="panel method" href="'+cardLink(card.id)+'"><span class="meta">'+esc(card.category)+'</span><h3>'+esc(card.title)+'</h3><p>'+esc(card.tip)+'</p></a>';
}
function cardList() {
 return intro("돌봄 방법","가족과 돌봄 담당자가 다음에도 참고할 방법을 적어두는 곳이에요.")+
 '<div class="row"><h2>저장한 방법</h2>'+(role!=="next"?'<a class="btn primary" href="#cards/new">돌봄 방법 추가</a>':'')+'</div><div class="stack">'+(cards.map(cardTile).join("")||'<p class="panel muted">저장된 방법이 없어요. 상황과 다음에 해볼 방법을 한 줄씩 남길 수 있어요.</p>')+'</div>';
}
function cardDetail(card) {
 const src = image(card);
 return '<div class="row"><a class="btn secondary" href="#cards">돌봄 방법 목록</a></div>'+
 intro(card.title,card.category)+'<div class="details">'+(src?'<img class="detail-image" src="'+src+'" alt="'+esc(card.title)+'">':'')+
 '<section class="panel"><h3>다음에 해볼 방법</h3><p>'+esc(card.tip)+'</p></section>'+
 (card.audio?'<section class="panel stack"><h3>가족 목소리</h3>'+audio(card.audio,card.title+" 음성")+'</section>':'')+
 '</div>';
}
function cardSource(key) {
 const [kind,id] = key.split(":");
 if(kind==="photo") {
  const source = sourceCards.find(card=>card.id===id);
  if(!source) return null;
  const voice = previousRecords.filter(record=>record.photoId===id && record.audio).sort((a,b)=>b.created-a.created)[0];
  return {title:source.title,picture:source.picture,image:source.image,audio:voice?.audio};
 }
 if(kind==="record") {
  const record = previousRecords.find(item=>item.id===id);
  if(!record) return null;
  const photo = sourceCards.find(card=>card.id===record.photoId);
  return {title:record.title,note:record.note,picture:record.picture ?? photo?.picture,image:record.image ?? photo?.image,audio:record.audio};
 }
 return null;
}
function sourceOptions(selected) {
 const option = (value,title) => '<option value="'+esc(value)+'" '+(selected===value?'selected':'')+'>'+esc(title)+'</option>';
 return '<option value="">직접 첨부</option><optgroup label="인생 이야기">'+sourceCards.map(card=>option("photo:"+card.id,card.title)).join("")+
 '</optgroup><optgroup label="오늘 기록">'+previousRecords.filter(record=>record.note||record.picture||record.image||record.audio||record.photoId).map(record=>option("record:"+record.id,record.title)).join("")+'</optgroup>';
}
function requestedSource() {
 try { return decodeURIComponent(location.hash.split("/")[2] || ""); } catch { return ""; }
}
function cardForm() {
 const requested = requestedSource();
 const source = cardSource(requested);
 const selected = source ? requested : "";
 return intro("돌봄 방법 추가","언제, 어떻게 도와드리면 좋은지 적어 주세요.")+
 '<form class="panel form" id="card-form"><label>가족 기록에서 가져오기<select name="source">'+sourceOptions(selected)+'</select><small>사진과 연결된 음성을 가져올 수 있어요. 아래에서 새 파일을 선택하면 해당 파일을 사용해요.</small></label><p id="source-preview" class="muted">'+(source?esc(source.title)+"의 기록을 참고할 수 있어요."+(source.note?" "+esc(source.note):""):"")+'</p><label>카드 이름<input name="title" required maxlength="70" value="'+esc(source?.title?.slice(0,70))+'" placeholder="예: 산책을 제안할 때"></label>'+
 '<label>어떤 상황에 쓰나요?<select name="category"><option>좋아하는 활동</option><option>익숙한 사람</option><option>함께 나누는 이야기</option><option>도움이 됐던 방법</option></select></label>'+
 '<label>돌봄에 활용하는 방법<textarea name="tip" required maxlength="700" placeholder="예: 평소 다니던 공원 사진을 보여드리고 함께 걸을지 여쭤봐요."></textarea></label>'+
 '<label>사진 <small>선택 · 최대 15MB</small><input name="picture" type="file" accept="image/*"></label>'+
 '<label>음성 <small>선택 · 최대 25MB</small><input name="audio" type="file" accept="audio/*,.m4a,.wav,.webm,.mp3,.ogg"></label>'+
 '<p role="alert"></p><div class="actions"><button type="submit" class="primary">돌봄 카드 저장</button><a class="btn secondary" href="#cards">취소</a></div></form>';
}
function peoplePage() {
 return intro("가족·돌봄 담당자","역할을 바꾸면서 인계가 어떻게 이어지는지 체험해 보세요.")+
 '<div class="stack">'+Object.entries(people).map(([key,person])=>
 '<article class="panel person"><span class="avatar" aria-hidden="true">'+person.name.slice(0,1)+'</span><div><strong>'+person.name+' · '+roles[key]+'</strong><small>'+person.description+'</small></div>'+
 (key===role?'<span class="tag">현재 역할</span>':'<button class="secondary" data-role="'+key+'">이 역할로 보기</button>')+'</article>').join("")+
 '</div><p class="panel muted subsection">작성한 내용은 이 브라우저에 저장돼요.</p>';
}
function render({scroll=true}={}) {
 for(const src of urls) URL.revokeObjectURL(src);
 urls = [];
 const [initial,sub] = location.hash.slice(1).split("/");
 const first = {story:"cards",records:"visits",family:"people"}[initial] || initial;
 const key = Object.hasOwn(menu,first)?first:"visits";
 $("#role").closest("label").hidden = key === "visits";
 $("#role").value = role;
 $("#side-name").textContent = space;
 $("#nav").innerHTML = '<a href="./#home">홈</a><a href="./#story">가족 앨범</a><a href="./#records" '+(key==="visits"?'aria-current="page"':'')+'>돌봄 기록</a><a href="./#family">설정</a>';
 if(key==="home") app.innerHTML = home();
 if(key==="people") app.innerHTML = peoplePage();
 if(key==="visits") {
  if(sub==="new") {location.replace("./#records/new/caregiver");return;}
  const visit=visits.find(item=>item.id===sub);
  app.innerHTML=visit?'<div class="row visit-detail-actions"><a class="btn secondary" href="./#records">기록 목록</a><a class="btn secondary" href="./#records/edit/'+encodeURIComponent(visit.id)+'">기록 수정</a></div>'+intro(visit.title||"함께 보낸 하루")+visitCard(visit):home();
 }
 if(key==="cards") {
  const card = findCard(sub);
  app.innerHTML = sub==="new"&&role!=="next"?cardForm():card?cardDetail(card):cardList();
 }
 if(scroll) window.scrollTo(0,0);
}
function fileFrom(data,key,max,type) {
 const file = data.get(key);
 if (!file?.size) return null;
 const permitted = file.type.startsWith(type+"/") || (type==="audio" && /\.(m4a|wav|webm|mp3|ogg)$/i.test(file.name));
 if (!permitted || file.size > max*1024*1024) throw new Error(type==="image"?"15MB 이하의 이미지 파일을 골라 주세요.":"25MB 이하의 음성 파일을 골라 주세요.");
 return file;
}
document.addEventListener("change",event=>{
 if(event.target.id==="role") setRole(event.target.value);
 if(event.target.matches("#card-form select[name=source]")) {
  const source = cardSource(event.target.value);
  $("#source-preview").textContent = source ? source.title+"의 기록을 참고할 수 있어요."+(source.note?" "+source.note:"") : "";
  const title = $("#card-form input[name=title]");
  if(!title.value && source) title.value = source.title.slice(0,70);
 }
});
document.addEventListener("click",async event=>{
 const roleButton = event.target.closest("[data-role]");
 if(roleButton) setRole(roleButton.dataset.role);
 const confirm = event.target.closest("[data-confirm]");
 if(!confirm || role!=="family" || confirm.disabled) return;
 const visit = visits.find(item=>item.id===confirm.dataset.confirm);
 if(!visit || visit.read) return;
 confirm.disabled = true;
 try {
  const updated = {...visit,read:Date.now()};
  await store("handovers","put",updated);
  visits = visits.map(item=>item.id===updated.id?updated:item);
  render({scroll:false});
  toast("보호자 확인이 완료됐어요.");
 } catch {
  confirm.disabled = false;
  toast("확인 상태를 저장하지 못했어요. 다시 시도해 주세요.");
 }
});
document.addEventListener("submit",async event=>{
 const form = event.target;
 if(form.id!=="card-form") return;
 event.preventDefault();
 if(busy || role==="next") return;
 const data = new FormData(form);
 const value = name => String(data.get(name)??"").trim();
 const submit = form.querySelector("[type=submit]");
 const errorBox = form.querySelector("[role=alert]");
 errorBox.textContent = "";
 busy = true;
 submit.disabled = true;
 try {
  if(!db) throw new Error("브라우저의 저장 공간을 열 수 없어요.");
  const id = crypto.randomUUID();
  {
   const [title,category,tip] = ["title","category","tip"].map(value);
   if(!title || !tip) throw new Error("카드 이름과 활용 방법을 입력해 주세요.");
   const source = cardSource(value("source"));
   const picture = fileFrom(data,"picture",15,"image") ?? source?.picture;
   const card = {id,title,category,tip,picture,image:picture?undefined:source?.image,audio:fileFrom(data,"audio",25,"audio") ?? source?.audio};
   await store("careCards","add",card);
   cards = [...cards,card];
   location.hash = cardLink(id);
   toast("돌봄 카드를 저장했어요.");
  }
 } catch(error) {
  errorBox.textContent = error instanceof DOMException ? "저장 공간을 확인하고 다시 시도해 주세요." : error.message;
 } finally {
  busy = false;
  submit.disabled = false;
 }
});
async function start() {
 try { const last = sessionStorage.getItem("little-day-role"); if(Object.hasOwn(roles,last)) role = last; } catch {}
 try {
  db = await connect();
  const [savedCards,savedVisits,photos,records,settings] = await Promise.all(["careCards","handovers","photos","records","settings"].map(name=>store(name,"getAll")));
  const oldPhotos = photos.map(photo=>({id:photo.id,title:photo.title,category:photo.period || "가족 추억",tip:photo.note || photo.question || "가족과 이 사진의 이야기를 나눠보세요.",picture:photo.blob}));
  const usedIds = new Set(savedVisits.map(visit=>visit.cardId));
  cards = [...oldPhotos.filter(photo=>usedIds.has(photo.id)),...savedCards];
  previousRecords = records;
  sourceCards = oldPhotos;
  visits = [...publishedCare.filter(item => !savedVisits.some(saved => saved.id === item.id)), ...savedVisits].filter(visit=>visit.id!=="sample").sort((a,b)=>b.created-a.created);
  space = settings.find(item=>item.id==="space")?.name ?? space;
 } catch {
  toast("브라우저의 저장 공간을 열 수 없어요.");
 }
 if(cardSource(requestedSource()) && location.hash.startsWith("#cards/new/")) role = "family";
 window.addEventListener("hashchange",()=>render());
 render();
}
start();
