// Ambient life in the Haven: residents greet an officer they know, chat with each other where
// the officer can overhear, and react to the weather and the moment (a stretch in the sun, a
// shiver in the rain, a yawn late at night). None of it needs the player; it just happens nearby.
import { sexed } from '../util.js';
import { TONE } from '../data.js';

import { passLine, chatLines } from '../speech/haven.js';
import { fresh } from '../speech/fresh.js';
const pick = fresh; // the line heard least recently (speech/fresh.js)
const toneOf = (r) => TONE[r?.spec?.personality] || 'shy';

// greeting an officer they've met, by tone and how they feel
const GREET = {
  warm: {
    shy: ['Oh! H-hi, officer...', 'Hello again... it\'s nice to see you.', 'Officer! ...Hi.'],
    bold: ['Hey, officer! Over here!', 'Look who it is!', 'Officer! Good to see you!', 'There\'s my favourite officer!'],
    gruff: ['...Officer. Good to see you.', 'Hey.', '...Oh. It\'s you. Hi.'],
  },
  ok: {
    shy: ['...Hello.', 'Oh... good day, officer.'],
    bold: ['Hi, officer.', 'Morning, officer!', 'Oh hey.'],
    gruff: ['...Officer.', 'Hm.'],
  },
};

// overheard conversations: [line A, reply B] (the speakers' names show in the subtitles)
const CHATS = [
  { lines: ['Did you try the stew today?', 'Twice. Don\'t tell the cook.'] },
  { lines: ['I still wake up thinking I\'m out there.', 'Me too. Then I hear the generators and remember.'] },
  { lines: ['Have you met the new arrivals?', 'One of them. Quiet type. Jumped every time a door closed.'] },
  { lines: ['That officer at the gate made me strip to my underwear.', 'Same! ...They were nice about it, though.'], mood: 'any' },
  { lines: ['Do you think they\'ll ever open the north road again?', 'Not in our lifetime. And I\'m fine with that.'] },
  { lines: ['I found a book in the library with someone\'s notes in the margins.', 'Ooh. Romantic, or creepy?', 'Recipes.'], },
  { lines: ['My feet still hurt from the walk here.', 'Mine stopped hurting last week. Give it time.'] },
  { lines: ['Do you ever miss it? Before?', '...Every day. But I don\'t miss being scared.'] },
  { lines: ['Someone keeps taking the good chair.', 'It\'s me. I\'m the someone.'] },
  { lines: ['The officer was asking about you.', 'Me? What did they say?', 'Nothing bad! ...Probably.'] },
  { lines: ['I\'m going to plant tomatoes when spring comes.', 'You said that last spring.', 'And this time I mean it.'] },
  { lines: ['Is it true they found a smuggler last week?', 'That\'s what I heard. Hid it in their boot, apparently.'] },
  { lines: ['Did you hear that noise last night?', 'The pipes. It\'s always the pipes.'] },
  { lines: ['I haven\'t laughed like that in years.', 'You snorted.', 'I did NOT snort.'] },
  { lines: ['They gave me new shoes at the tailor\'s.', 'They look good! Very... sturdy.'] },
  { lines: ['I keep counting the people here. Like they might vanish.', '...I do that too.'] },
  { lines: ['You look tired.', 'Couldn\'t sleep. Too quiet. Isn\'t that funny?'] },
  { lines: ['Want to play cards later?', 'Only if you stop cheating.', 'I never cheat. I just win.'] },
  // the weather and the time of day
  { lines: ['Another wet one.', 'At least it\'s clean rain in here.'], weather: ['rain', 'storm'] },
  { lines: ['Snow! Real snow!', 'You\'re going to catch a cold standing in it like that.'], weather: ['snow'] },
  { lines: ['Feel that sun.', 'Mm. I could stay right here all day.'], weather: ['clear'] },
  { lines: ['Foggy today.', 'Makes the walls feel farther away. I like it.'], weather: ['fog'] },
  { lines: ['Can\'t believe it\'s this late already.', 'Days go by so fast when nothing\'s trying to kill you.'], time: ['evening', 'night'] },
  { lines: ['Morning. Sleep well?', 'Like a stone. First time in months.'], time: ['morning'] },
  // places
  { lines: ['Shh! This is a library.', 'I was whispering!', 'You were whispering LOUDLY.'], place: ['library'] },
  { lines: ['Pass me that wrench?', 'This one? ...Or the other one?', 'The one I\'m pointing at.'], place: ['workshop'] },
  { lines: ['The water\'s so still today.', 'Throw a stone. I dare you.'], place: ['reservoir'] },
  { lines: ['Seconds?', 'Thirds, if they\'ll let me.'], place: ['canteen'] },
  { lines: ['The soup\'s different today.', 'They found onions. Real onions.'], place: ['canteen'] },
  { lines: ['Look how tall the beans got!', 'You talk to them, don\'t you.', '...Maybe.'], place: ['gardens'] },
  { lines: ['You can see for miles from up here.', 'Miles of nothing. I prefer the view this side.'], place: ['rampart'] },
  { lines: ['Scoot over, you\'re hogging the warm spot.', 'Finders keepers.'], place: ['bathhouse'] },
  { lines: ['How are you feeling?', 'Better. The fever broke last night.'], place: ['clinic'] },
  { lines: ['Did you see the fountain froze?', 'Someone tried skating on it. Didn\'t end well.'], place: ['square'], weather: ['snow'] },
  { lines: ['Hold onto your hat!', 'Too late. It\'s halfway to the wasteland.'], weather: ['wind'] },
  { lines: ['Was that thunder?', 'Stay inside a bit. It\'ll pass.'], weather: ['storm'] },
];

// the idle body language of a resident left to themselves
function fidget(h, ch) {
  const an = ch.animator, w = h.weather, P = h.place;
  const out = !P?.indoor && !ch.havenSpot?.shelter;
  const night = h.time === 'night';
  if (out && ['rain', 'storm'].includes(w)) return Math.random() < 0.5 ? 'rubArm' : 'touchFace';
  if (out && w === 'snow') { an.shiver = Math.max(an.shiver || 0, 0.3); return Math.random() < 0.5 ? 'rubArm' : 'tremble'; }
  if (night && Math.random() < 0.5) return Math.random() < 0.5 ? 'sigh' : 'stretch';
  if (out && w === 'clear' && Math.random() < 0.4) return 'stretch';
  if (P?.id === 'library') return pick(['tapChin', 'scratchHead', 'lookDown']);
  return pick(['lookAround', 'checkNails', 'smoothHair', 'stretch', 'sigh', 'glance', 'scratchHead', 'rubNeck']);
}

export class HavenLife {
  constructor(haven) {
    this.h = haven;
    this.chatT = 10 + Math.random() * 10;
    this.fidgetT = 4;
    this.quirkT = 12 + Math.random() * 12;
    this.greetT = 0;
    this.chatting = false;
  }
  get g() { return this.h.game; }
  free(ch) { return ch && ch.resident && ch !== this.h.companion && !ch.lying && !this.g.moments.busy(ch) && ch.face.time >= ch.face.talkUntil && !ch._chat; }

  tick(dt) {
    const h = this.h;
    if (!h.active || h.busy || this.g.paused || h.ui.modalOpen || this.g.moments.any) return;
    const P = h.player.pos;
    this.greetT -= dt;
    // a resident who knows the officer says hello as they come near (once per visit)
    if (this.greetT <= 0) for (const ch of h.chars) {
      if (ch._greeted || !this.free(ch)) continue;
      const r = ch.resident;
      if (!r.met) continue;
      const d = P.distanceTo(ch.root.position);
      if (d > 4.2 || d < 1.2) continue;
      ch._greeted = true;
      // most people just let you pass; those who greet you do so once a day at most
      const day = h.dayKey ?? 0;
      // someone who has hugged (or kissed) the officer before comes over and does it again
      const fond = r.spec?.fond;
      if (fond?.hug && r.greetedDay !== day && !ch.seated && !ch.lying && (r.favor ?? 0) > -20 && Math.random() < 0.85) {
        r.greetedDay = day;
        this.g.moments.joy(ch, 'greet', { strength: 1 });
        this.greetT = 25 + Math.random() * 20;
        break;
      }
      if (r.greetedDay === day || Math.random() > ((r.affection || 0) >= 8 ? 0.35 : 0.18)) continue;
      r.greetedDay = day;
      const warm = (r.affection || 0) >= 3 && (r.favor ?? 0) > -20;
      if (!warm && Math.random() < 0.5) { ch.animator.play('nod'); this.greetT = 20 + Math.random() * 25; break; }
      ch.lookAt(this.g.engine.camera);
      ch.animator.play(warm ? 'wave' : 'nod');
      if (warm) ch.face.flash('happy', 0.7, 2);
      this.g.say(ch, h.speechCtx ? passLine(r, h.speechCtx(), warm) : sexed(pick(GREET[warm ? 'warm' : 'ok'][toneOf(r)]), r.spec.sex));
      this.greetT = 30 + Math.random() * 40;
      break;
    }
    // two residents passing the time together, close enough to overhear
    this.chatT -= dt;
    if (this.chatT <= 0 && !this.chatting) {
      this.chatT = 22 + Math.random() * 22;
      const pair = this.findPair(P);
      if (pair) this.chat(pair[0], pair[1]);
    }
    // a quirk of their personality, near enough for the officer to see (a couple a day each, at most)
    this.quirkT -= dt;
    if (this.quirkT <= 0) {
      this.quirkT = 25 + Math.random() * 25;
      const day = h.dayKey ?? 0;
      const near = h.chars.filter((c) => this.free(c) && !c.animator.walking && P.distanceTo(c.root.position) < 4.5 && (c.resident.quirkDay?.d !== day || c.resident.quirkDay.n < 2));
      const ch = near.length ? pick(near) : null;
      if (ch && this.g.moments.quirkCheck(ch, 'haven')) {
        const r = ch.resident;
        r.quirkDay = r.quirkDay?.d === day ? { d: day, n: r.quirkDay.n + 1 } : { d: day, n: 1 };
        this.g.moments.quirk(ch, 'haven');
        return;
      }
    }
    // someone shifts, stretches, shivers
    this.fidgetT -= dt;
    if (this.fidgetT <= 0) {
      this.fidgetT = 5 + Math.random() * 9;
      const near = h.chars.filter((c) => this.free(c) && P.distanceTo(c.root.position) < 14);
      const ch = near.length ? pick(near) : null;
      if (ch && !ch.animator.walking) { const g = fidget(h, ch); if (g) ch.animator.play(g); }
    }
  }

  findPair(P) {
    const cs = this.h.chars.filter((c) => this.free(c) && P.distanceTo(c.root.position) < 10);
    const pairs = [];
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const d = cs[i].root.position.distanceTo(cs[j].root.position);
      if (d < 3.4) pairs.push([cs[i], cs[j]]);
    }
    return pairs.length ? pick(pairs) : null;
  }

  async chat(a, b) {
    const h = this.h, g = this.g;
    const ctx = { weather: h.weather, time: h.time, place: h.place?.id };
    const fits = CHATS.filter((c) => (!c.weather || c.weather.includes(ctx.weather)) && (!c.time || c.time.includes(ctx.time)) && (!c.place || c.place.includes(ctx.place)));
    const situ = fits.filter((c) => c.weather || c.time || c.place);
    const c0 = situ.length && Math.random() < 0.6 ? pick(situ) : pick(fits);
    // mostly a conversation built from their lives (speech/haven.js); now and then an old favourite
    let built = null;
    if (h.speechCtx && Math.random() < 0.8) { try { built = chatLines(a, b, h.speechCtx()); } catch (e) { console.warn('chat', e); } }
    const c = built?.length ? { built } : c0;
    if (!c) return;
    this.chatting = true;
    a._chat = b._chat = true;
    const face = (x, y) => { if (!x.seated) x.turnTarget = Math.atan2(y.root.position.x - x.root.position.x, y.root.position.z - x.root.position.z); const head = y.bone('head'); x.lookAt(head); x.animator.lookTarget = head; };
    face(a, b); face(b, a);
    try {
      let who = a, other = b;
      const seq = c.built || c.lines.map((l, i) => [i % 2 ? b : a, l]);
      for (const [spk, line] of seq) {
        if (spk !== who) [who, other] = [other, who];
        if (!h.active || !who.root.parent || g.moments.any || h.busy) break;
        who.animator.play(line.length > 30 ? (Math.random() < 0.5 ? 'explain' : 'explainL') : pick(['nod', 'shrug', 'glance']));
        if (/!|\?$/.test(line) && Math.random() < 0.4) who.face.flash(/\?$/.test(line) ? 'surprised' : 'happy', 0.5, 1.5);
        const dur = g.say(who, sexed(line, who.resident?.spec?.sex)) || 2;
        await new Promise((res) => setTimeout(res, (dur + 0.45) * 1000));
        if (Math.random() < 0.35) other.animator.play(pick(['nod', 'giggle', 'eyeRoll', 'sigh']));
      }
      // a shared laugh sometimes
      if (Math.random() < 0.4) { a.animator.play('giggle'); b.animator.play('giggle'); a.face.flash('happy', 0.6, 2); b.face.flash('happy', 0.6, 2); }
    } finally {
      a._chat = b._chat = false;
      this.chatting = false;
      for (const x of [a, b]) if (!x.seated && x.homeYaw != null) x.turnTarget = x.homeYaw;
    }
  }
}
