# RepoCity

See any public GitHub repo as a 3D city at night. Each file is a building, each folder is a district, and the project's history plays like a film.

**[Open RepoCity](https://repocity-m0bj.onrender.com)** (full version with accounts; the first visit can take about a minute while the free server wakes up)

**[Quick demo](https://ahanti05.github.io/repocity/)** (loads at once, no login)

I built it because opening a big, unfamiliar repo is confusing. A map is easier to start with than a list of folders.

## What it does

- **City:** bigger files are taller, and files that change often glow orange. Replay the history, or click a building to read the file.
- **Drone:** fly between the buildings with the keyboard or a thumb pad. The nearest file is named as you pass.
- **Sky:** clear night, rain, snow or sunrise. You can also save a photo of the city.
- **Dashboard:** languages, files over time, top people, largest folders and busiest files.
- **Links:** shows which file uses which, for JavaScript, TypeScript, Python, Java and C or C++.
- **Health:** suggestions such as very large files or missing tests, each with the files behind it.
- **Ask:** finds the files and lines that match a question. With an AI key it also writes an answer from those lines and cites them.
- **Compare:** two repos side by side.
- **Quick search:** press Ctrl + K to jump to a file, a page or any repo.
- **Saved repos and history:** in the browser, or on your account after you log in.
- **Accounts:** sign up, log in and log out with email or GitHub, change your password, or delete your account and data.

It works on phones and with a keyboard, and it respects the reduced motion setting.

## How it works

```
React + React Three Fiber  -->  Express API  -->  GitHub API
                                     |-->  MongoDB (accounts, saved repos, saved analyses)
                                     |-->  AI service (optional)
```

The analysis code in `shared/` runs on both sides. The server uses it with a token, a cache and rate limits. The demo on GitHub Pages has no server, so the same code runs in the browser there. The demo has no login or written AI answers.

Some choices worth explaining:

- **History without thousands of requests.** Reading every commit would use up GitHub's limit. RepoCity reads 10 to 13 evenly spaced moments and compares file hashes between them, so a repo costs at most about 25 requests.
- **One draw call for all buildings.** Up to 1,200 buildings are one instanced mesh, and shaders draw the windows, glow and traffic. Slow devices get fewer pixels first, then lose the glow effect.
- **The start page is one scene.** Scrolling moves the camera between five views and runs through the project's history, using the same city code as the app.
- **The drone cannot fly through walls.** Each step is checked against the buildings, and the drone slides along a wall instead of stopping.
- **Plots never move.** The map is worked out once from every file that ever existed in those moments, so buildings stay in place during replay.
- **Passwords are never stored.** The database keeps a salted scrypt hash. Login tries are limited, and changing the password logs out other devices. For GitHub login, the token is used once to read the public profile and is not kept.

## Run it

You need Node 20.12 or newer.

```
npm install
npm run build
npm run server
```

Then open http://localhost:3001. To change the code with live reload, keep the server running and start `npm run dev` in a second terminal.

Every setting is optional. Copy `.env.example` to `.env` to turn on the GitHub token, login, MongoDB or AI answers.

Run the tests with `npm test`. They use a pretend GitHub, so they need no internet.

## Limits

- Between two moments, several commits count as one change. "Changed in 5 of 9 steps" does not mean 5 commits.
- Very large repos show at most 1,200 files. If GitHub sends only part of a huge repo, the page says so.
- Links are found by reading import lines in up to 160 files, not by running the code, so some are missed.
- Ask uses keyword search (BM25), not embeddings. It can miss a file that uses very different words from the question.
- Only public repos work.
- There is no "forgot password" email yet, because that needs a mail service.

The example data comes from [express](https://github.com/expressjs/express) and [flask](https://github.com/pallets/flask): file names, sizes and commit messages only.
