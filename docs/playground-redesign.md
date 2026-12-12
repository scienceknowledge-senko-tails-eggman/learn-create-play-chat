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
| Guest and GitHub sessions | The browser remembers guest activity. Sign in with GitHub to create an account from a current guest profile or access the same linked account on another device. |
| Existing playground accounts | Signed-in users can link GitHub from Account. Signed-out users can use their previous password, sequence, or already-enrolled passkey under **Use an existing playground account** to prove ownership and link GitHub. This keeps their original account and saved work. |
| Profile search and private messages | Find opt-in profiles by username. Use Message to open a private conversation. |
| Walkable social space | Enter the 3D Commons, walk around with buttons or arrow keys, and find present profiles who chose to be visible. The four clubhouse areas link to the arcade, studio, study space, and chat lounge. |
| Logos, presence, and counts | Pick a logo and choose whether to show online status, always appear offline, or hide status. The app counts active sessions across the site and by section. Names and positions in the Commons follow the user’s visibility setting. |

## Sign-in configuration

Set `LCPC_AUTH_ORIGIN` to the site's HTTPS origin, such as `https://learn-create-play-chat.vercel.app`.

Register an OAuth App in [GitHub Developer settings](https://github.com/settings/applications/new). Set the homepage to the site origin and the authorization callback URL to that origin plus `/api/account/oauth/github`. Add `LCPC_GITHUB_CLIENT_ID` and `LCPC_GITHUB_CLIENT_SECRET` to the Production environment on Vercel, then redeploy. Store the client secret as a sensitive variable. For local OAuth or legacy passkey testing, use a separate OAuth App and set `LCPC_AUTH_ORIGIN=http://localhost:3000` to match its callback and the browser address.

Guest access and sign-in to existing playground accounts are available while GitHub is being configured. Once configured, GitHub creates new accounts and signs users in. Existing accounts can link GitHub without transferring or deleting their data.

The redesign adds tables without a destructive database migration. Use a separate preview database when exercising public room creation, deletion, identities, or moderation.
