/* The coach: turns engine output into plain-English teaching. No DOM in here. */
(function(root){
const V={p:1,n:3,b:3,r:5,q:9,k:100},NAME={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const an=t=>'a '+NAME[t],opp=c=>c==='w'?'b':'w',sq=i=>'abcdefgh'[i%8]+(8-(i>>3)),ix=s=>(8-+s[1])*8+s.charCodeAt(0)-97;
const flat=ch=>ch.board().flat().map(x=>x?{t:x.type,c:x.color}:null);
const DI=[[1,1],[1,-1],[-1,1],[-1,-1]],ST=[[1,0],[-1,0],[0,1],[0,-1]],KN=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const at=(r,f)=>r<0||r>7||f<0||f>7?-1:r*8+f;

function attackers(b,s,c){
 const r=s>>3,f=s%8,out=[];
 const pr=c==='w'?1:-1;for(const d of[-1,1]){const i=at(r+pr,f+d);if(i>=0&&b[i]&&b[i].c===c&&b[i].t==='p')out.push(i)}
 for(const[x,y]of KN){const i=at(r+x,f+y);if(i>=0&&b[i]&&b[i].c===c&&b[i].t==='n')out.push(i)}
 for(const[set,ty]of[[DI,'b'],[ST,'r']])for(const[x,y]of set)for(let k=1;k<8;k++){const i=at(r+x*k,f+y*k);if(i<0)break;const p=b[i];if(!p)continue;if(p.c===c&&(p.t===ty||p.t==='q'||(p.t==='k'&&k===1)))out.push(i);break}
 return out;
}
const kingSq=(b,c)=>b.findIndex(p=>p&&p.t==='k'&&p.c===c);
/* material side c wins by starting captures on square s (pins respected) */
function see(b,s,c,dep=0){
 if(!b[s]||dep>12)return 0;
 for(const a of attackers(b,s,c).sort((x,y)=>V[b[x].t]-V[b[y].t])){
  const n=b.slice();n[s]=n[a];n[a]=null;const k=kingSq(n,c);
  if(k>=0&&attackers(n,k,opp(c)).length)continue;
  return Math.max(0,V[b[s].t]-see(n,s,opp(c),dep+1));
 }
 return 0;
}
function threats(b,c){const o=[];b.forEach((p,i)=>{if(p&&p.c!==c&&p.t!=='k'){const g=see(b,i,c);if(g>0)o.push({i,g,t:p.t})}});return o}
function passed(b,i,c){const f=i%8,d=c==='w'?-1:1;for(let r=(i>>3)+d;r>=0&&r<8;r+=d)for(const x of[-1,0,1]){const j=at(r,f+x);if(j>=0&&b[j]&&b[j].t==='p'&&b[j].c!==c)return false}return true}
const list=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];

/* What a move does. who: 'your' = the student made it, 'their' = the opponent did. */
function facts(fen,uci,mine=true){
 const ch=new root.Chess(fen),B=flat(ch),m=ch.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
 if(!m)return{san:uci,f:[],tag:{}};
 const A=flat(ch),me=m.color,th=opp(me),from=ix(m.from),to=ix(m.to),out=[],tag={},my=mine?'your':'their',yo=mine?'their':'your';
 const add=(p,t)=>out.push([p,t]);
 if(ch.in_checkmate()){return{san:m.san,f:['it is checkmate'],tag:{mate:1},m}}
 if(ch.in_stalemate())return{san:m.san,f:['it is stalemate, so the game is a draw'],tag:{stale:1},m};
 if(m.promotion)add(9,'promotes to '+an(m.promotion));
 if(m.captured&&!m.promotion){const lost=see(A,to,th),net=V[m.captured]-lost;
  if(lost===0)add(9,`wins ${an(m.captured)} for free`);
  else if(net>0)add(8,`wins ${an(m.captured)} for ${an(m.piece)}`);
  else if(net===0)add(5,m.piece===m.captured?`trades ${NAME[m.piece]}s`:`trades ${an(m.piece)} for ${an(m.captured)}`);
  else{add(6,`gives up ${an(m.piece)} for ${an(m.captured)}`);tag.sac=1}}
 else if(!m.promotion&&see(A,to,th)>=2){tag.sac=1}
 if(m.flags.includes('k')||m.flags.includes('q'))add(6,`castles, which tucks ${my} king away and brings a rook into play`);
 const chk=ch.in_check();
 const old=new Set(threats(B,me).map(x=>x.i)),now=threats(A,me).filter(x=>!old.has(x.i)&&x.i!==to);
 const by=now.filter(x=>attackers(A,x.i,me).includes(to)),disc=now.filter(x=>!attackers(A,x.i,me).includes(to));
 const safe=see(A,to,th)===0;
 if(safe&&by.length+(chk?1:0)>=2){tag.fork=1;add(8.5,`forks ${yo} ${list([...(chk?['king']:[]),...by.map(x=>NAME[x.t]+' on '+sq(x.i))])}`)}
 else{if(chk)add(4,'gives check');if(by.length)add(7,`attacks ${yo} ${NAME[by[0].t]} on ${sq(by[0].i)}`)}
 if(disc.length)add(6.5,`opens a line onto ${yo} ${NAME[disc[0].t]} on ${sq(disc[0].i)}`);
 const hurt=see(B,from,th);if(hurt>0&&safe&&m.piece!=='k'&&!m.captured)add(6.8,`moves ${my} ${NAME[m.piece]} out of danger`);
 const sv=threats(B,th).filter(x=>x.i!==from&&A[x.i]&&A[x.i].c===me&&see(A,x.i,th)===0);
 if(sv.length&&!chk)add(6.7,`protects ${my} ${NAME[sv.sort((a,b)=>b.g-a.g)[0].t]} on ${sq(sv[0].i)}`);
 if('brq'.includes(m.piece)){const k=kingSq(A,th),r=to>>3,f=to%8;for(const[x,y]of[...(m.piece!=='r'?DI:[]),...(m.piece!=='b'?ST:[])]){let hit=-1;for(let j=1;j<8;j++){const i=at(r+x*j,f+y*j);if(i<0)break;if(!A[i])continue;if(hit<0){if(A[i].c===me||A[i].t==='p'||i===k)break;hit=i}else{if(i===k)add(6.6,`pins ${yo} ${NAME[A[hit].t]} on ${sq(hit)} to the king`);break}}}}
 const home=me==='w'?7:0,men=A.filter(p=>p&&p.t!=='p'&&p.t!=='k').length;
 if('nb'.includes(m.piece)&&(from>>3)===home&&(to>>3)!==home&&men>8)add(4.5,`develops ${an(m.piece)}`);
 if(m.piece==='p'&&['e4','d4','e5','d5','c4','c5'].includes(m.to)&&men>10&&!m.captured)add(4.2,'takes space in the center');
 if(m.piece==='p'&&passed(A,to,me)&&men<=8)add(5.5,'pushes a passed pawn');
 if(m.piece==='r'&&![0,1,2,3,4,5,6,7].some(r=>{const p=A[r*8+to%8];return p&&p.t==='p'&&p.c===me})&&from%8!==to%8)add(4.4,'puts a rook on an open file');
 if(m.piece==='k'&&men<=4&&!chk){const c=i=>Math.max(Math.abs((i>>3)-3.5),Math.abs(i%8-3.5));if(c(to)<c(from))add(4.3,`brings ${my} king into the fight`)}
 out.sort((a,b)=>b[0]-a[0]);
 return{san:m.san,f:out.slice(0,2).map(x=>x[1]),tag,m,threat:threats(A,me)};
}

const matOf=(b,c)=>b.reduce((s,p)=>s+(p&&p.t!=='k'?(p.c===c?1:-1)*V[p.t]:0),0);
/* follow an engine line; material change for the side to move, once captures settle */
function follow(fen,pv,max=7){
 const ch=new root.Chess(fen),c=ch.turn(),m0=matOf(flat(ch),c),sans=[];let sw=0;
 for(let i=0;i<Math.min(max,pv.length);i++){const u=pv[i],m=ch.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});if(!m)break;sans.push(m.san);
  const b=flat(ch),t=ch.turn();if(!threats(b,t).some(x=>x.i===ix(m.to)))sw=matOf(b,c)-m0}
 return{sw,sans};
}
/* ---- positional features, for explaining WHY ---- */
function play(fen,ucis){const ch=new root.Chess(fen);for(const u of ucis){if(!u||!ch.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}))break}return ch.fen()}
const CEN=['d4','e4','d5','e5'].map(ix);
function feat(fen,c){
 const ch=new root.Chess(fen),b=flat(ch),o=opp(c),f=fen.split(' ');f[1]=c;f[3]='-';
 let mob=0;try{const x=new root.Chess(f.join(' '));mob=x.moves().length}catch(e){}
 const g=f.slice();g[1]=o;let omob=0;try{omob=new root.Chess(g.join(' ')).moves().length}catch(e){}
 let cen=0;for(const s of CEN){cen+=attackers(b,s,c).length;if(b[s]&&b[s].c===c&&b[s].t==='p')cen+=1}
 const k=kingSq(b,c),kr=k>>3,kf=k%8;let kd=0,hitters=new Set(),shield=0;
 if(k>=0){for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){const i=at(kr+x,kf+y);if(i<0)continue;const a=attackers(b,i,o);kd+=a.length;a.forEach(j=>hitters.add(j))}
  const d=c==='w'?-1:1;for(const y of[-1,0,1])for(const x of[1,2]){const i=at(kr+d*x,kf+y);if(i>=0&&b[i]&&b[i].c===c&&b[i].t==='p')shield++}}
 const loose=[];b.forEach((p,i)=>{if(p&&p.c===c&&p.t!=='k'&&p.t!=='p'&&attackers(b,i,o).length&&!attackers(b,i,c).length)loose.push(i)});
 const files=[0,0,0,0,0,0,0,0];b.forEach((p,i)=>{if(p&&p.c===c&&p.t==='p')files[i%8]++});
 const dbl=files.filter(n=>n>1).length,iso=files.filter((n,i)=>n&&!files[i-1]&&!files[i+1]).length;
 const home=c==='w'?7:0,men=b.filter(p=>p&&p.t!=='p'&&p.t!=='k').length;
 const undev=men>10?b.filter((p,i)=>p&&p.c===c&&'nb'.includes(p.t)&&(i>>3)===home).length:0;
 return{mob,omob,cen,kd,hitters:[...hitters].map(i=>NAME[b[i].t]+' on '+sq(i)),shield,loose,dbl,iso,undev,b};
}
/* compare where your move leads vs where the best move leads (each after their best reply) */
function reasons(fen,uci,bef,aft,G){
 const c=new root.Chess(fen).turn(),th=opp(c),out=[];
 const pa=play(fen,[uci,aft.lines[0].pv[0]]),pb=play(fen,bef.lines[0].pv.slice(0,2));
 const A=feat(pa,c),Bf=feat(pb,c);
 /* threat that was already there and got ignored */
 const B0=flat(new root.Chess(fen)),A1=flat(new root.Chess(play(fen,[uci])));
 const ign=threats(B0,th).filter(x=>A1[x.i]&&A1[x.i].c===c&&A1[x.i].t===x.t&&see(A1,x.i,th)>0&&x.i!==ix(uci.slice(0,2))).sort((a,b)=>b.g-a.g)[0];
 if(ign){const w=attackers(A1,ign.i,th).map(i=>NAME[A1[i].t]+' on '+sq(i));out.push([10,`It ignores a threat that was already there: your ${NAME[ign.t]} on ${sq(ign.i)} was attacked by their ${list(w.slice(0,2))}, and your move did nothing about it`])}
 const nl=A.loose.filter(i=>!Bf.loose.includes(i));
 if(nl.length){const i=nl[0];out.push([9,`It leaves your ${NAME[A.b[i].t]} on ${sq(i)} attacked with nothing defending it`])}
 if(A.kd-Bf.kd>=2||(Bf.shield-A.shield>=2)){out.push([8,`Your king gets more exposed: ${A.kd} attacks land on the squares around it, compared with ${Bf.kd} after ${G.san}${A.hitters.length?`. Watch their ${list(A.hitters.slice(0,2))}`:''}`])}
 if(A.omob-Bf.omob>=5)out.push([6,`Their pieces get a lot more active: they have ${A.omob} moves available instead of ${Bf.omob}`]);
 if(Bf.mob-A.mob>=5)out.push([5.5,`Your pieces get cramped: ${A.mob} possible moves instead of ${Bf.mob}`]);
 if(Bf.cen-A.cen>=2)out.push([5,`You lose your grip on the center (d4, e4, d5, e5). Your control there drops from ${Bf.cen} to ${A.cen}`]);
 if(A.dbl>Bf.dbl)out.push([4.5,'You end up with doubled pawns, which are hard to defend']);
 if(A.iso>Bf.iso)out.push([4,'You end up with an isolated pawn with no pawns next to it to protect it']);
 if(A.undev>Bf.undev)out.push([3.5,`You still have ${A.undev} knight${A.undev>1?'s or bishops':' or bishop'} sitting at home undeveloped`]);
 out.sort((a,b)=>b[0]-a[0]);return out.slice(0,2).map(x=>x[1]+'.');
}
const worth=n=>['','a pawn','two pawns','a knight or bishop','a piece and a pawn','a rook','a rook and a pawn','a rook and two pawns'][Math.round(n)]||'a queen';

/* ---- judging ---- */
const score=l=>l.mate!=null?(l.mate>0?10000-l.mate:-10000-l.mate):l.cp;
const win=s=>Math.abs(s)>5000?(s>0?100:0):50+50*(2/(1+Math.exp(-.00368208*Math.max(-1500,Math.min(1500,s))))-1);
const LAB={brilliant:['Brilliant','!!'],great:['Great move','!'],best:['Best move','★'],excellent:['Excellent','✓'],good:['Good','✓'],book:['Book move','▤'],inaccuracy:['Inaccuracy','?!'],mistake:['Mistake','?'],miss:['Missed chance','✕'],blunder:['Blunder','??']};
/* bef/aft: {lines:[{cp|mate,pv:[uci]}]} for the positions before and after, each from its mover's side */
function judge(fen,uci,bef,aft,book,over){
 const L=bef.lines,b0=score(L[0]),best=L[0].pv[0],same=uci===best;
 let pl=over==='mate'?10000:over==='draw'?0:-score(aft.lines[0]);
 if(same&&over!=='draw')pl=Math.max(pl,b0);
 const loss=Math.max(0,win(b0)-win(pl)),acc=Math.max(0,Math.min(100,103.1668*Math.exp(-.04354*loss)-3.1669));
 let k;
 if(over==='mate')k='best';
 else if(book&&loss<12)k='book';
 else if(same||loss<1){k=same?'best':'excellent';
  const s2=L[1]?win(score(L[1])):null,F=facts(fen,uci);
  if(same&&F.tag.sac&&win(pl)>=50&&s2!=null&&win(b0)-s2>=5&&s2<97)k='brilliant';
  else if(same&&s2!=null&&win(b0)-s2>=15&&!(F.m&&F.m.captured&&/for free/.test(F.f.join())))k='great'}
 else if(loss<2.5)k='excellent';else if(loss<6)k='good';else if(loss<11)k='inaccuracy';
 else{k=loss<20?'mistake':'blunder';if(win(b0)>=70&&win(pl)>=45)k='miss'}
 return{k,loss,acc,best,same,pl,b0};
}
const TIPS={hang:'Before you let go of a piece, look at every capture they have.',mate:'When your king is open, check every check they have first.',fork:'Watch for one enemy piece hitting two of yours, especially knights and queens.',missed:'Look at checks, captures and threats, in that order, on every move.',position:'With no tactics around, improve your worst-placed piece.',stale:'When you are winning, make sure they still have a legal move.'};

/* Full lesson for a move the student made */
function teach(fen,uci,bef,aft,J,fenAfter,over){
 const F=facts(fen,uci),out=[];let tip='',tag='';
 const why=F.f.length?list(F.f):'';
 const bad=['inaccuracy','mistake','miss','blunder'].includes(J.k);
 if(F.tag.mate)return{text:'Checkmate. The king is attacked and has nowhere to go.',tip:'',tag:'',san:F.san};
 if(!bad){
  if(why)out.push(`${F.san} ${why}.`);
  else out.push({book:`${F.san} is a known opening move.`}[J.k]||`${F.san} keeps your position healthy.`);
  if(J.k==='brilliant')out.push('You give something up, and the engine says it works.');
  if(J.k==='great')out.push('It was the only move that kept your advantage. Everything else was clearly worse.');
  if(!J.same&&J.k==='good'){const G=facts(fen,J.best),r=aft&&aft.lines&&aft.lines[0]?reasons(fen,uci,bef,aft,G):[];out.push(`${G.san} was a little stronger${G.f.length?', since it '+G.f[0]:''}.`+(r[0]?' '+r[0]:''))}
 }else{
  if(over==='draw'){out.push(F.tag.stale?'That is stalemate. They have no legal move, so a better position turned into a draw.':'That lets the game end in a draw when you had better.');tag='stale'}
  else{
   const l=aft.lines[0],R=facts(fenAfter,l.pv[0],false),lost=follow(fenAfter,l.pv),wonBest=follow(fen,bef.lines[0].pv),b=bef.lines[0];
   const G=facts(fen,J.best),why2=reasons(fen,uci,bef,aft,G);
   if(l.mate>0){out.push(l.mate===1?`This allows ${R.san}, which is mate.`:`This allows a forced mate in ${l.mate}, starting with ${R.san}.`);tag='mate'}
   else if(lost.sw>=1){out.push(`After ${R.san} you lose material worth about ${worth(lost.sw)}${R.f.length&&!/^wins/.test(R.f[0])?', because it '+R.f[0]:''}.`);tag=R.tag.fork?'fork':'hang'}
   else if(b.mate>0||wonBest.sw>=2){tag='missed'}
   else if(R.f.length&&/^wins|^trades/.test(R.f[0])){out.push(`Their best answer is ${R.san}. It ${list(R.f)}. You can get the material back, but it costs you time while they improve.`);tag='position'}
   else{out.push(`Nothing is lost right away, but it hands them ${R.san}${R.f.length?', which '+list(R.f):''}.`);tag='position'}
   out.push(...why2);
   out.push(b.mate>0?(b.mate===1?`You had mate with ${G.san}.`:`You had a forced mate in ${b.mate}, starting with ${G.san}.`)
    :tag==='missed'?`You missed ${G.san}, which wins about ${worth(wonBest.sw)}${G.f.length&&!/^wins/.test(G.f[0])?': it '+G.f[0]:''}.`
    :`Better was ${G.san}${G.f.length?', which '+list(G.f):''}.`);
   if(lost.sans.length>=2&&l.mate==null)out.push(`The engine expects: ${lost.sans.slice(0,4).join(' ')}.`);
  }
  tip=TIPS[tag]||'';
 }
 return{text:out.join(' '),tip,tag,san:F.san};
}
/* What the opponent's move is about. Describes, never gives away the best reply. */
function theirs(fen,uci){
 const F=facts(fen,uci,false);if(F.tag.mate)return`${F.san} is checkmate.`;
 let t=F.f.length?`${F.san} ${list(F.f)}.`:`${F.san} is a quiet move.`;
 const w=(F.threat||[]).sort((a,b)=>b.g-a.g)[0];
 if(w&&!F.f.some(x=>x.includes(sq(w.i))))t+=` Your ${NAME[w.t]} on ${sq(w.i)} is under threat.`;
 return t;
}
/* bot move: pick from engine lines, more loosely at lower ratings */
function pick(lines,T,rnd=Math.random){
 if(!T||lines.length<2)return lines[0].pv[0];
 const s=lines.map(score),b=Math.max(...s),w=s.map(x=>Math.exp(-Math.min(1500,b-x)/T));let r=rnd()*w.reduce((a,c)=>a+c,0);
 for(let i=0;i<w.length;i++)if((r-=w[i])<=0)return lines[i].pv[0];return lines[0].pv[0];
}
root.Coach={feat,reasons,facts,judge,teach,theirs,pick,score,win,LAB,TIPS,follow,see,flat,ix,attackers};
})(typeof window!=='undefined'?window:globalThis);
