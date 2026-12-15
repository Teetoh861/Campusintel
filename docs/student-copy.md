# Student copy and screen rules

Read this before writing any text or building any screen a student will see in CampusIntell.

1. Write only what the student needs for the task on that screen. Never explain how CampusIntell works.
2. Never show internal or process words: AI (say Campus Bot), model answer, self-assessment, unverified, not verified, graded, attempt history, saved or sent to CampusIntell, database, server, Discovery Pass, Early Access or free month (say “Free until {last day}” as its name and “free access” in a sentence). One exception: “Early Access” is the plan’s name in the Dashboard’s Plan field, and only there.
3. Match the mode. Practice has no timer, so it gets no time advice. Time tips appear only in timed exams.
4. Keep it short. Headings are short and read naturally, body text is one sentence, and buttons name the action ("Show answer", "Start exam").
5. Use a confident tone with no disclaimers or caveats. Legal pages (Payment terms, Privacy policy) are one exception. The other is the label on a Campus Bot reply from beyond the study guide: "Beyond your study guide. Check with your lecturer before using this in an exam." (owner decision, 14 Dec 2026).
6. Campus Bot sets made from a student's own notes carry one label: "Made by Campus Bot from your notes." Sets made from one of our study guide topics ("Quiz me on this topic") carry "Made by Campus Bot from this study guide topic."
7. Never tell students how to use a screen; the layout should make it obvious.
8. Headings must read naturally. Never drop words to save space.
9. A message belongs on the screen where its action happened, and goes away once the student does something else.
10. One card per kind of study, with one line per choice and its action. Lists of topics live on the page the card opens, and practice questions come one at a time.
11. Keep each screen simple: one clear way to do each thing, and no extra steps, choices or controls the task doesn't need.

`lib/student-copy/student-copy.test.cjs` checks rule 2, allowing its one exception and nothing more, and rejects the retired "Help & Support" and "Notes" feature labels.
CampusIntell's study material is called "Study guide", including free-access offers and previews.
Student-uploaded notes and academic content keep their own wording.
