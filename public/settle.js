export function settle({people,expenses}) {
  const balances = people.map(() => 0)
  let total = 0
  for (const {amount,payer,members} of expenses) {
    total += amount
    if (!Number.isSafeInteger(total)) throw Error('Tổng số tiền quá lớn')
    balances[payer] += amount
    const share = Math.floor(amount / members.length)
    members.forEach((id,i) => {
      balances[id] -= share + Number(i < amount % members.length)
    })
  }
  const creditors = [], debtors = [], transfers = []
  balances.forEach((value,id) => {
    if (value) (value > 0 ? creditors : debtors).push({id,left:Math.abs(value)})
  })
  for (const list of [creditors,debtors]) list.sort((a,b) => a.left-b.left)
  while (debtors.length) {
    const from = debtors.at(-1), to = creditors.at(-1)
    const amount = Math.min(from.left,to.left)
    transfers.push({from:people[from.id],to:people[to.id],amount,key:[from.id,to.id,amount].join(':')})
    if (!(from.left -= amount)) debtors.pop()
    if (!(to.left -= amount)) creditors.pop()
  }
  return {total,balances,transfers}
}
