"use strict";

const $ = (selector) => document.querySelector(selector);
const app = $("#app");
const dialog = $("#dialog");
const escapeMap = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, char => escapeMap[char]);
const today = () => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"}).format(new Date());
const dateLabel = (date) => date ? date.replaceAll("-", ".") : "";
const demos = [
  {id:"sea", title:"1995년, 가족 바다 여행", period:"1995년 여름", image:"beach.jpg", note:"해가 질 때까지 함께 바닷가를 걸었던 날.", question:"그날 바닷가에서 어떤 이야기를 나눴나요?"},
  {id:"garden", title:"햇살이 들던 집 마당", period:"어린 시절", image:"garden.jpg", note:"봄이면 마당 가득 꽃이 피었어요.", question:"집 앞에 자주 피던 꽃이 있었나요?"},
  {id:"field", title:"고향으로 가는 길", period:"학창 시절", image:"field.jpg", note:"해 질 무렵, 들판을 지나 집으로 돌아갔어요.", question:"이 풍경을 보면 어떤 일이 떠오르나요?"}
];
const icons = {
  family:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
  home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  story:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-4 3 2 4-5 5 6"/>',
  records:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 9h8m-8 5h8m-8 4h5"/>',
  cards:'<path d="M12 20 4.7 13A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 7.3 6z"/>',
  play:'<path d="m8 5 12 7-12 7z"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>'
};
const icon = (name) => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const tabs = {home:"홈", story:"가족 앨범", records:"돌봄 기록", family:"설정"};
let photos = [...demos];
const albumPhotos = () => photos.filter(photo=>!photo.movedToCare && !demos.some(demo=>demo.id===photo.id));
let records = [];
let bookMonth = "";
const isCareEntry = item => item.isCareRecord || Boolean(item.source);
const orderedRecords = () => [...records].sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created);
const mainRecords = () => orderedRecords().filter(item=>!item.parentId);
const byId = id => records.find(item=>item.id===id);
const replies = id => orderedRecords().filter(item=>item.parentId===id).reverse();
const newsHref = id => "#records/item/"+encodeURIComponent(id);
function recordMeta(record) {
  const author = record.isExample ? "" : record.author;
  return dateLabel(record.date) + (author ? " · " + esc(author) : "");
}
function albumDate(period) {
  return period === "촬영일 미상" ? "" : String(period ?? "").replace(/\s*·\s*(?:앨범 날짜|기록 날짜|화면 표시)$/, "");
}
function recordImage(record) {
  return record.picture ? url(record.picture) : record.image;
}

let spaceName = "엄마의 이야기";
let careRecords = [];
let db;
let urls = [];
let noticeTimer;
let draft;
let capture;
let leaving = false;

function database() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("little-day", 2);
    req.onupgradeneeded = () => {
      for (const name of ["photos","records","settings","careCards","handovers"]) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name,{keyPath:"id"});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function storage(store, action, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, action === "getAll" ? "readonly" : "readwrite");
    const table = tx.objectStore(store);
    const req = action === "getAll" ? table.getAll() : table[action](value);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
  });
}

function url(blob) {
  if (typeof blob === "string") return blob;
  const value = URL.createObjectURL(blob);
  urls.push(value);
  return value;
}
function image(photo) { return photo.blob ? url(photo.blob) : photo.image; }
function photoById(id) { return photos.find(photo => photo.id === id); }
function link(id) { return "#story/"+encodeURIComponent(id); }
function intro(title, description) { return '<div class="intro"><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>'; }
function toast(message) {
  clearTimeout(noticeTimer);
  $("#notice").textContent = message;
  noticeTimer = setTimeout(() => $("#notice").textContent = "", 3400);
}
function tile(photo) {
  return '<a class="tile" href="'+link(photo.id)+'"><figure class="photo-frame"><img src="'+image(photo)+'" alt="'+esc(photo.title)+'"></figure><div><small>'+esc(albumDate(photo.period))+'</small><h3>'+esc(photo.title)+'</h3></div></a>';
}
function recordCard(record, showLink = true) {
  const photo = photoById(record.photoId);
  const src = recordImage(record);
  const headline = showLink ? '<a class="record-title" href="'+newsHref(record.id)+'">'+esc(record.title)+'</a>' : esc(record.title);
  return '<article class="panel record'+(showLink?' clickable-record':'')+'"><small>'+recordMeta(record)+'</small><h3>'+headline+'</h3>'+
    (record.note?'<p>'+esc(record.note)+'</p>':'')+(src?'<img class="record-image" src="'+src+'" alt="기록 사진">':'')+
    (record.audio?'<audio controls preload="metadata" aria-label="'+esc(record.title)+' 음성 재생" src="'+url(record.audio)+'"></audio>':'')+
    (showLink && replies(record.id).length?'<small>가족이 보탠 이야기 '+replies(record.id).length+'개</small>':'')+
    (showLink&&record.source?'<div class="actions"><a class="btn quiet" href="#records/reply/'+encodeURIComponent(record.id)+'">기억 보태기</a></div>':'')+
    (!showLink&&photo?'<a class="inline" href="'+link(photo.id)+'">연결된 옛 사진 · '+esc(photo.title)+'</a>':'')+'</article>';
}
const careHref = id => "care.html#visits/"+encodeURIComponent(id);
function timeline() {
  return [...mainRecords().filter(isCareEntry),...careRecords].sort((left,right)=>right.date.localeCompare(left.date)||right.created-left.created);
}
function timelineCard(item) {
  if(!item.isCareRecord) return recordCard(item);
  const firstPhoto=item.pictures?.[0];
  const note=item.activity || item.change || item.helped;
  return '<article class="panel record care-record clickable-record">'+
    (firstPhoto?'<figure class="care-thumbnail"><img src="'+url(firstPhoto)+'" alt="돌봄 장면이 담긴 사진"></figure>':'')+
    '<div class="care-summary"><small>'+recordMeta(item)+'</small>'+
    '<h3><a class="record-title" href="'+careHref(item.id)+'">'+esc(item.title || "함께 보낸 하루")+'</a></h3>'+
    (note?'<p>'+esc(note)+'</p>':'')+
    (!item.read&&!item.isExample?'<span class="tag record-status">확인 전</span>':'')+'</div></article>';
}
function home() {
  const gallery = albumPhotos().slice(0,3);
  const recent = timeline().slice(0,2);
  return '<div class="home-title">'+intro(spaceName)+'</div>'+
    '<div class="home-overview"><section class="home-timeline"><div class="row"><h2>최근 돌봄 기록</h2><a class="inline" href="#records">전체 보기</a></div>'+
    (recent.length?'<div class="home-records">'+recent.map(timelineCard).join("")+'</div>':'<p class="muted">아직 돌봄 기록이 없어요.</p>')+'</section>'+
    '<section class="home-album"><div class="row"><h2>가족 앨범</h2><a class="inline" href="#story">앨범 보기</a></div>'+
    (gallery.length?'<div class="grid home-gallery">'+gallery.map(tile).join("")+'</div>':'<p class="muted">아직 앨범에 사진이 없어요.</p>')+'</section></div>';
}
function newsDetail(item) {
  const connected = replies(item.id);
  return '<div class="actions"><a class="btn quiet" href="#records">기록 목록</a></div>'+
    '<div class="news-detail">'+recordCard(item,false)+'</div>'+
    '<div class="actions"><a class="btn primary" href="#records/reply/'+encodeURIComponent(item.id)+'">글·사진·음성 보태기</a><a class="btn secondary" href="#records/edit/'+encodeURIComponent(item.id)+'">기록 수정</a>'+
    '</div>'+
    '<div class="row"><h2>가족이 보탠 이야기</h2></div>'+
    (connected.length?connected.map(reply=>recordCard(reply,false)).join(""):'<p class="panel muted">이 소식을 보며 떠오른 가족의 기억을 남겨보세요.</p>');
}
function editRecord(item) {
  const care=item.isCareRecord;
  return intro("기록 수정")+
    '<form class="form panel" id="edit-form"><input type="hidden" name="recordId" value="'+esc(item.id)+'">'+
    '<label>제목<input name="title" maxlength="80" required value="'+esc(item.title)+'"></label>'+
    '<label>기록 날짜<input type="date" name="date" required value="'+esc(item.date)+'"></label>'+
    '<label>'+(care?"보호자에게 전할 내용":"이야기")+'<textarea name="note" maxlength="2500">'+esc(care?item.activity:item.note)+'</textarea></label>'+
    '<p class="error" id="form-error" role="alert"></p>'+
    '<div class="actions"><button type="submit" class="primary">변경 저장</button><a class="btn quiet" href="'+(care?careHref(item.id):newsHref(item.id))+'">취소</a></div></form>';
}
function bookPhoto(item) {
  const photo=photoById(item.photoId);
  return photo?'<img class="book-photo" src="'+image(photo)+'" alt="'+esc(photo.title)+'">':'';
}
function book() {
  const months = [...new Set(mainRecords().map(item=>item.date.slice(0,7)))];
  const selected = months.includes(bookMonth)?bookMonth:months[0] || today().slice(0,7);
  const entries = mainRecords().filter(item=>item.date.startsWith(selected)).reverse();
  return '<div class="book-controls">'+intro("부모님 이야기책","한 달 동안 받은 돌봄 소식과 가족이 보탠 기억을 모아봐요.")+
    '<div class="actions"><label>이야기 달 <select id="book-month">'+months.map(month=>'<option '+(month===selected?'selected':'')+'>'+esc(month)+'</option>').join("")+'</select></label><button class="primary" id="print-book" type="button">인쇄 · PDF 저장</button></div></div>'+
    '<article class="book-page"><header><p>'+esc(selected.replace("-","년 "))+'월</p><h1>'+esc(spaceName)+'</h1></header>'+
    entries.map(item=>'<section class="book-chapter">'+bookPhoto(item)+recordCard(item,false)+replies(item.id).map(reply=>'<div class="book-reply">'+bookPhoto(reply)+recordCard(reply,false)+'</div>').join("")+'</section>').join("")+'</article>';
}
function stories() {
  const groups = new Map();
  for(const photo of albumPhotos()){
    const key = photo.group || "가족 사진";
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(photo);
  }
  return '<div class="page-heading">'+intro("가족 앨범")+
    '<div class="actions"><a class="btn primary" href="#story/upload">사진 여러 장 추가</a><a class="btn secondary" href="#story/new">사진 한 장 추가</a></div></div>'+
    ([...groups].map(([group,items])=>'<section class="album-section"><h2>'+esc(group)+'</h2><div class="grid">'+items.map(tile).join("")+'</div></section>').join("")||
    '<p class="panel muted">아직 앨범에 사진이 없어요.</p>');
}
function bulkForm() {
  return intro("사진 여러 장 추가")+
    '<form class="form panel" id="bulk-form"><label>사진 선택<input name="photos" type="file" accept="image/*" multiple required></label>'+
    '<div id="bulk-items" class="bulk-items"></div><p class="error" id="form-error" role="alert"></p>'+
    '<div class="actions"><button type="submit" class="primary">앨범에 저장</button><a class="btn secondary" href="#story">취소</a></div></form>';
}
function bulkRows(files) {
  return Array.from(files).map((file,index)=>'<fieldset><legend>'+esc(file.name)+'</legend>'+
    '<label>제목 <input name="title-'+index+'" maxlength="80" value="'+esc(file.name.replace(/\.[^.]+$/,""))+'" required></label>'+
    '<label>앨범 <input name="group-'+index+'" maxlength="45" value="가족 사진" required></label>'+
    '<label>촬영 시기 <input name="period-'+index+'" maxlength="45" value="촬영일 미상" required></label></fieldset>').join("");
}
async function writePhotos(entries) {
  await new Promise((resolve,reject)=>{
    const tx=db.transaction("photos","readwrite");
    const table=tx.objectStore("photos");
    for(const entry of entries) table.put(entry);
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
  });
}
async function saveBulk(files,data) {
  const entries=Array.from(files).map((file,index)=>{
    if(!file.size||!checkImage(file)) throw Error("사진은 한 장당 15MB 이하로 선택해 주세요.");
    const title=String(data.get("title-"+index)).trim();
    const group=String(data.get("group-"+index)).trim();
    const period=String(data.get("period-"+index)).trim();
    if(!title||!group||!period) throw Error("제목, 앨범, 촬영 시기를 입력해 주세요.");
    const prior=albumPhotos().find(photo=>photo.blob?.name===file.name && photo.blob.size===file.size);
    return {id:prior?.id ?? crypto.randomUUID(),title,group,period,note:prior?.note ?? "",question:prior?.question ?? "",blob:file};
  });
  await writePhotos(entries);
  const storedIds=new Set(entries.map(item=>item.id));
  photos=[...photos.filter(item=>!storedIds.has(item.id)),...entries];
}

function detail(photo) {
  const related = records.filter(record => record.photoId === photo.id);
  return '<a class="btn quiet" href="#story">앨범으로</a><div class="detail"><img src="'+image(photo)+'" alt="'+esc(photo.title)+'"><section class="panel"><span class="tag">'+esc(albumDate(photo.period))+'</span><h1>'+esc(photo.title)+'</h1>'+(photo.note?'<p class="muted memory-copy">'+esc(photo.note)+'</p>':'')+(photo.question?'<p class="question">'+esc(photo.question)+'</p>':'')+'</section></div>'+
    (related.length?'<div class="row"><h2>이 사진에 연결된 이야기</h2></div>'+related.map(record=>recordCard(record,false)).join(""):'');
}
function recordList() {
  const entries = timeline();
  return '<div class="page-heading">'+intro("돌봄 기록")+
    '<a class="btn primary" href="#records/new">기록 남기기</a></div>'+
    '<div class="record-feed">'+(entries.map(timelineCard).join("")||'<p class="panel muted">아직 돌봄 기록이 없어요.</p>')+'</div>';
}
function recordForm(id,parent,caregiver=false) {
  const linkedPhoto=photoById(id);
  draft = {audio:null,parentId:parent?.id,photoId:linkedPhoto?.id || ""};
  return (parent?intro("기억 보태기",parent.title):intro(caregiver?"돌봄 기록 남기기":"기록 남기기"))+
    '<form class="form panel" id="record-form">'+
    (caregiver?'<input type="hidden" name="writer" value="care">':'')+
    '<label data-care-only hidden>돌봄자·간병인 이름 또는 소속<input name="author" maxlength="60"></label>'+
    '<label>제목 <small>선택</small><input name="title" maxlength="80" value="'+(parent?esc(('가족이 보탠 이야기 · '+parent.title).slice(0,80)):'')+'"></label>'+
    '<label>함께한 날짜<input required type="date" name="date" value="'+today()+'"></label>'+
    (linkedPhoto?'<div class="linked"><img src="'+image(linkedPhoto)+'" alt=""><div><small>앨범 사진에 연결</small><strong>'+esc(linkedPhoto.title)+'</strong></div></div>':'')+
    '<fieldset class="role-fields" data-family-only>'+
    '<div class="field">음성 기록<div class="capture"><div class="actions"><button type="button" class="primary" id="start">'+icon("mic")+' 녹음 시작</button><button type="button" class="secondary" id="stop" disabled>녹음 끝내기</button><span id="clock" role="status"></span></div>'+
    '<label>음성 파일 첨부<input id="audio-file" type="file" accept="audio/*,.m4a,.webm,.ogg,.wav,.mp3"></label><div id="audio-preview"></div><small>최대 3분 녹음 또는 25MB 음성 파일을 저장할 수 있어요.</small></div></div></fieldset>'+
    '<label>이야기 <small>선택</small><textarea name="note" maxlength="2500"></textarea></label>'+
    '<label data-family-only>사진 <small>선택</small><input name="picture" type="file" accept="image/*"></label><label data-care-only hidden>사진 <small>선택 · 최대 5장</small><input name="pictures" type="file" accept="image/*" multiple></label>'+
    '<details class="more-fields" data-care-only hidden><summary>시간과 보호자에게 전할 말</summary><div class="time-fields"><label>시작 시간<input name="start" type="time"></label><label>종료 시간<input name="end" type="time"></label></div><label>보호자에게 전할 말<textarea name="next" maxlength="600"></textarea></label></details>'+
    '<p class="error" id="form-error" role="alert"></p>'+
    '<div class="actions"><button class="primary" type="submit">기록 저장</button><a class="btn quiet" href="'+(parent?newsHref(parent.id):id?link(id):"#records")+'">취소</a></div></form>';
}
function photoForm() {
  return intro("사진 한 장 추가")+
    '<form class="form panel" id="photo-form"><label>사진<input name="picture" required type="file" accept="image/*"></label>'+
    '<label>사진 제목<input required name="title" maxlength="80"></label><label>촬영 연도 또는 시기<input required name="period" maxlength="45" placeholder="예: 1995년 여름"></label>'+
    '<label>사진 속 이야기 <small>선택</small><textarea name="note" maxlength="2500"></textarea></label><label>함께 나눌 질문 <small>선택</small><input name="question" maxlength="160"></label>'+
    '<p class="error" id="form-error" role="alert"></p><div class="actions"><button type="submit" class="primary">사진 저장</button><a class="btn quiet" href="#story">취소</a></div></form>';
}
function family() {
  const undated=albumPhotos().filter(photo=>!photo.period||photo.period==="촬영일 미상").length;
  return '<div class="page-heading">'+intro("설정")+'</div><div class="settings-layout">'+
    '<form class="form panel family" id="family-form"><label>가족 공간 이름<input name="name" required maxlength="35" value="'+esc(spaceName)+'"></label><button type="submit" class="primary">이름 저장</button></form>'+
    (undated?'<form class="form panel family record" id="album-date-form"><h3>앨범 날짜 정리</h3><p class="muted">날짜가 확인되지 않은 사진 '+undated+'장에 정리 기준일을 붙여요.</p><label>앨범 날짜<input name="albumDate" type="date" required value="'+today()+'"></label><p class="error" id="form-error" role="alert"></p><button class="primary" type="submit">앨범 날짜 적용</button></form>':'')+
    '<section class="panel family record"><h3>저장 안내</h3><p class="muted">사진, 기록, 음성은 이 브라우저에 저장됩니다.</p></section></div>';
}

function render() {
  if (dialog.open) dialog.close();
  cancelCapture();
  for (const value of urls) URL.revokeObjectURL(value);
  urls = [];
  draft = null;
  const [first, second, third] = location.hash.slice(1).split("/");
  const tab = first==="family" || Object.hasOwn(tabs,first) ? first : "home";
  document.body.classList.toggle("printing-book",tab==="story"&&second==="book");
  const photo = photoById(second);
  const linked = photoById(third);
  $("#space-name").textContent = spaceName;
  $("#nav").innerHTML = Object.entries(tabs).map(([key,label]) => '<a href="'+("#"+key)+'" '+(tab===key?'aria-current="page"':'')+'>'+icon(key)+'<span>'+label+'</span></a>').join("");
  if (tab === "home") app.innerHTML = home();
  if (tab === "story") app.innerHTML = second==="book"?book():second==="upload"?bulkForm():second==="new"?photoForm():photo?detail(photo):stories();
  if (tab === "records") {
    const item=byId(third);
    const editable=item ?? careRecords.find(record=>record.id===third);
    app.innerHTML = second==="new"?recordForm(linked?.id,undefined,!linked):second==="care"?recordForm(undefined,undefined,true):second==="reply"&&item?recordForm(undefined,item):second==="item"&&item?newsDetail(item):second==="edit"&&editable?editRecord(editable):recordList();
  }
  if (tab === "family") app.innerHTML = family();
  if ($("#record-form")) bindRecordForm();
  window.scrollTo(0,0);
}

function showPhoto(id) {
  const photo = photoById(id);
  const next = photos[(photos.indexOf(photo)+1)%photos.length];
  dialog.innerHTML = '<div class="row"><span class="tag">'+esc(albumDate(photo.period))+'</span><button class="quiet" data-close>닫기</button></div><img src="'+image(photo)+'" alt="'+esc(photo.title)+'"><h2 id="viewer-title">'+esc(photo.title)+'</h2>'+
    '<p class="question">'+esc(photo.question || "이 사진을 보니 어떤 이야기가 떠오르나요?")+'</p><div class="actions"><a class="btn primary" href="#records/new/'+esc(id)+'">'+icon("mic")+' 이 사진에 기록 남기기</a><a class="btn quiet" href="'+link(id)+'" data-close>사진 상세</a><button class="secondary" data-view="'+esc(next.id)+'">다음 사진</button></div>';
  dialog.setAttribute("aria-labelledby","viewer-title");
  if (!dialog.open) dialog.showModal();
}
document.addEventListener("click", event => {
  const button = event.target.closest("[data-view],[data-close]");
  if (button?.dataset.view) showPhoto(button.dataset.view);
  else if (button?.hasAttribute("data-close")) dialog.close();
});

function formError(message) { const field = $("#form-error"); if(field) field.textContent = message; }
function checkImage(file) {
  return !file?.size || (file.type.startsWith("image/") && file.size <= 15*1024*1024);
}
function bindRecordForm() {
  const form = $("#record-form");
  const writer = form.elements.writer;
  const switchFields = () => {
    const care = writer?.value==="care";
    for(const row of form.querySelectorAll("[data-care-only],[data-family-only]")){
      const visible = row.hasAttribute("data-care-only") ? care : !care;
      row.hidden = !visible;
      for(const field of row.querySelectorAll("input,select,textarea,button")) {
        if(field.id!=="stop") field.disabled = !visible;
      }
    }
  };
  writer?.addEventListener("change",switchFields);
  switchFields();
  $("#start").addEventListener("click",startCapture);
  $("#stop").addEventListener("click",() => capture?.recorder?.stop());
  $("#audio-file").addEventListener("change", event => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 25*1024*1024 || (!file.type.startsWith("audio/") && !/\.(m4a|webm|ogg|wav|mp3)$/i.test(file.name))) {
      event.target.value = "";
      formError("25MB 이하의 음성 파일을 선택해 주세요.");
      return;
    }
    formError("");
    setAudio(file);
  });
}
function setAudio(blob) {
  draft.audio = blob;
  $("#audio-preview").innerHTML = '<audio controls preload="metadata" aria-label="저장 전 음성 미리 듣기" src="'+url(blob)+'"></audio><button type="button" class="quiet danger" id="remove-audio">음성 지우기</button>';
  $("#remove-audio").onclick = () => {
    draft.audio = null;
    $("#audio-file").value = "";
    $("#audio-preview").replaceChildren();
  };
}
function lockRecording(locked) {
  const writer = $("#record-form select[name=writer]");
  if(writer) writer.disabled = locked;
  for (const field of [$("#start"),$("#audio-file"),$("#record-form button[type=submit]"),$("#remove-audio")]) if (field) field.disabled = locked;
}
function cancelCapture() {
  const session = capture;
  if (!session) return;
  capture = null;
  clearInterval(session.timer);
  if (session.recorder?.state === "recording") session.recorder.stop();
  session.stream?.getTracks().forEach(track => track.stop());
}
async function startCapture() {
  formError("");
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    formError("이 브라우저에서는 마이크 녹음을 사용할 수 없어요. 음성 파일을 첨부해 주세요.");
    return;
  }
  const session = {chunks:[]};
  capture = session;
  lockRecording(true);
  $("#clock").textContent = "마이크 권한 대기 중";
  try {
    session.stream = await navigator.mediaDevices.getUserMedia({audio:true});
    if (capture !== session) {
      session.stream.getTracks().forEach(track => track.stop());
      return;
    }
    const recorder = new MediaRecorder(session.stream);
    session.recorder = recorder;
    recorder.ondataavailable = event => { if(event.data.size) session.chunks.push(event.data); };
    recorder.onstop = () => {
      session.stream.getTracks().forEach(track => track.stop());
      clearInterval(session.timer);
      if (capture !== session) return;
      capture = null;
      lockRecording(false);
      $("#stop").disabled = true;
      $("#clock").textContent = "녹음 완료";
      const blob = new Blob(session.chunks,{type:recorder.mimeType || "audio/webm"});
      if (blob.size) {
        $("#audio-file").value = "";
        setAudio(blob);
      } else formError("녹음된 소리가 없어요. 다시 녹음하거나 파일을 첨부해 주세요.");
    };
    recorder.onerror = () => {
      if (capture !== session) return;
      cancelCapture();
      lockRecording(false);
      $("#stop").disabled = true;
      $("#clock").textContent = "";
      formError("녹음 중 오류가 발생했어요. 다시 시도해 주세요.");
    };
    recorder.start();
    $("#stop").disabled = false;
    $("#clock").textContent = "녹음 중 0:00";
    const started = Date.now();
    session.timer = setInterval(() => {
      const seconds = Math.floor((Date.now()-started)/1000);
      $("#clock").textContent = "녹음 중 "+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
      if (seconds >= 180 && recorder.state === "recording") recorder.stop();
    },250);
  } catch {
    if (capture !== session) return;
    cancelCapture();
    lockRecording(false);
    $("#clock").textContent = "";
    formError("마이크를 열 수 없어요. 권한을 확인하거나 음성 파일을 첨부해 주세요.");
  }
}

document.addEventListener("change",event=>{
  if(event.target.matches("#bulk-form input[name=photos]")) $("#bulk-items").innerHTML=bulkRows(event.target.files);
  if(event.target.id==="book-month") {bookMonth=event.target.value;render();}
});
document.addEventListener("click",event=>{
  if(event.target.id==="print-book") window.print();
});
document.addEventListener("submit", async (event) => {
  const form = event.target;
  const formId = form.getAttribute("id");
  if (!["record-form","photo-form","family-form","bulk-form","edit-form","album-date-form"].includes(formId)) return;
  event.preventDefault();
  if (leaving || capture) return;
  const data = new FormData(form);
  const value = name => String(data.get(name) ?? "").trim();
  const title = value("title");
  const picture = data.get("picture");
  const button = form.querySelector("[type=submit]");
  leaving = true;
  button.disabled = true;
  formError("");
  try {
    if (!db) throw new Error("이 브라우저에서 저장 공간을 열 수 없어요.");
    if (!checkImage(picture)) throw new Error("15MB 이하의 사진 파일을 선택해 주세요.");
    if (formId === "family-form") {
      const name = String(data.get("name")).trim();
      if (!name) throw new Error("공간 이름을 입력해 주세요.");
      await storage("settings","put",{id:"space",name});
      spaceName = name;
      $("#space-name").textContent = name;
      toast("공간 이름을 저장했어요.");
      return;
    }
    if(formId==="album-date-form") {
      const date=value("albumDate");
      if(!date) throw Error("앨범 날짜를 선택해 주세요.");
      const entries=albumPhotos().filter(photo=>!photo.period||photo.period==="촬영일 미상").map(photo=>({...photo,period:dateLabel(date)+" · 앨범 날짜"}));
      await writePhotos(entries);
      const updated=new Map(entries.map(photo=>[photo.id,photo]));
      photos=photos.map(photo=>updated.get(photo.id) ?? photo);
      render();
      toast("사진 "+entries.length+"장의 앨범 날짜를 정리했어요.");
      return;
    }
    if(formId==="edit-form") {
      const id=value("recordId");
      const item=byId(id) ?? careRecords.find(record=>record.id===id);
      const date=value("date");
      if(!item||!title||!date) throw Error("제목과 기록 날짜를 입력해 주세요.");
      if(item.isCareRecord) {
        const {isCareRecord,...stored}=item;
        const updated={...stored,title,date,activity:value("note")};
        const period=day=>dateLabel(day)+" · 기록 날짜";
        const linkedPhotos=date===item.date?[]:albumPhotos().filter(photo=>
          photo.reportId===id&&(photo.period===item.date||photo.period===period(item.date))
        ).map(photo=>({...photo,period:period(date)}));
        await writeCareRecord(updated,linkedPhotos);
        const updatedPhotos=new Map(linkedPhotos.map(photo=>[photo.id,photo]));
        photos=photos.map(photo=>updatedPhotos.get(photo.id)??photo);
        careRecords=careRecords.map(record=>record.id===id?{...updated,isCareRecord:true}:record);
        location.assign(careHref(updated.id));
        return;
      }
      const updated={...item,title,date,note:value("note")};
      await storage("records","put",updated);
      records=records.map(record=>record.id===updated.id?updated:record);
      location.hash=newsHref(updated.id);
      toast("기록을 수정했어요.");
      return;
    }
    if(formId==="bulk-form") {
      await saveBulk(form.elements.photos.files,data);
      location.hash="#story";
      toast("사진을 앨범에 저장했어요.");
      return;
    }
    const note = value("note");
    if (formId === "photo-form") {
      if(!title) throw Error("사진 제목을 입력해 주세요.");
      const period = String(data.get("period")).trim();
      if (!period || !picture?.size) throw new Error("사진과 촬영 시기를 입력해 주세요.");
      const photo = {id:crypto.randomUUID(),title,period,note,question:String(data.get("question")).trim(),blob:picture};
      await storage("photos","add",photo);
      photos.push(photo);
      location.hash = link(photo.id);
      toast("사진을 저장했어요.");
      return;
    }
    if (value("writer")==="care") {
      const [author,date,startTime,endTime,next]=["author","date","start","end","next"].map(value);
      if(!author||!date) throw Error("작성자 이름과 함께한 날짜를 입력해 주세요.");
      if(Boolean(startTime)!==Boolean(endTime)||(startTime&&endTime<=startTime)) throw Error("시작 시간과 그보다 늦은 종료 시간을 입력해 주세요.");
      const pictures=data.getAll("pictures").filter(file=>file?.size);
      if(!note&&!pictures.length&&!next) throw Error("사진이나 짧은 이야기를 남겨 주세요.");
      if(pictures.length>5||pictures.some(file=>!checkImage(file))) throw Error("사진은 최대 5장, 장당 15MB까지 선택할 수 있어요.");
      const item={id:crypto.randomUUID(),date,author,source:"돌봄 담당자",title,startTime,endTime,activity:note,next,pictures,created:Date.now()};
      await storage("handovers","add",item);
      careRecords.unshift({...item,isCareRecord:true});
      location.hash="#records";
      toast("돌봄 기록을 저장했어요.");
      return;
    }
    const audio = draft.audio;
    const parentId = draft.parentId;
    if (!audio && !note && !picture?.size) throw new Error("음성, 이야기 또는 사진을 하나 이상 남겨 주세요.");
    const record = {id:crypto.randomUUID(),title:title||"함께한 순간",note,audio,parentId,picture:picture?.size?picture:null,date:String(data.get("date")),photoId:draft.photoId,created:Date.now()};
    await storage("records","add",record);
    records.unshift(record);
    location.hash = parentId ? newsHref(parentId) : record.photoId ? link(record.photoId) : "#records";
    toast(record.photoId?"기록을 저장하고 사진에 연결했어요.":"오늘 기록을 저장했어요.");
  } catch (error) {
    const message = error instanceof DOMException ? "브라우저에 저장할 수 없어요. 저장 공간을 확인해 주세요." : error.message;
    if ($("#form-error")) formError(message); else toast(message);
  } finally {
    leaving = false;
    button.disabled = false;
  }
});

function writeCareRecord(item,linkedPhotos) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["handovers","photos"],"readwrite");
    tx.objectStore("handovers").put(item);
    for(const photo of linkedPhotos) tx.objectStore("photos").put(photo);
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
  });
}
function updateReports(handovers) {
  const savedIds = new Set(handovers.map(item => item.id));
  careRecords=[...publishedCare.filter(item => !savedIds.has(item.id)), ...handovers].filter(item=>item.id!=="sample").map(item=>({...item,isCareRecord:true,source:item.source||"돌봄 담당자"}));
}
async function start() {
  try {
    db = await database();
    const [savedPhotos,savedRecords,settings,handovers] = await Promise.all(["photos","records","settings","handovers"].map(store => storage(store,"getAll")));
    updateReports(handovers);
    photos.push(...publishedAlbum, ...savedPhotos);
    records = savedRecords;
    spaceName = settings[0]?.name ?? spaceName;
  } catch {
    toast("이 브라우저에서 저장 공간을 열 수 없어요.");
  }
  window.addEventListener("hashchange",render);
  window.addEventListener("pageshow", async event => {
    if (!event.persisted || !db) return;
    try {
      const [storedPhotos,handovers] = await Promise.all([storage("photos","getAll"),storage("handovers","getAll")]);
      photos = [...demos,...publishedAlbum,...storedPhotos];
      updateReports(handovers);
      if (["","#home","#family","#story","#records"].includes(location.hash)) render();
    } catch {}
  });
  render();
}
if (/^#(cards|visits|people)(\/|$)/.test(location.hash)) {
  location.replace("care.html"+location.hash);
} else {
  start();
}
