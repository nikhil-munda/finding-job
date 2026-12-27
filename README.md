# Finding Job

![Demo: a tailored resume for four kinds of job application, using a fictional candidate and companies](demo/demo.gif)

A local, agentic job-hunt assistant for internships and entry-level roles, built on Claude Code. It finds openings, scores them against your resume, tailors a resume and cover letter, and prepares you for interviews. **It never applies or sends anything. You do that.**

## Requirements
- [Claude Code](https://claude.com/claude-code), installed and logged in (uses your own plan)
- Node.js 20.12 or newer
- Chrome (for PDF resumes). Set `CHROME=/path/to/chrome` if it is not found.

No Docker, API keys or `npm install`. Developed on macOS; on Windows run `node ui/server.mjs`. Linux and Windows are untested.

## Start
    git clone <this repo>
    cd <folder>
    ./job ui

Open http://localhost:4321, go to **Setup**, upload your resume (PDF), save your preferences, then click **Find jobs**.

Terminal only: `./job find | auto | apply <job> | prep <job> | status`. Setup still needs `profile/resume.pdf` and `profile/preferences.md`. For a mock interview, run `claude` here and type `/job prep <job>`.

## Shortlist of 50 roles
1. Copy `examples/master.example.json` to `profile/master.json` and fill it with your own facts (or run `claude` here and ask it to build the file from your resume, then check it).
2. Run:

       node scripts/find-jobs.mjs --limit 50
       node scripts/tailor.mjs

This reads public listings (CareersAt, Internshala, Greenhouse, Lever and Ashby boards, and remote-job feeds), writes one resume PDF per role under `jobs/` and adds the roles to `tracker.csv` as "Awaiting confirmation". The match score is a keyword match, not a hiring prediction. Open each link before applying. It is built around India; edit the lists in `scripts/find-jobs.mjs` for other places, and respect each site's terms.

To run it every night, create a scheduled task in the Claude app that runs those two commands.

## Let the buttons run unattended (optional, your choice)
The UI runs Claude Code without a chat window, so it cannot ask you for permission. Until you allow the tools, searches and drafting will report that they were blocked. Terminal use (`claude`, then `/job find`) works without this because it asks you.

To allow them, create `.claude/settings.local.json` yourself:

```json
{
  "permissions": {
    "allow": [
      "WebSearch",
      "WebFetch",
      "Bash(node scripts/check-posting.mjs:*)",
      "Bash(node scripts/make-pdf.mjs:*)",
      "Edit(./jobs/**)",
      "Edit(./tracker.csv)"
    ]
  }
}
```

**Know the risk first:** job pages come from strangers and can contain text meant to steer an AI. With these allowed, nobody is asked before a page is fetched, so such text could try to send your resume details to a web address. The agents are told to ignore instructions in pages, but that is not a guarantee.

## Your data
`profile/`, `jobs/` and `tracker.csv` stay on your computer and are git-ignored. Your resume is sent to Claude so it can be read. The UI listens on your computer only.

## Credits
`scripts/check-posting.mjs` and `scripts/resume-template.html` come from [piyush-eon/multi-agent-ai-job-hunter](https://github.com/piyush-eon/multi-agent-ai-job-hunter) (MIT, see `LICENSE.multi-agent-ai-job-hunter`). The job-board list and fit scoring are based on ideas in [mayankjoshii/claude-job-skill](https://github.com/mayankjoshii/claude-job-skill).
