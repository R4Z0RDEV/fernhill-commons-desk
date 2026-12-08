# Demo script (about 3 minutes)

For the Devpost video or a live presentation. Record at 1280×800 or larger, browser zoom
110–125%. Use the **deployed** sites (two origins); the local ones work the same
(`npm run serve`). Have the Commons Desk and the Neighbor Exchange open in two tabs.
Before recording, select **New chat** in each assistant and clear "My details".

## 0:00 – 0:20 · The problem

**Show:** the Commons Desk home page.

**Say:** "Help is split across many organizations. The town has a food bank and a free
clinic; neighbors offer rides and translation. Today a person has to visit each one. On the
open agentic web, each organization publishes its own agents, and they can work together
in *your* browser, with no platform in the middle and no account."

## 0:20 – 0:45 · It works with no AI at all

**Do:** in *Find help*, type `I need food on Saturday, I speak Spanish` → **Find help**.

**Say:** "The page's own search is plain rules: what is open that day, in which language,
who can use it. The agents use exactly the same code."

## 0:45 – 1:45 · Two sites, one answer, with consent

**Do:** open **My details**: Neighborhood *Eastside*, First name *Lan*, Phone *555-0199*
→ **Save in this tab**. In the assistant, send:
`I'm 70 with no insurance. Do I qualify for the free clinic, and can someone drive me there on Monday? I speak Vietnamese.`

**Point at:** the consent card. "Before anything is sent, the card names the other site's
**host** and shows the exact request. Notice it has no name and no phone number."
→ **Allow**.

**Point at:** the answer: the clinic's Monday hours, the screener's questions ("Are you
without health insurance…?": with no key it never guesses an answer from a chat message,
and the *Check eligibility* form gives an exact screening), and the Neighbor Exchange's
volunteers, with *Minh T.* who drives on Monday and speaks Vietnamese. Then the **Agents working for you** panel: "The Neighbor Exchange's agents were
loaded from *their* site and ran right here, on this page's router."

## 1:45 – 2:15 · What crossed, and what did not

**Do:** scroll to **Activity log**.

**Say:** "Every step is logged: the partner network fetched and validated, each model call
and tool. And the privacy boundary: *Private context sent: neighborhood. Withheld:
backend_token, first_name, phone.* That is the desk's network allowing exactly one field,
by name, with everything else (including the runtime's own private token) denied by
default. And there is no key: this is the site's rule-based
router, running inside the browser in a service worker. It's honest about being rules, not
AI."

## 2:15 – 2:40 · A real action, confirmed by the person

**Do:** send `Please ask Benefits Enrollment Help to call me back tomorrow morning. I'm Lan, 555-0199.`

**Point at:** the dialog: "The agent can propose, but only the person can confirm. The
dialog shows the destination and every detail." → **Send the request**. Show the reference
(FC-…) in the chat and in *Your requests in this tab*.

## 2:40 – 3:00 · Open, portable, conformant

**Do:** switch to the Neighbor Exchange tab, ask `Where can I get free food this week?`,
allow the card (the reverse direction), then open `fernhill_commons_desk.network.json` in a
new tab.

**Say:** "Both directions work. Each site's agents are public JSON that any conforming
runtime can load by URL. Add your own key in the settings to swap the rules for a real
model; the key goes only to your provider, never to the other site. It's built to the
Worldwide Agentic Web MVP spec and checked by the challenge's own validator, 111 unit tests
and 65 browser checks. The code is open source under MIT."

## Optional extras (if time allows)

- **BYOK:** ⚙ AI model settings → paste a key → Save and start → ask the first question
  again. Then **Delete setup**.
- **Decline:** ask about a volunteer ride and press **Decline**. The answer says the
  exchange was not contacted, and the log shows nothing was sent.
- **Wheelchair:** on the Exchange, `Who can drive me to a clinic on Tuesday? I use a wheelchair.` Rosa's accessible van comes first.

## Description blurb (for Devpost)

> **Fernhill Commons** is two open agentic websites (a town's civic help desk and a
> volunteer exchange) on two origins. Each publishes its agent network as public JSON and
> runs it in the visitor's browser. After a consent card, one site loads the other's agents
> to answer together: services open today in your language, eligibility from published
> rules, a volunteer driver who speaks Vietnamese. No server, no account, no key: the
> default router is a rule engine in a service worker, and visitors can bring their own AI
> key. Only one private field (your neighborhood) may cross sites; everything else is
> denied by default, and an activity log shows exactly what crossed. Built to the
> Worldwide Agentic Web MVP spec (Profile 0.3) with the challenge's reference runtime,
> unchanged. Checked by the challenge's validator, 111 unit tests and 65 headless-browser
> checks. MIT licensed.
