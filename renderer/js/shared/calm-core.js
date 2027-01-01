/* My Journal - breathing patterns, guided sessions and their pacing. No sound and no screens in here.
   The guided texts are written for My Journal; they are read out by the device's own voice. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CalmCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // steps: [what to do, seconds]
  const BREATHS = [
    { id: 'slow', emoji: '🍃', name: 'Slow down', note: 'In for 4, out for 6. Good any time.', steps: [['in', 4], ['out', 6]] },
    { id: 'box', emoji: '🟦', name: 'Box breathing', note: 'In, hold, out, hold, 4 each. Steadies you before something hard.', steps: [['in', 4], ['hold', 4], ['out', 4], ['hold', 4]] },
    { id: 'sleep', emoji: '🌙', name: '4-7-8', note: 'In for 4, hold for 7, out for 8. For winding down.', steps: [['in', 4], ['hold', 7], ['out', 8]] }
  ];
  const WORDS = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out' };

  const cycle = (b) => b.steps.reduce((a, s) => a + s[1], 0);
  // where in the breath t seconds is
  function breathAt(b, t) {
    const round = Math.floor(t / cycle(b));
    let x = t - round * cycle(b), i = 0;
    while (i < b.steps.length - 1 && x >= b.steps[i][1]) { x -= b.steps[i][1]; i++; }
    const [kind, secs] = b.steps[i];
    return { key: round + ':' + i, kind, secs, into: x, left: Math.max(1, Math.ceil(secs - x)), word: WORDS[kind] };
  }
  // whole breaths only, so a session never stops halfway through one
  const breathSeconds = (b, minutes) => Math.max(1, Math.round(minutes * 60 / cycle(b))) * cycle(b);

  // lines: [words, how long the silence after it is, compared with the others]
  const GUIDED = [
    { id: 'pause', emoji: '☕', name: 'A short pause', note: 'A breather in the middle of a busy day.', mins: [2, 3, 5], lines: [
      ['Let\'s stop for a moment. There is nothing to fix right now.', 1],
      ['Sit in a way that feels easy. Let your hands rest.', 1.5],
      ['If you like, close your eyes, or let them rest on one spot.', 1],
      ['Take a slow breath in. And let it go.', 2],
      ['Notice where you feel your breath the most. Maybe your nose, your chest or your belly.', 3],
      ['Stay there for a few breaths. You don\'t have to change them.', 4],
      ['When your mind wanders, that\'s fine. Just come back to the next breath.', 4],
      ['Let your shoulders drop a little.', 2],
      ['One more slow breath in. And out.', 1.5],
      ['Open your eyes when you\'re ready. Take this bit of quiet with you.', .5]] },
    { id: 'anxious', emoji: '🫶', name: 'When I\'m anxious', note: 'Comes back to what is around you, one sense at a time.', mins: [5, 10], lines: [
      ['Anxious feelings are uncomfortable, and they pass. Let\'s come back to right here.', 1.5],
      ['Put both feet on the floor. Feel the ground holding you up.', 2],
      ['Breathe in gently. And make the breath out a little longer.', 3],
      ['Look around, slowly. Find five things you can see. Name them in your mind.', 5],
      ['Now notice four things you can feel. Your clothes, the chair, the air on your skin.', 4.5],
      ['Listen for three sounds. Near ones, or far away.', 4],
      ['Find two things you can smell, or two smells you like.', 3],
      ['And notice one thing you can taste, or take a sip of water.', 2.5],
      ['Breathe in. And a long, slow breath out.', 3],
      ['If a worry comes up, you can say: I see you. You can wait a little.', 4],
      ['Rest one hand on your chest. Feel it rise and fall.', 4],
      ['You are here. This moment is one you can handle.', 2.5],
      ['Take one more slow breath, and carry on gently.', .5]] },
    { id: 'body', emoji: '🧍', name: 'Body scan', note: 'Moves slowly from your feet to your head and lets each part rest.', mins: [10, 15, 20], lines: [
      ['Lie down or sit back. Let yourself be held by whatever is under you.', 2],
      ['Take a slow breath in, and a long breath out.', 2],
      ['Bring your attention to your feet. Your toes, your soles, your heels.', 3],
      ['Notice what is there. Warm or cool, tense or easy. Nothing has to change.', 3],
      ['Move up to your ankles and your lower legs. Let them get heavy.', 3.5],
      ['Your knees. And your thighs. Let them sink down.', 3.5],
      ['Notice your hips, and the weight of your body resting here.', 3.5],
      ['Your belly. Let it be soft. Feel it move as you breathe.', 4],
      ['Your lower back. And slowly up along your spine.', 3.5],
      ['Your chest. Feel it open a little with each breath in.', 3.5],
      ['Your shoulders. Let them drop, away from your ears.', 3.5],
      ['Down your arms, past your elbows, to your wrists and your hands.', 3.5],
      ['Let each finger go loose.', 3],
      ['Your neck and your throat. Let them soften.', 3],
      ['Your jaw. Let your teeth come apart a little.', 3],
      ['Your cheeks, your eyes, your forehead. Smooth and easy.', 3.5],
      ['Now feel your whole body at once, breathing.', 5],
      ['If one place still feels tight, send the next breath there.', 4],
      ['Start to move your fingers and your toes.', 1.5],
      ['Open your eyes when you\'re ready. Thank you for taking this time.', .5]] },
    { id: 'drift', emoji: '🌙', name: 'Drift off to sleep', note: 'Slows down as it goes, and has no bell at the end.', mins: [10, 20], quietEnd: true, lines: [
      ['The day is done. Whatever is left can wait until tomorrow.', 2],
      ['Settle in. Let the pillow carry your head.', 2.5],
      ['Breathe in softly. And let a long breath out.', 3],
      ['With each breath out, get a little heavier.', 3.5],
      ['Let your forehead smooth out. Let your jaw go loose.', 3.5],
      ['Your shoulders sink. Your arms are heavy and warm.', 4],
      ['Your belly rises, and falls, all by itself.', 4],
      ['Your legs are heavy. Your feet are warm.', 4],
      ['Picture a quiet beach in the evening. The light is almost gone.', 4.5],
      ['A small wave rolls in. And slowly slides back out.', 5],
      ['Each wave takes one thought along with it.', 5],
      ['There is nowhere to go. Nothing to do.', 6],
      ['Another wave, in. And out.', 6],
      ['You are safe. You can let go now.', 7],
      ['Sleep well.', 3]] },
    { id: 'morning', emoji: '🌅', name: 'Start the day', note: 'Wakes you up gently and picks one thing that matters today.', mins: [3, 5], lines: [
      ['Good morning. Before the day begins, take this moment for yourself.', 1.5],
      ['Sit up tall, and let your shoulders relax.', 1.5],
      ['Take a full breath in. And let it all go.', 2],
      ['Notice how you feel this morning. Whatever it is, it\'s allowed.', 3],
      ['Think of one thing you are glad about. It can be very small.', 4],
      ['Now think of today. What is one thing that really matters?', 4],
      ['Picture yourself doing it, calmly, one step at a time.', 3.5],
      ['And how would you like to treat yourself today?', 3],
      ['Take one more deep breath in. And out.', 1.5],
      ['Have a good day.', .5]] },
    { id: 'kind', emoji: '💛', name: 'Be kind to myself', note: 'Warm wishes for yourself and for someone you love.', mins: [5, 10], lines: [
      ['Get comfortable. Let your face soften.', 2],
      ['Rest a hand on your heart, if that feels nice.', 2],
      ['Take a slow breath in. And out.', 2.5],
      ['Think of someone who is easy to love. A person, or a pet.', 3.5],
      ['Wish them well. May you be safe. May you be happy.', 3.5],
      ['Notice how that feels in your chest.', 3],
      ['Now turn the same warmth toward yourself.', 2.5],
      ['May I be safe.', 3],
      ['May I be kind to myself.', 3],
      ['May I have what I need today.', 3.5],
      ['If that feels strange, that\'s okay. Just keep breathing.', 3],
      ['Is there something you\'ve been hard on yourself about? Say what you would say to a good friend.', 5],
      ['And let those words be for you, too.', 4],
      ['Take one more slow breath. Keep a little of this warmth with you.', .5]] }
  ];

  // about how long the voice takes: it reads slowly
  const sayTime = (text) => 0.8 + String(text).split(/\s+/).length * 0.5;
  // Silence after line i, so that the session ends on time even if the voice is faster or slower than expected.
  function pauseAfter(lines, i, secondsLeft) {
    const rest = lines.slice(i + 1).reduce((a, l) => a + sayTime(l[0]), 0);
    const weight = lines.slice(i).reduce((a, l) => a + l[1], 0);
    return Math.max(1, (secondsLeft - rest) * lines[i][1] / weight);
  }

  // when the bell rings in the middle of a silent timer
  function bellTimes(seconds, every) {
    const out = [];
    if (every === 'half') out.push(seconds / 2);
    else if (every > 0) for (let t = every * 60; t < seconds - 30; t += every * 60) out.push(t);
    return out;
  }

  return { BREATHS, GUIDED, breathAt, breathSeconds, sayTime, pauseAfter, bellTimes };
});
