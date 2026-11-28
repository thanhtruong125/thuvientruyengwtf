const http=require('http'),fs=require('fs'),path=require('path');
const crypto=require('crypto');
const config=JSON.parse(fs.readFileSync(path.join(__dirname,'data','config.json'),'utf8'));
const configuredPassword=process.env.ADMIN_PASSWORD??config.admin?.password;
if(typeof config.admin?.enabled!=='boolean'||(config.admin.enabled&&(typeof configuredPassword!=='string'||!configuredPassword.trim())))throw Error('Cấu hình admin không hợp lệ. Kiểm tra ADMIN_PASSWORD và data/config.json');
const password=config.admin.enabled?configuredPassword:null; const sessions=new Map(); const attempts=new Map();
const hash=s=>crypto.createHash('sha256').update(s).digest();
const token=req=>(req.headers.cookie||'').match(/(?:^|; *)admin_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const authorized=req=>Boolean(password && (sessions.get(token(req))||0)>Date.now());
const cookie=(value,age)=>`admin_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.ADMIN_SECURE==='1'?'; Secure':''}`;
async function bodyJSON(req,limit){let chunks=[],size=0;for await(const c of req.iterator({destroyOnReturn:false})){size+=c.length;if(size>limit){req.resume();const e=Error('File quá lớn');e.status=413;throw e}chunks.push(c)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{const e=Error('JSON không hợp lệ');e.status=400;throw e}}
const root=__dirname;
const storage=path.resolve(root,process.env.APP_DATA_DIR||'.runtime');
const runtime=path.join(storage,'library');
const storyDir=path.join(runtime,'stories');
const file=path.join(runtime,'interactions.json');
if(!fs.existsSync(runtime)){
  fs.mkdirSync(storage,{recursive:true});
  const staging=fs.mkdtempSync(path.join(storage,'.init-'));
  try{
    fs.cpSync(path.join(root,'stories'),path.join(staging,'stories'),{recursive:true});
    fs.copyFileSync(path.join(root,'data','interactions.json'),path.join(staging,'interactions.json'));
    fs.renameSync(staging,runtime);
  }finally{
    fs.rmSync(staging,{recursive:true,force:true});
  }
}
const load=()=>JSON.parse(fs.readFileSync(file,'utf8'));
const save=d=>{fs.writeFileSync(file+'.tmp',JSON.stringify(d,null,2));fs.renameSync(file+'.tmp',file)};
const catalog=()=>JSON.parse(fs.readFileSync(path.join(storyDir,'catalog.json'),'utf8'));
const donateQrConfigured=process.env.DONATE_QR_URL||config.donate?.qrUrl;
let donateQrUrl='';
if(typeof donateQrConfigured==='string'){
  if(/^\/(?!\/)[\w./-]+$/.test(donateQrConfigured)){
    donateQrUrl=donateQrConfigured;
  }else{
    try{
      const url=new URL(donateQrConfigured);
      if(url.protocol==='https:'&&!url.username&&!url.password)donateQrUrl=url.href;
    }catch{}
  }
}
const audioLimit=50*1024*1024;
const audioFormats={
  mp3:{type:'audio/mpeg',matches:b=>b.toString('ascii',0,3)==='ID3'||(b[0]===255&&(b[1]&224)===224)},
  m4a:{type:'audio/mp4',matches:b=>b.toString('ascii',4,8)==='ftyp'},
  wav:{type:'audio/wav',matches:b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE'}
};
function serveAudio(req,res,target,type,size){
  const headers={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'};
  let start=0,end=size-1;
  const range=req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if(range){
    const [,first,last]=range;
    start=first?Number(first):Math.max(0,size-Number(last));
    end=first&&last?Math.min(Number(last),size-1):size-1;
    if((!first&&!last)||start>=size||start>end){
      res.writeHead(416,{...headers,'Content-Range':`bytes */${size}`});
      return res.end();
    }
    headers['Content-Range']=`bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length']=end-start+1;
  res.writeHead(range?206:200,headers);
  if(req.method==='HEAD')return res.end();
  const stream=fs.createReadStream(target,{start,end});
  stream.on('error',()=>res.destroy());
  res.on('close',()=>stream.destroy());
  stream.pipe(res);
}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};
http.createServer(async(req,res)=>{const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};try{const u=new URL(req.url,'http://localhost'), p=decodeURIComponent(u.pathname);if(p.startsWith('/api/admin/')){
if(p==='/api/admin/status'&&req.method==='GET')return json(200,{enabled:!!password,authenticated:authorized(req),canHideStories:true,canUploadAudio:true});
if(p==='/api/admin/stories'&&req.method==='GET'){
  if(!authorized(req))return json(401,{error:'Cần đăng nhập Admin'});
  return json(200,catalog());
}
if(req.method!=='POST')return json(405,{error:'Method not allowed'});
if(req.headers['sec-fetch-site']==='cross-site'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(403,{error:'Request không hợp lệ'});
if(!password)return json(403,{error:'Admin chưa được bật'});
if(p==='/api/admin/login'){
const ip=req.socket.remoteAddress, now=Date.now();let a=attempts.get(ip);if(!a||a.until<now){a={count:0,until:now+60000};attempts.set(ip,a)}if(a.count>=8)return json(429,{error:'Thử lại sau 1 phút'});a.count++;
const b=await bodyJSON(req,4096);if(typeof b?.password!=='string'||!crypto.timingSafeEqual(hash(b.password),hash(password)))return json(401,{error:'Sai mật khẩu'});
attempts.delete(ip);for(const [k,v] of sessions)if(v<now)sessions.delete(k);sessions.delete(token(req));const t=crypto.randomBytes(32).toString('hex');sessions.set(t,now+8*3600000);res.setHeader('Set-Cookie',cookie(t,28800));return json(200,{ok:true});}
if(!authorized(req))return json(401,{error:'Cần đăng nhập Admin'});
if(p==='/api/admin/logout'){sessions.delete(token(req));res.setHeader('Set-Cookie',cookie('',0));return json(200,{ok:true});}
if(p==='/api/admin/upload'||p==='/api/admin/edit'){
const editing=p.endsWith('/edit');
// JSON can use six bytes per HTML byte; the cover is sent as base64.
const b=await bodyJSON(req,97*1024*1024+4*Math.ceil(audioLimit/3));const valid=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max;
if(!b||!valid(b.title,160)||!valid(b.genre,80)||!valid(b.description,1000)||(!editing||b.html!==undefined)&&!valid(b.html,15*1024*1024))return json(400,{error:'Thiếu thông tin hoặc HTML quá dài'});
const html=b.html===undefined?null:Buffer.from(b.html,'utf8');if(html&&html.length>15*1024*1024)return json(413,{error:'HTML tối đa 15 MB'});
let cover=null,ext='';if(b.cover){const m=typeof b.cover==='string'&&b.cover.match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);if(!m)return json(400,{error:'Ảnh không hợp lệ'});cover=Buffer.from(m[2],'base64');ext=m[1]==='jpeg'?'jpg':m[1];const ok=ext==='png'?cover.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):ext==='jpg'?cover[0]===255&&cover[1]===216:ext==='gif'?/^GIF8[79]a$/.test(cover.subarray(0,6).toString()):cover.toString('ascii',0,4)==='RIFF'&&cover.toString('ascii',8,12)==='WEBP';if(!ok||cover.length>5*1024*1024)return json(400,{error:'Ảnh sai định dạng hoặc vượt 5 MB'});}
const list=catalog(), old=editing?list.find(s=>s.id===b.id):null;if(editing&&!old)return json(404,{error:'Không tìm thấy truyện'});
const id=old?.id||crypto.randomUUID(), revision=crypto.randomUUID(),dir=storyDir,entry={...old,id,title:b.title.trim().normalize('NFC'),genre:b.genre.trim().normalize('NFC'),description:b.description.trim().normalize('NFC'),file:html?revision+'.html':old.file,cover:cover?revision+'.'+ext:old?.cover||''};
if(b.hidden!==undefined){
  if(typeof b.hidden!=='boolean')return json(400,{error:'Trạng thái ẩn không hợp lệ'});
  entry.hidden=b.hidden;
}
let audio;
if(b.audio===null){
  delete entry.audio;
}else if(b.audio!==undefined){
  const format=b.audio?.format;
  const data=b.audio?.data;
  if(typeof format!=='string'||!Object.hasOwn(audioFormats,format)||typeof data!=='string')
    return json(400,{error:'Chỉ hỗ trợ tệp MP3, M4A và WAV'});
  if(data.length>4*Math.ceil(audioLimit/3))return json(413,{error:'Âm thanh tối đa 50 MB'});
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    return json(400,{error:'Dữ liệu âm thanh không hợp lệ'});
  audio=Buffer.from(data,'base64');
  if(audio.length>audioLimit)return json(413,{error:'Âm thanh tối đa 50 MB'});
  if(audio.length<12||!audioFormats[format].matches(audio))
    return json(400,{error:'Nội dung tệp không khớp định dạng âm thanh'});
  entry.audio=revision+'.'+format;
}
const validPosition=value=>Number.isInteger(value)&&value>=0&&value<=100;
for(const key of ['coverX','coverY']){
  if(b[key]===undefined)continue;
  if(!validPosition(b[key]))return json(400,{error:'Vị trí ảnh bìa phải từ 0 đến 100'});
  entry[key]=b[key];
}
const cat=path.join(dir,'catalog.json'),created=[];
try{
  for(const [name,content] of [[entry.file,html],[entry.cover,cover],[entry.audio,audio]]){
    if(!content)continue;
    fs.writeFileSync(path.join(dir,name),content,{flag:'wx'});
    created.push(name);
  }
  fs.writeFileSync(cat+'.tmp',JSON.stringify(editing?list.map(s=>s.id===id?entry:s):[entry,...list],null,2));
  fs.renameSync(cat+'.tmp',cat);
}catch(e){for(const f of created)try{fs.unlinkSync(path.join(dir,f))}catch{}throw e}
return json(editing?200:201,entry);}
return json(404,{error:'Not found'});}
if(p==='/api/donate'&&req.method==='GET'){
  if(donateQrUrl)return json(200,{qrUrl:donateQrUrl});
  const localQr=['donate-qr.png','donate-qr.jpg','donate-qr.jpeg'].find(name=>
    fs.statSync(path.join(root,'public',name),{throwIfNoEntry:false})?.isFile());
  return json(200,{qrUrl:localQr?'/'+localQr:''});
}
const audioAsset=p.match(/^\/stories\/([\w-]+\.(mp3|m4a|wav))$/);
if(audioAsset&&(req.method==='GET'||req.method==='HEAD')){
  const [,name,format]=audioAsset;
  if(!catalog().some(s=>s.audio===name&&(!s.hidden||authorized(req))))return json(404,{error:'Not found'});
  const target=path.join(storyDir,name);
  const stat=fs.statSync(target,{throwIfNoEntry:false});
  if(!stat?.isFile()||!stat.size)return json(404,{error:'Not found'});
  return serveAudio(req,res,target,audioFormats[format].type,stat.size);
}
if(p==='/api/stories'&&req.method==='GET'){
const includeHidden=u.searchParams.get('includeHidden')==='1'&&authorized(req);
const d=load();return json(200,catalog().filter(s=>!s.hidden||includeHidden).map(s=>({...s,likes:d[s.id]?.likes||0,commentCount:d[s.id]?.comments?.length||0})))}
const m=p.match(/^\/api\/stories\/([a-zA-Z0-9_-]+)(?:\/(like|comment))?$/);if(m){const s=catalog().find(s=>s.id===m[1]);if(!s||(s.hidden&&!authorized(req)))return json(404,{error:'Không tìm thấy truyện'});if(req.method==='GET'&&!m[2])return json(200,{...s,...(load()[s.id]||{likes:0,comments:[]})});if(req.method!=='POST'||!m[2])return json(405,{error:'Method not allowed'});let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>16000)return json(413,{error:'Nội dung quá dài'})}let c;if(m[2]==='comment'){try{c=JSON.parse(body)}catch{return json(400,{error:'JSON không hợp lệ'})}if(typeof c.name!=='string'||typeof c.text!=='string'||!c.name.trim()||!c.text.trim()||c.name.length>60||c.text.length>2000)return json(400,{error:'Tên tối đa 60, bình luận tối đa 2000 ký tự'})}const d=load();const item=d[s.id]??={likes:0,comments:[]};if(m[2]==='like')item.likes++;else item.comments.unshift({name:c.name.trim(),text:c.text.trim(),time:new Date().toISOString()});save(d);return json(200,item)}
if(req.method!=='GET')return json(405,{error:'Method not allowed'});if(/^\/data(?:\/|$)/i.test(p))return json(404,{error:'Not found'});const isStoryAsset=p.startsWith('/stories/');const base=isStoryAsset?storyDir:path.join(root,'public');const rel=isStoryAsset?p.slice(9):p==='/'?'index.html':p.slice(1);const target=path.resolve(base,rel);if(!target.startsWith(base+path.sep)||!mime[path.extname(target)]||!fs.existsSync(target)||!fs.statSync(target).isFile())return json(404,{error:'Not found'});if(isStoryAsset&&!authorized(req)){
  const name=path.relative(base,target).toLowerCase();
  const entries=catalog();
  const usesAsset=story=>[story.file,story.cover].some(asset=>asset?.toLowerCase()===name);
  if(entries.some(s=>s.hidden&&usesAsset(s))&&!entries.some(s=>!s.hidden&&usesAsset(s)))return json(404,{error:'Not found'});
}
res.writeHead(200,{'Content-Type':mime[path.extname(target)],'X-Content-Type-Options':'nosniff',...(isStoryAsset?{'Cache-Control':'private, no-cache','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:"}:{})});fs.createReadStream(target).pipe(res)}catch(e){console.error(e);if(!res.headersSent)json(e.status||500,{error:e.status?e.message:'Lỗi máy chủ'});else res.end()}}).listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('http://localhost:'+(process.env.PORT||3000)));
