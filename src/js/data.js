// Static game data: names, places, dialogue pools, interrogation motives.

export const FIRST_F = ['Ada', 'Mira', 'Lena', 'Rosa', 'Iris', 'Nadia', 'Clara', 'June', 'Hana', 'Elena', 'Maya', 'Sofia', 'Vera', 'Talia', 'Nora', 'Lucia', 'Greta', 'Amara', 'Esme', 'Wren', 'Celia', 'Ines', 'Yara', 'Olga', 'Petra', 'Ruth', 'Delia', 'Kira', 'Fern', 'Margo', 'Selma', 'Ivy', 'Lorna', 'Agnes', 'Beatrix', 'Dora', 'Edith', 'Mabel', 'Pearl', 'Rina', 'Sunny', 'Tess', 'Una', 'Zoe', 'Aiko', 'Noor', 'Leila', 'Freya', 'Aaliyah', 'Bianca', 'Carmen', 'Dalia', 'Eun-ji', 'Farah', 'Gemma', 'Hira', 'Ingrid', 'Jasmin', 'Kalani', 'Mei', 'Nkechi', 'Oona', 'Priya', 'Quinn', 'Rania', 'Saoirse', 'Tamsin', 'Uma', 'Valentina', 'Wanjiru', 'Ximena', 'Yuki', 'Zainab', 'Anouk', 'Birgit', 'Constance', 'Dagny', 'Elif', 'Fatou', 'Giulia', 'Hoa', 'Ilse', 'Jun', 'Keira', 'Lidia', 'Marisol', 'Odette', 'Paz', 'Rosalind', 'Svetlana', 'Thandiwe', 'Ula', 'Vesna', 'Willa'];
export const FIRST_M = ['Elias', 'Marcus', 'Tomas', 'Victor', 'Owen', 'Felix', 'Hugo', 'Ivan', 'Jonah', 'Kai', 'Leon', 'Milo', 'Nico', 'Oscar', 'Pavel', 'Rafael', 'Silas', 'Theo', 'Abel', 'Bruno', 'Cyrus', 'Dmitri', 'Ezra', 'Gideon', 'Henrik', 'Isaac', 'Joel', 'Karl', 'Luca', 'Mateo', 'Nathan', 'Otto', 'Quinn', 'Ronan', 'Saul', 'Tobias', 'Walter', 'Yusuf', 'Arthur', 'Bernard', 'Cecil', 'Desmond', 'Edgar', 'Frank', 'Harold', 'Kenji', 'Omar', 'Rhys', 'Ahmed', 'Bastian', 'Cormac', 'Dario', 'Emeka', 'Fabian', 'Gustav', 'Hamza', 'Idris', 'Jakob', 'Kwame', 'Lorenzo', 'Matteo', 'Nikolai', 'Olusegun', 'Pedro', 'Rashid', 'Sven', 'Tariq', 'Umar', 'Viktor', 'Wei', 'Xavier', 'Yosef', 'Zoltan', 'Anselm', 'Bao', 'Caspian', 'Diego', 'Einar', 'Florin', 'Goran', 'Hiro', 'Ibrahim', 'Jomo', 'Kofi', 'Laszlo', 'Malik', 'Nils', 'Oren', 'Pim', 'Rafferty', 'Stellan', 'Teodor', 'Ulric', 'Vasco', 'Wendell'];
export const LAST = ['Adler', 'Becker', 'Calder', 'Dorsey', 'Ellison', 'Farrow', 'Garner', 'Hale', 'Ibarra', 'Jansen', 'Keller', 'Lindqvist', 'Moreau', 'Novak', 'Okafor', 'Petrov', 'Quint', 'Ramos', 'Sato', 'Thorne', 'Ulrich', 'Varga', 'Whitlock', 'Xu', 'Young', 'Zeller', 'Ashby', 'Brandt', 'Castillo', 'Duval', 'Esposito', 'Fischer', 'Grady', 'Holloway', 'Iwata', 'Kowalski', 'Lowell', 'Mendez', 'Nakamura', 'Orlov', 'Pryce', 'Reyes', 'Sorensen', 'Tanaka', 'Vance', 'Weller', 'Abara', 'Bishop', 'Crane', 'Drummond', 'Fenwick', 'Hartley', 'Kaur', 'Marsh', 'Osei', 'Pike', 'Rourke', 'Stroud', 'Voss', 'Wilde', 'Achterberg', 'Balogun', 'Cardenas', 'Dimitriou', 'Eriksen', 'Fujimoto', 'Gallagher', 'Haddad', 'Ivanova', 'Jovanovic', 'Kim', 'Larsen', 'Mbeki', 'Nguyen', 'Oyelaran', 'Park', 'Quiroga', 'Rahman', 'Silva', 'Takahashi', 'Ugarte', 'Vasquez', 'Wojcik', 'Yilmaz', 'Zhou', 'Abernathy', 'Blackwood', 'Corrigan', 'Delacroix', 'Everhart', 'Fairweather', 'Greaves', 'Hollins', 'Ironside', 'Kettering', 'Lockwood', 'Mallory', 'Northcott', 'Oakes', 'Pennington', 'Ravensworth', 'Sallow', 'Thistlewood', 'Underhill', 'Vale', 'Winterbourne', 'Ashdown', 'Coldwell', 'Embers'];
export const ORIGINS = ['Rustwater', 'New Dunmore', 'Ashfield Camp', 'Saltmarsh', 'Copperline', 'Greyhaven Ruins', 'Fort Kettle', 'Hollow Creek', 'Ironbridge', 'Pale Reach', 'Cinder Flats', 'Northgate', 'Bramble Hill', 'Sunken Mile', 'Old Harbor', 'Redwater Station', 'Thornfield', 'Dustbowl Market', 'Lantern Point', 'Millbrook'];
export const OCCUPATIONS = ['Nurse', 'Electrician', 'Teacher', 'Mechanic', 'Farmer', 'Clerk', 'Cook', 'Welder', 'Pharmacist', 'Engineer', 'Carpenter', 'Courier', 'Librarian', 'Plumber', 'Seamstress', 'Driver', 'Medic', 'Radio Operator'];
export const PURPOSES = [
  'The water at our camp went bad. I need somewhere safe.',
  'Raiders burned my settlement. I have nowhere else to go.',
  'My sister made it in last year. I want to be with her.',
  'I heard the Haven needs workers. I can work.',
  'The storms are getting worse out there. Please.',
  "I've been walking for nine days. I just want to sleep somewhere safe.",
  "I'm a trained medic. I can be useful in there.",
  'My caravan was attacked. I was the only one who got away.',
  "My husband didn't make it through the fever. It's just me now.",
  'I buried my mother at the crossroads two days ago. She made me promise to come here.',
  'Raiders hit our farm. My brother was killed holding the door so I could run.',
  "My best friend and I set out together. She didn't make it past the river.",
  "There's no food left in the eastern towns.",
  'The radiation counts keep climbing back home.',
  'I want my kids to grow up somewhere with walls.',
  'I was told this is the last safe city.',
  "Our well ran dry three weeks ago. We've been drinking rainwater.",
  'The militia took everything we had. There is nothing to go back to.',
  "I can fix generators, pumps, radios. Anything with wires.",
  'My husband is already inside. They said I could join him.',
  "I'm a teacher. Children need teachers, even now.",
  "The sickness reached our town. I left before it got me.",
  "I don't want much. A bed and four walls.",
  "Honestly? I'm tired of being afraid every night.",
  'I used to farm. I can grow food in your hydroponics.',
  'A radio broadcast said the Haven was taking people in.',
  'The bridge at Ironbridge collapsed. We were cut off for months.',
  "I've got nobody left out there. Nobody.",
  "I'm a cook. I can make anything taste like something.",
  'My mother told me to come here before she passed.',
  "The traders stopped coming. That's how you know a town is dying.",
];

export const GREETINGS = [
  'Hello...', 'Is this the way in?', 'Please, I need to get inside.', "I've got my papers.", 'Evening, officer.', "I hope I'm not too late.", 'Hi. Here you go.',
  'Hello? Can you hear me through this thing?', "Finally. I didn't think this place was real.", 'Good... morning? I lost track of time.', 'Is the line always this long?',
  "Officer. I've come a long way.", "Please tell me I'm in the right place.", 'Hey. Uh, hi.', "I was told to report here.", 'Is it safe in there? Really safe?',
  "Hi there. Sorry, I'm a bit of a mess.", "Hello, sir. Or ma'am. Sorry, the glass.", 'Thank god, a real person.', "Don't shoot, I'm friendly.",
];
export const HANDOVER = [
  'Here is my ID.', 'This is all I have.', 'My card.', "Here. It's a bit worn.", 'Here you go, officer.', 'Careful, it is the only one I have.',
  'It got wet once, sorry.', "Here. Everything's on there.", 'Do you need anything else?', 'My papers, as asked.', "Here. I've kept it safe the whole way.",
];
export const NAME_HESITATE = ['Uh... ', 'It is... ', 'Um, ', 'My name? ', '', 'Right, it is ', 'Oh, uh, '];
export const NO_CONTRABAND = ['No, nothing.', 'Nothing like that.', 'Just my clothes.', 'No, sir.', 'No. I swear.', 'Only what I am wearing.', "Nothing. You can check.", "No. I traded everything for food.", "Nope. Nothing dangerous."];
export const NO_CONTRABAND_LIE = ['N-no. Nothing.', 'Nothing. Why?', 'No... nothing at all.', 'What? No.', "Why would I carry anything?", 'Of course not.', "No, no. Definitely not."];
export const NO_BITE = ["No. I've been careful.", 'Never.', 'No, nothing like that.', "I'm healthy, I promise.", 'No bites. No scratches.', "I stayed away from the dead zones.", "No. I'd know."];
export const NO_BITE_LIE = ['No... why would you ask that?', "I-I'm fine.", 'No. Can we hurry this up?', "It's nothing. Just tired.", "It's a rash. Just a rash.", "I'm not sick. I'm not."];

// favor-aware reaction pools: { neutral, friendly, hostile }
export const REACT = {
  stripStart: ['Do I really have to...?', 'Okay... okay.', "It's freezing in here.", 'Fine. Just be quick.', '...Alright.'],
  confiscate: { neutral: ['Hey, I need that!', 'Fine. Take it.', "That's for protection!", 'Come on...', "It's not what it looks like."], friendly: ['I understand. Rules are rules.', "Okay. I trust you.", 'Fair enough.'], hostile: ['Thief!', "Of course you'd take it.", "You're enjoying this, aren't you?"] },
  returnItem: { neutral: ['Thank you.', 'Thanks. That means a lot.', 'Oh, good.'], friendly: ['Thank you so much!', "You're kind. Thank you.", 'I was so worried about that.'], hostile: ['Finally.', 'Took you long enough.'] },
  burn: { neutral: ['Those are my only clothes!', "Wait - you're burning it?", 'Oh no...', 'Was it that bad?'], friendly: ["If you say so... I trust you.", 'Better safe, I guess.'], hostile: ["Unbelievable.", 'You just burn whatever you like?', "I'll freeze because of you."] },
  hoseStart: ['Ah! ...Oh. It is warm.', 'Whoa - hey! ...okay, that is actually nice.', 'Hey!', 'Ack! Warn me next time!', 'Eek! ...huh, warm water.', 'Gah! At least it is warm.', 'Oh! That is... warmer than I expected.', 'Mm. Warm water. I forgot what that felt like.'],
  hoseDressed: ['Hey! I am still dressed!', 'My clothes! What are you doing?!', 'Seriously? I have not even undressed yet!', 'Stop it! You are soaking everything!', 'Is this part of the procedure?!', 'Ugh, now it is all wet and heavy.', 'Hey - cut that out!'],
  hoseDressedAgain: ['I just got my clothes back!', 'Oh, come on - they were finally dry!', 'Really? Again?!', 'What is wrong with you?', 'Now I have to walk around soaking wet!', 'Was that necessary?'],
  bathStart: ['A bath? A real bath?', 'Lie down in there? Okay...', 'I have not had a bath in years.', 'In the tub? Right now?', 'Is that... for me?'],
  bathExpect: ['A bath. I heard about this part.', 'In I go, then.', 'Okay. Into the tub.', 'They said there would be a bath.'],
  // once the water is rising around them
  bathWater: ['Oh. Warm water... this is nice.', 'Ahh... it is warm.', 'Mm. That is the right temperature.', 'Oh, that is hot! ...No, it is fine. It is good.', 'Warm... I forgot what this feels like.', 'Ooh, a little cold at first. Better now.', 'This is nice. Really nice.'],
  showerStart: ['Whoa - from above!', 'Ah! ...oh, that is warm.', 'A shower! Okay, okay.', 'Eek! Warn me next time!'],
  hoseExpect: ['Warm water. I have dreamed about this.', 'Go ahead. I am ready.', 'Ahh. That is nice and warm.', 'Mm, warm. Thank you.', 'Okay, scrub away.', 'First hot water in months.'],
  // sent from the window to decontamination
  whereGo: ['Okay. Where do I go?', 'Which way?', 'Through there?', 'Where now?', 'Uh... which door?', 'Where are you sending me?', 'Is it that door?', 'Okay... then what?', 'Decon? What is that?', 'Do I just follow the corridor?', 'Wait, where do I go now?', 'And now?'],
  whereGoExpect: ['Decontamination, right? I know the drill.', 'Down the corridor. Got it.', 'Wash room. I heard about this.', 'Alright. Strip and wash, yes?', 'I know where to go. Thank you.', 'Here we go, then.', 'They told us about this part at camp.'],
  // first piece of clothing comes off
  stripSurprise: ['Wait, you want me to undress?!', 'Everything? You are serious?', 'Nobody said anything about this!', 'Here? In front of you?', 'Is this really necessary?', 'What - my clothes too?', 'Hold on, hold on. All of it?'],
  stripExpect: ['I know, I know. Clothes off.', 'Standard procedure, right? Go ahead.', 'I heard you would do this. Fine.', 'Let us get it over with.', 'I figured this was coming.', 'Go on. I am used to checkpoints.'],
  removeExpect: ['Here.', 'Next one.', 'There you go.', 'Mm-hm.', 'Okay.', 'Careful with that one.', 'Take it.', 'That one is pretty dirty, sorry.'],
  hoseFace: ['Pfft - my face!', 'Mmph!', 'Hey, watch it!', 'Not the eyes!', 'I can\'t breathe!'],
  flashlight: ['Ow, my eyes!', 'Hey, that is bright!', 'Could you not?', 'Ugh, I am seeing spots.'],
  armsUp: ['Like this?', 'Okay.', 'Sure.', 'Arms up, got it.', 'How long do I hold this?'],
  armsDown: ['Thanks.', 'Phew.', 'Okay.'],
  turn: ['Turning around.', 'Okay.', 'Like this?', 'This way?'],
  dressed: { neutral: ['Finally. Thank you.', 'Much better.', 'Ah, warm clothes.'], friendly: ['Thank you, really.', 'You have been kind.', 'Warm at last!'], hostile: ['About time.', 'Whatever.'] },
  admit: { neutral: ['Thank you! Thank you so much!', "I'm really in?", 'Finally... safe.', 'Thank you, officer.'], friendly: ["You're a good person. I won't forget this.", 'Thank you for treating me like a human.', 'I hope we meet again inside!'], hostile: ['Took long enough.', 'Great. Can I go now?', "Don't expect a thank you."] },
  admire: ['You saved my life. I mean it.', 'I would have died out there. Thank you, for everything.', "I'll tell everyone inside what you did for me.", "You didn't give up on me. Thank you."],
  deny: { neutral: ['No! Please!', "You can't do this!", 'Please, I have nowhere to go!', "You'll regret this."], friendly: ["I... I thought you were on my side.", 'Please... reconsider. Please.'], hostile: ["You'll pay for this.", 'I hope you rot in there.', 'Monster.'] },
  tank: { neutral: ["A tank? What's wrong with me?", 'Is it serious?', "I don't want to go in there...", 'Will I be okay?'], friendly: ["If you think it is best... okay.", 'Please look after me.'], hostile: ['You are locking me in a tube?!', 'This is insane.'] },
  interro: { neutral: ['Questioning? For what?', 'I can explain!', 'This is a mistake.', 'Wait, wait...'], friendly: ["I'll tell them everything, I promise.", 'Okay... I understand.'], hostile: ["You're making a big mistake.", 'I knew it. You never believed me.'] },
  release: ['I feel... better.', 'How long was I in there?', 'Thank you, doctor.', 'My head is so clear now.', 'Am I cured? Really?'],
  // clothing removal, by category (f = women, m = men)
  remove: {
    accessory: ['Here.', 'Careful with those.', 'Sure, take it.', "Don't lose that."],
    glasses: ['Careful, I can barely see without them.', "Don't scratch them, please.", 'Everything is blurry now.'],
    hat: ['There you go.', 'My hair is a mess under there.'],
    gloves: ['Here.', 'My hands are freezing now.'],
    shoes: ['Finally, these were killing me.', 'Sorry about the smell.', 'Mind the mud.', 'There.'],
    socks: ['The floor is so cold.', 'Brr. Okay.', 'Ugh, these were soaked.'],
    outer: ['Here. It is heavy.', 'Careful, it is old.', 'Okay, take it.'],
    top_f: ["Do I have to? ...Okay. Please don't stare.", "This is... really embarrassing.", "Can you at least look away for a second?", "Oh god. Okay. Okay."],
    top_m: ['Fine.', 'Here.', "It's cold in here, you know."],
    bottom_f: ["My {bottom} too? Seriously...", "Please... this is humiliating.", "Don't look. Please don't look.", "I can't believe this..."],
    bottom_m: ['Really? ...Fine.', "This is awkward.", 'Okay, okay. No laughing.'],
    onepiece_f: ["That's... all I'm wearing.", "Please, make it quick. I'm begging you.", "I feel so exposed..."],
    onepiece_m: ["That's everything I've got on.", 'Really? Alright...'],
    last: ["...Happy now?", "Is that everything? I'm freezing.", "Please just get this over with.", "I've never felt so exposed."],
  },
};
// tank patients and questions are interspersed with idle chatter while waiting
export const IDLE_CHATTER = ['How much longer?', 'Is it always this chilly in here?', 'Do you get many people through here?', '...', 'I could really use some water.', 'Nice place. Very... clean.'];

// interrogation replies (by outcome) and a complaint when hosed far too long
export const OVERHOSE = ['Are you done yet?! My skin is going wrinkly!', 'I think I am clean now. Very clean.', 'Enough! Please!'];

// Personality-specific lines. When a visitor's personality has lines for a moment, they are used
// most of the time; otherwise the general pools above apply.
export const TRAIT_LINES = {
  friendly: {
    greet: ['Hi there! Long day for you too?', 'Hello, officer. Nice to see a friendly face.', 'Hey! I made it. I actually made it.'],
    whereGo: ['Down there? Great, thanks!', 'Okay! Lead the way. Well, point the way.', 'Thanks for being patient with me.'],
    strip: ['Ha, okay. I guess we are getting to know each other.', 'Sure, sure. You have a job to do.', 'No problem. Rules are rules, right?'],
    hose: ['Oh, that is lovely and warm!', 'Ahh. I could stand here all day.', 'This is the nicest thing that has happened all week.'],
    dressed: ['Thank you, really. You have been kind.', 'Clean clothes! You are a hero.'],
    admit: ['Thank you so much! I hope I see you around inside!', 'You are the best. Really.'],
    deny: ['Oh. Oh no. I... I thought we were getting along.', 'Please, is there nothing you can do?'],
    tank: ['Okay. If you think it is best, I trust you.', 'Will you come and check on me?'],
    chatter: ['So how long have you worked here?', 'Do you get to go inside after your shift?', 'I hear they have real apples in the Haven.', 'You must meet all sorts here.'],
  },
  calm: {
    greet: ['Good day.', 'Hello. Here is my card.', 'Evening, officer.'],
    whereGo: ['Understood.', 'Alright. That way.', 'Very well.'],
    strip: ['Of course.', 'I understand. Go ahead.', 'Take your time.'],
    hose: ['Mm. That is fine.', 'Warm. Thank you.'],
    admit: ['Thank you. I appreciate it.', 'Good. Thank you, officer.'],
    deny: ['I see. I hope you know what you are doing.', 'That is... disappointing.'],
    chatter: ['It is quieter in here than I expected.', 'Take your time. I am in no hurry.'],
  },
  shy: {
    greet: ['H-hello...', '...Hi. Here.', 'Um. Hello.'],
    whereGo: ['O-okay...', 'That way? ...Okay.', '...Alright.'],
    strip: ['Do I... do I really have to?', 'Please... do not look too much.', 'Okay... okay. I can do this.'],
    hose: ['Eep!', 'Ah... warm...', '...thank you.'],
    dressed: ['Th-thank you...', 'Oh thank goodness.'],
    admit: ['R-really? Thank you...', '...Thank you. So much.'],
    deny: ['...Oh.', 'Please... I have nowhere else...'],
    chatter: ['...', 'Um... sorry.', '...is it always this quiet?'],
  },
  nervous: {
    greet: ['H-hello! Is - is everything okay? Here, my card!', 'Hi, hi. Sorry, I am a bit jumpy.', 'Is this the right place? It is the right place, yes?'],
    whereGo: ['Where? There? Are you sure? Okay. Okay.', 'Is it safe in there?', 'Right. Right. Going.'],
    strip: ['Everything?! Okay - okay, I am fine, this is fine.', 'Is this normal? This is normal, yes?', 'Oh god. Okay. Breathe.'],
    hose: ['Ah! Ah. Okay. Warm. Okay.', 'Is that - is that just water?'],
    admit: ['Really? I am really in? Oh thank god.', 'I can breathe again!'],
    deny: ['No, no, no - please, there must be a mistake!', 'I knew it. I knew something would go wrong.'],
    tank: ['A tank? What is wrong with me? Am I dying?', 'Is it serious? Please tell me it is not serious.'],
    chatter: ['Is it supposed to take this long?', 'What was that noise?', 'Sorry. I always do this when I am nervous.', 'Are you sure everything is okay?'],
  },
  proud: {
    greet: ['I trust this will not take long.', 'Here. Everything is in order.', 'You will find my papers perfectly correct.'],
    whereGo: ['Fine. I can find it myself.', 'Obviously.', 'If I must.'],
    strip: ['This is beneath both of us, you know.', 'Fine. Be quick about it.', 'I hope you are proud of yourself.'],
    hose: ['I am perfectly clean already.', 'Is this truly necessary?'],
    admit: ['As I expected.', 'Naturally. Thank you.'],
    deny: ['You will regret this. I promise you that.', 'Do you have any idea who I am?'],
    chatter: ['I have been through worse checkpoints than this.', 'Your procedure is very slow.'],
  },
  grumpy: {
    greet: ['Yeah, yeah. Here.', 'Let us get this over with.', 'Took you long enough to open the window.'],
    whereGo: ['Ugh. Fine.', 'Whatever.', 'More walking. Great.'],
    strip: ['Oh, of course. Why not.', 'Unbelievable.', 'You people and your rules.'],
    hose: ['Watch it!', 'Yeah, that is water all right.'],
    dressed: ['Finally.', 'About time.'],
    admit: ['Finally.', 'Was that so hard?'],
    deny: ['Of course. Typical.', 'Thanks for nothing.'],
    chatter: ['Any day now.', 'My feet are killing me.', 'This place smells like bleach.', 'Is there a complaints box?'],
  },
  chatty: {
    greet: ['Hello hello! Oh, you would not believe the week I have had.', 'Hi! So, there was this dog on the road, and - oh, the card. Here.', 'Oh, finally a person! I have not talked to anyone in days.'],
    whereGo: ['That way? Like the corridor? I love a good corridor.', 'Okay! You know, my cousin went through a place like this once.'],
    strip: ['Oh! Well. This is a story for later, isn\'t it.', 'Ha, my mother would faint. Okay, go on.', 'You know, the last checkpoint just patted us down.'],
    hose: ['Oh, warm! Do you heat it yourselves? Is it solar?', 'This is wonderful. Do you get to use this?'],
    admit: ['Oh, thank you! I will tell everyone about you!', 'Yes! Wait until I tell my sister!'],
    deny: ['What? But we were having such a nice talk!', 'No - wait, let me explain, there was this whole thing -'],
    chatter: ['So anyway, the road through Saltmarsh is completely flooded.', 'Do you like your job? I think I would like your job.', 'I used to fix radios, you know. Still could.', 'Have you ever seen the sea? I saw it once.', 'Oh, and the trader at Copperline - you will not believe this.'],
  },
  weary: {
    greet: ['Hello... sorry. I have been walking for days.', '...Here. My card.', 'Please. I just need to rest.'],
    whereGo: ['...okay.', 'Just point. I will follow.', 'Mm.'],
    strip: ['...fine. I am too tired to argue.', 'Okay. Whatever you need.'],
    hose: ['Oh... that feels good.', 'Warm water... I almost forgot.'],
    admit: ['Thank you... I can finally sleep.', '...Thank you. Really.'],
    deny: ['...I do not have the strength to go back out there.', 'Please. Not again.'],
    chatter: ['*yawns*', 'Is there somewhere to sit?', 'I have not slept properly in a week.'],
  },
  stoic: {
    greet: ['Card.', 'Here.', '...'],
    whereGo: ['Understood.', '...', 'Fine.'],
    strip: ['...', 'Understood.', 'Proceed.'],
    hose: ['...', 'Fine.'],
    admit: ['Thank you.', '...Good.'],
    deny: ['...So be it.', 'I see.'],
  },
  cheerful: {
    greet: ['Good morning! Well, it is morning somewhere!', 'Hi! What a lovely booth!', 'Hello! Today is a good day, I can feel it.'],
    whereGo: ['Off I go!', 'Adventure!', 'Righto!'],
    strip: ['Ha! Okay, a bit of a surprise, but sure!', 'Well, it is not every day!', 'Sure thing! Clean start, right?'],
    hose: ['Wheee! Warm!', 'Ha! This is like summer rain!'],
    admit: ['Yes! Best day ever!', 'Hooray! Thank you, thank you!'],
    deny: ['Oh... well. Tomorrow is another day, I suppose.', 'Aw. That is a shame.'],
    chatter: ['Nice tiles!', 'I bet you have heard all kinds of stories in here.', 'La la la...'],
  },
  suspicious: {
    greet: ['What is this for? Who sees this card?', 'Here. Do not lose it.', 'What do you want with me?'],
    whereGo: ['And what happens in there?', 'Why? What is in there?', 'I am watching you.'],
    strip: ['What are you going to do with my clothes?', 'Why do you need everything?', 'I want them back. All of it.'],
    hose: ['What is in that water?', 'That had better be just water.'],
    admit: ['...Fine. Thank you. I suppose.', 'Hm. That was easier than I thought.'],
    deny: ['I knew it. I knew this was a trap.', 'Of course. You never meant to let me in.'],
    tank: ['A tank? What are you putting in me?', 'No. I do not trust those things.'],
    chatter: ['What are the cameras for?', 'Who else comes through here?', 'Why is that door locked?'],
  },
  coward: {
    greet: ['P-please don\'t hurt me. I\'ll do whatever you say.', 'I-I\'m not armed! I swear! Look, nothing!', 'Officer... sir... ma\'am... sorry. Sorry. Hello.'],
    whereGo: ['Y-yes! Right away! Sorry!', 'Okay. Okay. I\'m going. Please don\'t shoot.', 'Down there? Alone? ...Okay.'],
    strip: ['Everything? R-right now? Okay, okay, I\'m doing it, please don\'t be angry.', 'I\'m sorry I\'m shaking so much. I\'m sorry.', 'Please don\'t... please just don\'t hurt me.'],
    hose: ['Aah! Is— is that water? Just water? Oh thank god...', 'I\'m sorry! I\'m sorry! I\'ll stand still!'],
    dressed: ['Th-thank you. Thank you so much.', 'I can go? I can really go?'],
    admit: ['I\'m in? I\'m really in? Oh, thank you, thank you!', 'I\'ll never cause any trouble. I promise. I promise.'],
    deny: ['N-no, please! Not back out there! Please!', 'I\'ll die out there... please...'],
    chatter: ['Are you... are you angry with me?', 'Did I do something wrong?', 'Is this the part where... no. Never mind. Sorry.'],
  },
  polite: {
    greet: ['Good day, officer. My papers, if you please.', 'Thank you for seeing me.', 'Pardon the dust. It has been a long road.'],
    whereGo: ['Thank you. I will go right away.', 'Of course. Thank you.', 'Certainly.'],
    strip: ['Of course. I apologise in advance for the state of things.', 'I understand. Please let me know if I do anything wrong.', 'Pardon me. One moment.'],
    hose: ['Thank you. That is very kind.', 'Oh - pardon me. Warm. Thank you.'],
    dressed: ['Thank you kindly.', 'Much obliged.'],
    admit: ['Thank you, officer. You have been most courteous.', 'I am grateful. Truly.'],
    deny: ['I see. May I ask why?', 'I... understand. Thank you for your time.'],
    chatter: ['Thank you for your patience.', 'I hope I am not keeping you.'],
  },
  hothead: {
    greet: ['Finally. Do you know how long that line was?', 'Hi. Let\'s get this done before I lose it.', 'Officer. Don\'t make this difficult.'],
    whereGo: ['Fine. FINE. Going.', 'You could have said that the first time!', 'Right. Yes. Through there. Got it.'],
    strip: ['Are you serious?! ...Fine. Fine!', 'Unbelievable. Turn around then. Oh, wait, you can\'t. Great.', 'Every single checkpoint. Every single one!'],
    hose: ['That\'s FREEZING! ...No, now it\'s fine. Ugh.', 'Watch where you point that thing!', 'Okay. Okay, that\'s actually not bad. Shut up.'],
    dressed: ['About time.', 'Right. Sorry I shouted. Maybe.'],
    admit: ['Ha! Finally! ...Sorry for yelling. Thanks.', 'There. Was that so hard? Thank you.'],
    deny: ['WHAT?! After all that?!', 'You\'re kidding me. You are KIDDING me!', 'You absolute— no. No! I\'m not going back out there!'],
    chatter: ['How much LONGER?', 'If one more thing goes wrong today, I swear...', 'Breathe. Just breathe. ...Is this taking forever on purpose?'],
  },
  energetic: {
    greet: ['Hi! Hi! Wow, it\'s so big up close!', 'Hello! I ran the last mile. Couldn\'t help it!', 'Hey! Is this it? Is this the Haven? Amazing!'],
    whereGo: ['On it!', 'That way? Okay! Going!', 'Ha, right, sorry, I almost went the wrong way!'],
    strip: ['Oh! Okay! Quick change, I can do quick!', 'Ha, everything? Sure! Let\'s go!', 'Wow, okay, very thorough! I like it!'],
    hose: ['Woo! That\'s cold! And great!', 'Ha! It tickles!', 'Can I do a spin? I\'m doing a spin!'],
    dressed: ['Done! That was fast, right?', 'Ready ready ready!'],
    admit: ['YES! Thank you thank you thank you!', 'Woo! Bye! See you inside!'],
    deny: ['Wait, what? No, no, I can do better, let me try again!', 'Oh... oh. Really? Okay... okay...'],
    chatter: ['Is it my turn yet?', 'I could run around this whole room ten times right now.', 'Do you ever get to go outside? Like, for fun?'],
  },
  drunk: {
    greet: ['Heyyy... officer. Officer! *hic* Hello.', 'Is this the... the gate? It\'s a very nice gate.', 'Evening! Or morning. One of those.'],
    whereGo: ['Down... there. Riiight. Got it.', 'Which one? The left one? Both of them?', 'I\'m going, I\'m going... *hic*'],
    strip: ['Ooh, getting comfortable, are we? Hehe.', 'Everything? Ha... sure, why not. *hic*', 'Whoa, room\'s spinning a bit. Hold on.'],
    hose: ['Wheee! Oh, that sobers you right up.', 'Brrr! That\'s... *hic* ...refreshing.', 'Is it raining? Indoors? Wow.'],
    dressed: ['Am I... is this inside out? Who cares.', 'Thanks, pal. You\'re a good pal.'],
    admit: ['You\'re the best officer I ever met! I love you, man!', 'Drinks on me! ...I have no money. Thanks though!'],
    deny: ['Aw, come onnn... just one more chance?', 'Wha...? No. No no no. *hic* That\'s not fair.'],
    chatter: ['Has anyone seen my flask? I had a flask.', 'I\'m not drunk. I\'m... relaxed.', '*hic* Sorry. *hic*'],
  },
  flirt: {
    greet: ['Well, hello there, officer.', 'Nobody told me the guards here were this cute.', 'Hi. Come here often? Oh, right, you work here.'],
    whereGo: ['Anything you say.', 'Are you going to walk me there? No? Shame.', 'Lead on. I\'ll follow you anywhere.'],
    strip: ['Oh? Buy me dinner first.', 'If you wanted to see, you could have just asked.', 'Mm. Enjoy the view.'],
    hose: ['Careful with that thing.', 'Mm, warm. You\'re good at this.', 'Ha! That\'s one way to get my attention.'],
    dressed: ['Shame to cover up, isn\'t it?', 'Thanks, handsome. Or pretty. Whichever you prefer.'],
    admit: ['You won\'t regret it. Come find me sometime.', 'Thank you, officer. I owe you one. A big one.'],
    deny: ['Oh, come on. We were getting along so well.', 'Not even a wink? Cold.'],
    chatter: ['So... what do you do for fun when you\'re not strip-searching strangers?', 'You\'ve got nice hands. Very steady.', 'Are you this serious all the time?'],
  },
  competitive: {
    greet: ['Hi. How fast does the average person get through here? I\'ll beat it.', 'Officer. I\'m guessing I\'m the healthiest one you\'ve seen today.', 'Let\'s do this.'],
    whereGo: ['Watch how fast I get there.', 'Easy.', 'Right. Timing myself.'],
    strip: ['Bet I can get undressed faster than anyone today.', 'Fine. I\'ve been through worse checkpoints. Way worse.', 'Ready. First try.'],
    hose: ['Is that all? I\'ve showered under a waterfall.', 'Cold? This isn\'t cold.', 'How long does everybody else last? Longer than this?'],
    dressed: ['Done. Record time, right?', 'Beat that.'],
    admit: ['Ha! Knew I\'d pass. Top marks?', 'Thank you. I bet I\'m the best one you\'ve let in.'],
    deny: ['No. I don\'t lose. Check again.', 'This isn\'t over. I\'ll come back and pass next time.'],
    chatter: ['How many people have you denied today? Just curious.', 'I could do your job, you know. Probably faster.', 'Did the last guy take longer than me? He did, didn\'t he.'],
  },
  tsundere: {
    greet: ['What? I\'m not here because I need help or anything.', 'Hmph. Don\'t get the wrong idea, I just happened to be passing.', 'Just... get on with it.'],
    whereGo: ['I know where to go! ...Thanks.', 'I wasn\'t lost. I was looking around.', 'Fine. Don\'t watch me walk.'],
    strip: ['D-don\'t look! I mean... do your job, but don\'t look!', 'Ugh! It\'s not like I care if you see. I don\'t!', 'If you tell anyone about this, I\'ll... I\'ll be very annoyed!'],
    hose: ['It\'s not like it feels nice or anything. ...It does.', 'Hey! Warn me first, idiot!', 'Hmph. Acceptable.'],
    dressed: ['Th-thanks. Not that I needed help.', 'Don\'t expect me to thank you. ...Thank you.'],
    admit: ['I-it\'s not like I\'m happy about it! ...Okay, I am. A bit.', 'Hmph. About time you saw sense. ...Thanks.'],
    deny: ['F-fine! I didn\'t want to come in anyway!', 'Idiot! You\'ll... you\'ll regret this! ...Please?'],
    chatter: ['Stop looking at me. ...You weren\'t? Well, good.', 'I\'m not nervous. You\'re nervous.', 'This place is stupid. It\'s fine. It\'s actually nice. Shut up.'],
  },
};
// extra reasons people give for coming, by personality
export const TRAIT_PURPOSES = {
  friendly: ['My sister is inside. She wrote that there is room for me.', 'I want to work in the gardens. I am good with plants.'],
  nervous: ['Something is out there. Following the caravans. I had to get away.', 'They said the Haven is the only safe place left. Is that true?'],
  proud: ['I was an engineer at Fort Kettle. The Haven needs people like me.', 'I was told my skills would be in demand.'],
  grumpy: ['Because everywhere else is worse. Obviously.', 'My roof fell in. Happy?'],
  chatty: ['Well, it is a long story. It starts with a goat.', 'Everybody at the market said I should come, so here I am!'],
  weary: ['I just want to sleep somewhere I do not have to keep watch.', 'I have been walking for two weeks. I cannot go any further.'],
  stoic: ['Work.', 'Shelter.'],
  cheerful: ['New start! Everyone deserves one, right?', 'I heard there is music inside. Real music.'],
  suspicious: ['Why do you need to know?', 'Same as everyone. Safety. Supposedly.'],
  coward: ['Because out there everything wants to kill me. Please. Please let me in.', 'I hid in a drainpipe for three days. I can\'t do that again.'],
  polite: ['I hope to offer my services as a tutor, if there is need.', 'I have family inside, and I would very much like to see them.'],
  calm: ['To live somewhere stable. That is all.', 'My settlement disbanded. This seemed the sensible choice.'],
  shy: ['I... I just want somewhere safe.', 'My friend is inside. She said it is nice.'],
  hothead: ['Because the last place threw me out, alright? It was not my fault.', 'To start over. Somewhere people don\'t wind me up.'],
  energetic: ['I want to see everything! And help! I\'m a fast worker!', 'There\'s nothing left to do out there. I need something to do!'],
  drunk: ['The tavern burned down. Tragic. *hic*', 'I heard you have a brewery. Do you have a brewery?'],
  flirt: ['I heard the Haven has the best-looking guards. I had to check.', 'Looking for a fresh start. And maybe someone to share it with.'],
  competitive: ['Everyone said I would never make it here. I did. Fastest of my caravan.', 'They say the Haven only takes the best. So, here I am.'],
  tsundere: ['N-no reason! I was just... in the area.', 'It\'s not like I missed having a roof. I just want one.'],
};

// ---- body moisture, fear and underwear impressions ---------------------------------------
// personality → how they handle embarrassment
export const TONE = { shy: 'shy', nervous: 'shy', polite: 'shy', friendly: 'bold', proud: 'bold', cheerful: 'bold', chatty: 'bold', grumpy: 'gruff', suspicious: 'gruff', stoic: 'gruff', weary: 'gruff', calm: 'gruff', coward: 'shy', hothead: 'gruff', energetic: 'bold', drunk: 'bold', flirt: 'bold', competitive: 'bold', tsundere: 'shy' };
// wetting themselves out of sheer terror
export const SOIL_LINES = {
  shy: ["Oh no... oh no, no, no...", "I— I'm so sorry... I couldn't... I was so scared...", "Please don't look at me. Please.", "I want to disappear..."],
  bold: ["Oh god. Oh god, I didn't— I'm sorry, I'm so sorry.", "Please... please just pretend you didn't see that.", "I— that's never happened before. Never."],
  gruff: ["...Don't. Don't say anything.", "Just— give me a moment. Please.", "Damn it... damn it."],
};
export const SOIL_AFTER = ["I'm so sorry about the mess...", "Can I— can I please get cleaned up?", "Nobody can ever know about this.", "I'm so ashamed.", "Please don't put that in your report."];
export const SOIL_ARRIVED = ["I... had an accident on the way. I was terrified out there.", "Please don't ask about my trousers.", "Something chased me the last mile. I... I'm sorry about the state of me."];
// wet, pale underwear turning see-through, and a woman with no bra left bare
export const SHEER_LINES = {
  shy: ["W-wait... is it— can you see through it?!", "Oh no, oh no, it's gone see-through...", "Please don't look! The water made it—", "I-I didn't know it did that when it's wet...", "C-can I have a towel? Please?"],
  bold: ["Ha... okay, that's a lot more see-through than I planned on.", "Well. So much for modesty, huh?", "Don't get any ideas. It's the water.", "Wow. Really leaving nothing to the imagination, this thing.", "Eyes up here, officer. ...Please."],
  gruff: ["Don't. Say. A word.", "Stop staring. It's wet, that's all.", "Great. Just great. Is this part of the 'procedure' too?", "Look somewhere else.", "Hurry up and finish."],
};
export const BARE_LINES = {
  shy: ["I— I don't wear one... please don't stare...", "C-can I at least cover up? Please?", "I didn't think I'd have to take everything off...", "Please... please look away...", "This is so humiliating..."],
  bold: ["Yeah, I don't wear one. Got a problem with that?", "Okay... this is more than I bargained for.", "Hey— eyes up. I'm still a person.", "Not exactly how I wanted to meet the Haven.", "Just... do your inspection fast, okay?"],
  gruff: ["Don't you dare look.", "Get it over with.", "Turn around while I— no? Fine. Fine!", "You've seen enough.", "Not a word. Not one."],
};
export const SOIL_EXPOSED = ["Please... don't look at them.", "I'm so sorry... they're ruined.", "Can you just— take them away? Please?", "This is the worst day of my life."];
export const SOIL_CLOTHES = ["Those... those need a proper wash. I'm sorry.", "Please be careful with those. I'm so sorry."];
export const SWEAT_LINES = ["Sorry. I'm sweating buckets.", "Is it hot in here, or is it me?", "I must look awful. It's the nerves.", "Ugh, I'm drenched.", "Could I get some water?"];
export const SWEAT_HEAT = ["The heaters are lovely, but I'm melting.", "It's like a sauna in here now."];
export const TERRIFIED = ["P-please... I didn't do anything...", "What's going to happen to me?", "I don't want to die. Please.", "I'll do anything you say. Anything."];
// shown underwear: by its impression, then by how they cope
export const UW_FEEL = {
  plain: { shy: ["They're just... normal underwear.", "Please don't stare."], bold: ["Nothing exciting, sorry.", "Practical. Comfortable. That's all."], gruff: ["Plain. Like everything else I own.", "Seen enough?"] },
  cute: { shy: ["Oh no... not these ones.", "I didn't think anyone would see them..."], bold: ["Cute, right? I couldn't resist.", "Ha! At least they're adorable."], gruff: ["Not a word about them.", "They were all the trader had."] },
  sexy: { shy: ["I— these were a gift! I swear!", "Please stop looking... please.", "I wasn't expecting anyone to see these..."], bold: ["Well. I like to feel good about myself.", "Like what you see? ...Kidding. Mostly."], gruff: ["Eyes up here, officer.", "My choice. Move on."] },
  sporty: { shy: ["They're for walking long distances...", "Um. They're comfortable."], bold: ["Built for the road!", "Can't outrun raiders in anything else."], gruff: ["Practical.", "Function over fashion."] },
  elegant: { shy: ["They were my favourite... before all this.", "I... like nice things."], bold: ["A little luxury never hurt anyone.", "Even out there, a person can have standards."], gruff: ["Expensive. Don't ruin them.", "Hands off those."] },
  embarrassing: { shy: ["Oh god. Of all days to wear these...", "Please. Please don't look.", "I want to sink into the floor."], bold: ["Okay. Yes. Laugh it up.", "It was laundry day, alright?!"], gruff: ["Not. One. Word.", "Everything else was filthy."] },
  silly: { shy: ["They're... they were on sale.", "Don't laugh. Please."], bold: ["Ha! I forgot I was wearing these.", "Fun, right?"], gruff: ["Don't.", "They were free."] },
};
// when they see their underwear differently from most people
export const UW_OWN = {
  better: ["I don't care what anyone says, I like them.", "People laugh, but I think they're great."],
  worse: ["I hate these. They were all I had.", "Everyone says they're fine. I think they're awful."],
};
// things found on the skin after stripping
export const PACKAGE_FOUND = ["Please, I needed to get that inside...", "Someone made me carry it. I swear.", "Fine. Take it.", "That wasn't mine. I mean— it was taped there by someone else."];
export const TICK_PULL = ["Ow! What was that?!", "Was that— was that ON me?", "Ugh. Ugh! Get them all off!", "Ah! That stung.", "Thank you. I think."];
export const TICK_BURROW = ["Ah— something's biting! It's going IN!", "Ow, ow! What is that?! It burns!", "Something just— dug into me!"];
