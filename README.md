

## Business Rationale Behind the “Actionable-Time” Calculation


| **Business Goal** | **Why the time-calculation rule supports it** |
|---|---|
| **Capture only “actionable” hours** | The clock runs **only inside each team’s working window** (e.g. 08:00 – 18:15) and ignores nights, weekends, and local public holidays, so we measure time when a reviewer could realistically interact. |
| **Keep metrics fair across time-zones** | Every MR is timed in its author’s zone, using that zone’s window and holidays, so lead-time is comparable between Bucharest, Kyiv, Zagreb, Bangkok, etc. |
| **Report delays in familiar units** | After summing minutes we cap each calendar day at **8 h** and present results as “business days + hours” |
| **Prevent distortion from overtime spikes** | The 8-hour daily cap discards surplus minutes if someone works late, keeping trend lines stable and avoiding false alarms. |


## Why author TZ and reviewer TZ are two different stories

### How long did my MR sit waiting for review? (Time-in-Code-Review)
Author’s local TZ

	The author is the one waiting. If they create a merge request at 09:15 local and it is merged at 14:30 local, that is 5 h 15 m of their working day, no matter where the reviewer lives.

### “How quickly did a reviewer react?” (Per-reviewer response time)
Reviewer’s local TZ	

    We want to know how long it took the reviewer to act once the MR entered their own working window. If Adrian in Bucharest raises an MR at 18:00 EET, Bob in Bangkok should not be blamed for “twelve hours of delay” when the first possible moment he was at his desk was 09:00 ICT.

Using one time-zone for both metrics would systematically penalise the person on the other side of the planet.


Bottom line:
The algorithm isolates actionable review time—the minutes an MR could have been progressed by an available reviewer—so that lead-time KPIs reflect controllable factors (staffing, process, prioritisation) and exclude uncontrollable ones (sleep, weekends, local holidays).