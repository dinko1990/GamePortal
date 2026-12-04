/* flag-pie-mp.js — Remote multiplayer for Flag Pie.
   Drop this after arcade.js in flag-pie.html:
       <script src="../arcade.js"></script>
       <script src="flag-pie-mp.js"></script>

   Uses the same Supabase Realtime channel pattern as anatomy-mp.js.
   No extra DB tables needed — channels are ephemeral.

   Race rules:
   - Both players see the same pie simultaneously
   - First to type the correct country name wins the round → +100 pts (winner) / +0 (loser)
   - If neither gets it in 30 s → both +0
   - 10 rounds, same shuffled queue for both
   - Live scoreboard shown between rounds (3 s)
   - Final screen with winner + save via Arcade.save()
*/
(function () {
  'use strict';

  const MP_VER = '1.0';
  const ROUNDS = 10;
  const ROUND_SEC = 30;
  const BETWEEN_SEC = 3;

  /* ── helpers ── */
  const $ = s => document.querySelector(s);
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const rnd4 = () => Array.from({length:4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random()*32|0]).join('');
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ── reuse flag-pie's country data (already on the page) ── */
  function getPool() {
    // These globals are defined in flag-pie.html
    if (window.allNames) return window.allNames;
    // fallback: build from COUNTRIES if exposed
    if (window.COUNTRIES && window.ORDER) {
      const ntc = {};
      for (const [code, name] of Object.entries(window.COUNTRIES)) ntc[name] = code;
      return window.ORDER.filter(n => ntc[n]);
    }
    return [];
  }
  function shuffle(a) { const r=[...a]; for(let i=r.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[r[i],r[j]]=[r[j],r[i]]} return r; }

  /* ── state ── */
  let ch = null, G = null, screen = null, pendingRoom = new URLSearchParams(location.search).get('room');
  if (pendingRoom) pendingRoom = pendingRoom.toUpperCase().slice(0, 4);
  let leaveT = null;
  let nick = null; // from Arcade profile or fallback

  /* ════════════════════════════════════════════
     CSS
  ═══════════════════════════════════════════ */
  const CSS = `
#fp-mp{position:fixed;inset:0;z-index:40;background:var(--bg,#fbf7ee);color:var(--ink,#2a2620);overflow:auto;display:none;padding:16px;font-family:inherit}
#fp-mp .wrap{max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
#fp-mp h2{margin:0;font-size:26px;letter-spacing:-.04em}
#fp-mp .card{background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:20px;padding:16px;display:flex;flex-direction:column;gap:10px}
#fp-mp .row{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
#fp-mp .muted{color:var(--mute,#7a7364);font-size:13px;line-height:1.4}
#fp-mp input{width:100%;padding:11px 13px;border-radius:12px;border:2px solid var(--line,#ece4d2);background:var(--bg,#fff);color:var(--ink,#2a2620);font:inherit;font-size:16px;box-sizing:border-box;outline:none}
#fp-mp input:focus{border-color:var(--logic,#3b5bff)}
#fp-mp .btn{cursor:pointer;font:inherit;font-weight:800;border-radius:14px;padding:11px 18px;border:2px solid var(--line,#ece4d2);background:var(--card,#fff);color:var(--ink,#2a2620);width:100%}
#fp-mp .btn.primary{background:var(--logic,#3b5bff);color:#fff;border-color:var(--logic,#3b5bff)}
#fp-mp .btn:disabled{opacity:.45;cursor:not-allowed}
#fp-mp .msg{color:var(--bad,#e5384f);font-size:13px;min-height:16px;font-weight:700}
#fp-mp .code-big{font-size:42px;font-weight:800;letter-spacing:10px;text-align:center;color:var(--logic,#3b5bff)}
#fp-mp .lb{display:flex;flex-direction:column;gap:6px}
#fp-mp .lb-row{display:flex;align-items:center;gap:10px;background:var(--logic2,#e9edfb);border-radius:14px;padding:10px 14px;border:2px solid transparent}
#fp-mp .lb-row.winner{border-color:var(--warn,#f5a623)}
#fp-mp .lb-name{flex:1;font-size:16px;font-weight:800}
#fp-mp .lb-score{font-size:22px;font-weight:800;color:var(--logic,#3b5bff)}

/* ── in-game overlay ── */
#fp-game-overlay{position:fixed;inset:0;z-index:45;background:var(--bg,#fbf7ee);display:none;flex-direction:column;align-items:center;gap:0;padding:0;font-family:inherit;overflow:hidden}
#fp-game-overlay.show{display:flex}
#fp-go-top{width:100%;background:var(--card,#fff);border-bottom:2px solid var(--line,#ece4d2);padding:10px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;flex-shrink:0}
#fp-go-scores{display:flex;gap:10px}
.fp-pchip{display:flex;align-items:center;gap:5px;border-radius:99px;padding:5px 12px;font-size:14px;font-weight:800;border:2px solid var(--line,#ece4d2);background:var(--card,#fff)}
.fp-pchip.me{border-color:#3b82f6;color:#3b82f6}
.fp-pchip.opp{border-color:#f97316;color:#f97316}
#fp-go-round{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute,#7a7364);font-weight:800}
#fp-go-mid{flex:1;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:14px}
#fp-go-canvas{border-radius:50%;border:3px solid var(--line,#ece4d2);width:220px;height:220px;display:block}
#fp-go-timer-wrap{width:220px;height:8px;background:var(--line,#ece4d2);border-radius:20px;overflow:hidden}
#fp-go-timer-bar{height:100%;background:var(--logic,#3b5bff);border-radius:20px;transition:width .15s linear}
#fp-go-timer-bar.warn{background:var(--warn,#f5a623)}
#fp-go-timer-bar.danger{background:var(--bad,#e5384f)}
#fp-go-feedback{font-size:15px;font-weight:800;min-height:22px;text-align:center;color:var(--ok,#13a36b)}
#fp-go-feedback.bad{color:var(--bad,#e5384f)}
#fp-go-bottom{width:100%;padding:10px 16px 20px;flex-shrink:0;display:flex;flex-direction:column;gap:8px;max-width:520px;margin:0 auto;box-sizing:border-box}
#fp-go-input-row{display:flex;gap:8px}
#fp-go-input{flex:1;min-width:0;border:2px solid var(--line,#ece4d2);border-radius:14px;padding:12px 14px;font:inherit;font-size:16px;background:var(--card,#fff);color:var(--ink,#2a2620);outline:none}
#fp-go-input:focus{border-color:var(--logic,#3b5bff)}
#fp-go-guess-btn{padding:11px 18px;border-radius:14px;background:var(--logic,#3b5bff);color:#fff;border:2px solid var(--logic,#3b5bff);font:inherit;font-size:15px;font-weight:800;cursor:pointer;white-space:nowrap}
#fp-go-guess-btn:disabled{opacity:.45;cursor:not-allowed}
#fp-go-ac{position:absolute;bottom:calc(100% + 4px);left:0;right:60px;background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:14px;overflow:hidden;z-index:10;box-shadow:0 -8px 24px #0002}
#fp-go-ac li{list-style:none;padding:10px 14px;cursor:pointer;font-size:15px;font-weight:700}
#fp-go-ac li:hover,#fp-go-ac li.ac-on{background:var(--logic2,#e9edfb);color:var(--logic,#3b5bff)}
#fp-go-ac li b{color:var(--logic,#3b5bff)}
#fp-go-input-wrap{position:relative;display:flex;gap:8px;width:100%}
#fp-go-leave{font:inherit;font-size:12px;font-weight:700;color:var(--mute,#7a7364);background:transparent;border:none;cursor:pointer;padding:4px;text-align:center}

/* between-round flash */
#fp-go-between{position:absolute;inset:0;background:#0009;display:none;place-items:center;padding:16px;z-index:5}
#fp-go-between.show{display:grid}
#fp-go-between .bc{background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:24px;padding:24px;width:min(340px,100%);text-align:center;display:flex;flex-direction:column;gap:8px}
#fp-go-between .big{font-size:36px;font-weight:800;letter-spacing:-.04em}
#fp-go-between .muted{color:var(--mute,#7a7364);font-size:14px}

@keyframes fp-shake{20%{transform:translateX(-6px)}60%{transform:translateX(6px)}100%{transform:translateX(0)}}
.fp-shake{animation:fp-shake .3s ease}
`;

  /* ════════════════════════════════════════════
     Mount
  ═══════════════════════════════════════════ */
  function mount() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

    screen = document.createElement('div'); screen.id = 'fp-mp'; document.body.appendChild(screen);

    // Game overlay (separate from menu)
    const ov = document.createElement('div'); ov.id = 'fp-game-overlay';
    ov.innerHTML = `
      <div id="fp-go-top">
        <div id="fp-go-scores"></div>
        <div id="fp-go-round">Round 1/${ROUNDS}</div>
        <button id="fp-go-leave-btn" style="font:inherit;font-size:12px;font-weight:700;color:var(--mute,#7a7364);background:transparent;border:none;cursor:pointer">✕ Leave</button>
      </div>
      <div id="fp-go-mid" style="position:relative">
        <canvas id="fp-go-canvas" width="440" height="440"></canvas>
        <div id="fp-go-timer-wrap"><div id="fp-go-timer-bar"></div></div>
        <div id="fp-go-feedback"></div>
        <div id="fp-go-between"><div class="bc" id="fp-go-bc"></div></div>
      </div>
      <div id="fp-go-bottom">
        <div id="fp-go-input-wrap">
          <input id="fp-go-input" type="text" autocomplete="off" spellcheck="false" placeholder="Country name…" autocapitalize="none" autocorrect="off" enterkeyhint="go">
          <button id="fp-go-guess-btn">Guess</button>
          <ul id="fp-go-ac" class="hidden" role="listbox"></ul>
        </div>
      </div>`;
    document.body.appendChild(ov);
    $('#fp-go-leave-btn').onclick = leaveGame;
    $('#fp-go-guess-btn').onclick = () => { hideAC(); submitGuess(); };
    setupInput();

    // Insert MP button after play-btn
    const pb = $('#play-btn');
    if (pb) {
      pb.insertAdjacentHTML('afterend', '<button class="primary" id="fp-mp-btn" style="margin-top:4px">⚔️ Multiplayer</button>');
      $('#fp-mp-btn').onclick = openMenu;
    }

    // Handle ?room= deep link
    if (pendingRoom) setTimeout(openMenu, 600);
  }

  /* ════════════════════════════════════════════
     Menu
  ═══════════════════════════════════════════ */
  async function openMenu() {
    screen.style.display = 'block';
    screen.innerHTML = '<div class="wrap"><p class="muted" style="text-align:center;padding:40px 0">Loading…</p></div>';
    if (window.Arcade) await Arcade.ready;
    nick = await getNick();
    if (pendingRoom && nick) { const c = pendingRoom; pendingRoom = null; joinRoom(c); return; }
    renderMenu();
  }

  async function getNick() {
    if (!window.Arcade || !Arcade.user || !Arcade.sb) return 'Player';
    const { data } = await Arcade.sb.from('profiles').select('nickname').eq('id', Arcade.user.id).maybeSingle();
    return (data && data.nickname) || Arcade.name() || 'Player';
  }

  function renderMenu(msg = '') {
    const loggedIn = window.Arcade && Arcade.user;
    const head = `<div class="row"><button class="btn" id="fp-mp-back">← Back</button><h2>⚔️ Flag Pie MP</h2><span></span></div>`;
    let h = '<div class="wrap">' + head;

    if (!loggedIn) {
      h += `<div class="card"><p class="muted">Log in to play against others remotely.</p><button class="btn primary" id="fp-login-btn">Log in</button></div>`;
    } else {
      h += `<div class="card">
        <div class="row"><b style="font-size:18px">👤 ${esc(nick)}</b><span class="muted">Playing as</span></div>
        <div class="muted">Race mode · 10 rounds · 30 s each · first correct guess wins the round</div>
      </div>`;
      h += `<div class="card">
        <b>🎮 Start or join a game</b>
        <button class="btn primary" id="fp-create-btn">Create room</button>
        <div class="row" style="gap:8px">
          <input id="fp-join-code" maxlength="4" placeholder="Room code (4 letters)" style="text-transform:uppercase;letter-spacing:4px;text-align:center">
          <button class="btn" id="fp-join-btn" style="width:auto;white-space:nowrap">Join</button>
        </div>
        <div class="msg">${esc(msg)}</div>
      </div>`;
    }

    screen.innerHTML = h + '</div>';
    $('#fp-mp-back').onclick = () => { screen.style.display = 'none'; };
    const lb = $('#fp-login-btn'); if (lb) lb.onclick = () => window.Arcade && Arcade.open();
    const cb = $('#fp-create-btn'); if (cb) cb.onclick = () => createRoom();
    const jb = $('#fp-join-btn'); if (jb) jb.onclick = () => {
      const c = ($('#fp-join-code').value || '').trim().toUpperCase();
      if (c.length === 4) joinRoom(c); else renderMenu('Enter the 4-letter room code.');
    };
    const ji = $('#fp-join-code'); if (ji) {
      ji.oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z2-9]/g,''); };
      ji.onkeydown = e => { if (e.key === 'Enter' && jb) jb.click(); };
    }
  }

  /* ════════════════════════════════════════════
     Room / channel
  ═══════════════════════════════════════════ */
  function showWaiting(code, isHost) {
    const link = location.origin + location.pathname + '?room=' + code;
    screen.style.display = 'block';
    screen.innerHTML = `<div class="wrap">
      <div class="row"><button class="btn" id="fp-wait-cancel">← Cancel</button><h2>⚔️ Flag Pie MP</h2><span></span></div>
      <div class="card" style="text-align:center;gap:14px">
        <div class="muted">${isHost ? 'Share this code or link with your friend' : 'Waiting for the host to start…'}</div>
        <div class="code-big">${code}</div>
        ${isHost ? `<input readonly value="${esc(link)}" style="font-size:12px;text-align:center"><button class="btn primary" id="fp-copy-link">📋 Copy link</button>` : ''}
        <div class="muted" id="fp-wait-status">Waiting for opponent…</div>
      </div>
    </div>`;
    $('#fp-wait-cancel').onclick = () => { cancelRoom(); renderMenu(); };
    const cp = $('#fp-copy-link');
    if (cp) cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link); cp.textContent = 'Copied ✓'; };
  }

  function createRoom() {
    const code = rnd4();
    joinRoom(code, true);
  }

  function joinRoom(code, isHost = false) {
    if (!window.Arcade || !Arcade.sb) { renderMenu('Arcade not ready.'); return; }
    if (ch) { ch.unsubscribe(); ch = null; }
    showWaiting(code, isHost);

    const uid = Arcade.user.id;
    ch = Arcade.sb.channel('fp-' + code, { config: { broadcast: { self: false }, presence: { key: uid } } });

    const players = () => Object.values(ch.presenceState()).flat();

    ch.on('broadcast', { event: 'fp' }, ({ payload: p }) => {
      if (p.t === 'start') {
        beginGame({ isHost: false, oppName: p.hostNick, queue: p.queue });
      } else if (G) {
        if (p.t === 'guess' && p.r === G.round) {
          // opponent guessed correctly this round
          G.oppGuessedAt = performance.now();
          G.oppCorrect = p.correct;
          if (!G.myAnswered) checkRoundEnd();
        } else if (p.t === 'leave') {
          forfeitWin();
        } else if (p.t === 'rematch') {
          G.oppWantsRematch = true; maybeRematch();
        }
      }
    });

    ch.on('presence', { event: 'sync' }, () => {
      const ps = players();
      const st = $('#fp-wait-status'); if (st) st.textContent = `${ps.length}/2 connected`;
      if (ps.length > 2 && !G) {
        alert('Room is full!'); cancelRoom(); renderMenu(); return;
      }
      if (ps.length === 2 && isHost && !G) {
        // Check version
        const opp = ps.find(p => p.uid !== uid);
        if (opp && opp.v !== MP_VER) {
          const st2 = $('#fp-wait-status');
          if (st2) st2.textContent = '⚠ Version mismatch — both players reload the page.';
          return;
        }
        clearTimeout(leaveT);
        const oppNick = opp ? opp.nick : 'Opponent';
        const queue = shuffle(getPool()).slice(0, ROUNDS);
        ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'start', queue, hostNick: nick } });
        beginGame({ isHost: true, oppName: oppNick, queue });
      }
    });

    ch.on('presence', { event: 'leave' }, () => {
      if (G && !G.done) {
        clearTimeout(leaveT);
        leaveT = setTimeout(() => { if (players().length < 2) forfeitWin(); }, 15000);
      }
    });

    ch.subscribe(async st => {
      if (st === 'SUBSCRIBED') await ch.track({ nick, uid, v: MP_VER });
    });
  }

  function cancelRoom() { if (ch) { ch.unsubscribe(); ch = null; } }

  /* ════════════════════════════════════════════
     Game engine
  ═══════════════════════════════════════════ */
  // Colour extraction (copied from flag-pie — same canvas approach)
  const OFF = document.createElement('canvas'); OFF.width = OFF.height = 160;
  const OFFCTX = OFF.getContext('2d', { willReadFrequently: true });
  const svgCache = {};

  function rgbHex(r,g,b){return'#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('')}
  function cDist(a,b){return Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2)}
  function kMeans(pixels,k,iters=12){
    if(!pixels.length)return[];
    const c=[pixels[Math.random()*pixels.length|0]];
    while(c.length<k){let best=null,bd=-1;const s=pixels.length>1000?pixels.filter((_,i)=>i%Math.floor(pixels.length/500)===0):pixels;for(const p of s){const d=Math.min(...c.map(x=>cDist(p,x)));if(d>bd){bd=d;best=p}}if(best)c.push(best);else break}
    let cl=Array.from({length:k},()=>[]);
    for(let it=0;it<iters;it++){cl=Array.from({length:c.length},()=>[]);for(const p of pixels){let bi=0,bd=Infinity;for(let i=0;i<c.length;i++){const d=cDist(p,c[i]);if(d<bd){bd=d;bi=i}}cl[bi].push(p)}for(let i=0;i<c.length;i++){if(!cl[i].length)continue;const avg=[0,0,0];for(const p of cl[i]){avg[0]+=p[0];avg[1]+=p[1];avg[2]+=p[2]}c[i]=avg.map(v=>Math.round(v/cl[i].length))}}
    const res=[];for(let i=0;i<c.length;i++){if(!cl[i].length)continue;const hex=rgbHex(...c[i]);const dup=res.find(r=>cDist(c[i],r.rgb)<30);if(dup)dup.count+=cl[i].length;else res.push({rgb:c[i],hex,count:cl[i].length})}
    return res;
  }
  function extractColors(svgText, cb) {
    const blob=new Blob([svgText],{type:'image/svg+xml'}),url=URL.createObjectURL(blob),img=new Image();
    img.onload=()=>{OFFCTX.clearRect(0,0,160,160);OFFCTX.fillStyle='#fff';OFFCTX.fillRect(0,0,160,160);OFFCTX.drawImage(img,0,0,160,160);URL.revokeObjectURL(url);let d;try{d=OFFCTX.getImageData(0,0,160,160).data}catch(e){cb(null);return}const pix=[];for(let i=0;i<d.length;i+=4){if(d[i+3]<128)continue;pix.push([d[i],d[i+1],d[i+2]])}if(!pix.length){cb(null);return}const cl=kMeans(pix,8,15),tot=cl.reduce((s,c)=>s+c.count,0);let sorted=cl.map(c=>({...c,pct:c.count/tot})).filter(c=>c.pct>=0.01).sort((a,b)=>b.pct-a.pct);const sp=sorted.reduce((s,c)=>s+c.pct,0);cb(sorted.map(c=>({...c,pct:c.pct/sp})))};
    img.onerror=()=>{URL.revokeObjectURL(url);cb(null)};img.src=url;
  }
  function fetchSvg(code, cb) {
    if(svgCache[code]){cb(svgCache[code]);return}
    fetch('geo-rush-data/flags/'+code+'.svg').then(r=>r.text()).then(t=>{svgCache[code]=t;cb(t)}).catch(()=>cb(null));
  }
  const nameToCode = () => {
    if (window.nameToCode) return window.nameToCode;
    if (!window.COUNTRIES) return {};
    const m={};for(const[c,n]of Object.entries(window.COUNTRIES))m[n]=c;return m;
  };
  const allNamesList = () => window.ALL_NAMES_LIST || Object.values(window.COUNTRIES||{}).sort();

  function drawPie(colors, tCtx, size) {
    const cx=size/2,cy=size/2,r=size/2-size*0.045;
    tCtx.clearRect(0,0,size,size);
    if(!colors||!colors.length){tCtx.beginPath();tCtx.arc(cx,cy,r,0,Math.PI*2);tCtx.fillStyle='#ccc';tCtx.fill();return}
    let a=-Math.PI/2;
    for(const c of colors){const sa=c.pct*Math.PI*2;tCtx.beginPath();tCtx.moveTo(cx,cy);tCtx.arc(cx,cy,r,a,a+sa);tCtx.closePath();tCtx.fillStyle=c.hex;tCtx.fill();tCtx.strokeStyle='rgba(0,0,0,0.08)';tCtx.lineWidth=1;tCtx.stroke();a+=sa}
    const h=size*0.14;tCtx.beginPath();tCtx.arc(cx,cy,h,0,Math.PI*2);tCtx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--card')||'#fff';tCtx.fill();
  }

  /* ── game state ── */
  function beginGame({ isHost, oppName, queue }) {
    screen.style.display = 'none';
    G = {
      round: 0, myScore: 0, oppScore: 0,
      myAnswered: false, oppAnswered: false,
      oppGuessedAt: null, oppCorrect: false,
      isHost, oppName, queue,
      done: false, busy: false,
      myWantsRematch: false, oppWantsRematch: false,
      timerIv: null, timerLeft: ROUND_SEC
    };
    const ov = $('#fp-game-overlay'); ov.classList.add('show');
    startRound();
  }

  function startRound() {
    if (!G) return;
    clearInterval(G.timerIv);
    G.myAnswered = false; G.oppAnswered = false;
    G.oppGuessedAt = null; G.oppCorrect = false;
    G.busy = false;
    G.timerLeft = ROUND_SEC;

    const country = G.queue[G.round];
    G.currentCountry = country;
    const ntc = nameToCode();
    G.currentCode = ntc[country] || null;

    $('#fp-go-round').textContent = `Round ${G.round+1}/${ROUNDS}`;
    $('#fp-go-feedback').textContent = '';
    $('#fp-go-feedback').className = '';
    $('#fp-go-input').value = '';
    $('#fp-go-input').disabled = false;
    $('#fp-go-guess-btn').disabled = false;
    $('#fp-go-input').focus();
    renderScoreChips();
    hideBetween();
    updateTimerBar();

    // Load pie
    const canvas = $('#fp-go-canvas'), ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,440,440);
    ctx.fillStyle = '#ccc'; ctx.font='18px sans-serif'; ctx.textAlign='center'; ctx.fillText('Loading…',220,220);

    if (G.currentCode) {
      fetchSvg(G.currentCode, svgText => {
        if (!svgText) { drawPie(null, ctx, 440); return; }
        extractColors(svgText, colors => { drawPie(colors || [], ctx, 440); });
      });
    } else {
      drawPie([], ctx, 440);
    }

    // Timer
    G.timerIv = setInterval(() => {
      G.timerLeft = Math.max(0, G.timerLeft - 1);
      updateTimerBar();
      if (G.timerLeft <= 0) { clearInterval(G.timerIv); onTimeout(); }
    }, 1000);
  }

  function updateTimerBar() {
    const bar = $('#fp-go-timer-bar'); if (!bar) return;
    const pct = (G.timerLeft / ROUND_SEC) * 100;
    bar.style.width = pct + '%';
    bar.className = 'fp-timer-bar' +
      (G.timerLeft <= 10 ? ' danger' : G.timerLeft <= 20 ? ' warn' : '');
    bar.id = 'fp-go-timer-bar'; // keep id
  }

  function renderScoreChips() {
    const wrap = $('#fp-go-scores'); if (!wrap) return;
    wrap.innerHTML = `
      <div class="fp-pchip me">🔵 ${esc(nick)} ★${G.myScore}</div>
      <div class="fp-pchip opp">🟠 ${esc(G.oppName)} ★${G.oppScore}</div>`;
  }

  /* ── input / autocomplete ── */
  let acActive = -1;
  function setupInput() {
    const inp = $('#fp-go-input'), ac = $('#fp-go-ac'), gbtn = $('#fp-go-guess-btn');
    if (!inp) return;
    inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase(); if (q.length < 1) { hideAC(); return; }
      const matches = allNamesList().filter(n => n.toLowerCase().startsWith(q)).slice(0,8);
      if (!matches.length) { hideAC(); return; }
      ac.innerHTML=''; acActive=-1;
      matches.forEach(name => {
        const li=document.createElement('li'); li.setAttribute('role','option');
        const esc2=name.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        li.innerHTML=`<b>${esc2.slice(0,q.length)}</b>${esc2.slice(q.length)}`;
        li.addEventListener('mousedown',e=>{e.preventDefault();inp.value=name;hideAC();submitGuess()});
        ac.appendChild(li);
      });
      ac.classList.remove('hidden');
    });
    inp.addEventListener('keydown', e => {
      const items = ac.querySelectorAll('li');
      if(e.key==='ArrowDown'){e.preventDefault();acActive=Math.min(acActive+1,items.length-1);items.forEach((li,i)=>li.classList.toggle('ac-on',i===acActive));if(items[acActive])inp.value=items[acActive].textContent}
      else if(e.key==='ArrowUp'){e.preventDefault();acActive=Math.max(acActive-1,-1);items.forEach((li,i)=>li.classList.toggle('ac-on',i===acActive))}
      else if(e.key==='Enter'){e.preventDefault();hideAC();submitGuess()}
      else if(e.key==='Escape')hideAC();
    });
    inp.addEventListener('blur', () => setTimeout(hideAC, 150));
    if (gbtn) gbtn.onclick = () => { hideAC(); submitGuess(); };
  }
  function hideAC() { const ac=$('#fp-go-ac');if(ac){ac.classList.add('hidden');ac.innerHTML=''}acActive=-1; }

  function submitGuess() {
    if (!G || G.myAnswered || G.busy) return;
    const raw = ($('#fp-go-input')||{}).value?.trim() || '';
    if (!raw) { ($('#fp-go-input')||{}).focus?.(); return; }
    const matched = allNamesList().find(n => n.toLowerCase() === raw.toLowerCase());
    if (!matched) {
      setFeedback(`"${raw}" isn't a country.`, true);
      shakeInput(); return;
    }
    const correct = matched === G.currentCountry;
    G.myAnswered = true;
    if (correct) {
      G.myScore++;
      setFeedback(`✓ ${G.currentCountry}! +1`, false);
    } else {
      setFeedback(`✗ Not ${matched}`, true);
    }
    lockInput();
    // Broadcast to opponent
    if (ch) ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'guess', r: G.round, correct } });
    checkRoundEnd();
  }

  function checkRoundEnd() {
    if (!G) return;
    // End round when both have answered, or if the answerer was correct
    if (G.myAnswered && G.oppAnswered !== undefined && G.oppGuessedAt !== null) {
      endRound();
    } else if (G.myAnswered && G.oppAnswered === undefined) {
      // Wait for opponent (up to remaining timer)
    }
    // If opponent already answered correctly and I haven't, they won the round
    if (G.oppCorrect && !G.myAnswered) {
      G.myAnswered = true; lockInput();
      setFeedback(`🟠 ${G.oppName} got it first!`, true);
      endRound();
    }
    if (G.myAnswered || G.oppGuessedAt !== null) {
      // Both sides have acted
      if (G.myAnswered && G.oppGuessedAt !== null) endRound();
    }
  }

  function onTimeout() {
    if (!G || G.busy) return;
    G.myAnswered = true; G.oppAnswered = true;
    lockInput();
    setFeedback(`⏱ Time's up! It was ${G.currentCountry}.`, true);
    endRound();
  }

  function endRound() {
    if (!G || G.busy) return;
    G.busy = true;
    clearInterval(G.timerIv);
    // Update opp score based on broadcast
    if (G.oppCorrect) G.oppScore++;

    const myWon = !G.oppCorrect && ($('#fp-go-feedback').className !== 'bad' || false);
    // Simpler: just show between-round with current scores
    setTimeout(() => showBetween(), 800);
  }

  function showBetween() {
    if (!G) return;
    const isLast = G.round >= ROUNDS - 1;
    const bc = $('#fp-go-bc'); if (!bc) return;
    bc.innerHTML = `
      <div class="big">Round ${G.round+1} done</div>
      <div class="muted">It was <b>${esc(G.currentCountry)}</b></div>
      <div style="display:flex;gap:12px;justify-content:center;margin:8px 0">
        <div><div style="font-size:22px;font-weight:800;color:#3b82f6">${G.myScore}</div><div class="muted">🔵 ${esc(nick)}</div></div>
        <div><div style="font-size:22px;font-weight:800;color:#f97316">${G.oppScore}</div><div class="muted">🟠 ${esc(G.oppName)}</div></div>
      </div>
      <div class="muted">${isLast ? 'Final round!' : `Next round in ${BETWEEN_SEC}s…`}</div>`;
    $('#fp-go-between').classList.add('show');

    setTimeout(() => {
      hideBetween();
      G.round++;
      if (G.round >= ROUNDS) { finishGame(); } else { startRound(); }
    }, BETWEEN_SEC * 1000);
  }

  function hideBetween() { const b=$('#fp-go-between'); if(b)b.classList.remove('show'); }

  function finishGame() {
    if (!G || G.done) return;
    G.done = true;
    clearInterval(G.timerIv);
    const win = G.myScore > G.oppScore ? 1 : G.myScore < G.oppScore ? -1 : 0;

    // Save via Arcade
    if (window.Arcade && Arcade.save) {
      Arcade.save('flag-pie', { score: G.myScore, mode: 'multiplayer', correct: G.myScore, total: ROUNDS });
    }

    // Show result screen
    const ov = $('#fp-game-overlay');
    const res = document.createElement('div');
    res.style.cssText = 'position:absolute;inset:0;background:#0009;display:grid;place-items:center;padding:16px;z-index:10';
    res.innerHTML = `<div style="background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:24px;padding:24px;width:min(360px,100%);text-align:center;display:flex;flex-direction:column;gap:10px">
      <div style="font-size:40px;font-weight:800">${win>0?'🏆 Victory!':win<0?'😔 Defeat':'🤝 Draw'}</div>
      <div class="lb">
        <div class="lb-row ${G.myScore>=G.oppScore?'winner':''}"><span>🔵</span><span class="lb-name">${esc(nick)}</span><span class="lb-score">★ ${G.myScore}</span></div>
        <div class="lb-row ${G.oppScore>G.myScore?'winner':''}"><span>🟠</span><span class="lb-name">${esc(G.oppName)}</span><span class="lb-score">★ ${G.oppScore}</span></div>
      </div>
      <button class="btn primary" id="fp-rematch-btn">🔄 Rematch</button>
      <button class="btn" id="fp-menu-btn">← Menu</button>
    </div>`;
    ov.style.position = 'relative'; ov.appendChild(res);
    res.querySelector('#fp-menu-btn').onclick = exitGame;
    res.querySelector('#fp-rematch-btn').onclick = () => {
      G.myWantsRematch = true;
      res.querySelector('#fp-rematch-btn').textContent = 'Waiting for opponent…';
      res.querySelector('#fp-rematch-btn').disabled = true;
      if (ch) ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'rematch' } });
      maybeRematch();
    };
  }

  function maybeRematch() {
    if (!G || !G.myWantsRematch || !G.oppWantsRematch) return;
    if (!G.isHost) return; // host drives rematch
    const queue = shuffle(getPool()).slice(0, ROUNDS);
    ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'start', queue, hostNick: nick } });
    beginGame({ isHost: true, oppName: G.oppName, queue });
  }

  function exitGame() {
    clearInterval(G && G.timerIv);
    clearTimeout(leaveT);
    if (ch) { ch.unsubscribe(); ch = null; }
    G = null;
    const ov = $('#fp-game-overlay'); if (ov) { ov.classList.remove('show'); ov.style.position=''; }
    // remove any result overlays added
    ov.querySelectorAll('div[style*="position:absolute"]').forEach(e=>e.remove());
    openMenu();
  }

  function leaveGame() {
    if (!confirm('Leave the match?')) return;
    if (ch) ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'leave' } });
    exitGame();
  }

  function forfeitWin() {
    if (!G || G.done) return;
    G.oppScore = 0; G.myScore = Math.max(G.myScore, G.round);
    finishGame();
  }

  function lockInput() {
    const i=$('#fp-go-input'),b=$('#fp-go-guess-btn');
    if(i)i.disabled=true; if(b)b.disabled=true;
  }
  function setFeedback(txt, bad) {
    const f=$('#fp-go-feedback'); if(!f)return;
    f.textContent=txt; f.className=bad?'bad':'';
  }
  function shakeInput() {
    const w=$('#fp-go-input-wrap'); if(!w)return;
    w.classList.remove('fp-shake'); void w.offsetWidth; w.classList.add('fp-shake');
  }

  /* ── boot ── */
  if (window.Arcade) Arcade.onChange(() => { if (screen && screen.style.display==='block') openMenu(); });
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', mount); else mount();

})();
