import {backend} from './backend.js';

'use strict';
const LEGACY_CATS={politics:['정치','POLITICS','권력과 제도, 그리고 그 사이의 사람들'],world:['국제','WORLD','국경 너머의 질서를 읽는 시선'],society:['사회','SOCIETY','우리가 함께 사는 방식에 대한 질문'],arts:['예술','ARTS','작품이 세상과 만나는 자리']};
const CATS={opinion:['오피니언','OPINION',''],essay:['에세이','ESSAY',''],society:['사회','SOCIETY',''],culture:['문화','CULTURE',''],perspectives:['관점','PERSPECTIVES',''],criticism:['비평','CRITICISM',''],dialogue:['대화','DIALOGUE','']};
const categoryName=k=>(CATS[k]||LEGACY_CATS[k]||['칼럼','COLUMN']);
const $=s=>document.querySelector(s), clone=o=>JSON.parse(JSON.stringify(o));
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const add=(n,...children)=>{children.flat().filter(Boolean).forEach(c=>n.append(c));return n;};
const link=(text,href,cls='')=>{const a=el('a',cls,text);a.href=href;return a;};
const button=(text,fn,cls='')=>{const b=el('button',cls,text);b.type='button';if(fn)b.addEventListener('click',fn);return b;};
const uid=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16);});
const now=()=>new Date().toISOString(), count=s=>Array.from(s||'').length;
const date=s=>{const d=new Date(s);return Number.isNaN(+d)?'':new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(d).replaceAll('-','.');};
const clock=()=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
const bodyCount=c=>c.blocks.reduce((n,b)=>n+count(b.text||''),0);
const minutes=c=>Math.max(1,Math.ceil(bodyCount(c)/500));
const validImage=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(s);
const safeImage=(src,cls,alt,pos='center')=>{const i=el('img',cls);if(validImage(src))i.src=src;i.alt=alt||'';i.style.objectPosition=['top','center','bottom'].includes(pos)?pos:'center';i.decoding='async';return i;};
let records=[],storageProblem='',editor=null,currentHash='',toastTimer,previewTimer,routeBusy=false;
let account={user:null,role:'visitor'},loading=true,refreshing=false,refreshSequence=0;
const isAdmin=()=>account.role==='admin';
const canWrite=()=>Boolean(account.user)&&['admin','columnist'].includes(account.role);
const canEdit=c=>canWrite()&&(isAdmin()||c.ownerId===account.user.id);
const roleLabel=role=>({admin:'관리자',columnist:'칼럼니스트',reader:'일반 회원',visitor:'방문자'}[role]||'일반 회원');

function readDB(){return records;}
function replaceRecord(c,removeId){records=records.filter(x=>x.id!==c.id&&x.id!==removeId);records.push(c);header();}
async function refreshRecords(render=true,force=false){if(refreshing&&!force)return;refreshing=true;const request=++refreshSequence,hadProblem=Boolean(storageProblem);try{const next=await backend.load();if(request!==refreshSequence)return;const changed=JSON.stringify(next.map(x=>[x.id,x._version]))!==JSON.stringify(records.map(x=>[x.id,x._version]));records=next;storageProblem='';loading=false;if(render&&(changed||hadProblem)&&!editor)await route(true);}catch(e){if(request!==refreshSequence)return;storageProblem=e.message;loading=false;if(render&&!editor)await route(true);}finally{if(request===refreshSequence)refreshing=false;}}
function requireWriter(){if(canWrite())return true;toast('관리자 또는 칼럼니스트 권한이 필요합니다.');return false;}
function setSaving(value){if(!editor)return;editor.saving=value;const form=$('.editor-form');if(form)form.inert=value;document.querySelectorAll('.editor-bottom button').forEach(b=>b.disabled=value);}
function downloadData(value,name){const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=link('',url);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function accountChanged(){try{const next=await backend.access();const identityChanged=next.user?.id!==account.user?.id,changed=identityChanged||next.role!==account.role;account=next;if(changed){if(identityChanged||!canWrite()){if(editor?.dirty)downloadData([cleanData(editor.data)],'THE-PATH-unsaved.json');editor=null;}records=[];await refreshRecords(false,true);await route(true);}}catch(e){storageProblem=e.message;header();}}
function loginPage(){
 const main=$('#main');
 add(main,el('div','section-kicker','YOUR ACCOUNT'),el('h1','page-title','로그인 · 회원가입'));
 if(account.user){
  add(main,el('p','page-lead',account.user.email||''),el('p','notice',roleLabel(account.role)+(canWrite()?' 계정으로 로그인했습니다.':'으로 로그인했습니다. 관리자가 칼럼니스트로 지정하면 글을 쓸 수 있습니다.')));
  const actions=el('div','row');if(canWrite())actions.append(link('칼럼 쓰기','#/write','btn primary'));if(isAdmin())actions.append(link('관리자 기능','#/admin','btn'));actions.append(button('로그아웃',logout));main.append(actions);return;
 }
 add(main,el('p','page-lead','계정을 만들고 THE PATH에 함께하세요. 글쓰기는 관리자와 지정된 칼럼니스트에게 열려 있습니다.'));
 const form=el('form','account-form'),email=el('input'),password=el('input'),name=el('input'),status=el('p','error');
 email.type='email';email.id='login-email';email.autocomplete='username';email.required=true;
 password.type='password';password.id='login-password';password.autocomplete='current-password';password.required=true;password.minLength=8;
 name.type='text';name.id='signup-name';name.autocomplete='name';name.maxLength=80;
 for(const [label,input]of[['이메일',email],['비밀번호 · 8자 이상',password],['이름 / 필명 · 가입 시 선택',name]]){const box=el('div','field'),l=el('label','',label);l.htmlFor=input.id;add(form,add(box,l,input));}
 const submit=button('로그인',null,'primary');submit.type='submit';
 const signup=button('회원가입',()=>authenticate(true));
 async function authenticate(register=false){
  status.textContent='';if(!form.reportValidity())return;submit.disabled=true;signup.disabled=true;
  try{if(register){const data=await backend.register(email.value.trim(),password.value,name.value.trim());status.className='notice';status.textContent=data.session?'가입이 완료되었습니다.':'이메일로 보낸 확인 링크를 누른 뒤 로그인해 주세요.';if(data.session)await accountChanged();}
   else{await backend.login(email.value.trim(),password.value);await accountChanged();location.hash='#/';}}
  catch(e){status.className='error';status.textContent=e.message;}
  finally{submit.disabled=false;signup.disabled=false;}
 }
 form.addEventListener('submit',e=>{e.preventDefault();authenticate();});
 add(form,status,add(el('div','row'),submit,signup),el('p','hint','가입자는 일반 회원으로 등록됩니다. 글쓰기 권한은 관리자가 별도로 설정합니다.'));main.append(form);
}
async function adminPage(){
 const main=$('#main');if(!isAdmin()){add(main,el('h1','page-title','관리자 전용 페이지'),el('p','page-lead','가입자 권한은 관리자만 설정할 수 있습니다.'),link('홈으로','#/','btn'));return;}
 add(main,el('div','section-kicker','ADMINISTRATION'),el('h1','page-title','관리자 기능'),el('p','page-lead','가입자를 칼럼니스트로 지정하거나 일반 회원으로 변경합니다. 칼럼니스트는 자신의 칼럼만 작성·발행·관리할 수 있습니다.'));
 const form=el('form','member-search'),input=el('input'),label=el('label','','가입자 이메일 검색');input.type='search';input.id='member-search';input.maxLength=100;input.placeholder='이메일로 검색';label.htmlFor=input.id;const submit=button('검색');submit.type='submit';add(form,label,input,submit);
 const status=el('p','member-status'),list=el('div','member-list'),pagination=el('div','row');status.setAttribute('role','status');add(main,form,status,list,pagination);
 let offset=0,request=0;
 async function loadMembers(){const ticket=++request;status.className='member-status';status.textContent='가입자를 불러오는 중입니다.';submit.disabled=true;
  try{const result=await backend.members(input.value.trim(),offset);if(!list.isConnected||ticket!==request)return;list.replaceChildren();pagination.replaceChildren();status.textContent=`가입자 ${result.total}명`;
   if(!result.members.length)list.append(el('p','notice','해당하는 가입자가 없습니다.'));
   for(const member of result.members){const row=el('article','member-row'),identity=el('div','member-identity'),controls=el('div','member-controls');add(identity,el('strong','',member.display_name||member.email),el('span','member-email',member.email),el('small','muted',member.confirmed?'이메일 인증 완료':'이메일 인증 대기'));
    if(member.role==='admin')controls.append(el('span','role-label','관리자'));
    else{const select=el('select');select.setAttribute('aria-label',member.email+' 계정 권한');for(const [value,text]of[['reader','일반 회원'],['columnist','칼럼니스트']]){const option=el('option','',text);option.value=value;select.append(option);}select.value=member.role;
     const save=button('권한 저장',async()=>{if(select.value===member.role){toast('현재 설정과 같습니다.');return;}const desired=select.value;if(!await confirmBox('계정 권한을 변경할까요?',`${member.email}\n${roleLabel(member.role)} → ${roleLabel(desired)}\n${desired==='columnist'?'자신의 글을 작성·발행·수정·삭제할 수 있습니다.':'글쓰기 권한이 해제됩니다. 기존 글은 보존됩니다.'}`,'변경'))return;save.disabled=true;select.disabled=true;try{await backend.setRole(member.id,desired);toast('계정 권한을 저장했습니다.');await loadMembers();}catch(e){status.className='error';status.textContent=e.message;save.disabled=false;select.disabled=false;}});add(controls,select,save);}
    add(row,identity,controls);list.append(row);
   }
   if(offset>0)pagination.append(button('← 이전',()=>{offset=Math.max(0,offset-50);loadMembers();}));if(offset+50<result.total)pagination.append(button('다음 →',()=>{offset+=50;loadMembers();}));
  }catch(e){if(ticket===request){status.className='error';status.textContent=e.message;}}finally{if(ticket===request)submit.disabled=false;}
 }
 form.addEventListener('submit',e=>{e.preventDefault();offset=0;loadMembers();});await loadMembers();
}
async function logout(){if(editor&&(editor.dirty||editor.processing||editor.saving)){toast('작성 중인 원고를 먼저 저장해 주세요.');return;}try{await backend.logout();account={user:null,role:'visitor'};editor=null;records=[];await refreshRecords(false,true);location.hash='#/';await route(true);}catch(e){toast(e.message);}}
function toast(text){clearTimeout(toastTimer);$('#toast').textContent=text;toastTimer=setTimeout(()=>$('#toast').textContent='',6000);}
function published(category){return records.filter(c=>c.status==='published'&&(!category||c.category===category)).sort((a,b)=>new Date(b.publishedAt)-new Date(a.publishedAt)||new Date(b.createdAt)-new Date(a.createdAt));}
function header(){
 const h=$('#header');h.replaceChildren();
 const top=el('div','edition-bar'),meta=el('p','edition-meta');
 const today=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'long',month:'long',day:'numeric',year:'numeric'}).format(new Date());
 add(meta,el('span','','AN INDEPENDENT PLATFORM FOR ESSAYS & OPINION'),el('span','edition-place','SEOUL · '+today.toUpperCase()));
 const nav=el('nav','utility-nav');nav.setAttribute('aria-label','주 메뉴');
 add(nav,link('ABOUT','#/about'),link('OUR WRITERS / 필진','#/authors'),link('ARCHIVE','#/archive'));
 if(canWrite())add(nav,link('칼럼 쓰기','#/write','write-link'),link('임시저장','#/drafts'));
 if(isAdmin())nav.append(link('관리자 기능','#/admin','admin-link'));
 add(nav,button('SEARCH',searchModal,'text-button'));
 if(account.user)add(nav,link(roleLabel(account.role),'#/login','account-link'),button('로그아웃',logout,'text-button'));else nav.append(link('로그인 / 가입','#/login'));
 add(top,meta,nav);
 const masthead=el('div','newspaper-masthead');add(masthead,link('THE PATH','#/','newspaper-title'),el('p','','생각의 궤적, 우리가 쓰는 길'),el('span','masthead-english','AN INDEPENDENT PLATFORM FOR ESSAYS & OPINION'));
 add(h,top,masthead,categoryBar(location.hash.match(/^#\/category\/([^?]+)/)?.[1]||''));
}
function footer(){
 const f=$('#footer');f.replaceChildren();add(f,add(el('div','footer-brand'),link('THE PATH','#/','logo'),el('p','','생각의 궤적, 우리가 쓰는 길')),add(el('div','footer-right'),add(el('nav','footer-links'),link('ABOUT','#/about'),link('OUR WRITERS','#/authors'),link('THE ARCHIVE','#/archive')),el('p','copyright','© '+new Date().getFullYear()+' THE PATH')));
}
function categoryBar(selected=''){
 const bar=el('nav','newspaper-categories');bar.setAttribute('aria-label','칼럼 카테고리');
 for(const [key,value]of Object.entries(CATS)){const a=link(value[1],'#/category/'+key);if(key===selected)a.setAttribute('aria-current','page');bar.append(a);}bar.append(link('THE ARCHIVE','#/archive'));return bar;
}
function empty(title,sub,cta,href){const box=el('section','empty-state');add(box,el('span','empty-mark','＋'),el('h2','',title),sub?el('p','',sub):null,cta?link(cta,href,'btn primary'):null);return box;}
function card(c,preview=false){
 const a=el('article','card'),meta=el('div','card-meta');add(meta,el('time','',date(c.publishedAt||c.updatedAt||now())),el('span','tag',categoryName(c.category)[0]));
 let img=validImage(c.cover.src)?safeImage(c.cover.src,'cover mono',c.cover.caption||c.title,c.cover.posCard):el('div','preview-placeholder','대표 이미지');
 if(preview)a.append(meta,img);else{const photo=link('','#/column/'+c.id,'card-image');photo.setAttribute('aria-label',c.title+' 읽기');img.loading='lazy';photo.append(img);add(a,meta,photo);}
 const title=el('h2');title.append(preview?el('span','',c.title||'제목을 입력해 주세요'):link(c.title,'#/column/'+c.id));
 add(a,title,el('p','summary',c.summary||(preview?'요약을 입력하면 이곳에 표시됩니다.':'')),el('div','card-byline','글 '+(c.author||'필자')+' · 읽는 시간 '+minutes(c)+'분'));return a;
}
function grid(list){const g=el('div','grid');list.forEach(c=>g.append(card(c)));return g;}
function sectionHead(title,right){return add(el('div','section-head'),el('h2','',title),right?el('span','',right):null);}
function writerSummary(){
 const map=new Map();for(const c of published()){if(!map.has(c.author))map.set(c.author,{name:c.author,bio:c.authorBio,n:0});map.get(c.author).n++;}return [...map.values()];
}
function editorialSidebar(){
 const aside=el('aside','editorial-sidebar');aside.setAttribute('aria-label','필진과 아카이브');
 const writers=el('section','sidebar-panel');add(writers,el('h2','','THE PATH WRITERS / 필진'));
 const list=writerSummary().slice(0,6);
 if(!list.length)writers.append(el('p','muted','아직 소개할 필진이 없습니다.'));
 else{const grid=el('div','writer-mini-grid');for(const w of list){const a=link('','#/search?author='+encodeURIComponent(w.name),'writer-mini');add(a,el('span','writer-initial',Array.from(w.name)[0]),add(el('span'),el('strong','',w.name),el('small','',w.bio||'칼럼니스트')));grid.append(a);}writers.append(grid);}
 aside.append(writers);
 if(canWrite()){const write=el('section','sidebar-panel write-panel');add(write,el('h2','','WRITE ON THE PATH'),link('칼럼 쓰기','#/write','btn primary'));aside.append(write);}
 const archiveBox=el('section','sidebar-panel');add(archiveBox,el('h2','','THE ARCHIVE / 아카이브'),el('p','archive-count',String(published().length).padStart(2,'0')),link('전체 칼럼 보기 →','#/archive','archive-link'));aside.append(archiveBox);
 return aside;
}
function home(category){
 const main=$('#main'),cat=CATS[category];
 if(cat)add(main,add(el('div','category-heading'),el('span','section-kicker','THE PATH / '+cat[1]),el('h1','page-title',cat[0])));
 if(loading){main.append(el('p','notice','칼럼을 불러오는 중입니다.'));return;}
 if(storageProblem){main.append(button('다시 불러오기',()=>refreshRecords()));return;}
 const columns=published(category),layout=el('div','editorial-layout'),lead=el('section','lead-column'),feed=el('section','column-feed');
 add(lead,el('h2','section-kicker',cat?cat[1]:'LEAD OPINION'));
 if(columns.length){const c=columns[0],title=el('h3','lead-title');title.append(link(c.title,'#/column/'+c.id));add(lead,title,el('p','lead-byline',c.author+' · '+minutes(c)+' MIN READ · '+date(c.publishedAt)));
  if(validImage(c.cover.src)){const photo=link('','#/column/'+c.id,'lead-image');photo.setAttribute('aria-label',c.title+' 읽기');photo.append(safeImage(c.cover.src,'mono',c.cover.caption||c.title,c.cover.posWide));lead.append(photo);}
  add(lead,el('p','lead-summary',c.summary),link('칼럼 읽기 →','#/column/'+c.id,'read-more'));
 }else{add(lead,el('h3','lead-title empty-title','아직 발행된 칼럼이 없습니다.'),el('p','empty-deck','새로운 글이 발행되면 이곳에서 만날 수 있습니다.'),add(el('div','unwritten-page'),el('span','page-mark','THE PATH'),el('span','','첫 번째 페이지를 기다립니다.')));}
 add(feed,el('h2','section-kicker','COLUMNS & ESSAYS'));
 if(columns.length>1){for(const c of columns.slice(1,7)){const item=el('article','feed-item'),title=el('h3');title.append(link(c.title,'#/column/'+c.id));add(item,title,el('p','feed-meta',c.author+' · '+categoryName(c.category)[1]+' · '+minutes(c)+' MIN READ'),el('p','',c.summary));feed.append(item);}}
 else add(feed,el('p','feed-empty',columns.length?'다음 칼럼을 기다립니다.':'아직 등록된 글이 없습니다.'),el('div','empty-rules'));
 add(layout,lead,feed,editorialSidebar());main.append(layout);
 if(columns.length>7)add(main,sectionHead('MORE COLUMNS'),grid(columns.slice(7)));
}
function archive(){
 const main=$('#main');add(main,el('div','section-kicker','THE ARCHIVE'),el('h1','page-title','아카이브'));
 const rows=published();if(!rows.length){main.append(empty('아직 발행된 칼럼이 없습니다.','발행된 글이 이곳에 쌓입니다.'));return;}add(main,el('p','page-lead',rows.length+'편의 칼럼'),grid(rows));
}
function article(c,preview=false){
 const art=el('article'),head=el('header','article-head reader-inner'),meta=el('div','article-meta');add(meta,el('span','tag',categoryName(c.category)[0]),el('span','','칼럼'),el('time','',date(c.publishedAt||c.updatedAt||now())));
 const ab=el('div','author-box'),ac=el('div','author-copy');add(ac,el('strong','',c.author||'필자 이름'),c.authorBio?el('p','',c.authorBio):null);add(ab,el('span','avatar',Array.from(c.author||'글')[0]),ac,el('span','read-time','읽는 시간 '+minutes(c)+'분'));
 add(head,meta,el('h1','article-title',c.title||(preview?'제목을 입력해 주세요':'')),el('p','article-summary',c.summary||(preview?'칼럼을 소개하는 짧은 요약입니다.':'')),ab);art.append(head);
 if(validImage(c.cover.src)){const fig=el('figure','wide-figure');add(fig,safeImage(c.cover.src,c.cover.grayscale?'mono':'',c.cover.caption||c.title,c.cover.posWide));const cap=[c.cover.caption,c.cover.credit&&'출처: '+c.cover.credit].filter(Boolean).join(' · ');if(cap)fig.append(el('figcaption','',cap));art.append(fig);}
 const body=el('div','article-body reader-inner');c.blocks.forEach(b=>{if(b.type==='image'){if(!validImage(b.src))return;const f=el('figure','body-figure');add(f,safeImage(b.src,c.cover.grayscale?'mono':'',b.caption||'본문 이미지'),b.caption?el('figcaption','',b.caption):null);body.append(f);}else if(['p','h2','quote'].includes(b.type)&&b.text?.trim())body.append(el(b.type==='quote'?'blockquote':b.type,'',b.text));});
 if(!body.childNodes.length&&preview)body.append(el('p','muted','본문을 작성하면 이곳에 표시됩니다.'));art.append(body);
 if(c.tags.length){const tags=el('div','tag-list reader-inner');c.tags.forEach(t=>tags.append(preview?el('span','tag','#'+t):link('#'+t,'#/search?q='+encodeURIComponent(t),'pill')));art.append(tags);}return art;
}
function reader(id){
 const c=records.find(c=>c.id===id&&c.status==='published');if(!c){notFound('칼럼을 찾을 수 없습니다.','주소를 확인해 주세요. 아직 공개하지 않았거나 삭제된 글일 수 있습니다.');return;}
 document.title=c.title+' — THE PATH';const bar=el('nav','reader-toolbar'),actions=el('div','row');add(actions,button('공유하기',()=>share(c)));if(canEdit(c))add(actions,link('수정','#/write/'+id,'btn'),button('삭제',()=>deleteColumn(c)));add(actions,link('✕ 닫기','#/','btn'));add(bar,link('← '+categoryName(c.category)[0]+' 칼럼 목록','#/category/'+c.category),actions);add($('#main'),bar,article(c));
 const list=published(),i=list.findIndex(x=>x.id===id),prev=list[i+1],next=list[i-1];if(prev||next){const nav=el('nav','prev-next reader-inner');for(const [x,label]of[[prev,'← 이전 글'],[next,'다음 글 →']]){if(x){const a=link('','#/column/'+x.id);add(a,el('small','',label),el('strong','',x.title));nav.append(a);}else nav.append(el('span'));}$('#main').append(nav);}
 const related=published(c.category).filter(x=>x.id!==id).slice(0,3);if(related.length)add($('#main'),add(el('section','related'),sectionHead('함께 읽으면 좋은 칼럼'),grid(related)));
}
async function share(c){const url=location.href.split('#')[0]+'#/column/'+c.id;try{await navigator.clipboard.writeText(url);toast('주소를 복사했습니다. 누구나 이 링크로 칼럼을 읽을 수 있습니다.');}catch(e){const {dialog,content}=modal('칼럼 주소');const input=el('input','search-input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','복사할 칼럼 주소');add(content,input,el('p','hint','주소를 선택해 복사해 주세요. 다른 기기에서도 같은 칼럼이 열립니다.'));dialog.showModal();input.select();}}
async function deleteColumn(c){if(!canEdit(c)){toast('이 글을 삭제할 권한이 없습니다.');return;}if(!await confirmBox('칼럼을 삭제할까요?','서버에서 이 글과 수정 중인 임시저장본을 삭제합니다. 모든 방문자에게 더 이상 보이지 않습니다.','삭제'))return;try{await backend.remove(c.id,c._version);records=records.filter(x=>x.id!==c.id&&x.sourceId!==c.id);toast('서버에서 칼럼을 삭제했습니다.');if(currentHash.startsWith('#/column/'))location.hash='#/';else await route(true);}catch(e){toast(e.message);}}
function notFound(title='페이지를 찾을 수 없습니다.',sub='주소를 확인하거나 홈으로 돌아가 주세요.'){add($('#main'),el('h1','page-title','THE PATH'),empty(title,sub,'홈으로','#/'));}
function drafts(){if(!requireWriter())return;add($('#main'),el('h1','page-title','이어 쓰는 생각'),el('p','page-lead','아직 발행하지 않은 글을 이어서 써 보세요.'));$('#main').append(button('서버 원고 JSON 백업',()=>downloadData(records,'THE-PATH-backup.json')));const list=records.filter(c=>c.status==='draft'&&canEdit(c)).sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt));if(!list.length){$('#main').append(empty('임시저장한 칼럼이 없습니다.','이미지 한 장에서 새로운 글을 시작해 보세요.','칼럼 쓰기','#/write'));return;}list.forEach(c=>{const row=el('article','draft-item'),copy=el('div');add(copy,el('h2','',c.title||'제목 없는 칼럼'),el('p','',categoryName(c.category)[0]+' · '+date(c.updatedAt)+' · '+(c.sourceId?'발행본 수정 중':'임시저장')));add(row,copy,add(el('div','row'),link('이어 쓰기','#/write/'+c.id,'btn'),button('삭제',()=>deleteColumn(c))));$('#main').append(row);});}
function authors(){add($('#main'),el('h1','page-title','서로 다른 시선'),el('p','page-lead','THE PATH의 길을 함께 만드는 필진입니다.'));const map=new Map();published().forEach(c=>{if(!map.has(c.author))map.set(c.author,{name:c.author,bio:c.authorBio,n:0});map.get(c.author).n++;});if(!map.size){$('#main').append(empty('아직 등록된 필진이 없습니다.','첫 칼럼을 발행하면 필자 정보가 이곳에 표시됩니다.',canWrite()?'첫 칼럼 쓰기':null,'#/write'));return;}const g=el('div','author-grid');map.forEach(a=>g.append(add(el('article','author-card'),el('div','avatar',Array.from(a.name)[0]),el('h2','',a.name),el('p','muted',a.bio),link('칼럼 '+a.n+'편 읽기','#/search?author='+encodeURIComponent(a.name),'btn'))));$('#main').append(g);}
function about(){
 const main=$('#main');add(main,el('div','section-kicker','ABOUT THE PATH'),el('h1','page-title','생각의 궤적, 우리가 쓰는 길'),add(el('div','about-copy'),el('p','','THE PATH는 에세이와 의견을 담는 독립적인 글쓰기 플랫폼입니다.'),el('p','','발행된 칼럼은 누구나 읽을 수 있습니다. 글은 관리자와 지정된 칼럼니스트가 작성합니다.')));
 if(canWrite())main.append(link('칼럼 쓰기','#/write','btn primary'));
}
function searchPage(params){const q=params.get('q')||'',author=params.get('author')||'';add($('#main'),el('h1','page-title',author?'필자의 칼럼':'칼럼 검색'),el('p','page-lead',author||'검색어: '+q),searchResults(q,author));}
function modal(title,cls=''){const dialog=el('dialog',cls),head=el('div','modal-head'),heading=el('h2','',title),id='modal-'+uid();heading.id=id;dialog.setAttribute('aria-labelledby',id);const close=button('닫기',()=>dialog.close());add(head,heading,close);const content=el('div');add(dialog,head,content);const previous=document.activeElement;dialog.addEventListener('close',()=>{dialog.remove();if(previous?.isConnected)previous.focus({preventScroll:true});});dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});document.body.append(dialog);return{dialog,content};}
function confirmBox(title,text,yes='계속'){return new Promise(resolve=>{const{dialog,content}=modal(title);let accepted=false;add(content,el('p','modal-text',text),add(el('div','modal-actions'),button('취소',()=>dialog.close()),button(yes,()=>{accepted=true;dialog.close();},'primary')));dialog.addEventListener('close',()=>resolve(accepted),{once:true});dialog.showModal();});}
function searchModal(){const{dialog,content}=modal('칼럼 검색');const label=el('label','field-label','검색어'),input=el('input','search-input');input.id='search-query';label.htmlFor=input.id;input.placeholder='제목, 필자, 해시태그';input.type='search';const results=el('div');function update(){results.replaceChildren(input.value.trim()?searchResults(input.value.trim()):el('p','hint','검색어를 입력해 주세요.'));}input.addEventListener('input',update);content.addEventListener('click',e=>{if(e.target.closest('a'))dialog.close();});add(content,label,input,results);update();dialog.showModal();input.focus();}
function fresh(category){return{id:uid(),status:'draft',category:CATS[category]?category:'opinion',title:'',summary:'',author:'',authorBio:'',tags:[],cover:{src:'',caption:'',credit:'',grayscale:true,posCard:'center',posWide:'center'},blocks:[],readMinutes:1,createdAt:now(),updatedAt:now(),publishedAt:null};}
function field(label,key,value,oninput,options={}){const box=el('div','field'),top=el('div','field-top'),l=el('label','',label),input=el(options.area?'textarea':'input');l.htmlFor=key;input.id=key;input.value=value||'';if(!options.area)input.type='text';if(options.max)input.maxLength=options.max;input.placeholder=options.placeholder||'';if(options.required)input.setAttribute('aria-required','true');const counter=options.max?el('span','counter',count(input.value)+' / '+options.max):null;add(top,l,counter);const error=el('p','error');error.id=key+'-error';input.setAttribute('aria-describedby',error.id);input.addEventListener('input',()=>{if(counter)counter.textContent=count(input.value)+' / '+options.max;input.removeAttribute('aria-invalid');error.textContent='';oninput(input.value);});add(box,top,input,error);return box;}
function showError(id,message){const target=document.getElementById(id),error=document.getElementById(id+'-error');if(error)error.textContent=message;if(target){target.setAttribute('aria-invalid','true');target.scrollIntoView({behavior:'smooth',block:'center'});target.focus({preventScroll:true});}toast(message);}
function touch(){if(!editor)return;editor.changeVersion++;editor.dirty=true;editor.data.readMinutes=minutes(editor.data);$('#save-status')?.replaceChildren(document.createTextNode('저장되지 않은 변경사항'));refreshProgress();clearTimeout(previewTimer);previewTimer=setTimeout(renderPreview,120);}
function refreshProgress(){if(!editor)return;const c=editor.data;if(c.blocks.some(b=>b.type==='p'&&b.text?.trim())){const e=$('#blocks-error');if(e)e.textContent='';$('#blocks')?.removeAttribute('aria-invalid');}[!!c.cover.src,!!(c.title.trim()&&c.summary.trim()&&c.author.trim()),c.blocks.some(b=>b.type==='p'&&b.text?.trim())].forEach((done,i)=>{const n=document.getElementById('step-'+i);if(n){n.classList.toggle('complete',done);n.setAttribute('aria-label',(i+1)+'단계 '+(done?'완료':'미완료'));}});const stats=$('#writing-stats');if(stats)stats.textContent='본문 '+bodyCount(c).toLocaleString('ko-KR')+'자 · 읽는 시간 '+minutes(c)+'분';}
function setLocked(){const locked=!editor.data.cover.src;$('#info-fields').disabled=locked;$('#body-fields').disabled=locked;$('#cover-details').hidden=locked;refreshProgress();}
function uploader(label,onfile,small=false){const id='upload-'+uid(),zone=el('label','dropzone'),input=el('input','file-input');zone.htmlFor=id;input.id=id;input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('aria-label',label);add(zone,input,el('span','upload-plus','＋'),el('strong','',label),el('small','','이미지를 끌어 놓거나 눌러서 선택하세요'),el('small','','JPG · PNG · WEBP / 최대 5MB'));
 input.addEventListener('change',()=>{if(input.files[0])onfile(input.files[0]);input.value='';});['dragenter','dragover'].forEach(t=>zone.addEventListener(t,e=>{e.preventDefault();zone.classList.add('dragging');}));['dragleave','drop'].forEach(t=>zone.addEventListener(t,e=>{e.preventDefault();zone.classList.remove('dragging');}));zone.addEventListener('drop',e=>{if(zone.closest('fieldset')?.disabled)return;if(e.dataTransfer.files[0])onfile(e.dataTransfer.files[0]);});return zone;}
async function compress(file){if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('JPG, PNG, WEBP 이미지만 올릴 수 있습니다.');if(file.size>5*1024*1024)throw Error('이미지는 최대 5MB까지 올릴 수 있습니다.');if(!file.size)throw Error('비어 있는 이미지 파일입니다.');const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('이미지를 읽을 수 없습니다. 다른 파일을 선택해 주세요.'));img.src=url;});const ratio=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));const ctx=canvas.getContext('2d');if(!ctx)throw Error('이 브라우저에서는 이미지를 처리할 수 없습니다.');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.85);}finally{URL.revokeObjectURL(url);}}
async function loadImage(file,block){const session=editor;if(!session)return;const ticket=uid();if(block)block._upload=ticket;else session.coverUpload=ticket;session.processing++;toast('이미지를 불러오는 중입니다.');try{const src=await compress(file);if(editor!==session|| (block?block._upload!==ticket:session.coverUpload!==ticket))return;if(block){if(!session.data.blocks.includes(block))return;block.src=src;delete block._upload;renderBlocks();}else{session.data.cover.src=src;renderCover();setLocked();}touch();toast('이미지를 올렸습니다.');}catch(e){if(editor===session)toast(e.message);}finally{session.processing--;}}
function replaceControl(onfile){const label=el('label','btn','이미지 교체'),input=el('input','file-input');input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('aria-label','이미지 교체');label.append(input);input.addEventListener('change',()=>{if(input.files[0])onfile(input.files[0]);input.value='';});return label;}
function renderCover(){const err=$('#cover-upload-error');if(err)err.textContent='';$('#cover-upload')?.removeAttribute('aria-invalid');const c=editor.data.cover,box=$('#cover-upload');box.replaceChildren();if(!c.src){box.append(uploader('칼럼의 출발점이 될 이미지를 올려 주세요',f=>loadImage(f)));return;}const image=safeImage(c.src,c.grayscale?'mono':'','대표 이미지 미리보기');add(box,image,add(el('div','cover-tools'),replaceControl(f=>loadImage(f)),button('삭제',async()=>{if(!await confirmBox('대표 이미지를 삭제할까요?','작성한 글은 유지되며, 이미지를 다시 올릴 때까지 입력 칸이 잠깁니다.','삭제'))return;editor.coverUpload=uid();editor.data.cover.src='';renderCover();setLocked();touch();})));
 const crops=el('div','crop-previews');[['posCard','카드용 · 1:1','1 / 1'],['posWide','본문용 · 21:9','21 / 9']].forEach(([key,label,ratio])=>{const part=el('div','crop-box'),img=safeImage(c.src,c.grayscale?'mono':'',label,c[key]);img.style.aspectRatio=ratio;const controls=el('div','position-buttons');controls.setAttribute('aria-label',label+' 크롭 위치');[['top','상'],['center','중'],['bottom','하']].forEach(([value,text])=>{const b=button(text,()=>{c[key]=value;renderCover();touch();},c[key]===value?'active':'');b.setAttribute('aria-label',label+' '+text);b.setAttribute('aria-pressed',String(c[key]===value));controls.append(b);});add(part,el('p','',label),img,controls);crops.append(part);});box.append(crops);}
function writePage(id,params){
 if(!requireWriter())return;
 let existing=id?records.find(c=>c.id===id):null;if(id&&existing&&!canEdit(existing)){notFound('이 글을 수정할 권한이 없습니다.');return;}if(id&&!existing){notFound('작성할 칼럼을 찾을 수 없습니다.');return;}
 if(existing?.status==='published'){const revision=records.find(c=>c.status==='draft'&&c.sourceId===id);if(revision)existing=revision;}
 const data=existing?clone(existing):fresh(params.get('category')),source=existing?.status==='published'?existing.id:existing?.sourceId||null;
 editor={data,dirty:false,processing:0,sourceId:source,draftId:existing?.status==='draft'?existing.id:null,baseTime:existing?.updatedAt||null,sourceTime:source?records.find(c=>c.id===source)?.updatedAt:null,sourceVersion:existing?.sourceVersion??(source?records.find(c=>c.id===source)?._version:null),baseVersion:existing?.status==='draft'?existing._version:null,changeVersion:0,saving:false,previewTab:'card'};
 const main=$('#main');main.className='editor-page';add(main,el('h1','page-title',source?'칼럼 수정':'한 장에서 시작하는 생각'),el('p','page-lead','이미지를 올리고, 당신의 시선을 문장으로 이어 보세요.'));
 if(source)main.append(add(el('div','notice'),el('p','','수정 중인 글은 별도 임시저장됩니다. 다시 발행하면 기존 칼럼에 반영됩니다.')));
 const progress=el('ol','progress');['이미지','정보','본문'].forEach((t,i)=>{const li=add(el('li'),el('span','step-dot'),el('span','',(i+1)+' '+t));li.id='step-'+i;progress.append(li);});main.append(progress);
 const layout=el('div','editor-layout'),form=el('form','editor-form');form.noValidate=true;form.addEventListener('submit',e=>e.preventDefault());const step1=el('fieldset','editor-section');add(step1,add(el('legend'),el('span','step-label','01 · 칼럼의 출발점'),'대표 이미지'));
 const upload=el('div','cover-editor');upload.id='cover-upload';upload.tabIndex=-1;const ce=el('p','error');ce.id='cover-upload-error';upload.setAttribute('aria-describedby',ce.id);const details=el('div');details.id='cover-details';const toggle=el('input');toggle.type='checkbox';toggle.checked=data.cover.grayscale;toggle.addEventListener('change',()=>{data.cover.grayscale=toggle.checked;renderCover();touch();});
 add(details,add(el('label','checkbox-label'),toggle,el('span','','흑백으로 표시')),el('p','hint','홈 카드 이미지는 매거진의 톤에 맞춰 항상 흑백으로 표시됩니다.'),field('이미지 캡션','cover-caption',data.cover.caption,v=>{data.cover.caption=v;touch();}),field('이미지 출처','cover-credit',data.cover.credit,v=>{data.cover.credit=v;touch();}));add(step1,upload,ce,details);
 const info=el('fieldset','editor-section');info.id='info-fields';add(info,add(el('legend'),el('span','step-label','02 · 글의 윤곽'),'칼럼 정보'));const cat=el('div','field'),catControls=el('div','editor-categories');catControls.id='category-input';catControls.setAttribute('role','group');catControls.setAttribute('aria-label','카테고리 필수');Object.entries(CATS).forEach(([key,val])=>{const b=button(val[0],()=>{data.category=key;catControls.querySelectorAll('button').forEach(x=>{x.classList.toggle('active',x.dataset.category===key);x.setAttribute('aria-pressed',String(x.dataset.category===key));});touch();},'pill'+(data.category===key?' active':''));b.dataset.category=key;b.setAttribute('aria-pressed',String(data.category===key));catControls.append(b);});add(cat,el('div','field-label','카테고리 · 필수'),catControls);info.append(cat);
 [['제목 · 필수','title',60,false,'칼럼의 제목을 입력해 주세요'],['요약 · 필수','summary',120,true,'이 글에서 전하고 싶은 핵심을 짧게 적어 주세요'],['필자 이름 · 필수','author',0,false,'이름 또는 필명'],['필자 소개 한 줄','authorBio',0,false,'필자를 소개하는 짧은 문장']].forEach(([label,key,max,area,placeholder])=>info.append(field(label,'input-'+key,data[key],v=>{data[key]=v;touch();},{max,area,placeholder,required:key!=='authorBio'})));
 const tagField=el('div','field'),tagLabel=el('label','','해시태그'),chips=el('div','tags-editor'),tagInput=el('input');chips.id='tag-chips';tagInput.id='tag-input';tagLabel.htmlFor=tagInput.id;tagInput.placeholder='쉼표나 엔터로 추가 · 최대 5개';tagInput.setAttribute('aria-describedby','tags-hint');tagInput.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();commitTags();}});tagInput.addEventListener('input',()=>{if(tagInput.value.includes(','))commitTags();else touch();});tagInput.addEventListener('blur',()=>commitTags());const th=el('p','hint','태그를 누르면 삭제합니다.');th.id='tags-hint';add(tagField,tagLabel,chips,tagInput,th);info.append(tagField);
 const body=el('fieldset','editor-section');body.id='body-fields';add(body,add(el('legend'),el('span','step-label','03 · 생각을 이어가는 문장'),'본문 작성'));const blocks=el('div');blocks.id='blocks';blocks.tabIndex=-1;blocks.setAttribute('aria-describedby','blocks-error');const be=el('p','error');be.id='blocks-error';const stats=el('div','writing-stats');stats.id='writing-stats';add(body,blocks,be,stats);add(form,step1,info,body,button('미리보기',previewModal,'mobile-preview'));
 const aside=el('aside','preview-aside');aside.setAttribute('aria-label','실시간 미리보기');aside.id='preview-aside';add(layout,form,aside);main.append(layout);
 const bottom=el('div','editor-bottom'),inside=el('div','editor-bottom-inner'),status=el('span','save-status',existing?'저장된 글을 불러왔습니다.':'첫 번째 문장을 기다립니다.');status.id='save-status';add(inside,status,add(el('div','row'),button('임시저장',()=>saveDraft()),button('원고 백업',()=>downloadData([cleanData(editor.data)],'THE-PATH-draft.json')),button('미리보기',previewModal),button('발행하기',publish,'primary')));add($('#bottom'),add(bottom,inside));renderCover();renderTags();renderBlocks();setLocked();renderPreview();
}
function renderTags(){const chips=$('#tag-chips');if(!chips)return;chips.replaceChildren();editor.data.tags.forEach((t,i)=>chips.append(button('#'+t+' ×',()=>{editor.data.tags.splice(i,1);renderTags();touch();})));}
function commitTags(){const input=$('#tag-input');if(!input||!editor||!input.value.trim())return;const values=input.value.split(/[,\n]+/).map(t=>t.trim().replace(/^#+/,'')).filter(Boolean);let added=false;for(const t of values){if(editor.data.tags.includes(t))continue;if(editor.data.tags.length>=5){toast('해시태그는 최대 5개까지 추가할 수 있습니다.');break;}editor.data.tags.push(t);added=true;}input.value='';renderTags();if(added)touch();}
function autosize(t){t.style.height='auto';t.style.height=Math.max(t.scrollHeight,60)+'px';}
function renderBlocks(){
 const root=$('#blocks');if(!root||!editor)return;root.replaceChildren();const blocks=editor.data.blocks,names={p:'문단',h2:'소제목',quote:'인용문',image:'이미지'};
 const insertion=index=>{const box=el('div','block-add'),opts=el('div','add-options');opts.hidden=true;const open=button('+ 블록 추가',()=>{opts.hidden=!opts.hidden;open.setAttribute('aria-expanded',String(!opts.hidden));});open.setAttribute('aria-expanded','false');Object.entries(names).forEach(([type,name])=>opts.append(button(name,()=>{blocks.splice(index,0,type==='image'?{type,src:'',caption:''}:{type,text:''});renderBlocks();touch();requestAnimationFrame(()=>{const b=root.querySelectorAll('.block')[index];b?.querySelector('textarea,input')?.focus();});})));return add(box,open,opts);};
 root.append(insertion(0));blocks.forEach((b,index)=>{const box=el('section','block'),tools=el('div','block-tools'),up=button('↑',()=>move(-1)),down=button('↓',()=>move(1));up.disabled=index===0;down.disabled=index===blocks.length-1;up.setAttribute('aria-label','블록 위로 이동');down.setAttribute('aria-label','블록 아래로 이동');function move(offset){[blocks[index],blocks[index+offset]]=[blocks[index+offset],blocks[index]];renderBlocks();touch();}
 add(tools,up,down,button('삭제',async()=>{if((b.text?.trim()||b.src)&&!await confirmBox('블록을 삭제할까요?','이 블록의 내용이 삭제됩니다.','삭제'))return;const i=blocks.indexOf(b);if(i<0)return;blocks.splice(i,1);renderBlocks();touch();}));add(box,add(el('div','block-toolbar'),el('span','block-name',names[b.type]),tools));
 if(b.type==='image'){if(b.src){add(box,safeImage(b.src,'block-image','본문 이미지 미리보기'),add(el('div','cover-tools'),replaceControl(f=>loadImage(f,b))));}else box.append(uploader('본문 이미지를 올려 주세요',f=>loadImage(f,b),true));box.append(field('이미지 캡션','block-caption-'+index,b.caption,v=>{b.caption=v;touch();}));}
 else{const t=el('textarea',b.type==='h2'?'heading-input':b.type==='quote'?'quote-input':'');t.value=b.text||'';t.setAttribute('aria-label',(index+1)+'번째 '+names[b.type]);t.placeholder=names[b.type]+'을 입력해 주세요';t.addEventListener('input',()=>{b.text=t.value;autosize(t);touch();});box.append(t);requestAnimationFrame(()=>{if(t.isConnected)autosize(t);});}add(root,box,insertion(index+1));});refreshProgress();
}
function previewPanel(target){if(!target||!editor)return;const tabs=el('div','preview-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','미리보기 형식');[['card','카드 미리보기'],['body','본문 미리보기']].forEach(([key,label])=>{const b=button(label,()=>{editor.previewTab=key;renderPreview();},editor.previewTab===key?'active':'');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(editor.previewTab===key));tabs.append(b);});const content=el('div','preview-content');content.setAttribute('role','tabpanel');if(!editor.data.cover.src)add(content,add(el('div','preview-empty'),el('p','','먼저 이미지를 올려 주세요.'),el('p','small','당신의 글이 놓일 자리를 미리 볼 수 있습니다.')));else add(content,editor.previewTab==='card'?card(editor.data,true):article(editor.data,true),el('p','preview-label','미리보기 · 아직 발행되지 않은 내용입니다.'));target.replaceChildren(tabs,content);}
function renderPreview(){if(!editor)return;previewPanel($('#preview-aside'));previewPanel($('#modal-preview'));}
function previewModal(){if(!editor)return;commitTags();const{dialog,content}=modal('미리보기','preview-dialog');content.id='modal-preview';previewPanel(content);dialog.showModal();}
function cleanData(c){const copy=clone(c);copy.blocks=copy.blocks.map(b=>b.type==='image'?{type:'image',src:b.src||'',caption:b.caption||''}:{type:b.type,text:b.text||''});copy.readMinutes=minutes(copy);return copy;}
function checkConflict(latest){if(!editor)return true;const id=editor.draftId||editor.sourceId,old=id?latest.find(c=>c.id===id):null;if(id&&(!old||old.updatedAt!==editor.baseTime)){toast('다른 탭에서 이 글이 변경되거나 삭제되었습니다. 현재 내용을 복사한 뒤 다시 열어 주세요.');return true;}return false;}
async function saveDraft(automatic=false){
 if(!editor||!requireWriter()||editor.saving)return false;if(editor.processing){if(!automatic)toast('이미지 처리가 끝난 뒤 저장해 주세요.');return false;}commitTags();if(automatic&&!editor.dirty)return true;const session=editor,epoch=session.changeVersion,c=cleanData(session.data);c.status='draft';c.publishedAt=null;if(session.sourceId){c.id=session.draftId||uid();c.sourceId=session.sourceId;c.sourceVersion=session.sourceVersion;}else delete c.sourceId;setSaving(true);
 try{const saved=await backend.save(c,session.baseVersion);replaceRecord(saved);if(editor!==session)return true;session.data.id=saved.id;session.data._version=saved._version;session.data.status='draft';session.data.updatedAt=saved.updatedAt;session.draftId=saved.id;session.baseVersion=saved._version;session.baseTime=saved.updatedAt;session.dirty=session.changeVersion!==epoch;$('#save-status').textContent='서버에 임시저장됨 · '+clock();if(!automatic)toast('서버에 임시저장했습니다.');if(!currentHash.startsWith('#/write/'+saved.id)){currentHash='#/write/'+saved.id;history.replaceState(null,'',currentHash);}return true;}catch(e){toast(e.message);return false;}finally{if(editor===session)setSaving(false);}
}
async function publish(){
 if(!editor||!requireWriter()||editor.saving)return;if(editor.processing){toast('이미지 처리가 끝난 뒤 발행해 주세요.');return;}commitTags();const c=editor.data;if(!validImage(c.cover.src)){showError('cover-upload','대표 이미지를 올려 주세요.');return;}
 for(const[k,label,max]of[['title','제목',60],['summary','요약',120],['author','필자 이름',0]]){if(!c[k].trim()||(max&&count(c[k])>max)){showError('input-'+k,label+(c[k].trim()?'은 최대 '+max+'자까지 입력할 수 있습니다.':'을 입력해 주세요.'));return;}}
 if(!c.blocks.some(b=>b.type==='p'&&b.text?.trim())){showError('blocks','본문에 문단을 하나 이상 작성해 주세요.');return;}if(c.blocks.some(b=>b.type==='image'&&!validImage(b.src))){showError('blocks','본문의 빈 이미지 블록에 이미지를 올리거나 해당 블록을 삭제해 주세요.');return;}
 const session=editor,out=cleanData(c);out.id=session.sourceId||c.id;out.status='published';out.title=out.title.trim();out.summary=out.summary.trim();out.author=out.author.trim();delete out.sourceId;setSaving(true);
 try{const saved=await backend.save(out,session.sourceId?session.sourceVersion:session.baseVersion,session.sourceId?session.draftId:null,session.sourceId?session.baseVersion:null);replaceRecord(saved,session.draftId);session.dirty=false;session.saving=false;editor=null;toast('서버에 발행했습니다. 모든 방문자가 읽을 수 있습니다.');location.hash='#/column/'+saved.id;}catch(e){toast(e.message);}finally{if(editor===session)setSaving(false);}
}
async function route(force=false){
 const hash=location.hash.startsWith('#/')?location.hash:'#/';if(hash===currentHash&&!force)return;if(routeBusy)return;if(editor?.saving){history.replaceState(null,'',currentHash);toast('서버 저장이 끝날 때까지 잠시 기다려 주세요.');return;}
 if(editor&&(editor.dirty||editor.processing||editor.saving)){const wanted=hash;history.replaceState(null,'',currentHash);routeBusy=true;const ok=await confirmBox('작성 중인 내용이 있습니다','저장하지 않은 변경사항은 사라집니다. 페이지를 벗어날까요?','나가기');routeBusy=false;if(ok){editor=null;location.hash=wanted;}return;}
 clearTimeout(previewTimer);editor=null;currentHash=hash;records=readDB()||records;header();$('#main').replaceChildren();$('#main').className='';$('#bottom').replaceChildren();document.title='THE PATH — 생각의 길을 내는 칼럼 매거진';const[path,query='']=hash.slice(1).split('?'),parts=path.split('/').filter(Boolean),params=new URLSearchParams(query);
 if(storageProblem)$('#main').append(add(el('div','notice'),el('p','',storageProblem)));
 if((parts[0]==='write'||parts[0]==='drafts')&&!canWrite())loginPage();else if(parts[0]==='login')loginPage();else if(parts[0]==='admin')adminPage();else if(parts[0]==='archive')archive();else if(!parts.length)home();else if(parts[0]==='category'&&CATS[parts[1]])home(parts[1]);else if(parts[0]==='column'&&parts[1])reader(parts[1]);else if(parts[0]==='write')writePage(parts[1],params);else if(parts[0]==='drafts')drafts();else if(parts[0]==='authors')authors();else if(parts[0]==='about')about();else if(parts[0]==='search')searchPage(params);else notFound();requestAnimationFrame(fitTitles);window.scrollTo({top:0,behavior:'instant'});requestAnimationFrame(fitTitles);
}
document.addEventListener('click',e=>{const a=e.target.closest('a');if(!a)return;if(a.getAttribute('href')==='#main'){e.preventDefault();$('#main').focus();return;}if(a.getAttribute('href')?.startsWith('#/'))document.querySelectorAll('dialog[open]').forEach(d=>d.close());});
window.addEventListener('hashchange',()=>route());window.addEventListener('beforeunload',e=>{if(editor&&(editor.dirty||editor.processing||editor.saving)){e.preventDefault();e.returnValue='작성 중인 내용이 있습니다';}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshRecords();});
document.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});document.addEventListener('drop',e=>{if(e.dataTransfer?.files.length)e.preventDefault();});
setInterval(async()=>{await accountChanged();if(editor?.dirty&&!editor.processing&&!editor.saving&&!routeBusy)saveDraft(true);else if(!editor)refreshRecords();},30000);
function fitTitles(){document.querySelectorAll('.display').forEach(title=>{title.style.transform='none';const range=document.createRange();range.selectNodeContents(title);const width=range.getBoundingClientRect().width;title.style.transformOrigin='left center';title.style.transform='scaleX('+Math.min(1,title.clientWidth/(width||1))+')';});}
window.addEventListener('resize',fitTitles);document.fonts?.ready.then(fitTitles);
footer();header();route();
async function start(){try{account=await backend.access();await refreshRecords(false);await route(true);backend.onAuthChange(accountChanged);}catch(e){loading=false;storageProblem=e.message;await route(true);}}
start();
