module.exports=function createRedis(env=process.env){
  const url=env.UPSTASH_REDIS_REST_URL||env.KV_REST_API_URL;
  const token=env.UPSTASH_REDIS_REST_TOKEN||env.KV_REST_API_TOKEN;
  const tcpUrl=env.REDIS_URL;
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
      console.error('Redis:',error.code||error.name);
      const unavailable=Error('Chưa kết nối được kho bình luận và lượt tim. Vui lòng thử lại sau.');
      unavailable.status=503;
      throw unavailable;
    }
  }
  return call;
}
