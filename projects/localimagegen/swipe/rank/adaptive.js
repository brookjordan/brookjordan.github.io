// Fit a regularized Bradley-Terry model to the whole history. Refit from
// scratch so undo, import and reload agree even for inconsistent choices.
function adaptiveRank(ids,history,hints=new Map(),workflows=new Map(),discarded=new Set()){
 const n=ids.length, index=new Map(ids.map((id,i)=>[id,i]))
 const prior=ids.map(id=>.4*Math.tanh((hints.get(id)||0)/3))
 const mean=prior.slice(), precision=new Float64Array(n), gradient=new Float64Array(n)
 const count=new Uint32Array(n), edges=[], rejected=[], compared=new Set()
 const components=ids.map((_,i)=>i)
 function root(i){
  while(components[i]!==i)i=components[i]=components[components[i]]
  return i
 }
 const pair=(a,b)=>Math.min(a,b)*n+Math.max(a,b)
 for(const answer of history){
  const order=answer.neither?answer.shown:answer
  const row=order.map(id=>index.get(id))
  if(row.length<2||row.length>4||row.includes(undefined)||new Set(row).size!==row.length)throw Error('Invalid ranking')
  if(answer.neither){
   if(row.length!==2)throw Error('Invalid rejection')
   compared.add(pair(...row))
   for(const i of row){count[i]++;rejected.push(i)}
   continue
  }
  for(const [j,a] of row.entries()){
   count[a]++
   for(const b of row.slice(j+1)){
    // A four-way answer supplies six related comparisons.
    edges.push([a,b,2/(row.length)])
    compared.add(pair(a,b))
    components[root(a)]=root(b)
   }
  }
 }
 // Damped diagonal Newton steps, unit Gaussian prior and logistic slope 1.5.
 for(let pass=0;pass<14;pass++){
  precision.fill(1)
  for(let i=0;i<n;i++)gradient[i]=prior[i]-mean[i]
  for(const [a,b,w] of edges){
   const loss=1/(1+Math.exp(1.5*(mean[a]-mean[b])))
   const change=1.5*w*loss, info=2.25*w*loss*(1-loss)
   gradient[a]+=change
   gradient[b]-=change
   precision[a]+=info
   precision[b]+=info
  }
  // Both fell below a neutral reference. Neither beat the other.
  for(const i of rejected){
   const p=1/(1+Math.exp(-1.5*mean[i]))
   gradient[i]-=1.5*p
   precision[i]+=2.25*p*(1-p)
  }
  let max=0
  for(let i=0;i<n;i++){
   const delta=.6*gradient[i]/precision[i]
   mean[i]+=delta
   max=Math.max(max,Math.abs(delta))
  }
  if(max<.0001)break
 }
 const variance=precision.map(x=>1/x)
 // Keep evidence from the full history, including wins against discarded
 // opponents. Only surviving pictures enter selection and rank estimates.
 const indices=Array.from(index.values()).filter(i=>!discarded.has(ids[i]))
 const remaining=indices.length
 // Stable tie breaking avoids favouring the original file order.
 const tie=ids.map(id=>{
  let h=2166136261
  for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619)
  return h>>>0
 })
 const ranked=indices.slice().sort((a,b)=>mean[b]-mean[a]||tie[a]-tie[b])
 const recent=new Set(history.slice(-2).flatMap(r=>r.neither?r.shown:r))
 const anchors=indices.slice().sort((a,b)=>count[a]-count[b]||variance[b]-variance[a]||
  Math.abs(prior[a])-Math.abs(prior[b])||tie[a]-tie[b])
 function choose(){
  for(const a of anchors){
   let best=-1,opponent
   for(const b of indices){
    if(a===b||compared.has(pair(a,b)))continue
    const p=1/(1+Math.exp(1.5*(mean[b]-mean[a])))
    // Local information gain proxy. Connect separate groups and keep
    // coverage balanced before refining already well-sampled pictures.
    let gain=p*(1-p)*(variance[a]+variance[b])
    if(count[b]>count[a])gain*=.25
    if(root(a)!==root(b))gain*=1.3
    if(recent.has(ids[b]))gain*=.7
    if(workflows.get(ids[a])===workflows.get(ids[b]))gain*=.96
    if(gain>best||(gain===best&&tie[b]<tie[opponent])){best=gain;opponent=b}
   }
   if(opponent!==undefined){
    const next=[ids[a],ids[opponent]]
    return (tie[a]^tie[opponent]^history.length)&1?next.reverse():next
   }
  }
  return []
 }
 // Sample approximate score uncertainty only when viewing the overview
 // or list. These are model estimates, not calibrated confidence bounds.
 let summary
 function estimate(){
  if(summary)return summary
  const samples=128, positions=ids.map(()=>[]), order=indices.slice(), draw=new Float64Array(n)
  let state=42719
  function random(){state=(Math.imul(1664525,state)+1013904223)>>>0;return (state+.5)/4294967296}
  for(let t=0;t<samples;t++){
   for(let i=0;i<n;i++)draw[i]=mean[i]+Math.sqrt(-2*variance[i]*Math.log(random()))*Math.cos(2*Math.PI*random())
   order.sort((a,b)=>draw[b]-draw[a])
   order.forEach((id,j)=>positions[id].push(j+1))
  }
  const ranges=new Map()
  positions.forEach((r,i)=>{
   r.sort((a,b)=>a-b)
   ranges.set(ids[i],[r[12],r[115]])
  })
  const stability=[10,50,100].filter(k=>k<=remaining).map(k=>{
   let retained=0
   for(const i of ranked.slice(0,k))for(const rank of positions[i])if(rank<=k)retained++
   return {k,percent:Math.round(100*retained/(samples*k))}
  })
  // Don't assign distinct places to pictures separated only by the tie breaker.
  const places=new Map()
  for(let first=0;first<remaining;){
   let end=first+1
   while(end<remaining&&mean[ranked[first]]-mean[ranked[end]]<1e-8)end++
   for(let j=first;j<end;j++)places.set(ids[ranked[j]],{rank:first+1,tied:end>first+1})
   first=end
  }
  summary={ranges,stability,places}
  return summary
 }
 return {next:choose(),list:()=>ranked.map(i=>ids[i]),estimate,
  remaining,covered:indices.filter(i=>count[i]>0).length,counts:new Map(ids.map((id,i)=>[id,count[i]]))}
}
