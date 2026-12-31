# Performance

Measured on 2026-12-31, LectureFlow 0.13.0 (commit `0581dc6`).

**These are not the numbers of a small server in a lecture hall.** Server and load
generator ran on the same machine (AMD Ryzen 9 3900X, Linux 6.8) over loopback,
so there is no Wi-Fi and no network delay. The four containers shared 2 cores (of
that CPU, faster than a small server's) with 4 GB of memory limits between them;
the load generator used other cores. Repeat this from a second machine before
relying on it.

## Results with 600 participants

Times in milliseconds: median / 95% / 99%.

| What | Target | Measured | Checked |
|---|---|---|---|
| Join, over 30 s | 95% under 2000 | 11 / 21 / 33 | 600 of 600 |
| Quiz answers within 5 s | 95% under 500 | 1 / 15 / 25 | 600 confirmed, 600 stored |
| Poll votes within 5 s | – | 2 / 5 / 18 | 600 confirmed, 600 counted |
| Host sees the result | under 1000 | 19 (poll), 54 (quiz) | |
| Chat: 60 messages | – | 21 / 47 / 66 | 60 stored |
| All connections drop at once | – | back after 1240 / 1823 / 1883 | 600 of 600 |

Messages each client received, a whole scenario including joining: 14 (poll with
600 votes), 27 (quiz with 600 answers), 84 (chat). Votes are bundled, so this does
not grow with the number of votes.

## Restart during a quiz

The app container was killed while answers were arriving and started again.

| Participants | Confirmed / stored | Away: median / 95% / longest 1% |
|---|---|---|
| 200 | 200 / 200 | 3.6 s / 6.4 s / 6.6 s |
| 600 | 600 / 600 | 3.7 s / 6.5 s / 6.7 s |

Target: everybody back in under 10 s, no answer lost.

## Lecture of 10 minutes, 600 participants

Ten rounds of chat, polls and quizzes with panic buttons, run twice on the same
app. No errors; in each run 240 messages, 1800 votes and 1800 answers, all stored.

| Container | CPU average / peak (100% = one core) | Memory |
|---|---|---|
| app | 6% / 35% | 76 → 89 MiB, second run 90 → 93 MiB for 8 minutes |
| redis | 2% / 9% | 5 → 6 MiB |
| postgres | 2% / 5% | 30 MiB |
| caddy | 3% / 23% | 97 → 102 MiB |

At the end of the second run `docker stats` showed the app jump to 138 MiB. Right
afterwards its own memory (anonymous pages) was 84 MiB and the rest was mostly
file cache, so this does not look like a leak. Watch `process_resident_memory_bytes`
over a real 90-minute lecture.

## Lists with 10,000 entries

`pnpm --filter @lectureflow/loadtest explain` (test database): the quiz list takes
18 ms and the results list 17 ms. Both use an index on the owner and read the
whole question table to count, which is fine at this size.

## What was not needed

The targets were met without caching snapshots or logins, without sending less
quiz state and without a second instance.
