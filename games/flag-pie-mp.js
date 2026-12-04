/* flag-pie-mp.js — Remote multiplayer for Flag Pie.
   Add after arcade.js in flag-pie.html:
       <script src="../arcade.js"></script>
       <script src="flag-pie-mp.js"></script>

   Requires flag-pie.html globals: fetchSvg, drawPie, extractColors,
   COUNTRIES, ORDER, nameToCode, allNames, ALL_NAMES_LIST, FLAG_BASE
*/
(function () {
  'use strict';

  const MP_VER = '1.1';
  const ROUNDS = 10;
  const ROUND_SEC = 30;
  const BETWEEN_SEC = 3;

  const $ = s => document.querySelector(s);
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const rnd4 = () => Array.from({length:4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random()*32|0]).join('');
  function shuffle(a) { const r=[...a]; for(let i=r.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[r[i],r[j]]=[r[j],r[i]]} return r; }

  // ── self-contained country + flag data ──────────────────────────────────────
  const BASE = 'geo-rush-data/flags/';
  const COUNTRIES = {'af':'Afghanistan','al':'Albania','dz':'Algeria','ad':'Andorra','ao':'Angola','ag':'Antigua and Barbuda','ar':'Argentina','am':'Armenia','au':'Australia','at':'Austria','az':'Azerbaijan','bs':'Bahamas','bh':'Bahrain','bd':'Bangladesh','bb':'Barbados','by':'Belarus','be':'Belgium','bz':'Belize','bj':'Benin','bt':'Bhutan','bo':'Bolivia','ba':'Bosnia and Herzegovina','bw':'Botswana','br':'Brazil','bn':'Brunei','bg':'Bulgaria','bf':'Burkina Faso','bi':'Burundi','cv':'Cabo Verde','kh':'Cambodia','cm':'Cameroon','ca':'Canada','cf':'Central African Republic','td':'Chad','cl':'Chile','cn':'China','co':'Colombia','km':'Comoros','cg':'Congo (Republic)','cd':'DR Congo','cr':'Costa Rica','hr':'Croatia','cu':'Cuba','cy':'Cyprus','cz':'Czechia','dk':'Denmark','dj':'Djibouti','dm':'Dominica','do':'Dominican Republic','ec':'Ecuador','eg':'Egypt','sv':'El Salvador','gq':'Equatorial Guinea','er':'Eritrea','ee':'Estonia','sz':'Eswatini','et':'Ethiopia','fj':'Fiji','fi':'Finland','fr':'France','ga':'Gabon','gm':'Gambia','ge':'Georgia','de':'Germany','gh':'Ghana','gr':'Greece','gd':'Grenada','gt':'Guatemala','gn':'Guinea','gw':'Guinea-Bissau','gy':'Guyana','ht':'Haiti','hn':'Honduras','hu':'Hungary','is':'Iceland','in':'India','id':'Indonesia','ir':'Iran','iq':'Iraq','ie':'Ireland','il':'Israel','it':'Italy','ci':'Ivory Coast','jm':'Jamaica','jp':'Japan','jo':'Jordan','kz':'Kazakhstan','ke':'Kenya','ki':'Kiribati','xk':'Kosovo','kw':'Kuwait','kg':'Kyrgyzstan','la':'Laos','lv':'Latvia','lb':'Lebanon','ls':'Lesotho','lr':'Liberia','ly':'Libya','li':'Liechtenstein','lt':'Lithuania','lu':'Luxembourg','mg':'Madagascar','mw':'Malawi','my':'Malaysia','mv':'Maldives','ml':'Mali','mt':'Malta','mh':'Marshall Islands','mr':'Mauritania','mu':'Mauritius','mx':'Mexico','fm':'Micronesia','md':'Moldova','mc':'Monaco','mn':'Mongolia','me':'Montenegro','ma':'Morocco','mz':'Mozambique','mm':'Myanmar','na':'Namibia','nr':'Nauru','np':'Nepal','nl':'Netherlands','nz':'New Zealand','ni':'Nicaragua','ne':'Niger','ng':'Nigeria','kp':'North Korea','mk':'North Macedonia','no':'Norway','om':'Oman','pk':'Pakistan','pw':'Palau','pa':'Panama','pg':'Papua New Guinea','py':'Paraguay','pe':'Peru','ph':'Philippines','pl':'Poland','pt':'Portugal','qa':'Qatar','ro':'Romania','ru':'Russia','rw':'Rwanda','kn':'Saint Kitts and Nevis','lc':'Saint Lucia','vc':'Saint Vincent and the Grenadines','ws':'Samoa','sm':'San Marino','st':'Sao Tome and Principe','sa':'Saudi Arabia','sn':'Senegal','rs':'Serbia','sc':'Seychelles','sl':'Sierra Leone','sg':'Singapore','sk':'Slovakia','si':'Slovenia','sb':'Solomon Islands','so':'Somalia','za':'South Africa','kr':'South Korea','ss':'South Sudan','es':'Spain','lk':'Sri Lanka','sd':'Sudan','sr':'Suriname','se':'Sweden','ch':'Switzerland','sy':'Syria','tw':'Taiwan','tj':'Tajikistan','tz':'Tanzania','th':'Thailand','tl':'Timor-Leste','tg':'Togo','to':'Tonga','tt':'Trinidad and Tobago','tn':'Tunisia','tr':'Turkey','tm':'Turkmenistan','tv':'Tuvalu','ug':'Uganda','ua':'Ukraine','ae':'United Arab Emirates','gb':'United Kingdom','us':'United States','uy':'Uruguay','uz':'Uzbekistan','vu':'Vanuatu','va':'Vatican City','ve':'Venezuela','vn':'Vietnam','ye':'Yemen','zm':'Zambia','zw':'Zimbabwe'};
  const NTC = {}; for (const [c,n] of Object.entries(COUNTRIES)) NTC[n] = c;
  const ALL_NAMES = Object.values(COUNTRIES).sort();
  const ORDER_STR = "India|China|United States|Indonesia|Pakistan|Nigeria|Brazil|Bangladesh|Russia|Ethiopia|Mexico|Japan|Egypt|Philippines|DR Congo|Vietnam|Iran|Turkey|Germany|Thailand|United Kingdom|Tanzania|France|South Africa|Italy|Kenya|Myanmar|Colombia|South Korea|Sudan|Uganda|Spain|Algeria|Iraq|Argentina|Afghanistan|Yemen|Canada|Poland|Morocco|Angola|Ukraine|Uzbekistan|Malaysia|Mozambique|Ghana|Peru|Saudi Arabia|Madagascar|Ivory Coast|Nepal|Cameroon|Venezuela|Niger|Australia|North Korea|Syria|Mali|Burkina Faso|Sri Lanka|Malawi|Zambia|Kazakhstan|Chad|Chile|Romania|Somalia|Senegal|Guatemala|Netherlands|Ecuador|Cambodia|Zimbabwe|Guinea|Benin|Rwanda|Burundi|Tunisia|Bolivia|Belgium|Haiti|Cuba|South Sudan|Dominican Republic|Czechia|Greece|Portugal|Jordan|Azerbaijan|Sweden|Honduras|United Arab Emirates|Hungary|Tajikistan|Belarus|Austria|Papua New Guinea|Serbia|Israel|Switzerland|Taiwan|Togo|Sierra Leone|Laos|Paraguay|Bulgaria|Libya|Lebanon|Nicaragua|Kyrgyzstan|El Salvador|Turkmenistan|Singapore|Denmark|Finland|Congo (Republic)|Slovakia|Norway|Oman|Costa Rica|Liberia|Ireland|Central African Republic|New Zealand|Mauritania|Panama|Kuwait|Croatia|Moldova|Georgia|Eritrea|Uruguay|Mongolia|Bosnia and Herzegovina|Armenia|Jamaica|Albania|Qatar|Lithuania|Namibia|Gambia|Botswana|Gabon|Lesotho|North Macedonia|Slovenia|Guinea-Bissau|Latvia|Bahrain|Kosovo|Equatorial Guinea|Trinidad and Tobago|Estonia|Timor-Leste|Mauritius|Cyprus|Eswatini|Djibouti|Fiji|Comoros|Guyana|Bhutan|Solomon Islands|Montenegro|Luxembourg|Suriname|Cabo Verde|Malta|Brunei|Belize|Bahamas|Maldives|Iceland|Vanuatu|Barbados|Sao Tome and Principe|Samoa|Saint Lucia|Kiribati|Grenada|Micronesia|Tonga|Seychelles|Saint Vincent and the Grenadines|Antigua and Barbuda|Andorra|Dominica|Marshall Islands|Saint Kitts and Nevis|Liechtenstein|Monaco|San Marino|Palau|Tuvalu|Nauru|Vatican City";
  const ALL_POOL = ORDER_STR.split('|').filter(n => NTC[n]);
  const pool  = () => ALL_POOL;
  const ntc   = () => NTC;
  const names = () => ALL_NAMES;

  // ── own SVG cache + colour extraction (independent of flag-pie globals) ──────
  const svgCache = {};
  function fetchSvg(code, cb) {
    if (svgCache[code]) { cb(svgCache[code]); return; }
    fetch(BASE + code + '.svg')
      .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(t => { svgCache[code] = t; cb(t); })
      .catch(() => cb(null));
  }

  const offC = document.createElement('canvas'); offC.width = offC.height = 160;
  const offX = offC.getContext('2d', { willReadFrequently: true });

  function colorDist(a,b){return Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2)}
  function kMeans(pixels,k,iters=12){
    if(!pixels.length)return[];
    const c=[pixels[Math.random()*pixels.length|0]];
    while(c.length<k){let best=null,bd=-1;const s=pixels.length>800?pixels.filter((_,i)=>i%Math.floor(pixels.length/400)===0):pixels;for(const p of s){const d=Math.min(...c.map(x=>colorDist(p,x)));if(d>bd){bd=d;best=p}}if(best)c.push(best);else break}
    let cl=Array.from({length:k},()=>[]);
    for(let it=0;it<iters;it++){cl=Array.from({length:c.length},()=>[]);for(const p of pixels){let bi=0,bd=Infinity;for(let i=0;i<c.length;i++){const d=colorDist(p,c[i]);if(d<bd){bd=d;bi=i}}cl[bi].push(p)}for(let i=0;i<c.length;i++){if(!cl[i].length)continue;const avg=[0,0,0];for(const p of cl[i]){avg[0]+=p[0];avg[1]+=p[1];avg[2]+=p[2]}c[i]=avg.map(v=>Math.round(v/cl[i].length))}}
    const res=[];for(let i=0;i<c.length;i++){if(!cl[i].length)continue;const hex='#'+c[i].map(x=>x.toString(16).padStart(2,'0')).join('');const dup=res.find(r=>colorDist(c[i],r.rgb)<30);if(dup)dup.count+=cl[i].length;else res.push({rgb:c[i],hex,count:cl[i].length})}
    return res;
  }
  function extractColors(svgText, cb) {
    const blob=new Blob([svgText],{type:'image/svg+xml'}),url=URL.createObjectURL(blob),img=new Image();
    img.onload=()=>{
      offX.clearRect(0,0,160,160);offX.fillStyle='#fff';offX.fillRect(0,0,160,160);
      offX.drawImage(img,0,0,160,160);URL.revokeObjectURL(url);
      let d;try{d=offX.getImageData(0,0,160,160).data}catch(e){cb(null);return}
      const pix=[];for(let i=0;i<d.length;i+=4){if(d[i+3]<128)continue;pix.push([d[i],d[i+1],d[i+2]])}
      if(!pix.length){cb(null);return}
      const cl=kMeans(pix,8,15),tot=cl.reduce((s,c)=>s+c.count,0);
      let sorted=cl.map(c=>({...c,pct:c.count/tot})).filter(c=>c.pct>=0.01).sort((a,b)=>b.pct-a.pct);
      const sp=sorted.reduce((s,c)=>s+c.pct,0);
      cb(sorted.map(c=>({...c,pct:c.pct/sp})));
    };
    img.onerror=()=>{URL.revokeObjectURL(url);cb(null)};img.src=url;
  }
  function drawPie(colors, ctx, size) {
    const cx=size/2,cy=size/2,r=size/2-size*0.045;
    ctx.clearRect(0,0,size,size);
    if(!colors||!colors.length){ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fillStyle='#ccc';ctx.fill();return}
    let a=-Math.PI/2;
    for(const c of colors){const sa=c.pct*Math.PI*2;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,a,a+sa);ctx.closePath();ctx.fillStyle=c.hex;ctx.fill();ctx.strokeStyle='rgba(0,0,0,0.08)';ctx.lineWidth=1;ctx.stroke();a+=sa}
    const h=size*0.14;ctx.beginPath();ctx.arc(cx,cy,h,0,Math.PI*2);
    ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--card')||'#fff';ctx.fill();
  }

  function loadPie(code, canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,440,440);
    ctx.fillStyle='#999';ctx.font='18px sans-serif';ctx.textAlign='center';ctx.fillText('Loading…',220,220);
    fetchSvg(code, svg => {
      if (!svg) { drawPie([], ctx, 440); return; }
      extractColors(svg, colors => drawPie(colors||[], ctx, 440));
    });
  }

  // ── state ───────────────────────────────────────────────────────────────────
  let ch = null, G = null, menuEl = null, ovEl = null, leaveT = null;
  let nick = 'Player';
  let pendingRoom = new URLSearchParams(location.search).get('room');
  if (pendingRoom) pendingRoom = pendingRoom.toUpperCase().slice(0,4);

  // ── hide/show arcade pill during game ───────────────────────────────────────
  function hideArcadePill(hide) {
    const pill = document.querySelector('.ar-pill');
    if (pill) pill.style.display = hide ? 'none' : '';
  }

  /* ══════════════════════════════════════════════════════
     CSS
  ══════════════════════════════════════════════════════ */
  const CSS = `
/* Menu screen */
#fp-mp{position:fixed;inset:0;z-index:40;background:var(--bg,#fbf7ee);color:var(--ink,#2a2620);overflow-y:auto;display:none;padding:16px;font-family:inherit;box-sizing:border-box}
#fp-mp .wrap{max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
#fp-mp h2{margin:0;font-size:24px;font-weight:800;letter-spacing:-.04em}
#fp-mp .card{background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:20px;padding:16px;display:flex;flex-direction:column;gap:10px}
#fp-mp .muted{color:var(--mute,#7a7364);font-size:13px;line-height:1.4}
#fp-mp input{width:100%;padding:11px 13px;border-radius:12px;border:2px solid var(--line,#ece4d2);background:var(--bg,#fff);color:var(--ink,#2a2620);font:inherit;font-size:16px;box-sizing:border-box;outline:none}
#fp-mp input:focus{border-color:var(--logic,#3b5bff)}
#fp-mp .btn{cursor:pointer;font:inherit;font-weight:800;border-radius:14px;padding:11px 18px;border:2px solid var(--line,#ece4d2);background:var(--card,#fff);color:var(--ink,#2a2620);width:100%;text-align:center}
#fp-mp .btn.primary{background:var(--logic,#3b5bff);color:#fff;border-color:var(--logic,#3b5bff)}
#fp-mp .btn:disabled{opacity:.45;cursor:not-allowed}
#fp-mp .err{color:var(--bad,#e5384f);font-size:13px;min-height:16px;font-weight:700}
#fp-mp .code-big{font-size:40px;font-weight:800;letter-spacing:10px;text-align:center;color:var(--logic,#3b5bff)}
#fp-mp .lb-row{display:flex;align-items:center;gap:10px;background:var(--logic2,#e9edfb);border-radius:14px;padding:10px 14px;border:2px solid transparent}
#fp-mp .lb-row.win{border-color:var(--warn,#f5a623)}

/* Game overlay — full screen, z above arcade pill */
#fp-ov{position:fixed;inset:0;z-index:2147483640;background:var(--bg,#fbf7ee);display:none;flex-direction:column;font-family:inherit;overflow:hidden}
#fp-ov.on{display:flex}

/* Top bar — single row, never wraps */
#fp-top{display:flex;align-items:center;gap:0;background:var(--card,#fff);border-bottom:2px solid var(--line,#ece4d2);padding:8px 12px;flex-shrink:0;min-height:48px}
#fp-scores{display:flex;gap:6px;align-items:center;flex:1;min-width:0;overflow:hidden}
.fp-chip{display:inline-flex;align-items:center;gap:4px;border-radius:99px;padding:4px 10px;font-size:13px;font-weight:800;border:2px solid;white-space:nowrap;flex-shrink:0}
.fp-chip.me{border-color:#3b82f6;color:#3b82f6}
.fp-chip.opp{border-color:#f97316;color:#f97316}
#fp-round-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute,#7a7364);font-weight:800;white-space:nowrap;padding:0 8px;flex-shrink:0}
#fp-leave-btn{flex-shrink:0;background:transparent;border:none;cursor:pointer;font:800 12px inherit;color:var(--mute,#7a7364);padding:6px 8px;border-radius:10px}
#fp-leave-btn:hover{background:var(--line,#ece4d2)}

/* Middle: pie */
#fp-mid{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:14px;position:relative}
#fp-canvas{border-radius:50%;border:3px solid var(--line,#ece4d2);width:220px;height:220px;display:block}
#fp-tbar-wrap{width:220px;height:8px;background:var(--line,#ece4d2);border-radius:20px;overflow:hidden}
#fp-tbar{height:100%;background:var(--logic,#3b5bff);border-radius:20px;transition:width .15s linear}
#fp-tbar.warn{background:var(--warn,#f5a623)}
#fp-tbar.danger{background:var(--bad,#e5384f)}
#fp-fb{font-size:15px;font-weight:800;min-height:22px;text-align:center;color:var(--ok,#13a36b)}
#fp-fb.bad{color:var(--bad,#e5384f)}

/* Between-round overlay */
#fp-between{position:absolute;inset:0;background:#0009;display:none;place-items:center;padding:16px;z-index:5}
#fp-between.on{display:grid}
#fp-between .bc{background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:24px;padding:24px;width:min(340px,100%);text-align:center;display:flex;flex-direction:column;gap:8px}

/* Bottom: input */
#fp-bot{flex-shrink:0;padding:10px 14px 20px;width:100%;max-width:520px;margin:0 auto;box-sizing:border-box}
#fp-irow{position:relative;display:flex;gap:8px}
#fp-inp{flex:1;min-width:0;border:2px solid var(--line,#ece4d2);border-radius:14px;padding:12px 14px;font:inherit;font-size:16px;background:var(--card,#fff);color:var(--ink,#2a2620);outline:none}
#fp-inp:focus{border-color:var(--logic,#3b5bff)}
#fp-gbtn{padding:11px 18px;border-radius:14px;background:var(--logic,#3b5bff);color:#fff;border:none;font:800 15px inherit;cursor:pointer;white-space:nowrap}
#fp-gbtn:disabled{opacity:.45;cursor:not-allowed}
#fp-ac{position:absolute;bottom:calc(100% + 4px);left:0;right:0;background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:14px;overflow:hidden;z-index:10;box-shadow:0 -8px 24px #0002;display:none}
#fp-ac li{list-style:none;padding:10px 14px;cursor:pointer;font-size:15px;font-weight:700}
#fp-ac li:hover,#fp-ac li.on{background:var(--logic2,#e9edfb);color:var(--logic,#3b5bff)}
#fp-ac li b{color:var(--logic,#3b5bff)}

/* Result overlay */
#fp-result{position:absolute;inset:0;background:#0009;display:none;place-items:center;padding:16px;z-index:6}
#fp-result.on{display:grid}
#fp-result .rc{background:var(--card,#fff);border:2px solid var(--line,#ece4d2);border-radius:24px;padding:24px;width:min(360px,100%);text-align:center;display:flex;flex-direction:column;gap:10px}

@keyframes fp-shake{20%{transform:translateX(-6px)}60%{transform:translateX(6px)}100%{transform:translateX(0)}}
.fp-shake{animation:fp-shake .3s ease}
`;

  /* ══════════════════════════════════════════════════════
     Mount
  ══════════════════════════════════════════════════════ */
  function mount() {
    document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);

    // Menu element
    menuEl = document.createElement('div'); menuEl.id = 'fp-mp'; document.body.appendChild(menuEl);

    // Game overlay
    ovEl = document.createElement('div'); ovEl.id = 'fp-ov';
    ovEl.innerHTML = `
      <div id="fp-top">
        <div id="fp-scores"></div>
        <div id="fp-round-lbl">ROUND 1/${ROUNDS}</div>
        <button id="fp-leave-btn">✕ Leave</button>
      </div>
      <div id="fp-mid">
        <canvas id="fp-canvas" width="440" height="440"></canvas>
        <div id="fp-tbar-wrap"><div id="fp-tbar" style="width:100%"></div></div>
        <div id="fp-fb"></div>
        <div id="fp-between"><div class="bc" id="fp-bc"></div></div>
        <div id="fp-result"><div class="rc" id="fp-rc"></div></div>
      </div>
      <div id="fp-bot">
        <div id="fp-irow">
          <input id="fp-inp" type="text" autocomplete="off" spellcheck="false"
                 placeholder="Country name…" autocapitalize="none" autocorrect="off" enterkeyhint="go">
          <button id="fp-gbtn">Guess</button>
          <ul id="fp-ac" role="listbox"></ul>
        </div>
      </div>`;
    document.body.appendChild(ovEl);

    $('#fp-leave-btn').onclick = leaveGame;
    $('#fp-gbtn').onclick = () => { hideAC(); submitGuess(); };
    setupAC();

    // MP button on setup screen
    const pb = $('#play-btn');
    if (pb) {
      pb.insertAdjacentHTML('afterend', '<button class="primary" id="fp-mp-btn" style="margin-top:6px">⚔️ Multiplayer</button>');
      $('#fp-mp-btn').onclick = openMenu;
    }

    if (pendingRoom) setTimeout(openMenu, 700);
  }

  /* ══════════════════════════════════════════════════════
     Menu
  ══════════════════════════════════════════════════════ */
  async function openMenu() {
    menuEl.style.display = 'block';
    menuEl.innerHTML = '<div class="wrap"><p class="muted" style="text-align:center;padding:40px 0">Loading…</p></div>';
    if (window.Arcade) await Arcade.ready;
    await loadNick();
    if (pendingRoom) { const c = pendingRoom; pendingRoom = null; joinRoom(c); return; }
    renderMenu();
  }

  async function loadNick() {
    if (!window.Arcade || !Arcade.user || !Arcade.sb) { nick = 'Player'; return; }
    const { data } = await Arcade.sb.from('profiles').select('nickname').eq('id', Arcade.user.id).maybeSingle();
    nick = (data && data.nickname) || Arcade.name() || 'Player';
  }

  function renderMenu(err = '') {
    const li = window.Arcade && Arcade.user;
    let h = `<div class="wrap">
      <div style="display:flex;align-items:center;gap:10px">
        <button class="btn" id="fp-back" style="width:auto">← Back</button>
        <h2>⚔️ Multiplayer</h2>
      </div>`;

    if (!li) {
      h += `<div class="card">
        <p class="muted">Log in to play against others remotely.</p>
        <button class="btn primary" id="fp-login">Log in</button>
      </div>`;
    } else {
      h += `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b style="font-size:17px">👤 ${esc(nick)}</b>
          <span class="muted">Race · ${ROUNDS} rounds · ${ROUND_SEC}s each</span>
        </div>
      </div>
      <div class="card">
        <b>Start or join a game</b>
        <button class="btn primary" id="fp-create">Create room</button>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="fp-code-inp" maxlength="4" placeholder="4-letter code"
                 style="text-transform:uppercase;letter-spacing:4px;text-align:center;flex:1;width:auto">
          <button class="btn" id="fp-join" style="width:auto;white-space:nowrap">Join</button>
        </div>
        <div class="err">${esc(err)}</div>
      </div>`;
    }

    menuEl.innerHTML = h + '</div>';
    $('#fp-back').onclick = () => { menuEl.style.display = 'none'; };
    const login = $('#fp-login'); if (login) login.onclick = () => window.Arcade?.open();
    const create = $('#fp-create'); if (create) create.onclick = createRoom;
    const joinBtn = $('#fp-join'); if (joinBtn) joinBtn.onclick = () => {
      const c = ($('#fp-code-inp')?.value || '').trim().toUpperCase();
      if (c.length === 4) joinRoom(c); else renderMenu('Enter the 4-letter room code.');
    };
    const ci = $('#fp-code-inp'); if (ci) {
      ci.oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z2-9]/g,''); };
      ci.onkeydown = e => { if (e.key === 'Enter') joinBtn?.click(); };
    }
  }

  /* ══════════════════════════════════════════════════════
     Room / Realtime
  ══════════════════════════════════════════════════════ */
  function showWaiting(code, isHost) {
    const link = location.origin + location.pathname + '?room=' + code;
    menuEl.innerHTML = `<div class="wrap">
      <div style="display:flex;align-items:center;gap:10px">
        <button class="btn" id="fp-wcancel" style="width:auto">← Cancel</button>
        <h2>⚔️ Multiplayer</h2>
      </div>
      <div class="card" style="text-align:center;gap:14px;align-items:center">
        <div class="muted">${isHost ? 'Share this code with your opponent' : 'Waiting for the host…'}</div>
        <div class="code-big">${code}</div>
        ${isHost ? `<input readonly value="${esc(link)}" style="font-size:12px;text-align:center;cursor:pointer" onclick="this.select()">
          <button class="btn primary" id="fp-copylink">📋 Copy link</button>` : ''}
        <div class="muted" id="fp-wstatus">Waiting for opponent…</div>
      </div>
    </div>`;
    $('#fp-wcancel').onclick = () => { cancelRoom(); renderMenu(); };
    const cp = $('#fp-copylink');
    if (cp) cp.onclick = () => { navigator.clipboard?.writeText(link); cp.textContent = 'Copied ✓'; };
  }

  function createRoom() { joinRoom(rnd4(), true); }

  function joinRoom(code, isHost = false) {
    if (!window.Arcade?.sb) { renderMenu('Not connected.'); return; }
    if (ch) { ch.unsubscribe(); ch = null; }
    showWaiting(code, isHost);

    const uid = Arcade.user.id;
    ch = Arcade.sb.channel('fp-' + code, {
      config: { broadcast: { self: false }, presence: { key: uid } }
    });

    const players = () => Object.values(ch.presenceState()).flat();

    ch.on('broadcast', { event: 'fp' }, ({ payload: p }) => {
      if (p.t === 'start') {
        beginGame({ isHost: false, oppName: p.hostNick, queue: p.queue });
      } else if (!G) {
        return;
      } else if (p.t === 'guess' && p.r === G.round) {
        G.oppCorrect = p.correct;
        G.oppAnswered = true;
        if (p.correct && !G.myAnswered) {
          // opp got it first — lock me out
          G.myAnswered = true;
          lockInput();
          setFb(`🟠 ${esc(G.oppName)} got it first!`, true);
        }
        checkRoundEnd();
      } else if (p.t === 'leave') {
        forfeitWin();
      } else if (p.t === 'rematch') {
        G.oppWantsRematch = true; maybeRematch();
      }
    });

    ch.on('presence', { event: 'sync' }, () => {
      const ps = players();
      const ws = $('#fp-wstatus'); if (ws) ws.textContent = `${ps.length}/2 connected`;
      if (ps.length > 2 && !G) { alert('Room is full.'); cancelRoom(); renderMenu(); return; }
      if (ps.length === 2 && isHost && !G) {
        const opp = ps.find(p => p.uid !== uid);
        if (opp?.v !== MP_VER) {
          const ws2 = $('#fp-wstatus');
          if (ws2) ws2.textContent = '⚠ Version mismatch — both reload the page.';
          return;
        }
        clearTimeout(leaveT);
        const oppNick = opp?.nick || 'Opponent';
        const queue = shuffle(pool()).slice(0, ROUNDS);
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

  /* ══════════════════════════════════════════════════════
     Game
  ══════════════════════════════════════════════════════ */
  function beginGame({ isHost, oppName, queue }) {
    menuEl.style.display = 'none';
    hideArcadePill(true);
    ovEl.classList.add('on');
    G = {
      round: 0, myScore: 0, oppScore: 0,
      myAnswered: false, oppAnswered: false, oppCorrect: false,
      isHost, oppName, queue,
      done: false, busy: false,
      myWantsRematch: false, oppWantsRematch: false,
      timerIv: null, timerLeft: ROUND_SEC
    };
    startRound();
  }

  function startRound() {
    if (!G) return;
    clearInterval(G.timerIv);
    Object.assign(G, {
      myAnswered: false, oppAnswered: false, oppCorrect: false,
      busy: false, timerLeft: ROUND_SEC
    });

    const country = G.queue[G.round];
    G.country = country;
    G.code = ntc()[country] || null;

    $('#fp-round-lbl').textContent = `ROUND ${G.round+1}/${ROUNDS}`;
    setFb('', false);
    $('#fp-inp').value = '';
    $('#fp-inp').disabled = false;
    $('#fp-gbtn').disabled = false;
    hideAC();
    hideBetween();
    renderScores();
    setTimerBar(ROUND_SEC, ROUND_SEC);

    if (G.code) {
      loadPie(G.code, $('#fp-canvas'));
    } else {
      window.drawPie([], $('#fp-canvas').getContext('2d'), 440);
    }

    setTimeout(() => $('#fp-inp').focus(), 80);

    G.timerIv = setInterval(() => {
      G.timerLeft = Math.max(0, G.timerLeft - 1);
      setTimerBar(G.timerLeft, ROUND_SEC);
      if (G.timerLeft <= 0) { clearInterval(G.timerIv); onTimeout(); }
    }, 1000);
  }

  function setTimerBar(left, total) {
    const bar = $('#fp-tbar'); if (!bar) return;
    bar.style.width = (left / total * 100) + '%';
    bar.className = left <= 10 ? 'danger' : left <= 20 ? 'warn' : '';
    bar.id = 'fp-tbar';
  }

  function renderScores() {
    const wrap = $('#fp-scores'); if (!wrap) return;
    wrap.innerHTML =
      `<div class="fp-chip me">🔵 ${esc(nick)} ★${G.myScore}</div>` +
      `<div class="fp-chip opp">🟠 ${esc(G.oppName)} ★${G.oppScore}</div>`;
  }

  // ── autocomplete ─────────────────────────────────────────────────────────────
  let acIdx = -1;
  function setupAC() {
    const inp = $('#fp-inp'), ac = $('#fp-ac');
    inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase(); if (q.length < 1) { hideAC(); return; }
      const ms = names().filter(n => n.toLowerCase().startsWith(q)).slice(0,8);
      if (!ms.length) { hideAC(); return; }
      ac.innerHTML = ''; acIdx = -1;
      ms.forEach(name => {
        const li = document.createElement('li'); li.setAttribute('role','option');
        const e = name.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        li.innerHTML = `<b>${e.slice(0,q.length)}</b>${e.slice(q.length)}`;
        li.onmousedown = ev => { ev.preventDefault(); inp.value = name; hideAC(); submitGuess(); };
        ac.appendChild(li);
      });
      ac.style.display = 'block';
    });
    inp.addEventListener('keydown', e => {
      const items = ac.querySelectorAll('li');
      if (e.key === 'ArrowDown') { e.preventDefault(); acIdx = Math.min(acIdx+1, items.length-1); items.forEach((li,i)=>li.classList.toggle('on',i===acIdx)); if(items[acIdx])inp.value=items[acIdx].textContent; }
      else if (e.key === 'ArrowUp') { e.preventDefault(); acIdx = Math.max(acIdx-1,-1); items.forEach((li,i)=>li.classList.toggle('on',i===acIdx)); }
      else if (e.key === 'Enter') { e.preventDefault(); hideAC(); submitGuess(); }
      else if (e.key === 'Escape') hideAC();
    });
    inp.addEventListener('blur', () => setTimeout(hideAC, 150));
  }
  function hideAC() { const ac=$('#fp-ac'); if(ac){ac.style.display='none';ac.innerHTML='';} acIdx=-1; }

  // ── guess ────────────────────────────────────────────────────────────────────
  function submitGuess() {
    if (!G || G.myAnswered || G.busy) return;
    const raw = ($('#fp-inp')?.value || '').trim();
    if (!raw) { $('#fp-inp')?.focus(); return; }
    const matched = names().find(n => n.toLowerCase() === raw.toLowerCase());
    if (!matched) { setFb(`"${raw}" isn't a country.`, true); shake(); return; }

    const correct = matched === G.country;
    G.myAnswered = true;
    lockInput();

    if (correct) {
      G.myScore++;
      setFb(`✓ ${G.country}! +1`, false);
    } else {
      setFb(`✗ Not ${matched} — it's ${G.country}`, true);
    }

    if (ch) ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'guess', r: G.round, correct } });
    checkRoundEnd();
  }

  function checkRoundEnd() {
    if (!G) return;
    // End round if both answered, or if opponent already answered correctly
    if (G.myAnswered && G.oppAnswered) {
      scheduleNextRound();
    }
    // If I haven't answered yet but opp was correct, submitGuess already locked me out above via broadcast handler
  }

  function onTimeout() {
    if (!G || G.busy) return;
    G.myAnswered = true; G.oppAnswered = true; G.busy = true;
    lockInput();
    setFb(`⏱ Time's up! It was ${G.country}.`, true);
    if (ch) ch.send({ type: 'broadcast', event: 'fp', payload: { t: 'guess', r: G.round, correct: false } });
    if (G.oppCorrect) G.oppScore++;
    scheduleNextRound();
  }

  function scheduleNextRound() {
    if (!G || G.busy) return;
    G.busy = true;
    clearInterval(G.timerIv);
    if (G.oppCorrect && G.myAnswered) G.oppScore = G.oppScore; // already incremented on correct guess
    setTimeout(showBetween, 600);
  }

  function showBetween() {
    if (!G) return;
    const isLast = G.round >= ROUNDS - 1;
    const bc = $('#fp-bc'); if (!bc) return;
    bc.innerHTML = `
      <div style="font-size:30px;font-weight:800">Round ${G.round+1}</div>
      <div style="color:var(--mute,#7a7364);font-size:14px">It was <b>${esc(G.country)}</b></div>
      <div style="display:flex;gap:20px;justify-content:center;margin:8px 0">
        <div><div style="font-size:26px;font-weight:800;color:#3b82f6">${G.myScore}</div><div style="font-size:12px;color:#7a7364">🔵 ${esc(nick)}</div></div>
        <div><div style="font-size:26px;font-weight:800;color:#f97316">${G.oppScore}</div><div style="font-size:12px;color:#7a7364">🟠 ${esc(G.oppName)}</div></div>
      </div>
      <div style="color:var(--mute,#7a7364);font-size:13px">${isLast ? 'Last round — final scores coming!' : `Next round in ${BETWEEN_SEC}s…`}</div>`;
    $('#fp-between').classList.add('on');
    setTimeout(() => {
      hideBetween();
      G.round++;
      if (G.round >= ROUNDS) finishGame(); else startRound();
    }, BETWEEN_SEC * 1000);
  }

  function hideBetween() { $('#fp-between')?.classList.remove('on'); }

  // ── finish ───────────────────────────────────────────────────────────────────
  function finishGame() {
    if (!G || G.done) return;
    G.done = true;
    clearInterval(G.timerIv);
    if (window.Arcade?.save) {
      Arcade.save('flag-pie', { score: G.myScore, mode: 'multiplayer', correct: G.myScore, total: ROUNDS });
    }
    const win = G.myScore > G.oppScore ? 1 : G.myScore < G.oppScore ? -1 : 0;
    const rc = $('#fp-rc'); if (!rc) return;
    rc.innerHTML = `
      <div style="font-size:38px;font-weight:800">${win>0?'🏆 Victory!':win<0?'😔 Defeat':'🤝 Draw'}</div>
      <div style="display:flex;flex-direction:column;gap:6px">
        <div class="lb-row ${G.myScore>=G.oppScore?'win':''}">
          <span>🔵</span><span style="flex:1;font-weight:800">${esc(nick)}</span>
          <span style="font-size:22px;font-weight:800;color:var(--logic,#3b5bff)">★ ${G.myScore}</span>
        </div>
        <div class="lb-row ${G.oppScore>G.myScore?'win':''}">
          <span>🟠</span><span style="flex:1;font-weight:800">${esc(G.oppName)}</span>
          <span style="font-size:22px;font-weight:800;color:var(--logic,#3b5bff)">★ ${G.oppScore}</span>
        </div>
      </div>
      <button class="btn primary" id="fp-rematch">🔄 Rematch</button>
      <button class="btn" id="fp-menu">← Menu</button>`;
    $('#fp-result').classList.add('on');
    $('#fp-menu').onclick = exitGame;
    $('#fp-rematch').onclick = () => {
      G.myWantsRematch = true;
      $('#fp-rematch').textContent = 'Waiting for opponent…';
      $('#fp-rematch').disabled = true;
      ch?.send({ type: 'broadcast', event: 'fp', payload: { t: 'rematch' } });
      maybeRematch();
    };
  }

  function maybeRematch() {
    if (!G?.myWantsRematch || !G?.oppWantsRematch) return;
    if (!G.isHost) return;
    const queue = shuffle(pool()).slice(0, ROUNDS);
    ch?.send({ type: 'broadcast', event: 'fp', payload: { t: 'start', queue, hostNick: nick } });
    beginGame({ isHost: true, oppName: G.oppName, queue });
  }

  function exitGame() {
    clearInterval(G?.timerIv);
    clearTimeout(leaveT);
    if (ch) { ch.unsubscribe(); ch = null; }
    G = null;
    ovEl.classList.remove('on');
    $('#fp-result')?.classList.remove('on');
    hideBetween();
    hideArcadePill(false);
    openMenu();
  }

  function leaveGame() {
    if (!confirm('Leave the match?')) return;
    ch?.send({ type: 'broadcast', event: 'fp', payload: { t: 'leave' } });
    exitGame();
  }

  function forfeitWin() {
    if (!G || G.done) return;
    G.oppScore = 0; finishGame();
  }

  function lockInput() {
    const i=$('#fp-inp'),b=$('#fp-gbtn');
    if(i)i.disabled=true; if(b)b.disabled=true;
  }
  function setFb(txt, bad) {
    const f=$('#fp-fb'); if(!f)return;
    f.textContent=txt; f.className=bad?'bad':'';
  }
  function shake() {
    const r=$('#fp-irow'); if(!r)return;
    r.classList.remove('fp-shake'); void r.offsetWidth; r.classList.add('fp-shake');
  }

  // ── boot ─────────────────────────────────────────────────────────────────────
  if (window.Arcade) Arcade.onChange(() => { if (menuEl?.style.display==='block') openMenu(); });
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', mount); else mount();

})();
