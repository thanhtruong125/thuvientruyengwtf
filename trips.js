const fs = require('node:fs')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const {pipeline} = require('node:stream/promises')
const env = process.env
const remote = !!(env.VERCEL || env.REDIS_URL || env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL)
const redis = require('./redis-client')()
const dir = path.join(__dirname,'.runtime','trips')
const privateBlob = !!env.BLOB_STORE_ID
const blob = privateBlob || !!env.BLOB_READ_WRITE_TOKEN
const types = {jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime'}
const maxSize = 200*1024*1024
const nonce = () => randomBytes(20).toString('hex')
const text = (value,max) => typeof value==='string' && value.trim() && value.length<=max
const key = id => 'gwtf:trips:v1:'+id

async function entries(id,firstOnly=false) {
  if (remote) {
    try {
      const rows = await redis(['LRANGE',key(id),0,firstOnly?0:-1])
      return rows.map(row=>JSON.parse(row))
    } catch { throw Object.assign(Error('Không đọc được chuyến đi từ Redis.'),{status:503}) }
  }
  const file = path.join(dir,id+'.jsonl')
  if (!fs.existsSync(file)) return []
  const rows = fs.readFileSync(file,'utf8').trim().split('\n')
  return (firstOnly?rows.slice(0,1):rows).map(row=>JSON.parse(row))
}

async function append(id,item) {
  const data = JSON.stringify({...item,time:Date.now()})
  if (remote) {
    try { await redis(['RPUSH',key(id),data]) }
    catch { throw Object.assign(Error('Không ghi được chuyến đi vào Redis.'),{status:503}) }
  } else {
    fs.mkdirSync(dir,{recursive:true})
    fs.appendFileSync(path.join(dir,id+'.jsonl'),data+'\n')
  }
}

function validTrip(b) {
  return text(b?.title,120) && (!b.date || (typeof b.date==='string' && /^\d{4}-\d\d-\d\d$/.test(b.date))) &&
    (b.description===undefined || (typeof b.description==='string' && b.description.length<=2000))
}

// Rows are only appended, so their list positions remain stable for older albums too.
async function replaceRow(id,index,old,next) {
  const before=JSON.stringify(old)
  const after=JSON.stringify({...next,version:(old.version||0)+1})
  if (remote) {
    const script=`
      if redis.call('LINDEX',KEYS[1],ARGV[1]) ~= ARGV[2] then return 0 end
      redis.call('LSET',KEYS[1],ARGV[1],ARGV[3])
      return 1`
    return redis(['EVAL',script,1,key(id),index,before,after])
  }
  const file=path.join(dir,id+'.jsonl')
  const rows=fs.readFileSync(file,'utf8').split('\n')
  if (rows[index]!==before) return false
  rows[index]=after
  fs.writeFileSync(file+'.tmp',rows.join('\n'))
  fs.renameSync(file+'.tmp',file)
  return true
}

async function attachment(id,name) {
  if (typeof name!=='string' || !/^[a-f0-9]{40}\.[a-z]+$/.test(name)) return null
  const type=types[name.split('.')[1]]
  if (!type) return null
  const video=type.startsWith('video/')
  if (blob) {
    const info=await require('@vercel/blob').head('trips/'+id+'/'+name)
    if (info.contentType!==type || info.size>maxSize) return null
    return privateBlob?{video,blobName:name}:{video,url:info.url}
  }
  if (env.VERCEL || !fs.existsSync(path.join(dir,id,name))) return null
  return {video,url:'/api/trips/'+id+'/'+name}
}

module.exports = async function trips(req,res,p,json,bodyJSON,serveFile) {
  const bad = message=>json(400,{error:message || 'Dữ liệu không hợp lệ.'})
  if (p==='/api/trips' && req.method==='POST') {
    const b = await bodyJSON(req,8192)
    if (!validTrip(b)) return bad()
    const id = nonce()
    await append(id,{title:b.title.trim(),date:b.date||'',description:b.description?.trim()||''})
    return json(201,{id})
  }
  const match = p.match(/^\/api\/trips\/([a-f0-9]{40})(?:\/(summary|order|edit|comment|token|media|[a-f0-9]{40}\.[a-z]+))?$/)
  if (!match) return json(404,{error:'Liên kết chuyến đi không hợp lệ.'})
  const [,id,action] = match
  const [trip,...items] = await entries(id,!!action && !['edit','order'].includes(action))
  if (!trip) return json(404,{error:'Không tìm thấy chuyến đi.'})
  const storage = blob?'blob':env.VERCEL?'missing':'local'
  if ((!action || action==='summary') && req.method==='GET') {
    const files = [trip.cover,...items].filter(item=>item?.blobName)
    if (files.length) {
      const {issueSignedToken,presignUrl} = require('@vercel/blob')
      const token = await issueSignedToken({operations:['get']})
      await Promise.all(files.map(async item=>{
        const pathname='trips/'+id+'/'+item.blobName
        item.url=(await presignUrl(token,{operation:'get',access:'private',pathname})).presignedUrl
      }))
    }
    return json(200,{trip,items,storage})
  }
  if (action?.includes('.') && storage==='local') {
    const type = types[action.split('.')[1]]
    if (!type) return bad()
    const file = path.join(dir,id,action)
    if (req.method==='GET' || req.method==='HEAD') {
      const stat = fs.statSync(file,{throwIfNoEntry:false})
      if (!stat) return json(404,{error:'Không tìm thấy tệp.'})
      return serveFile(req,res,file,type,stat.size)
    }
    if (req.method==='PUT') {
      const size = Number(req.headers['content-length'])
      if (!size || size>maxSize || req.headers['content-type']!==type) return bad('Tệp không hợp lệ hoặc lớn hơn 200 MB.')
      fs.mkdirSync(path.dirname(file),{recursive:true})
      await pipeline(req,fs.createWriteStream(file,{flags:'wx'}))
      return json(201,{})
    }
  }
  if (req.method!=='POST') return json(405,{error:'Yêu cầu không hợp lệ.'})
  const b = await bodyJSON(req,16384)
  if (action==='token') {
    if (privateBlob && b?.type==='blob.generate-presigned-url') {
      const pathname=b.payload?.pathname
      if (typeof pathname!=='string' || !pathname.startsWith('trips/'+id+'/') ||
          !/^[a-f0-9]{40}\.[a-z]+$/.test(pathname.slice(47))) return bad()
      const type=types[pathname.split('.')[1]]
      if (!type) return bad()
      const {handleUploadPresigned}=require('@vercel/blob/client')
      const {issueSignedToken}=require('@vercel/blob')
      const limits={maximumSizeInBytes:maxSize,allowedContentTypes:[type]}
      return json(200,await handleUploadPresigned({body:b,request:req,getSignedToken:async()=>({
        token:await issueSignedToken({pathname,operations:['put'],...limits}),
        urlOptions:{...limits,addRandomSuffix:false,allowOverwrite:false}
      })}))
    }
    const ext = Object.keys(types).find(k=>types[k]===b?.type)
    if (!ext) return bad('Định dạng tệp chưa được hỗ trợ.')
    if (storage==='missing') return json(503,{error:'Cần kết nối Vercel Blob để tải tệp.'})
    const name = nonce()+'.'+ext
    if (!blob) return json(200,{name})
    const pathname = 'trips/'+id+'/'+name
    if (privateBlob) return json(200,{name,pathname,private:true})
    const {generateClientTokenFromReadWriteToken} = require('@vercel/blob/client')
    const token = await generateClientTokenFromReadWriteToken({pathname,allowedContentTypes:[b.type],
      maximumSizeInBytes:maxSize,addRandomSuffix:false,validUntil:Date.now()+3600000})
    return json(200,{name,pathname,token})
  }
  if (action==='order') {
    const media=new Set()
    items.forEach((item,i)=>{if (item.url || item.blobName) media.add(i+1)})
    if (!Array.isArray(b?.order) || new Set(b.order).size!==b.order.length) return bad()
    if (b.version!==(trip.version||0) || b.order.length!==media.size ||
        !b.order.every(index=>media.has(index)) ||
        !await replaceRow(id,0,trip,{...trip,order:b.order})) {
      return json(409,{error:'Album đã thay đổi. Hãy tải lại trang trước khi sắp xếp tiếp.'})
    }
    return json(200,{version:b.version+1})
  }
  if (action==='edit') {
    const index=b?.index
    if (!Number.isSafeInteger(index) || index<0) return bad()
    const old=index===0?trip:items[index-1]
    if (!old || (index && !old.url && !old.blobName)) return bad()
    const conflict=()=>json(409,{error:'Nội dung đã thay đổi. Hãy tải lại trang trước khi sửa tiếp.'})
    if ((old.version||0)!==b.version) return conflict()
    const file=b.name?await attachment(id,b.name):null
    if (b.name && !file) return bad()
    let next
    if (index===0) {
      if (!validTrip(b) || file?.video) return bad()
      next={...old,title:b.title.trim(),date:b.date||'',description:b.description?.trim()||''}
      if (file) next.cover=file
      else if (b.removeCover===true) delete next.cover
    } else {
      if (typeof b.text!=='string' || b.text.length>2000) return bad()
      next={...(file||old),time:old.time,author:old.author,text:b.text.trim()}
    }
    if (!await replaceRow(id,index,old,next)) return conflict()
    return json(200,{})
  }
  if (!text(b?.author,60) || typeof b.text!=='string' || b.text.length>2000) return bad()
  const item = {author:b.author.trim(),text:b.text.trim()}
  if (action==='comment' && item.text) {
    await append(id,item)
  } else if (action==='media') {
    const file=await attachment(id,b.name)
    if (!file) return bad()
    await append(id,{...item,...file})
  } else return bad()
  return json(201,{})
}
