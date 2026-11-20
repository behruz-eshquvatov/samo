# Samo API guide

This English edition keeps the existing filename. The backend exposes 132 business REST
operations, including all 116 in the original Blueprint. The payment webhook and two
health checks are separate. Open `/docs` on the running backend for field-level schemas,
status codes and interactive requests, or fetch `/openapi.json` for client tooling.

Use `/api/v1` before paths in the endpoint sections. Public operations need no token. In Swagger,
select **Authorize** and use the guest access token, `StaffBearer` for editors, or
the partner bearer scheme for partner operations. Replace path placeholders with real
IDs returned by the API. Where a response includes `next_cursor`, send it as `cursor`
with the same filters. For the station, experience and offline lists, use the last
item ID when a page is full. Dates use `YYYY-MM-DD`. Money uses decimal amounts and
ISO currency codes, for example `{"amount":"65000.00","currency":"UZS"}`.
When a route requires an `Idempotency-Key`, reuse it for a retry of the same request.
When a version conflict returns `409`, reload the record before editing it again.

## Where the data comes from

### Maps and road directions

**OpenFreeMap supplies the map background.** Samo's `GET /config` returns the
style URL selected by `SAMO_OPENFREEMAP_STYLE`. The mobile client can fetch
the style and tiles directly. Samo's backend does not fetch them. OpenFreeMap
is separate from both road directions and the ZIP packages uploaded by staff.

**OSRM supplies local road directions.** The backend and the worker can call
a configured OSRM service for walking and driving. Set
`SAMO_OSRM_WALKING_URL` or `SAMO_OSRM_DRIVING_URL` with the matching graph
and profile. Both URLs are unset in the example environment. Samo can use the
Route API for geometry and navigation steps, the Table API for travel-time
estimates used in ranking and planning, and the optional Trip API to suggest
an ordering. Trip ordering is disabled by default. Samo's place and station
catalogs are separate from OSRM.

### Flights, trains and buses

**The backend reads local JSON files on startup.** An operator manually obtains
or transcribes a published timetable, checks the source, updates the file, and
restarts both the API and worker. Samo does not scrape operator sites or query
live transport APIs for these searches. The app receives structured results in
Samo's response. It does not need to download the server's timetable files.

- **Flights.** `SAMO_FLIGHT_TIMETABLE_PATH` points to
  [flight-tashkent-samarkand.json](data/flight-tashkent-samarkand.json) in
  the example environment. The file credits FlyTeam with OAG data and contains
  selected dated departures for the Tashkent–Samarkand corridor. The README
  identifies Uzbekistan Airways and Silk Avia in the snapshot. Samo does not
  query FlyTeam or the airlines at request time. FlightAware is disabled.
  Live status, seat inventory, and flight booking are separate capabilities.
- **Trains.** `SAMO_RAIL_TIMETABLE_PATH` and `SAMO_RAIL_WEEKLY_TIMETABLE_PATH`
  point to the [dated file](data/rail-tashkent-samarkand.json) and
  [weekly file](data/rail-tashkent-samarkand-weekly.json). Their source metadata
  credits Atlas & Route. Uzbekistan Railways is an operator link the traveler
  can open to confirm times, prices, and seat availability.
- **Buses.** `SAMO_BUS_WEEKLY_TIMETABLE_PATH` points to the
  [weekly bus file](data/bus-tashkent-samarkand-weekly.json), which credits
  Tashkent Bus Station. Samo estimates arrival times from the recorded duration.
  Check coverage for the requested direction and date.

Read the source, `checked_on`, and validity dates where present. When schedule
coverage is unavailable, use the response status and any operator link.
A timetable entry gives a scheduled departure. Live inventory and delays
must be confirmed separately.

### AI, uploaded files, and other integrations

- **AI and translation.** Samo uses a configurable Chat Completions compatible
  endpoint when `SAMO_LANGUAGE_PROVIDER_URL`, model, and key are set. The repo
  does not select a live vendor. The assistant classifies the request with the
  model and uses Samo data to answer. Same-language translation runs locally.
- **Uploaded files.** Editors supply photos, recorded guide audio, offline ZIP
  files, and licensed import JSON. Samo stores media in PostgreSQL and serves
  the uploaded bytes. There is no external photo search, text-to-speech,
  ZIP builder, or place-import fetcher. For example, an editor uploads a
  recording once and the tourist later downloads it from Samo.
- **Catalogs and links.** Places, guides, terminals, stays, tours, organizers,
  and disruption records are read locally. Editorial or source records may
  include a URL. The traveler can open it separately. Samo does not call tour
  operators to book, accommodation providers for live inventory, or airlines
  for live disruptions.
- **Push and payments.** The devices API stores a token that the mobile app
  obtained from its push setup. The backend does not send push through Expo,
  APNs, or FCM. Checkout and portal URLs are placeholders. The payment webhook
  can receive an external event when configured.
- **Samo data.** Sessions, saved trips, budgets, chats, feedback, and partner
  records are stored locally. The individual endpoints below identify their
  data sources.

## App setup, places and transport

### `GET /config`

**When to use it.** The home screen can decide whether to show translation and which style to load.

**Send.** Public, no input.

**Receive.** Feature flags, minimum app versions and map style.

**Data source.** Samo configuration. The mobile client can use the returned OpenFreeMap URL to load the map directly.

### `GET /languages`

**When to use it.** Populate the language picker with Uzbek, Russian and English.

**Send.** Public, no input.

**Receive.** Supported languages and a default.

**Data source.** Language list built into Samo. No language provider call.

### `GET /destinations`

**When to use it.** Show which cities the app can help plan.

**Send.** Public, optional limit and cursor.

**Receive.** Cities, IDs and coverage.

**Data source.** Destination list and coverage built into Samo. No geocoding call.

### `GET /destinations/{destination_id}`

**When to use it.** Display what data is available after the tourist selects Samarkand.

**Send.** City ID.

**Receive.** A city's name, time zone and coverage.

**Data source.** Destination list and coverage built into Samo. No geocoding call.

### `POST /guest-sessions`

**When to use it.** Create a session before saving a trip on first launch.

**Send.** Public, empty request.

**Receive.** Access and refresh credentials for a new anonymous guest.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /guest-sessions/refresh`

**When to use it.** Keep a guest signed in after the access token expires.

**Send.** Refresh token.

**Receive.** A rotated credential pair.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /guest-sessions/current`

**When to use it.** On restart, decide whether to resume onboarding.

**Send.** Guest token.

**Receive.** Session ID, expiry and onboarding state.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /guest-sessions/current`

**When to use it.** Use when the guest requests deletion of their saved guest data.

**Send.** Guest token.

**Receive.** `204` after session deletion.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /onboarding`

**When to use it.** Restore the selected language, destination and preferences.

**Send.** Guest token.

**Receive.** Saved trip context or null.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PUT /onboarding`

**When to use it.** Use when a tourist sets a trip budget or excludes certain place categories.

**Send.** Guest context such as language, budget and preferences.

**Receive.** The saved context.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /phrasebook/categories`

**When to use it.** Populate buttons such as transport or dining.

**Send.** Optional language.

**Receive.** Phrase categories.

**Data source.** Prepared phrasebook bundled with Samo. No translation API call.

### `GET /phrasebook`

**When to use it.** Show how to ask for a taxi without calling the translation service.

**Send.** Phrasebook filters such as language and category.

**Receive.** Prepared phrases.

**Data source.** Prepared phrasebook bundled with Samo. No translation API call.

### `GET /saved-places`

**When to use it.** Restore the bookmark list on another app launch.

**Send.** Guest token, optional language and cursor.

**Receive.** The guest's saved places.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /saved-places`

**When to use it.** Use when a tourist bookmarks a museum.

**Send.** Guest and `place_id`.

**Receive.** The saved place record.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /saved-places/{place_id}`

**When to use it.** Remove a museum from bookmarks.

**Send.** Guest and place ID.

**Receive.** `204`.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /places/{place_id}/hours`

**When to use it.** Check whether a museum opens on a particular Monday.

**Send.** Place ID and date.

**Receive.** Published opening, closure or unknown status for that day.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /place-categories`

**When to use it.** Build the museum, restaurant and landmark filters.

**Send.** Public, no input.

**Receive.** Category codes and labels.

**Data source.** Categories built into Samo. No external API call.

### `GET /places`

**When to use it.** Search for restaurants tagged with plov within a budget.

**Send.** City, category, dish, price or accessibility filters and pagination.

**Receive.** Published place cards.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /places/nearby`

**When to use it.** Compare a cafe across a large block with one that is quicker to reach along the street.

**Send.** Guest, coordinates, radius, `consent_location=true` and optional routing profile.

**Receive.** Places near the shared position.

**Data source.** Samo PostgreSQL/PostGIS finds candidates. The optional routing profile can use configured OSRM Table for travel times.

### `GET /places/{place_id}`

**When to use it.** Populate the museum detail screen.

**Send.** Place ID and optional language.

**Receive.** Localized description, coordinates, sources and known attributes.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /transport/modes`

**When to use it.** Show available transport choices for a city pair.

**Send.** Public, no input.

**Receive.** Local routing modes and intercity corridors.

**Data source.** Local timetable coverage and OSRM configuration. Listing the modes makes no provider calls.

### `GET /transport/search`

**When to use it.** Compare a morning train and a bus.

**Send.** Guest, origin, destination, date and optional mode.

**Receive.** Available schedule options, provenance and operator links.

**Data source.** Manually refreshed local train, bus, and flight JSON files as configured. The traveler can open operator links separately. Samo makes no live operator API call.

### `GET /transport/options/{option_id}`

**When to use it.** Show the selected departure details.

**Send.** Guest and option ID.

**Receive.** One itinerary with legs, boarding times and fare status.

**Data source.** Manually refreshed local train, bus, and flight JSON files as configured. The traveler can open operator links separately. Samo makes no live operator API call.

### `GET /routes/directions`

**When to use it.** Draw the walk to a museum.

**Send.** Guest, origin and destination lat/lon, mode and optional `steps=true`.

**Receive.** Estimated seconds, meters, GeoJSON, legs and attribution from the configured OSRM profile.

**Data source.** Configured OSRM Route for the requested mode. Road geometry comes from OSRM. The client loads map tiles separately.

### `GET /stays`

**When to use it.** Compare stays near an itinerary.

**Send.** Guest, destination, number of nights and optional price filters.

**Receive.** Accommodation listings and known price estimates.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /stays/{stay_id}`

**When to use it.** Show a hotel's details before the guest chooses it.

**Send.** Guest and stay ID.

**Receive.** One stay's address, descriptions, amenities and sources.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.


For nearby searches, `distance_m` is the distance in a straight line. Add
`routing_profile=walking` or `driving` to request road ranking for a bounded pool of
candidates. `travel_duration_s`, `road_distance_m` and `travel_time_status`
distinguish calculated estimates from unavailable or unreachable routes. A missing
duration is null. Public map styles are loaded directly by the mobile app from OpenFreeMap.
The backend supplies route lines and place coordinates.

## Trip planning, expenses and changes

### `POST /plan-requests`

**When to use it.** Ask Samo to prepare a two day itinerary.

**Send.** Guest, idempotency key, dates, cities, budget and constraints.

**Receive.** A queued request ID and polling URL.

**Data source.** Samo queues the request locally. The worker reads the catalog and local timetable files and can use configured OSRM for times between stops.

### `GET /plan-requests/{request_id}`

**When to use it.** Keep showing progress while the worker plans the trip.

**Send.** Guest and request ID.

**Receive.** Job state and optional retry timing.

**Data source.** Job status in Samo PostgreSQL. Polling makes no provider calls.

### `GET /plan-requests/{request_id}/options`

**When to use it.** Compare a lower-cost day with a more convenient one.

**Send.** Guest and completed request ID.

**Receive.** Up to three itinerary previews with estimates and warnings.

**Data source.** Saved worker results that can include local timetables and configured OSRM calculations. Reading previews does not call OSRM.

### `POST /trips`

**When to use it.** Confirm the preview that the tourist selected.

**Send.** Guest, idempotency key, request ID, option ID and preview token.

**Receive.** The saved trip.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips`

**When to use it.** Show the user's previous and upcoming trips.

**Send.** Guest and optional pagination.

**Receive.** Saved trip summaries.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}`

**When to use it.** Reopen a saved plan.

**Send.** Guest and trip ID.

**Receive.** A trip with metadata, days and version.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /trips/{trip_id}`

**When to use it.** Rename a trip to “Weekend in Samarkand”.

**Send.** Guest, expected version and updated title or note.

**Receive.** The updated record.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}/timeline`

**When to use it.** Render the day by day trip.

**Send.** Guest and trip ID.

**Receive.** Ordered days, stops, arrival transfers and scheduled visits.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}/briefing`

**When to use it.** Show the first visit and practical reminders on the morning screen.

**Send.** Guest, trip ID and date where applicable.

**Receive.** A daily summary.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /trips/{trip_id}/stops/{stop_id}`

**When to use it.** Mark a completed museum visit or skip a stop.

**Send.** Guest, expected version and stop status.

**Receive.** Updated progress.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}/budget`

**When to use it.** Compare the trip budget with actual lodging costs.

**Send.** Guest and trip ID.

**Receive.** Limits, estimates and recorded spending by category and currency.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PUT /trips/{trip_id}/budget`

**When to use it.** Increase the overall budget after changing hotels.

**Send.** Guest, budget settings and expected version.

**Receive.** Updated limits.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}/expenses`

**When to use it.** Display the tourist's meal and transport receipts.

**Send.** Guest, trip ID and applicable filters.

**Receive.** Recorded expenses.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /trips/{trip_id}/expenses`

**When to use it.** Record 65,000 UZS spent on lunch.

**Send.** Guest, idempotency key and expense details.

**Receive.** Created expense.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /trips/{trip_id}/expenses/{expense_id}`

**When to use it.** Fix a mistyped fare.

**Send.** Guest, expense ID and changed fields.

**Receive.** Updated expense.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /trips/{trip_id}/expenses/{expense_id}`

**When to use it.** Correct a duplicate entry.

**Send.** Guest and expense ID.

**Receive.** Removal of the expense.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /trips/{trip_id}/replans`

**When to use it.** Ask whether the plan still works after a two-hour delay.

**Send.** Guest, idempotency key, base version, reason and changes.

**Receive.** Queued revision proposal.

**Data source.** Samo queues a local job. The worker uses catalog and timetable data where needed and may use configured OSRM to check affected legs.

### `GET /trips/{trip_id}/replans/{replan_id}`

**When to use it.** Show what would move before asking for confirmation.

**Send.** Guest and revision ID.

**Receive.** Proposal state, changes, warnings and conflicts.

**Data source.** Saved proposal in Samo PostgreSQL. Polling makes no provider calls.

### `POST /trips/{trip_id}/replans/{replan_id}/apply`

**When to use it.** Commit the change only after the tourist confirms. A stale version returns `409`.

**Send.** Guest and expected trip version.

**Receive.** The applied revision.

**Data source.** Samo applies a stored proposal locally. Applying it does not contact a transport operator.

### `DELETE /trips/{trip_id}`

**When to use it.** Remove an unwanted draft itinerary from saved trips.

**Send.** Guest and expected trip version.

**Receive.** `204` on deletion.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /trips/{trip_id}/delay-reports`

**When to use it.** Check whether a late start conflicts with the day before requesting a revision.

**Send.** Guest, affected day, delay and relevant version.

**Receive.** A delay assessment.

**Data source.** Samo checks the itinerary and schedule constraints locally. The separate queued replan can use configured OSRM.

### `POST /trips/{trip_id}/stops`

**When to use it.** Add a market the traveler discovered during the trip.

**Send.** Guest, day ID, place ID and expected version.

**Receive.** The trip with a manually added stop.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /trips/{trip_id}/stops/{stop_id}`

**When to use it.** Remove an optional stop that no longer fits.

**Send.** Guest, stop ID and expected version.

**Receive.** Updated trip.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /trips/{trip_id}/complete`

**When to use it.** Record final spending and visited places after returning home.

**Send.** Guest, expected version and optional feedback.

**Receive.** A frozen trip summary.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}/summary`

**When to use it.** Show the trip recap.

**Send.** Guest and trip ID.

**Receive.** Visit counts and recorded spending, or the frozen final summary once complete.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /trips/{trip_id}/budget/forecast`

**When to use it.** Check how a more expensive hotel affects the total.

**Send.** Guest and trip ID.

**Receive.** Forecast spend and potential overrun.

**Data source.** Samo backend and PostgreSQL. No external API call.


With an OSRM profile configured, the planner checks road travel time, opening hours,
visit duration and buffers for a bounded set of stops. Scheduled visits expose road
time and distance when measured. Train and flight times come from separate timetable
data. The station directory provides real map coordinates once editors populate it.
Connecting the directory to specific timetable legs and routing those legs remains
separate work. Travel times and prices are estimates, and ticket availability is unknown.
For a delay on the current day, consented GPS coordinates can be sent as
`changes.current_location` with `changes.consent_location=true`.

## Recommendations, guides, language and notifications

### `GET /recommendations`

**When to use it.** Find a place serving plov that fits the guest's interests and has a calculable walk.

**Send.** Guest, optional city, dish, preferences or consented coordinates.

**Receive.** Ranked suggestions and reasons.

**Data source.** Samo catalog, settings, and allowed interaction history. With consented GPS coordinates and a routing profile, configured OSRM Table can rank by travel time.

### `POST /recommendation-events`

**When to use it.** Record that a guest saved a museum so future suggestions can reflect that interest.

**Send.** Guest, consent, event type and place ID.

**Receive.** Acknowledgment.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /guides/nearby`

**When to use it.** Offer a story when someone approaches Registan.

**Send.** Guest, consented coordinates, radius and language.

**Receive.** Nearby story IDs, positions and trigger radii.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /guides/{guide_id}`

**When to use it.** Show the account of a monument in the tourist's language.

**Send.** Guide ID and language.

**Receive.** The published story and sources.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /guides/{guide_id}/related`

**When to use it.** Offer a second story at a nearby monument.

**Send.** Guide ID and optional language or limit.

**Receive.** Other guides near the current one.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `POST /guides/{guide_id}/feedback`

**When to use it.** Tell staff that an entrance in the guide description has moved.

**Send.** Guest, guide ID, reason and optional note.

**Receive.** `204`.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /translations/turns`

**When to use it.** Show a seller the requested price while preserving the amount exactly.

**Send.** Guest, source and target languages, text and optional context.

**Receive.** Translation and uncertainty flags.

**Data source.** Configured Chat Completions compatible API for different languages. Same-language requests remain local.

### `POST /translations/feedback`

**When to use it.** Report a mistranslated food term for staff review.

**Send.** Guest, languages and suggested correction.

**Receive.** `204`.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /assistant/messages`

**When to use it.** Ask Samo to find dining options or assess a late arrival.

**Send.** Guest, message and language, optional trip or place context, optional history consent.

**Receive.** Response text, supported UI actions and sometimes a replan proposal.

**Data source.** Configured Chat Completions compatible API classifies the request. Samo supplies facts from local records and loaded timetables.

### `GET /assistant/conversations`

**When to use it.** Restore the chat list when the app reopens.

**Send.** Guest and optional limit.

**Receive.** Saved conversations with IDs and dates.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /assistant/conversations/{conversation_id}`

**When to use it.** Reopen a conversation about yesterday's route.

**Send.** Guest and owned chat ID.

**Receive.** Stored question and answer pairs.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /assistant/conversations/{conversation_id}`

**When to use it.** Remove the conversation and its stored text.

**Send.** Guest and owned chat ID.

**Receive.** `204`.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PUT /consents`

**When to use it.** Turn off personalized suggestions based on activity.

**Send.** Guest and personalization, analytics and notification choices.

**Receive.** Updated preferences.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /places/{place_id}/menu`

**When to use it.** Check whether a listed cafe serves plov.

**Send.** Place ID and optional language.

**Receive.** Known dishes and source coverage.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /places/{place_id}/similar`

**When to use it.** Find another museum if the first choice is closed.

**Send.** Guest and reference place ID.

**Receive.** Alternatives in a similar category and destination.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /stays/nearby`

**When to use it.** Look for a nearby hotel after arriving late.

**Send.** Guest, consented coordinates and optional radius or kind.

**Receive.** Accommodation near the shared position.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /transport/departures`

**When to use it.** Show only departures from published or recurring schedules where available.

**Send.** Guest, origin, destination and date.

**Receive.** Scheduled departures supported by published or recurring data.

**Data source.** Manually refreshed local train, bus, and flight JSON files as configured. The traveler can open operator links separately. Samo makes no live operator API call.

### `PUT /notification-preferences`

**When to use it.** Let the tourist suppress reminders during sleep hours.

**Send.** Guest, daily briefing preference and optional quiet times.

**Receive.** Updated reminder preferences.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /notifications`

**When to use it.** Offer a shortcut to the morning plan.

**Send.** Guest token.

**Receive.** Today's available in-app reminders and read state.

**Data source.** Reminders derived from saved trips and settings. No push API call.

### `PATCH /notifications/{notification_id}`

**When to use it.** Mark the reminder as read after the tourist opens it.

**Send.** Guest, reminder ID and read flag.

**Receive.** Updated read state.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /devices`

**When to use it.** Register the phone after it obtains its push token. Repeating registration uses the same ID within the session.

**Send.** Guest, platform, push provider and token, optional app version.

**Receive.** Device ID and metadata.

**Data source.** The client obtains a token through its push setup. Samo stores it locally without calling the push provider.

### `DELETE /devices/{device_id}`

**When to use it.** Unregister the phone when the user disables push.

**Send.** Guest and device ID.

**Receive.** `204`.

**Data source.** Samo removes the local registration. No push API call.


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

### `GET /offline/packs`

**When to use it.** Check if a Samarkand package is available before a trip.

**Send.** Optional destination and pagination.

**Receive.** Packages with IDs, sizes and versions.

**Data source.** Samo catalog of ZIP files previously uploaded by staff. No external map download.

### `GET /offline/packs/{pack_id}/manifest`

**When to use it.** Verify the archive after downloading.

**Send.** Guest and package ID.

**Receive.** Version, size, file URL and SHA-256.

**Data source.** Metadata for the uploaded ZIP. The download URL points to Samo.

### `POST /admin/offline/packs`

**When to use it.** Upload an updated archive under a new version.

**Send.** Staff, destination, version and a ZIP file.

**Receive.** The published package manifest.

**Data source.** File supplied by staff and stored in Samo PostgreSQL. No external media API.

### `GET /guides/{guide_id}/audio`

**When to use it.** Play the Russian narration of Registan if it is available.

**Send.** Guest, guide and optional language.

**Receive.** A download URL and file metadata or `404` when there is no recording.

**Data source.** Metadata for staff-uploaded audio. The download URL points to Samo. No text-to-speech call.

### `PUT /admin/guides/{guide_id}/audio/{language}`

**When to use it.** Replace a recording after updating a story.

**Send.** Staff, guide, language, format and MP3, OGG or WAV bytes.

**Receive.** The uploaded audio metadata.

**Data source.** File supplied by staff and stored in Samo PostgreSQL. No external media API.

### `GET /media/{asset_id}`

**When to use it.** Resume a partial download after reconnecting.

**Send.** Guest and file ID, optional single byte range.

**Receive.** Audio or ZIP bytes.

**Data source.** Uploaded bytes served by Samo from PostgreSQL. No external media API.

### `DELETE /admin/media/{asset_id}`

**When to use it.** Withdraw an obsolete recording or offline pack.

**Send.** Staff and file ID.

**Receive.** `204`.

**Data source.** Samo removes locally stored uploaded bytes. No external media service.

### `GET /places/{place_id}/photos`

**When to use it.** Show the gate the tourist should look for.

**Send.** Published place ID.

**Receive.** Photo URLs, captions, credits, license and dimensions, with the cover first.

**Data source.** Metadata for staff-uploaded photos. The image URLs point to Samo.

### `GET /places/{place_id}/photos/{photo_id}/image`

**When to use it.** Render the photo from the URL returned by the gallery.

**Send.** Place and photo IDs, staff credentials for drafts.

**Receive.** Image bytes.

**Data source.** Uploaded bytes served by Samo from PostgreSQL. No external media API.

### `GET /admin/places/{place_id}/photos`

**When to use it.** Check a new listing before publishing it.

**Send.** Staff and place ID.

**Receive.** Gallery, including photos of unpublished places.

**Data source.** Metadata for staff-uploaded photos, including draft places. No external photo service.

### `POST /admin/places/{place_id}/photos`

**When to use it.** Attach a licensed photo of the main entrance. The first upload becomes the cover.

**Send.** Staff, JPEG/PNG/WebP bytes, author, license, optional caption and `make_cover`.

**Receive.** Photo metadata.

**Data source.** File supplied by staff and stored in Samo PostgreSQL. No external media API.

### `PUT /admin/places/{place_id}/photos/{photo_id}`

**When to use it.** Fix attribution or set a different cover.

**Send.** Staff, full metadata and optional `make_cover=true`.

**Receive.** Updated photo data.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /admin/places/{place_id}/photos/{photo_id}`

**When to use it.** Take down a photo whose license ended. If it was the cover, the oldest remaining photo becomes the cover.

**Send.** Staff and photo ID.

**Receive.** `204`.

**Data source.** Samo backend and PostgreSQL. No external API call.


## Stations, tours and dataset imports

### `GET /transport/stations`

**When to use it.** Search for train stations in a city before showing one on the map.

**Send.** Optional destination, kind, search text, language and pagination.

**Receive.** Published terminals and stops.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /transport/stations/{station_id}`

**When to use it.** Point a traveler toward the passenger entrance.

**Send.** Station ID and optional language.

**Receive.** Address, coordinates, optional entrance and verified source.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /admin/transport/stations`

**When to use it.** Find the entry that needs an address correction.

**Send.** Staff and optional pagination.

**Receive.** Published and draft records with all localized names.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `POST /admin/transport/stations`

**When to use it.** Add a terminal with `published=false` while checking its entrance.

**Send.** Staff, destination, names, kind, coordinates and verified source.

**Receive.** The new station ID.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PUT /admin/transport/stations/{station_id}`

**When to use it.** Set `published=true` after review, or change the entrance pin.

**Send.** Staff, station ID and full station data.

**Receive.** The updated station.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /experiences`

**When to use it.** Browse options for a free afternoon.

**Send.** Guest, optional departure city, language and pagination.

**Receive.** Published tours with duration and price estimate.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /experiences/{experience_id}`

**When to use it.** Check whether pickup is included before choosing a tour.

**Send.** Guest, tour ID and optional language.

**Receive.** Description, meeting point, itinerary, inclusions and provenance.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /experiences/{experience_id}/providers`

**When to use it.** Continue to the operator to confirm actual availability.

**Send.** Guest and tour ID.

**Receive.** Organizer names, external booking URLs, check dates and optional estimates.

**Data source.** Organizer details and booking URLs entered by staff. Travelers can open those links separately. No external booking API call.

### `GET /admin/experiences`

**When to use it.** Review a tour before making it visible.

**Send.** Staff and optional pagination.

**Receive.** Full entries including draft details and organizer links.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `POST /admin/experiences`

**When to use it.** Add a workshop before its booking link is verified.

**Send.** Staff, destination, names, descriptions, timing, itinerary and source, plus optional meeting details and providers.

**Receive.** New experience ID and details.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PUT /admin/experiences/{experience_id}`

**When to use it.** Publish the entry or replace an outdated organizer link.

**Send.** Staff, tour ID and full revised data.

**Receive.** Updated tour.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /admin/place-imports`

**When to use it.** Import a licensed batch from a tourism office.

**Send.** Staff, license, `Idempotency-Key` and a UTF-8 JSON file.

**Receive.** `202`, job ID and polling location.

**Data source.** Licensed JSON uploaded manually by staff. The worker validates it and creates drafts locally. It does not download datasets.

### `GET /admin/place-imports/{job_id}`

**When to use it.** Find and correct a row with missing coordinates.

**Send.** Submitting staff account and job ID.

**Receive.** Queue status and a report of imported, duplicate and invalid rows.

**Data source.** Local job status and row report. No external API call.


For imports, send an array of 1–100 objects with the same fields as `POST /admin/places`.
The file limit is 1 MiB, or the configured upload limit if smaller. The planning worker
processes the queue. It reports possible duplicates by matching localized names in the
same city or by finding a place of the same category within 10 meters. Imported records
are drafts. Find them with `GET /admin/places?published=false` and publish a reviewed
record with the versioned place edit endpoint. A retry with the same key and file
returns the same job. A changed file or license needs a new key.

## Editorial operations

### `POST /admin/places`

**When to use it.** Add a museum to the catalog with attribution.

**Send.** Staff, city, localized content, category, coordinates and sources.

**Receive.** A created place.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/places`

**When to use it.** Find an imported draft and its current version.

**Send.** Staff, optional publication filter, cursor and limit.

**Receive.** Place IDs, titles, versions and publication state.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /admin/places/{place_id}`

**When to use it.** Correct opening hours or publish a reviewed draft.

**Send.** Staff, expected version and edit fields.

**Receive.** Updated place and version.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /admin/guides`

**When to use it.** Attach a verified historical account to a monument.

**Send.** Staff, place ID, localized story, title and sources.

**Receive.** A created guide.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/guides`

**When to use it.** Locate an unpublished story before editing.

**Send.** Staff, optional publication filter and pagination.

**Receive.** Guide IDs, versions and publication states.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /admin/guides/{guide_id}`

**When to use it.** Publish a corrected story when fact-checking is complete.

**Send.** Staff, expected version and edit fields.

**Receive.** Updated story and version.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/overview`

**When to use it.** See the current size of the content review queue.

**Send.** Staff token.

**Receive.** Platform counts and moderation totals.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/partners`

**When to use it.** Find new partner applications awaiting review.

**Send.** Staff, optional status and limit.

**Receive.** Organizations and their status.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /admin/partners/{partner_id}`

**When to use it.** Suspend a partner pending investigation.

**Send.** Staff, status and optional reason.

**Receive.** Updated partner and an audit record.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/translation-feedback`

**When to use it.** Review reports of confusing translations.

**Send.** Staff and optional limit.

**Receive.** Submitted translation corrections.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/usage`

**When to use it.** Use it for a basic session overview and use provider logs for actual request and cost figures.

**Send.** Staff token.

**Receive.** A guest-session row count and placeholder zero values for AI and routing metrics.

**Data source.** Samo PostgreSQL for the session count. This endpoint does not query OSRM or the AI provider for usage.

### `GET /admin/audit-logs`

**When to use it.** Find who changed a catalog record.

**Send.** Staff, optional action filter and limit.

**Receive.** Recorded administrative actions.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /admin/content-review-queue`

**When to use it.** Find venue edits and submitted offers to examine.

**Send.** Staff and optional limit.

**Receive.** Items awaiting editorial review.

**Data source.** Samo backend and PostgreSQL. No external API call.


## Partner offers and billing

### `GET /places/{place_id}/offers`

**When to use it.** Show a restaurant discount to the traveler.

**Send.** Place ID.

**Receive.** Active offers with terms and sponsorship disclosure.

**Data source.** Samo PostgreSQL catalog maintained locally. No external API call.

### `GET /stays/{stay_id}/offers`

**When to use it.** Hide the booking-offer section until a partner feed is connected.

**Send.** Guest and stay ID.

**Receive.** An empty list for a known stay in the current implementation.

**Data source.** Local stay lookup. No live partner offer feed.

### `GET /stays/{stay_id}/availability`

**When to use it.** Show unknown availability when live room data is absent.

**Send.** Guest, stay ID and optional check-in and checkout.

**Receive.** Availability status and source note.

**Data source.** Local stay lookup. No hotel availability API is connected.

### `GET /transport/disruptions`

**When to use it.** Check for a cancellation before a traveler leaves for the station.

**Send.** Guest and optional mode.

**Receive.** Recorded operator disruptions.

**Data source.** Disruption records already in Samo PostgreSQL. No live airline, rail, or bus status feed.

### `GET /partner/me`

**When to use it.** Populate the partner dashboard.

**Send.** Partner token.

**Receive.** Staff and organization profile.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /partner/venues`

**When to use it.** List the branches that the user can manage.

**Send.** Partner token.

**Receive.** Venues attached to the partner organization.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /partner/venues/{venue_id}`

**When to use it.** Open a cafe's card for review before editing.

**Send.** Partner and owned venue ID.

**Receive.** Venue details and moderation state.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /partner/venues/{venue_id}`

**When to use it.** Submit summer opening hours for approval.

**Send.** Partner, venue ID and proposed field edits.

**Receive.** Updated proposal and review state.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /partner/venues/{venue_id}/offers`

**When to use it.** See which discount is still pending.

**Send.** Partner and venue ID.

**Receive.** Offers across review and publication states.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /partner/venues/{venue_id}/offers`

**When to use it.** Send a new lunch promotion for review.

**Send.** Partner, offer title, terms, dates and optional discount fields.

**Receive.** A submitted offer.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PATCH /partner/offers/{offer_id}`

**When to use it.** Correct an expiry date before publication.

**Send.** Partner, offer ID and changed fields.

**Receive.** Updated offer.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `DELETE /partner/offers/{offer_id}`

**When to use it.** End a promotion early.

**Send.** Partner and offer ID.

**Receive.** `204`.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /partner/venues/{venue_id}/menu`

**When to use it.** Review dishes before a seasonal update.

**Send.** Partner and venue ID.

**Receive.** The stored menu.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `PUT /partner/venues/{venue_id}/menu`

**When to use it.** Publish updated prices through the partner workflow.

**Send.** Partner, venue ID and menu details.

**Receive.** Saved menu.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /partner/venues/{venue_id}/analytics`

**When to use it.** See which venue receives referrals.

**Send.** Partner and venue ID.

**Receive.** Recorded impression, referral and conversion statistics.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `GET /partner/venues/{venue_id}/subscription`

**When to use it.** Check when a plan changes or renews.

**Send.** Partner and venue ID.

**Receive.** Plan, status and period information.

**Data source.** Samo backend and PostgreSQL. No external API call.

### `POST /partner/venues/{venue_id}/subscription-checkouts`

**When to use it.** Use it to preview the billing flow.

**Send.** Partner, venue ID, plan and return URLs.

**Receive.** A placeholder checkout URL.

**Data source.** Placeholder URL created by Samo. No payment provider call.

### `GET /partner/billing/invoices`

**When to use it.** Check the billing history.

**Send.** Partner token.

**Receive.** Recorded invoices and status.

**Data source.** Invoices recorded in Samo PostgreSQL. A stored provider link can be opened separately.

### `POST /partner/billing/portal-sessions`

**When to use it.** Use it to preview the subscription management flow.

**Send.** Partner token.

**Receive.** A placeholder portal URL.

**Data source.** Placeholder URL created by Samo. No payment provider call.


## Payment webhook and health checks

### `POST /webhooks/v1/payments/{provider}`

**When to use it.** A configured payment integration sends Samo an event for reconciliation.

**Send.** Provider path, event payload, and signature when a signing secret is configured.

**Receive.** Samo's acknowledgment of the event.

**Data source.** An external payment system posts to Samo. Samo processes the incoming event locally. Checkout and portal URLs are placeholders.

### `GET /health/live`

**When to use it.** A process monitor checks that the API is responding.

**Send.** Public request without parameters.

**Receive.** Process health status.

**Data source.** Samo process. No database or external API call.

### `GET /health/ready`

**When to use it.** A deployment checks readiness before sending traffic to an API instance.

**Send.** Public request without parameters.

**Receive.** Readiness status, or `503` if database checks fail.

**Data source.** Samo PostgreSQL schema checks. No external API call.
