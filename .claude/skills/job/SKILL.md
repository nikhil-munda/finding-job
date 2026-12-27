---
name: job
description: Simple job hunt for internships and entry-level roles - find open jobs, tailor a resume and cover letter, prepare for interviews, track status. Use for /job or any job search, resume or interview prep request in this project.
argument-hint: find | shortlist | auto | apply <job> | prep <job> | status
---
Request: $ARGUMENTS

Follow the rules in `CLAUDE.md`.

- `find`: run the scout agent, show its table, ask which jobs to pursue.
- `auto`: run the scout agent, then the resume agent for up to 3 open, eligible roles with Status "Found" and Fit 70 or more, and set those to "Ready to Apply". Do not ask questions in between. End with what needs the candidate's review.
- `shortlist`: make sure `profile/master.json` exists (facts from the resume only, same shape as `scripts/tailor.mjs` reads), then run `node scripts/find-jobs.mjs --limit 50` and `node scripts/tailor.mjs`. Show `jobs/shortlist.json` as a numbered list and ask which numbers to apply to. Submit nothing before the candidate confirms the numbers.
- `apply <job>`: run the resume agent. Show the changes, unmet requirements and file paths. The candidate submits; when they say they did, set Status "Applied" and Date Applied in `tracker.csv`.
- `prep <job>`: run the prep agent. Then offer a mock interview here, one question at a time, with honest feedback after each answer.
- `status`: read `tracker.csv`; show open items by deadline and the next action. Update rows when the candidate reports news.
- empty or anything else: list the commands and suggest the most urgent next step.

Stop after each step and ask before the next.
