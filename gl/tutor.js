// 노란 종 튜터 (3D 폴더에만) — 게임을 이끄는 진행자 겸 선생님
// 사용자와 정한 것: 짧은 영어 · 낱말 목소리(Ana · 여자아이)와 다른 밝은 진행자 목소리(Ava) · 3D 폴더에만
//  · 낱말 소리를 가리지 않기 (정책 C-05): 종은 낱말 읽기가 끝나고 비는 틈에만 말하고, 낱말이 시작되면 바로 멈춰요
//  · 글자보다 몸짓: 바라보기 · 끄덕 · 도리도리 · 콩콩 · 반짝 + 짧은 말풍선
//  · 한 번에 한 명만: 종이 말할 땐 Coco 말풍선은 쉬고, 아이가 종을 치거나 카드를 넘기면 종은 바로 멈춰요
//  · 진행: 종이 말하는 동안은 Coco가 기다려요 (Coco 반응 · 카드 넘기기를 잠시 멈췄다가 이어서)
//  · 잘하면 물러나기: 처음 몇 장은 자세히(안내) → 반응만(가볍게) → 3번 연속 맞히면 말없이 끄덕(조용히) · 2번 연속 틀리면 다시 안내
//  · 칭찬은 중요한 순간에만 (파닉스 게임 9개 공통, 사용자 2026-12-02 "게임 중간에 독려를 너무 많이 하는것도 학습에 방해가
//    되는거 같아"): 판의 첫 성공 · 연속 3번째 성공마다(그 뒤 다시 0부터) · 판 끝(win · lose). 다른 성공은 종소리 · 낱말 ·
//    끄덕임만. 틀리면 · 놓치면 · Coco가 먼저 치면 다시 0부터 (아래 praise). Coco의 '와, 빠르다!'(So fast!)도 같은 때만
// 원래 게임 코드(src/main.js)는 고치지 않고, 그 함수들(flip · hitBell · end · reset …)을 감싸서 끼어들어요.
// 끄기: 주소 뒤에 ?tutor=off · 말소리: gl/tutor-voice.js (tools/build_tutor_voice.py)
(() => {
  if (new URLSearchParams(location.search).get('tutor') === 'off') return;
  const VOICE = window.TUTOR_VOICE;
  if (!VOICE || typeof window.flip !== 'function' || typeof window.hitBell !== 'function') return;
  const appEl = document.getElementById('app'), bellEl = document.getElementById('bell');
  const now = () => performance.now();
  const onGame = () => appEl.dataset.screen === 'game';
  const has3D = () => !!(window.Bell3D && appEl.classList.contains('bell3d-on'));
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const trace = [];                                         // 확인용 기록 [시각, 무엇, 내용]
  const note = (k, v) => { trace.push([Math.round(now()), k, v]); if (trace.length > 800) trace.shift(); };

  // ── 얼마나 도와줄지
  const session = { games: 0 };
  const fresh = () => ({ cards: 0, guidedP: 0, guidedS: 0, streak: 0, errRun: 0, boost: 0, said: {}, listenS: 0, missed: 0, praise: 0, pHad: false, pRun: 0 });
  let G = fresh();
  function phase() {
    if (G.boost > 0) return 'guide';                                                        // 2번 연속 틀리면 다시 안내
    if (session.games === 0 && (G.guidedP < 2 || G.guidedS < 1) && G.cards < 6) return 'guide';   // 첫 판 처음 몇 장
    if (G.streak >= 3) return 'quiet';                                                      // 3번 연속 맞히면 말없이
    return 'light';
  }
  const checkBoost = () => { if (G.errRun >= 2) { G.boost = 2; G.errRun = 0; G.streak = 0; note('boost', 2); } };
  // ── 칭찬하는 때 (공통 규칙): 이 판의 첫 성공 → 칭찬, 그 뒤 연속 성공이 3이 되면 칭찬하고 다시 0부터. 놓침 · 틀림은 0으로
  const praise = {
    next: () => !G.pHad || G.pRun + 1 >= 3,                 // 다음 성공이 칭찬받을 차례인지 (세지 않고 보기만)
    success() { if (!G.pHad) { G.pHad = true; G.pRun = 1; return true; } if (++G.pRun >= 3) { G.pRun = 0; return true; } return false; },
    miss() { G.pRun = 0; },
  };

  // ── 말소리 (main.js의 소리 장치 · 소리 크기를 함께 써요)
  const bufs = new Map();
  const audio = () => { try { return ctx(); } catch (e) { return null; } };
  function bufFor(id) {
    const k = (window.HGLang ? HGLang.get() : 'en') + ':' + id;   // 영어 / 한국어 말 따로 (gl/lang.js)
    if (bufs.has(k)) return bufs.get(k);
    const line = VOICE.lines[id], c = audio();
    const p = !line || !c ? Promise.resolve(null) : new Promise(res => {
      const bin = atob(line.b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const q = c.decodeAudioData(bytes.buffer, res, () => res(null));
      if (q && q.then) q.then(res, () => res(null));
    });
    bufs.set(k, p);
    return p;
  }
  const preload = () => Object.keys(VOICE.lines).forEach(bufFor);
  const duck = on => { try { window.BGM && BGM.duck(on); } catch (e) {} };

  // ── 낱말 목소리(Ana)가 말하는 동안은 종은 기다려요
  //    낱말이 '곧 나올' 때(카드를 뒤집음 · 종을 친 뒤 다시 읽기)는 시간으로 어림하지 않고 실제 순서를 따라가요:
  //    ① 낱말을 읽으라는 요청(speak)이 올 때까지 → ② 소리가 실제로 시작될 때까지 → ③ 끝나고 0.22초 쉼
  //    (느린 기기에선 다시 읽기가 2초 가까이 늦게 시작돼서, 정해 둔 시간만 기다리면 종 말과 부딪혔어요)
  let anaOn = false, anaAt = 0, anaWant = 0, anaSoon = 0, anaEnd = 0;
  const talking0 = window.talking;
  window.talking = function (on) {
    anaOn = !!on;
    if (on) { anaAt = now(); anaSoon = 0; anaWant = 0; stopLine('word'); } else anaEnd = now();
    note('ana', on ? 'on' : 'off');
    const r = talking0.apply(this, arguments);
    if (!on && speaking) duck(true);
    return r;
  };
  const anaBusy = () => (anaOn && now() - anaAt < 3500) || (anaWant && now() - anaWant < 4000) || now() < anaSoon || now() - anaEnd < 220;
  const speak0 = window.speak;
  window.speak = function () { anaWant = 0; if (!muted) anaSoon = now() + 1500; return speak0.apply(this, arguments); };
  const repeat0 = window.repeatWord;
  window.repeatWord = function () { anaWant = now(); return repeat0.apply(this, arguments); };

  // ── 말하기: 한 줄씩 차례로
  let speaking = null, pumpT = 0, lineEnd = 0;
  const queue = [];
  function sayLine(id, o = {}) {
    if (!VOICE.lines[id]) return null;
    const item = Object.assign({ id, at: now(), maxWait: 3200, mouth: 'happy', eyes: '' }, o);
    if (o.front) queue.unshift(item); else queue.push(item);
    note('queue', id);
    pump();
    return item;
  }
  function pump() {
    clearTimeout(pumpT);
    if (speaking || !queue.length) return;
    // 낱말을 읽는 동안 기다린 시간은 '너무 늦은 말' 셈에 넣지 않아요 — 느린 기기에서 다시 읽기가 늦게 끝나도
    // 칭찬 · 안내가 버려지지 않게 (낱말이 끝난 뒤 최소 1.5초는 말할 수 있음)
    if (anaBusy()) { const t = now(); queue.forEach(it => { it.at = Math.max(it.at, t - Math.max(0, it.maxWait - 1500)); }); pumpT = setTimeout(pump, 70); return; }
    const item = queue.shift();
    if (now() - item.at > item.maxWait || (item.valid && !item.valid()) || !onGame()) {
      note('drop', item.id); item.cancel && item.cancel('stale'); pump(); return;
    }
    const sp = speaking = { id: item.id, item, src: null, timers: [], t0: 0 };
    const go = buf => { if (speaking === sp) begin(sp, buf); };
    if (muted) go(null); else bufFor(item.id).then(go);
  }
  function begin(sp, buf) {
    const item = sp.item, line = VOICE.lines[item.id];
    sp.t0 = now();
    note('say', item.id);
    if (!item.keepCoco) hideCocoBubbles();
    bubble(line.text);
    if (item.act) gesture(item.act);
    if (item.gaze) look(item.gaze, line.dur * 1000 + 700);
    if (item.glow) glowOn(true);
    if (item.onStart) item.onStart();
    duck(true);
    mouthRun(sp, line, item.mouth, item.eyes);
    if (buf && !muted) {
      const c = audio();
      if (c) {
        if (c.state === 'suspended') c.resume();
        const src = c.createBufferSource(), g = c.createGain();
        src.buffer = buf; g.gain.value = gainOf(volume) * line.gain;
        src.connect(g); g.connect(c.destination);
        src.start(0, Math.min(line.start, buf.duration));
        sp.src = src;
      }
    }
    sp.timers.push(setTimeout(() => finish(sp, false), line.dur * 1000 + 80));
  }
  function finish(sp, cut) {
    if (speaking !== sp) return;
    speaking = null;
    sp.timers.forEach(clearTimeout);
    if (sp.src) { try { sp.src.stop(); } catch (e) {} }
    mouthStop();
    bubbleHide(cut);
    if (sp.item.glow && !calling) glowOn(false);
    if (!anaOn) duck(false);
    lineEnd = now();
    note(cut ? 'cut' : 'end', sp.id);
    if (cut) sp.item.cancel && sp.item.cancel('cut'); else sp.item.done && sp.item.done();
    // 끊긴 경우엔 다음 말을 한 박자 뒤에: 끊은 그 순간 게임이 하는 일(Coco 말풍선 · 낱말 읽기 예약)이 먼저 자리 잡게
    if (cut) { clearTimeout(pumpT); pumpT = setTimeout(pump, 0); } else pump();
  }
  function stopLine(why) {
    if (speaking) { note('stop', why); finish(speaking, true); }
  }
  function clearQueue(pred) {
    for (let k = queue.length - 1; k >= 0; k--) {
      const it = queue[k];
      if (pred && !pred(it)) continue;
      queue.splice(k, 1);
      note('drop', it.id);
      it.cancel && it.cancel('clear');
    }
  }

  // ── 입 움직이기: 말소리 세기를 미리 재 둔 칸(60ms)대로 벌렸다 다물었다
  let mouthT = 0;
  function mouthRun(sp, line, open, eyes) {
    const ms = VOICE.info.mouthMs || 60, m = line.mouth || '';
    let k = 0, last = null;
    const step = () => {
      if (speaking !== sp) return;
      const ch = m[k++];
      const want = ch === '1' ? open : '';
      if (want !== last && window.BellFace) { BellFace.pose(eyes, want, 420); last = want; }   // 말이 끊겨도 0.42초 뒤 원래 얼굴
      if (ch != null) mouthT = setTimeout(step, ms);
    };
    step();
  }
  function mouthStop() { clearTimeout(mouthT); if (window.BellFace) BellFace.pose('', '', 1); }

  // ── 몸짓 · 바라보기 · 반짝
  function gesture(kind) {
    if (RM.matches) return;
    if (has3D()) { Bell3D.act(kind); return; }
    const K = {                                                // 3D가 꺼졌을 때(HTML 종)
      nod: [{ rotate: '0deg' }, { rotate: '0deg', translate: '0 4%' }, { translate: '0 0' }, { translate: '0 4%' }, { translate: '0 0' }],
      shake: [{ rotate: '0deg' }, { rotate: '-7deg' }, { rotate: '7deg' }, { rotate: '-5deg' }, { rotate: '4deg' }, { rotate: '0deg' }],
      wiggle: [{ rotate: '0deg' }, { rotate: '5deg' }, { rotate: '-5deg' }, { rotate: '0deg' }],
      hop: [{ translate: '0 0' }, { translate: '0 -10%' }, { translate: '0 0' }, { translate: '0 -7%' }, { translate: '0 0' }],
    }[kind];
    if (K && bellEl.animate) bellEl.animate(K, { duration: 760, easing: 'ease-in-out', composite: 'add' });
  }
  function look(where, ms) {
    if (!has3D()) return;
    const el = where === 'me' ? document.querySelector('#t0 .deck') : where === 'pile' ? document.getElementById('spot') : where === 'coco' ? document.getElementById('coco') : null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    Bell3D.gaze(r.left + r.width / 2, r.top + r.height / 2, ms);
  }
  function glowOn(on) { if (has3D()) Bell3D.glow(on); }

  // ── 말풍선 (종 오른쪽 위) · 부르는 물결 · S 반짝
  const bub = document.createElement('div');
  bub.className = 'tutor-bubble';
  bub.setAttribute('aria-live', 'polite');
  bub.innerHTML = '<span></span>';
  appEl.appendChild(bub);
  const call = document.createElement('div');
  call.className = 'tutor-call';
  call.setAttribute('aria-hidden', 'true');
  call.innerHTML = '<i></i><i></i><i></i>';
  appEl.appendChild(call);
  function bellRect() {
    if (has3D()) { const r = Bell3D.screenRect(); if (r) return { left: r.x0, top: r.y0, right: r.x1, bottom: r.y1, width: r.x1 - r.x0, height: r.y1 - r.y0 }; }
    return bellEl.getBoundingClientRect();
  }
  // 말풍선 자리: 종 몸통 오른쪽 위 (꼬리가 종 쪽) — 위 시계 · 버튼 밑, 내 칸 위의 빈 판
  //   HTML 종 자리로 정해요(3D 종이 서 있는 자리와 같음). 3D 상자는 젖힌 만큼 커서 말풍선이 너무 멀리 떴어요
  function placeBubble() {
    const r = bellEl.getBoundingClientRect();
    if (!r.width) return;
    const vh = innerHeight / 100, hud = document.querySelector('.hud-time');
    const minTop = hud ? hud.getBoundingClientRect().bottom + 1.2 * vh : 2 * vh;
    bub.style.left = Math.max(2 * vh, Math.min(innerWidth - bub.offsetWidth - 2 * vh, r.right - r.width * .1)) + 'px';
    bub.style.top = Math.max(minTop, r.top + r.height * .14) + 'px';
  }
  function placeCall() {
    const r = bellRect();
    if (!r || !r.width) return;
    call.style.left = (r.left + r.width / 2) + 'px';
    call.style.top = (r.top + r.height * .45) + 'px';
    call.style.setProperty('--s', (r.width * 1.05) + 'px');
  }
  let bubT = 0;
  function bubble(text) {
    clearTimeout(bubT);
    bub.querySelector('span').textContent = text;
    bub.classList.remove('show', 'out');
    placeBubble();
    void bub.offsetWidth;
    bub.classList.add('show');
  }
  function bubbleHide(now_) {
    clearTimeout(bubT);
    bubT = setTimeout(() => { bub.classList.add('out'); bubT = setTimeout(() => bub.classList.remove('show', 'out'), 260); }, now_ ? 0 : 650);
  }
  let calling = false;
  function callOn(on) {
    calling = !!on && !RM.matches;
    if (calling) placeCall();
    call.classList.toggle('on', calling);
    glowOn(!!on);
  }
  function popS() {
    if (RM.matches) return;
    const s = document.getElementById('spot').getBoundingClientRect();
    const el = document.createElement('img');
    el.className = 'tutor-s'; el.alt = ''; el.src = './assets/card/my_s.png';
    el.style.left = (s.left + s.width / 2) + 'px'; el.style.top = (s.top + s.height * .08) + 'px';
    appEl.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }
  function hideCocoBubbles() { document.querySelectorAll('#bubbleL.show, #bubbleR.show').forEach(b => b.classList.remove('show')); }

  // ── Coco 기다리게 하기: 종이 안내 · 칭찬하는 동안은 Coco 반응 · 카드 넘기기를 멈췄다가 이어서
  let holdN = 0, holdAt = 0, pendReact = null, pendFlip = null;
  const cpuReact0 = window.cpuReact, cpuFlipIn0 = window.cpuFlipIn;
  window.cpuReact = function (card) { if (holdN > 0) { pendReact = card; return; } return cpuReact0.apply(this, arguments); };
  window.cpuFlipIn = function (ms) { if (holdN > 0) { pendFlip = ms; return; } return cpuFlipIn0.apply(this, arguments); };
  function hold(why) {
    note('hold', why);
    if (holdN++ > 0) return;
    holdAt = now();
    pendReact = cur && !cur.done && !over ? cur : null;
    pendFlip = turn === CPU && !over ? Math.max(0, cpuFlipAt - now()) : null;
    clearTimers();
  }
  function release(why) {
    if (holdN === 0) return;
    note('release', why);
    if (--holdN > 0) return;
    const card = pendReact, wait = pendFlip;
    pendReact = pendFlip = null;
    if (over || !onGame()) return;
    clearTimers();
    if (card && card === cur && !card.done) cpuReact0(card);
    if (turn === CPU) cpuFlipIn0(Math.max(1400, wait || 0));
  }
  function dropHold() { holdN = 0; pendReact = pendFlip = null; }

  // ── 처음 몇 장: 카드마다 자세히
  let guiding = null, hintT = 0;
  function guide(card) {
    guiding = { card, prompts: 0, timers: [] };
    hold('guide');
    const valid = () => !!guiding && guiding.card === card && cur === card && !card.done && !over && onGame();
    if (card.p) { G.guidedP++; prompt(card, valid); }
    else {
      G.guidedS++;
      sayLine('dontRing', { act: 'shake', gaze: 'pile', valid, maxWait: 5000, kind: 'guide',
        done: () => { if (guiding && guiding.card === card) guiding.timers.push(setTimeout(() => endGuide('single'), 450)); },
        cancel: why => { if (guiding && guiding.card === card) endGuide('single-' + why); } });   // 못 말했으면 바로 끝 (Coco가 멈춘 채로 남지 않게)
    }
  }
  function prompt(card, valid) {
    guiding.prompts++;
    // 다음 단계: 4초 기다렸다가 한 번 더 알려 주고, 두 번 알려 줘도 안 치면 Coco 차례로 (안내를 끝내고 Coco를 풀어 줌)
    // 말을 못 하고 버려지거나(줄이 밀림) 끊겨도 꼭 다음 단계로 — 안 그러면 Coco가 멈춘 채로 남아요
    const next = ms => { if (valid()) guiding.timers.push(setTimeout(() => { if (valid()) { if (guiding.prompts < 2) prompt(card, valid); else endGuide('timeout'); } }, ms)); };
    sayLine('ring', { act: 'hop', gaze: 'pile', valid, maxWait: 5000, kind: 'guide',
      onStart: () => { callOn(true); popS(); },
      done: () => next(4000), cancel: () => next(2500) });
  }
  function endGuide(why) {
    if (!guiding) return;
    guiding.timers.forEach(clearTimeout);
    guiding = null;
    callOn(false);
    note('guide-end', why);
    release('guide');
  }

  // ── 첫 판 설명 시범 (사용자 2026-11-22 "설명 있는게 맞지" · phonics-kit README 공통 규칙 1 · Puzzle teachDemo 방식)
  //    방문의 첫 판: START 뒤 첫 카드 전에, 진짜 판 위에서 손이 직접 해 보여요 — 내 카드를 넘겨 여럿(dogs) → 종을 땡 →
  //    "More than one — ring the bell!" → 다시 넘겨 하나(pig) → 손은 종에 안 가고 도리도리 → "Just one — don't ring!" →
  //    "Get three S to win!" (내 S 칸 세 개에 S가 톡톡 — 보여 주기만) → "Now you try!" → 지금처럼 새 판(reset)으로 시작.
  //    시범 카드는 셈에 안 들어가요: S · 점수 · Coco 차례 · 기록 없음 (게임의 flip · 점수 코드를 안 거치고 카드만 놓아요).
  //    SKIP(오른쪽 아래 흰 유리 알약)은 START부터 시범 끝까지 — 누르면 말 · 낱말 소리 · 시범이 바로 멈추고 게임 시작.
  //    같은 방문의 다음 판(다시 하기 · 나갔다 다시 START)은 생략. 시범 도중 나가기로 끊기면 다음 START에 다시.
  const DEMO_MANY = 'dogs', DEMO_ONE = 'pig';
  let taught = false, demo = null, demoSelf = false;
  const skipBtn = document.createElement('button');
  skipBtn.className = 'howto-skip'; skipBtn.id = 'howtoSkip'; skipBtn.type = 'button';
  skipBtn.setAttribute('aria-label', 'Skip'); skipBtn.textContent = 'SKIP';
  appEl.appendChild(skipBtn);
  const hand = document.createElement('div');
  hand.className = 'demo-hand'; hand.setAttribute('aria-hidden', 'true');
  hand.innerHTML = '<i class="ripple"></i><img src="./assets/tap_hand.png?v=right" alt="" draggable="false">';
  appEl.appendChild(hand);
  const handImg = hand.querySelector('img'), tapHand = document.querySelector('#hit0 .tap-hand');
  // 손가락 끝 = 손 그림의 (38%, 1%) — 내 차례 손(.tap-hand)과 같은 그림 · 같은 크기
  function handAt(pt, ms) {
    const r = tapHand && tapHand.getBoundingClientRect(), vh = innerHeight / 100;
    const w = r && r.width ? r.width : 8.5 * vh, h = w * ((handImg.naturalHeight / handImg.naturalWidth) || 1.33);
    hand.style.setProperty('--mv', (ms || 0) + 'ms');
    hand.style.width = w + 'px';
    hand.style.left = (pt[0] - .38 * w) + 'px'; hand.style.top = (pt[1] - .01 * h) + 'px';
  }
  function deckPt() {                                        // 내 차례 손이 톡톡 하는 자리 (내 카드 더미 위)
    const r = tapHand.getBoundingClientRect();
    return [r.left + .38 * r.width, r.top + .01 * r.height];
  }
  function bellPt() {                                        // 종 꼭대기 단추
    if (has3D() && window.Board3D && Bell3D.root && Bell3D.root.visible) {
      const T = Board3D.THREE, c = Board3D.renderer.domElement.getBoundingClientRect();
      Bell3D.root.updateMatrixWorld(true);
      const v = Bell3D.root.localToWorld(new T.Vector3(0, 1.5, 0)).project(Board3D.camera);
      return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height];
    }
    const r = bellEl.getBoundingClientRect();
    return [r.left + r.width * .5, r.top + r.height * .04];
  }
  const hideHand = () => hand.classList.remove('show', 'press', 'wag');
  const pause = (d, ms) => new Promise(res => { d.waits.push(res); d.timers.push(setTimeout(res, ms)); });
  const sayP = (d, id, o) => new Promise(res => {
    d.waits.push(res);
    if (!sayLine(id, Object.assign({ maxWait: 8000 }, o, { done: res, cancel: res }))) res();
  });
  const wordDone = d => new Promise(res => {                // 낱말(Ana)이 끝날 때까지 (최대 4초)
    d.waits.push(res);
    const t0 = now();
    (function poll() { if (demo !== d || !anaBusy() || now() - t0 > 4000) res(); else d.timers.push(setTimeout(poll, 70)); })();
  });
  async function press(d) {                                  // 손가락으로 톡 — 닿는 순간에 돌아와요
    hand.classList.remove('press'); void hand.offsetWidth; hand.classList.add('press');
    await pause(d, 230);
  }
  function demoCard(w) {                                     // flip()이 만드는 것과 같은 카드 — 셈 없이 판에만
    const spot = document.getElementById('spot'), img = window.CARD_ART && CARD_ART[w];
    spot.querySelector('.hint').style.display = 'none';
    spot.querySelectorAll('.card').forEach(o => { o.classList.remove('deal', 'right', 'wrong'); o.classList.add('old');
      if (!o.style.rotate) o.style.rotate = (Math.random() * 16 - 8) + 'deg'; });
    const el = document.createElement('div');
    el.className = 'card deal' + (img ? ' has-art' : '');
    el.style.setProperty('--fx', '60vh'); el.style.setProperty('--fr', '20deg');
    el.style.setProperty('--bk', 'var(--p1)'); el.style.setProperty('--bks', 'var(--p1-soft)');
    el.innerHTML = `<div class="f front">${img ? `<img class="card-img" src="${img}" alt="${w}" draggable="false">` : ''}<div class="word">${w}</div></div><div class="f back"><b></b></div>`;
    spot.appendChild(el);
    anaWant = now();
    setTimeout(() => { if (demo) speak(w); }, 260);
    return el;
  }
  function demoRing(el) {                                    // 진짜 종 치기(땡 · 눌림 · 물결) — 카드가 없을 때라 점수는 안 바뀌어요
    demoSelf = true;
    try { hitBell(ME); } finally { demoSelf = false; }
    el.style.setProperty('--hitc', 'oklch(0.85 0.07 260)');
    el.classList.add('right');
    if (window.BellFace) BellFace.react('happy');
    mood('surprised', 1200);
  }
  function popSlots(d) {                                     // 내 S 칸 세 개에 S가 톡톡 (받는 게 아니라 보여 주기만)
    if (RM.matches) return;
    P[ME].slots.forEach((s, k) => d.timers.push(setTimeout(() => {
      if (demo !== d) return;
      const r = s.getBoundingClientRect(), el = document.createElement('img');
      el.className = 'demo-s'; el.alt = ''; el.src = './assets/card/my_s.png';
      el.style.left = (r.left + r.width / 2) + 'px'; el.style.top = (r.top + r.height / 2) + 'px';
      appEl.appendChild(el); d.els.push(el);
      setTimeout(() => el.remove(), 2000);
    }, k * 260)));
  }
  async function demoRun(d) {
    await pause(d, 2300); if (demo !== d) return;            // Coco 인사(안녕! · 나는 Coco야) 뒤
    // ① 손이 내 카드 더미로 와서 톡 → 여럿 카드
    handAt(deckPt(), 0); hand.classList.add('show'); look('me', 1500);
    await pause(d, 700); if (demo !== d) return;
    await press(d); if (demo !== d) return;
    const many = demoCard(DEMO_MANY);
    await pause(d, 400); await wordDone(d); if (demo !== d) return;
    // ② 손이 종으로 가서 땡 → "More than one — ring the bell!"
    callOn(true); look('pile', 1200);
    handAt(bellPt(), 750);
    await pause(d, 800); if (demo !== d) return;
    await press(d); if (demo !== d) return;
    demoRing(many); callOn(false);
    await pause(d, 450); if (demo !== d) return;
    await sayP(d, 'demoMany', { act: 'hop', gaze: 'pile', eyes: 'closed' }); if (demo !== d) return;
    // ③ 손이 더미로 돌아가 톡 → 하나 카드 → 손은 종에 안 가고 도리도리 → "Just one — don't ring!"
    handAt(deckPt(), 750);
    await pause(d, 850); if (demo !== d) return;
    await press(d); if (demo !== d) return;
    demoCard(DEMO_ONE);
    await pause(d, 400); await wordDone(d); if (demo !== d) return;
    hand.classList.add('wag');
    await sayP(d, 'demoOne', { act: 'shake', gaze: 'pile', mouth: 'o' }); if (demo !== d) return;
    await pause(d, 300); if (demo !== d) return;
    hideHand();
    // ④ "Get three S to win!" → "Now you try!"
    popSlots(d);
    await sayP(d, 'demoWin', { act: 'nod', gaze: 'me' }); if (demo !== d) return;
    await sayP(d, 'demoTry', { act: 'hop', gaze: 'me', eyes: 'closed' }); if (demo !== d) return;
    await pause(d, 250);
  }
  function startDemo() {
    const d = demo = { timers: [], waits: [], els: [] };
    appEl.classList.add('howto');                            // SKIP 보임 · 내 차례 손 숨김
    resetClock();                                            // 시범 동안 시계는 0:00 (끝나면 새로 시작)
    note('demo', 'start');
    demoRun(d).catch(e => note('demo-error', String(e))).then(() => { if (demo === d) demoEnd('done'); });
  }
  function demoEnd(why) {
    const d = demo;
    if (!d) return;
    demo = null;
    d.timers.forEach(clearTimeout); d.waits.splice(0).forEach(r => r()); d.els.forEach(e => e.remove());
    appEl.classList.remove('howto'); hideHand(); callOn(false);
    note('demo-end', why);
    if (why === 'reset') return;                             // 나가기 등 — 판은 이미 비워짐, 다음 START에 다시
    taught = true;
    stopLine('demo'); clearQueue(); stopVoice();
    if (!onGame()) return;
    reset(); startClock(); lastAct = now();                  // 지금처럼 새 판 (덱 · 점수 · 시계 처음부터)
  }
  skipBtn.addEventListener('click', e => { e.stopPropagation(); if (demo) { note('demo', 'skip'); demoEnd('skip'); } });

  // ── 게임 함수 감싸기
  const flip0 = window.flip;
  window.flip = function (i) {
    if (demo && onGame() && !over) {                         // 시범 중엔 카드를 못 넘겨요 (차례가 아닐 때처럼 더미만 흔들)
      if (i === ME) { const dk = P[ME].deck; dk.classList.remove('no'); void dk.offsetWidth; dk.classList.add('no'); }
      note('block', 'demo-flip');
      return;
    }
    if (!onGame() || over) return flip0.apply(this, arguments);
    const prev = cur;
    if (i === turn && prev && prev.p && !prev.done && !prev.pMissed) { prev.pMissed = true; praise.miss(); }   // 아무도 안 친 여럿 카드
    // 여럿 카드를 안내하는 중인데 종 대신 카드를 넘기려 하면: 막고 "Wait! Ring the bell first!"
    if (i === ME && i === turn && guiding && guiding.card === prev && prev && prev.p && !prev.done) {
      if (!guiding.waited) { guiding.waited = true; stopLine('wait'); sayLine('waitRing', { act: 'hop', gaze: 'pile', front: true, maxWait: 1500 }); }
      else if (!speaking) { gesture('hop'); callOn(true); }          // 두 번째부터는 말없이 콩콩 · 반짝 (같은 말 되풀이 안 함)
      note('block', 'flip');
      return;
    }
    // 아무도 안 친 여럿 카드: 다음 카드 전에 한마디 (안내 · 가벼운 단계 · 한 판에 2번까지)
    if (i === turn && prev && prev.p && !prev.done && !prev.tMissed && phase() !== 'quiet' && G.missed < 2) {
      prev.tMissed = true; G.missed++; G.streak = 0; G.errRun++; checkBoost();
      stopLine('missed'); clearQueue();
      hold('missed');
      sayLine('missed', { act: 'hop', gaze: 'pile', glow: true, mouth: 'o', maxWait: 4000,
        done: () => { release('missed'); flip(i); },
        cancel: () => release('missed') });
      return;
    }
    if (i === ME) lastAct = now();
    if (i === turn) { clearQueue(); stopLine('flip'); }       // 새 카드: 줄 서 있던 말은 지난 이야기
    const r = flip0.apply(this, arguments);
    if (cur && cur !== prev) onCard(cur, i);
    return r;
  };
  function onCard(card, who) {
    G.cards++;
    anaWant = now();                                         // 0.26초 뒤 낱말을 읽어요 — 소리가 시작될 때까지 종은 기다림
    endGuide('newcard');
    clearTimeout(hintT);
    const ph = phase();
    note('card', `${card.w}${card.p ? ' (여럿)' : ''} · ${who === ME ? 'me' : 'coco'} · ${ph}`);
    if (ph === 'guide') { if (G.boost > 0) G.boost--; guide(card); }
    else if (ph === 'light' && card.p) {                    // 가볍게: 머뭇거리면 말없이 콩콩 · 반짝
      hintT = setTimeout(() => {
        if (cur !== card || card.done || over || !onGame() || speaking) return;
        gesture('hop'); glowOn(true); setTimeout(() => { if (!calling) glowOn(false); }, 1400);
      }, 3600);
    }
  }

  const hit0 = window.hitBell;
  window.hitBell = function (who) {
    if (demo && !demoSelf && onGame()) { note('block', 'demo-bell'); return; }   // 시범 중 종은 손만 쳐요
    const card = cur, wasDone = !!(card && card.done), wrongN = card && card.wrong ? card.wrong.size : 0, lk = lockUntil, t = now();
    if (who === ME) lastAct = t;
    if (onGame() && !over && card) { clearQueue(it => it.kind === 'guide'); stopLine('hit'); }   // 종이 울리면 아직 못 한 안내는 버려요
    const r = hit0.apply(this, arguments);
    if (!onGame() || !card) return r;
    if (!wasDone && card.done) onRight(who, card);
    else if (!card.p && card.wrong.size > wrongN) onWrong(who, card);
    else if (wasDone && who === ME && card.tWinner === CPU && t < lk + 900 && t >= lk) onLate(card);
    return r;
  };
  const lineThenRelease = (id, why, o) => { hold(why); sayLine(id, Object.assign({ maxWait: 3500, done: () => release(why), cancel: () => release(why) }, o)); };
  function onRight(who, card) {
    card.tWinner = who;
    const guided = !!guiding && guiding.card === card;
    endGuide('rang');
    clearTimeout(hintT);
    if (over) return;                                       // 마지막 S면 end()에서 (이겼다 · 졌다)
    if (who === ME) {
      G.streak++; G.errRun = 0;
      const loud = praise.success();
      // "One more!" (한 개 더 모으면 이겨요 · 한 판에 한 번): 칭찬이 아닌 알림이라 전처럼 — 조용한 단계엔 안 함
      if (P[ME].score === 2 && !G.said.oneMore && (phase() !== 'quiet' || guided)) {
        G.said.oneMore = 1;
        lineThenRelease('oneMore', 'praise', { act: 'nod', gaze: 'me', eyes: 'closed' });
        return;
      }
      if (!loud) { gesture('nod'); note('quiet', 'nod'); return; }   // 칭찬할 때가 아니면 말없이 끄덕
      lineThenRelease(['yes1', 'yes2', 'yes3', 'yes4'][G.praise++ % 4], 'praise', { act: 'nod', gaze: 'me', eyes: 'closed' });
    } else {
      G.streak = 0; praise.miss();
      let id = null;
      if (P[CPU].score === 2 && !G.said.careful) { G.said.careful = 1; id = 'careful'; }
      else if (phase() !== 'quiet' && G.listenS < 2) { G.listenS++; id = 'listenS'; }
      if (!id) { gesture('nod'); look('coco', 1200); return; }
      lineThenRelease(id, 'coco', { act: 'wiggle', gaze: 'coco' });
    }
  }
  function onWrong(who, card) {
    if (who === ME) {
      G.streak = 0; G.errRun++; checkBoost(); praise.miss();
      if (guiding && guiding.card === card) endGuide('wrong');
      lineThenRelease('oops', 'oops', { act: 'shake', gaze: 'pile', mouth: 'o' });
    } else if (!G.said.cocoOops) {
      G.said.cocoOops = 1;
      lineThenRelease('cocoOops', 'cocoOops', { act: 'shake', gaze: 'coco', mouth: 'o' });
    } else { gesture('shake'); look('coco', 1000); }
  }
  function onLate() {
    if (now() - (G.said.lateAt || -1e9) < 6000) return;
    G.said.lateAt = now();
    lineThenRelease('cocoFirst', 'late', { act: 'wiggle', gaze: 'coco' });
  }

  function stopAll(why) {
    if (demo) demoEnd('reset');
    stopLine(why); clearQueue();
    if (guiding) { guiding.timers.forEach(clearTimeout); guiding = null; }
    callOn(false); dropHold();
    clearTimeout(hintT); clearTimeout(openT);
  }
  const end0 = window.end;
  window.end = function (w) {
    stopAll('end');
    const r = end0.apply(this, arguments);
    session.games++;
    const win = w === ME;
    // 이겼다 · 졌다: Coco 말풍선은 그대로 두고, 다시 읽어 주는 낱말이 끝나면
    sayLine(win ? 'win' : 'lose', { act: win ? 'hop' : 'nod', gaze: 'me', eyes: win ? 'closed' : '', keepCoco: true, maxWait: 4000 });
    return r;
  };
  const reset0 = window.reset;
  window.reset = function () { stopAll('reset'); G = fresh(); turnSeen = -1; return reset0.apply(this, arguments); };
  // 한국어 안내 글('한 개면 치지 마!' · '코코가 먼저!')은 종의 말 · 몸짓으로 바꿔요
  window.say = function (text) { note('callout', text); };
  // 종이 말하는 동안 Coco 말풍선은 쉬어요
  const cocoSay0 = window.cocoSay;
  window.cocoSay = function (text) {
    if (speaking && !speaking.item.keepCoco) { note('coco-skip', text); return; }
    // 아이가 맞게 쳤을 때 Coco의 '와, 빠르다!'는 칭찬이라 칭찬할 때만 (main.js가 이 말을 한 다음에 onRight가 세요)
    if (text === '와, 빠르다!' && onGame() && !over && !praise.next()) { note('coco-skip', text); return; }
    return cocoSay0.apply(this, arguments);
  };

  // ── 시작: "Ready? Go!" (Coco 인사 뒤) · 다시 하기
  let openT = 0;
  function opening(ms) {
    clearTimeout(openT);
    openT = setTimeout(() => {
      if (!onGame() || over || G.cards > 0) return;
      sayLine('ready', { act: 'hop', eyes: 'closed', keepCoco: true, maxWait: 2500 });
    }, ms);
  }
  document.getElementById('start').addEventListener('click', () => { preload(); if (!taught) startDemo(); else opening(2900); });
  document.getElementById('again').addEventListener('click', () => opening(900));

  // ── 내 차례인데 머뭇거리면 "Your turn!" (내 카드 더미를 바라보며) · 늘 지켜보기
  let turnSeen = -1, turnAt = 0, turnPrompts = 0, lastAct = 0;
  setInterval(() => {
    if (speaking) placeBubble();
    if (calling) placeCall();
    if (!onGame() || over || demo) return;
    if (holdN > 0 && now() - holdAt > 15000) { note('watchdog', holdN); holdN = 1; release('watchdog'); }   // 혹시 멈춘 채로 남지 않게
    if (turn !== turnSeen) { turnSeen = turn; turnAt = now(); turnPrompts = 0; }
    if (turn !== ME || speaking || queue.length || guiding || holdN > 0 || anaBusy()) return;
    if (cur && cur.p && !cur.done) return;                  // 여럿 카드가 떠 있으면 카드 대신 종을 쳐야 하니 기다림
    const wait = { guide: 4500, light: 7000, quiet: 11000 }[phase()];
    const since = Math.max(turnAt, lastAct, lineEnd);
    // 처음 두 번은 단계별 대기 뒤, 그다음부터는 15초마다 다시 (사용자 2026-11-22: "두 게임 음성도 반복" — Toy Catch처럼)
    if (now() - since > (turnPrompts < 2 ? wait : 15000)) {
      turnPrompts++;
      sayLine('yourTurn', { act: 'wiggle', gaze: 'me' });
    }
  }, 250);

  window.Tutor = { trace, session, get state() { return { phase: phase(), G: Object.assign({}, G), session: Object.assign({}, session), speaking: speaking && speaking.id,
    queue: queue.map(q => q.id), holdN, guiding: !!guiding, calling, anaBusy: anaBusy(), demo: !!demo, taught }; }, sayLine, stopLine, phase };
})();
