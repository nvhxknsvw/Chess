(function(){
const root = typeof window !== 'undefined' ? window : {};

/* ---- ElevenLabs config ---- */
const EL_KEY_STORE = 'sketch_el_key';
const EL_VOICE_STORE = 'sketch_el_voice';
const DEFAULT_VOICE = 'FGY2WhTYpPnrIDTdsKH5'; /* Laura: free premade voice, upbeat and a bit sassy */
let elKey = '', elVoice = DEFAULT_VOICE, currentAudio = null;
try { elKey = localStorage.getItem(EL_KEY_STORE) || ''; } catch(e){}
try { elVoice = localStorage.getItem(EL_VOICE_STORE) || DEFAULT_VOICE; } catch(e){}
if(elVoice === '21m00Tcm4TlvDq8ikWAM') elVoice = DEFAULT_VOICE; /* Rachel needs a paid plan */
let status = '';

/* ---- Web Speech API fallback ---- */
let wsVoice = null, wsReady = false;
function pickVoice(){
  const vs = speechSynthesis.getVoices();
  /* Prefer premium/natural voices, then female, then any English */
  const prem = vs.filter(v => /en/i.test(v.lang) && /premium|enhanced|natural|neural|eloquence/i.test(v.name));
  if(prem.length){ wsVoice = prem[0]; wsReady = true; return; }
  const fem = vs.filter(v => /samantha|karen|victoria|zira|hazel|susan|fiona|moira|tessa|allison|ava|serena|kate|veena|joana/i.test(v.name) && /en/i.test(v.lang));
  if(fem.length){ wsVoice = fem[0]; wsReady = true; return; }
  const en = vs.filter(v => /en/i.test(v.lang));
  if(en.length){ wsVoice = en[0]; wsReady = true; return; }
  if(vs.length){ wsVoice = vs[0]; wsReady = true; }
}
if(typeof speechSynthesis !== 'undefined'){
  speechSynthesis.onvoiceschanged = pickVoice;
  pickVoice();
}

/* ---- Caption system ---- */
function showCaption(text){
  const el = document.getElementById('comp-cap');
  if(!el) return;
  el.textContent = text;
  el.hidden = false;
  el.style.opacity = '1';
  clearTimeout(el._t);
  el._t = setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => { el.hidden = true; }, 500);
  }, Math.max(3500, text.length * 75 + 2000));
}

/* ---- SAN to spoken English ---- */
const PIECES = {N:'Knight', B:'Bishop', R:'Rook', Q:'Queen', K:'King'};
function sanToSpoken(san){
  if(!san) return '';
  if(/^O-O-O/.test(san)){
    let s = 'castles queenside';
    if(san.includes('#')) s += ', checkmate';
    else if(san.includes('+')) s += ', check';
    return s;
  }
  if(/^O-O/.test(san)){
    let s = 'castles kingside';
    if(san.includes('#')) s += ', checkmate';
    else if(san.includes('+')) s += ', check';
    return s;
  }
  let raw = san.replace(/[+#!?]/g, '');
  let promo = '';
  const pm = raw.match(/=([NBRQ])/);
  if(pm){ promo = ', promotes to ' + PIECES[pm[1]]; raw = raw.replace(/=[NBRQ]/, ''); }
  let piece = '';
  if(PIECES[raw[0]]){ piece = PIECES[raw[0]]; raw = raw.slice(1); }
  const cap = raw.includes('x');
  raw = raw.replace('x', '');
  const dest = raw.slice(-2), dis = raw.slice(0, -2);
  let spoken = '';
  if(piece){
    spoken = piece;
    if(dis) spoken += ' ' + dis;
    spoken += (cap ? ' takes on ' : ' to ') + spellSq(dest);
  } else {
    spoken = cap ? (dis + ' takes on ' + spellSq(dest)) : spellSq(dest);
  }
  spoken += promo;
  if(san.includes('#')) spoken += ', checkmate';
  else if(san.includes('+')) spoken += ', check';
  return spoken;
}
function spellSq(sq){ return sq[0] + ' ' + sq[1]; }

function convertTeach(text){
  if(!text) return '';
  return text.replace(/\b(O-O-O[+#]?|O-O[+#]?|[NBRQK][a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQK])?[+#]?|[a-h]x[a-h][1-8](?:=[NBRQK])?[+#]?|[a-h][1-8](?:=[NBRQK])?[+#]?)\b/g, m => {
    if(/[a-h][1-8]/.test(m) || /O-O/.test(m)) return sanToSpoken(m);
    return m;
  });
}

/* ---- ElevenLabs ---- */
async function elPost(text){
  return fetch('https://api.elevenlabs.io/v1/text-to-speech/' + elVoice + '?output_format=mp3_44100_64', {
    method: 'POST',
    headers: { 'xi-api-key': elKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: 'eleven_turbo_v2_5',
      voice_settings: { stability: 0.35, similarity_boost: 0.8, style: 0.6, use_speaker_boost: true } })
  });
}
/* find a voice this account may use: premade female, Laura first */
async function freeVoice(){
  const r = await fetch('https://api.elevenlabs.io/v2/voices?page_size=100', { headers: { 'xi-api-key': elKey } });
  if(!r.ok) return null;
  const vs = ((await r.json()).voices || []).filter(v => v.category === 'premade');
  const f = vs.filter(v => v.labels && v.labels.gender === 'female');
  const v = f.find(v => /^Laura/.test(v.name)) || f[0] || vs[0];
  return v ? v.voice_id : null;
}
async function elFetch(text){
  let r = await elPost(text);
  if(r.status === 402 || r.status === 404 || r.status === 400){
    const id = await freeVoice();
    if(id && id !== elVoice){ elVoice = id; try{ localStorage.setItem(EL_VOICE_STORE, elVoice) }catch(e){} r = await elPost(text); }
  }
  if(r.status === 401) throw new Error('the key was rejected, check it or make a new one');
  if(!r.ok){ let m = ''; try{ const j = await r.json(); m = j.detail && (j.detail.message || j.detail) }catch(e){} throw new Error('error ' + r.status + (m ? ': ' + m : '')); }
  return r.blob();
}

/* ---- TTS engine ---- */
async function speak(text, opts){
  if(!enabled) return;
  showCaption(text);
  if(currentAudio){ try{ currentAudio.pause(); currentAudio.currentTime=0; }catch(e){} currentAudio=null; }
  if(typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  if(elKey){
    try{
      const blob = await elFetch(text);
      const url = URL.createObjectURL(blob), a = new Audio(url);
      currentAudio = a;
      a.onended = () => { URL.revokeObjectURL(url); currentAudio = null; };
      await a.play();
      status = 'ElevenLabs voice is working.';
      return;
    } catch(e){ status = 'ElevenLabs did not work (' + (e.message || e) + '), so the browser voice is talking instead.'; console.warn('ElevenLabs error, falling back:', e); }
  }
  if(!wsReady || typeof speechSynthesis === 'undefined') return;
  if(!elKey) status = wsReady ? 'Using the browser voice. Add an ElevenLabs key for a better one.' : 'This browser has no voices.';
  try{ speechSynthesis.resume(); }catch(e){}
  const u = new SpeechSynthesisUtterance(text);
  u.voice = wsVoice;
  u.rate = opts && opts.rate || 1.0;
  u.pitch = opts && opts.pitch || 1.05;
  u.volume = 1;
  speechSynthesis.speak(u);
}

/* ---- helpers ---- */
/* pick without repeating the last few lines from the same bank */
const recent = new Map();
function pick(arr){
  if(!arr || !arr.length) return '';
  const used = recent.get(arr) || [];
  const keep = Math.min(used.length, Math.max(0, arr.length - 2));
  const fresh = arr.filter(x => !used.slice(-keep).includes(x));
  const s = (fresh.length ? fresh : arr)[Math.floor(Math.random() * (fresh.length || arr.length))];
  used.push(s); if(used.length > 12) used.shift(); recent.set(arr, used);
  return s;
}
function shortenTeach(t){ const s=t.split(/(?<=[.!?])\s+/); return s.slice(0,2).join(' '); }

/* ---- Dialogue banks ---- */
const BRILLIANT=[
  "Oh my god. That was FILTHY.",
  "Okay Bobby Fischer, calm down.",
  "That move just violated the Geneva Convention.",
  "I need a moment. That was beautiful.",
  "Did you just… yeah you did. Wow.",
  "The disrespect! I love it.",
  "That's the kind of move that makes engines reconsider their life choices.",
  "You just did surgery on that position.",
  "Magnus who? I only know you.",
  "That move had me standing up and I don't even have legs.",
  "I'm telling everyone about this one.",
  "Somebody clip that. Right now.",
  "That's a move they put in books. Chapter one, you.",
  "I'm genuinely speechless. Which is a problem, because talking is my whole job.",
  "That was art. Frame it. Hang it in the Louvre.",
  "You sacrificed WHAT? And it WORKS? Who raised you?",
  "The engine just slow clapped.",
  "That move came out of nowhere. Like a plot twist in a movie.",
  "I got chills. Actual chills. I'm software.",
  "Tal would've been proud of that one.",
  "This is the move you tell your grandkids about.",
  "Stop it. You're scaring me. In a good way.",
  "Brilliant. Brilliant! Double exclamation mark!",
  "Your opponent is going to need therapy after that.",
  "That's not a chess move, that's a flex.",
  "Oh you're one of THOSE players. The dangerous kind."
];
const GREAT=[
  "Ooh nice one!",
  "Clean. Very clean.",
  "See, THIS is why we play chess.",
  "That was smooth, not gonna lie.",
  "Yeah that's a good move right there.",
  "My guy is cooking!",
  "Strong move. Respect.",
  "You saw that? Most people wouldn't.",
  "That's textbook but in a good way.",
  "Solid find. Keep it up.",
  "Ooh, spicy. I like it.",
  "That's the only move that works there, and you found it.",
  "Big brain energy.",
  "Okay, you've been studying. I see you.",
  "The chef has entered the kitchen.",
  "That's the stuff. Great move.",
  "You're seeing the board really well right now.",
  "Nice. That one was hard to find.",
  "Sharp. Very sharp.",
  "That's a grown-up chess move.",
  "Look at you, finding the critical move.",
  "I didn't even see that one coming. Great find.",
  "That's how you punish a position.",
  "Textbook tactic. Gorgeous."
];
const BEST=[
  "Engine move! You and Stockfish think alike.",
  "That's literally the best move. Perfect.",
  "Computer-level play right there.",
  "Couldn't have played it better myself. Well, I can't play at all, but still.",
  "Top engine line. You're locked in.",
  "Exactly right. No notes.",
  "Best move. Chef's kiss.",
  "That's what the computer wanted. Nailed it.",
  "Perfect. Ten out of ten.",
  "Are you secretly a robot? Because that was a robot move.",
  "The engine agrees with you. That never happens.",
  "Precision. Pure precision.",
  "Correct. Boring to say, fun to watch.",
  "That's the move. That's THE move.",
  "You're playing like the engine is whispering in your ear.",
  "No mistakes. Keep that energy.",
  "Bullseye.",
  "Right on the money.",
  "Flawless. Keep stacking them.",
  "That's the one. I'd have picked that too. Eventually. Probably."
];
const GOOD=[
  "Yeah that works.",
  "Solid.",
  "Good enough to get the job done.",
  "No complaints here.",
  "Reasonable move, keep going.",
  "Fine move. Nothing wrong with it.",
  "Sensible.",
  "That's a normal human move. I respect it.",
  "Okay, okay. Steady.",
  "Not flashy, but it holds.",
  "Safe and sound.",
  "That'll do.",
  "Keeping it tidy. Good.",
  "Yep, that's playable.",
  "Quiet move. Quiet is fine.",
  "Good. Keep developing.",
  "Nothing fancy, nothing broken."
];
const INACCURACY=[
  "Hmm, that wasn't terrible but there was something better.",
  "Close but not quite. You're in the neighborhood though.",
  "A little off. Not the end of the world.",
  "That's... fine. It's fine. It's just fine.",
  "You had something spicier there but okay.",
  "Slightly wobbly. Let's tighten up.",
  "Eh. Not your best, not your worst.",
  "The engine raised one eyebrow at that.",
  "Small slip. Nobody saw. Except me. And the engine.",
  "Hmm. A bit passive.",
  "That works, but it gives them a little breathing room.",
  "That's a B minus move. We want A's.",
  "Not a disaster, just a little imprecise.",
  "You left a bit of value on the table there.",
  "Close! Just not the sharpest option."
];
const MISTAKE=[
  "Oh no. Oh no no no.",
  "That's gonna cost you. Ouch.",
  "Wait, why did you— okay, never mind. We move.",
  "That was rough. Let me explain why.",
  "Ugh, that hurt to watch.",
  "Okay so that was a mistake. Here's the thing—",
  "Bro. What was that.",
  "I physically recoiled. Let me tell you what happened.",
  "Hmm. That one's going in the puzzle pile.",
  "Yikes. Okay, deep breath.",
  "That's a mistake, but you can still fight.",
  "Oof. The evaluation bar just moved, and not in your favor.",
  "I wouldn't have done that. Here's why.",
  "That gave away a lot.",
  "Not great. Let's figure out what went wrong.",
  "You rushed that one, didn't you?",
  "Ooh. Your opponent's eyes just lit up.",
  "That one stung. Here's the problem."
];
const BLUNDER=[
  "WHAT. What are you DOING.",
  "Oh my GOD. I can't watch this.",
  "I just threw up a little. That was horrible.",
  "That piece had a FAMILY!",
  "Delete this game from your memory. Actually wait, learn from it.",
  "I am in PAIN right now.",
  "Sir. Ma'am. What in the world.",
  "The engine just had a stroke looking at that move.",
  "I need you to take a deep breath and think about what you just did.",
  "That move is a war crime.",
  "I'm filing a police report for what you just did to your own position.",
  "NOOOOO. Why. Why would you do that.",
  "Did your cat walk across the keyboard?",
  "I'm going to pretend I didn't see that.",
  "That piece is not coming home. Rest in peace.",
  "You just gift wrapped that for them. With a bow.",
  "The evaluation bar just fell off a cliff.",
  "Somewhere, a chess coach just felt a disturbance.",
  "Okay. Okay. We can recover. Probably. Maybe. No.",
  "That's a blunder. Capital B. Bold. Underlined.",
  "Ah yes, the famous hang everything opening.",
  "Your pieces are filing a complaint with HR.",
  "I've seen a lot of moves. That was one of them.",
  "Oh you're playing for the other team now? Cool cool cool.",
  "That was so bad the opponent might think it's a trap."
];
const MISS=[
  "You missed something huge there!",
  "Oh noo, you had something amazing and walked right past it.",
  "There was gold in that position and you left it on the table.",
  "SO close to finding it. Ugh.",
  "You had the move of the game right there and you didn't see it.",
  "There was a tactic hiding there. Sneaky little thing.",
  "You had them! You HAD them!",
  "A free win was sitting right there, waving at you.",
  "Always check checks, captures, and threats. There was a big one.",
  "Oof, missed opportunity. It happens to everyone.",
  "That was a chance to punish them. Next time.",
  "The winning move was right there. Look again after the game."
];
/* reactions when the opponent (bot) slips */
const OPP_SLIP=[
  "Wait, they just messed up. Look closely!",
  "Ooh, the bot slipped. There's something good for you here.",
  "Your opponent just blundered. Don't miss it!",
  "They left something hanging. Go get it.",
  "That was a gift. Say thank you and take it.",
  "The bot is having a moment. Punish it!",
  "Free stuff alert. Check captures.",
  "Opportunity knocks. Answer the door."
];
/* game start */
const GAME_START=[
  "Alright, let's do this. Good luck!",
  "New game! I believe in you. Mostly.",
  "Okay, focus mode. Let's go.",
  "I'm here, I'm watching, I'm judging. Lovingly.",
  "Let's play some chess. Show me what you got.",
  "Remember: develop your pieces, castle early, don't hang your queen.",
  "Fresh board, fresh start. Let's get a win.",
  "Game on. Try not to blunder in the first ten moves. No pressure.",
  "Here we go. Deep breaths. Center control.",
  "Let's cook.",
  "Ready? Because I'm ready. I was born ready. Literally, I was coded ready."
];
const GAME_START_NAMED=[
  "You're up against {bot}. Rated {elo}. You got this.",
  "{bot} is rated {elo}. Let's show them who's boss.",
  "Today's opponent: {bot}. I heard they hang pieces. Just kidding. Maybe.",
  "{bot} at {elo}. Fair fight. Go win it."
];
const WIN=[
  "YOU WON! Let's goooo!",
  "Victory! That's what I'm talking about.",
  "GG. Clean win.",
  "And that's the game. Well played!",
  "Winner winner, chicken dinner.",
  "You just sent them back to the opening book.",
  "Dub secured. Rating going up!",
  "I knew you had it. I always knew. I never doubted. Once.",
  "Beautiful. Take a victory lap.",
  "That's a W. Screenshot it."
];
const WIN_MATE=[
  "CHECKMATE! Oh that's so satisfying.",
  "Mate! The king has left the building.",
  "Checkmate. Chef's kiss. Lights out.",
  "Checkmate! That's the best way to win.",
  "Game over, king down. Nicely done."
];
const LOSE=[
  "Ah, tough one. We'll get them next time.",
  "That's a loss, but every loss is a lesson.",
  "GG. Let's review it and come back stronger.",
  "Oof. It happens. Even Magnus loses.",
  "Don't tilt. Breathe. Review. Queue again.",
  "That hurt. But you learned something, right? Right?",
  "Losses are just puzzles you haven't solved yet.",
  "Shake it off. Next game is yours.",
  "The bot got lucky. That's my official statement.",
  "Let's check the review. I bet there's one moment that flipped it."
];
const LOSE_TIME=[
  "Flagged! The clock got you.",
  "You ran out of time. The clock is undefeated.",
  "Time's up. Next time, move a bit faster in the opening.",
  "Lost on time. Painful. The position might've been fine!"
];
const DRAW=[
  "A draw. Honestly? Respectable.",
  "Half a point each. Everyone goes home happy. Sort of.",
  "Draw! Nobody wins, nobody cries.",
  "It's a tie. Chess is fair like that.",
  "Draw. We'll call it a moral victory."
];
const STALEMATE=[
  "STALEMATE? Oh no. Oh no no no.",
  "Stalemate! Always give the king a square to breathe.",
  "A stalemate. That's the chess version of tripping at the finish line."
];
const TAKEBACK=[
  "Take back granted. I didn't see anything.",
  "Undo! We pretend that never happened.",
  "Time machine activated.",
  "Second chances. Don't waste it.",
  "Rewinding. Think a little longer this time.",
  "Fine, fine. One more try.",
  "Ctrl Z. The most powerful move in chess.",
  "Okay, take it back. Check checks, captures, and threats first."
];
const HINT=[
  "Here's a little nudge.",
  "Hint time. Look carefully.",
  "I'll give you a clue, but you gotta find the rest.",
  "Psst. Look over here.",
  "Need help? No shame. Check the highlighted piece.",
  "Okay, I'll point you in the right direction."
];
const LOW_TIME=[
  "Clock check! You're running low.",
  "Time! Move faster!",
  "Hurry up, the clock is ticking!",
  "You're in time trouble. Simple moves now.",
  "Under twenty seconds. Don't think, just play.",
  "Tick tock, tick tock!"
];
const YOUR_CHECK=[
  "Check! Keep the pressure on.",
  "Ooh, check. Their king is sweating.",
  "Checking the king. I like the aggression.",
  "Check! Make them squirm."
];
const PROMOTE=[
  "Promotion! A new queen is born.",
  "The little pawn that could. Now it's a queen!",
  "From pawn to royalty. What a glow up."
];
/* idle / thinking chatter, some funny, some just tips */
const IDLE=[
  "Take your time. Actually, don't take too long.",
  "You good? Just checking.",
  "Still thinking? That's fine. Thinking is good.",
  "Look for checks, captures, and threats. In that order.",
  "Tip: before you move, ask what your opponent wants to do.",
  "Tip: a knight on the rim is dim. Knights love the center.",
  "Tip: rooks love open files.",
  "Tip: if you're ahead in material, trade pieces. Not pawns.",
  "Tip: in the endgame, your king becomes a fighter. Use it.",
  "Tip: don't move the same piece twice in the opening unless you have to.",
  "Fun fact: there are more possible chess games than atoms in the observable universe.",
  "Fun fact: the longest possible chess game is over five thousand moves.",
  "Fun fact: the word checkmate comes from Persian, shah mat, meaning the king is helpless.",
  "Fun fact: the queen used to be the weakest piece. She only moved one square diagonally.",
  "Fun fact: the folding chessboard was reportedly invented by a priest who wasn't allowed to play.",
  "Fun fact: castling was only added to chess around the fourteen hundreds.",
  "I'm not rushing you. The clock is, but I'm not.",
  "I'd help but my only chess strategy is yelling.",
  "Whatever you do, don't hang your queen. That's all I ask.",
  "Sometimes the best move is a quiet one.",
  "Trust your calculation. Then double check it.",
  "Imagine the board after your move. What can they take?",
  "Hmm. I'd go for it. Not sure what it is, but I'd go for it.",
  "Watch out for back rank mates. Give your king some air.",
  "If you don't know what to do, improve your worst piece.",
  "Fun fact: the number of possible positions after just four moves each is over three hundred billion.",
  "I'm just vibing. Take your time.",
  "Breathe in. Breathe out. Don't blunder."
];
const SPEC_OPENING=[
  "Alright, we got a game. Let's see what happens.",
  "Oh we're doing this opening? Interesting choice.",
  "Classic start. Nothing crazy yet.",
  "Okay okay, setting up the pieces. Standard stuff.",
  "The opening is like the credits before the movie. Important but we're waiting for the action.",
  "Both sides developing. This is the calm before the storm.",
  "Control the center. Everyone says it because it's true.",
  "Early game. Get those knights and bishops out.",
  "Nobody's panicking yet. Give it five moves.",
  "This opening has been played a million times. Let's make it a million and one.",
  "Theory, theory, theory. Wake me up when someone takes something."
];
const SPEC_MIDDLEGAME=[
  "Now we're getting into it.",
  "Things are heating up in the center.",
  "The pieces are starting to argue with each other.",
  "Oh it's getting complicated now. I love it.",
  "Position is getting tense. Someone's gonna crack.",
  "Both sides with plans. Who executes better?",
  "Middlegame time. This is where games are decided.",
  "Lots of pieces, lots of possibilities.",
  "Look for weak squares. Every position has one.",
  "I smell a tactic somewhere. Can't find it, but I smell it.",
  "The bot is plotting something. I can feel it.",
  "Pieces everywhere. Chaos. Beautiful chaos."
];
const SPEC_TENSION=[
  "Oh this is getting SPICY.",
  "I can feel the tension from here.",
  "Someone's about to snap. The position can't hold.",
  "This is like a standoff in a western movie.",
  "The board is screaming right now.",
  "Everything is hanging by a thread.",
  "One wrong move and it's over. For someone.",
  "My heart rate is up and I don't have a heart."
];
const SPEC_WINNING=[
  "Oh yeah, this is looking good.",
  "The advantage is real. Don't throw it now.",
  "Cruising. Just don't do anything crazy.",
  "This should be winning. Famous last words though.",
  "In control. Keep the foot on the gas.",
  "You're ahead. Trade down and convert.",
  "The evaluation bar loves you right now.",
  "This is the part where you don't blunder. Please.",
  "Winning position. Now win the game."
];
const SPEC_LOSING=[
  "Uhh, this is not going great.",
  "We might be in trouble here folks.",
  "The position is slipping away...",
  "It's getting dark. Real dark.",
  "Okay we need a miracle or a blunder from the opponent.",
  "Don't give up. Make it messy.",
  "When you're losing, set traps. Bots fall for stuff sometimes.",
  "Defend, defend, defend. Then counterattack.",
  "It's not over until the king falls."
];
const SPEC_ENDGAME=[
  "And we're in the endgame now.",
  "Endgame technique time. This is where it counts.",
  "Down to the wire. Every move matters.",
  "The endgame is where games are won and lost. Mostly lost.",
  "Push those pawns. That's all I know about endgames.",
  "Activate your king! It's a fighting piece now.",
  "Passed pawns must be pushed. Old chess saying.",
  "Rooks belong behind passed pawns.",
  "Count the pawns. Count them again."
];
const SPEC_CAPTURE=[
  "Pieces are flying off the board!",
  "And there goes another one.",
  "Blood on the board.",
  "TRADE. Things are simplifying.",
  "Material exchange. Let's see who comes out ahead.",
  "They took something. Are you taking back?",
  "Capture! Check if you can recapture.",
  "Chomp.",
  "The pile of captured pieces grows.",
  "Snack time for the bot."
];
const SPEC_CHECK=[
  "CHECK! The king is under fire!",
  "Oh, check! Gotta deal with that.",
  "King's in trouble!",
  "Check! The king needs to move its royal behind.",
  "They're checking you. Block, capture, or run.",
  "Check! Don't panic. Three options: move, block, capture."
];
const SPEC_CASTLE=[
  "Castled. King is tucked away safely. For now.",
  "Good, get that king to safety.",
  "Smart. Castle early, castle often.",
  "The bot castled. Its king is hiding. Go find it.",
  "Castling. The only move where two pieces move at once."
];
const SPEC_QUEEN_MOVE=[
  "The queen enters the chat.",
  "Oh, bringing out the big guns.",
  "Queen on the move. She means business.",
  "Watch that queen. She's looking for trouble.",
  "Queen move! Check what she's attacking."
];
const SPEC_KNIGHT=[
  "Knight hop! Watch for forks.",
  "Horsey on the move.",
  "That knight is sneaky. Check what it's eyeing.",
  "The knight is doing that L thing again."
];
const SPEC_PROMOTE=[
  "They promoted! That's bad news.",
  "A new queen for them. Uh oh.",
  "Pawn made it to the end. That's a problem."
];
/* replies when coach controls the game */
const ACK=[
  "You got it.",
  "Done and done.",
  "Consider it handled.",
  "Sure thing.",
  "Easy.",
  "On it."
];

/* ---- State ---- */
let enabled = false, spectatorMode = false, lastSpecComment = 0, idleT = null;
const SPEC_COOLDOWN = 7000;
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o && o[k] != null ? o[k] : '');

/* ---- Interface ---- */
const Companion = {
  get enabled(){ return enabled; },
  set enabled(v){ enabled = !!v; if(!v){ clearTimeout(idleT); if(typeof speechSynthesis!=='undefined') speechSynthesis.cancel(); if(currentAudio){try{currentAudio.pause()}catch(e){}} const c=document.getElementById('comp-cap');if(c){c.hidden=true} }},
  get spectatorMode(){ return spectatorMode; },
  set spectatorMode(v){ spectatorMode = !!v; },

  setApiKey(key){ elKey = (key||'').trim(); try{localStorage.setItem(EL_KEY_STORE,elKey)}catch(e){} },
  getApiKey(){ return elKey; },
  setVoice(id){ elVoice = id||DEFAULT_VOICE; try{localStorage.setItem(EL_VOICE_STORE,elVoice)}catch(e){} },
  getVoice(){ return elVoice; },

  reactToMove(k, teachText, san){
    if(!enabled) return;
    clearTimeout(idleT);
    let lines, extra = '';
    const spokenTeach = convertTeach(teachText);
    switch(k){
      case 'brilliant': lines = BRILLIANT; break;
      case 'great': lines = GREAT; break;
      case 'best': lines = BEST; break;
      case 'good': case 'excellent': case 'book': lines = GOOD; break;
      case 'inaccuracy': lines = INACCURACY; extra = spokenTeach ? ' ' + shortenTeach(spokenTeach) : ''; break;
      case 'mistake': lines = MISTAKE; extra = spokenTeach ? ' ' + shortenTeach(spokenTeach) : ''; break;
      case 'blunder': lines = BLUNDER; extra = spokenTeach ? ' ' + shortenTeach(spokenTeach) : ''; break;
      case 'miss': lines = MISS; extra = spokenTeach ? ' ' + shortenTeach(spokenTeach) : ''; break;
      default: return;
    }
    /* ordinary good moves: don't talk every single time, or it gets annoying */
    if(lines === GOOD && Math.random() < 0.45){
      if(san && /=/.test(san)) speak(pick(PROMOTE));
      else if(san && /\+/.test(san) && Math.random() < 0.5) speak(pick(YOUR_CHECK));
      return;
    }
    speak(pick(lines) + extra);
  },

  spectate(moveInfo){
    if(!enabled) return;
    const {san, captured, check, castle, fen, moveNum, eval: ev} = moveInfo;
    /* a check against you or a promotion is worth saying even in companion mode */
    if(!spectatorMode){ if(/=/.test(san||'')) speak(pick(SPEC_PROMOTE)); return; }
    const now = Date.now();
    if(now - lastSpecComment < SPEC_COOLDOWN) return;
    let pool = null;
    if(/=/.test(san)) pool = SPEC_PROMOTE;
    else if(check) pool = SPEC_CHECK;
    else if(castle) pool = SPEC_CASTLE;
    else if(/^Q/.test(san) && moveNum > 4 && Math.random() < 0.6) pool = SPEC_QUEEN_MOVE;
    else if(/^N/.test(san) && moveNum > 4 && Math.random() < 0.3) pool = SPEC_KNIGHT;
    else if(captured) pool = SPEC_CAPTURE;
    else {
      const pieces = (fen.split(' ')[0].match(/[nbrq]/gi) || []).length;
      if(moveNum <= 8) pool = SPEC_OPENING;
      else if(pieces <= 6) pool = SPEC_ENDGAME;
      else if(ev != null && ev > 200) pool = SPEC_WINNING;
      else if(ev != null && ev < -200) pool = SPEC_LOSING;
      else if(moveNum > 15 && Math.random() < 0.4) pool = SPEC_TENSION;
      else pool = SPEC_MIDDLEGAME;
      if(Math.random() > 0.45) return;
    }
    if(pool){ lastSpecComment = now; speak(pick(pool), {rate:0.95,pitch:1.05}); }
  },

  /* it is your turn: in spectator mode, chat if you think for a while */
  yourTurn(){
    clearTimeout(idleT);
    if(!enabled || !spectatorMode) return;
    idleT = setTimeout(() => { if(enabled && spectatorMode && Date.now() - lastSpecComment > 5000){ lastSpecComment = Date.now(); speak(pick(IDLE)); } }, 22000 + Math.random() * 12000);
  },
  gameStart(o){
    if(!enabled) return;
    speak(o && o.bot && Math.random() < 0.5 ? fill(pick(GAME_START_NAMED), o) : pick(GAME_START));
  },
  gameEnd(r, how){
    clearTimeout(idleT);
    if(!enabled) return;
    if(r === 1) speak(how === 'checkmate' ? pick(WIN_MATE) : pick(WIN));
    else if(r === 0) speak(how === 'time' ? pick(LOSE_TIME) : pick(LOSE));
    else speak(how === 'stalemate' ? pick(STALEMATE) : pick(DRAW));
  },
  opponentSlip(){ if(enabled) speak(pick(OPP_SLIP)); },
  takeback(){ if(enabled) speak(pick(TAKEBACK)); },
  hint(){ if(enabled) speak(pick(HINT)); },
  lowTime(){ if(enabled) speak(pick(LOW_TIME)); },
  ack(text){ if(enabled) speak(pick(ACK) + ' ' + (text || '')); },

  commentOnPosition(fen, eval_score, moveNum){
    if(!enabled) return;
    const pieces = (fen.split(' ')[0].match(/[nbrq]/gi) || []).length;
    let comment;
    if(eval_score != null && Math.abs(eval_score) > 500)
      comment = eval_score > 0 ? "You're crushing it right now. This is basically over." : "Yeah this is rough. You might wanna resign and try again.";
    else if(eval_score != null && Math.abs(eval_score) > 200)
      comment = eval_score > 0 ? "You're doing well. Nice advantage." : "You're down a bit. Time to look for tricks.";
    else if(pieces <= 6) comment = "Endgame territory. Every pawn is precious now.";
    else if(moveNum <= 6) comment = "Still in the opening. Focus on development and king safety.";
    else comment = pick(["Position looks balanced. It's anyone's game.","Interesting spot. I'd look for tactics here.","Solid position. Keep finding good moves.","Neither side has a clear edge. Stay sharp."]);
    speak(comment);
  },

  get status(){ return status; },
  async test(){ const was = enabled; enabled = true; await speak(pick(["Hey! Can you hear me? I'm your chess buddy.","Testing, testing. Ready to judge your moves.","Hi! If you can hear this, the voice works."])); enabled = was; return status; },
  speak, sanToSpoken, convertTeach
};

root.Companion = Companion;
})();
