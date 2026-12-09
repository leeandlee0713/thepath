import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const html=await readFile('index.html','utf8');
const source=(await readFile('src/app.js','utf8')).replace("import {backend} from './backend.js';","const backend=window.testBackend;");
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
function doc(id,status='published'){return {id,status,category:'politics',title:'공개 칼럼',summary:'함께 읽는 글',author:'관리자',authorBio:'소개',cover:{src:image,grayscale:true,posCard:'center',posWide:'center'},tags:['정치'],blocks:[{type:'p',text:'서버에 저장된 본문'}],createdAt:'2026-12-09T00:00:00Z',updatedAt:'2026-12-09T00:00:00Z',publishedAt:status==='published'?'2026-12-09T00:00:00Z':null,_version:1};}
const tick=()=>new Promise(r=>setTimeout(r,30));
async function setup({admin=false,rows=[],legacy=[],failure=false,loadFailure=false}={}){
 const dom=new JSDOM(html,{url:'https://example.github.io/thepath/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.Range.prototype.getBoundingClientRect=()=>({width:500});w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 if(legacy.length)w.localStorage.setItem('thepath_columns',JSON.stringify(legacy));
 const calls=[];w.testBackend={access:async()=>({user:admin?{id:'admin'}:null,isEditor:admin}),load:async()=>{if(loadFailure)throw Error('읽기 연결 실패');return structuredClone(rows);},save:async(c,v,d,dv)=>{calls.push({c:structuredClone(c),v,d,dv});if(failure)throw Error('서버 연결 실패');const saved={...structuredClone(c),_version:(v??0)+1,updatedAt:'2026-12-09T01:00:00Z'};rows=rows.filter(x=>x.id!==c.id&&x.id!==d);rows.push(saved);return saved;},remove:async(id,v)=>{calls.push({remove:id,v});rows=rows.filter(x=>x.id!==id);},onAuthChange:()=>{},logout:async()=>{}};
 w.eval(source);await tick();return {dom,w,calls,click(label){const b=[...w.document.querySelectorAll('button')].find(x=>x.textContent===label);assert.ok(b,`Missing ${label}`);b.click();},async route(hash){w.location.hash=hash;await tick();}};
}
test('a new visitor reads a server column through its shared link, without editor actions',async()=>{
 const c=doc('10000000-0000-4000-8000-000000000001'),a=await setup({rows:[c]});try{assert.match(a.w.document.body.textContent,/공개 칼럼/);assert.ok(![...a.w.document.querySelectorAll('a')].some(x=>x.textContent==='칼럼 쓰기'));await a.route('#/column/'+c.id);assert.match(a.w.document.body.textContent,/서버에 저장된 본문/);assert.ok(![...a.w.document.querySelectorAll('button')].some(x=>x.textContent==='삭제'));await a.route('#/write');assert.match(a.w.document.body.textContent,/관리자 로그인/);assert.equal(a.w.document.querySelector('.editor-form'),null);}finally{a.dom.window.close();}
});
test('failed server publishing keeps the editor and does not pretend the column is public',async()=>{
 const c=doc('10000000-0000-4000-8000-000000000002','draft'),a=await setup({admin:true,rows:[c],failure:true});try{await a.route('#/write/'+c.id);a.click('발행하기');await tick();assert.match(a.w.document.querySelector('#toast').textContent,/서버 연결 실패/);assert.match(a.w.location.hash,/#\/write\//);assert.ok(a.w.document.querySelector('.editor-form'));assert.equal(a.calls.length,1);assert.equal(a.calls[0].c.status,'published');assert.equal(a.calls[0].v,1);}finally{a.dom.window.close();}
});
test('publishing an edited revision atomically supplies source and draft versions',async()=>{
 const c=doc('10000000-0000-4000-8000-000000000003'),revision={...doc('10000000-0000-4000-8000-000000000004','draft'),sourceId:c.id,sourceVersion:1,_version:3};const a=await setup({admin:true,rows:[c,revision]});try{await a.route('#/write/'+c.id);a.click('발행하기');await tick();assert.equal(a.calls[0].c.id,c.id);assert.equal(a.calls[0].v,1);assert.equal(a.calls[0].d,revision.id);assert.equal(a.calls[0].dv,3);assert.equal(a.w.location.hash,'#/column/'+c.id);assert.match(a.w.document.body.textContent,/공유하기/);}finally{a.dom.window.close();}
});
test('legacy columns stay local until the editor explicitly imports them',async()=>{
 const legacy=doc('10000000-0000-4000-8000-000000000005'),a=await setup({admin:true,legacy:[legacy]});try{assert.equal(a.calls.length,0);assert.doesNotMatch(a.w.document.body.textContent,/공개 칼럼/);await a.route('#/drafts');a.click('이 브라우저의 기존 원고 가져오기');assert.match(a.w.document.querySelector('dialog').textContent,/모든 방문자에게 공개/);a.click('서버로 가져오기');await tick();assert.equal(a.calls.length,1);assert.equal(a.calls[0].c.id,legacy.id);assert.ok(a.w.localStorage.getItem('thepath_columns'));}finally{a.dom.window.close();}
});

test('retry clears a load error even when the recovered server has no columns',async()=>{
 const a=await setup({loadFailure:true});try{assert.match(a.w.document.body.textContent,/읽기 연결 실패/);a.w.testBackend.load=async()=>[];a.click('다시 불러오기');await tick();assert.doesNotMatch(a.w.document.body.textContent,/읽기 연결 실패/);assert.match(a.w.document.body.textContent,/아직 발행된 칼럼이 없습니다/);}finally{a.dom.window.close();}
});
