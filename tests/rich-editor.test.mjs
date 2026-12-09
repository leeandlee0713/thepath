import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {appendBody,readBody} from '../src/rich-editor.js';
const src='data:image/png;base64,AA==';
test('formatted text and cursor-position image survive serialization and reload',()=>{
 const dom=new JSDOM('<div id="body"></div>');const root=dom.window.document.querySelector('#body');
 root.innerHTML='<p><span style="font-family:Georgia;font-size:24px;color:#123456;font-weight:bold">앞 문장</span><img src="'+src+'"><span>뒤 문장</span></p>';
 const blocks=readBody(root);assert.deepEqual(blocks.map(b=>b.type),['p','image','p']);assert.equal(blocks[0].runs[0].bold,true);assert.equal(blocks[0].runs[0].font,'serif');assert.equal(blocks[0].runs[0].size,24);assert.equal(blocks[0].runs[0].color,'#123456');
 const reader=dom.window.document.createElement('div');appendBody(reader,blocks);assert.equal(reader.textContent,'앞 문장뒤 문장');assert.equal(reader.querySelector('img').getAttribute('src'),src);assert.equal(reader.querySelector('span').style.fontWeight,'700');dom.window.close();
});
test('renderer does not execute markup or accept remote images or arbitrary CSS',()=>{
 const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');appendBody(root,[{type:'p',runs:[{text:'<script>alert(1)</script>',font:'url(evil)',color:'red;display:none',size:900,bold:true}]},{type:'image',src:'https://example.invalid/track'}]);assert.equal(root.querySelector('script'),null);assert.equal(root.querySelector('img'),null);assert.equal(root.querySelector('span').style.fontSize,'48px');assert.equal(root.querySelector('span').style.color,'');dom.window.close();
});
