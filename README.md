# Closer

A phone-first web app for planning each day, staying in the present and seeing where your time goes.

- Daily and weekly tasks in four areas of life, with time targets. Subtasks are equal shares of a task and can have their own date, time and instructions. Tasks repeat every week or every 2 weeks.
- Finished tasks leave the lists. Their time still counts, and they stay in the saved data and the Sheet.
- Long-term targets with a countdown in days and hours. Tasks or single subtasks can be attached to them. When the time is up, Closer asks whether it's done or needs a new date, and why.
- An archive in Settings of finished and deleted tasks and targets, to copy, put back or remove for good.
- Pomodoro or straight timer, with an "Add to calendar" link for Google Calendar reminders.
- Time distractions with your own labels. Verses and one small action help you come back.
- A short "I'm stuck" conversation when something isn't getting done.
- Day, week and month totals as a percentage of your waking hours.

## Privacy
What you enter stays in your browser. If you connect a Google Sheet (Settings, Connect a Sheet), it is also saved to that Sheet, in your own Google account, through a small script you add to it. The Sheet's address and key are kept only in your browser and in your Sheet. Never commit them here.

The Sheet has pages to read (tasks, targets, time, notes and days) and one data page that Closer uses. Edit things in Closer, not in the Sheet: the readable pages are rewritten on each save. To add tasks or targets from the Sheet, use its "Add to Closer" page: fill in a row and tick Ready. Closer takes each row once and writes what happened in Status. A running timer stays on the device that started it.

## Run it
It is plain HTML, CSS and JavaScript with no build step. `npm start` serves it locally and `npm test` runs the tests. To host it, turn on GitHub Pages for the main branch.

## Credits
Bible text: World English Bible, public domain. `js/verses.js` is generated from a published copy by `tools/build_verses.py`; to add a verse, add its reference there and run it again.
Font: Urbanist, SIL Open Font License (`assets/urbanist-LICENSE.txt`).
