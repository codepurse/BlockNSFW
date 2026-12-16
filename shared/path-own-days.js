// shared/path-own-days.js
// The ten days of the path that are written only to women, or only to men
// (shared/written-for.js holds which). The other twenty are the same for
// everyone, in shared/path-days.js.
//
// As there, the free days (1 and 7) are whole here and the rest keep only
// their titles; extras/path-days.js, in store builds, adds their words with
// addOwn(). A day keeps its `one.kind` from the shared day it stands in for,
// so a line kept in the book or a day marked done still fits if the choice
// is changed halfway.
//
// No `story` prompts here: these pages aren't the author's own story.
//
// Draft words. Before a release, at least one woman reads every page written
// to women (RELEASE_CHECKLIST.md).
//
// Loaded as a classic <script> after shared/path-days.js, and as a CommonJS
// module in tests.

(function (root) {
  'use strict';

  var WOMEN = [
    {
      n: 1,
      title: 'You’re not the only woman here',
      body: [
        'If you’ve looked for help with this before, most of what you found was probably written to men. It can leave you feeling like the only woman with this problem. You aren’t.',
        'In one large US survey, about 3 in 100 women said they felt at least somewhat addicted to porn. That’s fewer than men, and it’s still millions of women. You don’t hear from them because this isn’t something people bring up.',
        'So this month is written to you. Thirty short pages, one a day, each with a single idea and one small thing to do. None of it asks you to be perfect, and none of it will act surprised that you’re here.',
        'It starts with the reason. Not the one you think you should have, the real one. A reason you can say in one line is a reason you can remember at one in the morning, and you’ll read it again on day thirty.'
      ],
      one: { kind: 'line', text: 'Write down why you’re here, in one honest line.', prompt: 'Why are you doing this?' }
    },
    {
      n: 7,
      title: 'Telling someone who may be surprised',
      body: [
        'Most of what you’ve read about this was written to men. So on top of hiding it, you may have carried a second secret: the feeling that you’re the only woman who does.',
        'You aren’t. Other women struggle with this too, and many say nothing because they’ve never heard another woman say it. That silence is what makes it feel rare.',
        'The person you tell may be surprised. Let them be. Surprise isn’t judgement, and it usually passes in a minute. You can even say that part first: “This might not be what you expect from me, but I want someone to know.”',
        'Choose someone who has kept something safe for you before. A friend, a sister, a counsellor, a doctor. Later, if you want, the same person can be your witness, holding the code that lets you change your settings without waiting. You don’t have to tell them today. Today, just choose who.'
      ],
      one: { kind: 'line', text: 'Choose one person you could tell. You don’t have to tell them yet. Just write who they are to you.', prompt: 'Who has kept something safe for you before?' }
    },
    { n: 12, title: 'The hour that was only yours' },
    { n: 15, title: 'Shame with your name on it' },
    { n: 17, title: 'Lonely in a full house' },
    { n: 18, title: 'The stress you carry quietly' },
    { n: 19, title: 'Numb is not the same as calm' },
    { n: 22, title: 'Trust, starting with your own' },
    { n: 23, title: 'Wanting is not the problem' },
    { n: 24, title: 'Finding women who get it' }
  ];

  var MEN = [
    {
      n: 1,
      title: 'You don’t have to handle it alone',
      body: [
        'You’ve probably tried to sort this out by yourself. Deleted things, made promises, told yourself that was the last time. It didn’t hold, and you may have decided that was down to you.',
        'It’s more likely down to the method. Handling it alone means the only person who knows is the one who gives in at midnight. That isn’t weakness. It’s a bad plan, and a very common one.',
        'So this month is written to you. Thirty short pages, one a day, each with a single idea and one small thing to do. No drill sergeant and no scoreboard. Some days will land and some won’t. Read them anyway.',
        'It starts with the reason. Not the one that sounds good, the real one. A reason you can say in one line is a reason you can remember at one in the morning, and you’ll read it again on day thirty.'
      ],
      one: { kind: 'line', text: 'Write down why you’re here, in one honest line.', prompt: 'Why are you doing this?' }
    },
    {
      n: 7,
      title: 'Saying it out loud, once',
      body: [
        'You may have friends who’d help you move house at midnight and who have never once heard you say you’re struggling. That’s common. A lot of men learn early to handle things quietly.',
        'Quiet is where this habit does best. It counts on you deciding, every time, that you’ll sort it out yourself by Monday.',
        'You don’t need a big talk. It can be easier side by side: in a car, on a walk, over a message. “I’ve been trying to quit porn and it’s harder than I thought. Can I text you when it’s bad?” That’s the whole speech.',
        'Choose someone who won’t turn it into a joke. A friend, a brother, your dad, a counsellor. Later, if you want, the same person can be your witness, holding the code that lets you change your settings without waiting. You don’t have to tell them today. Today, just choose who.'
      ],
      one: { kind: 'line', text: 'Choose one person you could tell. You don’t have to tell them yet. Just write who they are to you.', prompt: 'Who could you text on a bad night?' }
    },
    { n: 12, title: 'The only break you allowed yourself' },
    { n: 15, title: 'A slip is not a verdict on you' },
    { n: 17, title: 'Friends, but nobody who knows' },
    { n: 18, title: 'Stress with nowhere to go' },
    { n: 19, title: '“I’m fine” and other walls' },
    { n: 22, title: 'Trust, shown more than said' },
    { n: 23, title: 'Close, not just physical' },
    { n: 24, title: 'Men who’ll ask how you are' }
  ];

  var exported = { WOMEN: WOMEN, MEN: MEN };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root && root.PathDays && typeof root.PathDays.addOwn === 'function') {
    root.PathDays.addOwn('women', WOMEN);
    root.PathDays.addOwn('men', MEN);
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
