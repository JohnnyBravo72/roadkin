# Questions for the legal check

For the lawyer (February 2027), with the drafts [PRIVACY_POLICY.md](PRIVACY_POLICY.md) and [TERMS_OF_USE.md](TERMS_OF_USE.md). The drafts describe the app as built on 28 December 2026. RoadKin is a free app for motorcycle riders in Latvia, run by one person, with no ads and no payments in the app.

## The owner fills in first

1. Who runs RoadKin: a private person or a company, with the name, number and address that riders will see.
2. The support email address: approadkin@gmail.com for now (28 Dec 2026), the same Gmail account that sends the sign-in codes. It changes once RoadKin has its own domain. **For the lawyer**: may an ordinary Gmail account be used for this, and which agreement with Google does it need?
3. The email provider that replaces the project's Gmail account.
4. How long our own copies of the database are kept (`npm run dump:live`). Suggested: 30 days, then deleted. The policy must then name them beside the provider's backups.
5. How long support emails are kept. Suggested: 12 months.

## Privacy

1. **16 and older**: is asking enough, and may a rider of 16 or 17 accept the terms without a parent under Latvian law?
2. **Legal bases** (policy, section 7): are they right, above all for SOS, emergency contacts and the staff log?
3. **SOS**: "someone is hurt" can be health data. Which exception in GDPR Article 9 covers it, also when it is about another person?
4. **Emergency contacts** are told by the rider, by text. Is that enough under Article 14, or must we tell them ourselves? May we keep a code made from the number of someone who said no?
5. **Processors and transfers**: which agreements must be signed, and with whom (Supabase, GitHub, the email provider, OpenFreeMap, the push services)? Which safeguard for the USA goes in the policy?
6. **Impact assessment**: do positions, SOS and riders of 16 and 17 together require a DPIA? Is a data protection officer needed?
7. **After an account is deleted**, the staff log keeps entries for up to 24 months, and an entry can still hold what was changed. Is that proportionate?
8. **Storage on the phone**: is all of it "strictly necessary", so that no consent banner is needed?
9. **Location pins and chat photos**: consent at each share, the 3-hour limit, who sees a pin in a group, other people in photos, and special-category data by chance.
10. **A copy of one's data** (GDPR Articles 15 and 20): must riders be able to download it in the app when the beta opens, or is it enough that they ask by email and we answer within a month? Today Help says how to ask by email, and the app has no download. If email is enough: which form must the copy have, and how do we check who is asking?

## Terms, content and moderation

1. **Digital Services Act**: is RoadKin a hosting service or an online platform, and do the exemptions for micro and small enterprises apply?
2. Is 30 days enough for a reporter or a suspended rider to disagree with a decision? The inbox keeps it that long.
3. What must a suspension say about other ways to challenge it (Article 17), and does the bracketed line in section 6 stay?
4. **Illegal images**: must child sexual abuse material be reported, to whom, and how fast removed? May we keep evidence?
5. **Liability** (section 10): what can we exclude for a free app, for ride-outs that riders organise, and for an SOS that doesn't arrive?
6. **Points**: are the expiry, the changes and the end of points fair to consumers, before rewards exist?
7. **"Sponsored"** ("Sponsorēts", "Спонсируется"): is the label enough for paid placement? It also shows in the list of bike services in a breakdown request.
8. **Map credit**: may "© OpenMapTiles" fold behind (i) after the map opens? Its licence asks for a visible credit.
9. **Accepting the terms**: is a line at sign-up enough, or is a tick box needed? What about riders who already have an account?

## Languages

Riders get both texts in English, Latvian and Russian. Which one counts if they differ? We suggest Latvian, translated once the English text is settled.
