// Only compare unbeaten candidates. Each answer joins up to four trees
// into a chain. Removing the sole remaining root proves the next place.
function tournament(ids, history, scores=new Map(), workflows=new Map()){
 const priority=id=>scores.get(id)||0
 const children=new Map(ids.map(id=>[id,[]])),roots=new Set(ids),size=new Map(ids.map(id=>[id,1]))
 const settled=[]
 function advance(){
  while(roots.size===1){
   const [winner]=roots
   roots.delete(winner)
   settled.push(winner)
   for(const id of children.get(winner))roots.add(id)
  }
 }
 advance()
 for(const order of history){
  if(order.length<2||order.length>4||new Set(order).size!==order.length||order.some(id=>!roots.has(id)))throw Error('Invalid order')
  for(let j=order.length-1;j>0;j--){
   const id=order[j],parent=order[j-1]
   roots.delete(id)
   children.get(parent).push(id)
   size.set(parent,size.get(parent)+size.get(id))
  }
  advance()
 }
 const candidates=[...roots].sort((a,b)=>size.get(a)-size.get(b)||priority(b)-priority(a))
 const next=[],seen=new Set()
 for(const id of candidates){
  if(next.length===4)break
  if(!seen.has(workflows.get(id))){seen.add(workflows.get(id));next.push(id)}
 }
 for(const id of candidates)if(next.length<4&&!next.includes(id))next.push(id)
 function list(){
  const pending=[...roots],out=settled.slice()
  while(pending.length){
   pending.sort((a,b)=>size.get(a)-size.get(b)||priority(a)-priority(b))
   const id=pending.pop()
   out.push(id)
   pending.push(...children.get(id))
  }
  return out
 }
 return {settled,next,list,remaining:roots.size}
}
