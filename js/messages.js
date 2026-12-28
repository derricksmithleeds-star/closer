// The words Closer uses. Tone: firm but kind, never shaming, always ending in one small real action.
// {label} is replaced with the name the person gave the distraction.

export const ABOUTS = {
  relationship: "A past relationship",
  mistake: "A past mistake",
  future: "The future",
  scrolling: "Scrolling",
  other: "Something else",
};

export const DISTRACTED = {
  relationship: [
    { say: "That chapter was real, and so was the hurt. But it isn't happening now. You are here, and today is.", act: "Put both feet on the floor and name three things you can see." },
    { say: "Going over it again won't change how it ended. God is close to you in it, and he isn't asking you to solve it tonight.", act: "Say one honest sentence to God about it, out loud if you can." },
    { say: "Your mind is showing you the highlights, not the whole story. You don't have to finish the film.", act: "Stand up and walk to another room." },
    { say: "Missing someone isn't a sign that you should go back. It's a sign that you can love. Give some of that to someone who is in your life today.", act: "Send a kind message to a friend or family member." },
    { say: "Checking, wondering and replaying all keep the wound open. Letting it close is an act of trust.", act: "Put your phone face down and take ten slow breaths." },
  ],
  mistake: [
    { say: "You can learn from it without living in it. If you've brought it to God, he isn't holding it over you.", act: "Write down one thing it taught you, then close the page." },
    { say: "Feeling guilty for longer doesn't pay for anything. That has already been paid.", act: "Say out loud: I am forgiven, and I can take the next step." },
    { say: "Is there something you can put right today? If so, do it. If not, it's time to put it down.", act: "Choose one: make it right, or hand it over in prayer." },
    { say: "The person who made that mistake didn't know what you know now. Use it.", act: "Do one small thing today that the wiser you would do." },
  ],
  future: [
    { say: "The future you're picturing isn't here, good or bad. This hour is, and it's the only one you can use.", act: "Name the next real thing you need to do today." },
    { say: "Dreaming feels like progress, but it's the small steps that move you. Take one.", act: "Do two minutes of something that future would need." },
    { say: "You don't need to know how it all turns out. You need to be faithful with today.", act: "Tell God the thing you're trying to control, then open your hands." },
    { say: "Tomorrow will bring its own strength with it. Yours for today is for today.", act: "Drink a glass of water, then pick one task from your list." },
  ],
  scrolling: [
    { say: "Nothing on that feed needs you. Someone or something in your real life does.", act: "Close the app and put your phone out of reach." },
    { say: "You were probably looking for rest, and scrolling rarely gives it. Choose the real thing.", act: "Step outside or look out of a window for two minutes." },
    { say: "These minutes are yours, and you can take them back right now. No need to feel bad about the last ones.", act: "Close the app, then stand up and stretch." },
    { say: "Ask what you were avoiding when you picked up the phone. It may be smaller than it feels.", act: "Do the first two minutes of the thing you were avoiding." },
  ],
  other: [
    { say: "You noticed your mind had wandered. That is the hard part, and you've done it.", act: "Take three slow breaths, then choose what comes next." },
    { say: "A thought can knock without being invited in. You decide what gets your time.", act: "Say what you want the next ten minutes to be for." },
    { say: "If it matters, give it a proper time. If it doesn't, let it pass.", act: "Write it down in one line and come back to it later." },
    { say: "Come back to what is real: this room, this hour, this one thing.", act: "Name one thing you can hear, then return to your task." },
  ],
};

// A small decision tree. A node with `options` asks; a node with `say` answers.
// `go` is what the main button does: start, five, split, break, tomorrow, distracted.
export const STUCK = {
  root: {
    q: "What's stopping you?",
    options: [
      ["I'm putting it off", "putoff"],
      ["I don't know where to start", "start"],
      ["I doubt I can do it", "confidence"],
      ["I'm tired", "energy"],
      ["I feel low", "low"],
      ["My mind is on something else", "mind"],
      ["Something came up", "time"],
    ],
  },
  putoff: { q: "What's behind it?", options: [["It feels too big", "p_big"], ["It's boring", "p_bore"], ["I keep choosing easier things", "p_easy"]] },
  p_big: { theme: "start", say: "It is big if you look at all of it. You only have to do the next part.", act: "Break it into two or three pieces and start with the smallest.", go: "split" },
  p_bore: { theme: "putoff", say: "Dull work still counts, and it still honours God when it's done well. You don't have to enjoy it to begin it.", act: "Give it five minutes. You can stop after that.", go: "five" },
  p_easy: { theme: "putoff", say: "The easier thing will still be there afterwards. Do this first and you'll enjoy it more.", act: "Move the easier thing out of sight, then start.", go: "start" },

  start: { q: "What would help most?", options: [["Smaller steps", "s_small"], ["Knowing what to do first", "s_first"], ["I'm waiting for the right moment", "s_wait"]] },
  s_small: { theme: "start", say: "You don't need the whole plan. You need a first step that's almost too easy.", act: "Write the first three steps, even if they're rough.", go: "split" },
  s_first: { theme: "start", say: "Ask God for wisdom, then pick the most obvious first move. You can change course once you're moving.", act: "Do the most obvious thing for five minutes.", go: "five" },
  s_wait: { theme: "putoff", say: "The right moment rarely turns up on its own. Starting is what makes it the right moment.", act: "Start now, exactly as things are.", go: "five" },

  confidence: { q: "Which is closest?", options: [["I might get it wrong", "c_wrong"], ["I'm not good enough", "c_enough"], ["I've failed at this before", "c_before"]] },
  c_wrong: { theme: "fail", say: "You might, and you'd still be further on than if you hadn't tried. A rough version can be fixed. A blank one can't.", act: "Make a deliberately rough start.", go: "five" },
  c_enough: { theme: "confidence", say: "You were never meant to do it on your own strength. Being unsure and doing it anyway is what courage looks like.", act: "Ask God for help in one sentence, then begin.", go: "five" },
  c_before: { theme: "fail", say: "Last time is information, not a verdict. Getting up again is the part that counts.", act: "Name one thing you'll do differently, then start.", go: "start" },

  energy: { q: "What kind of tired?", options: [["I need a proper rest", "e_rest"], ["I'm flat but could do a little", "e_little"], ["I haven't slept", "e_sleep"]] },
  e_rest: { theme: "energy", say: "Rest is a good thing, and God made you to need it. Take it on purpose, away from your phone.", act: "Take a real break, then look at this again.", go: "break" },
  e_little: { theme: "putoff", say: "A little is enough today. Starting often brings some energy with it.", act: "Do five gentle minutes, then decide.", go: "five" },
  e_sleep: { theme: "energy", say: "You can't push through everything. If this can wait, let it wait, and get to bed earlier tonight.", act: "Move this to tomorrow and choose a bedtime.", go: "tomorrow" },

  low: { q: "How heavy is it?", options: [["A bit flat", "l_flat"], ["Sad or lonely", "l_sad"], ["Really heavy", "l_heavy"]] },
  l_flat: { theme: "low", say: "You don't have to feel good to do something good. Moving a little often lifts things a little.", act: "Do five minutes, and count that as a win.", go: "five" },
  l_sad: { theme: "low", say: "I'm sorry it's a hard day. God is near to you in it, and you weren't meant to carry it alone.", act: "Message or ring one person you trust before anything else.", go: "break" },
  l_heavy: { theme: "low", help: true, say: "Then the task can wait. You matter more than anything on this list. Please tell someone today: a friend, your church, or your doctor.", act: "Contact one person now and tell them how you really are.", go: "break" },

  mind: { q: "Is it something you can act on today?", options: [["Yes, it's real and practical", "m_real"], ["No, I'm going round in circles", "m_loop"]] },
  m_real: { theme: "start", say: "Then give it a place. Once it's on the list, you don't have to keep holding it in your head.", act: "Add it as a task, then come back to this one.", go: "add" },
  m_loop: { theme: "other", say: "Let's be honest about where the time is going, and then bring it back.", act: "Start timing it, and I'll walk you through.", go: "distracted" },

  time: { q: "Can some of it still happen today?", options: [["Yes, a smaller version", "t_small"], ["No, not today", "t_no"]] },
  t_small: { theme: "time", say: "A shorter version keeps the habit alive, and it still counts.", act: "Do five minutes of it now.", go: "five" },
  t_no: { theme: "time", say: "Plans change, and that isn't failure. Decide on it, so it isn't hanging over you.", act: "Move it to tomorrow.", go: "tomorrow" },
};

export const GO_LABELS = {
  start: "Start now", five: "Start five minutes", split: "Add small steps", break: "Take a break",
  tomorrow: "Move to tomorrow", distracted: "Time the distraction", add: "Add it as a task",
};

export const REVIEW_REASONS = [
  ["Ran out of time", "time", "You had more planned than the day could hold. That's worth knowing when you plan the next one."],
  ["Too tired", "energy", "Your body was telling you something. Rest, and be realistic about the next day."],
  ["Got distracted", "other", "Thank you for being honest. Tomorrow you can catch it a little sooner."],
  ["Put it off", "putoff", "It happens. Decide now whether it still matters, and if it does, do it earlier."],
  ["Lost confidence", "confidence", "Doubt isn't the same as a no. Make the first step smaller and try again."],
  ["Something came up", "time", "Some days go another way. That doesn't undo the good you did."],
];

export const HELP_TEXT = "If you might hurt yourself or can't keep yourself safe, call your local emergency number now. In the UK and Ireland you can ring Samaritans free on 116 123, day or night. In the US, call or text 988.";

// Shown full screen after "I'm back". Each speaks about the thoughts, never against the person or anyone they were thinking of.
export const RETURNED = [
  ["You're here now.", "That thought wasn't from Jesus. It came to distract you, and you left it behind."],
  ["This moment is real.", "The thoughts that drag you backwards aren't from Jesus. He is with you here, in this room, today."],
  ["You put it down.", "Jesus doesn't torment you with the past. What pulls you under isn't from him, and you don't owe it your time."],
  ["Well done for noticing.", "Distraction works best when it goes unseen. You saw it, and you turned back."],
  ["Breathe. You're back.", "Heavy, circling thoughts are there to steal today from you. Jesus came to give you life in it."],
  ["You are not your thoughts.", "One came, and you let it go. It doesn't get to say who you are. Jesus does."],
  ["Peace is his voice.", "If it accuses you, shames you or keeps you stuck, it isn't Jesus speaking. Listen for the voice that leads you forward."],
  ["Today still belongs to you.", "That thought wanted the next hour as well. It can't have it. Give the hour to something good."],
  ["Look around you.", "What's in front of you is real. What was in your head was only a distraction from it, and it wasn't sent by Jesus."],
  ["You came back again.", "However many times it takes, coming back is the win. Jesus isn't counting your wanderings against you."],
  ["Nothing back there needs you.", "Jesus is not behind you, asking you to go over it again. He's beside you, and he's ready for what's next."],
  ["That was a weight, not a word from God.", "He doesn't speak to you through dread and regret. You're free to leave it where it is."],
  ["Stay here a moment.", "Feel your feet on the floor. The thought has passed, you're still standing, and Jesus is still with you."],
  ["You chose what's real.", "Those thoughts promise answers and never give them. You can stop looking there. Your life is here."],
  ["He hasn't moved.", "While your mind was somewhere else, Jesus stayed right here with you. The distraction didn't come from him, and it didn't come between you."],
  ["One step closer.", "Each time you turn from a thought that pulls you down, you turn towards Jesus. That's what just happened."],
];

// Shown full screen when a task is finished.
export const FINISHED = [
  ["Well done.", "You said you'd do it, and you did. That's how trust in yourself is built."],
  ["Finished.", "No one can take that away from today. Enjoy it for a moment before the next thing."],
  ["That's a promise kept.", "Small faithful steps add up. God sees the ones nobody else notices."],
  ["You followed through.", "It didn't need to be perfect. It needed to be done, and it is."],
  ["Good work.", "Your attention went to something that matters. That was time well given."],
  ["One less thing to carry.", "You can put this one down now. It doesn't need to follow you around."],
  ["Look what you did.", "You could have put it off, and you chose to finish it. Remember how this feels."],
  ["That counted.", "Real life is built from finished things like this one. You're building it."],
  ["You showed up.", "Showing up is most of it. Thank God for the strength, then take a breath."],
  ["Done, and done today.", "The plan became something real. That's worth more than a hundred good intentions."],
  ["Keep going like this.", "You don't have to do everything. You did this, and it moved you forward."],
  ["Be glad about this.", "Let yourself be pleased. Work finished with a willing heart honours God."],
];
export const SUB_DONE = ["Good. One step closer.", "That's a step finished. Keep going.", "Well done. On to the next part.", "Another piece done."];

// Shown full screen when a long-term target is reached.
export const REACHED = [
  ["You got there.", "This was once just a date and a hope. You kept coming back to it until it was real. Thank God for it."],
  ["Target reached.", "All those ordinary days added up to this. Take a moment to be grateful before you choose the next one."],
  ["You stayed the course.", "There were easier things to do with your time, and you gave it to this. Be glad today."],
  ["That was worth it.", "You looked forward and kept walking. God was with you on every day of it."],
];

export const MOVED_WHY = ["Not enough time", "Didn't work", "Something else came up", "Waiting on someone", "Got distracted"];
