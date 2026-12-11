<!--
  The screensaver of the projection (/exhibit/timeline).

  When nobody has touched the iPad or moved the mouse for `idle` seconds,
  the projection shows these lines, one at a time, like a billboard: white
  capital letters on black, all the same size. A touch brings the timeline
  back.

  Edit freely, then reload the projection page (no need to rebuild):
    - settings go between the two --- lines at the top
    - under "# en" the English lines, under "# de" the German ones,
      one per line, shown in this order, then again
    - [drawing]  the drawing of all reports, growing until it is whole,
              then held whole for `drawing` seconds; [drawing 60]: 60
    - [latest]  the newest `latest` reports (of those chosen on the iPad),
              one after another, `seconds` each: the date, then the title;
              [latest 3]: the newest 3
    - empty lines and these comments are ignored
-->
---
idle: 480       # seconds without any touch before the screensaver starts
seconds: 8      # seconds each line stays
duration: 120   # seconds the screensaver lasts, then the timeline tour again
size: 110       # size of the letters, in beamer pixels
drawing: 20     # seconds a [drawing] stays once whole
latest: 5       # how many reports a [latest] shows
---

# en
Who is looking?
What remains?
[latest]
[drawing]
Who reports, and who is reported?
What do we not see?

# de
Wer schaut hin?
Was bleibt?
[latest]
[drawing]
Wer meldet, und wer wird gemeldet?
Was sehen wir nicht?
