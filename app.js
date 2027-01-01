{
const $=i=>document.getElementById(i),C=window.Coach,esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const mv=(g,u)=>g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}),U=m=>m.from+m.to+(m.promotion||'');
const epd=f=>f.split(' ').slice(0,3).join(' '),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

/* ---------- openings ---------- */
const NAMES={},NEXT={};
for(const[n,l]of window.OPENINGS){const g=new Chess();const ms=l.split(' ');ms.forEach((s,i)=>{const e=epd(g.fen()),m=g.move(s);(NEXT[e]=NEXT[e]||new Set()).add(U(m));if(i===ms.length-1)NAMES[epd(g.fen())]=n;else NAMES[epd(g.fen())]=NAMES[epd(g.fen())]||''})}

/* ---------- engine: Stockfish 10 in a worker, one job at a time ---------- */
class Eng{
 constructor(){this.q=Promise.resolve();this.w=null}
 boot(){if(this.w)return;this.w=new Worker('stockfish.js?v=1798781166');this.ls=[];this.w.onmessage=e=>{const l=String(e.data);this.ls.push(l);if(l.startsWith('bestmove')&&this.cb){const c=this.cb;this.cb=null;c(this.ls)}};this.w.onerror=()=>{if(this.cb){const c=this.cb;this.cb=null;c([])}note('The chess engine could not start in this browser. Try Chrome on a computer.')};this.w.postMessage('uci');this.w.postMessage('setoption name Hash value 16');this.w.postMessage('setoption name Contempt value 0')}
 run(fen,{d=12,mt=900,mp=1}={}){
  const job=()=>new Promise(r=>{this.boot();this.ls=[];this.cb=ls=>{const o=[];for(const l of ls){const m=/ multipv (\d+) score (cp|mate) (-?\d+)( \w+bound)?.* pv (.+)/.exec(l);if(m&&!m[4])o[m[1]-1]={[m[2]]:+m[3],pv:m[5].trim().split(' ').filter(x=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x)).slice(0,8)}}
    const a=o.filter(Boolean);if(!a.length){const b=(ls[ls.length-1]||'').split(' ')[1];if(b&&b!=='(none)')a.push({cp:0,pv:[b]})}r({lines:a})};
   this.w.postMessage('setoption name MultiPV value '+mp);this.w.postMessage('position fen '+fen);this.w.postMessage(`go depth ${d} movetime ${mt}`)});
  return this.q=this.q.then(job,job);
 }
}
const EA=new Eng(),EB=new Eng();
/* [approximate Elo, search depth, looseness]: measured by playing the levels against each other and against Stockfish 18 at set Elo */
const LV=[[300,1,450],[420,1,250],[600,1,140],[620,2,110],[870,3,80],[1150,4,55],[1370,5,40],[1540,6,28],[1900,8,18],[2100,10,10],[2350,11,6],[2700,12,0]];
function level(e){if(e<=LV[0][0])return LV[0].slice(1);for(let i=1;i<LV.length;i++)if(e<=LV[i][0]){const a=LV[i-1],b=LV[i],k=(e-a[0])/(b[0]-a[0]);return[Math.random()<k?b[1]:a[1],a[2]+(b[2]-a[2])*k]}return LV[LV.length-1].slice(1)}
const BMIN=300,BMAX=LV[LV.length-1][0];
async function botMove(fen,elo){
 const nx=[...(NEXT[epd(fen)]||[])];if(elo>=700&&nx.length&&Math.random()<.92)return nx[Math.floor(Math.random()*nx.length)];
 const[d,T]=level(elo),r=await EB.run(fen,{d,mt:2500,mp:T>100?40:T>30?16:T>0?6:1});return r.lines.length?C.pick(r.lines,T):null;
}

/* ---------- saved data ---------- */
let P={elo:null,rn:0,hist:[],set:{sound:true},pz:{},streak:0,best:0},G=[],own=[],store=null,ready=false;
const ls={get(k){try{return JSON.parse(localStorage.getItem('sk.'+k))}catch(e){return null}},set(k,v){try{localStorage.setItem('sk.'+k,JSON.stringify(v))}catch(e){}}};
const chain={};
function put(id,v){ls.set(id.startsWith('g_')?'games':id,id.startsWith('g_')?G.slice(0,60):v);if(!store)return;const s=JSON.parse(JSON.stringify(v));chain[id]=(chain[id]||Promise.resolve()).then(()=>store.doc(id).set(s)).catch(()=>note('That last change did not save to your account. It is still saved in this browser.'))}
const saveP=()=>{put('profile',P);head()},saveOwn=()=>put('own',{list:own.slice(0,300)}),saveG=g=>put('g_'+g.id,g);
function note(t){$('save').hidden=!t;$('save').textContent=t||''}
function head(){$('me').textContent=P.elo?`Rating ${Math.round(P.elo)}${P.rn<10?'?':''}`:'New player'}
function adopt(p,gs,ow){if(p&&(!P.elo||(p.rn||0)>=(P.rn||0)))P=Object.assign(P,p);const m=new Map(G.map(g=>[g.id,g]));(gs||[]).forEach(g=>m.set(g.id,g));G=[...m.values()].sort((a,b)=>b.id-a.id);const o=new Map(own.map(x=>[x.f,x]));(ow||[]).forEach(x=>{const y=o.get(x.f);if(!y||(x.n||0)>=(y.n||0))o.set(x.f,x)});own=[...o.values()]}
async function load(){
 adopt(ls.get('profile'),ls.get('games'),(ls.get('own')||{}).list);
 let done=false;const go=()=>{if(done)return;done=true;ready=true;head();route()};
 const t=setTimeout(go,P.elo?1200:9000);
 try{
  const c=window.claude;if(!c||!c.use)throw 0;
  const[db,user]=await Promise.all([c.use('db'),c.use('user')]);if(!db||!user)throw 0;
  const id=await user.id(),col=db.collection('data/users/'+id),s=await col.get();
  if(s.metadata&&s.metadata.fromCache&&!s.docs.length)throw 0;
  let p=null,ow=[];const gs=[];s.docs.forEach(d=>{const v=JSON.parse(JSON.stringify(d.data()));if(d.id==='profile')p=v;else if(d.id==='own')ow=v.list||[];else if(d.id.startsWith('g_'))gs.push(v)});
  const had=P.elo,loc=G.map(g=>g.id),srv=new Set(gs.map(g=>g.id));adopt(p,gs,ow);store=col;
  if(had&&(!p||P.rn>(p.rn||0)))put('profile',P);loc.filter(i=>!srv.has(i)).forEach(i=>saveG(G.find(g=>g.id===i)));
  if(done){head();if(view!=='play'||!L)route()}
 }catch(e){note('Saving in this browser only. Open it signed in to Claude to keep your rating everywhere.')}
 clearTimeout(t);go();
}

/* ---------- board ---------- */
const B={pq:[],fen:START,flip:false,last:null,sel:null,can:null,on:null,arrows:[],pend:null};
const SQ=[];
function mkBoard(){
 for(let i=0;i<64;i++){const s=document.createElement('button');s.className='s';s.type='button';s.dataset.i=i;$('board').append(s);SQ.push(s)}
 $('board').insertAdjacentHTML('beforeend','<svg id="arr" viewBox="0 0 80 80"></svg>');
}
const nameOf=i=>{const j=B.flip?63-i:i;return'abcdefgh'[j%8]+(8-(j>>3))},cellOf=s=>{const j=(8-+s[1])*8+s.charCodeAt(0)-97;return B.flip?63-j:j};
function DF(){if(!B.pq.length||!B.premode)return B.fen;const c=new Chess(B.fen);for(const u of B.pq){const a=u.slice(0,2),b=u.slice(2,4),p=c.get(a);if(!p)continue;c.remove(a);if(c.get(b))c.remove(b);c.put(u[4]?{type:u[4],color:p.color}:p,b);if(p.type==='k'&&Math.abs(b.charCodeAt(0)-a.charCodeAt(0))===2){const r=b[0]==='g'?'h'+b[1]:'a'+b[1],t=(b[0]==='g'?'f':'d')+b[1],rk=c.get(r);if(rk){c.remove(r);c.put(rk,t)}}}return c.fen()}
const ALL=[...Array(64)].map((_,i)=>'abcdefgh'[i%8]+(8-(i>>3)));
function geo(f,a,b){const p=new Chess(f).get(a);if(!p||a===b)return false;const dx=b.charCodeAt(0)-a.charCodeAt(0),dy=+b[1]-+a[1],ax=Math.abs(dx),ay=Math.abs(dy),fw=p.color==='w'?1:-1,q=new Chess(f).get(b);if(q&&q.color===p.color&&q.type==='k')return false;
 switch(p.type){case'n':return ax*ay===2;case'b':return ax===ay;case'r':return!dx||!dy;case'q':return ax===ay||!dx||!dy;case'k':return Math.max(ax,ay)===1||(!dy&&ax===2&&a===(p.color==='w'?'e1':'e8'));case'p':return(dy===fw&&ax<=1)||(!dx&&dy===2*fw&&a[1]===(p.color==='w'?'2':'7'))}return false}
const PN={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
function paint(anim){
 const df=DF(),g=new Chess(df),tg=B.sel&&B.can&&!B.premode?g.moves({square:B.sel,verbose:true}):[],pre=B.premode&&B.sel?ALL.filter(n=>geo(df,B.sel,n)):null,chk=g.in_check()?g.board().flat().findIndex(p=>p&&p.type==='k'&&p.color===g.turn()):-1;
 for(let i=0;i<64;i++){const n=nameOf(i),p=g.get(n),s=SQ[i],r=i>>3,f=i%8,t=tg.find(m=>m.to===n)||(pre&&pre.includes(n)?{captured:p&&p.color!==B.can}:null);
  s.className='s'+((r+f)%2?' d':'')+(B.last&&(B.last.slice(0,2)===n||B.last.slice(2,4)===n)?' l':'')+(B.sel===n?' x':'')+(B.pq.some(u=>u.slice(0,2)===n||u.slice(2,4)===n)?' pm':'')+(chk===(B.flip?63-i:i)?' c':'')+(t?' t'+(t.captured?' o':''):'');
  s.setAttribute('aria-label',n+(p?` ${p.color==='w'?'white':'black'} ${PN[p.type]}`:''));
  s.innerHTML=(p?`<b style="background-image:url('${window.PIECES[p.color+p.type]}')"></b>`:'')+(r===7?`<u>${n[0]}</u>`:'')+(f===0?`<u class="r">${n[1]}</u>`:'');}
 if(anim&&B.last&&!matchMedia('(prefers-reduced-motion:reduce)').matches){const a=cellOf(B.last.slice(0,2)),b=cellOf(B.last.slice(2,4)),e=SQ[b].querySelector('b');if(e){e.style.zIndex=5;e.animate([{transform:`translate(${(a%8-b%8)*104}%,${((a>>3)-(b>>3))*104}%)`},{transform:'none'}],{duration:170,easing:'ease-out'}).onfinish=()=>e.style.zIndex=''}}
 $('arr').innerHTML='<defs>'+['#2fa866','#e5484d'].map((c,i)=>`<marker id="m${i}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`).join('')+'</defs>'+B.arrows.map(([u,c])=>{const a=cellOf(u.slice(0,2)),b=cellOf(u.slice(2,4)),x=a%8*10+5,y=(a>>3)*10+5,X=b%8*10+5,Y=(b>>3)*10+5,l=Math.hypot(X-x,Y-y)||1;return`<line x1="${x}" y1="${y}" x2="${X-(X-x)/l*2.5}" y2="${Y-(Y-y)/l*2.5}" stroke="${c?'#e5484d':'#2fa866'}" stroke-width="1.9" stroke-opacity=".82" stroke-linecap="round" marker-end="url(#m${c})"/>`}).join('');
}
function attempt(a,b){
 if(B.premode){const df=DF();if(!geo(df,a,b))return false;const pc=new Chess(df).get(a);B.pq.push(a+b+(pc.type==='p'&&/[18]/.test(b[1])?'q':''));B.sel=null;tone(520,.05);paint();return true}
 const m=new Chess(B.fen).moves({square:a,verbose:true}).filter(x=>x.to===b);if(!m.length)return false;
 B.sel=null;
 if(m[0].promotion){const d=document.createElement('div');d.id='promo';d.innerHTML='qrbn'.split('').map(t=>`<button aria-label="${PN[t]}" data-t="${t}" style="background-image:url('${window.PIECES[m[0].color+t]}')"></button>`).join('');d.onclick=e=>{e.stopPropagation();const t=e.target.dataset.t;d.remove();if(t)B.on(a+b+t);else paint()};$('board').append(d);return true}
 B.on(a+b);return true;
}
let drag=null;
const sqAt=e=>{const r=$('board').getBoundingClientRect(),x=Math.floor((e.clientX-r.left)/r.width*8),y=Math.floor((e.clientY-r.top)/r.height*8);return x<0||y<0||x>7||y>7?null:nameOf(y*8+x)};
const mine=n=>{const g=new Chess(B.premode?DF():B.fen),p=g.get(n);return p&&B.can&&(B.premode?p.color===B.can:p.color===g.turn()&&(B.can==='both'||B.can===p.color))};
function tap(n){if(!B.can||!n)return;if(B.premode&&B.pq.length&&!B.sel&&!mine(n)){B.pq=[];paint();return}if(B.sel&&B.sel!==n&&attempt(B.sel,n))return;B.sel=B.sel===n||!mine(n)?null:n;paint()}
function wireBoard(){
 const bd=$('board');
 bd.addEventListener('pointerdown',e=>{if($('promo')||e.button)return;const n=sqAt(e);if(!n||!B.can)return;
  if(mine(n)){const was=B.sel===n;B.sel=n;paint();const c=SQ[cellOf(n)].querySelector('b'),w=bd.clientWidth/8;drag={n,was,x:e.clientX,y:e.clientY,go:false,c,w};bd.setPointerCapture(e.pointerId)}
  else tap(n)});
 bd.addEventListener('pointermove',e=>{if(!drag)return;if(!drag.go&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5){drag.go=true;const g=document.createElement('div');g.id='ghost';g.style.cssText=`width:${drag.w}px;height:${drag.w}px;background-image:${drag.c.style.backgroundImage.replace(/"/g,"'")}`;document.body.append(g);drag.c.classList.add('drag')}
  if(drag.go){const g=$('ghost');g.style.left=e.clientX-drag.w/2+'px';g.style.top=e.clientY-drag.w/2+'px'}});
 const end=e=>{if(!drag)return;const d=drag;drag=null;const g=$('ghost');if(g)g.remove();if(d.go){const n=sqAt(e);if(!(n&&n!==d.n&&e.type==='pointerup'&&attempt(d.n,n)))paint()}else if(d.was){B.sel=null;paint()}};
 bd.addEventListener('contextmenu',e=>{if(B.pq.length||B.sel){e.preventDefault();B.pq=[];B.sel=null;paint()}});
 bd.addEventListener('pointerup',end);bd.addEventListener('pointercancel',end);
 bd.addEventListener('click',e=>{if(e.detail===0){const s=e.target.closest('.s');if(s)tap(nameOf(+s.dataset.i))}});
}
let ac;function tone(f,t=.07){if(!P.set.sound)return;try{ac=ac||new AudioContext();if(ac.state==='suspended')ac.resume();const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(.18,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+t);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+t)}catch(e){}}
const snd=m=>tone(/#/.test(m.san)?880:/\+/.test(m.san)?660:m.captured?240:360,m.captured?.12:.07);

/* ---------- a game on the board (live L, or review) ---------- */
let view='play',L=null,A=null,cur=null,busyBot=false,tick=null,vr=null;
const fens=g=>{if(g._f&&g._f.length===g.mv.length+1)return g._f;const c=new Chess(g.start||START),f=[c.fen()],s=[];g.mv.forEach(u=>{const m=mv(c,u);s.push(m.san);f.push(c.fen())});Object.defineProperty(g,'_f',{value:f,writable:true,configurable:true,enumerable:false});Object.defineProperty(g,'_s',{value:s,writable:true,configurable:true,enumerable:false});return f};
const sanOf=g=>(fens(g),g._s),side=(g,i)=>new Chess(fens(g)[i]).turn();
const lines=p=>p&&p.l&&p.l.length?{lines:p.l}:null;
function overAt(f){const c=new Chess(f);return c.in_checkmate()?'mate':c.in_stalemate()||c.insufficient_material()?'draw':null}
function verdict(g,i){ /* judge move i (0-based) */
 const f=fens(g),a=lines(g.pos[i]),b=lines(g.pos[i+1]),o=i===g.mv.length-1&&g.end==='rep'?'draw':overAt(f[i+1]);if(!a||(!b&&!o))return null;
 const bk=!g.start&&i<20&&(NAMES[epd(f[i+1])]!=null);
 const J=C.judge(f[i],g.mv[i],a,b,bk,o);J.o=o;return J;
}
const lesson=(g,i,J)=>C.teach(fens(g)[i],g.mv[i],lines(g.pos[i]),lines(g.pos[i+1]),J,fens(g)[i+1],J.o);
function opening(g,i=99){let n='';fens(g).slice(0,Math.min(i,g.mv.length)+1).forEach(f=>{const x=NAMES[epd(f)];if(x)n=x});return n}
const pack=r=>({l:r.lines.map(x=>{const o={pv:x.pv.slice(0,7)};if(x.mate!=null)o.mate=x.mate;else o.cp=x.cp;return o})});
async function think(g,i,o){const f=fens(g)[i];if(overAt(f))return null;if(g.pos[i]&&g.pos[i].l&&!(o&&o.force))return g.pos[i];const r=await EA.run(f,Object.assign({d:13,mt:800,mp:3},o));if(fens(g)[i]===f)g.pos[i]=pack(r);return g.pos[i]}

const TC={none:['No clock',0,0],'600':['10 min',600,0],'300':['5 | 3',300,3],'180':['3 | 2',180,2],'60':['1 min',60,0]};
const BN=['Pip','Otis','Mabel','Juno','Rocco','Fern','Hugo','Nia','Basil','Wren','Cleo','Atlas','Iris','Magnus the Cat','Vera','Knox'];
function newGame(o){
 const now=Date.now(),t=TC[o.tc]||TC.none;
 const elo=o.elo||clamp(Math.round(P.elo+(Math.random()*120-60)),BMIN,BMAX);
 const lastC=G[0]&&G[0].me,me=o.color==='w'||o.color==='b'?o.color:lastC?(lastC==='w'?'b':'w'):(Math.random()<.5?'w':'b');
 L={id:now,me,bot:{n:BN[Math.floor(Math.random()*BN.length)],e:elo},rated:!!o.rated,tc:o.tc||'none',start:o.start||null,mv:[],pos:[],ck:t[1]?{w:t[1],b:t[1]}:null,res:null};
 if(!L.start)delete L.start;
 A=null;cur=null;vr=null;B.pq=[];view='play';B.flip=me==='b';say=null;if(location.hash!=='#play')location.hash='play';keepLive();show();turn();
 if(window.Companion)window.Companion.gameStart({bot:L.bot.n,elo:L.bot.e});
}
const keepLive=()=>ls.set('live',L&&!L.res?L:null);
let say=null; /* {k,title,text,tip} for the coach card */
let alwaysArrows=false; /* toggle: auto-show arrows after each move judgment */
function turn(){
 if(!L||L.res)return;clearInterval(tick);let t0=performance.now();
 if(L.ck&&L.mv.length>1)tick=setInterval(()=>{if(!L||L.res||!L.ck){clearInterval(tick);return}const n=performance.now(),s=side(L,L.mv.length);if(L.paused){t0=n;return}L.ck[s]-=(n-t0)/1000;t0=n;if(s===L.me&&L.ck[s]<20&&!L._lt){L._lt=1;if(window.Companion)window.Companion.lowTime()}if(L.ck[s]>=20)L._lt=0;if(L.ck[s]<=0){L.ck[s]=0;finish(s===L.me?0:1,'time')}players()},100);
 const s=side(L,L.mv.length);
 if(s===L.me){if(window.Companion)window.Companion.yourTurn();const g=L;think(g,g.mv.length).then(()=>{if(L===g&&view==='play'&&!$('game').hidden)ev()})}else reply();
}
async function reply(){
 if(busyBot)return;busyBot=true;const g=L,n=g.mv.length,t=performance.now(),f=fens(g)[n];let u=null;
 try{u=await botMove(f,g.bot.e)}catch(e){}
 const w=(g.tc==='60'||g.tc==='180'?300:650)+Math.random()*(n<8?300:900)-(performance.now()-t);if(w>0)await new Promise(r=>setTimeout(r,w));
 busyBot=false;if(L!==g){if(L&&!L.res&&side(L,L.mv.length)!==L.me)reply();return}if(g.res||g.mv.length!==n)return;
 if(!u)u=U(new Chess(f).moves({verbose:true})[0]);
 push(u);
 if(B.pq.length&&L===g&&!g.res&&view==='play'){const pm=B.pq.shift();const lg=new Chess(fens(g)[g.mv.length]).moves({verbose:true}).find(m=>m.from===pm.slice(0,2)&&m.to===pm.slice(2,4));if(lg)setTimeout(()=>{if(L===g&&!g.res&&view==='play'&&side(g,g.mv.length)===g.me)play(lg.from+lg.to+(lg.promotion?pm[4]||'q':''))},60);else{B.pq=[];paint()}}
 if(view==='play'){const m=C.theirs(f,u);say=Object.assign(say&&say.k?say:{},{their:m});let slip=false;if(!g.rated&&!g.res){const J=await spotted(g,n);if(J&&L===g&&g.mv.length===n+1){slip=true;say.their=m+' That was a slip, so there is something good for you here.'}}coach();
   if(window.Companion){const c2=new Chess(f),m2=mv(c2,u);if(slip)window.Companion.opponentSlip();else if(m2)window.Companion.spectate({san:m2.san,captured:!!m2.captured,check:/#|\+/.test(m2.san),castle:/O-O/.test(m2.san),fen:c2.fen(),moveNum:Math.ceil(g.mv.length/2),eval:wcp(g,g.mv.length)})}}
}
async function spotted(g,i){await think(g,i);await think(g,i+1);const J=verdict(g,i);return J&&J.loss>=12}
function push(u){
 const g=L,s=side(g,g.mv.length),c=new Chess(fens(g)[g.mv.length]),m=mv(c,u);if(!m)return null;g.mv.push(u);
 if(g.ck&&g.mv.length>2)g.ck[s]+=TC[g.tc][2];snd(m);
 const fs=fens(g),key=fs[fs.length-1].split(' ').slice(0,4).join(' ');cur=null;B.sel=null;
 if(c.in_checkmate())finish(s===g.me?1:0,'checkmate');
 else if(c.in_stalemate())finish(.5,'stalemate');else if(c.insufficient_material())finish(.5,'not enough pieces to mate');
 else if(fs.filter(f=>f.split(' ').slice(0,4).join(' ')===key).length>=3){g.end='rep';finish(.5,'repetition')}
 else if(+fs[fs.length-1].split(' ')[4]>=100)finish(.5,'the 50-move rule');
 else{keepLive();turn()}
 show(true);return m;
}
async function play(u){ /* student's live move */
 const g=L,i=g.mv.length;if(g.res||side(g,i)!==g.me)return;
 say={k:'',title:'Looking at your move…',text:''};push(u);coach();
 await think(g,i);await think(g,i+1);
 const J=verdict(g,i);if(!J)return;const T=lesson(g,i,J);
 stash(g,i,J,T);
 if(L===g&&g.mv.length<=i+2&&view==='play'){const th=say&&say.their;say={k:J.k,title:C.LAB[J.k][0],text:T.text,tip:T.tip,their:th,i,best:J.best,played:g.mv[i],same:J.same};coach();moves();ev();if(alwaysArrows&&!J.same)showMoveArrows(g,say);if(window.Companion)window.Companion.reactToMove(J.k,T.text,T.san)}
}
function stash(g,i,J,T){ /* keep my mistakes as puzzles */
 if(!['mistake','blunder','miss'].includes(J.k)||J.b0<-250)return;const f=fens(g)[i],l=g.pos[i].l;
 if(l[1]&&C.win(C.score(l[0]))-C.win(C.score(l[1]))<4)return;
 if(own.some(x=>x.f===f))return;own.unshift({f,s:[J.best],t:{hang:'Piece safety',mate:'King safety',fork:'Forks',missed:'Missed tactic',position:'Better plan',stale:'Stalemate'}[T.tag]||'Better move',was:sanOf(g)[i],n:0,due:0});saveOwn();
}
function finish(r,how){
 const g=L;if(!g||g.res)return;clearInterval(tick);g.res={r,how};
 if(g.rated){const K=P.rn<15?40:24,ex=1/(1+10**((g.bot.e-P.elo)/400)),d=Math.round(K*(r-ex));g.d=d;P.elo=Math.max(100,Math.round(P.elo)+d);P.rn++;P.hist.push([Date.now(),P.elo]);if(P.hist.length>500)P.hist.shift();saveP()}
 G.unshift(g);saveG(g);ls.set('live',null);if(window.Companion&&!g.imp)window.Companion.gameEnd(r,how);tone(r===1?784:r?523:262,.35);
 g.op=opening(g);setTimeout(async()=>{await analyse(g);if(L===g&&view==='play')show()},300);show();
}
const running=new Set();
async function analyse(g,o,prog){
 if(running.has(g.id))return;running.add(g.id);
 try{const f=fens(g);for(let i=0;i<f.length;i++){if(!g.pos[i]||!g.pos[i].l||(o&&o.force))await think(g,i,o);if(prog)prog((i+1)/f.length)}
 g.sum=summary(g);g.op=opening(g);if(g.me)g.mv.forEach((_,i)=>{if(side(g,i)===g.me){const J=verdict(g,i);if(J)stash(g,i,J,lesson(g,i,J))}});
 saveG(g)}finally{running.delete(g.id)}
}
function summary(g){
 const o={w:{a:0,n:0,c:{}},b:{a:0,n:0,c:{}},ph:[[0,0],[0,0],[0,0]],tags:{}};
 g.mv.forEach((_,i)=>{const J=verdict(g,i);if(!J)return;const s=side(g,i),x=o[s];x.a+=J.acc;x.n++;x.c[J.k]=(x.c[J.k]||0)+1;
  if(s===g.me){const men=(fens(g)[i].split(' ')[0].match(/[nbrq]/gi)||[]).length,p=men<=6?2:i<20?0:1;o.ph[p][0]+=J.acc;o.ph[p][1]++;if(J.loss>=11){const t=lesson(g,i,J).tag;if(t)o.tags[t]=(o.tags[t]||0)+1}}});
 for(const s of['w','b'])o[s].a=o[s].n?Math.round(o[s].a/o[s].n*10)/10:null;o.ph=o.ph.map(x=>({a:Math.round(x[0]),n:x[1]}));return o;
}

/* ---------- drawing the game screen ---------- */
const game=()=>view==='review'?A:L,ply=()=>cur==null?game().mv.length:cur;
const tm=s=>s<10?s.toFixed(1):Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
function players(){
 const g=game();if(!g||$('game').hidden)return;const low=B.flip?'b':'w',top=low==='w'?'b':'w',t=g.res?null:side(g,g.mv.length);
 const row=s=>{const me=s===g.me,nm=g.names?esc(g.names[s]):me?`You (${g.res||!g.rated?Math.round(P.elo):P.elo})`:`${esc(g.bot.n)} (${g.bot.e})`,acc=g.sum&&g.sum[s].a!=null?` <span class="mute">${g.sum[s].a}% accuracy</span>`:'';return`<span class="tag" style="background:${s==='w'?'#fff':'#16141f'};color:${s==='w'?'#16141f':'#fff'}">${s==='w'?'White':'Black'}</span>${nm}${acc}${g.ck&&view==='play'?`<span class="ck${t===s?' t':''}${g.ck[s]<20?' low':''}">${g.paused&&t===s?'⏸ ':''}${tm(g.ck[s])}</span>`:''}`};
 $('ptop').innerHTML=row(top);$('pbot').innerHTML=row(low);
}
const wcp=(g,i)=>{const p=g.pos[i];if(p&&p.l&&p.l[0]){const s=C.score(p.l[0]);return side(g,i)==='w'?s:-s}const o=overAt(fens(g)[i]);return o==='mate'?(side(g,i)==='w'?-10000:10000):o?0:null};
const evT=s=>Math.abs(s)>5000?(s>0?'':'−')+'M'+(10000-Math.abs(s)):(s>=0?'+':'−')+(Math.abs(s)/100).toFixed(1);
function ev(){
 const g=game();if(!g)return;const on=view==='review'||(!g.rated||!!g.res);$('ev').hidden=!on;if(!on)return;
 const s=vr?vr.ev:wcp(g,ply());if(s==null){if(!$('ev').firstChild.style.height)$('ev').firstChild.style.height='50%';return}$('ev').className='ev'+(B.flip?' fl':'');$('ev').firstChild.style.height=clamp(C.win(s),3,97)+'%';$('ev').title='Evaluation '+evT(s)+' for White';
}
function moves(){
 const g=game();if(!g)return;const s=sanOf(g),c=ply(),off=g.start&&side(g,0)==='b'?1:0;let h='';
 const cell=i=>{const J=g.res||view==='review'||side(g,i)===g.me?verdict(g,i):null,k=J&&!['good','excellent','best','book'].includes(J.k)?J.k:'';return`<button data-p="${i+1}" class="${k}${c===i+1&&!vr?' now':''}">${esc(s[i])}${k?' '+C.LAB[k][1]:''}</button>`};
 if(off)h+='<span>1</span><i></i>';
 for(let i=0;i<s.length;i++){if((i+off)%2===0)h+=`<span>${(i+off)/2+1}</span>`;h+=cell(i)}
 $('moves').innerHTML=h||'<p class="mute" style="grid-column:1/-1;margin:0">Moves show up here, colored by how good they were.</p>';
 const o=opening(g,c);$('opn').textContent=o?'Opening: '+o:'';$('opn').hidden=!o;
 const n=$('moves').querySelector('.now');if(n){const m=$('moves');m.scrollTop=n.offsetTop-m.offsetTop-m.clientHeight/2}
}
function cardFor(g,i){ /* coach text for move i in review */
 const J=verdict(g,i);if(!J)return{k:'',title:sanOf(g)[i],text:'Still working this one out…'};
 const isMe=!g.me||side(g,i)===g.me,T=lesson(g,i,J);
 if(isMe)return{k:J.k,title:`${T.san}: ${C.LAB[J.k][0]}`,text:T.text,tip:T.tip,J,i};
 return{k:J.k,title:`${T.san}: ${C.LAB[J.k][0]}`,text:C.theirs(fens(g)[i],g.mv[i])+(J.loss>=11?` It was a ${J.k==='miss'?'missed chance':J.k}. The best move was ${C.facts(fens(g)[i],J.best).san}.`:''),J,i};
}
function coach(){
 const g=game();if(!g)return;let c;
 if(vr)c=vr.card;
 else if(view==='review'||cur!=null||(g.res&&cur!=null)){const i=ply()-1;c=i<0?{title:'Starting position',text:'Step through with the arrows, or your left and right arrow keys. Move any piece to try your own idea.'}:cardFor(g,i)}
 else if(g.res){const w=g.res.r;c={k:w===1?'best':w?'book':'blunder',title:(w===1?'You won':w?'Draw':'You lost')+' by '+g.res.how,text:(g.d!=null?`Rating ${g.d>=0?'+':'−'}${Math.abs(g.d)}, now ${P.elo}. `:'')+(say&&say.text?'Last move: '+say.text:''),tip:g.sum?worst(g):'Going over the game…'}}
 else c=say||{title:side(g,g.mv.length)===g.me?'Your move':'Good luck',text:g.rated?'Play your move and I will tell you what it did. Hints and takebacks are off in rated games.':'Casual game. Ask for a hint whenever you like.'};
 /* Show button: available during live play when we have a judgment on a move */
 const canShowArrow=c.k&&c.i!=null&&!g.res&&view==='play'&&!vr&&['inaccuracy','mistake','miss','blunder','good','excellent','best','book','brilliant','great'].includes(c.k);
 const canUndo=!g.res&&view==='play'&&!vr&&!g.rated&&!busyBot&&g.mv.length>0;
 const showBtn=canShowArrow||canUndo?`<span class="showrow">${canUndo?'<button class="showbtn" data-ub="1">↩</button>':''}<button class="showbtn" data-sh="1"${canShowArrow?'':' hidden'}>Show</button><label class="alwtog"${canShowArrow?'':' hidden'}><input type="checkbox" id="alwck"${alwaysArrows?' checked':''}> Always</label></span>`:'';
 $('coach').innerHTML=`<h3><span class="${c.k||''}">${c.k?C.LAB[c.k]&&!g.res||c.J?C.LAB[c.k][1]+' ':'':''}${esc(c.title||'')}</span>${showBtn}</h3>${c.text?`<p>${esc(c.text)}</p>`:''}${c.tip?`<p class="tip"><strong>Remember:</strong> ${esc(c.tip)}</p>`:''}${c.their&&!g.res?`<p class="q"><strong>${esc(g.bot.n)}:</strong> ${esc(c.their)}</p>`:''}`;
 if(c.tip&&g.res&&!c.J&&!vr)$('coach').querySelector('.tip strong').textContent='Review: ';
 /* wire show button */
 const sb=$('coach').querySelector('.showbtn');if(sb)sb.onclick=()=>showMoveArrows(g,c);
 const aw=$('alwck');if(aw)aw.onchange=e=>{alwaysArrows=e.target.checked;if(alwaysArrows&&c.k)showMoveArrows(g,c)};
 const ub=$('coach').querySelector('[data-ub]');if(ub)ub.onclick=()=>ACT.undo();
 return c;
}
function worst(g){const s=g.sum[g.me],n=k=>s.c[k]||0,b=n('blunder'),m=n('mistake')+n('miss');return`${s.a}% accuracy, ${b} blunder${b===1?'':'s'}, ${m} mistake${m===1?'':'s'}. ${b+m?'Those are saved in Puzzles for you to redo.':'Clean game.'}`}
function ctl(){
 const g=game(),live=view==='play'&&!g.res;let h='';
 h+='<button data-a="first" aria-label="First move">⏮</button><button data-a="prev" aria-label="Previous move">◀</button><button data-a="next" aria-label="Next move">▶</button><button data-a="last" aria-label="Latest move">⏭</button><button data-a="flip">Flip</button>';
 if(live){if(!g.rated)h+='<button data-a="hint">Hint</button><button data-a="undo">Take back</button>';h+='<button data-a="draw">Offer draw</button><button data-a="resign">Resign</button>'}
 else if(view==='play')h+=`<button class="go" data-a="again">Next game</button><button data-a="review">Review game</button><button data-a="setup">Change setup</button>`;
 else h+=`${vr?'<button class="go" data-a="back">Back to the game</button>':''}<button data-a="fromhere">Play from here</button><button data-a="deep">Deeper analysis</button><button data-a="pgn">Copy PGN</button><button data-a="list">All games</button>`;
 $('ctl').innerHTML=h;
}
function xtra(){
 const g=game(),x=$('xtra');if(view!=='review'){x.innerHTML='';return}
 const pts=g.mv.length?fens(g).map((_,i)=>wcp(g,i)):[];let d='';const n=Math.max(1,pts.length-1);let last=0;
 pts.forEach((s,i)=>{const y=s==null?last:100-C.win(s);last=y;d+=`${i?'L':'M'}${(i/n*300).toFixed(1)} ${y.toFixed(1)}`});
 const row=k=>g.sum&&(g.sum.w.c[k]||g.sum.b.c[k])?`<tr><td><span class="tag ${k}">${C.LAB[k][1]}</span> ${C.LAB[k][0]}</td><td>${g.sum.w.c[k]||0}</td><td>${g.sum.b.c[k]||0}</td></tr>`:'';
 x.innerHTML=`<div class="card"><h3>Who was winning</h3><svg id="evg" class="ch" viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label="Evaluation graph"><rect width="300" height="100" fill="#2a2735"/><path d="${d}L300 100L0 100Z" fill="#fff"/><line x1="0" x2="300" y1="50" y2="50" stroke="#ab98e6" stroke-width="1"/><line x1="${ply()/n*300}" x2="${ply()/n*300}" y1="0" y2="100" stroke="#e5484d" stroke-width="2"/></svg><p class="mute">White is the light area. Click to jump.</p>${g.sum?`<table><tr><th></th><th>White</th><th>Black</th></tr><tr><td><strong>Accuracy</strong></td><td>${g.sum.w.a??'–'}</td><td>${g.sum.b.a??'–'}</td></tr>${Object.keys(C.LAB).map(row).join('')}</table>`:'<p id="prog">Analyzing…</p>'}</div>`;
 $('evg').onclick=e=>{const r=$('evg').getBoundingClientRect();goto(Math.round((e.clientX-r.left)/r.width*n))};
}
function show(anim){
 const g=game();if(!g)return;$('setup').hidden=true;$('page').hidden=true;$('game').hidden=false;
 const p=ply(),f=fens(g);B.fen=vr?vr.fen:f[p];B.last=vr?vr.last:p?g.mv[p-1]:null;B.arrows=[];
 const live=view==='play'&&!g.res&&cur==null;
 B.can=live?g.me:view==='review'?'both':null;B.premode=live&&side(g,p)!==g.me;if(!live)B.pq=[];B.on=live?play:tryMove;
 const c=coach();if(vr)B.arrows=vr.arrows;else if(c&&c.J&&p){if(!c.J.same&&['good','inaccuracy','mistake','miss','blunder'].includes(c.J.k)){B.arrows=[[c.J.best,0]]}}
 paint(anim);players();moves();ctl();ev();xtra();$('askc').hidden=!(!live||!g.rated);if(live&&g.rated)$('aout').textContent='';
}
function goto(p){const g=game();if(!g)return;const m=g.mv.length;p=clamp(p,0,m);vr=null;const fwd=p===ply()+1;cur=view==='play'&&p===m?null:p;$('aout').textContent='';show(fwd)}
$('moves').onclick=e=>{const b=e.target.closest('[data-p]');if(b)goto(+b.dataset.p)};
/* try a move in review */
async function tryMove(u){
 const f0=B.fen,c=new Chess(f0),m=mv(c,u);if(!m)return;snd(m);const f1=c.fen();
 vr={fen:f1,last:u,ev:null,arrows:[],card:{title:'Trying '+m.san,text:'Checking it…'}};const v=vr;show(true);
 const a=await EA.run(f0,{d:13,mt:900,mp:2}),o=overAt(f1),b=o?null:await EA.run(f1,{d:13,mt:900,mp:1});if(vr!==v)return;
 const J=C.judge(f0,u,a,b,false,o),T=C.teach(f0,u,a,b,J,f1,o);
 v.card={k:J.k,title:`${m.san}: ${C.LAB[J.k][0]}`,text:T.text+(b?` Their best reply is ${C.facts(f1,b.lines[0].pv[0],false).san}.`:''),tip:T.tip,J};
 v.ev=(m.color==='w'?1:-1)*J.pl;v.arrows=b?[[b.lines[0].pv[0],1]]:[];show();
}
const ACT={
 first:()=>goto(0),prev:()=>goto(ply()-1),next:()=>goto(ply()+1),last:()=>goto(1e4),flip(){B.flip=!B.flip;show()},back(){vr=null;show()},
 again(){const g=L;newGame(g.rated?{rated:true,tc:g.tc}:{tc:g.tc,elo:g.bot.e})},setup(){L=null;route()},
 review(){openGame(L)},list(){A=null;location.hash='review';route()},
 resign(b){if(b.dataset.s){finish(0,'resignation');return}b.dataset.s=1;b.textContent='Really resign?';b.classList.add('go')},
 async draw(b){const g=L,n=g.mv.length;b.disabled=true;let ok=false;if(n>=40){const i=side(g,n)===g.me?n:n-1;const p=await think(g,i);ok=p&&Math.abs(C.score(p.l[0]))<50}if(L!==g||g.res)return;if(ok)finish(.5,'agreement');else{say=Object.assign({},say,{their:n<40?'It is too early for a draw.':'No draw. I like my position.'});coach()}},
 async hint(b){const g=L,n=g.mv.length;if(side(g,n)!==g.me)return;b.disabled=true;await think(g,n);if(L!==g||g.mv.length!==n)return;const u=g.pos[n].l[0].pv[0],F=C.facts(B.fen,u);
  if(!g._h||g._h!==n){Object.defineProperty(g,'_h',{value:n,writable:true,configurable:true,enumerable:false});const pc=PN[new Chess(B.fen).get(u.slice(0,2)).type];say={title:'Hint',text:`Look at your ${pc} on ${u.slice(0,2)}.${F.f.length?` There is a move that ${F.f[0]}.`:''} Press Hint again to see it.`};B.sel=u.slice(0,2);if(window.Companion)window.Companion.hint()}
  else{say={title:'Hint',text:`${F.san}${F.f.length?' '+F.f.join(' and '):' is the strongest move'}.`};B.arrows=[[u,0]]}coach();paint();b.disabled=false},
 undo(){B.pq=[];const g=L;let n=g.mv.length;if(!n||busyBot)return;const k=side(g,n)===g.me?2:1;if(n<k)return;g.mv.length=n-k;g.pos.length=Math.min(g.pos.length,n-k+1);g._f=null;cur=null;say={title:'Taken back',text:'Have another look at checks, captures and threats.'};keepLive();show();turn();if(window.Companion)window.Companion.takeback()},
 fromhere(){const f=B.fen;if(new Chess(f).game_over())return;newGame({elo:clamp(Math.round(P.elo),BMIN,BMAX),start:f,color:f.split(' ')[1]})},
 async deep(b){const g=A;b.disabled=true;await analyse(g,{d:18,mt:3000,mp:3,force:true},p=>{b.textContent=`Analyzing ${Math.round(p*100)}%`});if(A===g&&view==='review')show()},
 async pgn(b){const g=A,c=new Chess(g.start||START);g.mv.forEach(u=>mv(c,u));const nm=s=>g.names?g.names[s]:s===g.me?'You':g.bot.n;c.header('White',nm('w'),'Black',nm('b'),'Result',!g.res?'*':g.res.r===.5?'1/2-1/2':(g.res.r===1)===(g.me==='w')?'1-0':'0-1');try{await navigator.clipboard.writeText(c.pgn());b.textContent='Copied'}catch(e){b.textContent='Copy was blocked'}}
};
$('ctl').onclick=e=>{const b=e.target.closest('[data-a]');if(b)ACT[b.dataset.a](b)};
addEventListener('keydown',e=>{if($('game').hidden||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;if(e.key==='ArrowLeft'){goto(ply()-1);e.preventDefault()}if(e.key==='ArrowRight'){goto(ply()+1);e.preventDefault()}});

/* ---------- ask Claude ---------- */
let ai=null;
(async()=>{try{ai=await window.claude.use('sample');if(ai&&!$('game').hidden)show()}catch(e){}})();
/* ---------- coach can control the game ---------- */
const WN={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,fifteen:15,twenty:20,thirty:30,half:.5};
function amount(q){
 const m=/(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|half)\s*(?:(?:more|extra|additional|bonus|an?)\s+)*(h|hours?|m|mins?|minutes?|s|secs?|seconds?)\b/.exec(q);
 if(!m)return null;const n=isNaN(+m[1])?WN[m[1]]:+m[1],u=m[2][0];return Math.round(n*(u==='h'?3600:u==='m'?60:1));
}
const dur=n=>n>=60&&n%60===0?`${n/60} minute${n===60?'':'s'}`:n>=60?`${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`:`${n} second${n===1?'':'s'}`;
function coachDo(a,n){
 const g=L,live=g&&!g.res&&view==='play'&&cur==null;
 const need=()=>!live?'There is no game going right now. Start one and ask me again.':null;
 const clock=()=>need()||(!g.ck?'This game has no clock, so take all the time you want.':g.rated?'Rated games keep the clock fair, so I can not change it. Try a casual game.':null);
 let r;
 switch(a){
  case 'add_time':{if(r=clock())return r;n=clamp(n||60,1,3600);g.ck[g.me]+=n;players();keepLive();return `Added ${dur(n)} to your clock. You now have ${tm(g.ck[g.me])}.`}
  case 'bot_time':{if(r=clock())return r;const o=g.me==='w'?'b':'w';n=clamp(n||30,1,3600);g.ck[o]=Math.max(5,g.ck[o]-n);players();keepLive();return `Took ${dur(n)} off ${g.bot.n}'s clock. They have ${tm(g.ck[o])} left.`}
  case 'set_time':{if(r=clock())return r;n=clamp(n||300,5,10800);g.ck[g.me]=n;players();keepLive();return `Your clock is now set to ${tm(n)}.`}
  case 'pause':{if(r=clock())return r;g.paused=true;players();return 'Clock paused. Ask me to resume when you are ready.'}
  case 'resume':{if(r=clock())return r;g.paused=false;players();return 'Clock is running again.'}
  case 'no_clock':{if(r=clock())return r;g.ck=null;g.paused=false;players();keepLive();return 'Clock removed. Think as long as you like.'}
  case 'undo':{if(r=need())return r;if(g.rated)return 'Takebacks are off in rated games.';if(!g.mv.length)return 'There is nothing to take back yet.';ACT.undo();return 'Taken back.'}
  case 'hint':{if(r=need())return r;if(g.rated)return 'Hints are off in rated games.';if(side(g,g.mv.length)!==g.me)return 'Wait for your turn, then ask again.';ACT.hint({disabled:false});return 'Check the coach card for your hint.'}
  case 'flip':{ACT.flip();return 'Board flipped.'}
  case 'arrows':{if(say&&say.i!=null){showMoveArrows(g,say);return 'Arrows are on the board: red is what you played, green is better.'}return 'Play a move first, then I can draw it.'}
  case 'new_game':{const o=L;if(o&&!o.res&&o.rated)return 'Finish or resign this rated game first.';newGame(o?{tc:o.tc,elo:o.bot.e}:{elo:clamp(Math.round(P.elo),BMIN,BMAX)});return 'New game started. Good luck!'}
 }
 return null;
}
function parseCmd(q){
 q=q.toLowerCase();
 const ask=/\b(can|could|would|will|please|pls|give|let|i want|i need|add|increase|more|extra|another|make|set|turn|put)\b/.test(q);
 const opp=/\b(bot|opponent|computer|engine|them|their|him|her|his)\b/.test(q)||(L&&L.bot&&q.includes(L.bot.n.toLowerCase()));
 if(/\b(pause|freeze|stop)\b.*\b(clock|timer|time|game)\b|^pause\b|\bpause it\b/.test(q))return['pause'];
 if(/\b(resume|unpause|restart the clock|start the clock|continue the clock)\b/.test(q))return['resume'];
 if(/\b(remove|turn off|disable|get rid of|no more)\b.*\b(clock|timer)\b/.test(q))return['no_clock'];
 if(opp&&/\b(less|remove|take|reduce|cut|lower|subtract|minus)\b/.test(q)&&/\b(time|clock|min|mins|minutes?|secs?|seconds?)\b/.test(q))return['bot_time',amount(q)];
 if(/\bset\b.*\b(clock|timer|time)\b.*\bto\b/.test(q))return['set_time',amount(q)];
 if(ask&&/\b(more|extra|add|increase|bonus|another|longer|additional|give)\b/.test(q)&&/\b(time|clock|min|mins|minutes?|secs?|seconds?|hours?)\b/.test(q))return['add_time',amount(q)];
 if(/\b(take ?back|undo|go back a move|redo my move|take it back)\b/.test(q))return['undo'];
 if(/\bhint\b|what should i (play|do|move)|give me the (best )?move/.test(q))return['hint'];
 if(/\b(flip|rotate|turn)\b.*\bboard\b|^flip\b/.test(q))return['flip'];
 if(/\barrows?\b|draw (it|that)|show (it|that|me) on the board/.test(q))return['arrows'];
 if(/\b(new|another|next|fresh)\s+game\b|\b(restart|start over|rematch)\b/.test(q))return['new_game'];
 return null;
}
function coachReply(t){$('aout').textContent=t;if(window.Companion&&window.Companion.enabled)window.Companion.speak(t)}

$('ask').onsubmit=async e=>{e.preventDefault();const g=game(),q=$('askq').value.trim()||'Explain this move to me.';
 const cmd=parseCmd(q);if(cmd){const t=coachDo(cmd[0],cmd[1]);if(t){$('askq').value='';coachReply(t);return}}
 if(!g)return;if(!ai){$('aout').textContent='Open questions need Claude, so they only work inside the Claude app. Game commands still work here: try "more time", "pause", "take back", "hint" or "new game".';return}
 const p=vr?null:ply(),i=(p||0)-1,card=$('coach').innerText,fen=B.fen,bt=e.target.querySelector('button');bt.disabled=true;$('aout').textContent='Thinking…';
 const san=l=>{const c=new Chess(l.f);return l.pv.map(u=>{const m=mv(c,u);return m?m.san:''}).join(' ')};
 let eng='';if(!vr&&i>=0){const f=fens(g);if(lines(g.pos[i]))eng+=`Engine's best line before the move: ${san({f:f[i],pv:g.pos[i].l[0].pv})}\n`;if(lines(g.pos[i+1]))eng+=`Engine's line after the move: ${san({f:f[i+1],pv:g.pos[i+1].l[0].pv})}\n`}
 const board=new Chess(fen).ascii();
 try{const r=await ai(`You are a friendly chess coach. The student is rated about ${Math.round(P.elo)}. Answer in at most 5 short sentences, plain English, plain text with no markdown. Only state tactics that the engine lines below support, and check squares against the board. If you are not sure, say so.\nYou can also change the game for the student. If they ask for something like more time, pausing, a takeback, a hint, flipping the board, arrows or a new game, reply briefly and end with one final line exactly like ACTION: add_time 120 (seconds). Other actions: bot_time <seconds>, set_time <seconds>, pause, resume, no_clock, undo, hint, flip, arrows, new_game. Only add an ACTION line when they ask for a change.\n\nBoard now (uppercase is White):\n${board}\nFEN: ${fen}\nMoves so far: ${sanOf(g).slice(0,p==null?99:p).join(' ')}\n${eng}Coach card shown to the student: ${card}\n\nStudent asks: ${q}`,{modelTier:'complex',onText:({text})=>$('aout').textContent=text.replace(/\n?ACTION:.*$/s,'')});const am=/ACTION:\s*([a-z_]+)(?:\s+(\d+))?/.exec(r.text),said=r.text.replace(/\n?ACTION:.*$/s,'').trim();$('aout').textContent=said;if(am){const t=coachDo(am[1],am[2]?+am[2]:null);if(t)coachReply((said?said+' ':'')+t)}}
 catch(x){$('aout').textContent=x&&x.code==='rate_limited'?'Too many questions right now. Try again in a bit.':x&&x.code==='not_granted'?'The coach needs your permission to use Claude for this.':'Could not get an answer. Try again.'}
 bt.disabled=false};

/* ---------- setup ---------- */
const O=Object.assign({kind:'rated',tc:'600',elo:1000,color:'auto'},ls.get('opt')||{});
const seg=(k,opts,v)=>`<div class="seg" data-k="${k}">${opts.map(([a,b])=>`<button type="button" data-v="${a}" class="${String(v)===String(a)?'on':''}" aria-pressed="${String(v)===String(a)}">${b}</button>`).join('')}</div>`;
function setup(){
 $('game').hidden=true;$('page').hidden=true;const s=$('setup');s.hidden=false;
 if(!P.elo){s.innerHTML=`<div class="card hero" style="max-width:640px"><h2>What is your rating?</h2><p>Use your number from another chess site if you have one. It moves after every rated game, so a guess is fine.</p><div class="seg">${[[400,'Just learned'],[800,'I play a little'],[1200,'I know tactics'],[1600,'Club player']].map(([v,t])=>`<button data-e="${v}">${t}, ${v}</button>`).join('')}</div><form class="row" id="ef"><input id="en" type="number" min="100" max="3000" placeholder="Or type it" aria-label="Your rating" style="width:150px"><button class="go">Start here</button></form></div>`;
  const set=v=>{v=+v;if(!(v>=100&&v<=3000))return;P.elo=Math.round(v);P.hist=[[Date.now(),P.elo]];O.elo=clamp(P.elo,BMIN,BMAX);saveP();setup()};
  s.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>set(b.dataset.e));$('ef').onsubmit=e=>{e.preventDefault();set($('en').value)};return}
 const rt=O.kind==='rated',res=G.filter(g=>g.res&&g.rated).slice(0,10);
 s.innerHTML=`<div class="grid"><div class="card hero"><h2>${rt?'Rated game':'Casual game'}</h2>${seg('kind',[['rated','Rated'],['casual','Casual']],O.kind)}
 <p>${rt?`You will face a computer opponent rated ${clamp(P.elo-60,BMIN,BMAX)} to ${clamp(P.elo+60,BMIN,BMAX)}. The coach explains every move after you play it.`:'Pick any strength. Hints, takebacks and the evaluation bar are on, and your rating does not change.'}</p>
 ${rt?'':`<label for="el"><strong>Opponent: <span id="elv">${O.elo}</span></strong></label><p><input id="el" type="range" min="${BMIN}" max="${BMAX}" step="50" value="${O.elo}" style="width:100%;padding:0;border:0;background:none;accent-color:#7b62d9"></p>${seg('color',[['auto','Either side'],['w','White'],['b','Black']],O.color)}`}
 <h3>Clock</h3>${seg('tc',Object.entries(TC).map(([k,v])=>[k,v[0]]),O.tc)}<button class="go" id="start" style="font-size:20px;padding:12px 26px">Play</button></div>
 <div class="card"><h2>Your rating</h2><p class="big">${P.elo}</p><p class="mute">${P.rn<10?`Still settling, ${10-P.rn} more rated game${10-P.rn===1?'':'s'} until it means much.`:`${P.rn} rated games`}</p>
 <div class="row">${res.length?res.map(g=>`<span class="tag ${g.res.r===1?'best':g.res.r?'book':'blunder'}">${g.res.r===1?'W':g.res.r?'D':'L'}</span>`).join(''):'<span class="mute">Your last ten results go here.</span>'}</div>
 <p><button id="sndb" aria-pressed="${!!P.set.sound}">${P.set.sound?'Sound on':'Sound off'}</button></p></div></div>`;
 s.querySelectorAll('.seg').forEach(d=>d.onclick=e=>{const b=e.target.closest('[data-v]');if(b){O[d.dataset.k]=b.dataset.v;ls.set('opt',O);setup()}});
 const el=$('el');if(el)el.oninput=()=>{O.elo=+el.value;$('elv').textContent=O.elo;ls.set('opt',O)};
 $('sndb').onclick=()=>{P.set.sound=!P.set.sound;saveP();setup()};
 $('start').onclick=()=>newGame(rt?{rated:true,tc:O.tc}:{elo:O.elo,tc:O.tc,color:O.color});
}

/* ---------- review list ---------- */
const page=h=>{$('game').hidden=true;$('setup').hidden=true;$('page').hidden=false;$('page').innerHTML=h};
async function openGame(g){A=g;vr=null;view='review';B.flip=g.me==='b';cur=0;if(location.hash!=='#review')history.replaceState(null,'','#review');nav();if(!g.sum||!g.pos.length){show();analyse(g,null,p=>{const e=$('prog');if(e)e.textContent=`Analyzing ${Math.round(p*100)}%`}).then(()=>{if(A===g&&view==='review')show()})}else show()}
function reviewList(){
 page(`<div class="grid"><div class="card"><h2>Your games</h2>${G.length?G.slice(0,100).map((g,i)=>`<button class="li" data-g="${i}"><span class="tag ${g.res?g.res.r===1?'best':g.res.r?'book':'blunder':''}">${g.res?g.res.r===1?'Won':g.res.r?'Draw':'Lost':'Game'}</span><span>${g.names?esc(g.names.w+' vs '+g.names.b):`vs ${esc(g.bot.n)} (${g.bot.e})`}<br><small>${esc(g.op||'')}${g.op?', ':''}${new Date(g.id).toLocaleDateString()}</small></span><span class="r">${g.sum&&g.me&&g.sum[g.me].a!=null?g.sum[g.me].a+'%':''}</span></button>`).join(''):'<p>Finish a game and it lands here with a full review.</p>'}</div>
 <div class="card"><h2>Bring in a game</h2><p>Paste a PGN from Chess.com, Lichess or anywhere else and get the same full review.</p><textarea id="pg" rows="8" aria-label="PGN" placeholder="1. e4 e5 2. Nf3 Nc6 …"></textarea><div class="seg" id="pside"><button class="on" data-v="w">I was White</button><button data-v="b">I was Black</button></div><button class="go" id="imp">Review this game</button><p id="ierr" role="status"></p></div></div>`);
 $('page').querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>openGame(G[+b.dataset.g]));
 let sd='w';$('pside').onclick=e=>{const v=e.target.dataset.v;if(!v)return;sd=v;[...$('pside').children].forEach(b=>b.classList.toggle('on',b.dataset.v===v))};
 $('imp').onclick=()=>{const c=new Chess(),t=$('pg').value.trim();if(!t||!c.load_pgn(t,{sloppy:true})||!c.history().length){$('ierr').textContent='I could not read that. Paste the whole PGN, including the move numbers.';return}
  const h=c.header(),ms=c.history({verbose:true}).map(U),R={'1-0':'w','0-1':'b'}[h.Result];
  const g={id:Date.now(),me:sd,imp:true,names:{w:h.White||'White',b:h.Black||'Black'},bot:{n:sd==='w'?h.Black||'Black':h.White||'White',e:0},mv:ms,pos:[],res:h.Result==='1/2-1/2'?{r:.5,how:''}:R?{r:R===sd?1:0,how:''}:null};
  if(h.FEN)g.start=h.FEN;G.unshift(g);saveG(g);openGame(g)};
}

/* ---------- puzzles ---------- */
let Z=null;const DAY=864e5;
function puzzles(){
 const due=own.filter(x=>x.due<=Date.now()),left=window.PUZZLES.filter((_,i)=>!P.pz[i]);
 page(`<div class="grid"><div class="card" style="background:var(--pink)"><h2>Your own mistakes</h2><p class="big">${due.length}</p><p>${own.length?`ready now, ${own.length} saved in total. Solve one and it comes back later, so it sticks.`:'Every mistake and blunder you make in a game turns into a puzzle here.'}</p><button class="go" id="zo" ${due.length?'':'disabled'}>Fix my mistakes</button></div>
 <div class="card" style="background:var(--sky)"><h2>Training set</h2><p class="big">${left.length}</p><p>of ${window.PUZZLES.length} unsolved. Each has exactly one winning move. Best streak: ${P.best||0}.</p><div class="row">${[[1,'Warm-up'],[2,'Medium'],[3,'Hard']].map(([l,t])=>`<button data-l="${l}">${t}</button>`).join('')}</div></div></div><div id="zz" style="margin-top:14px"></div>`);
 $('zo').onclick=()=>nextZ('own');$('page').querySelectorAll('[data-l]').forEach(b=>b.onclick=()=>nextZ(+b.dataset.l));
}
function nextZ(src){
 let z,i=-1;if(src==='own')z=own.filter(x=>x.due<=Date.now()&&(!Z||x!==Z.z))[0]||own.filter(x=>x.due<=Date.now())[0];
 else{let c=window.PUZZLES.map((p,i)=>[p,i]).filter(([p,i])=>p.l===src&&!P.pz[i]&&(!Z||Z.i!==i));if(!c.length)c=window.PUZZLES.map((p,i)=>[p,i]).filter(([p])=>p.l===src);[z,i]=c[Math.floor(Math.random()*c.length)]||[]}
 if(!z){Z=null;puzzles();return}
 Z={z,i,src,n:0,bad:false,done:false,fen:z.f,last:null,arrows:[],msg:{title:src==='own'?'You played '+z.was+' here':'Find the best move',text:src==='own'?'It was a mistake. What is better?':`${z.f.split(' ')[1]==='w'?'White':'Black'} to play.`}};drawZ();
}
function drawZ(anim){
 view='puzzle';$('setup').hidden=true;$('page').hidden=true;$('game').hidden=false;const c=Z.z.f.split(' ')[1];B.flip=c==='b';B.fen=Z.fen;B.last=Z.last;B.sel=null;B.arrows=Z.arrows;B.can=Z.done||Z.wait?null:c;B.premode=false;B.pq=[];B.on=solve;paint(anim);
 $('ptop').innerHTML=`<span class="tag">${esc(Z.done?Z.z.t:Z.src==='own'?'From your game':['','Warm-up','Medium','Hard'][Z.z.l])}</span>`;$('pbot').innerHTML=`<span>${c==='w'?'White':'Black'} to play</span><span class="mute">Streak ${P.streak||0}</span>`;
 $('ev').hidden=true;$('askc').hidden=true;$('mc').hidden=true;$('xtra').innerHTML='';const m=Z.msg;
 $('coach').innerHTML=`<h3><span class="${m.k||''}">${esc(m.title)}</span></h3><p>${esc(m.text)}</p>`;
 $('ctl').innerHTML=(Z.done?'<button class="go" data-z="next">Next puzzle</button>':'<button data-z="hint">Hint</button><button data-z="show">Show answer</button>')+'<button data-z="menu">All puzzles</button>';
 $('ctl').querySelectorAll('[data-z]').forEach(b=>b.onclick=e=>{e.stopPropagation();ZA[b.dataset.z]()});
}
const ZA={next:()=>nextZ(Z.src),menu(){Z=null;location.hash='puzzles';view='puzzles';route()},
 hint(){Z.bad=true;const u=Z.z.s[Z.n],F=C.facts(Z.fen,u);Z.msg={title:'Hint',text:`Use the ${PN[new Chess(Z.fen).get(u.slice(0,2)).type]} on ${u.slice(0,2)}.`+(F.f.length?` The move ${F.f[0]}.`:'')};drawZ()},
 show(){Z.bad=true;Z.arrows=[[Z.z.s[Z.n],0]];const F=C.facts(Z.fen,Z.z.s[Z.n]);endZ(false,`The move is ${F.san}${F.f.length?', which '+F.f.join(' and '):''}.`)}};
function endZ(ok,t){
 Z.done=true;const clean=ok&&!Z.bad,z=Z.z;
 if(Z.src==='own'){z.n=clean?(z.n||0)+1:0;z.due=Date.now()+(clean?[1,3,7,21,60][Math.min(4,z.n-1)]*DAY:6e5);saveOwn()}else if(clean)P.pz[Z.i]=1;
 if(clean){P.streak=(P.streak||0)+1;P.best=Math.max(P.best||0,P.streak)}else P.streak=0;saveP();
 Z.msg={k:ok?'best':'mistake',title:ok?(clean?'Solved':'That is it'):'Here is the answer',text:t};tone(ok?784:300,.25);drawZ(true);
}
async function solve(u){
 const z=Z,f=z.fen,w=z.z.s[z.n],c=new Chess(f),m=mv(c,u);if(!m)return;snd(m);const F=C.facts(f,u);
 let ok=u===w||c.in_checkmate();
 if(!ok){z.wait=true;z.fen=c.fen();z.last=u;z.msg={title:'Checking '+m.san+'…',text:''};drawZ(true);
  const o=overAt(c.fen()),a=await EA.run(f,{d:13,mt:900,mp:2}),b=o?null:await EA.run(c.fen(),{d:13,mt:900});if(Z!==z)return;const J=C.judge(f,u,a,b,false,o);z.wait=false;
  if(J.loss<2.5){endZ(true,`${m.san} works too. The engine's pick was ${C.facts(f,w).san}.`);return}
  z.bad=true;const T=b?C.facts(c.fen(),b.lines[0].pv[0],false):null;z.fen=f;z.last=null;z.msg={k:'mistake',title:'Not '+m.san,text:(T?`They answer ${T.san}${T.f.length?', which '+T.f[0]:''}. `:'')+'Try again.'};drawZ();return}
 z.fen=c.fen();z.last=u;
 if(z.n+2<z.z.s.length&&!c.in_checkmate()){z.n+=2;const r=z.z.s[z.n-1];z.wait=true;z.msg={k:'best',title:m.san+' is right',text:'Keep going.'};drawZ(true);setTimeout(()=>{if(Z!==z)return;const q=mv(c,r);snd(q);z.fen=c.fen();z.last=r;z.wait=false;drawZ(true)},600);return}
 endZ(true,`${m.san}${F.f.length?' '+F.f.join(' and '):' was the only winning move'}.`);
}

/* ---------- progress ---------- */
function progress(){
 const gs=G.filter(g=>g.sum&&g.me),rg=G.filter(g=>g.res&&!g.imp),n=r=>rg.filter(g=>g.res.r===r).length,h=P.hist||[];
 const ph=[0,1,2].map(i=>gs.reduce((s,g)=>[s[0]+g.sum.ph[i].a,s[1]+g.sum.ph[i].n],[0,0])),tags={};gs.slice(0,30).forEach(g=>Object.entries(g.sum.tags).forEach(([k,v])=>tags[k]=(tags[k]||0)+v));
 const T={hang:'Losing pieces',mate:'Allowing mate',fork:'Walking into forks',missed:'Missing tactics',position:'Weak plans',stale:'Throwing away wins'},ts=Object.entries(tags).sort((a,b)=>b[1]-a[1]),mx=ts.length?ts[0][1]:1;
 const ops={};G.filter(g=>g.res&&g.op).forEach(g=>{const k=g.op.split(',')[0]+(g.me==='w'?' as White':' as Black');(ops[k]=ops[k]||[0,0]);ops[k][0]+=g.res.r;ops[k][1]++});
 const lo=Math.min(...h.map(x=>x[1]))-20,hi=Math.max(...h.map(x=>x[1]))+20,X=i=>40+i/Math.max(1,h.length-1)*350,Y=v=>180-(v-lo)/(hi-lo)*165;
 const bar=(l,v,p,c)=>`<div class="br"><span>${l}</span><i style="width:${Math.max(3,p)}%;${c?`background:var(--${c})`:''}"></i><strong>${v}</strong></div>`;
 page(`<div class="grid"><div class="card"><h2>Rating</h2>${h.length>1?`<svg class="ch" viewBox="0 0 400 200" role="img" aria-label="Rating over time, now ${P.elo}"><text x="0" y="${Y(hi-20)+4}">${hi-20}</text><text x="0" y="${Y(lo+20)+4}">${lo+20}</text><polyline fill="none" stroke="#8a70e0" stroke-width="4" stroke-linejoin="round" points="${h.map((x,i)=>X(i)+','+Y(x[1])).join(' ')}"/><circle cx="${X(h.length-1)}" cy="${Y(P.elo)}" r="6" fill="#8a70e0" stroke="currentColor" stroke-width="2.5"/></svg>`:'<p>Play a rated game to start the graph.</p>'}<p>${rg.length} game${rg.length===1?'':'s'}: ${n(1)} won, ${n(.5)} drawn, ${n(0)} lost</p></div>
 <div class="card hero"><h2>${ts.length?'Work on this: '+T[ts[0][0]].toLowerCase():'What to work on'}</h2>${ts.length?`<p>${esc(C.TIPS[ts[0][0]])}</p>${ts.map(([k,v])=>bar(T[k],v,v/mx*100,'pink')).join('')}<p class="mute">Serious mistakes in ${gs.length===1?'your last reviewed game':`your last ${Math.min(30,gs.length)} reviewed games`}</p>`:'<p>After a few games the coach sorts your mistakes by type and tells you what costs you most.</p>'}</div>
 <div class="card"><h2>Accuracy by phase</h2>${gs.length?['Opening','Middlegame','Endgame'].map((l,i)=>{const a=ph[i][1]?Math.round(ph[i][0]/ph[i][1]):0;return bar(l,ph[i][1]?a+'%':'–',a)}).join(''):'<p>Needs one reviewed game.</p>'}</div>
 <div class="card"><h2>Openings</h2>${Object.keys(ops).length?`<table><tr><th>Opening</th><th>Games</th><th>Score</th></tr>${Object.entries(ops).sort((a,b)=>b[1][1]-a[1][1]).slice(0,10).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v[1]}</td><td>${Math.round(v[0]/v[1]*100)}%</td></tr>`).join('')}</table>`:'<p>Your results by opening go here.</p>'}</div></div>
 <p class="mute">Opponents use Stockfish 10 (GPLv3), slowed down to each rating. Ratings here are estimates and will not match another site exactly. Piece drawings by Colin M.L. Burnett (GPL).</p>`);
}

/* ---------- routing ---------- */
function nav(){const h=(location.hash||'#play').slice(1);document.querySelectorAll('nav a').forEach(a=>{if(a.hash.slice(1)===h)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')})}
function route(){
 if(!ready)return;nav();const h=(location.hash||'#play').slice(1);$('mc').hidden=false;$('aout').textContent='';
 if(!P.elo&&h!=='play'){location.hash='play';return}
 cur=null;vr=null;
 if(h==='review'){view='review';if(A){B.flip=A.me==='b';cur=0;show()}else reviewList()}
 else if(h==='puzzles'){view='puzzles';Z=null;puzzles()}
 else if(h==='progress'){view='progress';progress()}
 else{view='play';if(L){B.flip=L.me==='b';show()}else setup()}
}
document.querySelectorAll('nav a').forEach(a=>a.addEventListener('click',()=>{if(a.hash===location.hash){if(a.hash==='#review')A=null;if(a.hash==='#play'&&L&&L.res)L=null;route()}else if(a.hash==='#review')A=null}));
addEventListener('hashchange',route);
mkBoard();wireBoard();
load().then(()=>{const s=ls.get('live');if(s&&!s.res&&!L&&P.elo){L=s;say=null;route();turn()}});
/* ---------- show move arrows ---------- */
function showMoveArrows(g,c){
 if(!c||c.i==null)return;
 const arrows=[];const played=c.played||g.mv[c.i];
 const best=c.best||(function(){const J=verdict(g,c.i);return J?J.best:null})();
 if(best&&played!==best){arrows.push([played,1]);arrows.push([best,0])}else if(played){arrows.push([played,0])}
 B.arrows=arrows;paint();
}
/* ---------- companion toggle ---------- */
function setVoiceMode(v){const sg=document.getElementById('compseg');[...sg.children].forEach(c=>c.classList.toggle('on',c.dataset.cv===v));window.Companion.enabled=v!=='off';window.Companion.spectatorMode=v==='spectator';ls.set('voice',v)}
setVoiceMode(ls.get('voice')||'off');
const DEADSEG=function(e){const b=e.target.closest('[data-cv]');if(!b)return;const v=b.dataset.cv;[...this.children].forEach(c=>c.classList.toggle('on',c.dataset.cv===v));if(v==='off'){window.Companion.enabled=false;window.Companion.spectatorMode=false}else if(v==='companion'){window.Companion.enabled=true;window.Companion.spectatorMode=false}else{window.Companion.enabled=true;window.Companion.spectatorMode=true}};
document.getElementById('compseg').onclick=e=>{const b=e.target.closest('[data-cv]');if(b)setVoiceMode(b.dataset.cv)};
document.getElementById('eltest').onclick=async function(){const st=document.getElementById('elstat');this.disabled=true;st.hidden=false;st.textContent='Talking…';const r=await window.Companion.test();st.textContent=r||'Done.';this.disabled=false};
document.getElementById('elsave').onclick=function(){const k=document.getElementById('elkey').value.trim();if(k&&!/^•+$/.test(k)){window.Companion.setApiKey(k);this.textContent='Saved!';setTimeout(()=>this.textContent='Save',1500)}};(function(){const ek=document.getElementById('elkey');if(ek&&window.Companion&&window.Companion.getApiKey())ek.value='••••••••'})();
window.__sk={st:()=>({L,A,P,G,own,B,Z,view,say}),play:u=>B.on(u)};
}
