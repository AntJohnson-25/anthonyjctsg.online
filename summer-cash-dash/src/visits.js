import * as T from "three";
import { G } from "./ctx.js";
import { S, earn, save } from "./state.js";
import { SPOTS } from "./town.js";
import { Batch,GEO } from "./batch.js";
import { world,marker,collide } from "./world.js";
import { Input } from "./input.js";
import { sfx } from "./audio.js";
import { toast,btn,panel,h } from "./ui.js";
import { npcs } from "./npcs.js";
import { buySupply } from "./hustles/lemonade.js";
import * as E from "./econ.js";
import { SHOPS,AISLES,shopScene,busScene,busRoom,BUS_ROWS,BUS_DOOR,BUS_DRIVER } from "./shoprooms.js";

// 2026-12-12 (user: "every store should be enterable"): walk straight through a store's front door to go in (the
// action button at the door still works). [door x, door z, outward normal x, z] on the outside wall. After you come
// out you're set down on the step facing the street, and the door only takes you back in once you've stepped away.
export const DOORS={market:[0,-7,0,1],toyswap:[-7,0,1,0],cards:[7,0,-1,0],antique:[9,34.5,0,-1],sports:[27,32,0,-1],shelter:[-48,32.45,0,-1]};
let doorArm=true;
export function doorWalk(pos,vx,vz){
  let near=null;
  for(const id in DOORS){
    const [x,z,nx,nz]=DOORS[id],d=Math.hypot(pos.x-x,pos.z-z);
    if(d<2.2)near=id;
    if(doorArm&&d<.78&&(vx*-nx+vz*-nz)>.55&&Math.abs((pos.x-x)*nz-(pos.z-z)*nx)<.62)return id;
  }
  if(!near)doorArm=true;
  return null;
}

// The outdoor position stays at the door. Autosave, map, friends and co-op all
// use real town coordinates. Only the room camera uses local coordinates.
export const STOPS=[
  ["Ball field",44,25.3],["Home", -49.7,-55.1],["Town square",0,-15.05],
  ["Pool",40,-25.1],["Happy Paws",-48,25.05],["Flea market",0,25.1]
];
export function busStops(){
  const b=new Batch();
  STOPS.forEach(([name,x,z],i)=>{
    marker("stop"+i,"🚌",x,3.75,z,"#ef8b0e").scale.setScalar(1.36);
    const pole=x+1.05;
    b.add(GEO.cyl8,pole,0,z,.066,2.18,.066,0x1d4059);
    b.add(GEO.cyl,pole,0,z,.175,.21,.175,0x31455e);
    b.box(pole,1.76,z,.889,.82,.135,0x193c58);
    for(const s of [-1,1]){
      const f=z+s*.079;
      b.box(pole,1.82,f,.78,.702,.028,0xffcd43);
      b.box(pole,2.003,f+s*.024,.49,.37,.028,0x193c58);
      b.box(pole,2.152,f+s*.046,.391,.154,.012,0xade6ee);
      for(const j of [-1,1])b.box(pole+j*.151,1.945,f+s*.023,.082,.114,.026,0x193c58);
    }
    world.colliders.push({c:true,x:pole,z,r:.17});
  });
  world.scene.add(b.build());
}
let active=null;
const cam=new T.PerspectiveCamera(51,1,.08,92);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const visitingShop=()=>!!active;
function begin(v){
  G.auto=G.guide=null;
  active=v;
  G.inStore=true;
  G.syncVisitRide();
  G.hud();
}
function ready(){
  if(G.job||G.fun||G.stand||G.swim||G.cutscene||G.evening||active){
    toast("Finish your activity first.",{icon:"⭐"});return false;
  }
  return true;
}
export function enterStore(id,trade){
  if(!ready())return;
  const order=S.daily.shopOrders?.[id];
  // 2026-12-12 (user: "let the cousin come into the stores with me too"): in behind you from the exit mat
  const cous=cousinAlong();
  begin({...shopScene(id),id,trade,x:0,z:1.86,yaw:Math.PI,order,elapsed:0,cous,cz:{x:.15,z:3.05,yaw:Math.PI,sp:0},trail:[{x:.15,z:3.05},{x:0,z:1.86}]});
  if(cous)G.cousinRiding=cous;
  toast("Walk up to the counter or explore the shelves.",{icon:SPOTS[id].icon});
}
export function leaveStore(stay){
  if(!active)return;
  const {scene,pets}=active,from=active;
  // Pet meshes share shapes with the rest of town, and Batch shares its shader.
  for(const d of pets){
    scene.remove(d.root);
    for(const m of d.root.children)if(m.isMesh){m.geometry.dispose();m.material.dispose()}
  }
  scene.traverse(o=>{
    if(!o.isMesh)return;
    o.geometry.dispose();
    if(o.material.isMeshBasicMaterial){o.material.map?.dispose();o.material.dispose()}
  });
  active=null;G.inStore=false;G.syncVisitRide();G.hud();
  Input.clear();
  if(G.player.hold&&G.player.holding==="seated"){G.player.holding=null;G.player.hold(null)}
  if(stay)return;
  // Out on the step (a store) or beside the bus door, facing away from the door.
  const D=from.id&&DOORS[from.id];
  if(D){
    doorArm=false;
    G.pos.x=D[0]+D[2]*1.3;G.pos.z=D[1]+D[3]*1.3;G.yaw=Math.atan2(D[2],D[3]);G.camYaw=G.yaw+Math.PI;
    G.player.root.position.set(G.pos.x,0,G.pos.z);G.player.root.rotation.y=G.yaw;
  }
  if(from.cous)cousinOff();   // out with you (store, parked bus, or a ride the map / the evening ended early)
}

// ---------------------------------------------------------------- inside the school bus
// The parked bus by the ball field: step in, walk the aisle, take a seat, ride. The driver sits up front.
// 2026-12-12 (user: "the cousin should be present ... when riding the bus and when entering the bus"): the cousin who's
// with you (the AI cousin, close by; not a real cousin playing over the net, who has their own way about) climbs aboard
// too. G.cousinRiding = her actor: cousin.js leaves her alone while it's set, and this file poses + animates her.
// In the parked bus she follows your trail down the aisle (cz = her local spot) and sits across the aisle in your row;
// on the ride she's in the seat beside you; when you get off she's right behind you.
function cousinAlong(){
  const C=G.cousinNear&&G.cousinNear();
  return C&&S.cousin&&S.cousin.driver!=="net"&&!(G.cousinOnLadder&&G.cousinOnLadder())?C.a:null;
}
function cousinSit(a,on){
  if(!a||!a.hold)return;
  if(on&&a.has?.("seated")){a.holding="seated";a.hold("seated")}else if(!on&&a.holding==="seated"){a.holding=null;a.hold(null)}
}
function cousinOff(){
  const a=G.cousinRiding;if(!a)return;
  G.cousinRiding=null;cousinSit(a,false);
  // a little behind you and to the side (not back in the doorway)
  const p={x:G.pos.x-Math.sin(G.yaw)*.5+Math.cos(G.yaw)*.9,z:G.pos.z-Math.cos(G.yaw)*.5-Math.sin(G.yaw)*.9};collide(p,.4);
  a.root.position.set(p.x,0,p.z);a.root.rotation.y=G.yaw;
}
export function enterBus(){
  if(!ready())return;
  const cous=cousinAlong();
  begin({...busRoom(),room:"bus",x:.3,z:4.15,yaw:Math.PI,seat:null,elapsed:0,cous,cz:{x:.72,z:4.7,yaw:Math.PI,sp:0},trail:[{x:.3,z:4.15}]});   // up the steps, facing down the aisle
  if(cous)G.cousinRiding=cous;
  toast("All aboard! Walk down the aisle and take a seat.",{icon:"🚌"});
}
const busFree=(x,z)=>{
  if(z< -5.62||z>5.36||Math.abs(x)>1.02)return false;
  if(z<3.62)return Math.abs(x)<.36;                         // the aisle between the seats
  if(z<3.76)return Math.abs(x)<.38;                         // past the barrier panels
  if(x< -.38&&z>4.45)return false;                          // the driver's seat
  if(Math.abs(x-.25)<.27&&z>4.86)return false;              // the fare box
  return z<5.42;
};
function busRidePanel(){
  const v=active;
  const p=panel({title:"Where to?",icon:"🚌",say:false});
  p.body.append(h("p",{class:"center"},"The driver can take you to any stop. The ride is free."));
  STOPS.forEach(([name],i)=>{
    if(i===0)return;
    p.body.append(btn(name,()=>{p.close();if(v===active)rideTo(i)},{icon:["⚾","🏠","🛒","🏊","🐾","⛺"][i]}));
  });
  if(v.seat)p.body.append(btn("Stand up",()=>{p.close();standUp(v)},{icon:"🧍"}));
}
function sitDown(v,z,s){
  v.seat={z,s};v.x=s*.79;v.z=z+.06;v.yaw=0;
  if(v.cous){v.cz.x=-s*.79;v.cz.z=z+.06;v.cz.yaw=0;v.cz.sp=0;v.cz.seat=true;cousinSit(v.cous,true)}   // across the aisle, same row
  if(G.player.hold&&G.player.has?.("seated")){G.player.holding="seated";G.player.hold("seated")}
  toast("Comfy! Tap the button to pick a stop.",{icon:"💺"});
}
function standUp(v){
  if(!v.seat)return;
  v.x=0;v.z=v.seat.z+.06;v.yaw=Math.PI;v.seat=null;
  if(v.cous){v.cz.x=0;v.cz.z=Math.min(4.4,v.z+.85);v.cz.yaw=Math.PI;v.cz.seat=false;v.trail=[{x:v.cz.x,z:v.cz.z},{x:v.x,z:v.z}];cousinSit(v.cous,false)}
  if(G.player.hold){G.player.holding=null;G.player.hold(null)}
}
function busAction(v,act){
  if(v.seat)return act("🚌","Ride somewhere",busRidePanel);
  const near=(x,z,r)=>Math.hypot(x-v.x,z-v.z)<r;
  if(near(BUS_DOOR.x,BUS_DOOR.z,.62))return act("🚪","Get off the bus",()=>leaveStore());
  if(near(BUS_DRIVER.x+.42,BUS_DRIVER.z-.2,.62))return act("🧢","Talk to the driver",busRidePanel);
  const row=BUS_ROWS.find(z=>Math.abs(v.z-z)<.42);
  if(row!==undefined&&Math.abs(v.x)<.4){
    // the side you're leaning toward (or the window side the camera sees best)
    const s=v.x>.06?1:v.x< -.06?-1:(BUS_ROWS.indexOf(row)%2?1:-1);
    return act("💺","Sit down",()=>sitDown(v,row,s));
  }
  return act("🧭","Bus guide",()=>{
    const p=panel({title:"School bus",icon:"🚌",say:false});
    p.body.append(h("p",{class:"center"},"Find a seat and sit down, or talk to the driver up front. The door is by the steps."));
    p.body.append(btn("Pick a stop",()=>{p.close();busRidePanel()},{icon:"🗺️"}));
    p.body.append(btn("Get off the bus",()=>{p.close();leaveStore()},{icon:"🚪"}));
  });
}

export function chooseStop(from){
  if(!ready())return;
  const p=panel({title:"Sunny Hollow shuttle",icon:"🚌",say:false});
  p.body.append(h("p",{class:"center"},"At "+STOPS[from][0]+" • Pick a free ride."));
  STOPS.forEach(([name],i)=>{
    if(from===i)return;
    p.body.append(btn(name,()=>{p.close();rideTo(i)},{icon:["⚾","🏠","🛒","🏊","🐾","⛺"][i]}));
  });
}
export function rideTo(i){
  const cous=active&&active.room==="bus"?active.cous:cousinAlong();
  if(active&&active.room==="bus")leaveStore(true);   // from your seat on the parked bus: off you go
  if(!ready())return;
  begin({...busScene(STOPS[i][0]),bus:true,to:i,elapsed:0,cous});
  if(cous){G.cousinRiding=cous;cousinSit(cous,true)}
  if(G.player.hold && G.player.has?.("seated")){G.player.holding="seated";G.player.hold("seated")}
}
function arrive(){
  const [name,x,z]=STOPS[active.to];
  G.pos.x=x;G.pos.z=z;collide(G.pos,.4);
  G.yaw=active.to===3?Math.PI:0;
  G.camYaw=G.yaw+Math.PI;
  G.player.root.position.set(G.pos.x,0,G.pos.z);
  leaveStore(true);cousinOff();sfx.yay();toast(name+" • All off!",{icon:"🚌"});
}
export function visitGoal(){
  const v=active;
  if(!v)return null;
  if(v.bus)return {text:"Next stop • "+STOPS[v.to][0],icon:"🚌"};
  if(v.room==="bus")return {icon:"🚌",text:v.seat?"Pick a stop and ride":"Take a seat or talk to the driver"};
  const id=v.id,order=v.order,items=SHOPS[id][3];
  if(order&&!order.paid)return {icon:"📋",text:order.next===2?"Take the order to the counter":"Find "+items[order.list[order.next]]+" • "+order.next+"/2"};
  return {icon:SPOTS[id].icon,text:SPOTS[id].name+" • "+(order?"Visit the counter":"Find two items for $3")};
}
function work(v){
  if(v.order)return;
  const a=Math.floor(Math.random()*4),b=(a+1+Math.floor(Math.random()*3))%4;
  const orders=S.daily.shopOrders ||= {};
  v.order=orders[v.id]={list:[a,b],next:0,paid:false};save();G.hud();
  toast("First find "+SHOPS[v.id][3][a]+".",{icon:"📋"});
}
function finish(v){
  if(v.order?.next!==2||v.order.paid)return;
  v.order.paid=true;earn(3,"jobs");save();G.hud();sfx.yay();
  toast("Order delivered! You earned $3.",{icon:"🎉"});
}
function counter(v){
  const shop=SPOTS[v.id],p=panel({title:shop.name,icon:shop.icon,say:false});
  const label=v.id==="market"?"Buy supplies":v.id==="shelter"?"Help the shelter":"Sell from my backpack";
  p.body.append(btn(label,()=>{p.close();v.trade()},{cls:"go",icon:shop.icon}));
  if(!v.order)p.body.append(btn("Help fill an order",()=>{p.close();work(v)},{sub:"Find two items for $3",icon:"📋"}));
  else if(v.order.paid)p.body.append(h("p",{class:"center"},"Thanks! Come back tomorrow for another order."));
  else if(v.order.next===2)p.body.append(btn("Deliver the order • $3",()=>{p.close();finish(v)},{icon:"✅"}));
  else p.body.append(h("p",{class:"center"},visitGoal().text));
  p.body.append(btn("Leave store",()=>{p.close();leaveStore()},{icon:"🚪"}));
}
const MARKET_SHELF=["lemons","sugar","cocoa","cups"];   // shoprooms.js SHOPS.market's shelves, in order
function shelf(v,j){
  const names=SHOPS[v.id][3];
  if(!v.order){work(v);return}
  const o=v.order;
  if(o.paid){toast(names[j]+" • Today's order is done!",{icon:"⭐"});return}
  if(o.list[o.next]!==j){toast(visitGoal().text,{icon:"📋"});return}
  o.next++;v.tags[j].position.y+=.13;save();G.hud();sfx.yay();
  toast("Got it! "+visitGoal().text,{icon:"✅"});
}

export function visitAction(){
  const v=active;if(!v)return null;
  const act=(icon,label,fn)=>({id:"shop-"+label,icon,label,act:()=>{if(v===active)fn()}});
  if(v.bus)return act("🔔","Ring bell • Get off",arrive);
  if(v.room==="bus")return busAction(v,act);
  const near=(x,z,r)=>Math.hypot(x-v.x,z-v.z)<r;
  if(near(0,3.39,1.16))return act("🚪","Go outside",leaveStore);
  if(near(0,-1.77,1.89))return act(SPOTS[v.id].icon,"At the counter",()=>counter(v));
  if(v.pets.length&&Math.abs(v.x)>2&&near(Math.sign(v.x)*3.6,1.87,1.01)){
    const i=v.x<0?0:1;
    return act("🐾","Play with "+(i?"Pepper":"Mochi"),()=>{
      v.trick={i,t:0};sfx.yay();toast(i?"Pepper rolls over!":"Mochi sits up!",{icon:"💕"});
    });
  }
  const j=AISLES.findIndex(([x,z])=>near(x,z+1.12,1.51));
  // the Corner Market's shelves sell the stand's supplies straight off the shelf (an order in progress comes first)
  if(j!==-1&&v.id==="market"&&!(v.order&&!v.order.paid)){
    const s=E.SUPPLIES[MARKET_SHELF[j]];
    return act(s.icon,"Buy "+s.name.toLowerCase()+" • $"+s.cost,()=>buySupply(MARKET_SHELF[j]));
  }
  if(j!==-1)return act("🛍️",v.order?SHOPS[v.id][3][j]:"Start an order • $3",()=>shelf(v,j));
  return act("🧭","Shop guide",()=>{
    const p=panel({title:SPOTS[v.id].name,icon:"🧭",say:false});
    p.body.append(h("p",{class:"center"},v.id==="market"?"Walk up to a shelf to buy lemons, sugar, cocoa or cups, or the back counter for kits, ice, cookies and upgrades.":"Walk to the back counter to "+(v.id==="shelter"?"give to the shelter.":"sell your finds.")));
    p.body.append(h("p",{class:"center"},"Back shelves • "+SHOPS[v.id][3].slice(0,2).join(" / ")),
      h("p",{class:"center"},"Front shelves • "+SHOPS[v.id][3].slice(2).join(" / ")));
    if(!v.order)p.body.append(btn("Start an order • $3",()=>{p.close();work(v)},{icon:"📋"}));
    p.body.append(btn("Go outside",()=>{p.close();leaveStore()},{icon:"🚪"}));
  });
}

// The cousin in a room: walk your trail and stop "gap" metres behind you (your trail is always somewhere you could
// walk, so she goes round the counters and shelves the way you did); standing still, she turns to face you.
function trailFollow(v,dt,gap,top){
  const c=v.cz,tr=v.trail,last=tr[tr.length-1];
  if(Math.hypot(v.x-last.x,v.z-last.z)>.06){tr.push({x:v.x,z:v.z});if(tr.length>240)tr.shift()}
  let want=tr[0],acc=0;
  for(let k=tr.length-1;k>0;k--){acc+=Math.hypot(tr[k].x-tr[k-1].x,tr[k].z-tr[k-1].z);if(acc>=gap){want=tr[k-1];break}}
  const dx=want.x-c.x,dz=want.z-c.z,d=Math.hypot(dx,dz),sp=d>.05?Math.min(top,d*3):0;
  if(sp){c.x+=dx/d*sp*dt;c.z+=dz/d*sp*dt;c.yaw=Math.atan2(dx,dz)}
  else{let dy=Math.atan2(v.x-c.x,v.z-c.z)-c.yaw;while(dy>Math.PI)dy-=Math.PI*2;while(dy<-Math.PI)dy+=Math.PI*2;c.yaw+=dy*Math.min(1,dt*4)}
  c.sp=sp;
}
export function stepVisit(dt){
  const v=active;
  if(!v)return;
  Input.look=Input.pitch=Input.zoom=0;
  v.elapsed+=dt;
  if(v.bus){
    G.player.update(dt,0);G.lastSpeed=0;
    if(v.cous)v.cous.update(dt,0);
    if(v.elapsed>=4.5)arrive();
    return;
  }
  if(v.room==="bus"){
    const d=npcs.driver;
    if(d){if(d.hold&&d.holding!=="seated"&&d.has?.("seated")){d.holding="seated";d.hold("seated")}d.update(dt,0)}
    const {x,y}=Input.move,m=Math.hypot(x,y),speed=v.seat?0:m>.15?2.2*Math.min(1,m):0;
    // the cousin: down the aisle on your trail (about a step behind), or sitting in your row
    if(v.cous){if(!v.cz.seat)trailFollow(v,dt,.85,2.3);v.cous.update(dt,v.cz.seat?0:v.cz.sp)}
    if(v.seat&&m>.6)standUp(v);
    else if(speed){
      // the walking camera looks up the bus toward the front (so you see your kid, the cousin behind and the driver):
      // up on the stick = toward the front, right = the camera's right (the bus's -x)
      const nx=v.x-x/m*dt*speed,nz=v.z+y/m*dt*speed;
      if(busFree(nx,v.z))v.x=nx;
      if(busFree(v.x,nz))v.z=nz;
      v.yaw=Math.atan2(-x,y);
    }
    G.lastSpeed=0;G.player.update(dt,speed);
    return;
  }
  const {x,y}=Input.move,m=Math.hypot(x,y),speed=m>.15?3.14*Math.min(1,m):0;
  if(speed){
    // Axis-separated contacts allow sliding along the counters on touch controls.
    const free=(x,z)=>!AISLES.some(([a,b])=>Math.abs(x-a)<1.56&&z>b-.75&&z<b+1.11)
      &&!(Math.abs(x)<2.21&&z< -1.49)&&!(Math.abs(x)>3.55&&z>2.34)
      &&!(v.pets.length&&Math.abs(x)>2.89&&Math.abs(z-1.87)<.64);
    const nx=clamp(v.x+x/m*dt*speed,-4.5,4.5),nz=clamp(v.z-y/m*dt*speed,-2.13,3.58);
    if(free(nx,v.z))v.x=nx;
    if(free(v.x,nz))v.z=nz;
    v.yaw=Math.atan2(x,-y);
  }
  G.lastSpeed=0;G.player.update(dt,speed);
  if(v.cous){trailFollow(v,dt,1.05,3.3);v.cous.update(dt,v.cz.sp)}   // the cousin shops along a step behind
  if(v.trick&&(v.trick.t+=dt)>1.7)v.trick=null;
  v.pets.forEach((dog,i)=>dog.update(dt,0,v.trick?.i===i?(i?"roll":"beg"):"sit"));
}
function borrow(root,scene,x,y,z,yaw){
  const parent=root.parent,was=root.visible,pos=root.position.clone(),rot=root.rotation.y;
  scene.add(root);root.visible=true;root.position.set(x,y,z);root.rotation.y=yaw;
  return ()=>{parent.add(root);root.visible=was;root.position.copy(pos);root.rotation.y=rot;root.updateMatrixWorld(true)};
}
export function drawVisit(renderer,aspect){
  const v=active,undo=[];
  cam.aspect=aspect;cam.updateProjectionMatrix();
  try{
    if(v.room==="bus"){
      // walking: from further down the aisle looking toward the front (your kid, the cousin behind, the driver);
      // seated: from the front looking back down the rows at the two of you
      if(v.seat){
        cam.position.set(.18,1.98,Math.min(4.75,v.z+1.75));   // (clear of the driver, who sits at x -.7 up front)
        cam.lookAt(v.x*.5,.95,v.z-1.6);
      }else{
        const cz=Math.max(-5.55,v.z-2.4);
        cam.position.set(v.x*.4,1.9+Math.max(0,-4.2-v.z)*.08,cz);
        cam.lookAt(v.x*.6,.9,v.z+1.5);
      }
      undo.push(borrow(G.player.root,v.scene,v.x,v.seat?.05:0,v.z,v.yaw));
      if(npcs.driver)undo.push(borrow(npcs.driver.root,v.scene,BUS_DRIVER.x,.05,BUS_DRIVER.z-.03,.55));
      if(v.cous)undo.push(borrow(v.cous.root,v.scene,v.cz.x,v.cz.seat?.05:0,v.cz.z,v.cz.yaw));
    }else if(v.bus){
      v.town.position.x=-v.elapsed*7.4;
      cam.position.set(1,1.79,Math.max(5,3.47/aspect));
      cam.lookAt(0,1.29,0);
      undo.push(borrow(G.player.root,v.scene,0,.083+.015*Math.sin(10*v.elapsed),-.5,Math.PI/2));
      if(v.cous)undo.push(borrow(v.cous.root,v.scene,-1.14,.083+.015*Math.sin(10*v.elapsed+.7),-.5,Math.PI/2));   // the seat beside you
    }else{
      const zoom=clamp(1/aspect,1,1.36),focus=v.x*(aspect<1?.88:.61);
      cam.position.set(focus,5.17*zoom,v.z*.62+5.47*zoom);
      cam.lookAt(focus,1.25,v.z*.66-1.02);
      undo.push(borrow(G.player.root,v.scene,v.x,.035,v.z,v.yaw));
      const keeper=npcs.keepers.find(a=>a.shopId===v.id);
      // 2026-12-12 (user): the shopkeeper waits behind the till, idle, turning to keep an eye on you
      if(keeper){
        const want=Math.atan2(v.x-.88,v.z+3.02);
        v.kYaw=(v.kYaw??0)+(clamp(want,-.75,.75)-(v.kYaw??0))*Math.min(1,.05);
        undo.push(borrow(keeper.root,v.scene,.88,0,-3.02,v.kYaw));
      }
      if(v.cous)undo.push(borrow(v.cous.root,v.scene,v.cz.x,.035,v.cz.z,v.cz.yaw));
      v.tags.forEach((tag,j)=>{
        const target=v.order?.list[v.order.next]===j;
        tag.scale.setScalar(target?1.09+.046*Math.sin(v.elapsed*5):1);
        tag.material.color.setHex(target?0xffea83:0xffffff);
      });
    }
    renderer.render(v.scene,cam);
  }finally{for(const restore of undo.reverse())restore()}
}
