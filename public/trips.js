const app = document.querySelector('#app')
const dialog = document.querySelector('dialog')
const form = dialog.querySelector('form')
const theme = document.querySelector('#theme')
document.body.classList.toggle('dark',localStorage.theme==='dark')
theme.onclick = () => localStorage.theme = document.body.classList.toggle('dark')?'dark':'light'
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const stamp = time => new Date(time).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'})
const author = () => '<label>Tên của bạn<input required maxlength="60" name="author" value="'+esc(localStorage.tripName||'')+'"></label>'
const prefix = 'gwtf.trip.'
const base = '/api/trips'
const previewUrls = []
function freePreviews(){
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url)
}
dialog.onclose = freePreviews

async function api(url,data){
  const options = data instanceof File ? {method:'PUT',body:data} :
    data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {}
  const response = await fetch(url,options)
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}

function bind(target,submit){
  target.onsubmit = async event=>{
    event.preventDefault()
    const status = target.querySelector('[role=status]')
    const controls = [...target.querySelectorAll('input,textarea,button')]
    const values = Object.fromEntries(new FormData(target))
    if (values.author!==undefined) {
      values.author=values.author.trim()
      if (!values.author) return status.textContent='Vui lòng nhập tên.'
      localStorage.tripName=values.author
    }
    controls.forEach(c=>c.disabled=true)
    status.textContent='Đang lưu…'
    try {
      await submit(values,status)
      status.textContent=''
    } catch(error) {
      status.textContent=error.message
    } finally {
      controls.forEach(c=>c.disabled=false)
    }
  }
}
function modal(title,html,button,submit){
  form.innerHTML=`<h2>${title}</h2>${html}<div role="status" class="error"></div>
    <div class="row"><button type="button">Huỷ</button><button class="primary">${button}</button></div>`
  form.querySelector('button').onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(form.querySelector('button').disabled)e.preventDefault()}
  bind(form,async (values,status)=>{
    await submit(values,status)
    dialog.close()
  })
  dialog.showModal()
}

function list(){
  document.title='Chuyến đi · GWTF Hub'
  const links=Object.keys(localStorage).filter(k=>k.startsWith(prefix)&&/^[a-f0-9]{40}$/.test(k.slice(prefix.length)))
    .map(k=>({id:k.slice(prefix.length),...JSON.parse(localStorage[k])})).sort((a,b)=>b.time-a.time)
  app.innerHTML=`<a class="back" href="/">← GWTF Hub</a><div class="row"><h1>Chuyến đi</h1>
    <button class="primary">+ Tạo chuyến đi</button></div>
    <p>Các chuyến đi bạn đã mở trên trình duyệt này.</p>
    ${links.map(t=>`<a class="entry row" href="#${t.id}"><span>${esc(t.title)}<br><small>${esc(t.date)}</small></span>↗</a>`).join('')||
    '<section id="empty"><svg viewBox="0 0 100 70" fill="none" stroke="currentColor" stroke-width="3"><circle cx="72" cy="18" r="10"/><path d="M5 61 37 9 70 61ZM56 39l10-9 28 31H70M25 29l9 3 5-6 8 5"/></svg><h2>Chuyến đi đầu tiên</h2><p>Tạo một album rồi gửi liên kết để cả nhóm cùng thêm ảnh, video và kể lại kỷ niệm.</p></section>'}`
app.querySelector('button').onclick=()=>editTrip()
  for (const card of app.querySelectorAll('.entry')) {
    api(base+'/'+card.hash.slice(1)+'/summary').then(({trip})=>{
      card.innerHTML=`${trip.cover?`<img src="${esc(trip.cover.url)}" alt="">`:''}
        <span>${esc(trip.title)}<small>${esc(trip.date.split('-').reverse().join('/'))}</small>
        <small class="excerpt">${esc(trip.description||'')}</small></span>↗`
    }).catch(()=>{})
  }
}

const images='image/jpeg,image/png,image/webp,image/gif'
const formats=images+',video/mp4,video/webm,video/quicktime'
function preview(file,url,video=false){
  const area=form.querySelector('.preview')
  area.replaceChildren()
  if (!file && !url) return
  const view=document.createElement((file?file.type.startsWith('video/'):video)?'video':'img')
  view.controls=true
  view.src=file?URL.createObjectURL(file):url
  if (file) previewUrls.push(view.src)
  area.append(view)
}

async function sendFile(url,file,status,label='Đang tải tệp'){
  if (!file.size || file.size>200*1024*1024) throw Error('Chọn tệp từ 1 byte đến 200 MB.')
  status.textContent=label
  const info=await api(url+'/token',{type:file.type})
  if (info.private || info.token){
    const {put,uploadPresigned}=await import('./blob-client.js?v=private')
    const send=info.private?uploadPresigned:put
    const options=info.private?{access:'private',handleUploadUrl:url+'/token'}:{access:'public',token:info.token}
    await send(info.pathname,file,{...options,contentType:file.type,
      multipart:file.size>8*1024*1024,onUploadProgress:e=>{
        status.textContent=label+' · '+Math.round(e.percentage)+'%'
      }})
  } else await api(url+'/'+info.name,file)
  return info.name
}

function editTrip(trip={},id){
  const creating=!id
  modal(creating?'Tạo chuyến đi':'Sửa chuyến đi',`
    <label>Tên chuyến đi<input name="title" required maxlength="120" value="${esc(trip.title||'')}" placeholder="Cuối tuần ở Đà Lạt"></label>
    <label>Ngày khởi hành<input name="date" type="date" value="${esc(trip.date||'')}"></label>
    <label>Mô tả<textarea name="description" maxlength="2000" rows="3" placeholder="Những điều đáng nhớ…">${esc(trip.description||'')}</textarea></label>
    <label>Ảnh bìa<input type="file" accept="${images}"></label>
    <div class="preview"></div>
    ${trip.cover?'<label class="check"><input type="checkbox" name="removeCover">Gỡ ảnh bìa</label>':''}`,
    creating?'Tạo chuyến đi':'Lưu thay đổi',async(data,status)=>{
      if (!data.title.trim()) throw Error('Vui lòng nhập tên chuyến đi.')
      const file=picker.files[0]
      if (file && (!images.split(',').includes(file.type)||!file.size||file.size>200*1024*1024)) throw Error('Chọn ảnh JPEG, PNG, WebP hoặc GIF tối đa 200 MB.')
      if (!id) {
        id=(await api(base,data)).id
        localStorage[prefix+id]=JSON.stringify({title:data.title,date:data.date,time:Date.now()})
      }
      const url=base+'/'+id
      if (!creating || file || createdWithFailedCover) {
        createdWithFailedCover=true
        const name=file?await sendFile(url,file,status):undefined
        await api(url+'/edit',{...data,index:0,version:trip.version||0,name,removeCover:!!data.removeCover})
      }
      if (creating) location.hash=id
      else {
        const draft=new FormData(app.querySelector('#notes form'))
        await open()
        const notes=app.querySelector('#notes form')
        if (notes && location.hash==='#'+id) {
          notes.elements.author.value=draft.get('author')
          notes.elements.text.value=draft.get('text')
        }
      }
    })
  let createdWithFailedCover=false
  const picker=form.querySelector('[type=file]')
  const remove=form.elements.removeCover
  preview(null,trip.cover?.url)
  picker.onchange=()=>{
    if(remove) remove.checked=false
    preview(picker.files[0],trip.cover?.url)
  }
  if(remove) remove.onchange=()=>{
    picker.value=''
    preview(null,remove.checked?null:trip.cover.url)
  }
}

function editMedia(url,item,refresh){
  modal('Sửa ảnh hoặc video',`
    <div class="preview"></div>
    <label>Thay tệp (tuỳ chọn)<input type="file" accept="${formats}"></label>
    <label>Chú thích<textarea name="text" rows="4" maxlength="2000">${esc(item.text)}</textarea></label>`,
    'Lưu thay đổi',async({text},status)=>{
      const file=picker.files[0]
      const name=file?await sendFile(url,file,status):undefined
      await api(url+'/edit',{index:item.index,version:item.version||0,name,text})
      await refresh()
    })
  const picker=form.querySelector('[type=file]')
  picker.onchange=()=>preview(picker.files[0],item.url,item.video)
  picker.onchange()
}

function upload(url,refresh){
  modal('Thêm ảnh và video',`${author()}
    <label>Chọn một hoặc nhiều tệp<input type="file" multiple required accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"></label>
    <small>Tối đa 200 MB mỗi tệp. Người có liên kết tệp có thể xem nội dung.</small>
    <div id="drafts"></div>`,'Đăng lên album',async ({author},status)=>{
      const rows=[...drafts.children]
      if (!rows.length) throw Error('Hãy chọn ảnh hoặc video.')
      for (const [i,row] of rows.entries()){
        const file=row.file
        row.uploaded??=await sendFile(url,file,status,`Tệp ${i+1}/${rows.length} · ${file.name}`)
        await api(url+'/media',{author,text:row.querySelector('textarea').value,name:row.uploaded})
        row.remove()
      }
      await refresh()
    })
  const drafts=form.querySelector('#drafts')
  form.querySelector('[type=file]').onchange=event=>{
    freePreviews()
    drafts.replaceChildren()
    for (const file of event.target.files){
      const row=document.createElement('div')
      row.className='draft'
      row.file=file
      const preview=document.createElement(file.type.startsWith('video/')?'video':'img')
      preview.src=URL.createObjectURL(file)
      previewUrls.push(preview.src)
      preview.controls=true
      const caption=document.createElement('textarea')
      caption.maxLength=2000
      caption.placeholder='Chú thích cho '+file.name
      row.append(preview,caption)
      drafts.append(row)
    }
  }
}

function content(items,url,refresh,trip){
  items.forEach((item,i)=>item.index=i+1)
  const media=items.filter(i=>i.url).reverse()
  const ranks=new Map(trip.order?.map((index,i)=>[index,i]))
  media.sort((a,b)=>(ranks.get(a.index)??-1)-(ranks.get(b.index)??-1))
  const notes=items.filter(i=>!i.url).reverse()
  const byline=i=>`<b>${esc(i.author)}</b> <small>${stamp(i.time)}</small>`
  app.querySelector('#albumTitle').textContent='Album · '+media.length
  app.querySelector('.album').innerHTML=media.map(i=>`<figure data-index="${i.index}">
    ${i.video?
    `<video controls playsinline preload="metadata" src="${esc(i.url)}"></video>`:
    `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer"><img loading="lazy" src="${esc(i.url)}" alt="${esc(i.text||'Ảnh chuyến đi')}"></a>`}
    <figcaption ${media.length>1?'class="grip" tabindex="0" aria-label="Giữ để kéo hoặc dùng phím mũi tên để đổi thứ tự"':''}><div class="row"><span>${byline(i)}</span><button class="edit-media">Sửa</button></div><p>${esc(i.text)}</p></figcaption></figure>`).join('')||'<p>Chưa có ảnh hoặc video.</p>'
  app.querySelectorAll('.edit-media').forEach((button,i)=>button.onclick=()=>editMedia(url,media[i],refresh))
  if (media.length>1) enableSorting(app.querySelector('.album'),trip,url)
  app.querySelector('#noteTitle').textContent='Cảm nghĩ · '+notes.length
  app.querySelector('#feed').innerHTML=notes.map(i=>`<article class="line">${byline(i)}<p>${esc(i.text)}</p></article>`).join('')||'<p>Hãy là người đầu tiên kể lại một kỷ niệm.</p>'
}

async function open(){
  dialog.close()
  const id=location.hash.slice(1)
  if (!/^[a-f0-9]{40}$/.test(id)) return list()
  const url=base+'/'+id
  app.innerHTML='<p>Đang mở chuyến đi…</p>'
  try {
    const {trip,items,storage}=await api(url)
    if (location.hash!=='#'+id) return
    const date=trip.date.split('-').reverse().join('/')
    localStorage[prefix+id]=JSON.stringify({title:trip.title,date,time:trip.time})
    document.title=trip.title+' · GWTF Hub'
    app.innerHTML=`<a href="#" class="back">← Chuyến đi</a>
      ${trip.cover?`<img class="cover" src="${esc(trip.cover.url)}" alt="Ảnh bìa chuyến đi">`:''}
      <div class="row"><h1>${esc(trip.title)}</h1><button id="edit-trip">Sửa chuyến đi</button></div>
      <p>${esc(date)}</p><p class="description">${esc(trip.description||'')}</p>
      <div class="row" id="actions"><button class="primary" id="upload">+ Ảnh và video</button>
      <a class="back" href="#notes" id="write">Viết cảm nghĩ ↓</a>
      <button id="share">Sao chép liên kết</button></div>
      <p id="notice">Ai có liên kết đều có thể xem, chỉnh sửa chuyến đi, thay tệp và bình luận. Hãy lưu liên kết để mở trên thiết bị khác.</p>
      <h2 id="albumTitle"></h2><small id="sortStatus" role="status"></small><div class="album"></div>
      <section id="notes"><h2 id="noteTitle"></h2><form>${author()}
      <label>Cảm nghĩ của bạn<textarea name="text" rows="3" required maxlength="2000" placeholder="Khoảnh khắc nào bạn nhớ nhất?"></textarea></label>
      <div role="status" class="error"></div><button class="primary">Gửi bình luận</button></form><div id="feed"></div></section>`
    content(items,url,refresh,trip)
    app.querySelector("#edit-trip").onclick=()=>editTrip(trip,id)
    async function refresh(){
      const data=await api(url)
      if (location.hash==='#'+id) {
        if ((data.trip.version||0)!==(trip.version||0)) {
          Object.assign(trip,data.trip)
          if (!data.trip.cover) delete trip.cover
        }
        content(data.items,url,refresh,trip)
      }
    }
    app.querySelector('#write').onclick=e=>{
      e.preventDefault()
      app.querySelector('#notes').scrollIntoView()
      app.querySelector('#notes textarea').focus()
    }
    app.querySelector('#upload').onclick=()=>storage==='missing'?alert('Cần kết nối Vercel Blob để tải tệp.'):upload(url,refresh)
    app.querySelector('#share').onclick=async e=>{
      try {await navigator.clipboard.writeText(location.href);e.target.textContent='Đã sao chép'}
      catch {prompt('Liên kết chuyến đi',location.href)}
    }
    const notes=app.querySelector('#notes form')
    bind(notes,async data=>{
      if (!data.text.trim()) throw Error('Hãy nhập cảm nghĩ của bạn.')
      await api(url+'/comment',data)
      notes.elements.text.value=''
      await refresh()
    })
  } catch(error){
    if(location.hash==='#'+id) app.innerHTML='<a href="#" class="back">← Chuyến đi</a><p class="error">'+esc(error.message)+'</p>'
  }
}
window.onhashchange=open
open()

function enableSorting(album,trip,url){
  const status=app.querySelector('#sortStatus')
  const hint='Nhấn giữ phần mô tả bên dưới ảnh hoặc video rồi kéo để đổi thứ tự.'
  status.textContent=hint
  const cards=()=>Array.from(album.children)
  let busy=false,active=false

  async function move(card,target){
    if (!target || card===target || busy) return
    const list=cards()
    const from=list.indexOf(card), to=list.indexOf(target)
    if (from<0 || to<0) return
    list.splice(from,1)
    list.splice(to,0,card)
    const order=list.map(el=>Number(el.dataset.index))
    busy=true
    status.textContent='Đang lưu thứ tự…'
    const controls=app.querySelectorAll('button:not(:disabled)')
    controls.forEach(el=>el.disabled=true)
    try {
      const saved=await api(url+'/order',{order,version:trip.version||0})
      trip.order=order
      trip.version=saved.version
      album.insertBefore(card,from<to?target.nextSibling:target)
      status.textContent='Đã lưu thứ tự album.'
    } catch(error) {
      status.textContent=error.message
      alert(error.message)
    } finally {
      busy=false
      controls.forEach(el=>el.disabled=false)
      card.querySelector('.grip').focus({preventScroll:true})
    }
  }

  for (const grip of album.querySelectorAll('.grip')){
    const card=grip.parentElement
    grip.onkeydown=event=>{
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[event.key]
      if (!step || active || event.target!==grip) return
      event.preventDefault()
      move(card,cards()[cards().indexOf(card)+step])
    }
    grip.oncontextmenu=e=>{if(active)e.preventDefault()}
    grip.addEventListener('touchmove',e=>{
      if (card.classList.contains('drag-source') && e.cancelable) e.preventDefault()
    },{passive:false})
    grip.onpointerdown=event=>{
      if (active || busy || event.button!==0 || !event.isPrimary || event.target.closest('button')) return
      active=true
      grip.setPointerCapture(event.pointerId)
      const start=card.getBoundingClientRect()
      let x=event.clientX,y=event.clientY,target,frame
      const offsetX=x-start.left,offsetY=y-start.top
      const ghost=document.createElement('div')
      ghost.className='drag-preview'
      const media=card.querySelector('img,video')
      let dragging=false
      const timer=setTimeout(()=>{
        if (!card.isConnected) return finish(false)
        dragging=true
        ghost.append(media.cloneNode(false))
        document.body.append(ghost)
        card.classList.add('drag-source')
        draw()
      },350)
      function draw(){
        if (!card.isConnected) return finish(false)
        const dy=y<64?-12:y>innerHeight-64?12:0
        if (dy) window.scrollBy(0,dy)
        ghost.style.left=(x-offsetX*0.35)+'px'
        ghost.style.top=(y-offsetY*0.35)+'px'
        target?.classList.remove('drop-target')
        target=document.elementFromPoint(x,y)?.closest('figure')
        if (target?.parentElement!==album || target===card) target=null
        target?.classList.add('drop-target')
        frame=requestAnimationFrame(draw)
      }
      function finish(save){
        clearTimeout(timer)
        cancelAnimationFrame(frame)
        active=false
        ghost.remove()
        card.classList.remove('drag-source')
        target?.classList.remove('drop-target')
        grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null
        if (grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId)
        if (save) move(card,target)
      }
      grip.onpointermove=e=>{
        x=e.clientX;y=e.clientY
        if (!dragging && Math.hypot(x-event.clientX,y-event.clientY)>9) finish(false)
      }
      grip.onpointerup=e=>{
        if (!dragging) return finish(false)
        cancelAnimationFrame(frame)
        x=e.clientX;y=e.clientY
        draw()
        finish(true)
      }
      grip.onpointercancel=grip.onlostpointercapture=()=>finish(false)
    }
  }
}
