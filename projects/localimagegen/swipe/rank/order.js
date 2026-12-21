// Only compare unbeaten candidates. Replay legacy rankings of up to four trees
// as chains. Removing the sole remaining root proves the next place.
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
 // Prefer distinct workflows among equally small opponents.
 const next=candidates.slice(0,2)
 if(next.length===2&&workflows.get(next[0])===workflows.get(next[1])){
  const alternative=candidates.find(id=>size.get(id)===size.get(next[1])&&workflows.get(id)!==workflows.get(next[0]))
  if(alternative!==undefined)next[1]=alternative
 }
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
