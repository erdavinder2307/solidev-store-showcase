<p align="center">
  <img src="docs/media/banner.jpg" alt="Solidev Store: verified Android apps, a website and a native store app" width="100%">
</p>

# Solidev Store

<p>
  <a href="https://www.solidev.store"><img alt="Website" src="https://img.shields.io/badge/Website-solidev.store-2563EB"></a>
  <img alt="Android" src="https://img.shields.io/badge/Android-3DDC84?logo=android&logoColor=white">
  <img alt="Angular" src="https://img.shields.io/badge/Angular-DD0031?logo=angular&logoColor=white">
  <img alt="Kotlin" src="https://img.shields.io/badge/Kotlin-7F52FF?logo=kotlin&logoColor=white">
  <img alt="Firebase" src="https://img.shields.io/badge/Firebase-DD2C00?logo=firebase&logoColor=white">
</p>

Our own Android app store: a website where you browse, read about and download Android apps, and a native store app
that installs them and keeps the apps up to date.

Made by Solidev Electrosoft, a small product studio in India: https://solidevelectrosoft.com

> This repository is a showcase. The product code is private. Here you will find what the product does,
> how it is built, how our team works, and one small open-source sample module.

## Get it

- Website: https://www.solidev.store
- Android store app: installed from the website.

## Screenshots

Screenshots from the live website, www.solidev.store.

<p align="center">
  <img src="docs/media/screen-1.jpg" alt="Home: Featured apps and the weekly pick" width="100%"><br>
  <b>Home</b>: Featured apps and the weekly pick
</p>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/media/screen-2.jpg" alt="Search: Search, filter and sort the catalogue"><br><b>Search</b>: Search, filter and sort the catalogue</td>
    <td align="center" width="50%"><img src="docs/media/screen-3.jpg" alt="App page: Screenshots, version, size and download"><br><b>App page</b>: Screenshots, version, size and download</td>
  </tr>
</table>

## What it does

Based on the product source, November 2026.

**On the website**

- **Browse the catalogue**: a home page with featured and top apps, category pages, and search as you type
  (partial words match, so "sol" finds an app starting with "Sol").
- **App pages** with screenshots, an age-rating badge, the permissions the app asks for, a ratings histogram and
  reviews.
- **Published checksum**: an app page can show the SHA-256 of its APK, so you can compare it with the file you
  downloaded.
- **Top rated badge**: shown when the app has at least 5 reviews averaging 4.5 or more.
- **Reviews and ratings**: one review per signed-in user per app; the rating summary is recalculated on the server
  whenever a review is added, changed or removed.
- **Sign in** with email and password or Google, with a "Remember me" choice.
- **Installable web app (PWA)** that keeps working on a weak connection, and a prompt to download the Android
  store app.
- **Shareable pages**: each app and category page is built ahead of time as its own HTML page, with a title,
  description and preview image for search engines and link previews; the sitemap is regenerated on every
  production build.
- **Admin dashboard** to add and edit listings.

**In the Android store app**

- **Native app** for Android 7.0 and later: home, categories, search, app details, reviews, wishlist, profile and
  sign-in (email or Google).
- **Works offline**: the catalogue is kept on the phone and refreshed in the background, so it opens instantly and
  catches up when the connection returns.
- **Installs through Android's own package installer.** Where an app has a published SHA-256, the store app compares
  the download with it before installing.
- **My Apps and updates**: the app finds which store apps are on the phone, checks for updates every few hours and,
  with auto-update switched on, downloads and installs them. On Android 12 and later, updates to apps the store
  installed go through without an extra prompt.
- **Large downloads that survive**: APKs download in the background as a foreground task, so a big file is not
  stopped when you leave the screen.
- **Clear errors**: when an install fails because the phone has the same app signed with a different key, the app
  explains why and what to do, instead of Android's bare "App not installed".
- **Keeps itself up to date**: the store checks its own latest version on launch; a release can be marked as
  required.

**Behind the scenes**

- **Publishing API** for listings: icons, screenshots and APKs are uploaded through an API. The APK's package name,
  version code, size and SHA-256 are read from the file itself, and an APK whose package name does not match its
  listing is refused.
- **Guarded store releases**: a new version of the store app is only published if it really is the store app and
  its version code is higher than the live one.
- **Lighter images**: icons and screenshots get resized WebP copies plus a tiny blurred placeholder, so lists draw
  at once on a slow connection.
- **Contact form email** sent by a separate server-side function with fixed templates.

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        WEB["Store website<br/>Angular 19, pre-rendered pages, PWA"]
        AND["Android store app<br/>Kotlin, Jetpack Compose"]
    end

    subgraph Cloud["Cloud backend"]
        AUTH["Authentication<br/>email + Google"]
        FS[("Document database<br/>apps, reviews, users,<br/>store version")]
        ST[("File storage<br/>APKs, icons, screenshots")]
        API["Serverless functions<br/>publishing API + review trigger"]
    end

    HOST["Static web host"]
    MAIL["Email function<br/>(serverless, fixed templates)"]
    CI["CI / release scripts"]

    HOST --> WEB
    WEB --> AUTH
    AND --> AUTH
    WEB <--> FS
    AND <--> FS
    AND -- "download + checksum" --> ST
    WEB -- "APK download" --> ST
    WEB -- "contact form" --> MAIL
    CI -- "publish" --> API
    API --> FS
    API --> ST
```

Design rules that run through the code:

- **Trust the file, not the form.** Version code, size, package name and checksum are read from the uploaded APK on
  the server, never typed in by whoever publishes it.
- **Version codes decide updates.** Android orders builds by their integer version code, so that is what both the
  update check and the release guard compare; the "1.3.0" style name is display text. The
  [sample module](sample/) shows the same rule.
- **Ratings are computed on the server** from the reviews themselves.
- **Background work does not depend on a screen.** Downloads, update checks and catalogue refreshes run as scheduled
  background jobs that survive the app being closed.

## Tech stack

| Layer | Technology |
|---|---|
| Website | Angular, Angular SSR (build-time pre-rendering), service worker |
| Website | TypeScript, Bootstrap, Angular Material |
| Website | Firebase JS SDK (Auth, Firestore, Storage) |
| Android | Kotlin, Jetpack Compose (Material 3), Navigation Compose |
| Android | Hilt (DI), Room (offline catalogue, installed apps), WorkManager |
| Android | Credential Manager (Google sign-in), Firebase Android SDK |
| Backend | Cloud Functions (2nd gen), Express, firebase-admin |
| Backend | APK manifest reader, sharp (WebP thumbnails), busboy (uploads) |
| Email | Serverless function (Node.js), fixed templates |
| Tests | Jasmine + Karma (web), Node test runner (scripts, email function), JUnit (Android) |
| CI | GitHub Actions: web build and deploy; Android debug build, unit tests and lint |

## How we build

Solidev Store is built by Solidev Electrosoft with an AI-assisted team. Each team member is an AI with one role:

- **Asha**, AI project manager
- **Arjun**, AI developer: picks up a ticket and opens a draft pull request
- **Kabir**, AI pull request reviewer
- **Meera**, AI tester
- **Naina**, AI growth lead

A person, Davinder, approves and merges every change. Nothing reaches production without that approval.

Team activity: https://github.com/erdavinder2307/ai-team-stats

## Sample module

[`sample/`](sample/) holds one small, self-contained TypeScript module: **an "update available" checker**. It
compares builds by version code when both sides have one and otherwise by Semantic Versioning 2.0.0 precedence
(pre-releases included), says whether an update is optional or required (mandatory release, or below the minimum
supported version), answers "unknown" instead of guessing, and works out "remind me later" from wall-clock times so
it is correct after the app was suspended. 41 tests, no runtime dependencies. Written fresh for this showcase; it is
not product code.

```bash
cd sample
node --test test/
```

## License

The code in `sample/` is released under the [MIT License](LICENSE).
Solidev Store itself, its name, design and source code, is proprietary to Solidev Electrosoft and is not covered by
this license.
