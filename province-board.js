// Derive the shared borders and label anchors from the same odd-row hexes that paint the terrain.
export function provinceBoard(grid, cells, provinceAt){
  const groups=new Map(),owners=new Map(),r=grid.r;
  for(const {i} of cells){
    const row=Math.floor(i/grid.cols),col=i%grid.cols;
    const x=Math.sqrt(3)*r*(col+(row%2)/2),y=1.5*r*row;
    const name=provinceAt(i,x,y);
    if(!name)continue;
    owners.set(i,name);
    if(!groups.has(name))groups.set(name,{name,cells:[],edges:[],neighbors:new Set()});
    groups.get(name).cells.push({i,x,y,row,col});
  }
  const colors=['#b86548','#587b73','#82749b','#a88338','#698347','#4c7a98','#a76a79'];
  const regions=[...groups.values()].sort((a,b)=>b.cells.length-a.cells.length);
  for(const group of regions){
    let sx=0,sy=0;
    for(const cell of group.cells){
      const {x,y,row,col}=cell,p=row%2;
      sx+=x;sy+=y;
      const adjacent=[[p,-1],[1,0],[p,1],[p-1,1],[-1,0],[p-1,-1]];
      adjacent.forEach(([dc,dr],side)=>{
        const nc=col+dc,neighbor=nc>=0&&nc<grid.cols?owners.get((row+dr)*grid.cols+nc):null;
        if(!neighbor||neighbor===group.name)return;
        group.neighbors.add(neighbor);
        const a=side*Math.PI/3-Math.PI/2,b=a+Math.PI/3;
        group.edges.push([x,y,x+r*Math.cos(a),y+r*Math.sin(a),x+r*Math.cos(b),y+r*Math.sin(b)]);
      });
    }
    const mx=sx/group.cells.length,my=sy/group.cells.length;
    const score=c=>(c.x-mx)**2+(c.y-my)**2;
    group.count=group.cells.length;
    group.candidates=group.cells.slice().sort((a,b)=>score(a)-score(b)).slice(0,32);
    const used=new Set([...group.neighbors].map(name=>groups.get(name).color));
    group.color=colors.find(color=>!used.has(color))||colors[0];
  }
  return {regions,owners};
}
