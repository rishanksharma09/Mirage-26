# MIRAGE: THE HEIST

## Complete Game Concept & Gameplay Design

**Tagline:** One campus. 50 locations. One legendary diamond.

## 1. The Concept

MIRAGE: THE HEIST is a competitive, campus-wide treasure hunt. Teams
explore the university, solve clues, discover virtual objects, collect
points, and compete to finish with the highest score.

The game is an open-world experience rather than a fixed sequence of
missions. There are approximately **50 discoverable locations** across
campus. Teams receive different starting clues and choose their own
routes and strategies.

**Objective:** Collect valuable objects, earn as many points as
possible, and finish at the top of the leaderboard.

**Duration:** Approximately 150 minutes (2.5 hours).

## 3. Pre-Game Briefing

All participating teams assemble in the **lecture theatre** before the
game begins.

The briefing covers: - Introduction to the heist storyline. - Rules and
scoring system. - Instructions for using the MIRAGE app. - Team identity
and game access.

When the game starts, every team receives a **randomly assigned first
clue**. Different teams receive different starting clues, distributing
participants across campus instead of sending everyone to the same first
location.

## 4. Campus Exploration: 50 Discoverable Locations

Approximately **50 hidden locations** are distributed across campus.
Each location contains a discoverable virtual object.

Teams interpret clues, navigate to locations, verify their presence, and
collect objects through the app.

### Object categories and points

  Object category       Points
  ----------------- ----------
  Common object            100
  Uncommon object     150--200
  Rare object         300--500

Approximately **2--3 rare locations** contain particularly valuable
objects. Rare locations should be harder to discover and revealed
through clues rather than directly displayed on the map.

### Collecting an object

1.  The team receives a clue.
2.  The team works out which campus location it refers to.
3.  The team navigates to that location.
4.  The app verifies that the team is within the location's GPS
    geofence.
5.  The team scans the area and discovers the virtual object.
6.  The team collects the object and receives its points.
7.  The app reveals the next clue.

## 5. The Object-to-Object Clue Chain

**Every collected object provides a clue to another object that the team
has not collected yet.**

Finding an object does not simply award points; it also gives the team a
lead on its next discovery.

**Example:** - A team finds and collects a briefcase near the library. -
The briefcase awards 100 points. - After collection, ORACLE reveals a
clue pointing towards an uncollected object near the auditorium. - The
team finds that object, receives its points, and gets another clue. -
The process continues as the team explores campus.

### Clue-chain rules

-   The next clue must point to an object the team has **not yet
    collected**.
-   Clues can be randomized or selected from a set of valid clues for
    that team.
-   The app must avoid sending a team back to an object it has already
    collected.
-   If several uncollected objects are available, the system can choose
    based on distance, difficulty, or randomness.
-   Teams remain free to explore other known or discovered locations; a
    clue is guidance, not a mandatory route.
-   Rare objects can be revealed through particularly cryptic clues or
    special clue conditions.

**Find an object → Earn points → Receive the next clue → Find another
object → Repeat.**

This creates a continuous discovery loop and gives teams a reason to
keep exploring.

## 6. Random Power-ups

Every **30 minutes**, all teams receive a randomly assigned power-up.
Each power-up remains active for the **next 10 minutes**.

### Suggested power-ups

  -----------------------------------------------------------------------
  Power-up                            Effect
  ----------------------------------- -----------------------------------
  Double Loot                         Objects collected during the next
                                      10 minutes earn 2× points.

  Extra Hint                          Gives the team an additional hint
                                      for a clue.

  Rare Radar                          Provides a clue pointing towards a
                                      rare object.

  Location Reveal                     Reveals the approximate location of
                                      a nearby uncollected object.

  Shield                              Protects the team from one eligible
                                      penalty.
  -----------------------------------------------------------------------

For the first version, prioritize **Double Loot, Extra Hint, and Rare
Radar**. Other power-ups can be added if development time permits.

Power-ups should be clearly displayed in the app, including their effect
and remaining duration.

## 7. Surprise Event: Security Scan

Approximately **45--50 minutes after the game begins**, ORACLE sends a
surprise security alert to all teams.

### Example notification

> **SECURITY ALERT**
>
> The Curator has detected suspicious activity across campus.
>
> All active agents must report to **COS** for mandatory security
> verification.
>
> Failure to comply within the given time will result in a **100-point
> penalty**.

### Security scan rules

-   Every team receives the same notification.
-   Teams must report to COS within the specified time window.
-   Teams that successfully complete the scan receive no penalty.
-   Teams that fail to report before the deadline receive **−100
    points**.
-   A reporting window of approximately **5--7 minutes** is recommended,
    depending on distance and accessibility.

This surprise event interrupts normal exploration, creates urgency, and
forces teams to decide when to leave their current route.

## 8. Game Timeline

The planned game duration is **150 minutes**.

  -----------------------------------------------------------------------
  Time                                Event
  ----------------------------------- -----------------------------------
  Before start                        Teams assemble in the lecture
                                      theatre; briefing and app setup

  0 min                               Game begins; teams receive
                                      different randomized starting clues

  30 min                              First random power-up is issued

  45--50 min                          Surprise security scan notification

  60 min                              Second random power-up is issued

  90 min                              Third random power-up is issued

  120 min                             Fourth random power-up is issued

  145 min                             Final warning; teams are informed
                                      that the game is about to end

  150 min                             Game ends; scoring is finalized and
                                      leaderboard is displayed
  -----------------------------------------------------------------------

Each power-up lasts for the 10 minutes following its activation.

## 9. App Features

  Section       Purpose
  ------------- -------------------------------------------------------------
  Home          Team score, progress, active power-up, and latest updates
  Map           Campus map and relevant location information
  Clues         Current clue and clues received from collected objects
  Inventory     Collected objects, points, hints, and active power-ups
  Leaderboard   Team rankings
  ORACLE        Story transmissions, alerts, hints, and event notifications

The app should show a clear collection confirmation whenever a team
successfully collects an object.

## 10. Scoring and Winning

At the end of the 150-minute game, the system calculates each team's
final score.

**Final Score = Object Points + Power-up Bonuses − Penalties**

The calculation includes: - Points from collected common, uncommon, and
rare objects. - Additional points earned through power-ups. - Penalties,
including the security-scan penalty.

The team with the **highest final score wins MIRAGE: THE HEIST**.

### End-of-game leaderboard

The leaderboard can display: - Team name. - Final score. - Total objects
collected. - Rare objects collected. - Number of locations explored. -
Security scan completion status.

Final rankings and the winning team are announced once scoring is
complete.

## 11. Core Gameplay Loop

**Receive clue → Decode clue → Navigate → Enter GPS geofence → Scan area
→ Discover object → Collect object → Earn points → Receive clue to
another uncollected object → Continue exploring.**

Power-ups and surprise events add strategic decisions to this loop.

## 12. Important Game Rules and Implementation Considerations

### A. Prevent duplicate collection

A team should not be able to collect the same object more than once. The
backend should validate every collection and record which objects each
team has collected.

### B. Decide whether objects are shared or team-specific

A recommended starting model is **one collection per team per object**.
Multiple teams can discover the same object, avoiding an unfair
advantage for the first team to reach a location.

If objects are globally limited, the first team to collect an object
claims it and prevents other teams from collecting it. This creates a
more aggressive race but may disadvantage teams based on their starting
clues. The final rule should be communicated before the game starts.

### C. Keep the clue chain valid

The clue-generation system must only select objects the team has not
already collected. If a clue's target becomes unavailable or invalid,
the system should issue another valid clue.

### D. Keep rare objects challenging

Rare locations should not be directly revealed. Use more cryptic clues
or special conditions to make discovering them rewarding.

### E. Validate collections securely

Use GPS to check whether a team is near a location, but award points
only after server-side validation. The backend should prevent duplicate
submissions and obvious location spoofing where possible.

### F. Make event rules fair

-   All teams receive power-ups at the same scheduled intervals.
-   The security scan has a clear deadline.
-   The reporting location is accessible to all teams.
-   Power-up effects and durations are visible in the app.
-   The game has a clear end time, after which new collections are
    rejected.

## 13. What Makes MIRAGE Different?

MIRAGE is not a conventional treasure hunt where every team follows the
same fixed route. It is a competitive, open-world heist where:

-   Every team starts with a different clue.
-   Every collected object leads to another uncollected object.
-   Teams choose their own routes and priorities.
-   Rare objects offer high-value rewards.
-   Random power-ups create temporary opportunities.
-   Surprise security scans interrupt exploration.
-   Teams balance speed, strategy, and discovery.

Teams constantly face decisions: - Should we chase a rare 500-point
object or collect several nearby common objects? - Should we use our
hint now or save it for a difficult clue? - Should we plan around a
Double Loot power-up? - Should we travel farther for a potentially
valuable object? - Can we complete the security scan without losing too
much exploration time?

**The central idea: Every team has the same ultimate objective, but each
team creates its own path to the highest score.**

------------------------------------------------------------------------

# MIRAGE: THE HEIST

### Explore the campus. Follow the clues. Collect the most points.
