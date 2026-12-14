const redis = require('./redis-client')()
const script = `
local old = redis.call('GET',KEYS[1])
if old then
  if cjson.decode(old).version ~= tonumber(ARGV[1]) then return 0 end
elseif ARGV[1] ~= '0' then return 0 end
if ARGV[2] == '' then redis.call('DEL',KEYS[1])
else redis.call('SET',KEYS[1],ARGV[2]) end
return 1`

function validGroup(group) {
  const text = s => typeof s === 'string' && s.trim() && s.length <= 1000
  const {title,people,expenses} = group || {}
  if (!text(title) || !Array.isArray(people) || people.length < 2 ||
      !people.every(text) || !Array.isArray(expenses)) return false
  const person = i => Number.isInteger(i) && i >= 0 && i < people.length
  if (group.done !== undefined && (!Array.isArray(group.done) ||
      !group.done.every(k => typeof k === 'string' && /^\d+:\d+:[1-9]\d*$/.test(k)))) return false
  let total = 0
  return expenses.every(e => e && text(e.title) && person(e.payer) &&
    Number.isSafeInteger(e.amount) && e.amount > 0 && Number.isSafeInteger(total += e.amount) &&
    Array.isArray(e.members) && e.members.length && e.members.every(person) &&
    new Set(e.members).size === e.members.length)
}

module.exports = async function groups(body,json,call=redis) {
  const {id,action,group,version} = body || {}
  const invalid = () => json(400,{error:'Dữ liệu cuộc chia không hợp lệ.'})
  if (typeof id !== 'string' || !/^[a-f0-9]{48}$/.test(id)) return invalid()
  const key = 'gwtf:groups:v1:'+id
  try {
    if (action === 'get') return json(200,{group:JSON.parse(await call(['GET',key]))})
    if (!Number.isSafeInteger(version) || version < 0) return invalid()
    let next = null
    if (action === 'save' && validGroup(group)) {
      next = {...group,id,version:version+1}
    } else if (action !== 'delete' || !version) return invalid()
    const ok = await call(['EVAL',script,1,key,String(version),next?JSON.stringify(next):''])
    if (!ok) return json(409,{error:'Cuộc chia đã thay đổi hoặc bị xoá. Hãy tải lại trang trước khi sửa tiếp.'})
    return json(200,{group:next})
  } catch (error) {
    return json(503,{error:'Không kết nối được Redis. Vui lòng thử lại sau.'})
  }
}
