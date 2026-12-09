const FONTS={sans:'"Noto Sans KR", sans-serif',serif:'Georgia, "Noto Serif KR", serif',mono:'monospace'};
const imageOK=src=>typeof src==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(src);
function colorHex(color){if(/^#[0-9a-f]{6}$/i.test(color))return color.toLowerCase();const rgb=color.match(/\d+/g);return rgb?.length>=3?'#'+rgb.slice(0,3).map(v=>Math.min(255,+v).toString(16).padStart(2,'0')).join(''):'#171716';}
export function appendBody(root,blocks,grayscale=false){
 const doc=root.ownerDocument;
 for(const block of blocks||[]){
  if(block.type==='image'){if(!imageOK(block.src))continue;const img=doc.createElement('img');img.src=block.src;img.alt=block.caption||'본문 이미지';img.className='rich-image'+(grayscale?' mono':'');root.append(img);continue;}
  const p=doc.createElement(block.type==='h2'?'h2':block.type==='quote'?'blockquote':'p');
  if(Array.isArray(block.runs)){for(const run of block.runs){const span=doc.createElement('span');span.textContent=typeof run.text==='string'?run.text:'';span.style.fontFamily=FONTS[run.font]||FONTS.sans;if(Number.isFinite(run.size))span.style.fontSize=Math.max(12,Math.min(48,run.size))+'px';if(/^#[0-9a-f]{6}$/i.test(run.color||''))span.style.color=run.color;span.style.fontWeight=run.bold===true?'700':'400';p.append(span);}}
  else p.textContent=block.text||'';
  if(!p.childNodes.length)p.append(doc.createElement('br'));root.append(p);
 }
}
export function readBody(root){
 const out=[];let runs=[];const flush=()=>{if(runs.length){out.push({type:'p',text:runs.map(r=>r.text).join(''),runs});runs=[];}};
 function walk(node){
  if(node.nodeType===3){if(!node.textContent)return;const style=root.ownerDocument.defaultView.getComputedStyle(node.parentElement),family=style.fontFamily.toLowerCase();runs.push({text:node.textContent,font:family.includes('mono')?'mono':family.includes('georgia')||family.includes('noto serif')||family==='serif'?'serif':'sans',size:Math.max(12,Math.min(48,parseFloat(style.fontSize)||18)),color:colorHex(style.color),bold:style.fontWeight==='bold'||+style.fontWeight>=600});return;}
  if(node.nodeType!==1||node.hasAttribute('data-image-pending'))return;
  if(['SCRIPT','STYLE','IFRAME','OBJECT'].includes(node.tagName))return;
  if(node.tagName==='IMG'){flush();if(imageOK(node.getAttribute('src')))out.push({type:'image',src:node.getAttribute('src'),caption:node.alt==='본문 이미지'?'':node.alt||''});return;}
  if(node.tagName==='BR'){runs.push({text:'\n',font:'sans',size:18,color:'#171716',bold:false});return;}
  const paragraph=/^(P|DIV|H[1-6]|BLOCKQUOTE|LI)$/.test(node.tagName);if(paragraph)flush();node.childNodes.forEach(walk);if(paragraph)flush();
 }
 root.childNodes.forEach(walk);flush();return out;
}
export function createRichEditor({blocks,onChange,compress,onBusy,onError}){
 const wrap=document.createElement('div');wrap.className='document-editor';const toolbar=document.createElement('div');toolbar.className='document-toolbar';toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','본문 서식');
 const body=document.createElement('div');body.id='body-input';body.className='document-input';body.contentEditable='true';body.setAttribute('role','textbox');body.setAttribute('aria-label','본문 입력');body.setAttribute('aria-multiline','true');body.setAttribute('aria-describedby','body-input-error');body.dataset.placeholder='본문을 입력하세요. 이미지도 붙여넣을 수 있습니다.';
 appendBody(body,blocks);let saved=null;
 function remember(){const selection=window.getSelection();if(selection?.rangeCount&&body.contains(selection.anchorNode)&&body.contains(selection.focusNode)){saved=selection.getRangeAt(0).cloneRange();if(typeof document.queryCommandState==='function')bold.setAttribute('aria-pressed',String(document.queryCommandState('bold')));}}
 function restore(){body.focus();const selection=window.getSelection();if(!saved||!body.contains(saved.commonAncestorContainer)){saved=document.createRange();saved.selectNodeContents(body);saved.collapse(false);}selection.removeAllRanges();selection.addRange(saved);}
 const removeImage=document.createElement('button');removeImage.type='button';removeImage.textContent='X';removeImage.className='image-remove body-image-remove';removeImage.setAttribute('aria-label','본문 이미지 삭제');removeImage.hidden=true;
 let selectedImage=null;
 function hideImageTools(){selectedImage?.classList.remove('image-selected');selectedImage=null;removeImage.hidden=true;}
 function placeImageTools(){if(!selectedImage?.isConnected){hideImageTools();return;}const imageRect=selectedImage.getBoundingClientRect(),wrapRect=wrap.getBoundingClientRect();removeImage.style.left=Math.max(0,Math.min(wrapRect.width-38,imageRect.right-wrapRect.left-38))+'px';removeImage.style.top=Math.max(0,imageRect.top-wrapRect.top+4)+'px';}
 body.addEventListener('click',e=>{hideImageTools();if(e.target.tagName==='IMG'){selectedImage=e.target;selectedImage.classList.add('image-selected');removeImage.hidden=false;placeImageTools();}});
 removeImage.addEventListener('mousedown',e=>e.preventDefault());removeImage.addEventListener('click',()=>{if(!selectedImage?.isConnected)return;const range=document.createRange();range.setStartBefore(selectedImage);range.collapse(true);selectedImage.remove();hideImageTools();saved=range;restore();changed();});
 const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>{if(!wrap.isConnected){resize.disconnect();return;}if(selectedImage)placeImageTools();});resize?.observe(body);
 const changed=()=>{hideImageTools();onChange(readBody(body));remember();};
 body.addEventListener('input',changed);for(const event of ['keyup','mouseup','focusout'])body.addEventListener(event,remember);
 function command(name,value){restore();document.execCommand(name,false,value);changed();bold.setAttribute('aria-pressed',String(document.queryCommandState('bold')));}
 function selector(label,options,action){const box=document.createElement('label');box.textContent=label;const select=document.createElement('select');select.setAttribute('aria-label',label);for(const[value,text]of options){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}select.addEventListener('pointerdown',remember);select.addEventListener('change',()=>action(select.value));box.append(select);toolbar.append(box);return select;}
 selector('글꼴',[['sans','기본 고딕'],['serif','명조'],['mono','고정폭']],value=>command('fontName',FONTS[value]));
 const size=selector('텍스트 크기',[['2','13'],['3','16'],['4','18'],['5','24'],['6','32'],['7','48']],value=>command('fontSize',value));size.value='4';
 const colorLabel=document.createElement('label');colorLabel.textContent='텍스트 색깔';const color=document.createElement('input');color.type='color';color.value='#171716';color.setAttribute('aria-label','텍스트 색깔');color.addEventListener('pointerdown',remember);color.addEventListener('input',()=>command('foreColor',color.value));colorLabel.append(color);toolbar.append(colorLabel);
 const bold=document.createElement('button');bold.type='button';bold.textContent='B';bold.className='bold-toggle';bold.setAttribute('aria-label','굵게');bold.setAttribute('aria-pressed','false');bold.addEventListener('mousedown',e=>e.preventDefault());bold.addEventListener('click',()=>command('bold'));toolbar.append(bold);
 const attach=document.createElement('button');attach.type='button';attach.textContent='이미지 첨부';const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';input.multiple=true;input.hidden=true;input.setAttribute('aria-label','본문 이미지 첨부');attach.addEventListener('mousedown',e=>{e.preventDefault();remember();});attach.addEventListener('click',()=>input.click());input.addEventListener('change',()=>{insertImages([...input.files]);input.value='';});toolbar.append(attach,input);
 async function insertImages(files){
  restore();const marker=document.createElement('span');marker.dataset.imagePending='';marker.textContent='이미지 처리 중…';const range=window.getSelection().getRangeAt(0);range.collapse(false);range.insertNode(marker);onBusy(1);
  try{for(const file of files){const src=await compress(file);if(!body.isConnected)return;const img=document.createElement('img');img.src=src;img.alt='본문 이미지';img.className='rich-image';marker.before(img);}const cursor=document.createTextNode('');marker.replaceWith(cursor);saved=document.createRange();saved.setStartAfter(cursor);saved.collapse(true);restore();changed();}
  catch(e){marker.remove();if(body.isConnected){changed();onError(e.message);}}finally{onBusy(-1);}
 }
 body.addEventListener('paste',e=>{e.preventDefault();remember();const files=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));if(files.length){insertImages(files);return;}const text=e.clipboardData?.getData('text/plain')||'';if(text)command('insertText',text);else onError('이미지를 복사한 뒤 다시 붙여넣어 주세요.');});
 body.addEventListener('dragover',e=>{e.preventDefault();});body.addEventListener('drop',e=>{e.preventDefault();const files=[...(e.dataTransfer?.files||[])].filter(f=>f.type.startsWith('image/'));if(files.length){const range=document.caretRangeFromPoint?.(e.clientX,e.clientY);if(range&&body.contains(range.startContainer))saved=range;insertImages(files);}});
 wrap.append(toolbar,body,removeImage);return wrap;
}
