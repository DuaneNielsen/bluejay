# Multiple installed apps from one Blue Jay site

Fieldnotes serves three entry documents on one origin. Each uses the same
Vue shell, account and navigation. The root is usable without installing
anything. The two optional installations have independent launchers.

| View | Start URL, manifest ID and scope | Audience |
| --- | --- | --- |
| Overview | / (no manifest) | Public totals, filters after sign-in |
| Field Guide | /apps/field-guide/ | Public illustrated species guide |
| Bird Sightings | /apps/sightings/ | Sign in to view and filter records |

Configure the entries in [main.js](prototype/reference/main.js). Each
[installable document](prototype/reference/apps/) links only its own
manifest. Preserve the trailing slash and stable IDs when renaming an app.
Serve each entry directly, including on reload. The shell selects its default
page by path and uses fragments for in-app navigation.

The header **Apps** menu lists entries with icons. Each installable path
ends in a slash and serves its manifest at `manifest.webmanifest`. The
menu uses the browser's [Web Install API](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app)
for cross-app installs. The legacy install prompt can only install the
current document. Other entries fall back to a browser link.

The guide links to Bird Sightings with a species query parameter. The app
checks the species against records returned after sign-in. Browser and OS
preferences determine whether a link opens in a tab or an installed window.
If Chrome opens tabs, choose **Open as window** in the app settings.

Sibling paths share an origin and session. The shell sends a storage event
on local sign-in and sign-out to reload related windows. No credentials
are written to that event. The server enforces access to the data. Use
separate origins for apps that cannot trust one another. No offline cache
or service worker is required for this experiment.

## Checks

Run from `prototype` with Chrome installed.

```sh
npm run test:reference
xvfb-run -a node --test reference-server/fieldnotes-pwa.check.ts
```

The browser suite exercises regular navigation, shared login, direct species
links and logout. The separate Chrome check uses isolated profiles, installs
both apps in both orders, selects windowed launch, restarts Chrome, launches
each app and checks independent removal. It does not modify the user's
installed apps. Mobile installation remains unverified.
