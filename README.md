# Maths Practice

Timed, handwritten maths practice for iPad and Apple Pencil. `docs/` is the web app: plain files, nothing to build.

## Put it on an iPad
1. Publish the `docs` folder on a web host with https, such as GitHub Pages.
2. On each iPad, open the address in Safari, then tap Share > Add to Home Screen.
3. Open it from the new icon once while online. After that it works offline.

Always open it from the icon: Safari and the icon keep separate results.

## Use it
1. Choose a test and tap Start. The child taps the page to flip it, which starts the timer. It counts up and never
   cuts them off.
2. They write with the Pencil. The small x beside a box clears it. The attempt ends when they tap Done. If any boxes are
   empty, the app checks first.
3. "Practise again" starts another go straight away. Tap a test under Progress for its times, chart and most
   missed questions. Only attempts with everything right count towards the best time.
4. Add each child under "Who is practising?" to keep their times and progress apart. Open an earlier attempt to choose
   whose it is. "Copy these numbers" (four goes of 12, best spread over a few days) lets the app adapt its reading to that
   child. The adapted reading is only used when it does better on numbers it had not seen.
5. Earning a star (everything right within the target time) masters a skill. Times tables need the star in random order. "Choose skills" lets a parent add or remove
   skills. With three or more, Mixed mastery gives 15 questions shared between them.
6. If the app cannot read some answers, it asks the child to write them again, untimed, before showing any marks. A rewrite
   only counts if it is clear and the first try could be the same number. Anything else stays orange: a parent
   taps it and enters what was written. Both tries are shown. To check the handwriting reading,
   compare every "Read as" with the writing, fix any mistakes and tap "All readings are right".

Changing a reading, confirming readings, moving or deleting attempts, removing a child and choosing skills all need the
4-digit parent code, chosen on the home screen of each iPad. It locks again on leaving the page. A forgotten code can be
replaced 24 hours after asking, and the home screen shows that this happened. Results are kept.

New tests come from files: see [TEST-FILES.md](TEST-FILES.md).

## Results
Results stay on that iPad and are not sent anywhere. Deleting the icon deletes them, so use Share to save
copies to iCloud (Share > Save to Files): one attempt as a picture and data, or all results as data.
"Delete all attempts" removes the chosen child's attempts for good, once those words are typed.

## Changing the app
Run the checks with `node Tools/web_tests.mjs`, and `node Tools/web_tests.mjs writing 0.5 1`
and `node Tools/web_tests.mjs learning 1` for the handwriting reading. After changing any file in `docs`, change `VERSION` in
`docs/sw.js`, or iPads will keep using their saved copy.

## Tools
- `web_tests.mjs`: the checks above
- `handwriting.mjs`: makes up handwriting, for training and checks
- `make_training.mjs` and `train.cpp`: retrain the digit reading and write `docs/weights.js`. The comments at the top of each say how to run it.
