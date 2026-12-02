/* PDF para Markdown. Texto/geometria: PDF.js; OCR opcional: Tesseract local.
   A formatação é heurística, sem IA externa. O PDF original não é alterado. */
'use strict';
let mdFile=null,mdDoc=null,mdBusy=false,mdLoading=false,mdRun=0,mdWorker=null,mdRenderTask=null,mdLastGenerated='',mdPreviewTimer=null,mdLastReport=null,mdAbortController=null,mdOcrProgress=null;
const MD_PREVIEW_LIMIT=180000;
const mdParser=window.markdownit({html:false,linkify:false,typographer:false,breaks:false});
// Nenhuma imagem/HTML do Markdown é carregada ou executada na prévia.
mdParser.renderer.rules.image=(tokens,index)=>'<span class="md-image-placeholder">'+mdParser.utils.escapeHtml('[Imagem: '+(tokens[index].content||'sem descrição')+']')+'</span>';
const mdOriginalLink=mdParser.renderer.rules.link_open||((tokens,index,options,env,self)=>self.renderToken(tokens,index,options));
mdParser.renderer.rules.link_open=(tokens,index,options,env,self)=>{tokens[index].attrSet('target','_blank');tokens[index].attrSet('rel','noopener noreferrer');tokens[index].attrSet('referrerpolicy','no-referrer');return mdOriginalLink(tokens,index,options,env,self);};
setupDrop($('#md-drop'),files=>mdLoad(files[0]),false);
$('#md-source').addEventListener('input',()=>{clearTimeout(mdPreviewTimer);mdPreviewTimer=setTimeout(mdUpdatePreview,220);mdUpdateControls();});

function mdClean(text){
  return String(text??'').normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/[\u00a0\u2007\u202f]/g,' ').replace(/[ﬀﬁﬂﬃﬄﬅﬆ]/g,c=>({'ﬀ':'ff','ﬁ':'fi','ﬂ':'fl','ﬃ':'ffi','ﬄ':'ffl','ﬅ':'st','ﬆ':'st'}[c]));
}
function mdEscape(text){
  return mdClean(text).replace(/([\\`*_[\]<>|~])/g,'\\$1').replace(/^(\s*)(#{1,6}|[-+])(?=\s)/,'$1\\$2').replace(/^(\s*\d+)\.(?=\s)/,'$1\\.');
}
function mdOptions(){return{mode:$('#md-mode').value,language:$('#md-language').value,layout:$('#md-layout').value,headings:$('#md-headings').checked,lists:$('#md-lists').checked,tables:$('#md-tables').checked,separators:$('#md-separators').checked};}
function mdStatus(text,error=false){$('#md-status').textContent=text;$('#md-status').classList.toggle('error',error);}
function mdProgress(value,text){$('#md-progress').value=Math.max(0,Math.min(1,value));if(text)mdStatus(text);}
function mdAssertRun(run){if(run!==mdRun){const error=new Error('Conversão cancelada.');error.name='AbortError';throw error;}}
function mdAwait(promise,run){
  mdAssertRun(run);const signal=mdAbortController?.signal;
  if(!signal)return promise;
  return new Promise((resolve,reject)=>{
    const abort=()=>{const error=new Error('Conversão cancelada.');error.name='AbortError';reject(error);};
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted){abort();return;}
    Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
  });
}

function mdUpdateControls(){
  const locked=mdBusy||mdLoading,hasText=!!$('#md-source').value.trim();
  $('#md-convert').disabled=locked||!mdFile;$('#md-reset').disabled=locked;
  $('#md-cancel').hidden=!mdBusy;$('#md-cancel').disabled=false;
  document.querySelectorAll('#md-settings input,#md-settings select').forEach(el=>el.disabled=locked);
  $('#md-language').disabled=locked||$('#md-mode').value==='text';
  $('#md-source').readOnly=locked;$('#md-download').disabled=locked||!hasText;$('#md-copy').disabled=locked||!hasText;
  const length=$('#md-source').value.length;
  $('#md-stats').textContent=(mdLastReport?mdLastReport.pages+' página(s) · '+mdLastReport.ocrPages+' com OCR · ':'')+length.toLocaleString('pt-BR')+' caracteres';
  $('#md-edit-note').textContent=hasText&&$('#md-source').value!==mdLastGenerated?'Texto editado: o download e a cópia usarão suas alterações.':'Revise o resultado antes de usar. Você pode editar o Markdown abaixo.';
}
function mdOptionsChanged(){mdUpdateControls();if(mdFile&&!mdBusy)mdStatus('Opções atualizadas. Clique em Converter para Markdown.');}
function mdUpdatePreview(){
  const text=$('#md-source').value,limited=text.length>MD_PREVIEW_LIMIT;
  let visible=limited?text.slice(0,MD_PREVIEW_LIMIT):text;
  if(limited){const cut=visible.lastIndexOf('\n');if(cut>MD_PREVIEW_LIMIT*.8)visible=visible.slice(0,cut);}
  // Comentários de paginação gerados pelo conversor não são conteúdo visível.
  visible=visible.replace(/^<!-- Página \d+(?: · sem texto identificado)? -->[ \t]*$/gm,'');
  $('#md-preview').innerHTML=visible.trim()?mdParser.render(visible):'<p class="md-preview-empty">A prévia aparecerá aqui depois da conversão.</p>';
  $('#md-preview-note').textContent=limited?'Prévia limitada aos primeiros '+MD_PREVIEW_LIMIT.toLocaleString('pt-BR')+' caracteres. O editor, a cópia e o download contêm o texto completo.':'Prévia segura: HTML não é executado e imagens externas não são carregadas.';
  mdUpdateControls();
}
async function mdLoad(file){
  if(!file)return false;if(mdBusy||mdLoading){toast('Aguarde ou cancele a conversão atual antes de trocar o PDF.',true);return false;}
  if(mdFile&&$('#md-source').value!==mdLastGenerated&&$('#md-source').value.trim()&&!confirm('Abrir outro PDF descartará as edições atuais. Continuar?'))return false;
  mdLoading=true;mdUpdateControls();overlay(true,'Abrindo PDF para Markdown…','O arquivo continua somente no seu navegador.');let doc,loadingTask,committed=false;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());loadingTask=pdfjsLib.getDocument({data:bytes.slice(0)});doc=await loadingTask.promise;
    if(!doc.numPages)throw new Error('O documento não contém páginas.');
    if(mdDoc)await mdDoc.destroy();mdDoc=doc;doc=null;mdFile={name:file.name,bytes,pages:mdDoc.numPages};
    committed=true;mdLastGenerated='';mdLastReport=null;$('#md-source').value='';$('#md-results').hidden=true;
    $('#md-file-name').textContent=file.name;$('#md-file-meta').textContent=mdDoc.numPages+' página(s) · '+fmtSize(bytes.length)+' · processamento local';
    $('#md-drop').style.display='none';$('#md-ws').classList.add('on');$('#md-progress').value=0;mdUpdatePreview();mdStatus('PDF aberto. Confira as opções e clique em Converter para Markdown.');return true;
  }catch(error){console.warn('Abrir PDF para Markdown:',error);toast('Não foi possível abrir o PDF. Verifique se está protegido por senha ou corrompido.',true);return false;}
  finally{if(doc)await doc.destroy();else if(!committed&&loadingTask){try{await loadingTask.destroy();}catch(_){}}mdLoading=false;overlay(false);mdUpdateControls();}
}
function mdWeightedMedian(entries){
  if(!entries.length)return 11;const sorted=entries.slice().sort((a,b)=>a.value-b.value),total=sorted.reduce((sum,e)=>sum+e.weight,0);let weight=0;
  for(const e of sorted){weight+=e.weight;if(weight>=total/2)return e.value;}return sorted.at(-1).value;
}
function mdJoinRuns(runs){
  let text='',previous=null;
  for(const run of runs){
    const value=run.text.replace(/[\t\r\n]+/g,' ');if(!value.trim())continue;
    const gap=previous?run.x-(previous.x+previous.width):0;
    const space=previous&&(gap>Math.max(.8,Math.min(run.size,previous.size)*.13)||/\s$/.test(previous.text)||/^\s/.test(value));
    if(space&&text&&!/\s$/.test(text)&&!/^\s/.test(value)&&!/[\-\u00ad]$/.test(text))text+=' ';
    text+=value;previous=run;
  }
  return text.replace(/\u00ad/g,'').replace(/[ \t]+/g,' ').trim();
}
function mdMakeLine(runs,y){
  runs=runs.slice().sort((a,b)=>a.x-b.x);const size=mdWeightedMedian(runs.map(r=>({value:r.size,weight:Math.max(1,r.text.trim().length)})));
  const cells=[];let group=[];
  for(const run of runs){
    const last=group.at(-1),gap=last?run.x-last.x-last.width:0;
    if(last&&gap>Math.max(14,size*2.1)){cells.push({x:group[0].x,end:Math.max(...group.map(r=>r.x+r.width)),text:mdJoinRuns(group),runs:group});group=[];}
    group.push(run);
  }
  if(group.length)cells.push({x:group[0].x,end:Math.max(...group.map(r=>r.x+r.width)),text:mdJoinRuns(group),runs:group});
  return{runs,y,size,x:runs[0]?.x||0,end:Math.max(0,...runs.map(r=>r.x+r.width)),text:mdJoinRuns(runs),cells,column:0};
}
function mdGroupRuns(runs){
  const lines=[];
  for(const run of runs.slice().sort((a,b)=>a.y-b.y||a.x-b.x)){
    let match=null;
    for(let i=lines.length-1;i>=0&&i>=lines.length-5;i--){const line=lines[i];if(Math.abs(line.y-run.y)<=Math.max(2,Math.min(line.size,run.size)*.28)){match=line;break;}}
    if(match){match.runs.push(run);match.size=Math.max(match.size,run.size);}else lines.push({runs:[run],y:run.y,size:run.size});
  }
  return lines.map(line=>mdMakeLine(line.runs,line.y)).filter(line=>line.text).sort((a,b)=>a.y-b.y||a.x-b.x);
}
function mdTextLines(content,page){
  const items=content.items.filter(item=>typeof item.str==='string'&&mdClean(item.str).trim());
  const orientations=new Map();for(const item of items){const angle=((Math.round(Math.atan2(item.transform[1],item.transform[0])*180/Math.PI/90)*90)%360+360)%360;orientations.set(angle,(orientations.get(angle)||0)+item.str.length);}
  const angle=[...orientations].sort((a,b)=>b[1]-a[1])[0]?.[0]||0;
  // A orientação dominante do texto, não apenas /Rotate, determina a leitura.
  const viewport=page.getViewport({scale:1,rotation:angle});
  const runs=items.map(item=>{const transform=pdfjsLib.Util.transform(viewport.transform,item.transform);return{text:mdClean(item.str),x:transform[4],y:transform[5],width:Math.abs(item.width)||item.str.length*6,size:Math.max(1,Math.hypot(transform[2],transform[3])||item.height||11)};});
  return{lines:mdGroupRuns(runs),width:viewport.width,height:viewport.height,method:'text'};
}
function mdHasReadableText(lines){
  const text=lines.map(l=>l.text).join('').replace(/\s/g,'');if(!text)return false;
  const bad=(text.match(/[\ue000-\uf8ff\ufffd]/g)||[]).length;
  return bad/text.length<.25&&/[\p{L}\p{N}]/u.test(text);
}
async function mdGetWorker(run,language,pageNumber,total){
  if(mdWorker)return mdWorker;
  const worker=await Tesseract.createWorker(language,1,{workerPath:'vendor/tesseract/worker.min.js',corePath:'vendor/tesseract/tesseract-core-simd.wasm.js',langPath:'vendor/tesseract/',gzip:false,logger:message=>{if(run!==mdRun)return;if(message.status==='recognizing text'&&mdOcrProgress){const current=mdOcrProgress;mdProgress((current.pageNumber-1+.25+(message.progress||0)*.65)/current.total*.88,'Página '+current.pageNumber+' de '+current.total+' · OCR local '+Math.round((message.progress||0)*100)+'%');}}});
  if(run!==mdRun){await worker.terminate();mdAssertRun(run);}mdWorker=worker;return worker;
}
async function mdOcrPage(page,run,options,pageNumber,total){
  const base=page.getViewport({scale:1}),scale=Math.min(2.5,2600/Math.max(base.width,base.height),Math.sqrt(5800000/(base.width*base.height))),vp=page.getViewport({scale}),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(vp.width));canvas.height=Math.max(1,Math.ceil(vp.height));
  try{
    const context=canvas.getContext('2d',{willReadFrequently:true});mdRenderTask=page.render({canvasContext:context,viewport:vp,background:'#ffffff'});await mdAwait(mdRenderTask.promise,run);mdRenderTask=null;mdAssertRun(run);
    const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;let ink=0;
    for(let i=0;i<pixels.length;i+=64)if(pixels[i]<226||pixels[i+1]<226||pixels[i+2]<226)ink++;
    if(ink<3)return{lines:[],width:base.width,height:base.height,method:'blank',confidence:null};
    mdOcrProgress={pageNumber,total};mdStatus('Página '+pageNumber+' de '+total+' · preparando OCR local…');
    const worker=await mdAwait(mdGetWorker(run,options.language,pageNumber,total),run);mdAssertRun(run);
    const {data}=await mdAwait(worker.recognize(canvas),run);mdAssertRun(run);const runs=[];
    for(const line of data.lines||[]){
      const words=line.words?.length?line.words:[line];
      for(const word of words){const box=word.bbox;if(!box||!mdClean(word.text).trim())continue;runs.push({text:mdClean(word.text),x:box.x0/scale,y:box.y1/scale,width:(box.x1-box.x0)/scale,size:Math.max(1,(box.y1-box.y0)/scale)});}
    }
    const lines=runs.length?mdGroupRuns(runs):String(data.text||'').split('\n').filter(t=>t.trim()).map((text,index)=>mdMakeLine([{text:mdClean(text),x:24,y:(index+1)*15,width:Math.min(base.width-48,text.length*6),size:11}],(index+1)*15));
    return{lines,width:base.width,height:base.height,method:'ocr',confidence:data.confidence};
  }finally{canvas.width=1;canvas.height=1;mdRenderTask=null;}
}
function mdReadingOrder(page,layout){
  const lines=page.lines,mid=page.width/2;
  const parallel=lines.filter(line=>line.cells.length===2&&line.cells[0].end<mid-8&&line.cells[1].x>mid+8&&line.cells[0].text.length>=20&&line.cells[1].text.length>=20);
  const columns=layout==='two'||layout==='auto'&&(parallel.length>=4&&parallel.length>=lines.length*.28);
  if(!columns||layout==='single')return lines;
  const result=[];let left=[],right=[];
  const flush=()=>{result.push(...left.sort((a,b)=>a.y-b.y),...right.sort((a,b)=>a.y-b.y));left=[];right=[];};
  for(const line of lines){
    const spanning=line.cells.some(cell=>cell.x<mid&&cell.end>mid);
    if(spanning){flush();result.push({...line,column:0});continue;}
    const a=line.runs.filter(run=>run.x+run.width/2<mid),b=line.runs.filter(run=>run.x+run.width/2>=mid);
    if(a.length)left.push({...mdMakeLine(a,line.y),column:1});if(b.length)right.push({...mdMakeLine(b,line.y),column:2});
  }
  flush();return result;
}
function mdTableAt(lines,index,bodySize){
  const first=lines[index],n=first.cells.length;if(n<2||n>8)return null;const rows=[first];
  for(let j=index+1;j<lines.length;j++){
    const line=lines[j],previous=rows.at(-1);
    if(line.column!==first.column||line.cells.length!==n||line.y<=previous.y||line.y-previous.y>Math.max(bodySize*2.5,first.size*2.2))break;
    if(!line.cells.every((cell,k)=>Math.min(Math.abs(cell.x-first.cells[k].x),Math.abs(cell.end-first.cells[k].end))<=Math.max(12,bodySize*1.3)))break;
    rows.push(line);
  }
  const prose=rows.filter(line=>line.cells.filter(cell=>cell.text.length>48).length>=2).length;
  const headerWords=(first.text.toLowerCase().match(/\b(c[oó]digo|descri[cç][aã]o|produto|item|quantidade|qtd|qtde|valor|total|data|nome|pre[cç]o|description|quantity|price|amount|name)\b/g)||[]).length;
  if(rows.length<3&&!(rows.length>=2&&headerWords>=2)||prose>=rows.length*.5)return null;
  const header=headerWords>=1||first.size>bodySize*1.15;
  const escapeCell=text=>mdEscape(text).replace(/\n/g,' ');
  const labels=header?first.cells.map(c=>escapeCell(c.text)):Array.from({length:n},(_,k)=>'Coluna '+(k+1));
  const data=header?rows.slice(1):rows;
  return{count:rows.length,text:'| '+labels.join(' | ')+' |\n| '+labels.map(()=>'---').join(' | ')+' |\n'+data.map(line=>'| '+line.cells.map(c=>escapeCell(c.text)).join(' | ')+' |').join('\n')};
}
function mdListInfo(line){
  let match=line.text.match(/^\s*([☐□☑☒✓✔])\s*(.+)$/u);if(match)return{prefix:/[☐□]/u.test(match[1])?'- [ ] ':'- [x] ',body:match[2]};
  match=line.text.match(/^\s*(?:[•●○▪◦·‣⁃\-–—*])\s+(.+)$/u);if(match)return{prefix:'- ',body:match[1]};
  match=line.text.match(/^\s*(\d{1,4})[.)]\s+(.+)$/);if(match)return{prefix:match[1]+'. ',body:match[2]};return null;
}
function mdJoinText(before,after){return before+(/[\-\u00ad]$/.test(before)&&/^[\p{L}]/u.test(after)?'':' ')+after;}
function mdPageMarkdown(page,options,bodySize,headingSizes){
  const lines=mdReadingOrder(page,options.layout),blocks=[];let paragraph=null,list=null;
  const flushParagraph=()=>{if(paragraph){blocks.push(mdEscape(paragraph.text));paragraph=null;}};
  const flushList=()=>{if(list){blocks.push(list.items.join('\n'));list=null;}};
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(options.tables){const table=mdTableAt(lines,i,bodySize);if(table){flushParagraph();flushList();blocks.push(table.text);i+=table.count-1;continue;}}
    const heading=options.headings&&line.text.length<=160&&line.size>=bodySize*1.18&&/[\p{L}]/u.test(line.text);
    if(heading){flushParagraph();flushList();const level=Math.max(1,Math.min(3,headingSizes.findIndex(size=>Math.abs(size-line.size)<=Math.max(.7,size*.045))+1));blocks.push('#'.repeat(level)+' '+mdEscape(line.text));continue;}
    const item=options.lists?mdListInfo(line):null;
    if(item){
      flushParagraph();if(list&&(list.last.column!==line.column||line.y-list.last.y>bodySize*2.5))flushList();
      if(!list)list={items:[],baseX:line.x,last:line};
      const indent=Math.max(0,Math.min(5,Math.round((line.x-list.baseX)/20)));
      list.items.push('  '.repeat(indent)+item.prefix+mdEscape(item.body));list.last=line;continue;
    }
    if(list){
      if(line.column===list.last.column&&line.x>list.baseX+8&&line.y>list.last.y&&line.y-list.last.y<Math.max(line.size,list.last.size)*1.65){list.items[list.items.length-1]=mdJoinText(list.items.at(-1),mdEscape(line.text));list.last=line;continue;}
      flushList();
    }
    const previous=paragraph?.last;
    const sameParagraph=previous&&line.column===previous.column&&line.y>previous.y&&line.y-previous.y<=Math.max(previous.size,line.size)*1.55&&Math.abs(previous.size-line.size)<=Math.max(1,bodySize*.22)&&Math.abs(line.x-previous.x)<=bodySize*2.5;
    if(!sameParagraph){flushParagraph();paragraph={text:line.text,last:line};}else{paragraph.text=mdJoinText(paragraph.text,line.text);paragraph.last=line;}
  }
  flushParagraph();flushList();return blocks.join('\n\n').trim();
}
async function mdConvert(){
  if(mdBusy||mdLoading||!mdDoc)return false;
  if($('#md-source').value.trim()&&$('#md-source').value!==mdLastGenerated&&!confirm('Converter novamente substituirá suas edições. Continuar?'))return false;
  const run=++mdRun,options=mdOptions(),doc=mdDoc,total=doc.numPages;
  mdAbortController=new AbortController();mdBusy=true;mdUpdateControls();mdProgress(0,'Preparando a conversão…');let report;
  try{
    const pages=[];
    for(let n=1;n<=total;n++){
      mdAssertRun(run);mdProgress((n-1)/total*.88,'Página '+n+' de '+total+' · extraindo texto…');const page=await mdAwait(doc.getPage(n),run);let data;
      try{
        const content=await mdAwait(page.getTextContent(),run);mdAssertRun(run);data=mdTextLines(content,page);
        if(options.mode==='ocr'||options.mode==='auto'&&!mdHasReadableText(data.lines))data=await mdOcrPage(page,run,options,n,total);
        data.pageNumber=n;pages.push(data);
      }finally{page.cleanup();}
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    mdAssertRun(run);mdProgress(.9,'Organizando títulos, parágrafos e listas…');
    const weights=pages.flatMap(page=>page.lines.filter(line=>line.text).map(line=>({value:line.size,weight:Math.min(500,line.text.length)})));
    const bodySize=mdWeightedMedian(weights),headingSizes=[...new Set(weights.filter(w=>w.value>=bodySize*1.18).map(w=>Math.round(w.value*2)/2))].sort((a,b)=>b-a);
    const output=pages.map(page=>{const body=mdPageMarkdown(page,options,bodySize,headingSizes);return(options.separators?'<!-- Página '+page.pageNumber+(body?'':' · sem texto identificado')+' -->\n\n':'')+body;}).join(options.separators?'\n\n---\n\n':'\n\n').trim();
    mdAssertRun(run);report={pages:total,ocrPages:pages.filter(p=>p.method==='ocr').length,blankPages:pages.filter(p=>!p.lines.length).length,textCharacters:pages.reduce((sum,p)=>sum+p.lines.reduce((a,l)=>a+l.text.length,0),0),lowConfidence:pages.filter(p=>p.method==='ocr'&&p.confidence<60).length};
    mdLastGenerated=output?output+'\n':'';mdLastReport=report;$('#md-source').value=mdLastGenerated;$('#md-results').hidden=false;mdUpdatePreview();mdProgress(1);
    mdStatus(report.textCharacters?'Conversão concluída. '+report.pages+' página(s), '+report.ocrPages+' com OCR.'+(report.lowConfidence?' O OCR teve baixa confiança em '+report.lowConfidence+' página(s); revise com cuidado.':' Confira a prévia e baixe o .md.'):'Não encontrei texto. Se o PDF for uma imagem, selecione Automático ou Forçar OCR e tente novamente.');return true;
  }catch(error){
    if(error.name==='AbortError'||run!==mdRun)mdStatus('Conversão cancelada. O resultado anterior, se houver, foi mantido.');
    else{console.warn('PDF para Markdown:',error);mdStatus('Não foi possível concluir a conversão. O resultado anterior foi mantido. Confira o PDF e tente novamente.',true);toast('Falha na conversão para Markdown. Tente o modo Somente texto ou revise o PDF.',true);}return false;
  }finally{
    if(mdWorker){const worker=mdWorker;mdWorker=null;try{await worker.terminate();}catch(_){}}
    mdOcrProgress=null;mdAbortController=null;mdBusy=false;mdUpdateControls();
  }
}
async function mdCancel(){
  if(!mdBusy)return;++mdRun;mdAbortController?.abort();$('#md-cancel').disabled=true;mdStatus('Cancelando a conversão…');
  if(mdRenderTask){try{mdRenderTask.cancel();}catch(_){}}
  if(mdWorker){const worker=mdWorker;mdWorker=null;try{await worker.terminate();}catch(_){}}
}
async function mdCopy(){
  const text=$('#md-source').value;if(mdBusy||!text.trim())return false;
  try{if(!navigator.clipboard?.writeText)throw new Error('clipboard indisponível');await navigator.clipboard.writeText(text);toast('✅ Markdown copiado.');return true;}
  catch(_){const source=$('#md-source');source.focus();source.select();let copied=false;try{copied=document.execCommand('copy');}catch(_){}toast(copied?'✅ Markdown copiado.':'O texto está selecionado. Pressione Ctrl+C para copiar.',!copied);return copied;}
}
function mdDownload(){if(mdBusy||!mdFile||!$('#md-source').value.trim())return;download($('#md-source').value,mdFile.name.replace(/\.pdf$/i,'')+'.md','text/markdown;charset=utf-8');toast('✅ Arquivo Markdown pronto, com suas edições.');}
async function mdReset(){
  if(mdBusy||mdLoading)return false;
  if($('#md-source').value.trim()&&$('#md-source').value!==mdLastGenerated&&!confirm('Trocar o PDF descartará suas edições atuais. Continuar?'))return false;
  mdLoading=true;mdUpdateControls();try{if(mdDoc)await mdDoc.destroy();}finally{mdDoc=null;mdFile=null;mdLastGenerated='';mdLastReport=null;$('#md-source').value='';$('#md-results').hidden=true;$('#md-ws').classList.remove('on');$('#md-drop').style.display='';$('#md-progress').value=0;mdLoading=false;mdUpdatePreview();mdStatus('');}return true;
}
mdUpdatePreview();mdUpdateControls();
