# Prompt Log: MacBook Intake & Inventory System

How this project was built with an AI coding assistant (Claude Code): the prompts I used, the problems I ran into, and what the AI did about each one.

**About this log**
- Every prompt below is copied word for word from the session history (8–11 Dec 2026), typos included. Nothing has been rewritten to look better.
- The product plan (PRD) and the first version of the code were written before this session, so those prompts aren't included here.
- Each step lists: **Prompt → Problem / goal → What happened → Result**.
- Short follow-ups like "Yes, clean up" are included because they show where I approved or stopped the AI's actions.

**Stack:** Next.js 15 + React 19 + Tailwind, Supabase (Postgres + Storage, run locally in Docker), Vercel AI SDK with Google Gemini, Cloudflare Tunnel for phone testing.

---

## Phase 1: Checking the project against the plan

### Step 1: Audit
> **Prompt:** `/codebase-audit` make sure the plan we have created is properly implemented. Make sure to run and check the project.

- **Goal:** find out whether the code matched the PRD (26 functional and 9 non-functional requirements).
- **What happened:** the AI read the code, ran the build, typecheck and tests, and compared each requirement with the plan.
- **Result:** most features were built and the build passed. But security (login, database access rules/RLS) had been skipped, reservations never expired, and a few bugs turned up.

### Step 2: Choosing what to fix
> **Prompt:** Yes, start fixes
>
> *(I interrupted it)*
>
> **Prompt:** No need for auth fixes at the moment. Do the other, the main goal is that we need to make sure the app works. Can i run it from my phone as well? for test purpose?

- **Why I interrupted:** it was starting with login/security, but my priority was a working app first.
- **Fixed:**
  - Retaken photos being ignored.
  - "13-inch" MacBook Air listed as "14-inch".
  - Reservations not expiring (new database migration).
  - The app now runs on my local network so I can open it on my phone.
- **Lesson:** setting a clear priority ("make sure the app works") changed what the AI worked on.

---

## Phase 2: Getting it working on my phone

### Step 3: Phone couldn't connect
> **Prompt:** http://192.168.68.104:3000 nothing happens

- **Problem:** the page didn't load on my phone.
- **Cause found:** the Mac's firewall was blocking incoming connections, including for `node`.
- **Result:** the AI told me which firewall settings to change and left it to me (it wouldn't change security settings itself). After that, the app worked on my phone.

### Step 4: AI not reading the photos
> **Prompt:** it works now on my phone but why ai is not caputuring details from picture

- **Problem:** after photographing the "About This Mac" screen, no specs were filled in.
- **Causes found (three bugs):**
  1. An empty `GOOGLE_GENERATIVE_AI_API_KEY=` line in `.env.local` was overriding the real key in `.env`.
  2. The AI model `gemini-2.5-flash` had been retired for new accounts.
  3. The chip check rejected "Apple M2" because the catalogue stores just "M2".
- **Result:** tested with sample screenshots, and every field was filled in.

### Step 5: Upload failing silently
> **Prompt:** can you check the logs? i uploaded the photo nothing happens - make sure to take me to the screen where data is being extracted or a loading screen. or at least a bar how long it will take to complete all the parameter and note what not found couldn't added to the list.

- **Problem:** still nothing on the phone, and no feedback.
- **Cause found in the server logs:** every phone upload failed with `no boundary found in multipart body` (HTTP 500). iPhone Safari returned saved photos in a broken state, and the app quietly retried forever.
- **Result:**
  - Photos now upload directly.
  - Errors are shown, with 3 retries at most.
  - A progress screen shows the extraction and lists what couldn't be found.
- **Lesson:** asking it to *check the logs* found the real cause much faster than guessing.

### Step 6: Understanding the tech
> **Prompt:** check the error
>
> *(I interrupted it)*
>
> **Prompt:** are we using Google OCR?

- **Answer:** no. It uses Gemini, an AI model that reads images and returns structured fields, not plain OCR text. The AI explained why that suits this job better.

### Step 7: When extraction should start
> **Prompt:** After two photos are then then start the extraction
>
> after that work on the fixes

- **Problem:** extraction started too early, and Google returned "model overloaded" errors.
- **Result:**
  - Extraction now waits until both photos (About and Power) are in, in either order.
  - It re-runs when a photo is retaken.
  - It falls back to other Gemini models when one is busy.

---

## Phase 3: UI/UX redesign

### Step 8: Research-based redesign
> **Prompt:** Improve UI UX - use mobbin to do the research and apply the changes

- **What happened:** the AI looked up real app screens on Mobbin (for example, scanner screens from Cash App and Deepstash) and redesigned four phone screens to match those patterns.
- **Result:**
  - A camera viewfinder with one big "Take photo" button.
  - Green ticks on done photos, with "Retake".
  - Clearer lists.

### Step 9: Simplifying the confusing flow
> **Prompt:** Make the App UI changes and work on the design decisions right now the whole feature is confusing. Donot list uncessary data that not published. Test as a user.

- **Problem:** drafts, sold items and stock were all mixed together.
- **Result:**
  - Unpublished MacBooks stay in Intake, with a progress bar and a "Next step" hint.
  - Stock only shows what can be sold.
  - Each step has one main button.
- **Testing:** the AI took one MacBook through the whole flow as a user (photos → AI → publish → Stock → sale), found 4 bugs, and fixed them.
- **Lesson:** "Test as a user" made it check the full journey, not just whether the code compiles.

### Step 10: Cleaning up test data
> **Prompt:** Yes, clean up
>
> **Prompt:** Yes, delete them

- The AI listed exactly what it would delete and waited for my approval each time. It only touched my local database.

---

## Phase 4: Testing from anywhere (Cloudflare Tunnel)

### Step 11
> **Prompt:** command to run cloudflare tunnel

- **Result:** I got the command `cloudflared tunnel --url http://localhost:3000`. The AI also changed `next.config.ts` (`allowedDevOrigins`), because without it the buttons wouldn't work through the tunnel.
- **Problem I hit next:** I ran the tunnel, but pressed Ctrl+C a second later, so the link returned error 530. The AI read my terminal output and explained what had happened.

---

## Phase 5: New features

### Step 12: AI chat, adding MacBooks, dashboard charts
> **Prompt:** Let's add Vercel AI SDK to implement an AI Chat inside so that owner simply chat ask about sales, update that using a serial no product is sold or not.
>
> Then let's add a option to add new macbooks as well.
>
> On dashboard add relevant charts as well.

- **Result:**
  - An Assistant chat answers sales questions and checks or marks MacBooks sold by serial number. It asks for confirmation before changing anything.
  - Short prices like "92k" or "1.2 lakh" are understood.
  - The Dashboard has charts.
- **Problems hit:**
  - Gemini needed an upgrade to AI SDK v7 (the "thought signature" error).
  - The free Gemini key allows only about 20 requests per day.

### Step 13: Brand-new MacBooks without photos
> **Prompt:** For new macbook listing no need for taking photos. We will taking it from the internet.
>
> You will give me options. starting from macbook m3 with all options.

- **The AI asked me two questions first.** I answered "Brand-new sealed only" and "Preload Apple's images".
- **Result:**
  - A picker for every MacBook from M3 onwards: model → chip → memory → storage → colour → price.
  - Only combinations Apple actually sells can be picked.
  - Apple's product photo is added automatically.

### Step 14: Draft rules, buttons and three prices
> **Prompt:**
> * Donot create draft unless a picture is taken (on used macbooks)
> * Highlight the new macbook add button as well. Make sure to add two buttons side by side.
> * Also add the current market price or a option suggested market price + selling price + wholesale cost (for new macbook)
> * An option to refetch data or price as an iption it's only wokr once users click on the button.

- **Problem:** opening the "add" screen created empty drafts in the database.
- **Result:**
  - A used MacBook is only saved once its first photo uploads.
  - Two highlighted buttons sit side by side: "Used MacBook" and "New (sealed)".
  - Market price, selling price and wholesale cost, with profit shown.
  - The market price is looked up with Gemini + Google Search **only when I tap "Check market price" / "Refetch"**, and then cached.
- **Limit:** the live price lookup couldn't be tested that day because the free AI quota had run out. The AI said so clearly instead of claiming it worked.

> **Prompt:** Yes, delete them *(two old empty drafts)*

### Step 15: Saving chats, actions on the Stock table
> **Prompt:** okay let's store the chats as well of the user in local storage.
> on stock page - add an option to record sold from table + changing status from the table also a filter for sold as well add that option.

- **Result:**
  - Chat history is saved in the browser, with a clear button.
  - In the Stock table you can record a sale, change status and filter by "Sold".

---

## Phase 6: Git, deployment and setup questions

### Step 16: Git push failing
> **Prompt:** what's wrong with git push?

- **Cause:** `could not read Username for 'https://github.com'`, meaning Git had no GitHub login on this machine.
- **Fix:** run `gh auth login`, then `git push -u origin main`.

### Step 17: Moving to an online Supabase database
> **Prompt:** If i want to connect to supabase online project what are the steps i need to follow?
>
> **Prompt:** What about simply uploading?
>
> **Prompt:** Okay it's on a diff pc one of my friend using my codebase since it's a dummy project. How he can setup his own supabase
>
> **Prompt:** what about connect to a project? orm, direct or framework or server?
>
> **Prompt:** are you saying NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY value should be put inside ANON-KEY
>
> **Prompt:** What about photos migration?
>
> **Prompt:** do we have that option once live Supabase URL will be replaced?

- **What I learned:**
  - Enable `pg_cron`, then `supabase link` + `supabase db push`. Alternatively, paste the 5 migration files into the SQL editor in order.
  - In the "Connect" dialog, choose **App Frameworks → Next.js**. The app uses supabase-js, not an ORM or a direct connection string.
  - The new "publishable" key goes into the `NEXT_PUBLIC_SUPABASE_ANON_KEY` variable, because that's the name the code reads.
  - Photo buckets are created by a migration. Existing photo files have to be copied separately.
  - My friend can run his own Supabase locally with Docker (`npx supabase start`) and needs his own Gemini key.
  - **Warning repeated by the AI:** there's no login yet, so the app shouldn't be put online publicly.

### Step 18: Running it again
> **Prompt:** run the project
>
> **Prompt:** local IP should be something 198
>
> **Prompt:** run the tunnel

- **Problem:** I expected a 192.168.x.x address, but the Mac was on a different network that gave it 10.x.x.x.
- **Result:** the AI explained this, then started the Cloudflare tunnel, which gave an `https` link that works from any network (and the phone camera needs `https`).

### Step 19: This log
> **Prompt:** Provide me with prompts - whole projects step by step - so i can show my teacher this was issues ihave faced and this are the pompts ive used.
> * he will want to see the prompting

## Phase 7: Review, login, voice agent and evaluation

### Step 20: Review and two fixes
> **Prompt:** check for the latest changes and rate it out of 10.
>
> **Prompt:** Yes, fix both

- **Problem:** a real Deepgram key had been pasted into `.env.example`, and Intel Macs were priced by a model trained only on Apple-silicon ads.
- **Result:** the template was emptied (the key should be rotated), and Intel units get no price suggestion.

### Step 21: Login
> **Prompt:** Okay lets implement the login function using supabase auth
>
> **Prompt:** There will be 1 admin user for now. We will have only login. Since we donot need multi auth since it's for specific company. Maybe roles later on.

- **Result:** one administrator account, no sign-up; every page and API route checks the session.

### Step 22: Deepgram Voice Agent
> **Prompt:** https://developers.deepgram.com/docs/build-a-voice-agent-javascript have we implemented this version of voice agent?
>
> **Prompt:** Build a prototype

- **Problem found while testing:** the agent passed codes to tools in their spoken form ("M B 2612 588"), so lookups failed.
- **Result:** a second voice mode ("Voice: Agent"); codes are converted back to the stored form; 1.7–2.7 s per turn with a tool call.

### Step 23: Finishing the thesis
> **Prompt:** Looks great!  Let's finish up the thesis.

- **Problem found:** reading every reply of the 50-command assistant test showed that a search answered "15" when 57 units matched, because the tool returned only 15 without saying so.
- **Result:** the tool now returns the total and price range; final score 47/50 (94%), no unconfirmed changes.

---

## Main problems and how they were solved

| # | Problem | Root cause | How it was found |
|---|---|---|---|
| 1 | Phone couldn't open the app | Mac firewall blocking `node` | AI checked firewall settings |
| 2 | AI read nothing from photos | Empty API key override, retired model, chip name mismatch | Tested with sample images |
| 3 | Uploads silently failed on iPhone | Safari returned broken saved photos (`no boundary` error) | **Server logs** |
| 4 | "Model overloaded" errors | Google capacity limits | Error message → added fallback models |
| 5 | AI chat errors with Gemini | Old AI SDK version | Upgraded to AI SDK v7 |
| 6 | Free AI quota running out | Free tier: about 20 requests/day | Price lookup only runs on a button tap, and is cached |
| 7 | Empty drafts piling up | A draft was created when the screen opened | Changed so it's created on the first photo |
| 8 | Tunnel link gave error 530 | Tunnel stopped with Ctrl+C | AI read the terminal output |
| 9 | `git push` failed | No GitHub login | Error message |
| 10 | Wrong local IP | Different Wi-Fi network | Checked network interfaces |

## What I learned about prompting

1. **Give the goal and the priority.** "The main goal is that we need to make sure the app works" stopped it from spending time on login first.
2. **Ask for evidence.** "Check the logs" found the real upload bug.
3. **Ask it to test like a user.** "Test as a user" found 4 bugs that the typecheck missed.
4. **Point to a reference.** "Use mobbin to do the research" gave design decisions based on real apps.
5. **Use one bullet per change.** The bullet-list prompt in Step 14 got all four changes done and checked one by one.
6. **Interrupt when it goes the wrong way.** I stopped it twice and redirected it.
7. **Approve destructive actions yourself.** Deletions only happened after my "Yes".
8. **Ask follow-ups until it's clear.** The Supabase questions (Step 17) went from general to very specific.
