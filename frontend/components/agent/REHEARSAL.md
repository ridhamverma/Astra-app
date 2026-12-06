# Astra Chat rehearsal

The Stageshow `ai-chat` example informed the message layout and sequence. Astra uses a working dashboard and a real response stream. The chat opens the simulator panel when generation starts, then replaces the loader with the editable model.

## Browser checks

- Chrome at 1440 px and 390 px, including reduced motion on the phone layout.
- Opened the Gemini picker with the pointer and dismissed it with Escape. Moved the picker clear of the send button.
- Watched the first-launch jump, idle and look, then the thinking, party and error states during requests. Checked that confetti cleared after rapid state changes and inspected Termi at 48 px and 400 px, including on white.
- Built a draft, reviewed the graph and assumptions, saved it to PostgreSQL, and opened it in the existing simulator. Inspected the horizontal desktop graph and the vertical phone graph.
- Reopened the saved conversation after a reload, streamed a grounded reply, verified the source link and stopped and retried a request without duplicating the prompt.
- Opened the Aceternity review in light and dark mode and confirmed the images loaded and the animation played without browser errors.

The Stageshow layout check found no issues on the 390 px loader review. The live workspace is driven by user input and real network events, so its motion was checked through Chrome interaction rather than a scripted Stage loop.

## Adaptations

- The Aceternity loader implementation matches the supplied source. The demo has an ESLint annotation to retain the supplied external image elements. Its development route provides the matching light and dark surfaces and Tailwind radius. The live panel passes its own graph placeholder, `BUILDING` label and charcoal palette to the same loader.
- Termi uses the specified SVG and GSAP timings. The React port cleans up on unmount, clears interrupted eye transforms, follows changes to the reduced-motion preference and keeps delayed confetti hidden until launch.
- The composer blends the supplied muted ink with the primary text color to keep the placeholder readable on the raised surface.
- Conversations are stored per account in the current browser. Saved simulations use the existing server-side projects.

The browser run used the real authentication, chat and project routes with a Gemini fixture. Live Gemini was unavailable because no API key was configured.

## Conversation sidebar update

Reviewed the active row, title fade and overflow menu in Chrome at 1440 px and 390 px. The menu stays anchored to its row, and labels retain their space when the action button appears. On touch devices the action button is visible for every row.

The browser checks used saved conversation and draft fixtures. They exercised rename, pin ordering, read state, archive and restore, confirmed deletion, sidebar visibility, pointer and keyboard resizing, and width and conversation persistence after reload. The supplied Gemini SVG rendered in the trigger and list. The updated reply and simulation controls were checked with a saved draft.

## Compact navigation

Inspected the live chat at 1440 px and 390 px with the sidebar shown and hidden. The toolbar stays at the top left in both states. Checked keyboard focus after toggling the sidebar and search, title and message search including archived matches, and conversation selection through Back, Forward, and reload.

## Home typography and shortcuts

Inspected the live hero at 1440 × 900, 1920 × 1080, 1280 × 640, and 390 × 844. Measured a center at 46% of viewport height and matched the composer and hero widths. The short desktop viewport fit without scrolling, and the phone headline fit on one line.

Chrome confirmed Fraunces, Geist, and Geist Mono as the rendered fonts. The headline and composer fonts were available on the first hero frame with the browser cache disabled. Checked macOS and Ctrl shortcut hints, opening Search with the sidebar hidden, starting a new conversation from an existing one, and skipping IME composition and a rename dialog. These checks exercise shortcuts delivered to the web page.

## Embedded simulator

Checked the full-panel generation animation and transition to Builder at 1440 px and 390 px with a streamed draft fixture. The desktop splitter works with pointer and keyboard input. The full-screen toggle preserves the open model. The embedded Builder uses the chat palette and Termi in its header and exposes editing, saving, and running in place.

Edited a node name and the project title, closed and reopened the panel, then saved the model through the local project API. Ran the saved model to Insights on desktop and reopened it in the standalone Builder.

## Guest chat and sign-in

The presentation starts in the live Chat workspace. A guest sends a message, watches the reply stream in, and can dismiss the account prompt to read the full answer. The existing sign-in and registration screens retain the return link and restore the conversation after authentication.

Rehearsed in Chrome at 1440 × 900 and 390 × 844 using live Gemini and an isolated PostgreSQL database. Checked mobile and desktop account creation, desktop sign-out and sign-in, and conversation recovery. Browser regression tests also cover a failed reply, retry, switching from sign-in to sign-up, and reloading a completed guest conversation.

## Account screens

The live sign-in and registration screens use the shadcn `login-03` card and field layout with Astra color and typography tokens. Chrome checks at 1440, 390 and 320 px covered layout, focus, the missing-credentials fallback, and navigation back to chat. Email registration and sign-in used local PostgreSQL. The GitHub callback and return to a guest conversation were exercised with an OAuth fixture. Live GitHub consent requires configured OAuth App credentials.

## Chat workspace and history actions

Reviewed the live Chat workspace at 1440, 390, and 320 px with the welcome screen, a selected conversation, and the open history menu. Checked that the dialog and menu fit on touch screens, including the short 320 px viewport. Checked keyboard opening and focus return, pinning, copying a browser-local link, downloading Markdown, duplicating a conversation with an independent draft, archiving, restoring, and reload persistence. The interaction follows the app's actual state and network events.

## Profile and Settings

The sidebar profile row opens the live Settings route. Reviewed the charcoal and gold page at 1440, 390, and 320 px. Checked profile picture upload and removal, display name validation and persistence, the Enter-to-send preference, safe navigation back to the active chat, and sign-out. Display name changes and sign-out were also exercised against local PostgreSQL.

## Simulator review

Reviewed the live Builder, Playback, Insights, and Scenarios in Chrome. Checked the 3D floor at 1440, 1024, and 390 px, including keyboard inspection, camera focus, the event log, reduced motion, and the Map fallback after a lost graphics context. The embedded builder check edited and connected steps before saving and replaying the model.

Ran the one-doctor baseline and three-doctor scenario against local PostgreSQL and the simulation engine. Both ran for 60 simulated minutes with seed 42. The comparison showed 11 and 28 completions per hour and a change of 17. The browser regression test also checks that both values fit without horizontal scrolling at 390 px.
