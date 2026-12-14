const app=document.querySelector('#app');const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text).normalize('NFC');if(cls)e.className=cls;return e};const api=async(url,body)=>{const r=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(r.status===413)throw Error('Dung lượng tải lên vượt giới hạn của máy chủ.');const d=await r.json();if(!r.ok)throw Error(d.error);return d};const theme=()=>document.body.classList.toggle('dark',localStorage.theme==='dark');theme();document.querySelector('#theme').onclick=()=>{localStorage.theme=localStorage.theme==='dark'?'light':'dark';theme()};const id=new URLSearchParams(location.search).get('story');const asset=f=>'/stories/'+f.split('/').map(encodeURIComponent).join('/');
const coverPosition=story=>`${story.coverX??50}% ${story.coverY??50}%`;
function hotLabel(likes){
  if(likes>=20)return '🔥 Rất hot';
  if(likes>=11)return '🔥 Hot';
  if(likes>=5)return '✨ Được chú ý';
  return '';
}
async function home(){app.classList.add('catalog');const stories=await api('/api/stories');const hero=el('section',undefined,'hero');hero.append(el('h1','Mỗi trang, một thế giới.'));app.append(hero);const grid=el('div',undefined,'grid'),sort=el('select'),bar=el('div',undefined,'toolbar');for(const [v,t] of [['hot','Hot nhất'],['new','Mới nhất']]){const o=el('option',t);o.value=v;sort.append(o)}sort.value=localStorage.storySort||'new';bar.append(el('span','Sắp xếp:'),sort);app.append(bar);function render(){grid.replaceChildren();for(const s of (sort.value==='hot'?[...stories].sort((a,b)=>b.likes-a.likes):stories)){const a=el('a',undefined,'card');a.href='/?story='+encodeURIComponent(s.id);const cover=s.cover?el('img',undefined,'cover'):el('div',s.title,'cover');if(s.cover){cover.src=asset(s.cover);cover.alt=s.title;cover.style.objectPosition=coverPosition(s)}const info=el('div',undefined,'info');info.append(el('div',s.genre,'tag'),el('h2',s.title),el('div',`♥ ${s.likes}   ·   Bình luận ${s.commentCount}`,'muted story-stats'));a.append(cover,info);const hot=hotLabel(s.likes);if(hot)a.append(el('span',hot,'hot-label'));grid.append(a)}}sort.onchange=()=>{localStorage.storySort=sort.value;render()};render();app.append(grid)}
async function showDonate(section){
  try{
    const {qrUrl}=await api('/api/donate');
    if(!qrUrl)return;
    const heading=el('h2','Ủng hộ');
    const qr=el('img');
    qr.alt='Mã QR để ủng hộ Thư Viện Truyện';
    qr.referrerPolicy='no-referrer';
    qr.addEventListener('load',()=>{section.hidden=false},{once:true});
    const messages=[
      'Truyện miễn phí, nhưng tác giả không sống bằng không khí. Hãy ủng hộ để những câu chuyện được tiếp tục!',
      'Mỗi đồng bạn đóng góp là một lý do để tác giả không cho nhân vật yêu thích của bạn chết ở chương sau.',
      'Đừng để những kiệt tác văn học tương lai chết yểu vì thiếu kinh phí.',
      'Mỗi khoản đóng góp đều giúp giảm nguy cơ tác giả viết truyện trong trạng thái túng quẫn.',
      'Chư vị độc giả hữu duyên, nếu thấy truyện hợp ý, xin để lại chút ngân lượng giúp bổn thư viện trường tồn.',
    ];
    const message=messages[Math.floor(Math.random()*messages.length)];
    section.append(heading,el('p',message),qr);
    qr.src=qrUrl;
  }catch{}
}
async function read(){const url='/api/stories/'+encodeURIComponent(id),s=await api(url);app.className='reader';const back=el('a','← Tất cả truyện');back.href='/index.html';app.append(back,el('h1',s.title),el('p',s.description,'muted'));
const listenSection=el('section',undefined,'story-listen');
const listenHeading=el('h2','Nghe truyện');
listenHeading.id='listen-heading';
listenSection.setAttribute('aria-labelledby',listenHeading.id);
listenSection.append(listenHeading);
app.append(listenSection);
if(s.audio){
  const player=el('audio',undefined,'story-audio');
  player.setAttribute('aria-labelledby',listenHeading.id);
  const error=el('p',undefined,'muted');
  player.controls=true;
  player.preload='none';
  error.setAttribute('role','status');
  player.addEventListener('error',()=>{error.textContent='Không phát được âm thanh.'});
  player.src=asset(s.audio);
  listenSection.append(player,error);
}else{
  listenSection.append(el('p','Truyện này chưa có tệp âm thanh.','muted'));
}const bar=el('div',undefined,'toolbar'),like=el('button','♥ '+s.likes,'primary'),open=el('a','Mở trang truyện riêng');open.href=asset(s.file);open.target='_blank';open.rel='noopener';const frame=el('iframe');frame.setAttribute('sandbox','');frame.title=s.title;frame.src=asset(s.file);const minus=el('button','A−'),plus=el('button','A+');let zoom=1;const resize=()=>{frame.style.width=(100/zoom)+'%';frame.style.height=(75/zoom)+'vh';frame.style.transformOrigin='top left';frame.style.transform=`scale(${zoom})`};minus.onclick=()=>{zoom=Math.max(.8,zoom-.1);resize()};plus.onclick=()=>{zoom=Math.min(1.5,zoom+.1);resize()};const likeStatus=el('span',undefined,'muted');likeStatus.setAttribute('role','status');bar.append(like,minus,plus,open,likeStatus);const wrap=el('div');wrap.style.cssText='height:75vh;overflow:hidden';wrap.append(frame);app.append(bar,wrap);
const donate=el('section',undefined,'donate');
donate.hidden=true;
app.append(donate);
showDonate(donate);
const section=el('section',undefined,'comments'),heading=el('h2'),form=el('form'),name=el('input'),msg=el('textarea'),submit=el('button','Gửi bình luận','primary'),status=el('p',undefined,'muted'),list=el('div');name.placeholder='Tên hiển thị';name.required=true;name.maxLength=60;name.value=localStorage.readerName||'';msg.placeholder='Bạn nghĩ gì về câu chuyện?';msg.required=true;msg.maxLength=2000;form.append(name,msg,submit,status);section.append(heading,form,list);app.append(section);function render(d){like.textContent='♥ '+d.likes;heading.textContent=`Bình luận (${d.comments.length})`;list.replaceChildren();for(const c of d.comments){const box=el('div',undefined,'comment');box.append(el('strong',c.name),el('div',new Date(c.time).toLocaleString('vi-VN'),'muted'),el('p',c.text));list.append(box)}}render(s);let queue=Promise.resolve();like.onclick=()=>{queue=queue.then(async()=>{likeStatus.textContent='';render(await api(url+'/like',{}))}).catch(e=>likeStatus.textContent=e.message||'Không gửi được lượt tim.')};form.onsubmit=e=>{e.preventDefault();submit.disabled=true;const payload={name:name.value,text:msg.value};queue=queue.then(async()=>{render(await api(url+'/comment',payload));localStorage.readerName=payload.name;msg.value='';status.textContent='Đã gửi bình luận.'}).catch(e=>status.textContent=e.message).finally(()=>submit.disabled=false)}}
(id?read():home()).catch(e=>app.append(el('p',e.message)));

const adminButton=document.querySelector('#admin');
async function adminStatus(){const s=await api('/api/admin/status');adminButton.hidden=!s.enabled;adminButton.textContent=s.authenticated?'Quản trị':'Admin';return s}
adminStatus().catch(()=>{});
adminButton.onclick=async()=>{try{const s=await adminStatus();const dialog=el('dialog'),panel=el('div',undefined,'admin-panel'),close=el('button','Đóng'),status=el('p',undefined,'muted');close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.append(panel);document.body.append(dialog);const heading=el('h2',s.authenticated?'Đăng truyện mới':'Đăng nhập Admin');panel.append(heading,close);const form=el('form');panel.append(form,status);const field=(label,type,max)=>{const l=el('label',label),i=el(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;if(max)i.maxLength=max;i.required=true;l.append(i);form.append(l);return i};const submit=el('button',s.authenticated?'Đăng truyện':'Đăng nhập','primary');if(!s.authenticated){const pw=field('Mật khẩu','password',512);pw.autocomplete='current-password';form.append(submit);form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await api('/api/admin/login',{password:pw.value});dialog.close();adminButton.click()}catch(e){status.textContent=e.message}finally{submit.disabled=false}}}else{const stories=await api('/api/stories?includeHidden=1'),pick=el('select');const fresh=el('option','+ Đăng truyện mới');fresh.value='';pick.append(fresh);for(const story of stories){const o=el('option',story.hidden?story.title+' (Đang ẩn)':story.title);o.value=story.id;pick.append(o)}const storyLabel=el('label','Chọn truyện để sửa');storyLabel.append(pick);form.append(storyLabel);const title=field('Tên truyện','text',160),genre=field('Thể loại','text',80),description=field('Mô tả','textarea',1000),html=field('File truyện HTML (tối đa 15 MB)','file'),cover=field('Ảnh bìa (không bắt buộc, tối đa 5 MB)','file');html.accept='.html,.htm,text/html';cover.accept='image/png,image/jpeg,image/webp,image/gif';cover.required=false;
const audio=field('Âm thanh (MP3, M4A, WAV, tối đa 50 MB)','file');
audio.required=false;
audio.disabled=s.canUploadAudio!==true;
if(audio.disabled)audio.parentNode.append(el('small','Máy chủ đang dùng phiên bản chưa hỗ trợ tải âm thanh. Hãy cập nhật và khởi động lại máy chủ.','muted'));
audio.accept='.mp3,.m4a,.wav';
const removeAudio=el('input');
removeAudio.type='checkbox';
removeAudio.disabled=audio.disabled;
const removeAudioLabel=el('label',undefined,'visibility-option');
removeAudioLabel.append(removeAudio,el('span','Gỡ âm thanh hiện tại'));
form.append(removeAudioLabel);
audio.onchange=()=>{
  if(audio.files.length)removeAudio.checked=false;
};
removeAudio.onchange=()=>{
  if(removeAudio.checked)audio.value='';
};
const hidden=el('input');hidden.type='checkbox';
const hiddenLabel=el('label',undefined,'visibility-option');hiddenLabel.append(hidden,el('span','Ẩn truyện'));if(s.canHideStories)form.append(hiddenLabel);
else panel.append(el('p','Khởi động lại server để dùng tính năng ẩn truyện.','muted'));
function positionField(label){
  const input=field(label,'range');
  input.min=0;input.max=100;input.value=50;
  return input;
}
const coverX=positionField('Vị trí ngang'),coverY=positionField('Vị trí dọc');
const preview=el('img',undefined,'cover cover-preview');
preview.alt='Xem trước ảnh bìa trong danh sách';
form.insertBefore(preview,coverX.parentNode);
let previewUrl;
function updateCoverPosition(){
  preview.style.objectPosition=coverPosition({coverX:coverX.valueAsNumber,coverY:coverY.valueAsNumber});
}
function updateCoverPreview(story){
  if(previewUrl)URL.revokeObjectURL(previewUrl);
  previewUrl=cover.files[0]?URL.createObjectURL(cover.files[0]):null;
  const source=previewUrl||(story?.cover?asset(story.cover):'');
  preview.hidden=!source;
  coverX.disabled=coverY.disabled=!source;
  if(source)preview.src=source;
  else preview.removeAttribute('src');
  updateCoverPosition();
}
coverX.oninput=coverY.oninput=updateCoverPosition;
cover.onchange=()=>updateCoverPreview(stories.find(story=>story.id===pick.value));
dialog.addEventListener('close',()=>{if(previewUrl)URL.revokeObjectURL(previewUrl)});
pick.onchange=()=>{const story=stories.find(s=>s.id===pick.value);title.value=story?.title||'';genre.value=story?.genre||'';description.value=story?.description||'';html.value='';cover.value='';audio.value='';removeAudio.checked=false;removeAudioLabel.hidden=!story?.audio;hidden.checked=story?.hidden===true;coverX.value=story?.coverX??50;coverY.value=story?.coverY??50;updateCoverPreview(story);html.required=!story;heading.textContent=story?'Chỉnh sửa truyện':'Đăng truyện mới';submit.textContent=story?'Lưu thay đổi':'Đăng truyện';status.textContent=story?'Để trống ô chọn tệp để giữ tệp hiện tại.':''};if(id&&stories.some(s=>s.id===id)){pick.value=id}pick.onchange();const logout=el('button','Đăng xuất');logout.onclick=async()=>{try{await api('/api/admin/logout',{});dialog.close();await adminStatus()}catch(e){status.textContent=e.message}};panel.append(logout);form.append(submit);form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;pick.disabled=true;status.textContent='Đang lưu…';const storyId=pick.value;try{const h=html.files[0],c=cover.files[0];if((!h&&!storyId)||h?.size>15*1024*1024||c?.size>5*1024*1024)throw Error('File vượt giới hạn');const image=c?await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(c)}):'';const sound=audio.files[0];
let audioPayload=removeAudio.checked?null:undefined;
if(sound){
  const format=sound.name.split('.').pop().toLowerCase();
  if(!['mp3','m4a','wav'].includes(format))throw Error('Chỉ hỗ trợ tệp MP3, M4A và WAV');
  if(sound.size>50*1024*1024)throw Error('Âm thanh tối đa 50 MB');
  const dataUrl=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('Không đọc được tệp âm thanh'));
    reader.readAsDataURL(sound);
  });
  audioPayload={format,data:dataUrl.split(',')[1]};
}
const result=await api(storyId?'/api/admin/edit':'/api/admin/upload',{id:storyId,title:title.value,genre:genre.value,description:description.value,html:h?await h.text():undefined,cover:image,audio:audioPayload,hidden:s.canHideStories?hidden.checked:undefined,coverX:coverX.valueAsNumber,coverY:coverY.valueAsNumber});
if(sound&&!result.audio)throw Error('Máy chủ chưa lưu tệp âm thanh. Hãy cập nhật và khởi động lại máy chủ rồi thử lại.');
location.href='/?story='+encodeURIComponent(result.id)}catch(e){status.textContent=e.message||'Không lưu được truyện'}finally{submit.disabled=false;pick.disabled=false}}}dialog.showModal()}catch(e){alert(e.message)}};
