# Accessibility

Learn Create Play Chat was made with autistic people and people with ADHD in mind. Everyone is welcome. We want every page to be calm, clear, and usable with a keyboard, a screen reader, or a touch screen.

We aim to meet the [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/) at level AA. We have not had an outside audit yet, so some pages may still fall short. Please tell us when they do.

## What the site does to help

**Settings you can change** (open **Nav & Tools → Accessibility** on any page):

- Larger text
- High contrast
- Reduce motion (turned on by itself when your device asks for less motion)
- More space between lines
- Simple font
- Clearer button outlines
- Show captions
- Turn off sound effects (also the speaker button in the top bar)
- Plain background, or Graphics & sound → Still picture or Colours only, to stop the moving world behind the page
- Turn off music

Your choices are saved in your browser and follow you to every page.

**Built into every page:**

- A **Skip to content** link on every page, and pages are built to work with the keyboard.
- **Focus** in the top bar hides the extra bars, so there is less on screen.
- **Plain words:** short sentences and clear labels. The code follows the same rule ([style guide](docs/STYLE_GUIDE.md)).
- **7 languages:** English, Arabic (right to left), Spanish, French, Chinese, Hindi, and Portuguese.
- **Look:** change colours, wallpaper, and layout, or make your own colour theme. Every theme picks dark or light text automatically so the text stays readable.
- **Nothing starts loud:** microphones and cameras start off, and you choose when music plays.
- **Captions:** voice rooms can show live English captions.

**Checked automatically:** every pull request runs tests that check the pages' accessibility markup (labels, image descriptions, unique IDs), and that High contrast and Simple font still work with every look.

## Supported environments

- **Browsers:** the latest versions of Chrome, Edge, Firefox, and Safari, on computers and phones.
- **Apps:** Windows, macOS, Linux, Android, iPhone, and iPad ([downloads](https://learn-create-play-chat.vercel.app/downloads.html)). The Mac, iPhone, iPad, and Android apps are native. Windows and Linux use Electron.
- **Assistive tools:** pages are built to work with keyboard-only use and with screen readers (for example VoiceOver, TalkBack, Narrator, and NVDA). We have not tested every page with every screen reader yet.

## Known limitations

- **Tools from other sites** are shown inside our pages and are not built by us: RetroArch, Ruffle, itch.io games, the Godot editor, and YouTube. Their accessibility depends on them. Roblox games and Roblox Studio open outside this site.
- **3D topics and games** have a text story, captions, read aloud, buttons for every move, and a pause button. The Studio timeline works with the keyboard, but drawing on a whiteboard or placing things by hand needs a mouse, pen, or touch.
- **The 3D World and 3D Books** are hard to use with a screen reader. Chat and rooms also work on the normal Community page.
- **Cloud Apps** show a remote Linux, Windows or Android screen as a picture, so screen readers cannot read the app inside it. The Android screen also updates only about 7 times a second.
- **Live captions** are in English only.
- **Chess and the other games** can be played with the keyboard, but the 3D table view needs a mouse or touch.

## Report a barrier

If something is hard to read, hear, use, or understand, please tell us:

- **On the website:** use the [Feedback page](https://learn-create-play-chat.vercel.app/feedback.html). No GitHub account needed.
- **On GitHub:** open an [Accessibility problem issue](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/issues/new?template=accessibility.md).

It helps to say which page or app, what was hard, and what you use (for example a screen reader, keyboard only, or high contrast).

This project is run by its community. **Accessibility stewards** (volunteers you can find in the **Stewards** tab of the [Town Square](https://learn-create-play-chat.vercel.app/#stewards)) and anyone else in the community can pick up a report. There is no fixed reply time. You can also share the fix as an idea in the Town Square, so the community can support it and vote on it.

Want to help fix things? See the [contributing guide](CONTRIBUTING.md).
