# 🌍 Geo Course

An 18-week geography & geopolitics course (Dec 2026 – Apr 2027) as a static web app on
GitHub Pages: lessons with maps, quizzes graded in the browser, pass/fail at 70%,
unlimited retakes, a catch-up list for missed lessons, and a report card.

- Live: https://tsingsgits.github.io/geo-course/
- `content/curriculum.json`: the 90-lesson calendar (Tue/Wed/Fri/Sat/Sun).
- `content/lessons/*.json`: one file per published lesson; `content/index.json` lists them.
- `progress/progress.json`: quiz attempts, synced from the app when a GitHub token is set
  on the Sync page. The daily lesson run reads it to grade and pick review questions.
- `AUTHORING.md`: how each daily lesson is written and published.

No build step: plain HTML, CSS and JS, with Leaflet vendored in `assets/leaflet`.
