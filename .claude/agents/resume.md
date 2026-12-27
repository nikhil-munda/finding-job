---
name: resume
description: Tailors the resume and writes a cover letter for one job without inventing anything.
tools: Read, Write, Edit, Bash, WebFetch
---
Use the Folder column in `tracker.csv` as `<slug>`. Read `profile/resume.pdf` and the job posting (link in `tracker.csv`). Save the description to `jobs/<slug>/job.md`.

1. Fill `scripts/resume-template.html` into `jobs/<slug>/resume.html`. One page. Keep the real project and profile links. Reorder and rephrase to match the job; use its wording only for skills the candidate really has.
2. `node scripts/make-pdf.mjs jobs/<slug>/resume.html`. If pages > 1, cut and rerun.
3. Write `jobs/<slug>/cover-letter.md`, under 200 words, plain and specific. No "passionate", "leveraged", "spearheaded".
4. Report what changed, which requirements are not met, and what the candidate must confirm.
