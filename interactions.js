const fs=require('node:fs');

const updateScript=`
  if redis.call('EXISTS', KEYS[1]) == 0 then
    redis.call('SET', KEYS[1], ARGV[2])
    for i = 4, #ARGV do
      redis.call('RPUSH', KEYS[2], ARGV[i])
    end
  end
  if ARGV[1] == 'like' then
    redis.call('INCR', KEYS[1])
  else
    redis.call('LPUSH', KEYS[2], ARGV[3])
  end
  return {redis.call('GET', KEYS[1]), redis.call('LRANGE', KEYS[2], 0, -1)}
`;

function createInteractions(file,env=process.env){
  const load=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  const item=(data,id)=>Object.hasOwn(data,id)?data[id]:{likes:0,comments:[]};
  const url=env.UPSTASH_REDIS_REST_URL||env.KV_REST_API_URL;
  const token=env.UPSTASH_REDIS_REST_TOKEN||env.KV_REST_API_TOKEN;
  const tcpUrl=env.REDIS_URL;
  if(!url&&!token&&!tcpUrl&&env.VERCEL!=='1')return {
    summaries(ids){
      const data=load();
      return ids.map(id=>{
        const {likes,comments}=item(data,id);
        return {likes,commentCount:comments.length};
      });
    },
    get(id){return item(load(),id)},
    update(id,action,comment){
      const data=load();
      const entry=item(data,id);
      if(action==='like')entry.likes++;
      else entry.comments.unshift(comment);
      Object.defineProperty(data,id,{value:entry,enumerable:true,configurable:true,writable:true});
      fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2));
      fs.renameSync(file+'.tmp',file);
      return entry;
    }
  };

  const seed=load();
  const prefix=env.REDIS_INTERACTIONS_PREFIX||'thuvientruyengwtf:interactions:v1';
  const keys=id=>[`${prefix}:{${id}}:likes`,`${prefix}:{${id}}:comments`];
  let client,connecting;
  async function getTcpClient(){
    if(!client){
      const {createClient}=require('redis');
      client=createClient({
        url:tcpUrl,
        disableOfflineQueue:true,
        socket:{connectTimeout:5000,reconnectStrategy:false}
      });
      client.on('error',error=>console.error('Redis connection:',error.code||error.name));
    }
    if(!client.isReady){
      connecting??=client.connect().finally(()=>{connecting=undefined});
      await connecting;
    }
    return client;
  }
  async function call(commands,pipeline=false){
    try{
      if(tcpUrl&&(!url||!token)){
        const connection=await getTcpClient();
        const send=command=>connection.sendCommand(command.map(String));
        return pipeline?await Promise.all(commands.map(send)):await send(commands);
      }
      if(!url||!token)throw Error('Missing Redis REST configuration');
      const endpoint=new URL(url);
      if(endpoint.protocol!=='https:')throw Error('Redis REST requires HTTPS');
      if(pipeline)endpoint.pathname=endpoint.pathname.replace(/\/$/,'')+'/pipeline';
      const response=await fetch(endpoint,{
        method:'POST',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(commands),
        signal:AbortSignal.timeout(8000)
      });
      if(!response.ok)throw Error('Redis REST returned HTTP '+response.status);
      const payload=await response.json();
      const results=pipeline?payload:[payload];
      if(results.some(record=>record.error||!Object.hasOwn(record,'result')))throw Error('Redis command failed');
      return pipeline?results.map(record=>record.result):payload.result;
    }catch(error){
      console.error('Redis interactions:',error.code||error.name);
      const unavailable=Error('Chưa kết nối được kho bình luận và lượt tim. Vui lòng thử lại sau.');
      unavailable.status=503;
      throw unavailable;
    }
  }
  const decode=([likes,comments])=>({likes:Number(likes),comments:comments.map(value=>JSON.parse(value))});
  return {
    async summaries(ids){
      if(!ids.length)return [];
      const results=await call(ids.flatMap(id=>{
        const [likes,comments]=keys(id);
        return [['GET',likes],['LLEN',comments]];
      }),true);
      return ids.map((id,index)=>{
        const likes=results[index*2];
        if(likes!==null)return {likes:Number(likes),commentCount:results[index*2+1]};
        const initial=item(seed,id);
        return {likes:initial.likes,commentCount:initial.comments.length};
      });
    },
    async get(id){
      const [likes,comments]=keys(id);
      const result=await call([['GET',likes],['LRANGE',comments,0,-1]],true);
      return result[0]===null?item(seed,id):decode(result);
    },
    async update(id,action,comment){
      const initial=item(seed,id);
      return decode(await call(['EVAL',updateScript,2,...keys(id),action,initial.likes,
        comment?JSON.stringify(comment):'',...initial.comments.map(value=>JSON.stringify(value))]));
    }
  };
}

module.exports=createInteractions;
