# StudyNative Site Session Bridge

The app's web chat services have local brand icons and Chrome session targets.
Gemini, AI Studio, Google Drive and NotebookLM share the **Google** target and
partition.

## One extension, two app environments

This folder is the only copy of the extension code. Both the installed release
app (`prod`) and the development app (`npm run dev`) prepare the **same unified
extension** from it: one manifest, one pinned key, one Chrome extension id
(`follalbajmbjmkejipfikekdiodbkggp`), one display name and one shared install
folder. The extension is loaded in Chrome once and can switch between the two
apps from its side panel.

|              | Release environment               | Development environment           |
| ------------ | --------------------------------- | --------------------------------- |
| App          | the installed app                 | `npm run dev`                     |
| Bridge ports | `51999-52009`                     | `52010-52020`                     |
| Chrome name  | `StudyNative Site Session Bridge` | `StudyNative Site Session Bridge` |

The environments stay isolated without separate extension ids: the extension
stores the two pairing codes separately (`bridgeSecret` and `bridgeSecretDev`)
and sends only one environment's requests at a time. Each app accepts the
pinned extension origin only with its own pairing secret, its own port range
and the matching `x-studynative-environment` header, so a request meant for one
app is refused by the other. Each environment is paired once with its own code;
after that, switching between them never requires loading or pairing the
extension again.

The manifest's public `key` pins the single extension id; no secret belongs in
the repository and an unpacked extension needs no private key.

## Install the extension from the app

The extension ships inside StudyNative. The release page also publishes the same
folder as a zip for manual download.

1. In StudyNative, open **Settings → AI Platforms → Chrome Integration** and press
   **Install** (**Eklentiyi kur**). The app copies the bundled extension to one
   shared folder under the per-user application data directory (`StudyNative/extension/studynative-session-extension`,
   used by both the installed app and `npm run dev`) and puts that folder's path
   on the clipboard.
2. Open `chrome://extensions`, enable Developer mode and choose **Load
   unpacked**. Paste the copied path into the folder picker.
3. In StudyNative press **Eşleştir** and copy the pairing code.
4. Open the extension side panel, paste the code and press **Eşleştir**.
5. Sign in to the desired service in Chrome.
6. In StudyNative, enable that service's switch. This is separate from enabling
   its platform in **AI Platforms**.
7. In the extension side panel, press **İzin ver** for a new service and grant the
   requested site domains. Then import its session.

After an app update or extension source change, press **Install** again to
refresh the copied folder at the same shared path, then reload the extension
from `chrome://extensions`. Because both environments use the same folder,
there is no need to load the folder again or pair again when switching between
the installed app and `npm run dev`. The installer compares the content
fingerprint, so a changed file is copied even when the version number stayed the
same; Chrome still needs its Reload button to run the new files.

## Magic Picker

The side panel can also pick the elements StudyNative's automation targets. The
feature is part of this extension; there is no second extension and no extra
build. The panel labels the tool **Magic Selector**; the app's documentation
calls it the **Magic Picker**.

1. Open the AI site in Chrome and press the extension icon.
2. Under **Sihirli Seçici**, choose the target field (**Mesaj giriş alanı** or
   **Mesaj gönder butonu**) and press **Sihirli Seçici'yi Başlat**.
3. Move the pointer over the page and click the element. The click never reaches
   the page: no message is sent, no file dialog opens and no link is followed.
   `Esc` cancels.
4. Confirm the pick in the page panel. The selector is sent to StudyNative, which
   validates it and stores it as a staged candidate. The first real send
   verifies it in StudyNative's own DOM; a working primary selector stays untouched
   until the staged candidate earns promotion through real successes.

The page-side picker is injected on demand (`content/picker.js` plus the
generated `content/selector-engine.js`) and removes every listener and overlay
when it finishes. It never holds the pairing code and never talks to the bridge
itself: signing happens in the service worker. `content/selector-engine.js` is
generated from the Electron picker sources with
`npm run generate:extension-engine`; `npm run ci:check-extension-engine` fails
when the committed file is stale.

The transfer never opens the AI site in StudyNative. The app only validates the
signed payload and writes the staged candidates, so no view, active tab, PDF
surface or focus changes and the target site does not have to be open. The
selectors are verified the first time the user sends a real message, and the
existing three-success policy decides promotion. A config write failure is
reported separately from a timeout or a broken bridge connection. A pick works
while the site's session-import switch is off: the selector transfer has its own
endpoint and never touches the cookie queue.

### Automatic detection and behavioral learning

The selector panel also offers **Otomatik Tespit Et**. It runs the same
generated engine in read-only mode:

1. semantic scoring of every visible composer and send-control candidate,
2. pair analysis (same form, same composer shell, common ancestor, distance),
3. no probe character or test message is written; a send control that appears
   only after the user's text is left for the first real send.

The result is sent through the same pair transfer with a bounded `discovery`
evidence block. StudyNative validates that evidence, keeps a working primary and
stages the new locators as candidates without opening the site. A send control
that only appears after text insertion is therefore still transferable: the
first real send resolves it in the app's own DOM. When the automatic pass cannot
produce enough evidence, the unchanged manual Magic Picker is offered for the
missing element only.

**Normal Kullanımda Öğren** installs `content/learning.js` for at most ten
minutes on the current tab. It watches trusted focus, input, Enter and click
events around the detected composer and records only element identity and
functional transitions. Message text, keystrokes, clipboard data, cookies and
network traffic are never read or forwarded. The learned pair goes through the
same staged transfer path as a manual pick.

## Develop against the extension

1. Run `npm run dev`. Both the release app and the development app prepare the
   same unified extension in the same shared folder
   (`<appData>/StudyNative/extension/studynative-session-extension`) with the same
   pinned Chrome extension id (`follalbajmbjmkejipfikekdiodbkggp`). Chrome only
   ever loads one folder, so switching between the apps never requires loading
   the extension again or pairing again.
2. Open **Settings → AI Platforms → Chrome Integration → Install extension**
   and copy the reported path, then load that folder once in
   `chrome://extensions` (Developer mode → Load unpacked). Chrome shows a single
   **StudyNative Site Session Bridge** extension.
3. Copy the development app's pairing code and paste it into the extension side
   panel. The extension automatically detects the development bridge
   (`52010–52020`), switches to **Dev** mode, and stores the dev secret
   separately from the release secret (`51999–52009`).
4. When both apps run side by side, use the **Uygulama / Dev** toggle in the
   extension settings drawer to switch between them without re-pairing.
5. After a source change, restart `npm run dev` so the folder is refreshed, then
   press **Reload** on the extension card in `chrome://extensions`. Chrome does
   not reload an unpacked extension by itself, and the app never installs
   anything silently.

## More than one Chrome profile

Each Chrome profile has its own `chrome.storage.local`, so the same extension
folder can be loaded in every profile and each copy pairs independently with the
same StudyNative install. StudyNative assigns a permanent number to the first verified
request of a profile (**Profil 1**, **Profil 2**, ...). The number never moves,
is never reused after a removal, and the extension cannot pick it. The name field
in the side panel (**Bu Chrome profili**) and the rename control in StudyNative write
the same custom name; clearing it restores the numbered default.

StudyNative imports sessions from the selected profile only and refuses signed
packets from the other profiles, so two signed-in Chrome profiles never
overwrite each other. Switching the source also forgets the sessions the app
imported from the previous profile, so the old account is not left signed in
while the row points at the new profile. Removing a profile revokes its id:
while the old extension is still running its requests are refused with
`profile_revoked`, and it does not register itself again after a restart. Pair
the extension again to bring it back; it returns as a new record with the next
unused number. Removing the selected profile clears the source and does not pick
another profile automatically.

The app never writes a secret into the extension package and never hands the
pairing code out over HTTP. The extension stores the code in
`chrome.storage.local`, and every site-list and cookie request is signed with
it. Only targets enabled in StudyNative are sent to the extension. The worker
checks permission before reading cookies, reports missing permission without
reading the cookie jar, and signs each site's packet separately. The app
validates the site, enabled switch and cookie domain before writing to that
site's partition.

## Limits of cookie and storage import

The bridge transfers cookies, including HttpOnly cookies supported by Chrome's
cookies API. For a site whose sign-in also needs localStorage, the worker reads
only the keys in that site's allowlist and the app writes them into the site's
partition through a hidden origin window. DeepSeek is the first such site; its
allowlist lives in `shared/constants/siteSessionStorage.ts`. The bridge never
copies the whole localStorage, sessionStorage, IndexedDB, browser device keys or
partitioned third-party cookies. A service which binds authentication to those
stores, requires re-verification, or rejects embedded browsers can still require
manual sign-in in StudyNative. An imported status confirms the write, not a
successful authenticated visit to the service.

Domain configuration is in `shared/constants/siteSessionCookieDomains.ts` and
the storage allowlist in `shared/constants/siteSessionStorage.ts`.
Provider-specific auth domains and keys should be added only when verified;
unrelated account data is not collected speculatively. Real authenticated
Chrome/Electron login checks are separate from the mocked bridge, permission and
routing tests.

Chrome reads every cookie under the URL its `Secure` flag implies: a plain
cookie is checked against `http://<domain>/`, a `Secure` one against
`https://<domain>/`. A provider whose session cookies are plain — Google's
`SID`, `HSID`, `APISID` and `SIDCC` are — therefore needs the `http://`
host pattern next to the `https://` one in `manifest.json`. With only the
https pattern Chrome silently omits those cookies and the packet looks
complete while the imported Google session stays signed out.

## Icons

The side panel and the on-page picker inline a small set of UI glyphs copied
verbatim from \@hugeicons/core-free-icons\ 4.5.0 (Stroke Rounded, 24x24 grid).
The extension has no build step and imports no package, so the paths are kept in
\sidepanel.html\, \content/picker.js\ and the status masks in \sidepanel.css\.
Keep them in sync with that exact package version. Hugeicons is MIT licensed;
the notice is in \THIRD_PARTY_NOTICES.md\.
