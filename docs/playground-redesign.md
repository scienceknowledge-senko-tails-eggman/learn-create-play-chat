# Playground redesign

## Feature checklist

| Requested work | How to check it |
| --- | --- |
| Welcome page and guest access | Load the home page without an account. Guest exploration, sign-in, and the learning, creation, game, and hangout entrances are all visible. |
| Consistent top bar and sidebar | Move across Learn, Games, Sessions, Languages, Study Space, Community, Feedback, and Account. More tools has the AI helper, shared computer, and other destinations on every page. Wide screens also have a persistent sidebar. |
| Community library errors | Browse public learning material, then open the entry form and its Media Studio. An upstream response that is not JSON displays a readable error. |
| Lesson thumbnails and hover motion | Each of the 14 subject cards has new artwork rendered from its own model. Hover or focus a card. Enable Reduce motion to turn off the visual transitions. |
| Interactive 3D lesson materials | Open Picture in any lesson. Drag or use the rotate buttons, then step through the model animation. The original illustration and explanation remain available under Reference illustration. Video has its own captioned player and transcript. |
| Hands-on activities | Move a tile onto the workbench with a touch gesture or mouse drag. The Place button provides an equivalent keyboard path. Feedback explains the result and a correct placement saves progress. |
| Blank media projects | In Media Studio, make a drawing with a pen and text, sequence a beat using four tracks, or build a video from title and image scenes. Send the result to the same editor used for uploaded files, where you can make manual or AI-assisted adjustments, export, or save to your library. |
| Advanced image, video, music, and audio editors | Open Photopea, OmniClip, BeepBox, or AudioMass from Advanced editors. Each also has a link to open its own site. External editors require a connection and may need their own full browser tab for some features. |
| Animated 3D games | Chess, Sudoku, and Solitaire have a depth view and an interactive, rotatable WebGL table. The 3D table and keyboard board play the same game state. Shared rooms continue to use the existing game controls. |
| Large web-tool views | Use Fill the window in Godot, RetroArch, Ruffle, the itch.io player or widget, or an advanced media editor. Exit full view returns to its page. |
| Notebook editing | Make several entries, format headings, bold and italic text, add lists and checkable tasks, search the notebook, and export it as Markdown. Invite another editor if you want to work together. |
| Whiteboard editing | Move sticky notes, draw ink, rectangles, ellipses, or arrows, select a color, zoom, erase marks, and export SVG. Arrow keys and Enter provide keyboard drawing. Marks sync for invited editors and can be queued while offline. |
| Private study deletion | The owner can delete a notebook or whiteboard from its own page. Shared editors lose access after deletion. |
| Private helper room and public votes | The owner can delete an individual room and its messages. Account holders can create public chat or voice rooms, cast or withdraw one vote per room, and remove a public room when it reaches ten votes. |
| Accessibility across the app | Larger text, high contrast, reduced motion, reading spacing, readable fonts, stronger focus outlines, caption preferences, and sound preferences are consistently available. Lesson playback controls appear where lessons use them. |
| Persistent guest and account sessions | The browser remembers the guest session. Creating an account keeps that session’s existing data. An account can sign in from another browser with its username, email, or phone number and its selected sign-in method. |
| Google, Microsoft, Apple, and GitHub | The Account page offers provider sign-in or linking when the deployment has the provider’s OAuth credentials. See the configuration below. |
| Pattern, pictures, sound, puzzle, and biometrics | Account creation and sign-in support a password, swipe pattern, picture sequence, sound sequence, or puzzle sequence. Signed-in users can add methods. Passkeys use the device’s own biometrics, PIN, or security key. |
| Contact search and private messages | Find opt-in profiles by username. Verified contacts can also be found by exact email or phone. Use Message to open a private conversation. |
| Walkable social space | Enter the 3D Commons, walk around with buttons or arrow keys, and find present profiles who chose to be visible. The four clubhouse areas link to the arcade, studio, study space, and chat lounge. |
| Logos, presence, and counts | Pick a logo and choose whether to show online status, always appear offline, or hide status. The app counts active sessions across the site and by section. Names and positions in the Commons follow the user’s visibility setting. |

## Sign-in configuration

Set `LCPC_AUTH_ORIGIN` to the site’s HTTPS origin when using a custom domain or a deliberate relying-party origin. The origin determines the host that can issue and use a passkey, so enroll passkeys on the domain where people will sign in. For local passkey testing, set `LCPC_AUTH_ORIGIN=http://localhost:3000` and open that exact address.

For each provider you enable, create a web/OAuth application in the provider’s console. Register `/api/account/oauth/google`, `/api/account/oauth/microsoft`, `/api/account/oauth/apple`, or `/api/account/oauth/github` at your site’s origin as appropriate. Set the corresponding `LCPC_GOOGLE_CLIENT_ID` and `LCPC_GOOGLE_CLIENT_SECRET`, `LCPC_MICROSOFT_CLIENT_ID` and `LCPC_MICROSOFT_CLIENT_SECRET`, `LCPC_APPLE_CLIENT_ID` and `LCPC_APPLE_CLIENT_SECRET`, or `LCPC_GITHUB_CLIENT_ID` and `LCPC_GITHUB_CLIENT_SECRET` in Vercel. Apple uses your Services ID and a signed, time-limited client-secret JWT. Providers without credentials appear disabled.

Verified contact discovery uses Twilio Verify. Set `LCPC_VERIFY_SERVICE_ID`, `LCPC_VERIFY_ACCOUNT_ID`, and `LCPC_VERIFY_AUTH_TOKEN` after enabling the SMS or email channels you want in the Verify service. Email and phone values used for sign-in are only searchable after verification and the owner’s discovery opt-in. Public profile results display the username and logo according to the profile preferences.

The redesign adds tables without a destructive database migration. Use a separate preview database when exercising public room creation, deletion, identities, or moderation.
