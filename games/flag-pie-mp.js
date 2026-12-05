/* flag-pie-mp.js — Remote multiplayer for Flag Pie (server-authoritative).
   Add after arcade.js in flag-pie.html:
       <script src="../arcade.js"></script>
       <script src="flag-pie-mp.js"></script>

   Server state lives in flag_pie_rooms.state (Supabase Realtime).
   Clients never trust each other — only the DB state drives the game.

   SCORING MODEL
   ─────────────
   Each player starts with MAX_HP (500) hit-points.
   Each round the guesser can deal up to MAX_ATK (100) damage to the opponent.
   Attack power decays exponentially: atk = floor(MAX_ATK * e^(-3 * t/ROUND_SEC))
   where t = seconds elapsed since roundStart.
   Neither player guessing correctly → no damage that round.
   Game ends immediately when any player's hp ≤ 0, OR after ROUNDS rounds.
   Winner = player with more HP (or the survivor if one hit 0).
*/
(function () {
  'use strict';

  const MP_VER    = '3.0';   // bump so old rooms are rejected
  const ROUNDS    = 10;
  const ROUND_SEC = 30;
  const MAX_GUESSES = 5;
  const BETWEEN_SEC = 4;
  const MAX_HP    = 500;
  const MAX_ATK   = 100;

  const $ = s => document.querySelector(s);
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const rnd4 = () => Array.from({length:4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random()*32|0]).join('');
  function shuffle(a) { const r=[...a]; for(let i=r.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[r[i],r[j]]=[r[j],r[i]]} return r; }

  /** Attack power at elapsed seconds — fast-decaying exponential. */
  function calcAtk(elapsedSec) {
    return Math.max(1, Math.floor(MAX_ATK * Math.exp(-3 * elapsedSec / ROUND_SEC)));
  }

  // ── Country data (self-contained) ───────────────────────────────────────────
  const COUNTRIES = {'af':'Afghanistan','al':'Albania','dz':'Algeria','ad':'Andorra','ao':'Angola','ag':'Antigua and Barbuda','ar':'Argentina','am':'Armenia','au':'Australia','at':'Austria','az':'Azerbaijan','bs':'Bahamas','bh':'Bahrain','bd':'Bangladesh','bb':'Barbados','by':'Belarus','be':'Belgium','bz':'Belize','bj':'Benin','bt':'Bhutan','bo':'Bolivia','ba':'Bosnia and Herzegovina','bw':'Botswana','br':'Brazil','bn':'Brunei','bg':'Bulgaria','bf':'Burkina Faso','bi':'Burundi','cv':'Cabo Verde','kh':'Cambodia','cm':'Cameroon','ca':'Canada','cf':'Central African Republic','td':'Chad','cl':'Chile','cn':'China','co':'Colombia','km':'Comoros','cg':'Congo (Republic)','cd':'DR Congo','cr':'Costa Rica','hr':'Croatia','cu':'Cuba','cy':'Cyprus','cz':'Czechia','dk':'Denmark','dj':'Djibouti','dm':'Dominica','do':'Dominican Republic','ec':'Ecuador','eg':'Egypt','sv':'El Salvador','gq':'Equatorial Guinea','er':'Eritrea','ee':'Estonia','sz':'Eswatini','et':'Ethiopia','fj':'Fiji','fi':'Finland','fr':'France','ga':'Gabon','gm':'Gambia','ge':'Georgia','de':'Germany','gh':'Ghana','gr':'Greece','gd':'Grenada','gt':'Guatemala','gn':'Guinea','gw':'Guinea-Bissau','gy':'Guyana','ht':'Haiti','hn':'Honduras','hu':'Hungary','is':'Iceland','in':'India','id':'Indonesia','ir':'Iran','iq':'Iraq','ie':'Ireland','il':'Israel','it':'Italy','ci':'Ivory Coast','jm':'Jamaica','jp':'Japan','jo':'Jordan','kz':'Kazakhstan','ke':'Kenya','ki':'Kiribati','xk':'Kosovo','kw':'Kuwait','kg':'Kyrgyzstan','la':'Laos','lv':'Latvia','lb':'Lebanon','ls':'Lesotho','lr':'Liberia','ly':'Libya','li':'Liechtenstein','lt':'Lithuania','lu':'Luxembourg','mg':'Madagascar','mw':'Malawi','my':'Malaysia','mv':'Maldives','ml':'Mali','mt':'Malta','mh':'Marshall Islands','mr':'Mauritania','mu':'Mauritius','mx':'Mexico','fm':'Micronesia','md':'Moldova','mc':'Monaco','mn':'Mongolia','me':'Montenegro','ma':'Morocco','mz':'Mozambique','mm':'Myanmar','na':'Namibia','nr':'Nauru','np':'Nepal','nl':'Netherlands','nz':'New Zealand','ni':'Nicaragua','ne':'Niger','ng':'Nigeria','kp':'North Korea','mk':'North Macedonia','no':'Norway','om':'Oman','pk':'Pakistan','pw':'Palau','pa':'Panama','pg':'Papua New Guinea','py':'Paraguay','pe':'Peru','ph':'Philippines','pl':'Poland','pt':'Portugal','qa':'Qatar','ro':'Romania','ru':'Russia','rw':'Rwanda','kn':'Saint Kitts and Nevis','lc':'Saint Lucia','vc':'Saint Vincent and the Grenadines','ws':'Samoa','sm':'San Marino','st':'Sao Tome and Principe','sa':'Saudi Arabia','sn':'Senegal','rs':'Serbia','sc':'Seychelles','sl':'Sierra Leone','sg':'Singapore','sk':'Slovakia','si':'Slovenia','sb':'Solomon Islands','so':'Somalia','za':'South Africa','kr':'South Korea','ss':'South Sudan','es':'Spain','lk':'Sri Lanka','sd':'Sudan','sr':'Suriname','se':'Sweden','ch':'Switzerland','sy':'Syria','tw':'Taiwan','tj':'Tajikistan','tz':'Tanzania','th':'Thailand','tl':'Timor-Leste','tg':'Togo','to':'Tonga','tt':'Trinidad and Tobago','tn':'Tunisia','tr':'Turkey','tm':'Turkmenistan','tv':'Tuvalu','ug':'Uganda','ua':'Ukraine','ae':'United Arab Emirates','gb':'United Kingdom','us':'United States','uy':'Uruguay','uz':'Uzbekistan','vu':'Vanuatu','va':'Vatican City','ve':'Venezuela','vn':'Vietnam','ye':'Yemen','zm':'Zambia','zw':'Zimbabwe'};
  const NTC = {}; for (const [c,n] of Object.entries(COUNTRIES)) NTC[n] = c;
  const ALL_NAMES = Object.values(COUNTRIES).sort();
  const ORDER_ARR = "India|China|United States|Indonesia|Pakistan|Nigeria|Brazil|Bangladesh|Russia|Ethiopia|Mexico|Japan|Egypt|Philippines|DR Congo|Vietnam|Iran|Turkey|Germany|Thailand|United Kingdom|Tanzania|France|South Africa|Italy|Kenya|Myanmar|Colombia|South Korea|Sudan|Uganda|Spain|Algeria|Iraq|Argentina|Afghanistan|Yemen|Canada|Poland|Morocco|Angola|Ukraine|Uzbekistan|Malaysia|Mozambique|Ghana|Peru|Saudi Arabia|Madagascar|Ivory Coast|Nepal|Cameroon|Venezuela|Niger|Australia|North Korea|Syria|Mali|Burkina Faso|Sri Lanka|Malawi|Zambia|Kazakhstan|Chad|Chile|Romania|Somalia|Senegal|Guatemala|Netherlands|Ecuador|Cambodia|Zimbabwe|Guinea|Benin|Rwanda|Burundi|Tunisia|Bolivia|Belgium|Haiti|Cuba|South Sudan|Dominican Republic|Czechia|Greece|Portugal|Jordan|Azerbaijan|Sweden|Honduras|United Arab Emirates|Hungary|Tajikistan|Belarus|Austria|Papua New Guinea|Serbia|Israel|Switzerland|Taiwan|Togo|Sierra Leone|Laos|Paraguay|Bulgaria|Libya|Lebanon|Nicaragua|Kyrgyzstan|El Salvador|Turkmenistan|Singapore|Denmark|Finland|Congo (Republic)|Slovakia|Norway|Oman|Costa Rica|Liberia|Ireland|Central African Republic|New Zealand|Mauritania|Panama|Kuwait|Croatia|Moldova|Georgia|Eritrea|Uruguay|Mongolia|Bosnia and Herzegovina|Armenia|Jamaica|Albania|Qatar|Lithuania|Namibia|Gambia|Botswana|Gabon|Lesotho|North Macedonia|Slovenia|Guinea-Bissau|Latvia|Bahrain|Kosovo|Equatorial Guinea|Trinidad and Tobago|Estonia|Timor-Leste|Mauritius|Cyprus|Eswatini|Djibouti|Fiji|Comoros|Guyana|Bhutan|Solomon Islands|Montenegro|Luxembourg|Suriname|Cabo Verde|Malta|Brunei|Belize|Bahamas|Maldives|Iceland|Vanuatu|Barbados|Sao Tome and Principe|Samoa|Saint Lucia|Kiribati|Grenada|Micronesia|Tonga|Seychelles|Saint Vincent and the Grenadines|Antigua and Barbuda|Andorra|Dominica|Marshall Islands|Saint Kitts and Nevis|Liechtenstein|Monaco|San Marino|Palau|Tuvalu|Nauru|Vatican City".split('|');
  const ALL_POOL = ORDER_ARR.filter(n => NTC[n]);
  const BASE = 'geo-rush-data/flags/';

  // ── Flag drawing (self-contained) ───────────────────────────────────────────
  const offC = document.createElement('canvas'); offC.width = offC.height = 160;
  const offX = offC.getContext('2d', { willReadFrequently: true });
  const svgCache = {};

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
  function fetchSvg(code, cb) {
    if (svgCache[code]) { cb(svgCache[code]); return; }
    fetch(BASE + code + '.svg')
      .then(r => { if (!r.ok) throw 0; return r.text(); })
      .then(t => { svgCache[code] = t; cb(t); })
      .catch(() => cb(null));
  }
  function drawPie(colors, ctx, size) {
    const cx=size/2,cy=size/2,r=size/2-size*0.045;
    ctx.clearRect(0,0,size,size);
    if(!colors||!colors.length){ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fillStyle='#444';ctx.fill();return}
    let a=-Math.PI/2;
    for(const c of colors){const sa=c.pct*Math.PI*2;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,a,a+sa);ctx.closePath();ctx.fillStyle=c.hex;ctx.fill();ctx.strokeStyle='rgba(0,0,0,0.08)';ctx.lineWidth=1;ctx.stroke();a+=sa}
    const h=size*0.14;ctx.beginPath();ctx.arc(cx,cy,h,0,Math.PI*2);
    ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--card')||'#1c1b2c';ctx.fill();
  }
  function loadPie(code, canvas) {
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,440,440);
    ctx.fillStyle='#666';ctx.font='18px sans-serif';ctx.textAlign='center';ctx.fillText('Loading…',220,220);
    fetchSvg(code, svg => {
      if(!svg){drawPie([],ctx,440);return}
      extractColors(svg, colors => drawPie(colors||[],ctx,440));
    });
  }

  // ── State ───────────────────────────────────────────────────────────────────
  let sb = null;
  let myUid = null;
  let nick = 'Player';
  let roomId = null;
  let dbSub = null;
  let isHost = false;
  let lastState = null;
  let timerIv = null;
  let myGuesses = [];
  let roundDone = false;
  let betweenIv = null;

  let menuEl = null, ovEl = null;
  let pendingRoom = new URLSearchParams(location.search).get('room');
  if (pendingRoom) pendingRoom = pendingRoom.toUpperCase().slice(0,4);

  // ── Arcade pill ─────────────────────────────────────────────────────────────
  function hideArcadePill(hide) {
    const p = document.querySelector('.ar-pill'); if(p) p.style.display = hide?'none':'';
  }

  /* ══════════════════════════════════════════════════════
     CSS
  ══════════════════════════════════════════════════════ */
  const CSS = `
#fp-mp{position:fixed;inset:0;z-index:40;background:var(--bg,#12111d);color:var(--ink,#f1f0fa);overflow-y:auto;display:none;padding:16px;font-family:inherit;box-sizing:border-box}
#fp-mp .wrap{max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
#fp-mp h2{margin:0;font-size:24px;font-weight:800;letter-spacing:-.04em}
#fp-mp .card{background:var(--card,#1c1b2c);border:2px solid var(--line,#2e2c46);border-radius:20px;padding:16px;display:flex;flex-direction:column;gap:10px}
#fp-mp .muted{color:var(--mute,#9a98b5);font-size:13px;line-height:1.4}
#fp-mp input{width:100%;padding:11px 13px;border-radius:12px;border:2px solid var(--line,#2e2c46);background:var(--bg,#12111d);color:var(--ink,#f1f0fa);font:inherit;font-size:16px;box-sizing:border-box;outline:none}
#fp-mp input:focus{border-color:var(--logic,#7b93ff)}
#fp-mp .btn{cursor:pointer;font:inherit;font-weight:800;border-radius:14px;padding:11px 18px;border:2px solid var(--line,#2e2c46);background:var(--card,#1c1b2c);color:var(--ink,#f1f0fa);width:100%;text-align:center}
#fp-mp .btn.primary{background:var(--logic,#7b93ff);color:#fff;border-color:var(--logic,#7b93ff)}
#fp-mp .btn:disabled{opacity:.45;cursor:not-allowed}
#fp-mp .err{color:var(--bad,#ff6b80);font-size:13px;min-height:16px;font-weight:700}
#fp-mp .code-big{font-size:40px;font-weight:800;letter-spacing:10px;text-align:center;color:var(--logic,#7b93ff)}

/* ── Game overlay ── */
#fp-ov{position:fixed;inset:0;z-index:2147483640;background:var(--bg,#12111d);display:none;flex-direction:column;font-family:inherit;overflow:hidden;color:var(--ink,#f1f0fa)}
#fp-ov.on{display:flex}

/* ── HP bar section ── */
#fp-hpzone{flex-shrink:0;background:var(--card,#1c1b2c);border-bottom:2px solid var(--line,#2e2c46);padding:10px 12px;display:flex;flex-direction:column;gap:6px}
#fp-hpzone .fp-combatants{display:flex;align-items:center;gap:8px}

/* Each fighter's block */
.fp-fighter{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.fp-fighter.opp{align-items:flex-end;text-align:right}
.fp-fname{font-size:12px;font-weight:800;color:var(--mute,#9a98b5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.fp-hpnum{font-size:18px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums}
.fp-hpnum.me{color:#3b82f6}
.fp-hpnum.opp{color:#f97316}

/* HP bar track */
.fp-hptrack{height:10px;background:var(--line,#2e2c46);border-radius:99px;overflow:hidden;width:100%}
.fp-hpfill{height:100%;border-radius:99px;transition:width .4s ease,background .4s ease}
.fp-fighter.opp .fp-hptrack{direction:rtl} /* fills from right */

/* HP colour states */
.fp-hpfill.hp-high{background:#22c55e}
.fp-hpfill.hp-mid{background:#f5a623}
.fp-hpfill.hp-low{background:#e5384f}

/* VS badge */
.fp-vs{font-size:13px;font-weight:800;color:var(--mute,#9a98b5);flex-shrink:0;padding:0 4px}

/* Round + timer row */
#fp-metarow{display:flex;align-items:center;gap:8px;flex-shrink:0}
#fp-round-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute,#9a98b5);font-weight:800;white-space:nowrap;flex:1}
#fp-atk-lbl{font-size:12px;font-weight:800;color:var(--warn,#f5c842);white-space:nowrap}
#fp-timer-lbl{font-size:13px;font-weight:800;color:var(--mute,#9a98b5);white-space:nowrap;min-width:30px;text-align:right}
#fp-leave-btn{flex-shrink:0;background:transparent;border:none;cursor:pointer;font:800 12px inherit;color:var(--mute,#9a98b5);padding:4px 8px;border-radius:10px}

/* Timer bar */
#fp-tbar-wrap{width:100%;height:5px;background:var(--line,#2e2c46);flex-shrink:0}
#fp-tbar{height:100%;background:var(--logic,#7b93ff);transition:width .9s linear}
#fp-tbar.warn{background:var(--warn,#f5c842)}
#fp-tbar.danger{background:var(--bad,#ff6b80)}

/* Middle */
#fp-mid{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px;position:relative;overflow:hidden}
#fp-canvas{border-radius:50%;border:3px solid var(--line,#2e2c46);width:200px;height:200px;display:block}
#fp-flag-label{font-size:13px;font-weight:800;color:var(--ok,#32d296);min-height:20px;text-align:center}

/* 5 guess dots */
#fp-dots{display:flex;gap:8px;justify-content:center}
.fp-dot{width:16px;height:16px;border-radius:50%;border:2px solid var(--line,#2e2c46);background:var(--card,#1c1b2c);transition:background .2s,border-color .2s}
.fp-dot.wrong{background:var(--bad,#ff6b80);border-color:var(--bad,#ff6b80)}
.fp-dot.correct{background:var(--ok,#32d296);border-color:var(--ok,#32d296)}

/* Opp status */
#fp-opp-status{font-size:12px;font-weight:800;color:var(--mute,#9a98b5);text-align:center;min-height:18px}

/* Bottom */
#fp-bot{flex-shrink:0;padding:10px 14px 20px;width:100%;max-width:520px;margin:0 auto;box-sizing:border-box;display:flex;flex-direction:column;gap:6px}
#fp-fb{font-size:14px;font-weight:800;min-height:20px;text-align:center;color:var(--ok,#32d296)}
#fp-fb.bad{color:var(--bad,#ff6b80)}
#fp-irow{position:relative;display:flex;gap:8px}
#fp-inp{flex:1;min-width:0;border:2px solid var(--line,#2e2c46);border-radius:14px;padding:12px 14px;font:inherit;font-size:16px;background:var(--card,#1c1b2c);color:var(--ink,#f1f0fa);outline:none}
#fp-inp:focus{border-color:var(--logic,#7b93ff)}
#fp-inp:disabled{opacity:.5}
#fp-gbtn{padding:11px 18px;border-radius:14px;background:var(--logic,#7b93ff);color:#fff;border:none;font:800 15px inherit;cursor:pointer;white-space:nowrap}
#fp-gbtn:disabled{opacity:.45;cursor:not-allowed}
#fp-ac{position:absolute;bottom:calc(100% + 4px);left:0;right:0;background:var(--card,#1c1b2c);border:2px solid var(--line,#2e2c46);border-radius:14px;overflow:hidden;z-index:10;box-shadow:0 -8px 24px #0004;display:none}
#fp-ac li{list-style:none;padding:10px 14px;cursor:pointer;font-size:15px;font-weight:700;color:var(--ink,#f1f0fa)}
#fp-ac li:hover,#fp-ac li.on{background:var(--logic2,#252a55);color:var(--logic,#7b93ff)}
#fp-ac li b{color:var(--logic,#7b93ff)}

/* Between-round overlay */
#fp-between{position:absolute;inset:0;background:#000a;display:none;place-items:center;padding:16px;z-index:5}
#fp-between.on{display:grid}
.fp-bc{background:var(--card,#1c1b2c);border:2px solid var(--line,#2e2c46);border-radius:24px;padding:24px;width:min(360px,100%);text-align:center;display:flex;flex-direction:column;gap:10px}
.fp-bc .big{font-size:28px;font-weight:800}
.fp-bc .dmg-row{display:flex;gap:16px;justify-content:center;align-items:center;margin:4px 0}
.fp-bc .dmg-block{display:flex;flex-direction:column;align-items:center;gap:2px}
.fp-bc .dmg-block .hp-n{font-size:22px;font-weight:800}
.fp-bc .dmg-block .hp-l{font-size:11px;color:var(--mute,#9a98b5);font-weight:700}
.fp-bc .dmg-hit{font-size:28px;font-weight:800;color:var(--bad,#ff6b80)}
.fp-bc .cd{font-size:46px;font-weight:800;color:var(--logic,#7b93ff);min-height:60px}

/* Result */
#fp-result{position:absolute;inset:0;background:#000a;display:none;place-items:center;padding:16px;z-index:6}
#fp-result.on{display:grid}
.fp-rc{background:var(--card,#1c1b2c);border:2px solid var(--line,#2e2c46);border-radius:24px;padding:24px;width:min(380px,100%);text-align:center;display:flex;flex-direction:column;gap:10px;max-height:90vh;overflow-y:auto}
.fp-lb-row{display:flex;align-items:center;gap:10px;background:var(--logic2,#252a55);border-radius:14px;padding:10px 14px;border:2px solid transparent}
.fp-lb-row.win{border-color:var(--warn,#f5c842)}

@keyframes fp-shake{20%{transform:translateX(-6px)}60%{transform:translateX(6px)}100%{transform:translateX(0)}}
.fp-shake{animation:fp-shake .3s ease}
@keyframes fp-dmg{0%{transform:scale(1)}30%{transform:scale(1.08)}100%{transform:scale(1)}}
.fp-dmg-pulse{animation:fp-dmg .35s ease}
`;

  /* ══════════════════════════════════════════════════════
     Mount
  ══════════════════════════════════════════════════════ */
  function mount() {
    document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
    menuEl = document.createElement('div'); menuEl.id = 'fp-mp'; document.body.appendChild(menuEl);

    ovEl = document.createElement('div'); ovEl.id = 'fp-ov';
    ovEl.innerHTML = `
      <div id="fp-hpzone">
        <div class="fp-combatants">
          <div class="fp-fighter me" id="fp-me-fighter">
            <div class="fp-fname" id="fp-me-name">You</div>
            <div class="fp-hpnum me" id="fp-me-hp">${MAX_HP}</div>
            <div class="fp-hptrack"><div class="fp-hpfill hp-high" id="fp-me-bar" style="width:100%"></div></div>
          </div>
          <div class="fp-vs">⚔️</div>
          <div class="fp-fighter opp" id="fp-opp-fighter">
            <div class="fp-fname" id="fp-opp-name">Opponent</div>
            <div class="fp-hpnum opp" id="fp-opp-hp">${MAX_HP}</div>
            <div class="fp-hptrack"><div class="fp-hpfill hp-high" id="fp-opp-bar" style="width:100%"></div></div>
          </div>
        </div>
        <div id="fp-metarow">
          <div id="fp-round-lbl">ROUND 1/${ROUNDS}</div>
          <div id="fp-atk-lbl">⚔️ ${MAX_ATK} ATK</div>
          <div id="fp-timer-lbl">30s</div>
          <button id="fp-leave-btn">✕</button>
        </div>
      </div>
      <div id="fp-tbar-wrap"><div id="fp-tbar" style="width:100%"></div></div>
      <div id="fp-mid">
        <canvas id="fp-canvas" width="440" height="440"></canvas>
        <div id="fp-flag-label"></div>
        <div id="fp-dots"></div>
        <div id="fp-opp-status"></div>
        <div id="fp-between"><div class="fp-bc" id="fp-bc"></div></div>
        <div id="fp-result"><div class="fp-rc" id="fp-rc"></div></div>
      </div>
      <div id="fp-bot">
        <div id="fp-fb"></div>
        <div id="fp-irow">
          <input id="fp-inp" type="text" autocomplete="off" spellcheck="false"
                 placeholder="Type a country name…" autocapitalize="none" autocorrect="off" enterkeyhint="go">
          <button id="fp-gbtn">Guess</button>
          <ul id="fp-ac" role="listbox"></ul>
        </div>
      </div>`;
    document.body.appendChild(ovEl);
    $('#fp-leave-btn').onclick = leaveGame;
    $('#fp-gbtn').onclick = () => { hideAC(); submitGuess(); };
    setupAC();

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
    sb = window.Arcade?.sb || null;
    myUid = window.Arcade?.user?.id || null;
    await loadNick();
    if (pendingRoom) { const c = pendingRoom; pendingRoom = null; joinRoom(c); return; }
    renderMenu();
  }

  async function loadNick() {
    if (!sb || !myUid) { nick = 'Player'; return; }
    const { data } = await sb.from('profiles').select('nickname').eq('id', myUid).maybeSingle();
    nick = (data?.nickname) || window.Arcade?.name() || 'Player';
  }

  function renderMenu(err = '') {
    const li = window.Arcade?.user;
    let h = `<div class="wrap">
      <div style="display:flex;align-items:center;gap:10px">
        <button class="btn" id="fp-back" style="width:auto">← Back</button>
        <h2>⚔️ Multiplayer</h2>
      </div>`;
    if (!li) {
      h += `<div class="card"><p class="muted">Log in to play remotely.</p><button class="btn primary" id="fp-login">Log in</button></div>`;
    } else {
      h += `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <b style="font-size:17px">👤 ${esc(nick)}</b>
          <span class="muted">❤️ ${MAX_HP} HP · ⚔️ up to ${MAX_ATK} dmg · ${ROUND_SEC}s · ${MAX_GUESSES} tries</span>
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
    $('#fp-back').onclick = () => { menuEl.style.display='none'; cleanup(); };
    const login = $('#fp-login'); if (login) login.onclick = () => window.Arcade?.open();
    const create = $('#fp-create'); if (create) create.onclick = createRoom;
    const joinBtn = $('#fp-join'); if (joinBtn) joinBtn.onclick = () => {
      const c = ($('#fp-code-inp')?.value||'').trim().toUpperCase();
      if (c.length===4) joinRoom(c); else renderMenu('Enter the 4-letter room code.');
    };
    const ci = $('#fp-code-inp'); if (ci) {
      ci.oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z2-9]/g,''); };
      ci.onkeydown = e => { if(e.key==='Enter') $('#fp-join')?.click(); };
    }
  }

  /* ══════════════════════════════════════════════════════
     Room creation & subscription
  ══════════════════════════════════════════════════════ */
  function showWaiting(code, host) {
    const link = location.origin + location.pathname + '?room=' + code;
    menuEl.innerHTML = `<div class="wrap">
      <div style="display:flex;align-items:center;gap:10px">
        <button class="btn" id="fp-wcancel" style="width:auto">← Cancel</button>
        <h2>⚔️ Multiplayer</h2>
      </div>
      <div class="card" style="text-align:center;gap:14px;align-items:center">
        <div class="muted">${host?'Share this code with your opponent':'Waiting for host to start…'}</div>
        <div class="code-big">${code}</div>
        ${host?`<input readonly value="${esc(link)}" style="font-size:12px;text-align:center;cursor:pointer" onclick="this.select()">
          <button class="btn primary" id="fp-copylink">📋 Copy link</button>`:''}
        <div class="muted" id="fp-wstatus">Waiting for opponent…</div>
      </div>
    </div>`;
    $('#fp-wcancel').onclick = () => { cleanup(); renderMenu(); };
    const cp = $('#fp-copylink');
    if (cp) cp.onclick = () => { navigator.clipboard?.writeText(link); cp.textContent='Copied ✓'; };
  }

  /** Initial player object */
  function mkPlayer(n) {
    return { nick: n, hp: MAX_HP, guesses: [], done: false, missed: [] };
  }

  async function createRoom() {
    roomId = rnd4(); isHost = true;
    const queue = shuffle(ALL_POOL).slice(0, ROUNDS);
    const initState = {
      phase: 'lobby',
      round: 0,
      queue,
      roundStart: null,
      players: { [myUid]: mkPlayer(nick) },
      answer: null,
      version: MP_VER
    };
    const { error } = await sb.from('flag_pie_rooms').insert({ id: roomId, state: initState });
    if (error) { renderMenu('Could not create room. Try again.'); return; }
    showWaiting(roomId, true);
    subscribeRoom();
  }

  async function joinRoom(code) {
    if (!sb || !myUid) { renderMenu('Not logged in.'); return; }
    roomId = code; isHost = false;
    showWaiting(code, false);
    const { data, error } = await sb.from('flag_pie_rooms').select('state').eq('id', code).maybeSingle();
    if (error || !data) { renderMenu('Room not found. Check the code.'); return; }
    const st = data.state;
    if (st.phase !== 'lobby') { renderMenu('Game already started.'); return; }
    if (Object.keys(st.players).length >= 2) { renderMenu('Room is full.'); return; }
    if (st.version !== MP_VER) { renderMenu('Version mismatch — host needs to reload.'); return; }
    st.players[myUid] = mkPlayer(nick);
    await sb.from('flag_pie_rooms').update({ state: st }).eq('id', code);
    subscribeRoom();
  }

  function subscribeRoom() {
    if (dbSub) { dbSub.unsubscribe(); dbSub = null; }
    dbSub = sb.channel('fp-room-' + roomId)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'flag_pie_rooms', filter: `id=eq.${roomId}`
      }, payload => {
        const st = payload.new?.state;
        if (st) onStateChange(st);
      })
      .subscribe();
    sb.from('flag_pie_rooms').select('state').eq('id', roomId).maybeSingle()
      .then(({ data }) => { if (data?.state) onStateChange(data.state); });
  }

  /* ══════════════════════════════════════════════════════
     State machine
  ══════════════════════════════════════════════════════ */
  function onStateChange(st) {
    lastState = st;
    const ws = $('#fp-wstatus');

    if (st.phase === 'lobby') {
      const pCount = Object.keys(st.players).length;
      if (ws) ws.textContent = `${pCount}/2 players connected`;
      if (isHost && pCount === 2) startNextRound(st);
      return;
    }
    if (st.phase === 'round') {
      if (!ovEl.classList.contains('on')) {
        menuEl.style.display = 'none';
        hideArcadePill(true);
        ovEl.classList.add('on');
      }
      renderRound(st);
      return;
    }
    if (st.phase === 'reveal') { renderReveal(st); return; }
    if (st.phase === 'done')   { renderFinal(st);  return; }
  }

  /* ══════════════════════════════════════════════════════
     Host: start round
  ══════════════════════════════════════════════════════ */
  async function startNextRound(st) {
    const roundIdx = st.round;
    if (roundIdx >= ROUNDS || anyKO(st)) {
      await writeState({ ...st, phase: 'done' });
      return;
    }
    const players = {};
    for (const [uid, p] of Object.entries(st.players)) {
      players[uid] = { ...p, guesses: [], done: false };
    }
    const newSt = { ...st, phase: 'round', players, roundStart: Date.now(), answer: null, revealRequest: null };
    await writeState(newSt);
    setTimeout(() => hostCheckReveal(roundIdx), (ROUND_SEC + 1) * 1000);
  }

  function anyKO(st) {
    return Object.values(st.players).some(p => p.hp <= 0);
  }

  async function hostCheckReveal(roundIdx) {
    if (!isHost || !roomId) return;
    const { data } = await sb.from('flag_pie_rooms').select('state').eq('id', roomId).maybeSingle();
    const st = data?.state;
    if (!st || st.round !== roundIdx || st.phase !== 'round') return;
    await revealRound(st, 'timeout');
  }

  /* ══════════════════════════════════════════════════════
     Client: submit guess
  ══════════════════════════════════════════════════════ */
  async function submitGuess() {
    if (!lastState || lastState.phase !== 'round' || roundDone) return;
    const raw = ($('#fp-inp')?.value||'').trim();
    if (!raw) { $('#fp-inp')?.focus(); return; }
    const matched = ALL_NAMES.find(n => n.toLowerCase() === raw.toLowerCase());
    if (!matched) { setFb(`"${raw}" isn't a country.`, true); shake(); return; }

    const st = lastState;
    const me = st.players[myUid];
    if (!me || me.done) return;
    if (me.guesses.length >= MAX_GUESSES) return;

    const correct = matched === st.queue[st.round];
    const newGuesses = [...me.guesses, { guess: matched, correct }];
    const done = correct || newGuesses.length >= MAX_GUESSES;

    // Compute attack damage for a correct guess
    let atk = 0;
    if (correct) {
      const elapsed = (Date.now() - st.roundStart) / 1000;
      atk = calcAtk(elapsed);
      setFb(`✓ ${matched}! ⚔️ ${atk} damage!`, false);
    } else {
      setFb(`✗ Not ${matched}`, true);
      shake();
      $('#fp-inp').value = '';
      $('#fp-inp').focus();
    }

    const newPlayers = {
      ...st.players,
      [myUid]: { ...me, guesses: newGuesses, done, atk: correct ? atk : 0 }
    };

    renderDots(newGuesses);
    if (done) {
      roundDone = true;
      lockInput();
      if (!correct) setFb('No more guesses — waiting for opponent…', true);
    }

    const newSt = { ...st, players: newPlayers };
    const allDone = Object.values(newPlayers).every(p => p.done);
    const anyCorrect = Object.values(newPlayers).some(p => p.guesses.some(g => g.correct));

    if (allDone || anyCorrect) {
      if (isHost) {
        await revealRound(newSt, anyCorrect ? 'correct' : 'alldone');
      } else {
        await writeState(newSt);
        setTimeout(() => guestCheckReveal(newSt, anyCorrect ? 'correct' : 'alldone'), 300);
      }
    } else {
      await writeState(newSt);
    }
  }

  async function guestCheckReveal(st, reason) {
    const { data } = await sb.from('flag_pie_rooms').select('state').eq('id', roomId).maybeSingle();
    const latest = data?.state;
    if (!latest || latest.phase !== 'round' || latest.round !== st.round) return;
    if (!latest.revealRequest) await writeState({ ...latest, revealRequest: reason });
  }

  /* ══════════════════════════════════════════════════════
     Host: reveal + apply HP damage
  ══════════════════════════════════════════════════════ */
  async function revealRound(st, reason) {
    if (!isHost) return;
    const answer = st.queue[st.round];
    const players = { ...st.players };
    let winnerUid = null;
    let damage = 0;

    // Find who guessed correctly and their attack value
    for (const [uid, p] of Object.entries(players)) {
      if (p.guesses.some(g => g.correct)) {
        winnerUid = uid;
        damage = p.atk || 0;
        break;
      }
    }

    // Apply damage to opponent's HP
    if (winnerUid && damage > 0) {
      for (const uid of Object.keys(players)) {
        if (uid !== winnerUid) {
          players[uid] = { ...players[uid], hp: Math.max(0, players[uid].hp - damage) };
        }
      }
    }

    // Track missed flags (players who didn't get it)
    for (const [uid, p] of Object.entries(players)) {
      if (!p.guesses.some(g => g.correct)) {
        const missed = [...(p.missed || [])];
        if (!missed.includes(answer)) missed.push(answer);
        players[uid] = { ...players[uid], missed };
      }
    }

    // Reset per-round atk field
    for (const uid of Object.keys(players)) {
      players[uid] = { ...players[uid], atk: 0 };
    }

    const newSt = {
      ...st, phase: 'reveal', answer, players,
      winnerUid, damage, revealRequest: null, revealReason: reason,
    };
    await writeState(newSt);

    // If someone is KO, go straight to done after reveal
    const delay = anyKO(newSt) ? 2500 : BETWEEN_SEC * 1000;
    setTimeout(() => advanceRound(newSt), delay);
  }

  async function advanceRound(st) {
    if (!isHost || !roomId) return;
    const { data } = await sb.from('flag_pie_rooms').select('state').eq('id', roomId).maybeSingle();
    const latest = data?.state;
    if (!latest || latest.phase !== 'reveal') return;
    if (anyKO(latest) || latest.round + 1 >= ROUNDS) {
      await writeState({ ...latest, phase: 'done' });
    } else {
      await startNextRound({ ...latest, round: latest.round + 1 });
    }
  }

  async function writeState(st) {
    if (!roomId || !sb) return;
    await sb.from('flag_pie_rooms').update({ state: st }).eq('id', roomId);
  }

  /* ══════════════════════════════════════════════════════
     Render: active round
  ══════════════════════════════════════════════════════ */
  function renderRound(st) {
    const roundIdx = st.round;
    const me = st.players[myUid];
    myGuesses = me?.guesses || [];
    roundDone = me?.done || false;

    $('#fp-round-lbl').textContent = `ROUND ${roundIdx+1}/${ROUNDS}`;
    renderHP(st);

    renderDots(myGuesses);

    if (roundDone) {
      lockInput();
      if (myGuesses.some(g => g.correct)) {
        setFb(`✓ ${st.queue[roundIdx]}! ⚔️ dealt!`, false);
      } else {
        setFb('No more guesses — waiting for opponent…', true);
      }
    } else {
      unlockInput();
      setFb('', false);
      $('#fp-inp').value = '';
      setTimeout(() => $('#fp-inp').focus(), 80);
    }

    // Opp status
    const uids = Object.keys(st.players);
    const oppUid = uids.find(u => u !== myUid);
    const opp = oppUid ? st.players[oppUid] : null;
    if (opp) {
      const og = opp.guesses.length, od = opp.done, oc = opp.guesses.some(g => g.correct);
      let txt = oc ? `🟠 ${esc(opp.nick)} found it!`
               : od ? `🟠 ${esc(opp.nick)} used all guesses`
               : og > 0 ? `🟠 ${esc(opp.nick)} tried ${og}/${MAX_GUESSES}`
               : `🟠 ${esc(opp.nick)} guessing…`;
      $('#fp-opp-status').textContent = txt;
    }

    const code = NTC[st.queue[roundIdx]];
    const canvas = $('#fp-canvas');
    if (canvas.dataset.round !== String(roundIdx)) {
      canvas.dataset.round = roundIdx;
      $('#fp-flag-label').textContent = '';
      if (code) loadPie(code, canvas);
      startDisplayTimer(st.roundStart);
    }

    $('#fp-between')?.classList.remove('on');
    $('#fp-result')?.classList.remove('on');

    if (isHost && st.revealRequest && st.phase === 'round') {
      revealRound(st, st.revealRequest);
    }
  }

  /* ══════════════════════════════════════════════════════
     Render: HP bars
  ══════════════════════════════════════════════════════ */
  function hpColor(hp) {
    const pct = hp / MAX_HP;
    return pct > 0.5 ? 'hp-high' : pct > 0.25 ? 'hp-mid' : 'hp-low';
  }

  function renderHP(st, flash) {
    const uids = Object.keys(st.players);
    const oppUid = uids.find(u => u !== myUid);
    const me = st.players[myUid], opp = oppUid ? st.players[oppUid] : null;

    // Names
    $('#fp-me-name').textContent = nick;
    if (opp) $('#fp-opp-name').textContent = opp.nick;

    // My HP
    const myHp = me?.hp ?? MAX_HP;
    $('#fp-me-hp').textContent = myHp;
    const myBar = $('#fp-me-bar');
    myBar.style.width = Math.max(0, myHp / MAX_HP * 100) + '%';
    myBar.className = 'fp-hpfill ' + hpColor(myHp);

    // Opp HP
    if (opp) {
      const oppHp = opp.hp ?? MAX_HP;
      $('#fp-opp-hp').textContent = oppHp;
      const oppBar = $('#fp-opp-bar');
      oppBar.style.width = Math.max(0, oppHp / MAX_HP * 100) + '%';
      oppBar.className = 'fp-hpfill ' + hpColor(oppHp);
      if (flash === 'opp') {
        // Flash the opp HP number to signal hit
        const el = $('#fp-opp-hp');
        el.classList.remove('fp-dmg-pulse'); void el.offsetWidth; el.classList.add('fp-dmg-pulse');
      }
    }
    if (flash === 'me') {
      const el = $('#fp-me-hp');
      el.classList.remove('fp-dmg-pulse'); void el.offsetWidth; el.classList.add('fp-dmg-pulse');
    }
  }

  /* ══════════════════════════════════════════════════════
     Render: reveal (between rounds)
  ══════════════════════════════════════════════════════ */
  let revealedRound = -1;
  function renderReveal(st) {
    stopDisplayTimer();
    lockInput();

    // Determine who took damage
    const uids = Object.keys(st.players);
    const oppUid = uids.find(u => u !== myUid);
    const iHit = st.winnerUid === myUid;   // I dealt damage
    const theyHit = st.winnerUid === oppUid; // opponent dealt damage to me

    renderHP(st, iHit ? 'opp' : theyHit ? 'me' : null);

    $('#fp-flag-label').textContent = `🏳️ ${st.answer}`;
    $('#fp-between')?.classList.remove('on');

    if (st.round === revealedRound) return;
    revealedRound = st.round;

    const me = st.players[myUid], opp = oppUid ? st.players[oppUid] : null;

    let roundTxt = '';
    if (iHit)       roundTxt = `💥 You hit for ${st.damage}!`;
    else if (theyHit) roundTxt = `🩸 ${esc(opp?.nick||'Opponent')} hit you for ${st.damage}!`;
    else if (st.revealReason === 'timeout') roundTxt = '⏱ Time\'s up! No damage.';
    else roundTxt = 'Nobody got it — no damage.';

    const isKO = anyKO(st);

    const bc = $('#fp-bc'); if (!bc) return;
    bc.innerHTML = `
      <div class="big">${roundTxt}</div>
      <div style="color:var(--mute,#9a98b5);font-size:14px">The flag was <b style="color:var(--ink,#f1f0fa)">${esc(st.answer)}</b></div>
      <div class="dmg-row">
        <div class="dmg-block">
          <div class="hp-n" style="color:#3b82f6">${me?.hp ?? MAX_HP} HP</div>
          <div class="hp-l">🔵 ${esc(nick)}</div>
        </div>
        ${st.damage > 0 ? `<div class="dmg-hit">${iHit ? '→' : '←'} ${st.damage}</div>` : '<div class="dmg-hit" style="color:var(--mute)">—</div>'}
        <div class="dmg-block">
          <div class="hp-n" style="color:#f97316">${opp?.hp ?? MAX_HP} HP</div>
          <div class="hp-l">🟠 ${esc(opp?.nick||'Opp')}</div>
        </div>
      </div>
      ${isKO
        ? `<div style="color:var(--bad,#ff6b80);font-weight:800;font-size:18px">💀 KO! Game over!</div>`
        : `<div class="cd" id="fp-cd">${BETWEEN_SEC}</div>
           <div style="color:var(--mute,#9a98b5);font-size:12px">${st.round+1 >= ROUNDS ? 'Last round!' : 'Next round coming…'}</div>`
      }`;
    $('#fp-between').classList.add('on');

    if (!isKO) {
      let t = BETWEEN_SEC;
      clearInterval(betweenIv);
      betweenIv = setInterval(() => {
        t--; const cd = $('#fp-cd');
        if (cd) cd.textContent = t > 0 ? t : '🚀';
        if (t <= 0) clearInterval(betweenIv);
      }, 1000);
    }

    // Update the live atk label for the new round's starting value
    const atkLbl = $('#fp-atk-lbl');
    if (atkLbl) atkLbl.textContent = `⚔️ ${MAX_ATK} ATK`;
  }

  /* ══════════════════════════════════════════════════════
     Render: final
  ══════════════════════════════════════════════════════ */
  function renderFinal(st) {
    stopDisplayTimer();
    lockInput();
    clearInterval(betweenIv);
    $('#fp-between')?.classList.remove('on');

    renderHP(st);

    const uids = Object.keys(st.players);
    const oppUid = uids.find(u => u !== myUid);
    const me = st.players[myUid], opp = oppUid ? st.players[oppUid] : null;
    const myHp = me?.hp ?? 0, oppHp = opp?.hp ?? 0;
    const iWin = myHp > oppHp;
    const draw = myHp === oppHp;

    if (window.Arcade?.save) {
      // score = remaining HP; correct = 1 win / 0 loss / -1 draw (fits existing scores table columns)
      Arcade.save('flag-pie', {
        score:   myHp,
        mode:    'multiplayer',
        correct: iWin ? 1 : draw ? 0 : 0,
        total:   ROUNDS,
      });
    }

    const rc = $('#fp-rc'); if (!rc) return;

    const allMissed = [...new Set(Object.values(st.players).flatMap(p => p.missed || []))];

    rc.innerHTML = `
      <div style="font-size:38px;font-weight:800">${iWin ? '🏆 Victory!' : draw ? '🤝 Draw' : '💀 Defeated'}</div>
      <div style="display:flex;flex-direction:column;gap:6px">
        <div class="fp-lb-row ${!draw && iWin ? 'win' : ''}">
          <span>🔵</span>
          <span style="flex:1;font-weight:800">${esc(nick)}</span>
          <span style="font-size:20px;font-weight:800;color:#3b82f6">❤️ ${myHp}</span>
        </div>
        <div class="fp-lb-row ${!draw && !iWin ? 'win' : ''}">
          <span>🟠</span>
          <span style="flex:1;font-weight:800">${esc(opp?.nick||'Opponent')}</span>
          <span style="font-size:20px;font-weight:800;color:#f97316">❤️ ${oppHp}</span>
        </div>
      </div>
      ${allMissed.length ? `
        <div style="font-size:13px;font-weight:800;color:var(--bad,#ff6b80);margin-top:4px">❌ Flags missed this game:</div>
        <div id="fp-summary-flags" style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center"></div>
      ` : `<div style="color:var(--ok,#32d296);font-weight:800">No misses — perfect! 🎉</div>`}
      <button class="btn primary" id="fp-rematch">🔄 Play again</button>
      <button class="btn" id="fp-menu-btn">← Menu</button>`;
    $('#fp-result').classList.add('on');

    // Flag summary
    const flagsWrap = $('#fp-summary-flags');
    if (flagsWrap && allMissed.length) {
      allMissed.forEach(name => {
        const code = NTC[name]; if (!code) return;
        const item = document.createElement('div');
        item.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;font-weight:700;color:var(--bad,#ff6b80);text-align:center';
        const c = document.createElement('canvas'); c.width = 96; c.height = 96;
        c.style.cssText = 'border-radius:50%;border:2px solid var(--bad,#ff6b80);width:48px;height:48px';
        const img = document.createElement('img'); img.alt = name;
        img.style.cssText = 'width:52px;height:35px;border-radius:6px;border:2px solid var(--bad,#ff6b80);object-fit:cover';
        img.onerror = () => img.style.display = 'none';
        img.src = BASE + code + '.svg';
        const lbl = document.createElement('div'); lbl.textContent = name;
        item.append(c, img, lbl);
        flagsWrap.appendChild(item);
        fetchSvg(code, svg => {
          if (!svg) return;
          extractColors(svg, colors => { if (colors) drawPie(colors, c.getContext('2d'), 96); });
        });
      });
    }

    $('#fp-menu-btn').onclick = exitGame;
    $('#fp-rematch').onclick = async () => {
      if (!isHost) { exitGame(); renderMenu('Ask the host to start a new game.'); return; }
      const queue = shuffle(ALL_POOL).slice(0, ROUNDS);
      const players = {};
      for (const [uid, p] of Object.entries(st.players)) {
        players[uid] = mkPlayer(p.nick);
      }
      const newSt = { ...st, phase: 'lobby', round: 0, queue, roundStart: null, answer: null, players };
      await writeState(newSt);
      await startNextRound({ ...newSt, round: 0 });
    };
  }

  /* ══════════════════════════════════════════════════════
     Display timer (live ATK label + bar)
  ══════════════════════════════════════════════════════ */
  function startDisplayTimer(roundStart) {
    stopDisplayTimer();
    function tick() {
      const elapsed = (Date.now() - roundStart) / 1000;
      const left = Math.max(0, ROUND_SEC - elapsed);
      const bar = $('#fp-tbar');
      if (bar) {
        bar.style.width = (left / ROUND_SEC * 100) + '%';
        bar.className = left <= 10 ? 'danger' : left <= 20 ? 'warn' : '';
        bar.id = 'fp-tbar';
      }
      const lbl = $('#fp-timer-lbl');
      if (lbl) lbl.textContent = Math.ceil(left) + 's';
      // Live ATK decay label
      const atkLbl = $('#fp-atk-lbl');
      if (atkLbl) {
        const atk = calcAtk(elapsed);
        atkLbl.textContent = `⚔️ ${atk} ATK`;
        atkLbl.style.color = atk > 60 ? 'var(--ok,#32d296)' : atk > 25 ? 'var(--warn,#f5c842)' : 'var(--bad,#ff6b80)';
      }
    }
    tick();
    timerIv = setInterval(tick, 500);
  }
  function stopDisplayTimer() { clearInterval(timerIv); timerIv = null; }

  /* ══════════════════════════════════════════════════════
     UI helpers
  ══════════════════════════════════════════════════════ */
  function renderDots(guesses) {
    const wrap = $('#fp-dots'); if (!wrap) return;
    wrap.innerHTML = '';
    for (let i = 0; i < MAX_GUESSES; i++) {
      const d = document.createElement('div');
      d.className = 'fp-dot';
      if (i < guesses.length) {
        d.classList.add(guesses[i].correct ? 'correct' : 'wrong');
        d.title = guesses[i].guess;
      }
      wrap.appendChild(d);
    }
  }
  function setFb(txt, bad) {
    const f = $('#fp-fb'); if (!f) return;
    f.textContent = txt; f.className = bad ? 'bad' : '';
  }
  function lockInput() {
    const i=$('#fp-inp'),b=$('#fp-gbtn');
    if(i)i.disabled=true; if(b)b.disabled=true;
  }
  function unlockInput() {
    const i=$('#fp-inp'),b=$('#fp-gbtn');
    if(i)i.disabled=false; if(b)b.disabled=false;
  }
  function shake() {
    const r=$('#fp-irow'); if(!r)return;
    r.classList.remove('fp-shake'); void r.offsetWidth; r.classList.add('fp-shake');
  }

  /* ══════════════════════════════════════════════════════
     Autocomplete
  ══════════════════════════════════════════════════════ */
  let acIdx = -1;
  function setupAC() {
    const inp = $('#fp-inp'), ac = $('#fp-ac');
    inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase(); if(q.length<1){hideAC();return}
      const ms = ALL_NAMES.filter(n=>n.toLowerCase().startsWith(q)).slice(0,8);
      if(!ms.length){hideAC();return}
      ac.innerHTML=''; acIdx=-1;
      ms.forEach(name=>{
        const li=document.createElement('li'); li.setAttribute('role','option');
        const e=name.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        li.innerHTML=`<b>${e.slice(0,q.length)}</b>${e.slice(q.length)}`;
        li.onmousedown=ev=>{ev.preventDefault();inp.value=name;hideAC();submitGuess()};
        ac.appendChild(li);
      });
      ac.style.display='block';
    });
    inp.addEventListener('keydown', e=>{
      const items=ac.querySelectorAll('li');
      if(e.key==='ArrowDown'){e.preventDefault();acIdx=Math.min(acIdx+1,items.length-1);items.forEach((li,i)=>li.classList.toggle('on',i===acIdx));if(items[acIdx])inp.value=items[acIdx].textContent}
      else if(e.key==='ArrowUp'){e.preventDefault();acIdx=Math.max(acIdx-1,-1);items.forEach((li,i)=>li.classList.toggle('on',i===acIdx))}
      else if(e.key==='Enter'){e.preventDefault();hideAC();submitGuess()}
      else if(e.key==='Escape')hideAC();
    });
    inp.addEventListener('blur',()=>setTimeout(hideAC,150));
  }
  function hideAC(){const ac=$('#fp-ac');if(ac){ac.style.display='none';ac.innerHTML=''}acIdx=-1}

  /* ══════════════════════════════════════════════════════
     Exit / cleanup
  ══════════════════════════════════════════════════════ */
  function cleanup() {
    stopDisplayTimer(); clearInterval(betweenIv);
    if (dbSub) { dbSub.unsubscribe(); dbSub = null; }
    roomId = null; lastState = null; myGuesses = []; roundDone = false; revealedRound = -1;
  }
  function exitGame() {
    cleanup();
    ovEl.classList.remove('on');
    $('#fp-between')?.classList.remove('on');
    $('#fp-result')?.classList.remove('on');
    hideArcadePill(false);
    openMenu();
  }
  function leaveGame() {
    if (!confirm('Leave the match?')) return;
    exitGame();
  }

  // ── Boot ─────────────────────────────────────────────────────────────────────
  if (window.Arcade) Arcade.onChange(() => { if(menuEl?.style.display==='block') openMenu(); });
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', mount); else mount();

})();
