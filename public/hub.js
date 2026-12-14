import {settle} from './settle.js?v=done-1'

const app = document.querySelector('#app')
const dialog = document.querySelector('dialog')
const form = dialog.querySelector('form')
const theme = document.querySelector('#theme')
document.body.classList.toggle('dark',localStorage.theme==='dark')
theme.onclick = () => localStorage.theme = document.body.classList.toggle('dark')?'dark':'light'
const money = n => n.toLocaleString('vi-VN')+' ₫'
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const prefix = 'gwtf.link.'
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('')
let groups = [], generation = 0

async function request(action,id,group) {
  const response = await fetch('/api/groups',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,id,version:group?.version??0,group:action==='save'?group:undefined})
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data.group
}

async function load() {
  const current = ++generation
  dialog.close()
  const [page,id] = location.hash.slice(1).split('/')
  if (page!=='chia-tien') return render()
  app.innerHTML='<p>Đang tải cuộc chia…</p>'
  try {
    for (const old of JSON.parse(localStorage.getItem('gwtf.groups.v1')||'[]')) {
      const marker = 'gwtf.import.'+old.id
      if (localStorage.getItem(marker)==='done') continue
      const token = localStorage.getItem(marker)||newId()
      localStorage.setItem(marker,token)
      if (!await request('get',token)) await request('save',token,{...old,id:token})
      localStorage.setItem(prefix+token,old.id)
      localStorage.setItem(marker,'done')
    }
    const direct = /^[a-f0-9]{48}$/.test(id)
    const ids = direct ? [id] : Object.keys(localStorage).filter(k=>k.startsWith(prefix))
      .sort((a,b)=>Number(localStorage[b])-Number(localStorage[a])).map(k=>k.slice(prefix.length))
    const results = await Promise.all(ids.map(token=>request('get',token)))
    if (current!==generation) return
    if (direct && !results[0]) throw Error('Cuộc chia không tồn tại hoặc đã bị xoá.')
    if (direct && !localStorage.getItem(prefix+id)) localStorage.setItem(prefix+id,Date.now())
    groups = results.filter(Boolean)
    render()
  } catch (error) {
    if (current!==generation) return
    app.innerHTML = '<a href="#chia-tien">← Các cuộc chia</a><p class="error">'+esc(error.message)+'</p><button>Thử lại</button>'
    app.querySelector('button').onclick=load
  }
}

async function save(group,remove=false) {
  const {id} = group
  const current = generation
  if (!group.version) localStorage.setItem(prefix+id,Date.now())
  await request(remove?'delete':'save',id,group)
  if (remove) localStorage.removeItem(prefix+id)
  if (current!==generation) return
  dialog.close()
  const target = remove?'#chia-tien':'#chia-tien/'+id
  if (location.hash===target) load()
  else location.hash=target
}

function modal(title,fields,submit,action) {
  form.innerHTML = `<h2>${title}</h2>${fields}<div role="alert" class="error"></div>
    <div class="row"><button type="button" id="cancel">Huỷ</button><button class="primary">${submit}</button></div>`
  form.querySelector('#cancel').onclick = () => dialog.close()
  form.onsubmit = async event => {
    event.preventDefault()
    const button = event.submitter
    if (button) button.disabled=true
    try { await action(new FormData(form)) }
    catch (e) { form.querySelector('.error').textContent = e.message }
    finally { if (button) button.disabled=false }
  }
  dialog.showModal()
}

function createGroup() {
  modal('Tạo cuộc chia tiền',`
    <label>Tên cuộc chia<input required name="title" maxlength="100" placeholder="Du lịch Đà Lạt"></label>
    <label>Thành viên<textarea required rows="4" name="people" placeholder="An, Bình, Chi"></textarea></label>
    <small>Nhập mỗi tên trên một dòng hoặc cách nhau bằng dấu phẩy.</small>`,'Tạo cuộc chia',data => {
    const people = data.get('people').split(/[,\n]/).map(s=>s.trim()).filter(Boolean)
    const title = data.get('title').trim()
    if (!title || people.length<2) throw Error('Nhập tên cuộc chia và ít nhất hai thành viên.')
    if (new Set(people.map(s=>s.normalize().toLowerCase())).size!==people.length) throw Error('Mỗi thành viên cần một tên riêng.')
    return save({id:newId(),title,people,expenses:[]})
  })
}

function editExpense(group,index) {
  const {people,expenses} = group
  const old = expenses[index]
  modal(old?'Sửa khoản chi':'Thêm khoản chi',`
    <label>Khoản chi<input required maxlength="100" name="title" placeholder="Ăn tối"></label>
    <label>Số tiền (₫)<input required name="amount" inputmode="numeric" placeholder="250.000"></label>
    <label>Người chi<select name="payer">${people.map((p,i)=>`<option value="${i}">${esc(p)}</option>`).join('')}</select></label>
    <fieldset><legend>Chia đều cho</legend><div class="row">${people.map((p,i)=>`
      <label class="check"><input type="checkbox" name="members" value="${i}" ${!old||old.members.includes(i)?'checked':''}>${esc(p)}</label>`).join('')}</div></fieldset>
    <small>Đồng lẻ được chia lần lượt từ đầu danh sách đã chọn, mỗi người thêm 1 ₫.</small>
    ${old?'<button type="button" class="error" id="remove">Xoá khoản chi</button>':''}`,'Lưu khoản chi',data=>{
    const title = data.get('title').trim()
    const raw = data.get('amount').trim()
    const amount = Number(raw.replaceAll('.',''))
    const members = data.getAll('members').map(Number)
    if (!title || !/^(\d+|\d{1,3}(\.\d{3})+)$/.test(raw) || !Number.isSafeInteger(amount) || amount<=0)
      throw Error('Nhập tên và số tiền nguyên dương bằng đồng.')
    if (!members.length) throw Error('Chọn ít nhất một người chia.')
    const next = expenses.slice()
    next[index] = {title,amount,payer:Number(data.get('payer')),members}
    return update(next)
  })
  function update(next) {
    const changed = {...group,expenses:next}
    changed.done = settle(changed).transfers.map(t=>t.key).filter(k=>group.done?.includes(k))
    return save(changed)
  }
  if (old) {
    form.elements.title.value = old.title
    form.elements.amount.value = old.amount.toLocaleString('vi-VN')
    form.elements.payer.value = old.payer
    form.querySelector('#remove').onclick = () => {
      if (confirm('Xoá khoản chi này?')) update(expenses.filter((_,i)=>i!==index)).catch(e=>alert(e.message))
    }
  }
}

function detail(group) {
  const {people,expenses,title} = group
  const {total,balances,transfers} = settle(group)
  const done = new Set(group.done)
  app.innerHTML = `<a class="back" href="#chia-tien">← Các cuộc chia</a>
    <h1>${esc(title)}</h1><div class="row"><span>${people.length} người · Tổng chi <strong>${money(total)}</strong></span>
    <button class="primary" id="add">+ Thêm khoản chi</button></div>
    <div class="grid"><section><h2>Khoản chi (${expenses.length})</h2>
    ${expenses.map((e,i)=>`<div class="line"><div class="row"><b>${esc(e.title)}</b>${money(e.amount)}
      <button data-edit="${i}">Sửa</button></div><small>${esc(people[e.payer])} chi · Chia cho ${esc(e.members.map(id=>people[id]).join(', '))}</small></div>`).join('')||'<p>Thêm khoản chi đầu tiên để bắt đầu tính tiền.</p>'}
    </section><section><h2>Ai chuyển cho ai?</h2>
    ${transfers.map(t=>`<div class="row line transfer"><b>${esc(t.from)} → ${esc(t.to)}</b>
      <strong class="transfer-amount">${money(t.amount)}</strong>
        <button class="copy-amount" data-amount="${t.amount}" title="Sao chép số tiền" aria-label="Sao chép ${money(t.amount)}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <g><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/></g>
            <path class="tick" d="m4 12 5 5L20 6"/>
          </svg>
        </button>
      <label title="Đã chuyển"><input type="checkbox" value="${t.key}" ${done.has(t.key)?'checked':''} aria-label="Đã chuyển từ ${esc(t.from).replaceAll('"','&quot;')} đến ${esc(t.to).replaceAll('"','&quot;')}"></label></div>`).join('')||'<p>Chưa có khoản cần chuyển.</p>'}
    <details><summary>Số dư từng người</summary>${people.map((p,i)=>`<div class="row line">${esc(p)}<span class="${balances[i]<0?'pay':balances[i]>0?'receive':''}">${balances[i]<0?'Trả':balances[i]>0?'Nhận':''} ${money(Math.abs(balances[i]))}</span></div>`).join('')}</details>
    <br><button id="copy">Sao chép tổng kết</button></section></div>
    <br><p>Ai có đường dẫn này đều có thể xem, sửa hoặc xoá cuộc chia. Hãy lưu lại đường dẫn để mở trên thiết bị khác.</p><button id="share">Sao chép liên kết</button> <button class="error" id="delete">Xoá cuộc chia</button>`
  app.querySelector('#add').onclick = () => editExpense(group,expenses.length)
  const controls = app.querySelectorAll('button,.transfer input')
  for (const button of app.querySelectorAll('.copy-amount')) {
    let reset
    button.onclick = async () => {
      const amount = button.dataset.amount
      try {
        await navigator.clipboard.writeText(amount)
        button.classList.add('copied')
        button.title = 'Đã sao chép'
        clearTimeout(reset)
        reset = setTimeout(() => {
          button.classList.remove('copied')
          button.title = 'Sao chép số tiền'
        }, 1600)
      } catch {
        prompt('Sao chép số tiền cần chuyển', amount)
      }
    }
  }
  for (const box of app.querySelectorAll('.transfer input')) {
    box.onchange = async () => {
      controls.forEach(c=>c.disabled=true)
      const next = new Set(done)
      if (box.checked) next.add(box.value)
      else next.delete(box.value)
      try {
        const saved = await request('save',group.id,{...group,done:[...next]})
        Object.assign(group,saved)
        if (box.checked) done.add(box.value)
        else done.delete(box.value)
      } catch (error) {
        box.checked=done.has(box.value)
        alert(error.message)
      } finally {
        controls.forEach(c=>c.disabled=false)
      }
    }
  }
  app.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editExpense(group,Number(b.dataset.edit)))
  app.querySelector('#share').onclick = async e => {
    try { await navigator.clipboard.writeText(location.href); e.target.textContent='Đã sao chép' }
    catch { prompt('Liên kết cuộc chia',location.href) }
  }
  app.querySelector('#delete').onclick = () => {
    if (confirm('Xoá cuộc chia và tất cả khoản chi?')) {
      save(group,true).catch(e=>alert(e.message))
    }
  }
  app.querySelector('#copy').onclick = async event => {
    const lines = transfers.map(t=>`${done.has(t.key)?'✓ Đã chuyển':'Chưa chuyển'} · ${t.from} → ${t.to}  ${money(t.amount)}`)
    const summary = [title,'Tổng chi '+money(total),...(lines.length?lines:['Không cần chuyển tiền'])].join('\n')
    try { await navigator.clipboard.writeText(summary); event.target.textContent='Đã sao chép' }
    catch { prompt('Sao chép tổng kết',summary) }
  }
}

function render() {
  dialog.close()
  const [page,id] = location.hash.slice(1).split('/')
  if (page!=='chia-tien') {
    const tile = (href,title,desc,art) => `<a class="tile" href="${href}">
      <svg aria-hidden="true" viewBox="0 0 380 180" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
      <circle cx="190" cy="90" r="75" fill="#fff" opacity=".33" stroke="none"/>
      <path d="M72 50v20m-10-10h20m218 54v16m-8-8h16"/>${art}</svg>
      <div><h2>${title}<span>↗</span></h2><p>${desc}</p></div></a>`
    app.innerHTML = `<h1>GWTF Hub</h1><p>Góc chung của nhóm bạn</p><div class="grid hub-tiles">
      ${tile('/index.html','Thư viện truyện','Đọc truyện và cùng nhau bình luận.',
      '<path fill="currentColor" d="M113 61h154v80H113z"/><path fill="#fffaf0" d="M190 58Q160 37 120 47v81q40-10 70 11 30-21 70-11V47q-40-10-70 11v81"/><path d="M137 69q16-3 35 4m-35 15q16-3 35 4m36-19q18-7 34-4m-34 23q18-7 34-4"/>')}
      ${tile('#chia-tien','Chia tiền nhóm','Ghi khoản chi, xem ai cần chuyển cho ai.',
      '<g transform="rotate(-10 190 90)"><rect x="112" y="51" width="156" height="80" rx="9" fill="currentColor"/><rect x="112" y="42" width="156" height="80" rx="9" fill="#fffaf0"/><circle cx="190" cy="82" r="27"/><path d="M132 82h9m98 0h9"/></g><circle cx="241" cy="115" r="30" fill="#ffda83"/><path d="M228 115h26m-13-11v1m0 20v1"/>')}
      ${tile('/trips.html','Chuyến đi','Lưu ảnh, video và cảm nghĩ sau mỗi chuyến đi.',
      '<circle cx="231" cy="54" r="20" fill="#ffc577"/><path fill="#fffaf0" d="M94 134l70-100 70 100Z"/><path d="m139 70 16 6 10-11 10 11 15-5"/><path fill="#91bbac" d="m174 134 53-65 59 65Z"/><path d="M88 134h204m-186-17V78m-13 18 13-18 12 17"/>')}
      </div>`
    return
  }
  const group = groups.find(g=>g.id===id)
  if (group) return detail(group)
  app.innerHTML = `<a class="back" href="/">← GWTF Hub</a><div class="row"><h1>Chia tiền nhóm</h1>
    <button class="primary">+ Tạo cuộc chia tiền</button></div>
    <p>Các cuộc chia đã mở trên trình duyệt này. Dữ liệu được lưu trên máy chủ.</p>
    ${groups.map(g=>`<a class="entry row" href="#chia-tien/${g.id}"><span>${esc(g.title)}<br><small>${g.people.length} người · ${g.expenses.length} khoản chi</small></span><strong>${money(settle(g).total)} →</strong></a>`).join('')||'<section>Chưa có cuộc chia nào. Tạo cuộc chia và nhập tên các thành viên để bắt đầu.</section>'}`
  app.querySelector('button').onclick=createGroup
}
window.onhashchange=load
load()
