# B CONNECT release preparation

Prepared locally on 29 November 2026. This is a release candidate, not a signed or store-approved app.

## Completed preparation

- Existing React app bundled with Capacitor 8 Android and iOS projects. Provisional identifier: `com.aapoorti.bconnect`; confirm its ownership before registration.
- Existing B CONNECT artwork replaces native launcher icons and splash artwork.
- Native report sharing via the OS share sheet, foreground location on demand, Android back handling, native status bar, no native service-worker cache.
- Android cleartext traffic and app-data backup disabled; camera/location usage strings and required filesystem API reason added to the iOS project.
- Native API origins explicitly allowed by the API. Server-side role checks, workflow channel versions, stock and payment validation remain authoritative.
- Dependency audit fixed within compatible versions, including SheetJS from its official 0.20.3 distribution rather than the outdated npm registry package.
- `STOCK_STRICT_MODE=true` blocks short-stock booking and amendment even when a client flag or an earlier SM stock approval exists. It also disables new shortage approvals. Do not enable against unreconciled opening stock/history.

## Build and verification

Run the root production build and relevant database/UI tests. `npm run mobile:check -w apps/web` prints a fail-closed, explicit remaining list. `mobile-release.json` records business/store prerequisites; do not mark a requirement complete without evidence.

Set `MOBILE_API_BASE_URL` to an explicit HTTPS API, then run `npm run mobile:sync -w apps/web`. This builds and copies bundled assets; it does not publish or sign an app. Android builds need the Android SDK and JDK; iOS archiving needs a Mac/Xcode or a configured build service. Signing credentials belong in protected local files or CI secrets, never Git.

Current host: Windows, Java 21 available; Android SDK absent. Native platform generation and web build can be checked here, but neither an Android signed AAB nor an iPhone archive/device test has been completed.

## Required before store submission

1. Confirm staff-only versus public/customer distribution, developer accounts, legal publisher and final bundle ID. Apple organization enrollment can require a D-U-N-S number and verification.
2. Provide signing setup, Android SDK/build host and iOS build host/team. Configure FCM/APNs for native background push; foreground polling is not native background push. Configure verified app links after the actual team ID and Android signing certificate are known.
3. Publish approved privacy/support pages with the real legal entity, contact, processing providers and retention rules. Review account deletion applicability for the final account-creation model. Review app privacy/data-safety declarations against actual data collection; a template is not a published legal policy.
4. Reconcile counted warehouse opening stock and the legacy S booked/pending records. Disabling S login does not release those holds. Set the strict-stock flag only at the agreed operational cutover. Historical records must not be silently marked delivered or deleted.
5. Deploy the API before the matching web/native client. Verify API health, CORS, migrations, permissions and a complete receipt → reservation → SO → dispatch → collection → return cycle on staging, then production readiness.
6. Test physical Android and iPhone devices: login/session expiry, camera/photo proof, GPS permission denial, PDF/Excel sharing, network interruption, pagination, keyboard/safe areas, background/resume, per-case App/WhatsApp takeover, duplicate submissions and return stock segregation.
7. Supply real-device screenshots and store listing, a restricted reviewer demo account (credentials privately in the store console), content rating and review notes. Do not publish production staff credentials in this repository.

## Timing assumptions

Planning estimate, not a delivery guarantee: approximately 3–7 working days for test builds and physical-device fixes once accounts, build hosts, stock reconciliation and signing inputs are ready. Store review adds external time. New Google personal accounts may require 12 testers continuously opted in for 14 days before production access can be requested. Review may require further fixes/testing. No fixed public launch date is justified until those prerequisites are verified.

Sources: [Capacitor setup](https://capacitorjs.com/docs/getting-started), [environment requirements](https://capacitorjs.com/docs/getting-started/environment-setup), [Google testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), [Apple enrollment](https://developer.apple.com/help/account/membership/program-enrollment/), [App Store review guidelines](https://developer.apple.com/app-store/review/guidelines/).
