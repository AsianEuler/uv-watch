# UV Watch

A very small web app for iPhone that shows the current UV index for your location.

## What It Does

- Uses your iPhone location.
- Fetches UV index from Open-Meteo.
- Shows a large alert when UV index rises above 2.
- Shows another large alert when UV index drops to 2 or below.
- Sends a notification for both of those changes if notifications are enabled.
- Refreshes while the app is open.

## Use On iPhone

1. Host this folder on an HTTPS static site, such as GitHub Pages, Netlify, Vercel, or Cloudflare Pages.
2. Open the hosted link in Safari.
3. Tap Share.
4. Tap Add to Home Screen.
5. Open UV Watch from the Home Screen.
6. Tap Start UV Watch.
7. Allow location and notifications.

## Important iPhone Limit

This simple static app checks UV and sends notifications while the app is open. A web app cannot reliably keep checking UV in the background after iOS suspends it. True lock-screen/background push reminders would need a small server and Web Push setup.

## Data Source

This app uses Open-Meteo because it accepts exact latitude and longitude without an API key, supports UV index, and automatically chooses the best available weather model for the location.

Open-Meteo is still model-based weather data, not a medical device. Shade, reflective surfaces, and very local cloud changes can change your real exposure.
