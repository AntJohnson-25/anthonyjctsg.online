// Sunny Hollow shops. Art and shelf orders share the same inventory.
import * as T from "three";
import {Batch,GEO,SURF} from "./batch.js";
import {makeDog} from "./actors.js";
import {SPOTS} from "./town.js";

export const SHOPS={
  // 2026-12-12: the stand's supplies, straight off the shelf (visits.js MARKET_SHELF): lemons, sugar, cocoa mix, cups
  market:[0x087667,0xf49b41,"Fresh picks",["Lemons","Sugar","Cocoa","Cups"]],
  toyswap:[0xb54671,0xffbf39,"Play it forward",["Teddies","Trains","Robots","Blocks"]],
  cards:[0x413592,0x1ac6bd,"Shuffle & play",["Cards","Dice","Games","Comics"]],
  antique:[0x633a38,0xd2a152,"Treasures & curios",["Clocks","Lamps","Vases","Books"]],
  sports:[0x164c76,0xf7723d,"Team gear",["Basketballs","Tennis","Bats","Weights"]],
  shelter:[0x147b8d,0xf47660,"Meet the pets",["Biscuits","Toys","Bowls","Towels"]]
};
export const AISLES=[[-3.4,-3.26],[3.4,-3.26],[-3.52,.26],[3.52,.26]];
const ink=0x263348, paper=0xfff5db,oak=0xb47448,gold=0xf5b536,blue=0x509cea,red=0xe55145,leaf=0x60ac46;
const sides=[-1,1];
function kit(scene){
  const b=new Batch();
  const box=(...args)=>b.box(...args);
  const oval=(x,y,z,r,c,h=r,d=r)=>b.add(GEO.ball,x,y,z,r,h,d,c);
  const tube=(x,y,z,r,h,c)=>b.add(GEO.cyl,x,y,z,r,h,r,c);
  const sign=(text,x,y,z,w,h,bg,fg=paper,tilt=0)=>{
    const cv=document.createElement("canvas");cv.width=768;cv.height=Math.round(768*h/w);
    const g=cv.getContext("2d"),hex=c=>"#"+c.toString(16).padStart(6,"0");
    g.fillStyle=hex(bg);g.fillRect(0,0,768,cv.height);
    g.strokeStyle=hex(fg);g.lineWidth=4;g.strokeRect(9,9,750,cv.height-18);
    g.fillStyle=hex(fg);g.textAlign="center";g.textBaseline="middle";
    g.font="900 "+Math.round(cv.height*.64)+"px Trebuchet MS, sans-serif";
    g.fillText(text,384,cv.height*.52,697);
    const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    m.position.set(x,y,z);m.rotation.x=tilt;scene.add(m);return m;
  };
  function finish(){
    scene.add(b.build());
    const key=new T.DirectionalLight(0xffe4bb,1.84);
    key.position.set(4,7,3);
    scene.add(key,new T.HemisphereLight(0xfff9ea,0xc59985,1.94));
  }
  return {box,oval,tube,sign,b,finish};
}

function stock(k,item,x,y,z,i){
  const {box,oval,tube,b}=k, c=[red,blue,gold,leaf][i%4];
  if(item==="Lemons"||item==="Apples"){
    for(let j=0;j<4;j++){
      const a=x+(j%2-.5)*.21, t=y+.113+Math.floor(j/2)*.125,u=z+(j<2?.062:-.081);
      oval(a,t,u,.112,item==="Lemons"?0xffda14:red,.106,.105);
      oval(a+.032,t+.106,u,.06,leaf,.024,.03);
    }
  }else if(item==="Teddies"||item==="Toys"){
    const fur=i%2?0x93552c:0xd89756;
    oval(x,y+.15,z,.127,fur,.151);oval(x,y+.329,z,.149,fur,.131);
    for(const s of sides){
      oval(x+s*.112,y+.431,z,.054,fur);
      oval(x+s*.052,y+.35,z+.122,.019,ink);
      oval(x+s*.118,y+.068,z+.08,.067,fur);
    }
    oval(x,y+.29,z+.121,.066,paper,.045,.04);oval(x,y+.302,z+.16,.018,ink);
    box(x,y+.199,z+.111,.18,.049,.043,c);
  }else if(item==="Trains"){
    box(x,y+.09,z,.43,.105,.21,c);box(x-.11,y+.19,z,.176,.192,.21,red);
    box(x-.11,y+.38,z,.22,.029,.24,ink);tube(x+.122,y+.195,z,.047,.137,ink);
    for(const s of sides)oval(x+s*.132,y+.077,z+.098,.075,ink,.075,.04);
  }else if(item==="Robots"){
    box(x,y+.071,z,.214,.189,.162,c);box(x,y+.275,z,.278,.154,.18,ink);
    for(const s of sides){
      oval(x+s*.061,y+.357,z+.09,.025,0x9af5ff);
      box(x+s*.146,y+.068,z,.06,.18,.09,0x9db6bc);
      box(x+s*.074,y,z,.11,.077,.2,ink);
    }
    tube(x,y+.42,z,.012,.065,ink);oval(x,y+.485,z,.028,red);
  }else if(item==="Clocks"){
    box(x,y,z,.34,.26,.18,0x6a3920);
    oval(x,y+.26,z,.17,0x6a3920,.17,.09);oval(x,y+.24,z+.094,.134,paper,.134,.019);
    box(x,y+.236,z+.119,.014,.104,.01,ink);box(x+.036,y+.24,z+.12,.085,.011,.01,ink);
    box(x,y+.012,z,.4,.036,.245,gold);
  }else if(item==="Lamps"||item==="Vases"){
    tube(x,y,z,.135,.026,gold);
    if(item==="Lamps"){
      tube(x,y,z,.02,.303,gold);b.add(GEO.cone,x,y+.25,z,.19,.235,.19,c);
    }else{
      oval(x,y+.164,z,.161,c,.173);tube(x,y+.265,z,.076,.14,c);tube(x,y+.4,z,.097,.026,gold);
    }
  }else if(item==="Basketballs"||item==="Tennis"){
    const r=item==="Tennis"?.12:.193;
    oval(x,y+r,z,r,item==="Tennis"?0xbada42:0xf67e21);
    oval(x,y+r,z,r*1.016,ink,.011,r*1.016);
    oval(x,y+r,z,.011,ink,r*1.016,r*1.016);
  }else if(item==="Bats"||item==="Weights"){
    if(item==="Bats")for(const s of sides){
      tube(x+s*.06,y,z,.025,.26,ink);tube(x+s*.06,y+.18,z,.048,.334,oak);
    }else{
      box(x,y+.11,z,.4,.05,.05,0xabb9c2);
      for(const s of sides)oval(x+s*.139,y+.132,z,.075,ink,.13,.13);
    }
  }else if(item==="Sugar"){
    for(const s of sides){   // two paper sacks, folded tops
      box(x+s*.1,y,z,.17,.3,.13,paper);box(x+s*.1,y+.3,z,.15,.05,.1,0xf2e6c7);
      box(x+s*.1,y+.14,z+.066,.13,.08,.006,0xff8fab);
    }
  }else if(item==="Cocoa"){
    for(const s of sides){   // two tins of cocoa mix
      tube(x+s*.1,y,z,.08,.26,0x7b4a2d);tube(x+s*.1,y+.26,z,.083,.03,red);
      box(x+s*.1,y+.12,z+.079,.09,.08,.006,paper);
    }
  }else if(item==="Cups"){
    for(const s of sides)for(let j=0;j<5;j++){   // two stacks of paper cups
      tube(x+s*.1,y+j*.055,z,.062+j*.002,.1,j%2?paper:red);
    }
  }else if(item==="Bowls"||item==="Cookies"){
    for(let j=0;j<3;j++){
      tube(x,y+j*.092,z,.178,.087,item==="Cookies"?oak:c);
      tube(x,y+j*.092+.084,z,.146,.01,item==="Cookies"?0xdca362:paper);
      if(item==="Cookies")for(let a=0;a<5;a++)tube(x+.103*Math.cos(2.51*a),y+j*.092+.093,z+.107*Math.sin(2.51*a),.023,.012,0x5a3022);
    }
  }else if(item==="Dice"||item==="Blocks"){
    for(let j=0;j<3;j++){
      const a=x+(j===2?0:j===0?-.104:.104),t=y+(j===2?.2:0);
      box(a,t,z,.188,.19,.19,j===1?ink:c);
      for(let p=0;p<=j;p++)oval(a+(p-j/2)*.054,t+.092+(p-j/2)*.048,z+.097,.018,paper);
    }
  }else if(item==="Towels"||item==="Books"||item==="Games"){
    for(let j=0;j<4;j++){
      box(x,y+j*.094,z,.389,.086,.272,[blue,c,paper,red][j]);
      box(x,y+j*.094+.026,z+.138,.253,.027,.006,gold);
    }
  }else{
    box(x,y,z,.276,.381,.187,item==="Milk"?paper:c);
    box(x,y+.261,z+.097,.275,.057,.01,item==="Milk"?blue:ink);
    oval(x,y+.146,z+.1,.078,item==="Milk"?blue:paper,.077,.012);
    if(item==="Milk")tube(x,y+.38,z,.053,.043,blue);
    else oval(x,y+.146,z+.114,.038,gold,.04,.01);
  }
}

export function shopScene(id){
  const scene=new T.Scene(),k=kit(scene),{b,box,oval,tube,sign,finish}=k;
  const [base,pop,subtitle,items]=SHOPS[id];
  const dark=id==="antique",tile=id==="shelter"||id==="market";
  scene.background=new T.Color(dark?0x483641:0xaccfcf);
  // Cutaway with a parquet or tiled floor and a runner over the centre aisle.
  box(0,-.19,0,10.5,.16,8.6,ink);
  b.as(tile?SURF.paint:SURF.wood);
  for(let i=0;i<16;i++)for(let j=0;j<10;j++){
    box(j-4.5,-.036,i*.5-3.75,.993,.036,.493,
      (tile?[0xffefd5,0xf4dcc6]:dark?[0xb78658,0xa6734c]:[0xe3b781,0xefc694])[(i+j)%2]);
  }
  b.as(SURF.paint);
  box(0,0,.46,3.64,.01,4.28,base);box(0,.01,.46,3.48,.01,4.12,pop);
  box(0,.02,.46,3.36,.01,4,base);
  for(const s of sides)for(let j=0;j<14;j++)box(1.5*s,.031,-1.3+.269*j,.082,.004,.082,paper,.785);
  box(0,0,-4.05,10.2,3.94,.16,dark?0x427062:paper);
  for(const s of sides){
    box(s*5.03,0,0,.16,2.74,8,paper);
    box(s*4.93,0,0,.08,.88,8,base);box(s*4.91,.88,0,.115,.07,8,pop);
    for(let j=0;j<3;j++){
      const z=-2.53+j*2.55;
      box(s*4.914,1.17,z,.076,1.32,2.21,base);
      box(s*4.866,1.25,z,.039,1.16,2.048,0x9ad8e5);
      box(s*4.828,1.23,z,.049,1.24,.058,paper);
      box(s*4.821,1.12,z,.277,.084,2.27,oak);
      box(s*4.828,1.94,z,.059,.05,2.058,paper);
    }
  }
  for(let j=0;j<25;j++)box(-4.8+j*.4,3.46,-3.79,.399,.4,.45,j%2?base:pop);
  box(0,2.43,-3.854,4.96,.91,.17,base);
  sign(SPOTS[id].name,0,2.947,-3.76,4.81,.655,base);
  sign(subtitle.toUpperCase(),0,2.482,-3.749,2.37,.29,pop,ink);
  for(const s of sides){
    tube(1.72*s,2.756,-2.48,.024,1.25,ink);
    b.add(GEO.cone,1.72*s,2.59,-2.48,.37,.39,.37,base);
    oval(1.72*s,2.606,-2.48,.209,0xffe8a8,.122);
    const light=new T.PointLight(0xffddab,3.9,6);light.position.set(1.72*s,2.34,-2.4);scene.add(light);
  }
  // A woven shop emblem and matching display trim.
  const disc=(x,z,r,y,color)=>tube(x,y,z,r,.002,color);
  if(id==="sports"){
    for(const s of sides){
      box(s*1.18,.036,.46,.046,.005,3.88,paper);
      box(0,.036,.46+s*1.92,2.35,.005,.044,paper);
      box(0,.036,.46+s*1.54,.76,.005,.74,pop);
    }
    box(0,.036,.46,2.37,.005,.027,paper);
    disc(0,.46,.582,.042,paper);disc(0,.46,.52,.046,pop);
  }else if(id==="shelter"){
    for(let i=0;i<4;i++){
      const x=i%2?.43:-.43,z=i*.81-.736;
      disc(x,z,.18,.036,paper);
      for(let j=-1;j<=1;j++)disc(x+j*.144,z-.263+.06*Math.abs(j),.066,.036,paper);
    }
  }else if(id==="market"){
    for(let i=-5;i<=5;i++)box(0,.034,.46+i*.325,2.61,.003,.022,0x65a473);
    oval(0,.046,.46,.584,gold,.01,.804);
    oval(.323,.061,-.19,.345,leaf,.009,.149);
  }else if(id==="cards"){
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)box((i-1)*.78,.034,.46+(j-1)*.78,.717,.003,.717,(i+j)%2?0x654fbc:pop);
    for(const s of sides)for(let i=0;i<6;i++)box(4.78*s,.21,i*1.22-3,.033,.47,.48,i%2?pop:0xf992d7);
  }else if(id==="toyswap"){
    for(let j=0;j<6;j++){
      const f=j%2?2:1;
      for(let i=0;i<f;i++)box((i-(f-1)/2)*.684,.034,-1.11+j*.619,.64,.005,.567,[gold,blue,leaf,paper][(j+i)%4]);
    }
    for(const s of sides)for(let i=0;i<3;i++){
      const x=4.4*s+i*.152*s;
      tube(x,0,-3.11,.01,2.35+.21*i,ink);oval(x,2.54+.212*i,-3.11,.218,[blue,red,gold][i],.29);
    }
  }else{
    for(let j=-3;j<=3;j++)for(let i=-2;i<=2;i++)box(i*.49,.035,.46+j*.49,.264,.003,.264,(i+j)%2?pop:0x8c4941,.785);
    for(const s of sides)for(let i=0;i<9;i++){
      box(4.777*s,.956,-3.7+i*.889,.172,1.762,.24,i%2?0x9d4142:0x7e3537);
      box(4.777*s,1.59,-3.7+i*.889,.2,.067,.267,gold);
    }
  }
  // Ground contact remains visible on devices with shadow maps disabled.
  const shadowMap=document.createElement("canvas");shadowMap.width=128;shadowMap.height=64;
  const ctx=shadowMap.getContext("2d");
  const glow=ctx.createRadialGradient(64,32,4,64,32,32);
  glow.addColorStop(0,"rgba(50,25,19,.6)");glow.addColorStop(1,"rgba(50,25,19,0)");
  ctx.scale(2,1);ctx.translate(-32,0);ctx.fillStyle=glow;ctx.fillRect(32,0,64,64);
  const shade=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowMap),transparent:true,depthWrite:false});
  for(const [x,z] of [...AISLES,[0,-2.26]]){
    const spot=new T.Mesh(new T.PlaneGeometry(x?3.84:5.42,2.44),shade);
    spot.rotation.x=-Math.PI/2;spot.position.set(x,.046,z+.27);scene.add(spot);
  }
  // Checkout, till, receipt slot, payment keys, shopping bags.
  box(0,0,-2.26,3.62,1.01,.83,base);
  for(let i=0;i<22;i++)box(-1.68+i*.16,.089,-1.836,.042,.88,.033,dark?oak:pop);
  box(0,1.01,-2.26,3.82,.103,.97,dark?oak:paper);
  sign(id==="market"?"CHECKOUT":id==="shelter"?"PET CARE":"TRADE HERE",0,.563,-1.797,1.76,.411,base);
  box(.88,1.116,-2.267,.64,.17,.42,ink);
  box(.88,1.285,-2.33,.52,.296,.098,ink);
  sign("OPEN",.88,1.426,-2.274,.444,.19,0x12655b);
  for(let j=0;j<5;j++)box(.7+j*.09,1.286,-2.121,.059,.015,.062,j===4?pop:paper);
  for(let j=0;j<3;j++){
    const x=-1.36+j*.34;
    box(x,1.113,-2.22,.31,.366,.19,j%2?pop:base);
    for(const s of sides)tube(x+s*.067,1.47,-2.22,.012,.1,ink);
    box(x,1.561,-2.22,.15,.022,.022,ink);
  }
  const tags=[];
  AISLES.forEach(([x,z],j)=>{
    const rows=j<2?3:2;
    box(x,0,z,2.33,rows*.651+.21,.83,base);
    for(let row=0;row<rows;row++){
      const y=.213+row*.651;
      box(x,y,z+.32,2.39,.065,.898,oak);
      for(let i=0;i<4;i++){
        const px=x-.825+i*.55,py=y+.066,pz=z+.557+.019*Math.sin(i*7+row*3);
        if(id==="market"&&j<2){
          box(px,py,pz,.543,.039,.396,oak);
          box(px,py,pz+.198,.541,.088,.018,0xdba978);
          for(const s of sides)box(px+s*.25,py,pz,.028,.102,.399,oak);
        }
        stock(k,items[j],px,py+(id==="market"&&j<2 ? .04 : 0),pz,i+row);
      }
      box(x,y,z+.772,2.39,.064,.023,pop);
    }
    const top=rows*.651+.207;
    box(x,top,z+.18,2.47,.084,1.05,pop);
    for(const s of sides){
      box(x+s*1.166,.073,z+.414,.073,top-.075,.719,dark?oak:base);
      box(x+s*1.166,.079,z+.783,.068,top-.085,.028,pop);
      box(x+s*.868,top+.078,z+.412,.039,.215,.036,ink);
    }
    if(id==="market"&&j<2){
      for(let k=0;k<9;k++){
        const bx=x-1.07+k*.266;
        box(bx,top+.538,z+.32,.265,.135,.796,k%2?paper:base);
        oval(bx,top+.534,z+.72,.132,k%2?paper:base,.109,.027);
      }
    }
    tags.push(sign(items[j],x,top+.247,z+.814,1.93,.435,base));
  });
  for(const s of sides){
    const x=4.25*s;
    tube(x,0,3,.34,.58,oak);tube(x,.52,3,.391,.109,pop);
    for(let j=0;j<8;j++)b.add(GEO.ball,x+.177*Math.sin(j*2.4),.896,3+.182*Math.cos(j*2.4),.113,.442,.125,j%2?leaf:0x35734b,j*2.4,.61);
  }
  sign("EXIT",0,.041,3.35,1.79,.595,ink,paper,-Math.PI/2);
  const pets=[];
  if(id==="shelter"){
    for(const s of sides){
      const dog=makeDog(s<0?0xd49561:0x3d3d3d,1.03);
      dog.root.position.set(s*3.61,.09,1.876);dog.root.rotation.y=-s*.78;
      scene.add(dog.root);pets.push(dog);
      oval(s*3.61,.044,1.876,.747,pop,.091,.54);
    }
  }
  finish();return {scene,tags,pets};
}

// Side cutaway of the shuttle. A second batch of houses rolls past the windows.
export function busScene(destination){
  const scene=new T.Scene(),k=kit(scene),{box,tube,oval,sign,finish}=k;
  const gold=0xffb223;
  scene.background=new T.Color(0x93daff);
  const town=new T.Group(),q=kit(town);
  for(let j=0;j<18;j++){
    const x=j*4-9;
    q.box(x,0,-5,3.29,2.08,2.5,[paper,0xffb381,0x71d8b2][j%3]);
    q.b.add(GEO.pyr,x,2.08,-5,2.9,1.6,2.28,j%2?red:blue);
    q.box(x,1,-3.72,1.38,.796,.03,ink);
    q.tube(x+1.8,0,-3,.12,1.81,oak);q.oval(x+1.8,2,-3,.961,leaf,1.36);
  }
  town.add(q.b.build());scene.add(town);
  box(0,-.68,.04,12,.579,2.84,gold);
  box(0,-.578,1.51,12,.088,.06,ink);
  box(0,2.833,-.36,12,.354,2.39,gold);
  box(0,2.98,.86,12,.075,.05,ink);
  box(0,-.15,0,11,.15,2.7,0x394d63);
  box(0,0,-1.24,11,.976,.145,gold);
  for(let i=-5;i<=5;i++)box(i,.965,-1.23,.093,1.52,.137,ink);
  for(const y of [.89,1.89,2.406])box(0,y,-1.21,11,.067,.131,ink);
  box(0,2.45,-1.184,11,.418,.31,gold);
  sign(destination,0,2.94,.891,2.524,.293,ink);
  for(let i=-4;i<=4;i++){
    const x=i*1.14;
    for(const dx of [-.196,.196])tube(x+dx,0,-.509,.036,.506,ink);
    box(x,.428,-.56,.725,.146,.881,0x226d79);
    box(x-.348,.56,-.56,.121,.715,.881,0x147282);
    box(x-.348,1.27,-.56,.141,.09,.91,0x79c1ae);
    box(x-.337,.712,-.103,.039,.49,.023,0x95d6bb);
    box(x,.502,-.109,.713,.022,.024,0x82b9b2);
    box(x-.341,1.31,-.535,.054,.15,.055,ink);
    box(x-.341,1.31,-.19,.054,.15,.055,ink);
    box(x-.341,1.456,-.366,.062,.048,.39,ink);
    box(x,.001,.521,.672,.013,.054,gold);
    tube(x-.35,2.275,-.834,.012,.546,ink);
    oval(x-.35,2.215,-.824,.074,red,.111,.049);
  }
  box(0,-.119,1.29,11,.237,.08,gold);
  finish();return {scene,town,pets:[]};
}

// 2026-12-12 (user: "make the school bus enterable"): inside the parked school bus by the ball field. You climb the
// steps by the door, walk the aisle between the green bench seats, sit down, and the driver takes you anywhere on
// the shuttle line. Local space: the bus runs along z (front = +z), the aisle is |x| < 0.36, the floor is y 0.
export const BUS_ROWS=[3.15,2.25,1.35,.45,-.45,-1.35,-2.25,-3.15,-4.05,-4.95];
export const BUS_DOOR={x:.78,z:4.78}, BUS_DRIVER={x:-.7,z:4.86};
export function busRoom(){
  const scene=new T.Scene(),k=kit(scene),{b,box,oval,tube,sign,finish}=k;
  const yellow=0xffb81c,cream=0xe9e2cf,trim=0xcfc6ae,seat=0x3f6f4c,seatDk=0x2f5a3b,steel=0xb8c0c8,rubber=0x30343b;
  scene.background=new T.Color(0x9fdcff);
  // Outside the windows: the ball field lawn, the road, a few houses and trees.
  box(0,-.6,0,60,.05,60,0x7cc36a);
  box(-6,-.58,0,5,.05,60,0x5d6670);
  for(let j=-4;j<=4;j++){
    const z=j*6.5;
    box(-13,-.6,z,4,2.6,4,[paper,0xffcfd2,0xcaf0f8][(j+9)%3]);b.add(GEO.pyr,-13,2,z,3.4,1.4,3.4,[red,blue,leaf][(j+9)%3]);
    tube(8,-.6,z+2,.16,2.2,oak);oval(8,2,z+2,1.2,leaf,1.4,1.2);
  }
  // Floor: ribbed rubber with a lighter aisle runner and the step well by the door.
  box(0,-.12,0,2.5,.12,11.9,rubber);
  for(let i=0;i<54;i++)box(0,-.002,-5.3+i*.2,.6,.012,.05,0x454a52);
  b.as(SURF.paint);
  // Side walls: a panel below the windows, the window band (open, with posts and rubber seals), a strip above.
  for(const s of sides){
    const wx=s*1.22;
    if(s>0){box(wx,0,-.75,.08,.98,10.3,cream);box(wx,0,5.6,.08,.98,.62,cream);}
    else box(wx,0,0,.08,.98,11.9,cream);
    box(wx+s*.06,0,0,.04,1.02,11.95,yellow);
    box(wx,.98,0,.1,.05,11.9,rubber);box(wx,1.72,0,.1,.05,11.9,rubber);
    box(wx,1.77,0,.08,.36,11.9,cream);
    for(let z=-5.4;z<=4.1;z+=.9)box(wx,1.0,z,.09,.72,.09,trim);
    for(let z=-4.95;z<=3.7;z+=.9)box(wx,1.32,z,.09,.04,.84,steel);   // window latches
  }
  // The door: two glass leaves folded open, a grab rail, the three steps down.
  for(const dz of [-.3,.3])box(1.18,.05,BUS_DOOR.z+dz,.06,1.9,.04,steel);
  tube(.95,0,4.25,.025,1.75,steel);tube(.95,0,5.3,.025,1.75,steel);box(.95,1.72,4.775,.05,.05,1.05,steel);
  for(let i=0;i<3;i++)box(.82,-.12-i*.13,BUS_DOOR.z,.52,.05,.95,i?0x555b63:0xffd23f);
  // Ceiling: a white roof, two light strips, the emergency hatch.
  box(0,2.13,0,2.52,.06,11.9,0xf4f1ea);
  for(const s of sides){box(s*1.08,1.98,0,.28,.15,11.9,0xece6d8);box(s*.55,2.1,-.4,.2,.025,9.6,0xffffff);}
  box(0,2.1,-1.8,.8,.03,.8,0xd8d2c4);
  // The back: the emergency door with its window and red handle.
  box(0,0,-5.95,2.44,2.13,.08,cream);box(0,1.05,-5.9,.8,.8,.04,0x9fdcff);box(.3,.95,-5.88,.22,.06,.06,red);
  sign("EMERGENCY EXIT",0,1.95,-5.9,1.2,.16,red);
  // The front: the dashboard, the windshield frame, the driver's seat and wheel, the fare box, the mirror.
  box(0,0,5.72,2.44,1.06,.4,rubber);box(0,1.06,5.6,2.44,.05,.62,0x22262c);
  for(const x of [-1.2,0,1.2])box(x,1.08,5.86,.08,.95,.08,yellow);
  box(0,2.02,5.86,2.44,.11,.08,yellow);
  box(-.7,0,4.86,.5,.42,.5,rubber);box(-.7,.42,4.86,.52,.12,.52,0x22262c);box(-.7,.5,4.6,.52,.75,.1,0x22262c);
  tube(-.7,.85,5.32,.035,.3,0x22262c);b.add(GEO.cyl,-.7,1.12,5.36,.21,.035,.21,0x1a1d22,0,-1.05);
  box(.25,0,5.1,.28,1.0,.24,steel);box(.25,1.0,5.1,.2,.06,.16,0x22262c);
  box(0,1.9,5.76,.5,.12,.04,0x2a2e35);
  sign("SUNNY HOLLOW SHUTTLE",0,1.86,5.62,1.6,.2,ink,0xffd23f).rotation.y=Math.PI;   // faces back down the aisle
  // The seats: green vinyl benches, high backs with a rounded top, a chrome rail and legs on the aisle side.
  for(const z of BUS_ROWS)for(const s of sides){
    const x=s*.79;
    box(x,0,z,.08,.36,.3,steel);
    box(x,.34,z+.02,.8,.12,.46,seat);
    box(x,.44,z-.23,.8,.72,.1,seat);oval(x,1.16,z-.23,.4,seatDk,.06,.07);
    box(x,.52,z+.24,.78,.03,.03,seatDk);
    tube(x-s*.4,1.02,z-.23,.022,.18,steel);
  }
  for(const s of sides)box(s*.8,0,3.68,.8,.98,.06,cream);   // the barrier panels in front of the first row (aisle open)
  finish();
  return {scene,pets:[],tags:[]};
}
