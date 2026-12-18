# 011 · Device-aware sign-in and scoped identity

## Server

The existing IAM schema, company policy, limits, device and session tables cover this change. No migration was required. The original IAM paths still work.

- POST `/api/v1/auth/login` accepts a user ID or mobile number. A wrong password shows one message. After three failures the form asks a short arithmetic question. A fifth failure locks the account for 15 minutes.
- GET `/api/v1/auth/me` returns the company, roles, permitted projects and device PIN availability. A signed-out response only discloses the PIN option for a recognized device.
- POST `/api/v1/auth/logout` revokes the session and clears both session cookies.

The new API tests cover identity, project denial, 12-hour expiry, 30-day expiry, cookie separation, logout, generic errors, CAPTCHA, lock countdown and recovery. A remembered session requires two HttpOnly cookies in the same browser. Copying both could still transfer a session. This is browser persistence without hardware attestation.

## Sign-in screen

The form has 52 px controls, a 30-day checkbox independent of PIN setup, browser autofill and errors linked to their fields. The PIN shortcut appears only for a registered browser. The left panel starts at 1024 px. The owner requested plain product text and compact spacing, so L1 and L3's logo tile and subtitle are omitted. The real form starts empty and includes code sign-in options and a help line.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The full test run passed 78 unit and integration tests and 105 browser tests. The focused run passed 21 browser tests.
- Phone checks use resized Chromium windows. Hardware keyboards, SMS autofill and native screen reader speech need device testing.

## Telugu review

| English | తెలుగు |
| --- | --- |
| What is | ఈ లెక్కకు జవాబు |
| Check your sign-in details and try again. | వివరాలు సరిచూసి మళ్లీ ప్రయత్నించండి. |
| Authenticator already set up. | యాప్ ఇప్పటికే అమర్చబడింది. |
| Service unavailable. Try again. | సేవ అందుబాటులో లేదు. |
| Try again in 15 minutes. | 15 నిమిషాల తర్వాత ప్రయత్నించండి. |
| Current password | ప్రస్తుత పాస్‌వర్డ్ |
| Set PIN | పిన్ పెట్టండి |
| Use 4 to 8 digits | 4 నుండి 8 అంకెలు |
| Code by email | ఈమెయిల్ కోడ్ |
| Code by SMS | SMS కోడ్ |
| Password changed. Sign in again. | పాస్‌వర్డ్ మారింది. మళ్లీ సైన్ ఇన్ చేయండి. |
| Enter the app code | యాప్ కోడ్ ఇవ్వండి |
| Scan the QR code or copy the key. | QR స్కాన్ చేయండి లేదా కీ కాపీ చేయండి. |
| Enter the code sent by | కోడ్ అందిన మార్గం |
| Remember this phone for 30 days | ఈ ఫోన్‌ను 30 రోజులు గుర్తుంచుకోండి |
| Use your user ID or mobile number. | యూజర్ ఐడీ లేదా మొబైల్ నంబర్ వాడండి. |
| CLS Infra ERP | CLS Infra ERP |
| Construction projects | నిర్మాణ ప్రాజెక్టులు |
| Every site and every project in one calm place. | ప్రతి సైట్, ప్రతి ప్రాజెక్ట్ వివరాలు ఒకే చోట. |
| Photo proof from site: material, invoices, gate entry | సైట్ ఫోటోలు: సామగ్రి, బిల్లులు, గేటు నమోదు |
| Chat with your team, with photos and scans | ఫోటోలు, స్కాన్‌లతో మీ టీమ్‌తో చాట్ చేయండి |
| Approvals and next steps on one screen | ఆమోదాలు, తదుపరి పనులు ఒకే స్క్రీన్‌పై |
| Built for phones on site | సైట్‌లో ఫోన్‌తో సులభంగా వాడండి |
| Lakeview Residency · NH-44 Bridge Package | లేక్‌వ్యూ రెసిడెన్సీ · NH-44 వంతెన |
| Sign in | సైన్ ఇన్ చేయండి |
| User ID | యూజర్ ఐడీ |
| Password | పాస్‌వర్డ్ |
| Show password | పాస్‌వర్డ్ చూపించండి |
| Hide password | పాస్‌వర్డ్ దాచండి |
| Forgot password? | పాస్‌వర్డ్ మర్చిపోయారా? |
| Use my PIN on this device | ఈ పరికరంలో నా పిన్ వాడండి |
| Language | భాష |
| Need help? Call the site office · Version 3.0 | సహాయం కోసం సైట్ ఆఫీసుకు కాల్ చేయండి · వెర్షన్ 3.0 |
| Back | వెనక్కి |
| Back to sign in | సైన్ ఇన్ పేజీకి తిరిగి వెళ్లండి |
| Enter your PIN | మీ పిన్ నమోదు చేయండి |
| Delete digit | అంకె తొలగించండి |
| Use password instead | బదులుగా పాస్‌వర్డ్ వాడండి |
| Enter the code | కోడ్ నమోదు చేయండి |
| Send again | మళ్లీ పంపండి |
| Send by | పంపండి |
| Verify and sign in | నిర్ధారించి సైన్ ఇన్ చేయండి |
| Use an authenticator app instead | ఆథెంటికేటర్ యాప్ వాడండి |
| Use a backup code | బ్యాకప్ కోడ్ వాడండి |
| Set up a new authenticator | కొత్త ఆథెంటికేటర్ సెటప్ చేయండి |
| Set up your authenticator | ఆథెంటికేటర్ సెటప్ చేయండి |
| Backup codes | బ్యాకప్ కోడ్‌లు |
| Copy | కాపీ చేయండి |
| Copied | కాపీ అయింది |
| Select and copy the text manually. | టెక్స్ట్ ఎంచుకుని కాపీ చేయండి. |
| Download | డౌన్‌లోడ్ చేయండి |
| I saved these codes | ఈ కోడ్‌లను దాచుకున్నాను |
| Continue | కొనసాగించండి |
| Enter your user ID to request a reset link. | రీసెట్ లింక్ కోసం యూజర్ ఐడీ ఇవ్వండి. |
| Send reset link | రీసెట్ లింక్ పంపండి |
| If the account exists, a reset link will be sent. | ఖాతా ఉంటే రీసెట్ లింక్ పంపబడుతుంది. |
| Reset password | పాస్‌వర్డ్ రీసెట్ చేయండి |
| Choose a new password | కొత్త పాస్‌వర్డ్ ఎంచుకోండి |
| New password | కొత్త పాస్‌వర్డ్ |
| Confirm new password | కొత్త పాస్‌వర్డ్ మళ్లీ ఇవ్వండి |
| Save new password | కొత్త పాస్‌వర్డ్ సేవ్ చేయండి |
| At least 8 characters | కనీసం 8 అక్షరాలు |
| One number | ఒక అంకె |
| Passwords match | పాస్‌వర్డ్‌లు ఒకేలా ఉండాలి |
| Fill in this field. | వివరాలు ఇవ్వండి. |
| Check your entry and try again. | మళ్లీ చూసి నమోదు చేయండి. |
| Sign out | సైన్ అవుట్ చేయండి |
| You signed out. | మీరు సైన్ అవుట్ అయ్యారు. |
| Session ended. Sign in again. | సెషన్ ముగిసింది. మళ్లీ సైన్ ఇన్ చేయండి. |

## Screenshots

- [credentials-1280](fresh-ui/step-01-login/credentials-1280.png)
- [credentials-360](fresh-ui/step-01-login/credentials-360.png)
- [credentials-390](fresh-ui/step-01-login/credentials-390.png)
- [credentials-768](fresh-ui/step-01-login/credentials-768.png)

Visual approval: approved by the owner for the queued tasks
