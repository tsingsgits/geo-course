# Authoring a lesson (instructions for each scheduled run)

Each run publishes one lesson to the web app and emails a link to it.
The learner's full course spec lives in the Claude project instructions; this file
covers the mechanics.

## 1. Read state
- `content/curriculum.json`: the calendar. Find the entry whose `date` is today
  (in America/Los_Angeles). If none (Mon/Thu), stop.
  If today's lesson is already in `content/index.json`, stop (no double sends).
- `progress/progress.json` (may not exist yet): every quiz attempt, plus `summary`
  with `weak` concepts, `byLO`, and `catchup` ids. Use it to:
  - grade the previous lesson in one line ("Last lesson: 4/5 ✅, missed: Bab-el-Mandeb location"),
    or say "Last lesson: not taken yet" if there is no attempt;
  - pick the spaced-review question from `summary.weak` (fall back to earlier weeks' concepts);
  - on a Tuesday, if last Sunday's section quiz had any LO under 70%, write a `catchup` block.
- Read earlier lesson files in `content/lessons/` so the topic of the day is never repeated
  and you can refer back to earlier lessons.

## 2. Write `content/lessons/<id>.json`
```jsonc
{
  "id": "w01d1", "kind": "lesson" | "section", "week": 1,
  "title": "Topic of the Day", "region": "…", "loLabel": "LO1 · Physical geography",
  "catchup": "<p>…</p>",              // optional, Tuesdays only
  "intro": "<p>…</p>",                // optional
  "map": {"center": [lat, lng], "zoom": 4, "markers": [{"name": "…", "lat": 0, "lng": 0, "note": "…"}]},
  "mentalMap": "plain text, monospace: what is N/S/E/W of what",
  "lessonHtml": "<p>400–600 words…</p>",
  "keyFacts": ["…", "…", "…"],
  "whyItMatters": "<p>trade / tech / energy link</p>",
  "recap": ["5 bullets"],             // section quizzes only
  "news": [{"date": "2027-01-03", "title": "…", "summary": "…", "source": "Reuters", "url": "https://…"}],
  "readMore": [{"title": "…", "url": "https://…", "source": "BBC"}],
  "quiz": [{"id": "q1", "q": "…", "options": ["A", "B", "C", "D"], "answer": 0,
            "explanation": "1–2 sentences", "lo": "LO1" | "LO2" | "LO3" | "REV",
            "concept": "short reusable concept name", "tag": "map · review · …"}]
}
```
- Daily lessons: 5 questions, at least 1 map/location question and 1 `REV` question.
- Section quiz (Sunday): 18–20 questions, ~6 each of LO1/LO2/LO3 plus 2 `REV`; include `recap`.
- Exactly one defensible answer per question; vary the position of the correct answer.
- `concept` names should be stable and reusable so weak-concept tracking works.
- Verify anything that changes (leaders, conflicts, sanctions) with web search. Attribute
  contested claims. Check every link loads.
- HTML fields are rendered as-is; plain-text fields are escaped.

## 3. Publish
- Append `{"id", "title", "date"}` to `content/index.json` → `published`.
- Commit to `main` and push. GitHub Pages redeploys in about a minute.

## 4. Email
- Subject: `Wk N · Day D · Region — Topic of the Day`
- Body (mobile-friendly HTML): last-lesson grade line, a 3–4 sentence teaser, the mental
  map, a big "Open today's lesson & quiz" button linking to
  `https://tsingsgits.github.io/geo-course/#/lesson/<id>`, a "Catch up" line listing
  any unpassed released lessons, and the footer
  `Week N of 18 · Lesson X of 90 · running score NN%`.
- Send to the learner's Gmail and apply the "Geo Lessons" label to the sent message.
