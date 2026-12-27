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
2. They write with the Pencil. The small x beside a box clears it. The attempt ends when they tap Done.
3. "Practise again" starts another go straight away. Tap a test under Progress for its times, chart and most
   missed questions. Only attempts with everything right count towards the best time.
4. If an answer could not be read, a parent taps it and enters what was written. To check the handwriting reading,
   compare every "Read as" with the writing, fix any mistakes and tap "All readings are right".

New tests come from files: see [TEST-FILES.md](TEST-FILES.md).

## Results
Results stay on that iPad and are not sent anywhere. Deleting the icon deletes them, so use Share to save
copies to iCloud (Share > Save to Files): one attempt as a picture and data, or all results as data.

## Changing the app
Run the checks with `node Tools/web_tests.mjs`, and `node Tools/web_tests.mjs writing 0.5 1` for the handwriting reading. After changing any file in `docs`, change `VERSION` in
`docs/sw.js`, or iPads will keep using their saved copy.

## Other folders
- `MathsTrial.swiftpm`: the earlier iPad app. Swift Playground on iPadOS 27 crashes when running it.
- `Preview`: screenshots of that earlier app
- `Tools`: digit-model training and automated checks
