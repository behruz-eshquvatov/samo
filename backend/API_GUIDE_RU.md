# Samo API guide

This English edition keeps the existing filename. The backend exposes 132 business REST
operations, including all 116 in the original Blueprint. The payment webhook and two
health checks are separate. Open `/docs` on the running backend for field-level schemas,
status codes and interactive requests, or fetch `/openapi.json` for client tooling.

Use `/api/v1` before paths in the tables. Public operations need no token. In Swagger,
select **Authorize** and use the guest access token, `StaffBearer` for editors, or
the partner bearer scheme for partner operations. Replace path placeholders with real
IDs returned by the API. Where a response includes `next_cursor`, send it as `cursor`
with the same filters. For the station, experience and offline lists, use the last
item ID when a page is full. Dates use `YYYY-MM-DD`. Money uses decimal amounts and
ISO currency codes, for example `{"amount":"65000.00","currency":"UZS"}`.
When a route requires an `Idempotency-Key`, reuse it for a retry of the same request.
When a version conflict returns `409`, reload the record before editing it again.

## App setup, places and transport

| Operation | Send | Receive and use |
|---|---|---|
| `GET /config` | Public, no input | Feature flags, minimum app versions and map style. The home screen can decide whether to show translation and which style to load. |
| `GET /languages` | Public, no input | Supported languages and a default. Populate the language picker with Uzbek, Russian and English. |
| `GET /destinations` | Public, optional limit and cursor | Cities, IDs and coverage. Show which cities the app can help plan. |
| `GET /destinations/{destination_id}` | City ID | A city's name, time zone and coverage. Display what data is available after the tourist selects Samarkand. |
| `POST /guest-sessions` | Public, empty request | Access and refresh credentials for a new anonymous guest. Create a session before saving a trip on first launch. |
| `POST /guest-sessions/refresh` | Refresh token | A rotated credential pair. Keep a guest signed in after the access token expires. |
| `GET /guest-sessions/current` | Guest token | Session ID, expiry and onboarding state. On restart, decide whether to resume onboarding. |
| `DELETE /guest-sessions/current` | Guest token | `204` after session deletion. Use when the guest requests deletion of their saved guest data. |
| `GET /onboarding` | Guest token | Saved trip context or null. Restore the selected language, destination and preferences. |
| `PUT /onboarding` | Guest context such as language, budget and preferences | The saved context. Use when a tourist sets a trip budget or excludes certain place categories. |
| `GET /phrasebook/categories` | Optional language | Phrase categories. Populate buttons such as transport or dining. |
| `GET /phrasebook` | Phrasebook filters such as language and category | Prepared phrases. Show how to ask for a taxi without calling the translation service. |
| `GET /saved-places` | Guest token, optional language and cursor | The guest's saved places. Restore the bookmark list on another app launch. |
| `POST /saved-places` | Guest and `place_id` | The saved place record. Use when a tourist bookmarks a museum. |
| `DELETE /saved-places/{place_id}` | Guest and place ID | `204`. Remove a museum from bookmarks. |
| `GET /places/{place_id}/hours` | Place ID and date | Published opening, closure or unknown status for that day. Check whether a museum opens on a particular Monday. |
| `GET /place-categories` | Public, no input | Category codes and labels. Build the museum, restaurant and landmark filters. |
| `GET /places` | City, category, dish, price or accessibility filters and pagination | Published place cards. Search for restaurants tagged with plov within a budget. |
| `GET /places/nearby` | Guest, coordinates, radius, `consent_location=true` and optional routing profile | Places near the shared position. Compare a cafe across a large block with one that is quicker to reach along the street. |
| `GET /places/{place_id}` | Place ID and optional language | Localized description, coordinates, sources and known attributes. Populate the museum detail screen. |
| `GET /transport/modes` | Public, no input | Local routing modes and intercity corridors. Show available transport choices for a city pair. |
| `GET /transport/search` | Guest, origin, destination, date and optional mode | Available schedule options, provenance and operator links. Compare a morning train and a bus. |
| `GET /transport/options/{option_id}` | Guest and option ID | One itinerary with legs, boarding times and fare status. Show the selected departure details. |
| `GET /routes/directions` | Guest, origin and destination lat/lon, mode and optional `steps=true` | Estimated seconds, meters, GeoJSON, legs and attribution from the configured OSRM profile. Draw the walk to a museum. |
| `GET /stays` | Destination, number of nights and optional price filters | Accommodation listings and known price estimates. Compare stays near an itinerary. |
| `GET /stays/{stay_id}` | Stay ID | One stay's address, descriptions, amenities and sources. Show a hotel's details before the guest chooses it. |

For nearby searches, `distance_m` is the distance in a straight line. Add
`routing_profile=walking` or `driving` to request road ranking for a bounded pool of
candidates. `travel_duration_s`, `road_distance_m` and `travel_time_status`
distinguish calculated estimates from unavailable or unreachable routes. A missing
duration is null. Public map styles are loaded directly by the mobile app from OpenFreeMap.
The backend supplies route lines and place coordinates.

## Trip planning, expenses and changes

| Operation | Send | Receive and use |
|---|---|---|
| `POST /plan-requests` | Guest, idempotency key, dates, cities, budget and constraints | A queued request ID and polling URL. Ask Samo to prepare a two day itinerary. |
| `GET /plan-requests/{request_id}` | Guest and request ID | Job state and optional retry timing. Keep showing progress while the worker plans the trip. |
| `GET /plan-requests/{request_id}/options` | Guest and completed request ID | Up to three itinerary previews with estimates and warnings. Compare a lower-cost day with a more convenient one. |
| `POST /trips` | Guest, idempotency key, request ID, option ID and preview token | The saved trip. Confirm the preview that the tourist selected. |
| `GET /trips` | Guest and optional pagination | Saved trip summaries. Show the user's previous and upcoming trips. |
| `GET /trips/{trip_id}` | Guest and trip ID | A trip with metadata, days and version. Reopen a saved plan. |
| `PATCH /trips/{trip_id}` | Guest, expected version and updated title or note | The updated record. Rename a trip to “Weekend in Samarkand”. |
| `GET /trips/{trip_id}/timeline` | Guest and trip ID | Ordered days, stops, arrival transfers and scheduled visits. Render the day by day trip. |
| `GET /trips/{trip_id}/briefing` | Guest, trip ID and date where applicable | A daily summary. Show the first visit and practical reminders on the morning screen. |
| `PATCH /trips/{trip_id}/stops/{stop_id}` | Guest, expected version and stop status | Updated progress. Mark a completed museum visit or skip a stop. |
| `GET /trips/{trip_id}/budget` | Guest and trip ID | Limits, estimates and recorded spending by category and currency. Compare the trip budget with actual lodging costs. |
| `PUT /trips/{trip_id}/budget` | Guest, budget settings and expected version | Updated limits. Increase the overall budget after changing hotels. |
| `GET /trips/{trip_id}/expenses` | Guest, trip ID and applicable filters | Recorded expenses. Display the tourist's meal and transport receipts. |
| `POST /trips/{trip_id}/expenses` | Guest, idempotency key and expense details | Created expense. Record 65,000 UZS spent on lunch. |
| `PATCH /trips/{trip_id}/expenses/{expense_id}` | Guest, expense ID and changed fields | Updated expense. Fix a mistyped fare. |
| `DELETE /trips/{trip_id}/expenses/{expense_id}` | Guest and expense ID | Removal of the expense. Correct a duplicate entry. |
| `POST /trips/{trip_id}/replans` | Guest, idempotency key, base version, reason and changes | Queued revision proposal. Ask whether the plan still works after a two-hour delay. |
| `GET /trips/{trip_id}/replans/{replan_id}` | Guest and revision ID | Proposal state, changes, warnings and conflicts. Show what would move before asking for confirmation. |
| `POST /trips/{trip_id}/replans/{replan_id}/apply` | Guest and expected trip version | The applied revision. Commit the change only after the tourist confirms. A stale version returns `409`. |
| `DELETE /trips/{trip_id}` | Guest and expected trip version | `204` on deletion. Remove an unwanted draft itinerary from saved trips. |
| `POST /trips/{trip_id}/delay-reports` | Guest, affected day, delay and relevant version | A delay assessment. Check whether a late start conflicts with the day before requesting a revision. |
| `POST /trips/{trip_id}/stops` | Guest, day ID, place ID and expected version | The trip with a manually added stop. Add a market the traveler discovered during the trip. |
| `DELETE /trips/{trip_id}/stops/{stop_id}` | Guest, stop ID and expected version | Updated trip. Remove an optional stop that no longer fits. |
| `POST /trips/{trip_id}/complete` | Guest, expected version and optional feedback | A frozen trip summary. Record final spending and visited places after returning home. |
| `GET /trips/{trip_id}/summary` | Guest and trip ID | Visit counts and recorded spending, or the frozen final summary once complete. Show the trip recap. |
| `GET /trips/{trip_id}/budget/forecast` | Guest and trip ID | Forecast spend and potential overrun. Check how a more expensive hotel affects the total. |

With an OSRM profile configured, the planner checks road travel time, opening hours,
visit duration and buffers for a bounded set of stops. Scheduled visits expose road
time and distance when measured. Train and flight times come from separate timetable
data. The station directory provides real map coordinates once editors populate it.
Connecting the directory to specific timetable legs and routing those legs remains
separate work. Travel times and prices are estimates, and ticket availability is unknown.
For a delay on the current day, consented GPS coordinates can be sent as
`changes.current_location` with `changes.consent_location=true`.

## Recommendations, guides, language and notifications

| Operation | Send | Receive and use |
|---|---|---|
| `GET /recommendations` | Guest, optional city, dish, preferences or consented coordinates | Ranked suggestions and reasons. Find a place serving plov that fits the guest's interests and has a calculable walk. |
| `POST /recommendation-events` | Guest, consent, event type and place ID | Acknowledgment. Record that a guest saved a museum so future suggestions can reflect that interest. |
| `GET /guides/nearby` | Guest, consented coordinates, radius and language | Nearby story IDs, positions and trigger radii. Offer a story when someone approaches Registan. |
| `GET /guides/{guide_id}` | Guide ID and language | The published story and sources. Show the account of a monument in the tourist's language. |
| `GET /guides/{guide_id}/related` | Guide ID and optional language or limit | Other guides near the current one. Offer a second story at a nearby monument. |
| `POST /guides/{guide_id}/feedback` | Guest, guide ID, reason and optional note | `204`. Tell staff that an entrance in the guide description has moved. |
| `POST /translations/turns` | Guest, source and target languages, text and optional context | Translation and uncertainty flags. Show a seller the requested price while preserving the amount exactly. |
| `POST /translations/feedback` | Guest, languages and suggested correction | `204`. Report a mistranslated food term for staff review. |
| `POST /assistant/messages` | Guest, message and language, optional trip or place context, optional history consent | Response text, supported UI actions and sometimes a replan proposal. Ask Samo to find dining options or assess a late arrival. |
| `GET /assistant/conversations` | Guest and optional limit | Saved conversations with IDs and dates. Restore the chat list when the app reopens. |
| `GET /assistant/conversations/{conversation_id}` | Guest and owned chat ID | Stored question and answer pairs. Reopen a conversation about yesterday's route. |
| `DELETE /assistant/conversations/{conversation_id}` | Guest and owned chat ID | `204`. Remove the conversation and its stored text. |
| `PUT /consents` | Guest and personalization, analytics and notification choices | Updated preferences. Turn off personalized suggestions based on activity. |
| `GET /places/{place_id}/menu` | Place ID and optional language | Known dishes and source coverage. Check whether a listed cafe serves plov. |
| `GET /places/{place_id}/similar` | Guest and reference place ID | Alternatives in a similar category and destination. Find another museum if the first choice is closed. |
| `GET /stays/nearby` | Guest, consented coordinates and optional radius or kind | Accommodation near the shared position. Look for a nearby hotel after arriving late. |
| `GET /transport/departures` | Guest, origin, destination and date | Scheduled departures supported by published or recurring data. Show actual schedule entries for a route search when available. |
| `PUT /notification-preferences` | Guest, daily briefing preference and optional quiet times | Updated reminder preferences. Let the tourist suppress reminders during sleep hours. |
| `GET /notifications` | Guest token | Today's available in-app reminders and read state. Offer a shortcut to the morning plan. |
| `PATCH /notifications/{notification_id}` | Guest, reminder ID and read flag | Updated read state. Mark the reminder as read after the tourist opens it. |
| `POST /devices` | Guest, platform, push provider and token, optional app version | Device ID and metadata. Register the phone after it obtains its push token. Repeating registration uses the same ID within the session. |
| `DELETE /devices/{device_id}` | Guest and device ID | `204`. Unregister the phone when the user disables push. |

Send `save_history=true` with the first assistant message to start saving a chat and
use the returned `conversation_id` with `save_history=true` on later turns. Samo
keeps up to 50 chats per guest and the latest 100 turns per chat. Saved turns populate
the app history. The language provider receives the current text and language hints.
Device registration is available; delivery still requires a push provider and mobile setup.

## Downloads and place galleries

Use a staff token for uploads. In Swagger, choose the operation, select **Try it out**,
fill the parameters, and select a file as `application/octet-stream`. The standard
upload limit is 16 MiB, configurable with `SAMO_MEDIA_UPLOAD_MAX_BYTES`. Staff supply
the files and confirm the rights to publish them.

| Operation | Send | Receive and use |
|---|---|---|
| `GET /offline/packs` | Optional destination and pagination | Packages with IDs, sizes and versions. Check if a Samarkand package is available before a trip. |
| `GET /offline/packs/{pack_id}/manifest` | Guest and package ID | Version, size, file URL and SHA-256. Verify the archive after downloading. |
| `POST /admin/offline/packs` | Staff, destination, version and a ZIP file | The published package manifest. Upload an updated archive under a new version. |
| `GET /guides/{guide_id}/audio` | Guest, guide and optional language | A download URL and file metadata or `404` when there is no recording. Play the Russian narration of Registan if it is available. |
| `PUT /admin/guides/{guide_id}/audio/{language}` | Staff, guide, language, format and MP3, OGG or WAV bytes | The uploaded audio metadata. Replace a recording after updating a story. |
| `GET /media/{asset_id}` | Guest and file ID, optional single byte range | Audio or ZIP bytes. Resume a partial download after reconnecting. |
| `DELETE /admin/media/{asset_id}` | Staff and file ID | `204`. Withdraw an obsolete recording or offline pack. |
| `GET /places/{place_id}/photos` | Published place ID | Photo URLs, captions, credits, license and dimensions, with the cover first. Show the gate the tourist should look for. |
| `GET /places/{place_id}/photos/{photo_id}/image` | Place and photo IDs, staff credentials for drafts | Image bytes. Render the photo from the URL returned by the gallery. |
| `GET /admin/places/{place_id}/photos` | Staff and place ID | Gallery, including photos of unpublished places. Check a new listing before publishing it. |
| `POST /admin/places/{place_id}/photos` | Staff, JPEG/PNG/WebP bytes, author, license, optional caption and `make_cover` | Photo metadata. Attach a licensed photo of the main entrance. The first upload becomes the cover. |
| `PUT /admin/places/{place_id}/photos/{photo_id}` | Staff, full metadata and optional `make_cover=true` | Updated photo data. Fix attribution or set a different cover. |
| `DELETE /admin/places/{place_id}/photos/{photo_id}` | Staff and photo ID | `204`. Take down a photo whose license ended. If it was the cover, the oldest remaining photo becomes the cover. |

## Stations, tours and dataset imports

| Operation | Send | Receive and use |
|---|---|---|
| `GET /transport/stations` | Optional destination, kind, search text, language and pagination | Published terminals and stops. Search for train stations in a city before showing one on the map. |
| `GET /transport/stations/{station_id}` | Station ID and optional language | Address, coordinates, optional entrance and verified source. Point a traveler toward the passenger entrance. |
| `GET /admin/transport/stations` | Staff and optional pagination | Published and draft records with all localized names. Find the entry that needs an address correction. |
| `POST /admin/transport/stations` | Staff, destination, names, kind, coordinates and verified source | The new station ID. Add a terminal with `published=false` while checking its entrance. |
| `PUT /admin/transport/stations/{station_id}` | Staff, station ID and full station data | The updated station. Set `published=true` after review, or change the entrance pin. |
| `GET /experiences` | Guest, optional departure city, language and pagination | Published tours with duration and price estimate. Browse options for a free afternoon. |
| `GET /experiences/{experience_id}` | Guest, tour ID and optional language | Description, meeting point, itinerary, inclusions and provenance. Check whether pickup is included before choosing a tour. |
| `GET /experiences/{experience_id}/providers` | Guest and tour ID | Organizer names, external booking URLs, check dates and optional estimates. Continue to the operator to confirm actual availability. |
| `GET /admin/experiences` | Staff and optional pagination | Full entries including draft details and organizer links. Review a tour before making it visible. |
| `POST /admin/experiences` | Staff, destination, names, descriptions, timing, itinerary and source, plus optional meeting details and providers | New experience ID and details. Add a workshop before its booking link is verified. |
| `PUT /admin/experiences/{experience_id}` | Staff, tour ID and full revised data | Updated tour. Publish the entry or replace an outdated organizer link. |
| `POST /admin/place-imports` | Staff, license, `Idempotency-Key` and a UTF-8 JSON file | `202`, job ID and polling location. Import a licensed batch from a tourism office. |
| `GET /admin/place-imports/{job_id}` | Submitting staff account and job ID | Queue status and a report of imported, duplicate and invalid rows. Find and correct a row with missing coordinates. |

For imports, send an array of 1–100 objects with the same fields as `POST /admin/places`.
The file limit is 1 MiB, or the configured upload limit if smaller. The planning worker
processes the queue. It reports possible duplicates by matching localized names in the
same city or by finding a place of the same category within 10 meters. Imported records
are drafts. Find them with `GET /admin/places?published=false` and publish a reviewed
record with the versioned place edit endpoint. A retry with the same key and file
returns the same job. A changed file or license needs a new key.

## Editorial operations

| Operation | Send | Receive and use |
|---|---|---|
| `POST /admin/places` | Staff, city, localized content, category, coordinates and sources | A created place. Add a museum to the catalog with attribution. |
| `GET /admin/places` | Staff, optional publication filter, cursor and limit | Place IDs, titles, versions and publication state. Find an imported draft and its current version. |
| `PATCH /admin/places/{place_id}` | Staff, expected version and edit fields | Updated place and version. Correct opening hours or publish a reviewed draft. |
| `POST /admin/guides` | Staff, place ID, localized story, title and sources | A created guide. Attach a verified historical account to a monument. |
| `GET /admin/guides` | Staff, optional publication filter and pagination | Guide IDs, versions and publication states. Locate an unpublished story before editing. |
| `PATCH /admin/guides/{guide_id}` | Staff, expected version and edit fields | Updated story and version. Publish a corrected story when fact-checking is complete. |
| `GET /admin/overview` | Staff token | Platform counts and moderation totals. See the current size of the content review queue. |
| `GET /admin/partners` | Staff, optional status and limit | Organizations and their status. Find new partner applications awaiting review. |
| `PATCH /admin/partners/{partner_id}` | Staff, status and optional reason | Updated partner and an audit record. Suspend a partner pending investigation. |
| `GET /admin/translation-feedback` | Staff and optional limit | Submitted translation corrections. Review reports of confusing translations. |
| `GET /admin/usage` | Staff token | Usage summary from available backend data. Inspect reported activity before reviewing operating costs. |
| `GET /admin/audit-logs` | Staff, optional action filter and limit | Recorded administrative actions. Find who changed a catalog record. |
| `GET /admin/content-review-queue` | Staff and optional limit | Items awaiting editorial review. Find venue edits and submitted offers to examine. |

## Partner offers and billing

| Operation | Send | Receive and use |
|---|---|---|
| `GET /places/{place_id}/offers` | Place ID | Active offers with terms and sponsorship disclosure. Show a restaurant discount to the traveler. |
| `GET /stays/{stay_id}/offers` | Guest and stay ID | Available partner offer links. Let the traveler continue to an external booking provider. |
| `GET /stays/{stay_id}/availability` | Guest, stay ID and optional check-in and checkout | Availability status and source note. Show unknown availability when live room data is absent. |
| `GET /transport/disruptions` | Guest and optional mode | Recorded operator disruptions. Check for a cancellation before a traveler leaves for the station. |
| `GET /partner/me` | Partner token | Staff and organization profile. Populate the partner dashboard. |
| `GET /partner/venues` | Partner token | Venues attached to the partner organization. List the branches that the user can manage. |
| `GET /partner/venues/{venue_id}` | Partner and owned venue ID | Venue details and moderation state. Open a cafe's card for review before editing. |
| `PATCH /partner/venues/{venue_id}` | Partner, venue ID and proposed field edits | Updated proposal and review state. Submit summer opening hours for approval. |
| `GET /partner/venues/{venue_id}/offers` | Partner and venue ID | Offers across review and publication states. See which discount is still pending. |
| `POST /partner/venues/{venue_id}/offers` | Partner, offer title, terms, dates and optional discount fields | A submitted offer. Send a new lunch promotion for review. |
| `PATCH /partner/offers/{offer_id}` | Partner, offer ID and changed fields | Updated offer. Correct an expiry date before publication. |
| `DELETE /partner/offers/{offer_id}` | Partner and offer ID | `204`. End a promotion early. |
| `GET /partner/venues/{venue_id}/menu` | Partner and venue ID | The stored menu. Review dishes before a seasonal update. |
| `PUT /partner/venues/{venue_id}/menu` | Partner, venue ID and menu details | Saved menu. Publish updated prices through the partner workflow. |
| `GET /partner/venues/{venue_id}/analytics` | Partner and venue ID | Recorded impression, referral and conversion statistics. See which venue receives referrals. |
| `GET /partner/venues/{venue_id}/subscription` | Partner and venue ID | Plan, status and period information. Check when a plan changes or renews. |
| `POST /partner/venues/{venue_id}/subscription-checkouts` | Partner, venue ID, plan and return URLs | A test checkout URL for previewing the billing flow. |
| `GET /partner/billing/invoices` | Partner token | Recorded invoices and status. Check the billing history. |
| `POST /partner/billing/portal-sessions` | Partner token | A test portal URL for previewing subscription management. |

The separate `POST /webhooks/v1/payments/{provider}` accepts a signed payment event and
records delivery for reconciliation. Checkout and portal URLs are placeholders. Recorded invoices can include provider-supplied links. `GET /health/live` reports process health.
`GET /health/ready` checks the database schema before the API receives traffic.
