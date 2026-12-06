/* THE CHECK-IN DATABASE

   Every answer a player can give when the coach checks in, indexed by the
   state she is in: her mood, a reason she is unhappy, her situation, how she
   is developing, and her hidden personality. checkin.js decides which states
   apply to her this week and picks one; this file only holds the words.

   Each state has:
     group   which family it belongs to (mood, reason, attitude, situation,
             development, streak, temperament, ethic, drive, compete,
             variety, friend, potential, insight, gem)
     when    when checkin.js offers it
     reveals what a manager can learn from hearing it
     manage  what that suggests the manager might do (for designers and
             testers: the game never says this out loud; see
             docs/HELP_MAINTENANCE.md, "what the help may and may not say")
     lines   what she says

   The rules from checkin.js apply to every line here: keep them light, kind
   and suitable for a twelve-year-old's game, and never name the trait. A line
   is a hint, not a statement.

   Placeholders: {n} her full name, {first} her first name, {pos} the bib she
   last played, {pref} the bib she thinks of as hers, {mate} her best friend in
   the squad (friend states only), {gem} a bib that secretly suits her (gem
   state only), {age} her age (birthday only). Last Saturday's match fills
   {opp} {us} {them} {goals} {intercepts} {q} {from} {to} {count} (event and
   milestone states only; see the EVENTS section).

   Her reactions when the coach answers are in REPLY_DB, at the end.

   AGES. The game follows a squad from under-13s to seniors. A plain string
   suits anyone. K('…') is only said by a girl under 18 (school, parents,
   bedtimes); A('…') only by a grown-up (work, flatmates, a mortgage). Lines
   with no tag must read naturally at 12 and at 30.

   ORDER MATTERS. A line is remembered as said by its state and its position
   in the list (`mood:happy:3`), in saves. Add new lines at the END of a list;
   never reorder, insert or delete, or old saves will think a different line
   was the one she said. To retire a line, replace its text in place. */

const K = (t) => ({ t, age: 'kid' });
const A = (t) => ({ t, age: 'adult' });

export const CHECKIN_DB = {

  /* ================================================================ MOOD
     The everyday answers. Her mood sets the tone; with nothing else going on,
     this is what she talks about. */
  'mood:happy': {
    group: 'mood', when: 'Mood 65 or more.',
    reveals: 'She is happy at the club.',
    manage: 'Nothing to fix. A happy girl trains harder: keep doing what you are doing with her.',
    lines: [
      '{n} is super excited because her K-pop idol liked her comment. She has screenshotted it eleven times.',
      K('{n} is buzzing because the school canteen has brought the cookies back.'),
      '{n} has named her new trainers. They are called Gerald, and they are fast.',
      '{n} is delighted. Her nan has learned to send voice notes, and they are all forty seconds of wind.',
      '{n} says this is the best week of her life, and it is only Tuesday.',
      '{n} beat her dad at Mario Kart. He says he let her win. He did not let her win.',
      K('{n} is in a great mood. Her science teacher called her experiment "ambitious", which she has decided is a compliment.'),
      '{n} has been practising a goal celebration. It involves a cartwheel. She would like to know if that is allowed.',
      '{n} is thrilled because her dog has learned to high-five. Mostly it just slaps people.',
      '{n} reports that her hair did exactly what she wanted today, which has never happened before.',
      '{n} is grinning and will not say why. It is probably a boy band.',
      '{n} says the vibes are immaculate.',
      '{n} has been asked to be a bridesmaid and has already chosen the dance for the reception.',
      K('{n} got a merit for her poem about a sock. She will read it to you if you like. You have been warned.'),
      // added
      '{n} found a two-pound coin in her coat pocket and is treating it as a sign from the universe.',
      '{n} has learned to whistle with two fingers and would like to demonstrate. Repeatedly.',
      '{n} says she had chips for tea and the chips were perfect. Every single one.',
      '{n} is skipping. Not on purpose. It just keeps happening.',
      '{n} has finally finished the jigsaw on her dining table. It is a picture of more jigsaws.',
      '{n} says she has a good feeling about this week, and an even better one about the biscuit tin.',
      '{n} is humming the club song. The club does not have a song. She is working on it.',
      '{n} has invented a handshake for the whole team. It has fourteen steps and a spin.',
      '{n} got the front seat on the bus and is still glowing about it.',
      '{n} says her cat sat on her lap for a whole hour, which in cat terms is a marriage proposal.',
      '{n} has a new water bottle that tells her when to drink. She is the most hydrated she has ever been.',
      '{n} wants you to know that she smashed her personal best at keepy-uppy. With a netball. Which is not what netballs are for.',
      '{n} says training is the best bit of her week, and she has had a pretty good week.',
      '{n} is laughing at a joke she heard on Tuesday. She will not tell it. It is "a you-had-to-be-there".',
      '{n} has been practising her autograph, just in case.',
      '{n} is in such a good mood she offered to carry the bag of balls. Both bags.',
      '{n} has made a playlist for the warm-up. It is mostly songs about winning, and one about a goat.',
      '{n} says the sun came out on her walk here, just for her.',
      '{n} has got her favourite bib, her favourite socks and her favourite hairband on, all at once. It may never happen again.',
      '{n} has baked flapjacks for the squad. They are mainly golden syrup, held together by hope.',
      '{n} is beaming. She says she just likes it here.',
      K('{n} got full marks in her spelling test, including "necessary", which she has been after for years.'),
      K('{n} has been allowed to stay up late on Friday and is planning it like a military operation.'),
      K('{n} has been made a prefect and is taking the badge very seriously. She has polished it.'),
      K('{n} has persuaded her mum to let her get a goldfish. She has already ordered the castle.'),
      A('{n} got a parking space right outside, which she says is the best thing that has happened to her this year.'),
      A('{n} has had a pay rise and is celebrating with a new pair of netball socks. The fancy ones. With grips.'),
      A('{n} says her flatmate finally cleaned the oven, and life is good.'),
      A('{n} has been on holiday and is still very relaxed. Dangerously relaxed. She may need waking up for the warm-up.'),
      A('{n} says Monday at work was so quiet she reorganised the stationery cupboard by colour, and it was glorious.'),
    ],
  },
  'mood:settled': {
    group: 'mood', when: 'Mood 45 to 64.',
    reveals: 'She is content, not thrilled.',
    manage: 'Fine as she is, but nothing is lifting her either. Court time, her own bib or a win would.',
    lines: [
      '{n} is worried about where gravitons come from and what holds the universe together.',
      '{n} thinks her younger brother is really annoying, but she supposes she would miss him. Probably.',
      '{n} has strong opinions about which biscuit is best and would like to share all of them.',
      '{n} is fine. She says "fine" like someone who has been asked a lot today.',
      '{n} is mostly thinking about whether a hot dog is a sandwich.',
      K('{n} is quietly confident about her French test, and not at all confident about her French.'),
      '{n} is worried that Pogi’s dominance will make the Tour de France boring.',
      '{n} wonders whether netball bibs come in a less itchy fabric.',
      '{n} says she’s alright, ta, and asks if there’s any orange squash.',
      '{n} is deciding whether to get a fringe. The squad is split down the middle.',
      '{n} has been watching videos of people tidying their rooms instead of tidying her room.',
      '{n} is fine, although her phone is on 3% and that is a lot to deal with.',
      '{n} wants to know who decided a netball court should be this exact size, and whether they are still available for questions.',
      '{n} is thinking about getting a hamster. Or a lizard. Or a hamster that looks like a lizard.',
      // added
      '{n} wonders whether fish get thirsty.',
      '{n} has been thinking about whether there is a word for the smell of a sports hall. She thinks there should be.',
      '{n} says she’s good. Not great, not bad. Good. Like a digestive biscuit.',
      '{n} would like to know why it is called a bib when nobody is eating.',
      '{n} has started a podcast in her head. It has one listener.',
      '{n} is fine, and would like to know what everyone else is having for tea.',
      '{n} has been trying to work out how many netballs would fit in the sports hall. She has got to "loads".',
      '{n} says it’s been a normal week, apart from a pigeon. She does not elaborate on the pigeon.',
      '{n} is wondering whether clouds are heavy.',
      '{n} has been learning a card trick. It works about a third of the time, which she says is "still magic".',
      '{n} says she is "chilling", in the tone of someone who is mostly thinking about crisps.',
      '{n} would like to know if the club has ever considered a mascot. She has some drawings.',
      '{n} is quietly getting on with it.',
      '{n} has been thinking about whether a giraffe would be any good at netball. She thinks great at GK, terrible at footwork.',
      '{n} has lost one glove. She has kept the other one in case it comes back.',
      '{n} says the week has been "medium".',
      '{n} has been trying to teach her dog to fetch. The dog has been trying to teach her to throw it again.',
      '{n} is alright, she says, but the vending machine has stopped doing the good crisps.',
      '{n} has started reading a very long book. She is on page nine. It has a map.',
      '{n} wonders if the moon is the same moon everywhere, or whether other countries get their own.',
      '{n} has had her ears pierced and keeps touching them to check they are still there.',
      '{n} says she is fine, and then asks what the plan is for Saturday, which is a good sign.',
      K('{n} has a book report due and has chosen the shortest book in the library. It is about a mole.'),
      K('{n} has been put next to the boy who hums in maths. She is coping. Just.'),
      K('{n} has been trying to convince her parents that she needs a phone upgrade, for netball reasons.'),
      K('{n} says school is fine, lunch is fine and everything is fine, apart from PE, where they are doing rounders.'),
      A('{n} has been to IKEA and has come back with a lamp, two plants and no idea how it happened.'),
      A('{n} says work is fine. Her boss has discovered GIFs, which is a worry.'),
      A('{n} has started a sourdough starter and has named it. It is called Doughnald.'),
      A('{n} is mostly thinking about whether to repaint her kitchen. It is currently "accidental beige".'),
    ],
  },
  'mood:low': {
    group: 'mood', when: 'Mood 30 to 44.',
    reveals: 'She is unsettled and drifting.',
    manage: 'Something is wrong. Look at her court time, her bib and whether she is improving before she drifts further.',
    lines: [
      '{n} is sad because her hamster died. His name was Captain Nibbles and he was a good boy.',
      '{n} is a bit flat. She says everyone else seems to know what they’re doing except her.',
      '{n} shrugs and says netball is "fine". The shrug did most of the talking.',
      '{n} is grumpy because it rained on the way here and her shoes are still squelching.',
      '{n} says she’s tired. Of what, she would not say.',
      K('{n} has been listening to the same sad song on repeat. Her mum has asked her to stop.'),
      '{n} asks, not quite as a joke, whether badminton is any good.',
      '{n} says it’s been "a week". Just "a week".',
      '{n} is staring at the ball like it owes her money.',
      '{n} has decided that Mondays are a personal attack.',
      '{n} says nobody understands her, including, to be fair, herself.',
      // added
      '{n} says she is fine, but she is wearing her hood up indoors, which is never fine.',
      '{n} sighs before she answers. It is a long sigh. It has chapters.',
      '{n} says she can’t really be bothered today, and then looks a bit sorry she said it.',
      '{n} has drawn a small raincloud on the back of her hand.',
      '{n} wonders out loud whether anyone would notice if she wasn’t here.',
      '{n} says she used to love Saturdays.',
      '{n} has been doodling in the margins of everything. The doodles are of sad potatoes.',
      '{n} is quiet today. Quieter than usual. Her friends have noticed.',
      '{n} says she’s "just not feeling it", and is not sure what "it" is.',
      '{n} has started arriving exactly on time instead of early.',
      '{n} has forgotten her water bottle, her hairband and, she suspects, her enthusiasm.',
      '{n} says netball is like a song you used to like, and now you only sort of like it.',
      '{n} asks whether you think she is any good. She asks it to the floor.',
      '{n} is eating a cereal bar very slowly, like it is the only thing going right.',
      '{n} has been looking at the club noticeboard for a long time. Not reading it. Just looking.',
      K('{n} says her mum asked if she is enjoying netball, and she said "yeah", and then thought about it on the way here.'),
      K('{n} has been sent to bed early twice this week and is taking it out on her pillow.'),
      A('{n} says work has been a lot, and netball is supposed to be the fun bit. She says "supposed to".'),
      A('{n} has had a week of meetings that could have been emails, and would like this to not be one of those.'),
    ],
  },
  'mood:unhappy': {
    group: 'mood', when: 'Mood under 30.',
    reveals: 'She is properly fed up and may not come back next season.',
    manage: 'Act now. Find the reason (it usually shows in the other things she says) and change it.',
    lines: [
      '{n} gives you a look that could curdle milk.',
      '{n} answers in one word. The word is "whatever".',
      K('{n} mentions that her mum says she could do drama on Saturdays instead. Just so you know.'),
      '{n} is thinking about taking up the oboe. Nobody takes up the oboe on a good day.',
      '{n} has put her earphones in. There is nothing playing.',
      '{n} says she’s "not being funny, but", and then is not funny.',
      '{n} has written "why" on her water bottle in marker pen.',
      '{n} says she has been looking at the swimming club’s website. For no reason.',
      // added
      '{n} folds her arms before you have finished the question.',
      '{n} says "I’m fine" in a voice that makes the radiators go cold.',
      '{n} has started calling it "your club" instead of "our club".',
      '{n} asks when the season ends. Not why. Just when.',
      '{n} says the trampoline park does Saturday sessions now. She has the leaflet. It is folded very small.',
      '{n} has stopped wearing the club hoodie.',
      '{n} asks if there is a form you have to fill in to leave, hypothetically.',
      '{n} has turned her back to the court during the warm-up and is looking at the door.',
      '{n} does not answer at all. She just raises one eyebrow, which says plenty.',
      '{n} says she might give it "one more week". She says it like a threat.',
      '{n} has drawn a calendar on her trainers and is crossing off the days.',
      '{n} says the badminton club seems "really friendly", and looks at you to see if it landed.',
      '{n} says she has had more fun at the dentist.',
      '{n} is sitting as far from the court as the hall allows.',
      K('{n} says her dad has offered to drive her to hockey instead. She has not said no.'),
      A('{n} says she has been offered a Saturday shift at work, and is "thinking about it".'),
    ],
  },

  /* ============================================================== REASONS
     A reason she is unhappy, said straight out. These come from the game's
     own reasons, so they are the clearest clue a manager gets. */
  'reason:benched': {
    group: 'reason', when: 'Unused for four weeks or more.',
    reveals: 'She is hardly getting on court.',
    manage: 'Give her quarters, even one a match, or move her somewhere she will play.',
    lines: [
      '{n} has counted the ceiling tiles from the bench. There are 412. She would like to count something else.',
      '{n} wonders whether she is in the team or just its biggest fan.',
      '{n} asks if the bench is part of a long-term plan. It is a nice bench, she admits.',
      '{n} would like to know what she has to do to get on court. She is prepared to bake.',
      // added
      '{n} has worn a groove in the bench the exact shape of herself.',
      '{n} says she has seen every match this season from the best seat in the house. She would like a worse seat. On court.',
      '{n} has learned the names of all the referees. And their dogs.',
      '{n} wonders if her bib has ever actually been on court, or just near it.',
      '{n} has started bringing a cushion to matches. It is a protest cushion.',
      '{n} has done so many warm-ups without playing that she is now permanently warm.',
      '{n} asks if subs are allowed to sub themselves on. Just checking.',
      '{n} says the bench is cold, and she would like to know if the court is warmer.',
    ],
  },
  'reason:overlooked': {
    group: 'reason', when: 'One of the best four in the squad and playing under 40% of the time.',
    reveals: 'She knows she is good enough to start, and is not starting.',
    manage: 'Start her. A good player left out notices quickly.',
    lines: [
      '{n} would like it noted that she is warmed up. She has been warmed up since September.',
      '{n} has made a highlights video of herself. It is mostly her waving from the bench.',
      // added
      '{n} asks, very politely, whether you have seen her play. Recently. Or at all.',
      '{n} has noticed that the girls she beats in training are starting ahead of her. She has done the maths.',
      '{n} says she is not one to complain. Then she complains, quite well, for about a minute.',
      '{n} wonders aloud what the starting seven has that she has not. She has a list of guesses.',
      '{n} says she has been patient. She has been so patient she has impressed herself.',
      '{n} has started keeping her own statistics. They are very flattering.',
      '{n} says if she was any more ready, she would be a microwave meal.',
      '{n} would like a meeting. With an agenda. Item one is "me".',
    ],
  },
  'reason:outOfPos': {
    group: 'reason', when: 'Playing a bib that badly suits her.',
    reveals: 'She is unhappy in the bib she is being played in.',
    manage: 'Play her in her own bib, or one that suits her better. Specialists mind this most.',
    lines: [
      '{n} says playing {pos} feels like wearing someone else’s shoes. On the wrong feet.',
      '{n} has looked up what a {pos} is supposed to do. She is not convinced it is her.',
      '{n} misses her old bib. They had a connection.',
      // added
      '{n} says being {pos} is like being in the wrong lesson and not knowing how to leave.',
      '{n} keeps running into the bit of court she is not allowed in. Her feet still think she is {pref}.',
      '{n} says {pos} is fine for someone. Just not for her.',
      '{n} asks if the {pos} bib came with instructions, because hers did not.',
      '{n} keeps looking across at where the {pref} stands, like someone waving at a train.',
      '{n} says she is trying her best at {pos}. Her best is just not in that bit of the court.',
      '{n} has had a dream where she was {pref} again. It was a lovely dream.',
      '{n} says {pos} has too many rules and not enough of the ones she knows.',
      '{n} would like to know if {pos} is permanent, or one of those "for now" things that lasts for ever.',
    ],
  },
  'reason:losing': {
    group: 'reason', when: 'A long run of defeats (eight, or five for a fierce competitor).',
    reveals: 'The results are wearing her down.',
    manage: 'A win would help most. A weaker fixture, a different plan, or simply her own bib and full minutes.',
    lines: [
      '{n} is furious because she hates losing.',
      '{n} has worked out how many points they need to stay up. She would rather not say the number out loud.',
      '{n} says if they lose again she is moving to the moon. Nobody plays netball on the moon.',
      // added
      '{n} has forgotten what winning feels like. She thinks it was nice.',
      '{n} says the league table is upside down, and she would like it the right way up, please.',
      '{n} has stopped looking at the results page. She has asked her friends not to tell her either.',
      '{n} says losing every week is like having maths every lesson.',
      '{n} would like to know if there is a match they could play against a team of toddlers. Just to remember.',
      '{n} says even her little cousin asks how they did now, and then says "oh".',
      '{n} has started saying "next week" in a voice that no longer believes it.',
      '{n} says she would settle for a draw. A big, ugly draw.',
      '{n} has written "W" on her hand to remind herself what one looks like.',
    ],
  },
  'reason:stalled': {
    group: 'reason', when: 'Not improving for a month and minding it.',
    reveals: 'She has stopped getting better and it is getting to her.',
    manage: 'Change what she works on: a new individual focus, a different session, or more court time in a bib she knows.',
    lines: [
      K('{n} feels like she’s been doing the same drill since Year 7.'),
      '{n} says she’s stuck, like a phone update at 99%.',
      '{n} asks if there is a cheat code. There is not.',
      // added
      '{n} says she feels like a hamster on a wheel. A fit hamster. A going-nowhere hamster.',
      '{n} has been doing everything right and nothing is changing, and she would like to speak to the manager. Oh. You are the manager.',
      '{n} wonders if she has reached her final form. She hopes not. Her final form cannot do a backwards pass.',
      '{n} says training feels like reading the same page of a book over and over.',
      '{n} asks if there is something different she could work on. Anything. She would take knitting.',
      '{n} says she has stopped noticing herself getting better, and she misses it.',
      '{n} has tried a new shooting routine, a new snack and new socks. Nothing has clicked.',
      '{n} wonders if she needs a new challenge, or a new bib, or a holiday.',
      A('{n} says she has hit a plateau. She would like a ladder.'),
    ],
  },
  'reason:stoodDown': {
    group: 'reason', when: 'Recently moved to the development group, and minding it.',
    reveals: 'She is hurt about being stood down and wants to earn her way back.',
    manage: 'She will work harder for a while. Bring her back at a window if she earns it, or she sours.',
    lines: [
      '{n} is still cross about being stood down, but she has been practising her footwork in the kitchen. The kitchen has suffered.',
      '{n} says the development group is fine. She said "fine" through her teeth.',
      '{n} has a point to prove, and has written it on a Post-it on her mirror.',
      // added
      '{n} has been doing extra sit-ups. She says it is "not about anything".',
      '{n} has made a chart of the days until the next registration window. It is laminated.',
      '{n} says she is going to be so good in the development group that you will have to bring her back.',
      '{n} still has her first-team bib. She is keeping it safe. For later.',
      '{n} asks what she needs to do to get back. She has a pen ready.',
      '{n} has been first to arrive and last to leave every session. She wants you to have noticed.',
      '{n} says being stood down was like being dumped, but by a netball team.',
    ],
  },
  'reason:waiting': {
    group: 'reason', when: 'An ambitious girl in the development group for more than eight weeks.',
    reveals: 'She wants the first team and feels forgotten.',
    manage: 'Promote her at the next window, or let her play up. Otherwise she may look elsewhere.',
    lines: [
      '{n} wonders if anyone has looked at the development group lately. She has been there ages. She has grown a centimetre.',
      '{n} asks, politely, whether she is being saved for something.',
      '{n} has started a countdown to the next registration window. It is on her phone. It has an alarm.',
      // added
      '{n} has started waving at you during first-team training. Just so you know she exists.',
      '{n} says she has been patient, and has looked up the word to make sure.',
      '{n} asks if there is a waiting list for the first team, and where she is on it.',
      '{n} says some of the other clubs have nice kits. She is not saying anything. Just that they have nice kits.',
      '{n} has learned every first-team drill by watching. She could do them in her sleep. She has done them in her sleep.',
      '{n} says she is ready. She said it last month as well, and she was ready then too.',
      '{n} wonders if you would like her to play up, just once, to see.',
    ],
  },

  /* ============================================================= ATTITUDE
     Her attitude to other bibs. A hint, never a statement. Said only while
     she is playing a bib that is not the one she prefers, and only about that
     bib: said when she is in her own bib, these read as if the coach were
     about to move her, which the coach has not said. {pos} here is the bib she
     last played. Never names the trait. */
  'attitude:adaptable': {
    group: 'attitude', when: 'Adaptable, playing away from her own bib.',
    reveals: 'She puts everything into wherever you play her.',
    manage: 'A good girl to move around: she loses little out of her own bib and does not sulk about it.',
    lines: [
      '{n} says she is enjoying having a go at {pos}. She would still pick {pref}, if anybody asked her.',
      K('{n} has been practising the {pos} footwork at home. Her sister has been a very patient GK.'),
      '{n} says she does not mind playing {pos}. She says it cheerfully, and then adds that {pref} is, obviously, the best one.',
      '{n} says {pos} is a good puzzle and she has very nearly worked it out.',
      // added
      '{n} has watched three videos about playing {pos} and has opinions on all of them.',
      '{n} says {pos} is fun, because everything is new and she keeps surprising herself.',
      '{n} says she will play anywhere, as long as there is a ball involved.',
      '{n} asks what the best {pos} in the world does that she does not. She is taking notes.',
      '{n} says {pos} is like a new hobby, except you can still win at it.',
      '{n} says she misses {pref} a little, but {pos} is growing on her, like a fringe.',
    ],
  },
  'attitude:willing': {
    group: 'attitude', when: 'Willing, playing away from her own bib.',
    reveals: 'She will play elsewhere, but holds a little back.',
    manage: 'Fine for a spell. Over a long run she would rather be back in her own bib.',
    lines: [
      '{n} says {pos} is fine, but she hopes you will not mind if she is a little quiet about it.',
      '{n} says the {pos} bib is fine. She said "fine" and then looked at the {pref} bib for a bit.',
      '{n} asks how long the {pos} bib usually takes to feel normal.',
      // added
      '{n} says she is giving {pos} a go. She is giving it most of a go.',
      '{n} says {pos} is alright, in the way a cheese sandwich is alright.',
      '{n} asks whether {pos} is a "this season" thing or a "this week" thing.',
      '{n} says she can do {pos}. She would just rather do {pref}. If it is all the same.',
      '{n} has kept her {pref} bib in her bag. Just in case.',
      '{n} says {pos} is growing on her, slowly, like a very shy plant.',
      '{n} says she is happy to help out at {pos}, and the word "help" is doing a lot of work.',
    ],
  },
  'attitude:specialist': {
    group: 'attitude', when: 'A specialist, playing away from her own bib.',
    reveals: 'She is wedded to one bib and plays and trains with much less effort anywhere else.',
    manage: 'Keep her in her own bib. Moving her costs effort on court, training and her mood.',
    lines: [
      '{n} is a {pref}. She mentions it often. She mentions it in case it had slipped your mind.',
      '{n} has asked, hopefully, whether it would be possible to have the {pref} bib back "just for the warm-up".',
      '{n} says she is not saying a bib is the wrong shape, only that it is not hers.',
      '{n} says she can play {pos}, and then spends a while explaining why she should not have to.',
      '{n} has drawn the {pref} bib on her pencil case. She has not drawn any other.',
      // added
      '{n} says she has been a {pref} since she was born. Possibly before.',
      '{n} says {pos} is a perfectly good bib for somebody who is not a {pref}.',
      '{n} says that playing {pos} is like eating cereal with a fork. You can. But why.',
      '{n} asks whether anyone else in the squad might fancy a go at {pos}. Anyone at all.',
      '{n} has worked out exactly how many quarters she has played at {pos}. She has also worked out how many she has not played at {pref}.',
      '{n} says her heart is {pref}, her legs are {pref}, and she would like the bib to match.',
      '{n} wears her {pos} bib like a raincoat she was made to put on.',
    ],
  },

  /* ============================================================ SITUATION
     What is going on around her. */
  'situation:playingUp': {
    group: 'situation', when: 'Playing up from the development group.',
    reveals: 'She is thrilled to be trusted with the first team.',
    manage: 'A big boost for her. Keep it going if she is coping; it is a step towards promotion.',
    lines: [
      K('{n} can’t believe she is playing up for the first team. She has told everyone, including the bus driver.'),
      '{n} is terrified and thrilled about playing up. Mostly terrified. Thrilled is catching up.',
      // added
      '{n} has slept in her first-team bib. Twice.',
      '{n} keeps saying "the first team" out loud, to see how it sounds.',
      '{n} says she is going to play like it is the last chance she will ever get, and also the first.',
      '{n} asks what the first team have for their half-time snack. She wants to be ready.',
      '{n} has practised her warm-up in front of the mirror so she looks like she belongs.',
      '{n} says the first team are really nice to her, and one of them said "good pass", and she will remember it for ever.',
    ],
  },
  'situation:comeback': {
    group: 'situation', when: 'Back in the first team after being stood down.',
    reveals: 'She is grateful for the second chance.',
    manage: 'She will repay trust. Play her.',
    lines: [
      K('{n} is back in the first team and says she never doubted it. Her mum says she doubted it every day.'),
      '{n} is thrilled by the trust you placed in her, and is going to repay it, starting with remembering her kit.',
      // added
      '{n} says it feels like coming home, if home had a scoreboard.',
      '{n} has kept the Post-it from her mirror. It says "prove it". She has stuck it inside her kit bag now.',
      '{n} says she learned a lot in the development group, mostly about how much she missed this.',
      '{n} says thank you. Then she says it again, in case you did not hear.',
      '{n} has bought new laces to celebrate. Gold ones.',
      '{n} says she is not going back down. She says it to herself, but loud enough for you to hear.',
    ],
  },
  'situation:newcomer': {
    group: 'situation', when: 'New to the development group.',
    reveals: 'She is new and still finding her feet.',
    manage: 'Nothing to fix. Who she is will show in the weeks ahead.',
    lines: [
      '{n} is still learning everyone’s names. She has privately nicknamed the whole squad. They will never know.',
      '{n} has been to three sessions and already has a favourite cone.',
      '{n} asks if there is a club hoodie, and whether it comes in glitter.',
      // added
      '{n} asks where the toilets are. Again. It is a big building.',
      '{n} says everyone has been really friendly, especially the girl who lent her a hairband.',
      '{n} is not sure what a centre pass is, but she is nodding very confidently.',
      '{n} says she has told all her friends about the club. Two of them want to come.',
      '{n} asks if there is a secret handshake she should know about.',
      '{n} wonders if it is normal to be this nervous. It is.',
      '{n} has been practising the rules with her family. Her grandad keeps stepping.',
    ],
  },
  'situation:fromAnotherClub': {
    group: 'situation', when: 'She has played for another club before.',
    reveals: 'She has moved clubs before, so moving again is not a big step for her.',
    manage: 'She will leave more easily if unhappy. Watch her mood more closely than most.',
    lines: [
      '{n} says the orange squash here is much better than at her old club. She means it as a compliment.',
      '{n} keeps calling you by her old coach’s name, which is awkward for everyone.',
      // added
      '{n} says her old club did a different warm-up. She does not say whether it was better. She lets you wonder.',
      '{n} mentions her old club more often than she thinks she does.',
      '{n} says she likes it here so far. "So far" is doing some heavy lifting.',
      '{n} still has her old club’s water bottle. She says it is a good bottle. That is all.',
      '{n} says she left her old club because nobody listened to her, and looks at you to see if you are listening.',
      '{n} says the people here are nicer. She is still deciding about the netball.',
    ],
  },
  'situation:busy': {
    group: 'situation', when: 'A busy season outside netball.',
    reveals: 'Netball is fighting for space in a busy life. She will miss some sessions and matches.',
    manage: 'Expect absences and do not rely on her every week. She is not unhappy, just busy; it will pass.',
    lines: [
      K('{n} has a maths test, a trumpet recital and a sleepover, all on Thursday. She would like Thursday cancelled.'),
      K('{n} is juggling Guides, swimming, homework and netball, and is currently losing to the homework.'),
      '{n} has colour-coded her week. Netball is purple. There is a lot of purple fighting for space.',
      // added
      '{n} has arrived straight from something else and is still wearing half of it.',
      '{n} says her week has seven days and she needs eleven.',
      '{n} has her netball kit, a cello and a cake in her bag. The cake is for later. The cello is for now.',
      '{n} says she might be a bit late on Saturday, depending on how long the other thing takes.',
      '{n} has a calendar app with so many alerts her phone sounds like a fruit machine.',
      '{n} says she is not ignoring netball, she is just doing six other things at the same time.',
      K('{n} has a swimming gala, a school play and a dentist appointment this week. The dentist is the relaxing one.'),
      K('{n} has started doing her homework in the car on the way to training. Her handwriting has suffered.'),
      A('{n} is working late most nights this month, and says netball is the only meeting she actually wants to go to.'),
      A('{n} is moving flats, starting a course and looking after her sister’s dog. Netball is the calm bit.'),
    ],
  },
  'situation:keen': {
    group: 'situation', when: 'Ambitious and reasonably happy.',
    reveals: 'She is hungry to get better and to play at the highest level.',
    manage: 'She will thrive on responsibility and hard training, and hates being left in the development group.',
    lines: [
      '{n} asks if she can do extra sessions. And extra extra sessions.',
      '{n} has watched last year’s Super League final four times and taken notes. In a notebook. With tabs.',
      K('{n} has drawn the court on her bedroom wall. Her dad has not found it yet.'),
      // added
      '{n} asks what she has to do to play for the county. She is ready to start today.',
      '{n} has written her goals for the season on a list. Number one is "win everything".',
      '{n} wants to know what the best players in the country do differently. She is willing to try all of it.',
      '{n} has asked for a stopwatch for her birthday. For training. Obviously.',
      '{n} says she wants to be the best in the league. Then she says, "and then the next league".',
      '{n} has set her alarm half an hour early to practise before school. Or work. Or whatever. Before.',
      '{n} asks for feedback. Not "good job". Proper feedback. With bullet points.',
      '{n} wants to be the one on court when it matters. She would like you to know that.',
      '{n} has a poster of a famous netballer above her bed. She says hello to it every morning.',
    ],
  },
  'situation:playerOfMatch': {
    group: 'situation', when: 'Has been Player of the Match.',
    reveals: 'She is proud of it, and it has given her confidence.',
    manage: 'Recognition lands well with her.',
    lines: [
      '{n} still has her Player of the Match certificate on her bedroom wall, next to a poster of herself, which she made.',
      // added
      '{n} mentions her Player of the Match award once a week. She mentions it in case you have forgotten. You have not.',
      '{n} has kept the newspaper with her name in it. It is in a frame.',
      '{n} says she would like to be Player of the Match again, because the first one was lonely.',
      '{n} says that after Player of the Match, everything feels possible. Even long division.',
      '{n} still does the little bow she did when she got her award. Mostly at home.',
    ],
  },
  'situation:festivalStar': {
    group: 'situation', when: 'Starred at a festival.',
    reveals: 'She loved the festival and did well at it.',
    manage: 'She enjoys the big occasions.',
    lines: [
      '{n} is still buzzing about the festival, and has described every goal to the family dog, who was very supportive.',
      // added
      '{n} still has her festival wristband on. She says it is lucky. It is quite grubby.',
      '{n} says the festival was the best day ever, and would like to know when the next one is.',
      '{n} has re-enacted her best festival moment in the kitchen. Twice. With commentary.',
      '{n} says she wants every match to feel like the festival felt.',
      '{n} has been telling everyone she was "basically famous" at the festival.',
    ],
  },

  /* ========================================================== DEVELOPMENT */
  'dev:improving': {
    group: 'development', when: 'Has improved since you last asked.',
    reveals: 'She is getting better and enjoying it.',
    manage: 'Whatever she is working on is working.',
    lines: [
      '{n} is thrilled. She did the thing in training she couldn’t do last month, then did a little dance about it.',
      '{n} says it’s starting to click. She clicked her fingers to show you. It didn’t click.',
      '{n} has noticed she’s getting better and is being very modest about it. Loudly.',
      '{n} says her passes are going where she means them to now, which makes a nice change.',
      '{n} is quietly pleased with herself. Not that quietly.',
      // added
      '{n} says she can feel herself getting better, like when your eyes get used to the dark.',
      '{n} says training is working, and she would like more of whatever it was.',
      '{n} did something in training on Tuesday that made her gasp. She is still not over it.',
      '{n} says the ball feels smaller in her hands now. Or her hands are bigger. Either way, good.',
      '{n} has told her family about her progress in great detail. They now know what a "feed" is.',
      '{n} says her footwork is so neat now she could do it on a tea tray.',
      '{n} says she used to dread that drill and now she quite likes it, which is very confusing.',
      '{n} grins and says, "Did you see that?" about something from last week. You did see that.',
      '{n} says she is not saying she is good, but she is saying she is better.',
    ],
  },
  'dev:improvingLow': {
    group: 'development', when: 'Improving, but low or unhappy.',
    reveals: 'Training is working but something else is bothering her.',
    manage: 'The problem is not her development: look at court time, her bib or results.',
    lines: [
      '{n} knows she is getting better, which she says only makes it more annoying.',
      '{n} has got her passing sorted and would now like something to pass to.',
      '{n} admits training is going well. She admits it the way people admit to eating the last biscuit.',
      // added
      '{n} says she has got better at netball and it has not helped with anything else.',
      '{n} says her shooting is great now, thank you, and it would be lovely to use it in a match.',
      '{n} says she is improving at a sport she is not sure she is enjoying. Which is a weird feeling.',
      '{n} says training is the good bit. It is the rest of it she is not sure about.',
      '{n} says she is better than she was. She just does not know what for, at the moment.',
    ],
  },
  'dev:growing': {
    group: 'development', when: 'Aged 13 to 15.',
    reveals: 'She is going through a growth spurt.',
    manage: 'Height is coming: worth thinking about which bib it suits.',
    lines: [
      K('{n} has grown again. None of her trousers fit and she keeps hitting her head on the top bunk.'),
      '{n} says her arms seem to have got longer overnight and she is still getting used to where her hands are.',
      K('{n} has gone up a shoe size for the third time this year. Her mum has opinions.'),
      // added
      '{n} keeps tripping over her own feet. She says they are new and she has not read the manual.',
      '{n} can now reach the top shelf at home, and has found three lost Easter eggs.',
      '{n} says she is taller than her mum now, and her mum is taking it badly.',
      '{n} says her knees ache at night. Her nan says it is "growing pains" and gave her a hot-water bottle.',
      '{n} has had to let the hem down on her netball skirt. Twice.',
      '{n} says she is hungry all the time. She has eaten a whole loaf this week. Not in one go. Nearly.',
      '{n} says everything is further away than it used to be, especially the floor.',
    ],
  },

  /* =============================================================== STREAKS
     How the results are going lately. How she takes a losing run depends on
     how much she minds losing. */
  'streak:losing:fierce': {
    group: 'streak', when: 'Three defeats or more in a row, and she is fiercely competitive.',
    reveals: 'Losing hurts her more than most, and her mood follows the results.',
    manage: 'She needs a win. Her mood will drop faster than the squad’s. A win will lift her more than anyone.',
    lines: [
      '{n} kicked a cone across the hall after the last defeat. She has apologised to the cone.',
      '{n} has not slept properly since Saturday. She keeps replaying the last quarter.',
      '{n} says she is not angry. She is "very, very determined". Her face is angry.',
      '{n} has stuck the league table on her fridge and drawn an arrow on it. The arrow points up. Firmly.',
      '{n} says she would rather lose a tooth than another match.',
      '{n} wants to know exactly what went wrong, in order, with diagrams.',
      '{n} has done two hundred shots in the garden since Saturday. She says the garden had it coming.',
      '{n} says losing is not allowed any more. She has decided. It is a rule now.',
      '{n} wants the next match to be tomorrow. Or today. Or now.',
      '{n} has made the whole squad promise to win on Saturday. Some of them did not really get a choice.',
    ],
  },
  'streak:losing:ordinary': {
    group: 'streak', when: 'Three defeats or more in a row.',
    reveals: 'The run of defeats is getting her down.',
    manage: 'A win would help. If it goes on, it will start to wear on her.',
    lines: [
      '{n} is a bit sad about the results. She says it is hard to keep smiling when the scoreboard is not.',
      '{n} says losing is fine once. Three times is a pattern, and she does not like the pattern.',
      '{n} asks if you have any ideas, because she has run out.',
      '{n} says the bus home is very quiet these days.',
      '{n} says she still loves netball, but she would love it more with a win in it.',
      '{n} wonders if it is just a bad patch. She hopes it is a short patch.',
      '{n} says her grandad keeps asking about the results, and she keeps changing the subject.',
      '{n} has started wearing lucky socks. They have not worked yet, but she is giving them time.',
      '{n} says even the orange slices taste of losing at the moment.',
      '{n} says they were close last week, and close is starting to feel like a habit.',
    ],
  },
  'streak:losing:easygoing': {
    group: 'streak', when: 'Three defeats or more in a row, and she does not mind losing much.',
    reveals: 'She takes defeats lightly. Results barely move her mood.',
    manage: 'Results will not keep her or lose her. Court time and friends matter more to her.',
    lines: [
      '{n} says you cannot win them all. She has checked, and you also cannot win any of them, apparently.',
      '{n} says the score is just a number and the orange slices were lovely.',
      '{n} has not noticed they have lost three in a row. She is having a lovely time.',
      '{n} says losing is fine as long as she gets a go and nobody is sad on the bus.',
      '{n} says they will win one eventually. It is just maths. Probably.',
      '{n} asks if the other team were nice. She thought they were nice.',
      '{n} says she had fun, and does it really matter who won? Several of her team-mates think it does.',
      '{n} has made a list of good things from the last match. The score is not on it.',
    ],
  },
  'streak:winning': {
    group: 'streak', when: 'Three wins or more in a row.',
    reveals: 'She is loving the run, and the results are lifting her.',
    manage: 'Ride the wave. A good moment to ask more of her.',
    lines: [
      '{n} says winning is her new favourite thing. It has overtaken pizza.',
      '{n} is walking around like she owns the sports hall.',
      '{n} has started saying "we" a lot. "We are brilliant." "We are unstoppable." "We need more crisps."',
      '{n} wants to know if the winning streak has a name yet. She has suggested several.',
      '{n} has refused to wash her lucky hairband until they lose. It is getting serious.',
      '{n} says the bus home has turned into a disco.',
      '{n} has worked out where they will finish if they keep winning. She has worked it out four times.',
      '{n} says she is not getting big-headed. Her head is exactly the right size for a winner.',
      '{n} says everyone at the club is smiling, even the man who does the floor.',
      '{n} wants to keep the same warm-up, the same snack and the same socks, for ever.',
    ],
  },

  /* ========================================================== TEMPERAMENT
     How she plays when the match turns. The clue is in how she talks about
     close games, being behind, being ahead and big opponents. */
  'temperament:battler': {
    group: 'temperament', when: 'Always (personality).',
    reveals: 'She plays above herself when the team is behind.',
    manage: 'Have her on court, or ready on the bench, when you are losing. She is your comeback girl.',
    lines: [
      '{n} says she plays her best netball when they are losing, which she admits is a strange thing to be good at.',
      '{n} likes it when the other team thinks they have already won. She likes their faces afterwards.',
      '{n} says being five goals down makes her feel like a superhero whose cape has just been ironed.',
      '{n} says she does not really wake up in a match until something goes wrong.',
      '{n} loves an underdog story. Especially when she is the dog.',
      '{n} says a match is not a match until somebody is in trouble.',
      '{n} says being behind makes her cross, and being cross makes her fast.',
      '{n} has watched the greatest comebacks in sport on her phone. All of them. Twice.',
      '{n} says losing at half-time is the best motivational speech there is.',
      '{n} says when everyone else goes quiet, she gets louder.',
      '{n} says she never gives up, because giving up is boring.',
      '{n} likes to remind the squad that a match is four quarters long, not one.',
    ],
  },
  'temperament:frontrunner': {
    group: 'temperament', when: 'Always (personality).',
    reveals: 'Excellent when the team is on top, fades when the game gets hard.',
    manage: 'Get her on court when you are ahead. When it gets tight or you fall behind, she may not be the one.',
    lines: [
      '{n} loves it when they get five goals ahead early. She says it is like being on a bouncy castle.',
      '{n} says she plays better when she is having fun, and winning is the most fun.',
      '{n} asks if they could just score lots in the first quarter so everyone can relax.',
      '{n} says close matches give her a funny feeling, like when a lift stops between floors.',
      '{n} likes it when everything is going right. She says it makes her hands feel lucky.',
      '{n} says once she has scored a couple, she feels like she could score from the car park.',
      '{n} says when it goes badly early, it is hard to get her head back up.',
      '{n} likes a comfortable lead the way some people like a comfortable sofa.',
      '{n} says she is a "momentum" sort of person. She looked the word up.',
      '{n} says when they are winning, the hoop looks as big as a bin.',
      '{n} admits that when they are losing, the hoop looks about the size of a Polo mint.',
      '{n} says she loves the end of a match they are winning. She is less keen on the end of one they are not.',
    ],
  },
  'temperament:leader': {
    group: 'temperament', when: 'Always (personality).',
    reveals: 'She lifts the players around her, especially when it is tight.',
    manage: 'Keep her on court in close games. Her mood dips less than others when things go wrong, and she has her own ideas.',
    lines: [
      '{n} has set up a group chat for the defence. It has rules. And a logo.',
      '{n} told the others to take a deep breath in the last quarter, and they did, and it helped.',
      '{n} has organised a rota for the water bottles. Nobody asked her to. Everybody is grateful.',
      '{n} noticed the new girl looked nervous and sat with her. That is just what she does.',
      '{n} says it is not about her playing well. It is about everybody playing well. She means it.',
      '{n} has opinions about the team plan. Lots. She would like to talk them through.',
      '{n} says when the score is close, somebody has to be calm, so she is.',
      '{n} has been teaching one of the younger girls how to pivot. Without being asked.',
      '{n} gave a speech on the bus. It was short and it was good.',
      '{n} says she likes it when everyone looks at her in a tight match, because then she knows what to do.',
      '{n} has noticed who is having a bad week and has quietly sorted out a hug.',
      '{n} asks how everyone else is doing before she says how she is.',
    ],
  },
  'temperament:steady': {
    group: 'temperament', when: 'Always (personality).',
    reveals: 'Much the same whatever the score, and her mood moves slowly.',
    manage: 'Reliable in any situation. Good to build round; she will not lift or sink a match by herself.',
    lines: [
      '{n} says a match is a match, and asks what is for tea.',
      '{n} says she does not really get nervous. Or excited. She just gets on with it.',
      '{n} says winning is nice and losing is not, and either way there is training on Tuesday.',
      '{n} says she plays the same whether they are ten up or ten down. She does not see why you would not.',
      '{n} is as calm as a cup of tea.',
      '{n} says she does not look at the score much. It does not change what she has to do.',
      '{n} says good weeks and bad weeks are both just weeks.',
      '{n} has the same pre-match routine she has had for years. It involves a banana. Always one banana.',
      '{n} says she is fine. She is always fine. It is quite reassuring.',
      '{n} shrugs about last week’s match and asks about this week’s.',
      '{n} says the trick is not to get too high or too low. She says it like a wise old tortoise.',
      '{n} says other people worry enough for her.',
    ],
  },
  'temperament:nervy': {
    group: 'temperament', when: 'Always (personality).',
    reveals: 'She struggles in close games and is fine in comfortable ones. Her mood swings harder than most, and she looks to the coach.',
    manage: 'Shelter her in tight finishes; give her minutes when the match is safe. She listens to you, so reassurance works.',
    lines: [
      '{n} asks whether it is normal for your tummy to do a somersault before every match, or only on Saturdays.',
      '{n} says she is fine when they are well ahead. It is the close ones. The close ones are a lot.',
      '{n} says she would honestly prefer to know the result before the match starts.',
      '{n} says when the score is level her hands go wobbly, like jelly that has seen a ghost.',
      '{n} has been reading about breathing exercises. She has been doing them in the car. Her dad thinks she is falling asleep.',
      '{n} worries she will be the one who drops it at the end. She has not dropped it. She just worries.',
      '{n} says she likes it when you tell her what to do. It stops her brain buzzing.',
      '{n} says the last two minutes of a tight match feel like two hours.',
      '{n} asks if she can be told the plan the day before, so she can get used to it.',
      '{n} says big crowds make her shy. Three is a big crowd.',
      '{n} says she plays brilliantly in training. Everyone agrees. It is the matches.',
      '{n} likes it when the game is safe. She says she does her best netball when nobody is holding their breath.',
    ],
  },
  'temperament:bigGame': {
    group: 'temperament', when: 'Always (personality).',
    reveals: 'She raises her level against the better sides.',
    manage: 'Start her against the top teams. She can coast against weaker ones.',
    lines: [
      '{n} has looked up who is top of the league and circled their match on the calendar. In red.',
      '{n} says playing the easy teams is boring. She wants the best ones.',
      '{n} gets more excited the better the other team is. She says it is like a boss level.',
      '{n} says she likes it when people expect them to lose. It makes her feel tall.',
      '{n} says the bigger the match, the calmer she feels. She does not know why. She is not complaining.',
      '{n} wants to know who the best shooter in the league is, so she can play against her.',
      '{n} says some matches are just matches and some are Matches. She saves herself for the second kind.',
      '{n} admits she switches off a bit against the weaker sides. Then she says sorry. Then she says it again.',
      '{n} has written "big game" on a Post-it and put it in her trainers.',
      '{n} wants to know when the cup draw is. She would like a scary one.',
      '{n} says her favourite match ever was one where everyone was watching.',
      '{n} says a match against the champions is the one she would pick if she could only play one.',
    ],
  },

  /* ================================================================ ETHIC
     Her attitude to training and how reliable she is. */
  'ethic:dedicated': {
    group: 'ethic', when: 'Always (personality).',
    reveals: 'She works hard, gets more out of every session than most, and almost never misses a week.',
    manage: 'Invest in her: individual focus pays off, and she can be relied on to turn up.',
    lines: [
      '{n} was here before you. She is always here before you. You are not sure she goes home.',
      '{n} asks what she should practise at home this week. She has a notebook ready.',
      '{n} has done the stretches from last session every night. She has the calves of a gazelle.',
      '{n} says she never misses training. Not for birthdays, not for snow, not for anything.',
      '{n} has been practising her chest passes against the garage door. The garage door is losing.',
      '{n} wants to know if there is homework. She would like there to be homework.',
      '{n} says the best part of a session is the bit where it gets hard.',
      '{n} has already packed her kit for Saturday. It is Monday.',
      '{n} asks if she can stay behind and help put the cones away, then practises with them instead.',
      '{n} says she would rather do one drill properly than ten badly. She says it like a coach.',
      '{n} has set three alarms so she is never late. One of them is a rooster.',
      '{n} has been doing footwork on the stairs. Up and down. Her family have had to wait.',
      '{n} wants to know what you thought of her session. Honestly. Even the bad bits. Especially the bad bits.',
      '{n} has watched the drill videos you never actually sent. She found them herself.',
    ],
  },
  'ethic:distracted': {
    group: 'ethic', when: 'Always (personality).',
    reveals: 'Easily distracted: she gets less from training than most, and is more likely to miss a match for something else.',
    manage: 'Do not build the team round her turning up. Training is wasted on her more than on most; a happy girl works harder, so keep her enjoying it.',
    lines: [
      '{n} is answering a different question to the one you asked. It was a good answer, though.',
      '{n} has forgotten her trainers. Again. She has brought one flip-flop, which is not a pair.',
      '{n} got distracted halfway through the warm-up by a very interesting moth.',
      '{n} says she was listening, she just was not listening to that bit.',
      '{n} turned up to training on the wrong day and had a lovely time with the badminton club.',
      '{n} has been counting how many times the coach says "lovely". Her current total is 43.',
      '{n} has drawn a cartoon of the whole squad on the back of the team sheet. It is very good. The team sheet is ruined.',
      '{n} asks if training could be shorter. Or have snacks in the middle. Or both.',
      '{n} was halfway through a sentence about netball when a dog walked past, and now we will never know.',
      '{n} says she might not make it on Saturday because of a thing. She cannot remember the thing.',
      '{n} has spent the session wondering what the people in the next hall are doing. They are doing yoga. She would like to know more.',
      '{n} admits she does the drills, but her brain sometimes goes and does something else.',
      '{n} has left her water bottle at training so many times that the caretaker has started a collection.',
      '{n} says training is fun but very long. It is an hour.',
    ],
  },

  /* ================================================================ DRIVE
     What netball means to her. Ambitious girls show up in situation:keen. */
  'drive:social': {
    group: 'drive', when: 'Always (personality).',
    reveals: 'She plays for her friends and the fun, not to climb. She minds standing still, being stood down and losing far less than most.',
    manage: 'She is happy in the development group and will not chase the first team. Not improving does not bother her.',
    lines: [
      '{n} says the best bit of netball is the minibus. And the snacks. And then the netball.',
      '{n} has made friendship bracelets for the whole squad. Including you. It is purple.',
      '{n} says she does not mind which team she plays for as long as her friends are there.',
      '{n} has organised a squad trip to the cinema. The film is irrelevant. It is about the popcorn.',
      '{n} says she would play netball in a field with no hoops as long as everyone was there.',
      '{n} likes training because it is where she sees everyone. The netball is a bonus.',
      '{n} has already planned the end-of-season party. There will be a chocolate fountain.',
      '{n} says winning is nice, but the singing on the way home is better.',
      '{n} asks if the development group are doing anything fun this week. She has heard rumours of dodgeball.',
      '{n} says she is not bothered about being the best. She just likes being part of it.',
      '{n} knows everyone’s birthday at the club. Including the referee’s.',
      '{n} says the best thing about netball is that it is a team, and teams are basically friends with a ball.',
    ],
  },

  /* ============================================================== COMPETE
     A new personality trait: how much she minds winning and losing. */
  'compete:fierce': {
    group: 'compete', when: 'Always (personality).',
    reveals: 'Mega competitive. Results move her mood far more than most, and losing runs hurt her sooner.',
    manage: 'She will be flying after wins and miserable after defeats. Keep her busy and involved when results go badly.',
    lines: [
      '{n} has turned the warm-up into a competition. She is winning it.',
      '{n} says she does not like losing. She does not like losing at anything. Including Snap.',
      '{n} wants a league table for training drills. She has started one in her head. She is top.',
      '{n} says there is no such thing as a friendly match.',
      '{n} says second place is just the first of the losers. Her nan says that is not very nice. She says it is accurate.',
      '{n} races everyone to the water bottles. Every time. Nobody else knows it is a race.',
      '{n} still remembers the exact score of a match from two years ago. She is still cross about it.',
      '{n} played Monopoly at Christmas and has not been allowed to play since.',
      '{n} wants to know the other team’s results, their scorers and what they had for breakfast.',
      '{n} says she is not competitive. She says it very fast, so she can be first to finish the sentence.',
      '{n} has asked if she can take the last shot of every match. And the first. And the middle ones.',
      '{n} says a draw is a loss that is wearing a disguise.',
    ],
  },
  'compete:easygoing': {
    group: 'compete', when: 'Always (personality).',
    reveals: 'Laid-back about results. Winning and losing hardly move her mood.',
    manage: 'Results will not keep her or lose her. Look after her court time and her friends instead.',
    lines: [
      '{n} says she does not really mind who wins, as long as it is a good game.',
      '{n} asks what the score was. She genuinely does not know.',
      '{n} has never once been cross about a result. She has been cross about the orange squash running out.',
      '{n} says she plays netball for the fun of it, and the fun is the same whatever the score.',
      '{n} congratulated the other team’s shooter on a brilliant goal. Against her.',
      '{n} says winning is lovely, but so is a nice walk, and you do not have to win a walk.',
      '{n} says it is just a game. Some of her team-mates have asked her to stop saying that.',
      '{n} asks if everyone had a good time. That is her favourite question.',
      '{n} is the first to cheer up on the bus home after a defeat. Usually by about the first roundabout.',
      '{n} says she is happy if she tried her best. She usually tried her best.',
      '{n} keeps forgetting which way round the league table goes.',
      '{n} says the result is the least interesting thing about a match. Everyone else stares at her.',
    ],
  },

  /* ============================================================== VARIETY
     A new personality trait: how she takes the same training week after
     week. A restless girl gets bored if the squad session never changes; a
     girl who likes routine settles into it. */
  'variety:restless': {
    group: 'variety', when: 'Always (personality).',
    reveals: 'She craves variety. The same squad session week after week bores her, and she takes less from it.',
    manage: 'Mix up the team session. Three weeks of the same and she switches off.',
    lines: [
      '{n} asks what new thing they are doing this week. She hopes it is a new thing.',
      '{n} says she loves trying new drills. She says the old ones are "a bit Tuesday".',
      '{n} has suggested a drill where everyone plays with their eyes shut. Health and safety have said no.',
      '{n} gets bored easily, she says, apart from when things are new, or loud, or both.',
      '{n} says variety is the spice of life. She heard it on telly. She agrees with telly.',
      '{n} wants to know if they could train outside, or in the dark, or on a beach.',
      '{n} says her favourite session is the one she has not done yet.',
      '{n} likes it when training surprises her. A nice surprise, not a running surprise.',
      '{n} changes her hairstyle every week. She would like training to keep up.',
      '{n} says doing the same thing every week makes her brain go "beige".',
    ],
  },
  'variety:routine': {
    group: 'variety', when: 'Always (personality).',
    reveals: 'She likes knowing what is coming. Sticking with the same squad session suits her.',
    manage: 'She gets a little more out of a session she has done before. Chopping and changing does not help her.',
    lines: [
      '{n} likes it when training is the same as last week. She can plan her snacks.',
      '{n} has the same seat on the bus every week and would like it noted.',
      '{n} says she likes knowing what is coming. Surprises are for birthdays.',
      '{n} says the third time she does a drill is when it really starts to make sense.',
      '{n} has her kit bag packed in the same order every week. Socks on the left. Always.',
      '{n} asks what they are doing on Tuesday, so she can think about it on Monday.',
      '{n} says she likes the warm-up because it is always the same, and that is the point.',
      '{n} says when you do something lots of times, it goes into your bones.',
      '{n} has had the same breakfast every match day for two years. It is working.',
      '{n} says new drills are fine but old drills are like a cosy jumper.',
    ],
  },
  'variety:bored': {
    group: 'variety', when: 'Restless, and the squad has done the same session three weeks running.',
    reveals: 'She is bored of the same session and is getting less from it.',
    manage: 'Change the team session this week.',
    lines: [
      '{n} asks if they are doing the same drill again. She asks it in a very flat voice.',
      '{n} says she could do this week’s session in her sleep. She nearly did.',
      '{n} has started naming the cones to stay awake.',
      '{n} yawns during the warm-up and says sorry, it is not you, it is the drill.',
      '{n} says training has got a bit "groundhog day". She had to explain what that means. She is not sure either.',
      '{n} wonders if there is any chance of something new this week. Anything. She would take relay races.',
      '{n} has been doing the drill with her eyes closed to make it interesting. It has not helped the drill.',
      '{n} says she knows exactly what you are going to say next in training, and says it, word for word.',
      '{n} says training is fine but it is like watching a film you have already seen three times.',
      '{n} asks if the session plan has a page two.',
      '{n} has started practising trick shots in the queue, which is not the drill.',
      '{n} says her brain has gone on holiday during training. It did not send a postcard.',
    ],
  },

  /* =============================================================== FRIEND
     A new personality trait: some girls have a best friend in the squad and
     hate being apart from her. Together they are happier; split between the
     first team and the development group, she misses her. */
  'friend:together': {
    group: 'friend', when: 'She has a close best friend at the club, in the same group.',
    reveals: 'She and {mate} are inseparable. Being together keeps her happy.',
    manage: 'Think twice before splitting these two between the first team and the development group.',
    lines: [
      '{n} and {mate} have invented a secret handshake. It takes nine seconds and involves an elbow.',
      '{n} says she and {mate} are going to play together for ever. Possibly at the Olympics.',
      '{n} has made {mate} a birthday card. It is not {mate}’s birthday. It is just a nice card.',
      '{n} and {mate} finish each other’s sentences. And each other’s crisps.',
      '{n} says training is the best because {mate} is there.',
      '{n} and {mate} have learned the whole dance from a music video. They would like to perform it at half-time.',
      '{n} says {mate} is the best passer in the squad. {mate} says the same about {first}. They are both very sure.',
      '{n} says she would not have joined without {mate}, and would not stay without her either.',
      '{n} and {mate} have matching hairbands. And matching water bottles. And matching opinions about the referee.',
      '{n} says her favourite thing about Saturdays is the lift with {mate}.',
      '{n} says she and {mate} have a signal on court. She will not tell you what it is. It might be a wink.',
      '{n} has a photo of her and {mate} as her phone background.',
    ],
  },
  'friend:apart': {
    group: 'friend', when: 'Her best friend is in the other group (first team or development).',
    reveals: 'She misses {mate}, who is in the other group, and it is pulling her mood down.',
    manage: 'Bring them back together at the next registration window if you can.',
    lines: [
      '{n} says the first team is great, but it is not the same without {mate}.',
      '{n} keeps looking over at the other group to see what {mate} is doing.',
      '{n} says training is fine, but she has nobody to do the partner drills with. Not properly. Not like with {mate}.',
      '{n} asks if there is any chance {mate} could join her. Or she could join {mate}. Either way.',
      '{n} says she and {mate} still walk home together, but it is not the same as playing together.',
      '{n} has saved a seat for {mate} on the bus. Out of habit.',
      '{n} says she saw {mate} at break and they were both a bit sad about it.',
      '{n} says she plays better when {mate} is there. She is not sure why. She just does.',
      '{n} asks how {mate} is getting on, before you have asked her how she is.',
      '{n} says the team are nice, but {mate} is her person.',
    ],
  },

  /* ============================================================ POTENTIAL
     The shape of her ceiling, as she sees her own story. */
  'potential:late': {
    group: 'potential', when: 'A late developer (personality).',
    reveals: 'She looks ordinary now but has a very high ceiling. It comes late.',
    manage: 'Be patient. Do not judge her on this season; she may become one of your best.',
    lines: [
      '{n} says her mum was rubbish at everything until she was fifteen, and then suddenly brilliant at everything.',
      '{n} says she learned to swim much later than everyone else, and now she is the fastest in her family.',
      '{n} says she is a slow starter. At netball, at breakfast, at everything. But she gets there.',
      '{n} says her grandad says she is a "late bloomer", like his tomatoes, which are now enormous.',
      '{n} says things take her a while to get, but once she has got them, she has got them for good.',
      '{n} says she feels like she has not really started yet.',
      '{n} says she was the last in her class to ride a bike without stabilisers, and now she does wheelies.',
      '{n} says she can feel something is coming. She does not know what. Something good.',
      '{n} says she is a work in progress. A lot of progress. Eventually.',
      '{n} says her big sister was the worst in her team at fourteen and now plays for the county.',
    ],
  },
  'potential:early': {
    group: 'potential', when: 'An early developer (personality).',
    reveals: 'She is good now but near her ceiling. Others will catch her up.',
    manage: 'Enjoy her now. Do not build your future round her improving much more.',
    lines: [
      '{n} says she has always been good at sport. She was good at sport in nursery.',
      '{n} says everything came easily when she was younger, and now she has to work for it, which is new.',
      '{n} noticed some of the younger girls are catching up. She is not worried. She is a bit worried.',
      '{n} says she was the best in her year at nine, and is still quite good, and that is fine.',
      '{n} says she got good at netball fast, and has been getting good at it slowly ever since.',
      '{n} wonders if she was a child prodigy. She asks if you can be a prodigy at netball.',
      '{n} says she used to win everything at sports day. She still wins some things.',
      '{n} says people always said she was "a natural". She is starting to wonder what comes after natural.',
    ],
  },
  'potential:steep': {
    group: 'potential', when: 'A high ceiling across the board (personality).',
    reveals: 'She has a high ceiling in almost everything.',
    manage: 'A long-term investment. Training and minutes now will pay back for years.',
    lines: [
      '{n} picked up the ukulele in a weekend, and juggling in an afternoon. She is coming for netball next.',
      '{n} says she likes being good at things, and she likes getting better at them even more.',
      '{n} says she does not know how good she could be. She would like to find out.',
      '{n} says everything she tries, she ends up quite good at. Her brother finds this annoying.',
      '{n} says the more she does, the more she can do. It is a bit like a snowball.',
      '{n} asks what the next level is after this one. And the one after that.',
      '{n} says she can feel herself getting better every week, like plants in the sun.',
      '{n} says some people have a ceiling, but she thinks hers might be a skylight.',
    ],
  },

  /* ============================================================== INSIGHT
     How readily she understands the game, as against drilling skills. */
  'insight:quick': {
    group: 'insight', when: 'Quick to understand the game (personality).',
    reveals: 'Ideas and tactics land quickly with her.',
    manage: 'She will pick up understanding sessions and the team plan faster than most.',
    lines: [
      '{n} explained the zone defence to her nan using fish fingers. Her nan now gets it.',
      '{n} says she can see the pass before it happens, like the court has arrows on it.',
      '{n} has worked out what the other team are going to do. She is usually right.',
      '{n} asks why they do the drill the way they do. Then she works it out before you answer.',
      '{n} says netball is basically chess, but louder.',
      '{n} watched one video about space and now she will not stop talking about space. On the court.',
      '{n} has drawn the team plan on a napkin. It is more accurate than the real one.',
      '{n} says she likes the thinking bit of netball best.',
    ],
  },
  'insight:slow': {
    group: 'insight', when: 'Slow to understand the game (personality).',
    reveals: 'Skills come more easily to her than ideas. Understanding takes her longer.',
    manage: 'Expect understanding to grow slowly. Drills suit her better than tactics, and the team plan needs more weeks.',
    lines: [
      '{n} says she gets the passing. It is the where-to-stand bit that is tricky.',
      '{n} asks if you could explain the plan again. And maybe draw it. With arrows.',
      '{n} says she likes drills because you just do them. The thinking bits make her head go fuzzy.',
      '{n} says tactics are like the bit of maths where letters turn up. She is suspicious of it.',
      '{n} says she will get it eventually. She just needs to see it a few times.',
      '{n} says she knows where she is supposed to be. She just does not always know why.',
      '{n} says she played well on Saturday, but she is not completely sure what the plan was.',
      '{n} says her legs know what to do before her brain does. Her brain catches up later.',
    ],
  },
  'insight:epiphany': {
    group: 'insight', when: 'Prone to sudden breakthroughs (personality).',
    reveals: 'Understanding sometimes arrives for her all at once.',
    manage: 'Keep at it with her: a breakthrough can come out of nowhere.',
    lines: [
      '{n} says sometimes things just go "ping" in her head, and then she understands everything at once.',
      '{n} says she can be stuck on something for weeks and then wake up one day and just get it.',
      '{n} says her brain works like a kettle. Nothing, nothing, nothing, then suddenly, boiling.',
      '{n} says she once understood fractions in the bath. All at once. She nearly cried.',
      '{n} says she is waiting for the "ping". She can feel it coming.',
      '{n} says she does not learn slowly. She learns all at the end.',
    ],
  },

  /* ================================================================== GEM
     A bib that secretly suits her better than her own, which she has hardly
     played. The most useful hint a manager can get: {gem} names it. */
  'gem': {
    group: 'gem', when: 'A bib suits her better than her own, and she has hardly played it.',
    reveals: 'She has a hidden talent for {gem}.',
    manage: 'Try her at {gem}. If it works, talk to her about her position.',
    lines: [
      '{n} was messing about as {gem} at the end of training and was weirdly good at it.',
      '{n} says she has always secretly wondered what it would be like to play {gem}.',
      '{n} played {gem} in a game at school and everybody stopped to watch.',
      '{n} says when she watches netball on the telly, she always watches the {gem}.',
      '{n} has been copying what the {gem} does in training. Just for fun. It looks quite natural.',
      '{n} says her cousin plays {gem} and says she would be good at it. She laughed. Then she thought about it.',
      '{n} filled in for the {gem} in a warm-up game and did not want to give the bib back.',
      '{n} says {gem} looks like fun. She says it like someone who has thought about it a lot.',
    ],
  },

  /* ================================================================ EVENTS
     What happened last Saturday, with the real details: the opponent, the
     score, her goals, and what the manager did with her. Offered only the
     week after the match. Extra placeholders, filled from the match:
     {opp} the opposition, {us} and {them} the score, {goals} her goals,
     {intercepts} her interceptions, {q} the quarter (first, second, third),
     {from} and {to} the bibs she started and finished in. */
  'event:potm': {
    group: 'event', when: 'She was Player of the Match last week.',
    reveals: 'She knows she played well, and it meant a lot.',
    manage: 'A confident girl this week. Recognition lands well; it is a good moment to ask more of her.',
    lines: [
      '{n} has not taken off the Player of the Match grin since the {opp} game.',
      '{n} has told everyone she has ever met that she was Player of the Match against {opp}. Including a lollipop lady.',
      '{n} says being Player of the Match against {opp} was the best thing that has happened to her this year, and she has had a good year.',
      '{n} has asked whether there is a trophy for Player of the Match, or whether she should make one. She has started making one.',
      '{n} has read the match report from {opp} so many times she can recite it.',
      '{n} keeps saying "Player of the Match" in different accents to see which one sounds best.',
      '{n} says she is trying to be humble about the {opp} game. It is not going well.',
      '{n} says she wants to be Player of the Match again, but against somebody even better than {opp}.',
    ],
  },
  'event:shooting': {
    group: 'event', when: 'She scored 10 goals or more last week.',
    reveals: 'She is flying in front of goal.',
    manage: 'Keep her in the circle while it is going in.',
    lines: [
      '{n} has watched her {goals} goals against {opp} back eleven times.',
      '{n} scored {goals} against {opp} and has worked out that is nearly one every two minutes. She has the maths written down.',
      '{n} says the hoop against {opp} looked as big as a paddling pool.',
      '{n} has drawn {goals} little stars on her trainers, one for every goal against {opp}.',
      '{n} says she does not remember scoring {goals} against {opp}. She just remembers it going in. Over and over.',
      '{n} wants to know if {goals} is a club record. It is not. She would like it to be checked again.',
      '{n} says after the {opp} game her arm aches in a good way.',
      '{n} has told her family she scored {goals}. By Sunday, in her nan’s version, it was forty.',
    ],
  },
  'event:defending': {
    group: 'event', when: 'She made 4 interceptions or more last week.',
    reveals: 'Her defending is coming off.',
    manage: 'She is reading the game well: worth keeping her where she is.',
    lines: [
      '{n} stole the ball {intercepts} times against {opp} and is now calling herself "the thief".',
      '{n} says the {opp} shooters will be dreaming about her hands.',
      '{n} has worked out that she got {intercepts} interceptions against {opp}. She says she could have had more, which is very her.',
      '{n} says intercepting is the best feeling in netball. She felt it {intercepts} times on Saturday.',
      '{n} says she could see where every {opp} pass was going before it went. She would like that to happen every week.',
      '{n} has been practising her "sorry, that is mine" face since the {opp} game.',
    ],
  },
  'event:bigWin': {
    group: 'event', when: 'Won by 10 or more last week.',
    reveals: 'She enjoyed the big win.',
    manage: 'A happy week. Front-runners in particular will be flying.',
    lines: [
      '{n} is still enjoying the {us}–{them} against {opp}. She says she might frame the score.',
      '{n} says the {opp} game felt like a dream where everything goes right.',
      '{n} has made the {us}–{them} her phone background.',
      '{n} says they were so far ahead against {opp} that she started to feel a bit sorry for them. Briefly.',
      '{n} wants every match to be like {opp}. She says she would get used to it.',
      '{n} says the singing on the bus after {opp} could be heard from space.',
    ],
  },
  'event:heavyLoss': {
    group: 'event', when: 'Lost by 10 or more last week.',
    reveals: 'The heavy defeat is still with her.',
    manage: 'How hard it lands depends on her. A fierce girl needs something to aim at; a nervy one needs reassurance.',
    lines: [
      '{n} would rather not talk about {opp}. She would rather not think about {opp}. She is thinking about {opp}.',
      '{n} says {them}–{us} against {opp} felt like being run over by a very polite bus.',
      '{n} says {opp} were good, and she does not want to say how good.',
      '{n} has decided the {opp} match did not happen. She is sticking to it.',
      '{n} says she learned a lot against {opp}, mostly about losing.',
      '{n} says the {opp} game was a long hour. A long, long hour.',
    ],
  },
  'event:narrowLoss': {
    group: 'event', when: 'Lost by three goals or fewer last week.',
    reveals: 'The near miss is bothering her.',
    manage: 'She knows they were close. A fierce girl will be furious; most will want to go again.',
    lines: [
      '{n} is still thinking about the last minute against {opp}. She has replayed it so many times it has worn out.',
      '{n} says losing {us}–{them} to {opp} is worse than losing by twenty, because you can taste it.',
      '{n} says one more goal against {opp} and everything would be different. She has worked out which one.',
      '{n} wants a rematch against {opp}. Tomorrow. She has already asked the fixtures secretary.',
      '{n} says they were so close against {opp} that it does not count as a loss. It does count. She knows.',
      '{n} keeps saying "if only" about the {opp} game, and then not finishing the sentence.',
    ],
  },
  'event:narrowWin': {
    group: 'event', when: 'Won by three goals or fewer last week.',
    reveals: 'She loved, or survived, the tight finish.',
    manage: 'Listen to how she talks about it: a nervy girl found it hard, a battler or leader loved it.',
    lines: [
      '{n} says the end of the {opp} game took three years off her life, and she would do it again.',
      '{n} has not stopped talking about the last two minutes against {opp}. Nobody else has either.',
      '{n} says beating {opp} {us}–{them} was the best and worst feeling at the same time.',
      '{n} says her heart was going so fast against {opp} she could hear it over the whistle.',
      '{n} says close wins are the best wins, and the {opp} game proves it.',
      '{n} says she could not watch the last minute against {opp}. She was playing in it.',
    ],
  },
  'event:takenOff:minds': {
    group: 'event', when: 'Taken off at a quarter break last week, and she minds.',
    reveals: 'She did not want to come off, and she noticed.',
    manage: 'Explain, or give her the full match next time. Ambitious and fierce girls mind this most.',
    lines: [
      '{n} is still a bit cross you took her off after the {q} quarter against {opp}.',
      '{n} would like to know what she did wrong in the {q} quarter against {opp}. She has been through it frame by frame.',
      '{n} says she had loads left in her legs when you took her off against {opp}. Loads.',
      '{n} says she watched the rest of the {opp} game from the bench with her arms folded, and her arms are still a bit folded.',
      '{n} says coming off after the {q} quarter felt like being sent to bed before the end of the film.',
      '{n} asks, very calmly, why she came off against {opp}. The calm is doing a lot of work.',
      '{n} has decided to play so well this week that you will not dare take her off.',
      '{n} says she was just getting going against {opp} when the {q} quarter ended. And so was she, apparently.',
    ],
  },
  'event:takenOff:fine': {
    group: 'event', when: 'Taken off at a quarter break last week, and she does not mind.',
    reveals: 'She was happy to come off and share it round.',
    manage: 'Nothing to fix. She is relaxed about her minutes.',
    lines: [
      '{n} says coming off after the {q} quarter against {opp} was fine. She got to sit next to the oranges.',
      '{n} says she enjoyed watching the end of the {opp} game. It is nice to see it from the outside sometimes.',
      '{n} says it was only fair someone else had a go against {opp}. She is very fair.',
      '{n} says she was tired after the {q} quarter anyway, and the bench was very comfortable.',
      '{n} cheered so loudly from the bench against {opp} that she lost her voice. She calls it "still contributing".',
      '{n} says she does not mind coming off. She minds missing the snacks, and she did not.',
    ],
  },
  'event:dropped': {
    group: 'event', when: 'Available last week, did not play, and played the week before.',
    reveals: 'She was left out and she noticed.',
    manage: 'Tell her why, or put her back in. A specialist or ambitious girl takes it hardest.',
    lines: [
      '{n} watched the whole of the {opp} game from the bench. She would like to know what changed.',
      '{n} says she brought her kit to {opp} and it did not get dirty. She has never been so sad about clean kit.',
      '{n} wonders if she did something wrong in training, because she did not get on against {opp}.',
      '{n} says she knows she cannot play every week. She would just like to know which weeks.',
      '{n} has been going over last week in her head, trying to work out why she did not play against {opp}.',
      '{n} says the bench was very nice against {opp}. She hopes not to see it again soon.',
      '{n} says not playing against {opp} was the longest hour of her life, and she has been to a recorder concert.',
      '{n} asks if being left out against {opp} was a one-off. She asks it twice.',
    ],
  },
  'event:cameOn': {
    group: 'event', when: 'Started on the bench last week and came on at a quarter break.',
    reveals: 'She got her chance off the bench.',
    manage: 'Note how she talks about it: some love being the spark off the bench, others want to start.',
    lines: [
      '{n} says coming on in the {q} quarter against {opp} was like being let out at playtime.',
      '{n} says she had been warming up so long against {opp} that she was basically toast when she came on.',
      '{n} says she wanted to make a difference when she came on against {opp}. She thinks she did. She would like you to confirm.',
      '{n} says coming on against {opp} was great, but starting would be greater.',
      '{n} has decided she is the team’s secret weapon. She was a bit less secret against {opp}.',
      '{n} says she was so excited to come on against {opp} that she forgot to take her jumper off.',
    ],
  },
  'event:movedBib': {
    group: 'event', when: 'Played more than one bib last week.',
    reveals: 'She was moved between bibs during the match.',
    manage: 'Adaptable girls enjoy it; specialists and willing girls would rather stay put.',
    lines: [
      '{n} started at {from} and finished at {to} against {opp}, and would like to know which one she is.',
      '{n} says swapping from {from} to {to} against {opp} made her brain do a forward roll.',
      '{n} says {from} to {to} in one match is a lot of bibs for one girl.',
      '{n} says being moved from {from} to {to} against {opp} was either very exciting or very confusing. She is still deciding which.',
      '{n} says she enjoyed being {to} against {opp}, once she had worked out where she was standing.',
      '{n} says that against {opp} she was {from}, then {to}, and by the end she was mostly just tired.',
    ],
  },

  /* ============================================================ MILESTONES */
  'milestone:quarters': {
    group: 'milestone', when: 'Passed 50, 100, 150… quarters for the club last week.',
    reveals: 'She has been here a long time, and she is proud of it.',
    manage: 'A loyal girl. Worth marking.',
    lines: [
      '{n} played her {count}th quarter for the club against {opp}. She would like a cake. A small one is fine. A big one is better.',
      '{n} has worked out she has now played {count} quarters for the club. That is a lot of orange slices.',
      '{n} says {count} quarters for the club is a milestone, and milestones need celebrating, ideally with a party.',
      '{n} has passed {count} quarters for the club. She says she remembers her first one. She was terrified.',
      '{n} says {count} quarters means she has been part of this club for ages, and she would not have it any other way.',
      '{n} wants to know if anyone has played more than {count} quarters for the club, and if so, who, and how to catch them.',
    ],
  },
  'milestone:birthday': {
    group: 'milestone', when: 'Her birthday came over the break before this season.',
    reveals: 'She has just had a birthday.',
    manage: 'Nothing to fix. A nice thing to know.',
    lines: [
      '{n} turned {age} over the break and says she already feels much wiser.',
      '{n} is {age} now and would like that taken into account in all future decisions.',
      '{n} had a birthday cake shaped like a netball. It was mostly icing. It was perfect.',
      '{n} turned {age} and got a new pair of trainers. They are her fastest pair yet, she says.',
      '{n} says {age} is going to be her year.',
      '{n} has turned {age} and has been reminding everyone, in case they forgot to say happy birthday.',
      K('{n} turned {age} and had a sleepover. Nobody slept. It was a success.'),
      A('{n} turned {age} and says she is officially too old for a cake with candles. She had one anyway.'),
    ],
  },
};

/* Every line, for tests and tuning. */
export function linesOf(entry) {
  return entry.lines.map((l) => (typeof l === 'string' ? { t: l, age: null } : l));
}


/* THE REPLIES. When the coach answers a check-in, she reacts, and how she
   reacts says whether the answer suited her. Keyed by the reply and how it
   landed. {first} is her first name. Same rule on order as above: add lines at
   the end. */
export const REPLY_DB = {
  'reply:reassure:comforted': {
    when: 'Reassured, and it was what she needed.',
    reveals: 'Comfort works with her right now.',
    lines: [
      '{first} lets out a long breath and says thanks. She looks lighter.',
      '{first} smiles properly for the first time today.',
      '{first} says that helps. She means it.',
      '{first} nods, and stands up a bit straighter.',
      '{first} says it is nice to hear somebody say it.',
      '{first} goes quiet, then says she will be alright. She sounds like she believes it.',
      '{first} says she was worried you thought she was rubbish. She looks very relieved.',
      '{first} gives you a thumbs up and jogs off, a little faster than she arrived.',
    ],
  },
  'reply:reassure:patronised': {
    when: 'Reassured, when she did not want or need it.',
    reveals: 'She does not want to be handled gently. She wants to be taken seriously.',
    lines: [
      '{first} looks at you like you have told her she is made of glass.',
      '{first} says she does not need a pep talk, thanks. She needs the ball.',
      '{first} says "I know I’m fine," and goes slightly pink.',
      '{first} says she is not a baby. She says it nicely. Mostly.',
      '{first} raises an eyebrow and says she was not worried in the first place.',
      '{first} says she does not need cheering up, she needs something to do.',
      '{first} thanks you in a voice that means "please stop".',
      '{first} says reassurance is for people who are worried, and walks off not being worried.',
    ],
  },
  'reply:reassure:polite': {
    when: 'Reassured; it did no harm and not much good.',
    reveals: 'Nothing much either way.',
    lines: [
      '{first} says thanks, and goes back to what she was doing.',
      '{first} nods politely.',
      '{first} says "cool", which could mean anything.',
      '{first} smiles and says she knows. She was fine anyway.',
      '{first} says that is nice of you, and asks about the orange squash.',
      '{first} shrugs, in a friendly way.',
    ],
  },
  'reply:challenge:fired': {
    when: 'Challenged, and she loved it.',
    reveals: 'She rises to a challenge. Setting her a target works.',
    lines: [
      '{first}’s eyes light up. She asks if she can start now.',
      '{first} says "watch me", and you believe her.',
      '{first} cracks her knuckles. Nobody knows where she learned that.',
      '{first} says challenge accepted, and shakes your hand very firmly.',
      '{first} grins like you have just given her a present.',
      '{first} says that is exactly what she wanted to hear, and jogs off to start a drill nobody asked for.',
      '{first} writes it on her hand so she does not forget.',
      '{first} says she will do it, and then do it again, to be sure.',
    ],
  },
  'reply:challenge:crushed': {
    when: 'Challenged, when she was too low or too nervous for it.',
    reveals: 'Pressure is the last thing she needs at the moment.',
    lines: [
      '{first} goes very quiet and looks at her shoes.',
      '{first} says she is already trying her best, and her voice wobbles a bit.',
      '{first} nods, but she looks like she has been handed a very heavy bag.',
      '{first} says okay. It is the smallest okay you have ever heard.',
      '{first} says she does not think she can, and walks off before you can answer.',
      '{first} bites her lip and says she will try. She does not look like she will enjoy trying.',
      '{first} says everyone always wants more from her, and goes to sit down.',
      '{first} says she was hoping you might say something nice.',
    ],
  },
  'reply:challenge:unbothered': {
    when: 'Challenged, when she is not that bothered about climbing.',
    reveals: 'Targets do not move her. She is here for other reasons.',
    lines: [
      '{first} says that sounds like a lot of effort, and asks who is bringing snacks on Saturday.',
      '{first} says she will see. She will not see.',
      '{first} smiles and says she is happy as she is, thanks.',
      '{first} says she does not really do targets. She does netball.',
      '{first} nods, then asks if anyone has seen her hairband.',
      '{first} says that is a very good idea, for someone.',
    ],
  },
  'reply:challenge:thinks': {
    when: 'Challenged; she took it on board.',
    reveals: 'She heard it. Neither fired up nor knocked back.',
    lines: [
      '{first} says she will think about it.',
      '{first} nods slowly, like she is filing it away.',
      '{first} says fair enough.',
      '{first} says she will give it a go, and sounds like she might.',
      '{first} says okay, and looks thoughtful for a while.',
      '{first} asks what exactly you mean. Then she says right, and goes.',
    ],
  },
  'reply:joke:laughs': {
    when: 'A joke, and it landed.',
    reveals: 'She is in a good place, and a bit of fun is the way in with her.',
    lines: [
      '{first} laughs so hard she has to sit down.',
      '{first} snorts, then pretends she did not.',
      '{first} groans at your joke, which is how you know she loved it.',
      '{first} says that was terrible, and tells it to three people.',
      '{first} laughs and tells you a worse one.',
      '{first} giggles all the way through the warm-up.',
      '{first} says you are not as funny as you think. She is still smiling.',
      '{first} does an impression of you telling the joke. It is better than yours.',
    ],
  },
  'reply:joke:notNow': {
    when: 'A joke, when she was not in the mood.',
    reveals: 'She wanted to be taken seriously. Something is bothering her.',
    lines: [
      '{first} does not laugh. Not even a little.',
      '{first} says she was being serious, actually.',
      '{first} gives you a look that could stop a clock.',
      '{first} says "ha", flatly, and walks off.',
      '{first} says it is fine for you to joke, it is not you on the bench.',
      '{first} says she does not really feel like laughing this week.',
      '{first} smiles with her mouth only.',
      '{first} says that is funny, in the voice people use when something is not.',
    ],
  },
  'reply:joke:politeLaugh': {
    when: 'A joke; a polite laugh.',
    reveals: 'Nothing much either way.',
    lines: [
      '{first} laughs politely, the way you laugh at a grown-up’s joke.',
      '{first} smiles and says "good one", kindly.',
      '{first} says she has heard that one before. She laughs anyway.',
      '{first} does a small laugh and a big nod.',
      '{first} says she will tell her dad that one. He likes bad jokes.',
      '{first} chuckles, then asks what time training finishes.',
    ],
  },
  'reply:leave:relieved': {
    when: 'Left there, and she was glad of it.',
    reveals: 'She does not need fuss. She gets on with it.',
    lines: [
      '{first} nods and gets on with it. That suits her.',
      '{first} seems pleased not to have to talk about it.',
      '{first} gives you a quick smile and goes.',
      '{first} says right, then, and is off to the warm-up.',
      '{first} appreciates a coach who does not make a fuss.',
      '{first} is already back at the drill before you have turned round.',
    ],
  },
  'reply:leave:unheard': {
    when: 'Left there, when she wanted to be listened to.',
    reveals: 'She had something to say and you did not pick it up.',
    lines: [
      '{first} waits a moment, as if there was more, then goes.',
      '{first} looks a bit disappointed you did not ask anything else.',
      '{first} says "okay then", quietly, and walks off.',
      '{first} opens her mouth to say something, then closes it again.',
      '{first} says never mind, which usually means mind.',
      '{first} goes back to her friends and you hear her say "told you".',
      '{first} looks at you for a second longer than she needs to.',
      '{first} says she did not think you would want to talk about it anyway.',
    ],
  },
  'reply:leave:shrug': {
    when: 'Left there; nothing lost.',
    reveals: 'Nothing much either way.',
    lines: [
      '{first} heads off to the warm-up.',
      '{first} says see you on Saturday.',
      '{first} goes back to her water bottle.',
      '{first} gives a little wave and goes.',
      '{first} says okay, and that is that.',
      '{first} wanders off, humming.',
    ],
  },
};
