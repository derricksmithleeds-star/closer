# Closer

A phone-first web app for planning each day, staying in the present and seeing where your time goes.

- Daily and weekly tasks in four areas of life, with time targets. Subtasks are equal shares of a task.
- Pomodoro or straight timer, with an "Add to calendar" link for Google Calendar reminders.
- Time distractions with your own labels. Verses and one small action help you come back.
- A short "I'm stuck" conversation when something isn't getting done.
- Day, week and month totals as a percentage of your waking hours.

## Privacy
There is no account and no server. Everything you enter stays in your browser on your device. Settings has a backup you can copy and restore.

## Run it
It is plain HTML, CSS and JavaScript with no build step. `npm start` serves it locally and `npm test` runs the tests. To host it, turn on GitHub Pages for the main branch.

## Credits
Bible text: World English Bible, public domain. `js/verses.js` is generated from a published copy by `tools/build_verses.py`; to add a verse, add its reference there and run it again.
Font: Urbanist, SIL Open Font License (`assets/urbanist-LICENSE.txt`).
