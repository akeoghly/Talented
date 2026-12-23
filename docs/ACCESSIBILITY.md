# Accessibility and app states (ROADMAP C3)

Target: WCAG 2.2 AA. Checked on 23 Dec 2026 with axe on 26 app screens (in the web version of the app) and the website, plus tests in the code.

**Not done yet:** nobody has used the app with a real screen reader. That needs a phone, and it's the check most likely to find something new. The 15-minute script is below.

## Checklist

| Check | Result |
|---|---|
| Contrast: text 4.5:1, large text and icons 3:1 | Pass; tested for every colour pair in `packages/core` |
| Touch targets 44 × 44 | Pass in the apps. On the web, switches are 40 × 20 and one admin button is 31 high; both meet WCAG's 24 × 24 minimum or its spacing rule |
| Every control has a name and a role | Pass |
| Headings and landmarks | Pass |
| Reporting a message without a long press | Pass; offered as a screen-reader action |
| Text grows with the phone's setting | Pass in code. Tab labels and similar small text stop at 1.3×, so they still fit. Check on a phone |
| Meaning never by colour alone | Pass; statuses have words |
| Empty screens say what to do next | Pass |
| Errors say what went wrong, with "Try again" | Pass |
| No connection: a banner, saved content stays, nothing is lost | Pass; tested by cutting the connection |
| Unknown page | Pass |

**Accepted:** axe notes that tabs with a badge, the calendar and the profile editor have spoken names that don't start with exactly the visible text ("Inbox, 2 unread"). The spoken name says more, and the visible word is in it.

## On a phone (15 minutes on each of iPhone and Android)

Turn on VoiceOver (iPhone: Settings › Accessibility) or TalkBack (Android). Swipe right to move, and double-tap to press.

1. Sign in with a code. Is each field announced, and the error if the code is wrong?
2. Open a casting and apply. Are the fee and dates read in an order that makes sense?
3. Open a conversation. Do you hear who sent each message? Is "Report this message" among the actions?
4. Confirm a callback. Are you told that it worked, and the address?
5. Calendar: is each day read with its date and state?
6. Turn the screen reader off and set text to the largest size. Look at Castings, a conversation and Profile. Is anything cut off?

Send me what sounded wrong, with the screen's name.
