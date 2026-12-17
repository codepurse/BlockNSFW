// shared/library-reads.js
// The Library's words: twenty short reads in five topics, and six books,
// plus three reads written only to women and three only to men (OWN), shown
// as a topic of their own to someone who chose that (shared/written-for.js).
// library.js draws the page and keeps which reads are done; nothing here
// touches storage. Free for everyone, and it works offline.
//
// Each read: n, slug, topic, title, dek (the line under the title), body,
// story with storyAfter, mine, tryThis, links, further and sources.
//   n          its own number, for good: what someone has read is kept by it,
//              so a new read takes the next free one wherever it goes in
//              the list. The place shown on the page is counted there.
//   body       paragraphs: a string, or { lead, text } for one that opens
//              with a few words in bold.
//   story      the prompt for the author's own lines; storyAfter is how many
//              paragraphs come before them. Their lines go in `mine` once
//              written. Until then a development install shows the prompt
//              in brackets and a store build leaves it out, as on the path.
//              Fill them in before a release (RELEASE_CHECKLIST.md).
//   links      places in BlockNSFW the read sends you: { label, href }, or
//              { label, read: n } for another read.
//   further    the path days that go deeper: { day, title }. Days 8 to 30
//              come with Supporter, and the path says so when one is opened.
//
// Loaded as a classic <script> in pages and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var TOPICS = [
    { id: 'understanding', name: 'Understanding it', about: 'What’s happening, and why it’s hard.' },
    { id: 'moment', name: 'In the hard moment', about: 'For when it’s late, you’re alone, and it’s loud.' },
    { id: 'slip', name: 'After a slip', about: 'The morning after, and the days that follow.' },
    { id: 'people', name: 'Other people', about: 'Telling someone, and being told.' },
    { id: 'life', name: 'Your life', about: 'Where you are, and what you’re building.' }
  ];

  var GRUBBS = 'Grubbs, Perry, Wilt and Reid, “Pornography problems due to moral incongruence”, Archives of Sexual Behavior (2019).';
  var RISK_HOURS = { label: 'Set your risk hours', href: 'options.html#risk-group' };

  var READS = [
    // --- Understanding it ----------------------------------------------------
    {
      n: 1,
      slug: 'why-willpower-runs-out',
      topic: 'understanding',
      title: 'Why willpower runs out',
      dek: 'Willpower is real, but it’s the weakest tool you have. What’s around you matters more.',
      body: [
        'If you’ve tried to stop before, you’ve probably blamed yourself for not wanting it enough. You decided, you meant it, and a few nights later it happened anyway. It’s easy to conclude that something in you is broken.',
        'Here’s what that story leaves out. For years psychologists thought willpower worked like a fuel tank that runs low as the day goes on. That idea has been hard to repeat in careful studies, and many researchers now doubt it. Something else has held up much better: the people who seem to have the most self-control mostly don’t use more of it. They arrange their lives so they need it less. They simply meet fewer temptations.',
        'That isn’t a trick for people who are already strong. It’s the whole method. Every time you decide in the moment, late, tired and alone, you’re asking the weakest version of you to win an argument with the strongest habit you have. Anyone loses that argument some of the time.',
        'So spend your effort earlier, when you’re clear-headed. Move the phone. Block the sites where it starts. Decide now what you’ll do at 11 p.m., so the 11 p.m. version of you doesn’t have to. Each one is a small decision made on a good day that saves a hard one later.',
        'Willpower still matters. You’ll need it for the moments nothing else catches. It just works best as the last line, not the only one.'
      ],
      story: 'A time you relied on willpower alone, and what changed when you stopped.',
      storyAfter: 3,
      tryThis: 'Think of the last time it happened. Write down one thing that could have been different an hour before, not a minute before.',
      further: [{ day: 8, title: 'Make it harder, on purpose' }],
      sources: [
        'Hagger and colleagues, “A multilab preregistered replication of the ego-depletion effect”, Perspectives on Psychological Science (2016).',
        'Hofmann and colleagues, “Everyday temptations”, Journal of Personality and Social Psychology (2012).'
      ]
    },
    {
      n: 2,
      slug: 'is-it-an-addiction',
      topic: 'understanding',
      title: 'Is it an addiction?',
      dek: 'Doctors still argue about the word. You don’t need to settle it to want to change.',
      body: [
        'If you’ve searched this question, you’ve probably found two loud camps. One says porn rewires the brain the way a drug does. The other says “porn addiction” isn’t real and the trouble is mostly shame. Both claim more than anyone actually knows.',
        'Here’s the calmer version. The World Health Organization’s list of diagnoses, the ICD-11, includes compulsive sexual behaviour disorder: failing, again and again, to control strong sexual urges, and carrying on despite real harm, over months. It’s filed as an impulse-control problem rather than an addiction, and porn is one of the ways it shows up. The American Psychiatric Association’s manual, the DSM-5, doesn’t list it at all.',
        'Researchers disagree about the brain, too. Some studies find patterns that look like other compulsive habits. Others find that how distressed people feel tracks their beliefs about porn at least as closely as how much they watch. Both can be true, for different people.',
        { heading: 'What it means for you' },
        'The label matters less than the pattern. If you keep going back after deciding not to, if it eats hours you wanted for something else, if you feel worse afterwards every time, that is reason enough. You don’t need a diagnosis to set something down.',
        'And if it’s tangled up with low mood, anxiety, or something that happened to you, a counsellor or doctor can help with the whole of it, not only the habit. Asking for that doesn’t mean it’s worse than you thought. It means you’re taking yourself seriously.'
      ],
      story: 'When you first asked yourself this question, and what you decided the word mattered for.',
      storyAfter: 3,
      tryThis: 'Write down one thing it has cost you this month. Not what it says about you: what it cost.',
      further: [{ day: 2, title: 'It’s a loop, not a flaw' }],
      sources: [
        'World Health Organization, ICD-11, 6C72: Compulsive sexual behaviour disorder.',
        'American Psychiatric Association, DSM-5-TR (2022).',
        GRUBBS
      ]
    },
    {
      n: 3,
      slug: 'the-flat-weeks',
      topic: 'understanding',
      title: 'The flat weeks',
      dek: 'Some people feel low or numb for a while after stopping. What’s known, what isn’t, and why it passes.',
      body: [
        'A few weeks in, some people notice something they didn’t expect. Instead of feeling better, they feel flat: low energy, little interest in anything, sex included, and a quiet worry that something has gone wrong. Online, people call this the flatline.',
        'It’s worth being honest about what’s known. Very little research has looked at it directly. The word comes from forums, not from medicine, and the stories vary a lot. Some people never feel it, some feel it for days, a few for longer.',
        'What is well known is this: when you stop any habit you’ve used to manage your mood, the moods it was covering come back into view. If porn has been how you deal with stress, boredom or loneliness, those don’t leave when it does. For a while you meet them without the cushion, and that can feel like emptiness. Often it’s the start of feeling things properly again.',
        'A flat stretch isn’t a sign you’ve broken something, and it isn’t a reason to go back “to check”. It usually lifts as the rest of your life fills the space: sleep, daylight, moving your body, time with people.',
        'One thing to watch for. If the low mood is heavy, lasts more than a couple of weeks, or comes with thoughts of hurting yourself, that isn’t the flat weeks. Talk to a doctor soon. Depression is common, treatable, and has nothing to do with willpower. If you’re ever thinking of ending your life, contact a crisis line or emergency services now.'
      ],
      story: 'A flat stretch you went through, and what it was like when it lifted.',
      storyAfter: 3,
      tryThis: 'Plan one thing for the flat days that you’ll do anyway: a walk at the same time each day, or a call with someone.',
      further: [{ day: 19, title: 'What you’ve been numbing' }],
      sources: []
    },

    {
      n: 22,
      slug: 'how-long-does-it-take',
      topic: 'understanding',
      title: 'How long does it take?',
      dek: 'There’s no magic number of days. Here’s what’s known, and what to look at instead.',
      body: [
        'Sooner or later everyone asks. Is it twenty-one days? Thirty? Online you’ll often see ninety, as if something in you resets on the last one.',
        'There isn’t a number like that. Ninety is a round number that caught on in forums, and there’s no good evidence that anything special happens on that day. Twenty-one is older, and no better supported.',
        'What researchers have measured is how long a new habit takes to feel automatic. In one British study, people chose one small thing to eat, drink or do at the same point every day. For a typical person it took about two months. For some it was under three weeks, and for others the estimate ran past eight months. Missing a single day made no real difference.',
        'That study was about starting something, not stopping something, so don’t borrow its number either. What’s worth keeping is the shape of it. It varies a lot from person to person, it comes on gradually, and one missed day doesn’t undo it.',
        { heading: 'What to look at instead' },
        'Counting down to a finish line has a cost. If day ninety comes and you still get urges, you feel cheated. If you slip on day eighty, you feel robbed. So ask better questions. Are the urges further apart than they were? Do they pass sooner? When a bad night is coming, do you notice earlier? Those can change long before anything feels finished.',
        'The honest answer is: probably longer than you’d like. But you’re likely to notice it getting easier well before you could say it’s over.'
      ],
      story: 'When it started to feel easier for you, and what changed first.',
      storyAfter: 4,
      tryThis: 'Write down roughly how often the pull came this week. Do it again in a month, and compare the two.',
      links: [{ label: 'Starting again without starting over', read: 9 }],
      further: [{ day: 14, title: 'Two weeks in' }],
      sources: ['Lally, van Jaarsveld, Potts and Wardle, “How are habits formed: Modelling habit formation in the real world”, European Journal of Social Psychology (2010).']
    },

    // --- In the hard moment --------------------------------------------------
    {
      n: 4,
      slug: 'if-its-late',
      topic: 'moment',
      title: 'If it’s late and you’re reading this',
      dek: 'A read for right now. It takes two minutes, and that’s part of the point.',
      body: [
        'If you opened this because it’s late and the pull is loud: good. You did something other than the thing. That counts.',
        'Here is what’s true right now, even if it doesn’t feel true. This feeling is at or near its peak. It won’t keep climbing. Urges rise, crest and fall, and this one will too, probably sooner than you think.',
        'You don’t have to fight it or argue with it. You only have to not feed it for the next few minutes. So do three small things, in order. Put the phone face down, or better, in another room. Stand up and go to a different room; a different room is a different setting. Drink a glass of cold water, slowly.',
        'Then notice where you feel it in your body, and give it a number from one to ten. Breathe out longer than you breathe in, a few times. In ten minutes, check the number again.',
        'If you’re still awake and restless after that, it probably isn’t porn you need. It’s sleep, or someone to talk to, or just for the day to be over. All of those are allowed. Go to bed with the phone out of reach, and let tonight be a night you got through.',
        'Tomorrow, when you’re clear-headed, set your risk hours to cover this time of night, so the next late night meets a locked door instead of an open one.'
      ],
      story: 'Written to someone reading this late at night: what would you want them to hear?',
      storyAfter: 4,
      tryThis: 'Before you close this, put the phone on charge outside your room.',
      links: [RISK_HOURS],
      further: [{ day: 11, title: 'A plan for 11 p.m.' }],
      sources: []
    },
    {
      n: 5,
      slug: 'five-things-to-do-instead',
      topic: 'moment',
      title: 'Five things to do instead',
      dek: 'Not forever. Just enough to get you past the next ten minutes.',
      body: [
        'When the pull comes, “don’t” is a hard instruction to follow. It helps to have a “do” ready: something chosen in advance, so you don’t have to think. These five work for a lot of people. Pick two and keep them in mind.',
        { lead: 'Change your body’s state.', text: 'Splash cold water on your face, or hold something cold for a minute. It’s a technique therapists teach for strong emotions: a sudden chill gives your body something else to deal with, and it can take the edge off fast.' },
        { lead: 'Move hard for two minutes.', text: 'Push-ups, stairs, a fast walk round the block. It burns off restless energy, and it gets you out of the room where it usually happens.' },
        { lead: 'Get out of private.', text: 'Go somewhere you could be seen: the kitchen, the living room, a café, outside. Most slips happen alone, behind a closed door.' },
        { lead: 'Send one message.', text: 'It doesn’t have to be about the urge. “Hey, how’s your week going?” is enough. Being in touch with someone, even lightly, makes the loop quieter.' },
        { lead: 'Use your hands.', text: 'Wash the dishes, play an instrument, draw, fix something, play a game that needs both hands. It’s hard to scroll when your hands are busy.' },
        'None of these is a cure. They’re a bridge. The urge passes on its own; these give you somewhere to stand while it does.'
      ],
      story: 'The thing you did instead that worked best for you.',
      storyAfter: 6,
      tryThis: 'Choose your two now, and write them somewhere you’ll see them at night.',
      further: [{ day: 10, title: 'Bored is not an emergency' }, { day: 18, title: 'Other ways out of stress' }],
      sources: ['The cold-water technique is the “T” in the TIPP skills of dialectical behaviour therapy: Linehan, DBT Skills Training Manual, 2nd edition (2014).']
    },
    {
      n: 6,
      slug: 'the-empty-weekend',
      topic: 'moment',
      title: 'The empty weekend',
      dek: 'Long days with nothing planned are the hardest. Plan them the way you’d plan a trip.',
      body: [
        'Ask people when it’s hardest, and after late nights the next answer is often a free day. A Saturday with no plans, a holiday when everyone else is away, the week between jobs. Hours with no shape and nobody around.',
        'The trouble isn’t free time. It’s time with no edges. With nothing to start or finish, the day drifts, and drifting is when the phone comes out and stays out.',
        'So give the day a few edges. You don’t need a full schedule, just three anchors: one thing in the morning that gets you up and dressed, one in the afternoon that gets you out of the house, and one in the evening with another person, even on a call.',
        'Make at least one of them physical: a walk, a swim, the gym, cleaning something properly. Make one of them something you’d actually enjoy, not just something good for you. And decide where the phone lives while you’re home.',
        'If you know a long empty stretch is coming, a holiday or a weekend on your own, you can make protection stronger for it in advance: risk hours that cover more of the day, or a witness who knows it’s a hard week. Planning for a hard day isn’t admitting you’ll fail. It’s how people who don’t fail do it.'
      ],
      story: 'A weekend that went badly, or one that went well, and what made the difference.',
      storyAfter: 4,
      tryThis: 'Look at your next free day. Write down its three anchors now.',
      links: [RISK_HOURS],
      further: [{ day: 13, title: 'Sleep, food, moving' }],
      sources: []
    },

    {
      n: 23,
      slug: 'if-youve-already-started',
      topic: 'moment',
      title: 'If you’ve already started',
      dek: 'You can still stop, even now. Halfway is a better place to stop than the end.',
      body: [
        'Maybe there’s a tab open in another window. Maybe you’ve been scrolling for ten minutes and you know where it’s going. A thought tends to turn up right here: it’s too late now, so you may as well finish.',
        'It isn’t too late. That thought treats tonight as one thing that has already happened. It’s really a lot of small ones, and the next one hasn’t happened yet.',
        'So don’t decide about the whole night. Do these four things, in this order.',
        { lead: 'Close it.', text: 'All of it, not just the one tab. Don’t save anything for later, and don’t tidy up first. If that feels like too much, turn the screen off or face down. That counts.' },
        { lead: 'Stand up.', text: 'Do it before you feel ready. Your body can leave before your mind agrees.' },
        { lead: 'Go where there’s light, or people.', text: 'The kitchen, the hallway, outside. Leave the phone or the laptop behind.' },
        { lead: 'Give it ten minutes.', text: 'You’re wound up, and that takes a little while to settle. It’s uncomfortable. It isn’t dangerous, and it passes.' },
        'Afterwards you may feel two things at once: annoyed that you started, and a bit surprised that you stopped. Hold on to the second one. A night where you stopped halfway isn’t a failed night. You did the part that feels impossible from the inside, and now you know it isn’t.',
        'If it’s still loud, don’t leave it to willpower. Storm Mode, in BlockNSFW’s popup, puts every protection at its strongest for one, four or twelve hours, and it can’t be stopped early.'
      ],
      story: 'A time you stopped halfway, and what made it possible.',
      storyAfter: 7,
      tryThis: 'Close it now, before you read anything else here. Then stand up.',
      links: [{ label: 'Open Storm Mode', href: 'options.html#storm-group' }],
      further: [{ day: 16, title: 'The voice that bargains' }],
      sources: []
    },

    // --- After a slip --------------------------------------------------------
    {
      n: 7,
      slug: 'one-slip-is-not-the-story',
      topic: 'slip',
      title: 'One slip is not the story',
      dek: 'What to do the next morning, and the one thought to watch for.',
      body: [
        'It happened. Maybe last night, maybe an hour ago. You probably feel some mix of disappointment, shame and tiredness, and there’s a voice saying you’ve wasted everything.',
        'That voice has a name. Psychologists who study relapse call it the abstinence violation effect: after breaking a rule you set yourself, it’s easy to decide the rule is already broken, so it doesn’t matter what you do next. “I’ve already blown it” is how one slip becomes a lost weekend.',
        'That thought is the real danger, more than the slip. One slip is an event. A week of “might as well” is the old pattern coming back. The difference is mostly what you tell yourself this morning.',
        'So, this morning: eat something. Shower. Open a window. Get out of the room where it happened. Then, once, look at what led up to it, with curiosity instead of blame. What time was it? Where were you? Were you hungry, angry, lonely or tired? Where did it start?',
        'Write down one change that would have made it harder, and make it today. That’s all. You don’t need to punish yourself or make a dramatic new vow. Big vows made in shame tend to break fast. Small changes made calmly tend to hold.',
        'After a slip, in BlockNSFW, asks you those questions and keeps what you notice. It counts the slip as one day, never a reset, and over time your answers show where the hard moments come from.'
      ],
      story: 'The morning after a slip, and what helped you start again.',
      storyAfter: 3,
      tryThis: 'Before tonight, make the one change. Not three. One.',
      links: [{ label: 'Open After a slip', href: 'morning.html' }],
      further: [{ day: 21, title: 'If you slipped' }],
      sources: ['Marlatt and Gordon, Relapse Prevention (1985).']
    },
    {
      n: 8,
      slug: 'shame-keeps-the-loop-going',
      topic: 'slip',
      title: 'Shame keeps the loop going',
      dek: 'Why being harsh with yourself makes the next slip more likely, not less.',
      body: [
        'Many people believe the cure is to feel bad enough. If the shame is strong enough, surely it will stop them next time. It rarely does.',
        'Here’s the loop shame keeps running. You slip. You feel worthless, disgusting, broken. Those feelings hurt, so you want relief, and the quickest relief you know is the thing you just did. Or you hide: you pull away from people, stop answering messages, keep the secret tighter. Alone with a painful feeling is exactly where the habit is strongest.',
        'Psychologists separate two feelings that are easy to confuse. Guilt says, “I did a bad thing.” Shame says, “I am bad.” Guilt points at something you can change, and it tends to lead people to put things right. Shame points at who you are, which feels like it can’t change, and it tends to lead people to hide.',
        'So when you slip, aim for guilt, not shame. Name what happened plainly. Notice what led to it. Decide one thing to change. Then speak to yourself the way you’d speak to a friend who told you the same thing: honestly, and kindly. That isn’t letting yourself off. It’s keeping yourself in the fight.',
        'Being kind to yourself can feel soft, even like cheating. In studies it does the opposite: people who meet a failure with self-compassion are more motivated to improve, not less. The ones who keep trying are the ones who get there.'
      ],
      story: 'Something you used to tell yourself after a slip, and what you tell yourself now.',
      storyAfter: 3,
      tryThis: 'Write the sentence you said to yourself after your last slip. Then rewrite it the way a good friend would say it.',
      further: [{ day: 15, title: 'Shame and guilt are different' }],
      sources: [
        'Tangney and Dearing, Shame and Guilt (2002).',
        'Breines and Chen, “Self-compassion increases self-improvement motivation”, Personality and Social Psychology Bulletin (2012).'
      ]
    },
    {
      n: 9,
      slug: 'starting-again',
      topic: 'slip',
      title: 'Starting again without starting over',
      dek: 'The days you kept still count. How to pick the thread back up.',
      body: [
        'After a slip, the counter in your head goes back to zero. Day one, again. For a lot of people that’s the most discouraging part: weeks of effort, apparently wiped out by one night.',
        'But nothing was wiped out. The weeks happened. You learned which hours are hard, which sites are the door, what to do instead. You got through dozens of urges you would once have given in to. A slip doesn’t take any of that away. It adds one more thing to learn from.',
        'That’s why BlockNSFW counts days kept, not a streak. A streak is fragile: one bad night and it’s gone, which makes the next bad night feel pointless. A slip counts as one day, never a reset. Thirty days with one slip in the middle is still twenty-nine days of practice.',
        'So start again from where you are, not from the beginning. Keep the changes that were working. Look at the one that failed, and adjust it. If it keeps happening at the same time or in the same place, that isn’t a flaw in your character. It’s information.',
        'And if you’ve been away for a while, weeks or months, that’s all right too. Everything you learned the first time is still yours.'
      ],
      story: 'What it was like to start again, and what you knew the second time that you didn’t the first.',
      storyAfter: 3,
      tryThis: 'Write down three things you know now that you didn’t know on your first day.',
      links: [{ label: 'See your days kept', href: 'stats.html' }],
      further: [{ day: 26, title: 'Your good days' }],
      sources: []
    },

    {
      n: 24,
      slug: 'when-it-keeps-happening',
      topic: 'slip',
      title: 'When it keeps happening',
      dek: 'If it’s the fourth time this month, you don’t need more guilt. You need a different plan.',
      body: [
        'One slip is an event. But maybe this isn’t one. Maybe it’s most weekends, or every few days, and you’ve stopped believing yourself when you say “last time”.',
        'When slips repeat, it’s easy to decide you don’t care enough. Look at the plan before you look at yourself. Often it has the same gap in it every time, and you keep falling through the same gap.',
        { heading: 'Find the gap' },
        'Take your last three slips and put them side by side. Leave out how you felt about them. You only want the facts: what time, which device, which room, what the day had been like, how it started. If something shows up twice, that’s your gap. Fix that one thing, and fix it so it still holds when you’re tired: the device out of the room, the site blocked, a wait before anything can be switched off.',
        'Then turn it into an if and a then. “I’ll be stronger next time” gives you nothing to do. “If I’m still up at midnight, then the phone goes in the kitchen” does. Across many studies, people who plan this way follow through more often than people who only mean to.',
        { heading: 'When to bring someone in' },
        'If you’ve changed the plan a few times and it still keeps happening, or it’s costing you sleep, work, money or someone you love, ask for help now. It isn’t a last resort. In one small trial, men who had twelve sessions of a talking therapy were watching 93 percent less by the end. Men still on the waiting list were watching 21 percent less. It was only 28 people, so don’t lean on the exact figures, but it shows this can be worked on.',
        'You don’t need a speech. Write to a doctor or a counsellor: “I’m trying to stop watching porn and I can’t do it alone. Is that something you can help with?” If they can’t, ask who can. If you’ve been low for weeks, tell them that too. And if you’re ever thinking of ending your life, contact a crisis line or emergency services now.'
      ],
      story: 'A stretch when it kept happening, and what finally changed.',
      storyAfter: 2,
      tryThis: 'Write your last three slips on one line each: time, device, room. Circle whatever shows up twice.',
      links: [{ label: 'Open After a slip', href: 'morning.html' }],
      further: [{ day: 8, title: 'Make it harder, on purpose' }],
      sources: [
        'Gollwitzer and Sheeran, “Implementation intentions and goal achievement: A meta-analysis of effects and processes”, Advances in Experimental Social Psychology (2006).',
        'Crosby and Twohig, “Acceptance and commitment therapy for problematic internet pornography use: A randomized trial”, Behavior Therapy (2016).'
      ]
    },

    // --- Other people --------------------------------------------------------
    {
      n: 10,
      slug: 'telling-someone',
      topic: 'people',
      title: 'Telling someone you trust',
      dek: 'Who to pick, what to say first, and what to do if it goes badly.',
      body: [
        'Telling someone is one of the most helpful things you can do, and one of the hardest. It’s also less dramatic than it feels from the inside. You don’t have to confess everything. You need one person to know you’re working on something.',
        { lead: 'Who.', text: 'Someone who has been kind to you before, who can keep a confidence, and who won’t make it about themselves. A friend, a brother or sister, a parent, a mentor, a counsellor. A partner can be the right person too, but that’s a different conversation, and there’s a read for it.' },
        { lead: 'When.', text: 'Somewhere private, when neither of you is rushed. A walk works well; side by side is easier than face to face. A message is fine if saying it out loud feels impossible.' },
        { lead: 'What to say first.', text: 'Keep it short, and give them a job. “There’s something I’ve been struggling with, and I want someone to know. It’s porn. I’m trying to stop, and some nights are hard. Could I message you on those nights?” Then let them react. They may need a minute.' },
        'If it goes badly, if they laugh it off, lecture you or get upset, that tells you about them, not about you. It doesn’t mean telling someone was a mistake. It means try someone else, or a counsellor, who has heard this many times and won’t be shocked.',
        'Most of the time it goes better than you fear. Plenty of people, once told, say “me too”.'
      ],
      story: 'Telling someone for the first time, or what kept you from it.',
      storyAfter: 4,
      tryThis: 'Write the first two sentences you’d say. You don’t have to send them yet.',
      links: [{ label: 'The read on telling a partner', read: 11 }],
      further: [{ day: 7, title: 'One person who knows' }, { day: 24, title: 'Your people' }],
      sources: []
    },
    {
      n: 11,
      slug: 'if-your-partner-found-out',
      topic: 'people',
      title: 'If your partner found out',
      dek: 'The first conversations, and why honesty now matters more than a perfect record.',
      body: [
        'Maybe they saw something on a screen. Maybe you told them. Either way, you’re in one of the hardest conversations a couple can have, and how you handle the next few weeks matters more than what came before.',
        'Their reaction may be bigger than you expect: hurt, anger, questions about their body, about trust, about what else they don’t know. That can feel unfair if, to you, it’s a habit that has nothing to do with them. Try not to argue with how they feel. To many people, finding out feels like a betrayal, whatever the habit meant to you.',
        'Some things help. Tell the truth, including the uncomfortable parts, and tell it once rather than in pieces; each new piece found later hurts more than the whole told at the start. Don’t play it down (“everyone does it”), and don’t ask for forgiveness on a timetable. Say what you’re doing about it, specifically, and then do it.',
        'Let them decide how involved they want to be. Some partners want to hear how you’re doing each week; some don’t want details at all. Neither is wrong. Be careful about making them your monitor. Being someone’s only check is a heavy job, and it can turn a relationship into a guard post. Tools and other people can carry that part.',
        'Think about help from outside the two of you. A couples counsellor who has worked with this before can hold the hard conversations, so neither of you has to do it alone. And there’s a read here written for them, if you want to share it.'
      ],
      story: 'Telling a partner, or being found out, and what helped.',
      storyAfter: 3,
      tryThis: 'Ask your partner one question, and only listen to the answer: “What do you need from me right now?”',
      links: [{ label: 'The read written for your partner', read: 12 }],
      further: [{ day: 22, title: 'Trust, rebuilt slowly' }],
      sources: []
    },
    {
      n: 12,
      slug: 'for-partners',
      topic: 'people',
      title: 'For partners: it isn’t because of you',
      dek: 'A page to hand to someone you love, when you can’t find the words yourself.',
      body: [
        'If someone handed you this page, they’re trying to tell you something hard, and this is how they found to do it. You may feel hurt, angry, confused, or all three. All of that is allowed.',
        'The first thing many partners wonder is whether it’s about them: their looks, their body, something missing between them. It almost never is. Habits like this usually start long before a relationship, often in the teenage years, and they run on stress, loneliness, boredom and routine, not on what a partner is or isn’t.',
        'That doesn’t mean it hasn’t affected you. It has, and your feelings about it are real. It isn’t caused by you, but it does touch you, and you have a say in what happens next.',
        'Some things that help partners. You don’t have to be their police; checking phones and histories every night is exhausting and rarely works for long, and tools and other people can carry that. You’re allowed to ask questions and to get honest answers. You’re allowed to take time before deciding how you feel. And you’re allowed support of your own: a friend who knows, or a counsellor who is there only for you.',
        'Getting free of this is real and common. It often goes in fits and starts rather than a straight line. What matters most is honesty and steady effort over time, more than a perfect record.'
      ],
      story: 'What you’d want a partner to know.',
      storyAfter: 3,
      tryThis: 'If you want to talk, a good first question is: “What would help you, and what would help me?”',
      further: [],
      sources: []
    },

    {
      n: 25,
      slug: 'for-parents',
      topic: 'people',
      title: 'For parents: before you say anything',
      dek: 'You found something on your child’s screen. What to say first, and what to leave out.',
      body: [
        'Maybe you saw it in the history. Maybe a teacher rang, or another parent did. You may be shocked, angry, or worried that you missed something. If nobody is in danger, give yourself an hour before you say a word. How the first conversation goes often decides whether there’s a second one.',
        'It helps to know how common this is. In a US survey of 13 to 17 year olds, 73 percent had watched porn online, and the average age they first saw it was 12. More than half had come across it by accident. It doesn’t mean something is wrong with your child, or with you.',
        { lead: 'Start calm, and keep it short.', text: '“I saw something on the laptop. You’re not in trouble. Can we talk about it for five minutes?” In the car or on a walk is easier than across a table.' },
        { lead: 'Ask before you tell.', text: '“How did you come across it? Did any of it upset you, or confuse you?” Then wait. You’ll learn more from a quiet minute than from a long talk.' },
        { lead: 'Say what it is.', text: 'It’s made for adults, and it’s acted. It doesn’t show how people who care about each other behave, and it isn’t a guide to what anyone will expect of them.' },
        { lead: 'Leave out the disgust.', text: '“What’s wrong with you?” doesn’t stop it. It teaches them to hide it better, and then you’re the last person they’d come to with something worse.' },
        'Something worse does happen. If an adult has been talking to them about sex, or anyone has asked them for pictures or sent them some, tell them it isn’t their fault. Keep the messages, don’t pass any pictures on, and contact the police or a child protection helpline where you live.',
        'Blocking helps too, above all with the accidents. Set a PIN they don’t know, and tell them the block is there and why. A block they know about is a house rule. One they discover feels like spying. It only covers the browser it’s in, and it won’t cover a friend’s phone, so talking still has to do most of the work.'
      ],
      story: 'How the adults around you handled it when you were young, and what would have helped.',
      storyAfter: 2,
      tryThis: 'Write down your first sentence. Then take out anything that sounds like an accusation.',
      links: [{ label: 'The read written for teenagers', read: 13 }, { label: 'Set a PIN', href: 'options.html#section-security' }],
      further: [],
      sources: ['Common Sense Media, “Teens and Pornography” (2022).']
    },

    // --- Your life -----------------------------------------------------------
    {
      n: 13,
      slug: 'if-youre-a-teenager',
      topic: 'life',
      title: 'If you’re a teenager',
      dek: 'You’re not weird and you’re not in trouble. Here’s what actually helps.',
      body: [
        'If you’re reading this, you’re probably younger than most people who use BlockNSFW, and maybe you installed it yourself, without telling anyone. That takes more self-awareness than a lot of adults manage.',
        'First: being curious about sex is a normal part of growing up. Finding porn, often by accident and often young, is very common. Wanting to stop doesn’t mean something is wrong with you, and neither does finding it hard to stop. Porn is made to be hard to look away from.',
        'What helps at your age is mostly what helps anyone, with a few differences. Sleep matters more than you think, and a phone in the bedroom at night is where most of this happens. Stress from school, friends or home makes the pull louder, and so does boredom. And you don’t have to do it alone. A parent, an older brother or sister, a school counsellor, a coach or a doctor has almost certainly heard this before.',
        'One important thing. If anyone has asked you to send pictures or videos of yourself, or sent you ones you didn’t want, or if an adult is talking to you about sex online, that is not your fault, even if you replied. It’s exactly the kind of thing to tell an adult you trust, straight away. Many countries also have free, private helplines for young people that can help.',
        'Starting now, while the habit is younger, is a real advantage. Be patient with yourself, and keep going.'
      ],
      story: 'What you wish someone had told you when you were younger.',
      storyAfter: 3,
      tryThis: 'Think of one adult you’d trust with something hard. You don’t have to tell them anything yet. Just know who it is.',
      further: [{ day: 1, title: 'Why you’re here' }],
      sources: []
    },
    {
      n: 14,
      slug: 'if-faith-is-part-of-your-life',
      topic: 'life',
      title: 'If faith is part of your life',
      dek: 'When guilt and grace get tangled, and how to hold both.',
      body: [
        'For many people this struggle sits right next to their faith. That can be a strength: a reason to keep going, a community, a sense that you’re more than your worst nights. It can also make things heavier, when every slip feels like failing God and not only yourself.',
        'Researchers have noticed something here. People whose beliefs strongly disapprove of porn tend to feel more distressed about it, and are more likely to call it an addiction, even when they watch no more than others. That isn’t a reason to drop your values. It’s a reason to notice when the weight you carry is shame rather than conviction.',
        'Most faiths have words for starting again: confession, repentance, mercy, grace, return. They exist because every tradition knows that people fall and get up again. A slip doesn’t put you outside those words. It’s what they were made for.',
        'If you talk to a faith leader or someone in your community, choose someone who answers with care and practical help, not only with rules. If all you get is shame, that isn’t the whole of your faith, and it’s fine to look for someone else.',
        'Faith also works well alongside practical changes, not instead of them. Prayer and a phone that charges outside the bedroom aren’t in competition. For many people the practical side is how their faith gets to work.'
      ],
      story: 'Where you found grace, or where you found only shame.',
      storyAfter: 3,
      tryThis: 'Write down one line from your tradition about starting again, and keep it where you’ll see it.',
      further: [{ day: 15, title: 'Shame and guilt are different' }],
      sources: [GRUBBS]
    },
    {
      n: 15,
      slug: 'the-evenings-you-get-back',
      topic: 'life',
      title: 'The evenings you get back',
      dek: 'Filling the time with something you’ll be glad you did.',
      body: [
        'Add up the time it took: the searching, the scrolling, the watching, the hour afterwards feeling flat. For many people it’s several hours a week. When it stops, that time comes back, and it has to go somewhere.',
        'If nothing goes into it, the empty hours become the hard hours. So it’s worth deciding, on purpose, what you’d like them to be.',
        'Good choices have a few things in common. They’re active rather than passive: making, moving, learning, not more scrolling. They involve other people at least some of the time. And after a few weeks there’s something to show for them: a skill, a fitter body, a finished thing, a friendship that’s closer.',
        'It doesn’t have to be ambitious. Cook a real meal. Learn ten songs on a guitar. Walk the same route every evening and watch the seasons change. Join something that meets on a weeknight: a team, a class, a choir, a volunteer shift. Call someone you’ve lost touch with.',
        'This isn’t a reward for quitting, and it isn’t a distraction from it. It’s the point of it. People rarely stay away from something just because they stopped. They stay away because they built a life they’d rather be in.'
      ],
      story: 'What you did with the time you got back.',
      storyAfter: 4,
      tryThis: 'Choose one evening this week, and put one thing in it now, before the evening arrives.',
      further: [{ day: 20, title: 'What you want instead' }],
      sources: []
    },
    {
      n: 26,
      slug: 'if-your-work-is-on-a-screen',
      topic: 'life',
      title: 'If your work is on a screen',
      dek: 'When the thing you need for work or school is the same thing that pulls you in.',
      body: [
        '“Stay off the computer” is no use when the computer is your job, or your degree. You sit in front of the open door for hours a day, often alone, often bored, and you have to keep walking past it.',
        'So the aim isn’t less screen. It’s a screen that’s for one thing at a time.',
        { lead: 'Give work its own place.', text: 'Use a separate browser profile, or a separate account on the computer, with only what the work needs in it. No personal logins, no feeds, no old bookmarks. Add BlockNSFW there too, because each profile has its own extensions.' },
        { lead: 'Work where someone could walk past.', text: 'A library, a shared room, a desk that faces the door. If you live alone, open the curtains, or join an online study room with your camera on.' },
        { lead: 'Watch the gaps.', text: 'It often starts in one: a file is loading, a task is too hard or too dull, or you’ve just finished and don’t know what to do next. Decide now what a gap is for. Stand up, fill a glass, look out of the window.' },
        { lead: 'End the day on purpose.', text: 'Close the lid, and put the laptop in a bag or another room. A work day that never quite ends turns into an evening alone with a screen.' },
        'If it has happened on a work or school computer, you may be carrying a fear about that as well. You can’t change last month. From today, keep anything private off that machine, and if it belongs to someone else, ask whether you can add a blocker to it. Plenty of people use one just to concentrate.',
        'And if the work itself is making you miserable, notice that too. Hours of boredom or stress are a lot to sit through every day. A small change there may help more than another rule here.'
      ],
      story: 'What it was like to work on the same screen, and what you changed.',
      storyAfter: 2,
      tryThis: 'Make a separate browser profile for work or school today, and put only what you need in it.',
      links: [RISK_HOURS],
      further: [{ day: 10, title: 'Bored is not an emergency' }],
      sources: []
    }
  ];

  // Each note says plainly what the book is, including where experts
  // disagree with it. No links: the reader finds them where they like.
  var BOOKS = [
    { title: 'Dopamine Nation', by: 'Anna Lembke', year: 2021, tag: 'Science', note: 'A Stanford psychiatrist on pleasure, pain and why we overdo things. About every kind of compulsion, porn among them. Clear and kind.' },
    { title: 'Atomic Habits', by: 'James Clear', year: 2018, tag: 'Habits', note: 'Not about porn at all. The plainest guide there is to how habits form, and how to make the bad ones harder to do.' },
    { title: 'The Easy Peasy Way', by: 'Free online', year: null, tag: 'Free', note: 'A free method adapted from Allen Carr’s quit-smoking book, popular on Reddit. Confident rather than scientific; many people find it freeing.' },
    { title: 'Your Brain on Porn', by: 'Gary Wilson', year: 2014, tag: 'Disputed', note: 'The book behind much of the online “reboot” movement. Many researchers dispute its brain science, so read it as one side of an open argument.' },
    { title: 'Unwanted', by: 'Jay Stringer', year: 2018, tag: 'Faith', note: 'Built on a large survey, it asks what an unwanted habit is trying to tell you about the rest of your life. Written from a Christian view.' },
    { title: 'Wack', by: 'Noah Church', year: 2014, tag: 'A story', note: 'A young man’s own account of getting hooked and getting out. Short, honest, and easy to see yourself in.' }
  ];

  var WORDS_PER_MINUTE = 200;

  // The words someone actually reads: the line under the title, the body,
  // the author's lines once written, and the thing to try.
  // --- Written only to women, or only to men ---------------------------------
  //
  // Their `further` names the day as that person's path calls it
  // (shared/path-own-days.js). No `story`: these aren't the author's own.
  // Draft words. At least one woman reads the first three before a release
  // (RELEASE_CHECKLIST.md).

  var OWN_TOPICS = {
    women: { id: 'women', name: 'Written for women', about: 'For the one most advice forgets.' },
    men: { id: 'men', name: 'Written for men', about: 'For the one who usually handles it alone.' }
  };

  var SELF_REPORTED = 'Grubbs, Kraus and Perry, “Self-reported addiction to pornography in a nationally representative sample”, Journal of Behavioral Addictions (2019).';

  var OWN = [
    {
      n: 16,
      slug: 'if-youre-a-woman',
      topic: 'women',
      title: 'If you’re a woman',
      dek: 'You’re not the only one, even though most advice is written for men.',
      body: [
        'Look for help with this and you’ll mostly find men talking to men. If you’re a woman, you can read for an hour and not see yourself once. It’s easy to conclude that you’re the only one.',
        'You aren’t. In a US survey of about two thousand adults, around 3 in 100 women said they felt at least somewhat addicted to porn. For men it was around 11 in 100. So it’s less common among women, and still far from rare. Women have also been studied much less, so nobody has the full picture.',
        'What it looks like can be different, too. For some women it’s videos. For others it’s stories, audio or chats, and because those aren’t what people mean when they say porn, it can take years to admit that one of them has become a problem. What it’s called doesn’t matter. What matters is whether you keep going back after deciding not to, and how you feel when it’s over.',
        'Everything that helps men helps you: making it harder to reach, knowing your hard hours, having one person who knows. None of it was ever only for men. The one thing you may need more of is proof that you aren’t strange. This is some.',
        'If it’s tangled up with something that was done to you, please bring in someone trained: a counsellor, a doctor, or a helpline for survivors. You don’t have to sort that out by yourself, and it was never your fault.'
      ],
      tryThis: 'Write down what it actually is for you: videos, stories, audio, chats. Naming it is how you block the right thing.',
      further: [{ day: 1, title: 'You’re not the only woman here' }],
      sources: [
        SELF_REPORTED,
        'Bőthe and colleagues, “Problematic pornography use across countries, genders, and sexual orientations”, Addiction (2024).'
      ]
    },
    {
      n: 17,
      slug: 'the-double-standard',
      topic: 'women',
      title: 'The double standard',
      dek: 'Why shame can weigh more on women, and how to put some of it down.',
      body: [
        'When a man says he watches too much porn, people tend to nod. When a woman says it, there’s often a pause first. That pause is the double standard, and many women have learned to hear it coming.',
        'It comes in two versions, and they contradict each other. One says women don’t want sex much, so if you do, something is off. The other says a modern woman should be completely at ease with all of it, so if it’s hurting you, you must be uptight. Either way, you end up as the problem.',
        'Neither one is about you. Wanting things is ordinary. Not liking what a habit is doing to your life is ordinary too. You can hold both at once, and you don’t have to explain yourself to anyone.',
        'It matters because of what shame does. Shame makes people hide, hiding leaves them alone, and alone is where the habit grows. A rule that hands women more shame doesn’t protect anyone. It only makes this harder to stop.',
        { heading: 'Putting some of it down' },
        'You won’t argue yourself out of it in a day, but you can catch it. When the thought is “I don’t want to do this any more”, keep it, because it’s yours. When the thought is “what kind of woman does this”, somebody handed you that one. You’re allowed to hand it back.'
      ],
      tryThis: 'Next time you feel ashamed, ask: is this about what I did, or about what a woman is supposed to be? Keep only the first one.',
      further: [{ day: 15, title: 'Shame with your name on it' }, { day: 23, title: 'Wanting is not the problem' }],
      sources: []
    },
    {
      n: 18,
      slug: 'telling-a-partner-who-never-guessed',
      topic: 'women',
      title: 'Telling a partner who never guessed',
      dek: 'What to say first when it’s the last thing they expect.',
      body: [
        'If you’re a woman, there’s a good chance your partner has never wondered about this. That makes the talk harder in one way, because there’s no hint to lean on, and easier in another. You get to be the one who says it, before anyone finds anything.',
        'Pick a plain moment. Not in bed, not during an argument, not five minutes before someone has to leave. Side by side often works better than face to face: in the car, on a walk, doing the dishes.',
        'Say the surprising part first, then the size of it, then what you’re doing. “This might not be what you expect from me. I’ve been struggling with porn for a while. I’ve started doing something about it, and I didn’t want to keep hiding it from you.” You can stop there. You don’t owe anyone a list.',
        { lead: 'They might be hurt.', text: 'They may ask if they weren’t enough. Usually the honest answer is that it was never about them. Habits like this tend to run on stress, boredom and being alone, and many start long before the relationship did.' },
        { lead: 'They might not know what to do.', text: 'Some people make a joke when they’re surprised. You can say: “I know it’s unexpected. I need you to take it seriously.”' },
        'If you don’t feel safe with this person, or you think they’d use it against you, don’t tell them. Tell someone else first: a friend, a counsellor, a helpline. Telling is meant to make you less alone, not less safe.'
      ],
      tryThis: 'Write your first two sentences down. Then say them out loud once, to an empty room.',
      links: [{ label: 'Telling someone you trust', read: 10 }],
      further: [{ day: 7, title: 'Telling someone who may be surprised' }],
      sources: []
    },
    {
      n: 19,
      slug: 'if-youre-a-man',
      topic: 'men',
      title: 'If you’re a man',
      dek: 'Many men carry this quietly for years. You can stop doing that.',
      body: [
        'You may have heard one version of this: all men do it, it’s no big deal, stop worrying. And another: real men have discipline, so try harder. You may have swung between the two for years, sometimes in the same night.',
        'Neither one helps. The first tells you it isn’t a problem when you already know that, for you, it is. The second turns it into a test of whether you’re man enough, so every slip feels like a failed exam, and nobody wants to talk about a failed exam.',
        'In a US survey of about two thousand adults, around 11 in 100 men said they felt at least somewhat addicted to porn. Picture a room with thirty men in it. That’s three of them, and each one may think he’s the only one.',
        'What works isn’t tougher. It’s duller and kinder. Put something in the way before the hard hour. Get some sleep. Know the two or three situations where it usually starts. Tell one person. None of that needs you to be made of iron, and that’s why it keeps working on the nights you aren’t.',
        'If you’re low most days, or nothing feels good any more, tell a doctor. A lot of men leave that far too long. You don’t have to.'
      ],
      tryThis: 'Which line do you use on yourself most: “it’s no big deal” or “try harder”? Write down what you’d say to a younger brother instead.',
      further: [{ day: 1, title: 'You don’t have to handle it alone' }],
      sources: [SELF_REPORTED]
    },
    {
      n: 20,
      slug: 'when-you-cant-say-im-struggling',
      topic: 'men',
      title: 'When you can’t say “I’m struggling”',
      dek: 'Other ways to say it that still count.',
      body: [
        'Some sentences are hard to get out. “I’m struggling” can feel like stepping off a ledge, especially if nobody in your family ever said it. So you don’t, and from the outside you look fine.',
        'You’re not unusual. In one US survey, 41 in 100 women had got emotional support from a friend in the past week. For men it was 21 in 100. It’s hard to believe that men need it half as much.',
        'You don’t have to use the big sentence. Smaller ones open the same door.',
        { lead: '“Can I run something past you?”', text: 'It sounds like a work question, and it gets you ten minutes of someone’s attention.' },
        { lead: '“I’ve been in my own head lately.”', text: 'True, vague, and most people will ask what’s up.' },
        { lead: '“I’m trying to quit something. Can you check on me on Friday?”', text: 'You haven’t said what. They don’t need to know yet.' },
        { lead: '“Are you around tonight?”', text: 'Sometimes you don’t need to talk about it at all. You only need not to be alone with it.' },
        'Side by side is easier than face to face, and a message is easier than a call. Use whichever one you’ll actually do. The sentence doesn’t have to be good. It has to be sent.'
      ],
      tryThis: 'Pick one of the four and send it to someone today.',
      links: [{ label: 'Telling someone you trust', read: 10 }],
      further: [{ day: 17, title: 'Friends, but nobody who knows' }, { day: 19, title: '“I’m fine” and other walls' }],
      sources: ['Survey Center on American Life, “The State of American Friendship: Change, Challenges, and Loss” (2021).']
    },
    {
      n: 21,
      slug: 'being-close-again',
      topic: 'men',
      title: 'Being close again',
      dek: 'What can change with a partner when porn isn’t in the room.',
      body: [
        'If you have a partner, stopping changes more than what you do when you’re alone. It changes what happens between the two of you, and not always straight away, or in the order you’d expect.',
        'Some men find they want their partner more. Some find they want nothing at all for a while, and panic. Some notice they’d been somewhere else in their head for years. Very little of this has been studied well, so be wary of anyone who promises you a number of days.',
        'What tends to help is taking the pressure off. Agree that being close doesn’t have to lead to sex. A long hug, lying there talking, falling asleep with a hand on someone’s back. It can feel pointless at first. It’s how you learn to be there again.',
        'Say what’s going on, in plain words. “I’m not losing interest in you. I’m getting used to being present.” Your partner can’t see inside your head, and silence tends to get filled with the worst explanation.',
        'If there’s a physical problem that worries you, or one that lasts, see a doctor. It’s a routine conversation for them, and sometimes the cause is something else entirely, like blood pressure, medication or stress.',
        'If you’re single, this still counts. You’re learning to be close without a screen in between, and that’s worth knowing before you meet someone.'
      ],
      tryThis: 'Be close tonight for ten minutes with no plan for where it goes. If you’re single, call someone you miss.',
      links: [{ label: 'If your partner found out', read: 11 }],
      further: [{ day: 23, title: 'Close, not just physical' }],
      sources: []
    }
  ];

  function words(read) {
    var parts = [read.dek, read.tryThis].concat(read.mine || []);
    (read.body || []).forEach(function (p) {
      if (typeof p === 'string') parts.push(p);
      else if (p) parts.push(p.lead || '', p.text || '', p.heading || '');
    });
    return parts.join(' ').split(/\s+/).filter(Boolean).length;
  }

  function minutes(read) {
    return Math.max(1, Math.ceil(words(read) / WORDS_PER_MINUTE));
  }

  var ALL = READS.concat(OWN);

  // Any read by its address, whoever it's written to: a link to one always
  // opens, whatever is chosen.
  function bySlug(slug) {
    for (var i = 0; i < ALL.length; i++) if (ALL[i].slug === slug) return ALL[i];
    return null;
  }

  function byN(n) {
    for (var i = 0; i < ALL.length; i++) if (ALL[i].n === n) return ALL[i];
    return null;
  }

  // The topics and reads as one person sees them: theirs first, if they
  // chose who it writes to, then the twenty.
  function topicsFor(who) {
    return OWN_TOPICS[who] ? [OWN_TOPICS[who]].concat(TOPICS) : TOPICS;
  }

  function readsFor(who) {
    return OWN_TOPICS[who] ? OWN.filter(function (r) { return r.topic === who; }).concat(READS) : READS;
  }

  function topic(id) {
    if (OWN_TOPICS[id]) return OWN_TOPICS[id];
    for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return TOPICS[i];
    return null;
  }

  function inTopic(id) {
    return ALL.filter(function (r) { return r.topic === id; });
  }

  var exported = {
    TOPICS: TOPICS,
    READS: READS,
    BOOKS: BOOKS,
    OWN: OWN,
    ALL: ALL,
    topicsFor: topicsFor,
    readsFor: readsFor,
    words: words,
    minutes: minutes,
    bySlug: bySlug,
    byN: byN,
    topic: topic,
    inTopic: inTopic
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.LibraryReads = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
