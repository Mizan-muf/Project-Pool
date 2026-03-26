### Phase 1: Project Foundation & Monorepo Setup
Status: DONE (completed on March 26, 2026)
*Before drawing a single graphic, set up the architecture so the client and server can share code.*

*   **Step 1:** Initialize a monorepo. 
*   **Step 2:** Set up the shared `/common` package. This is where your physics math, interfaces (e.g., `BallState`, `ShotData`), and constants (table dimensions, ball radius) will live.
*   **Step 3:** Initialize the Node.js/Colyseus server and a basic Vite + PixiJS client. Ensure both can import from the `/common` folder.

### Phase 2: The "Headless" Physics Engine (Pure Math)
Status: DONE (completed on March 26, 2026)
*Do not touch graphics yet. Pool games fail when physics are tied to framerates. Build a pure TypeScript math calculator that outputs data arrays.*

*   **Step 1:** Define the `GameState` (locations of 16 balls).
*   **Step 2:** Write the **Collision Solver**. Use 2D circle-to-circle and circle-to-line (cushion) math.
*   **Step 3:** Implement **Spin & Friction**. Factor in English (sidespin), draw/follow, and the transition from sliding friction to rolling friction.
*   **Step 4:** Build the **Snapshot Generator (Shot Replay Foundation)**. 
    *   *Feature achieved:* Write a function `simulateShot(shotParams)` that runs a `while` loop until all balls stop moving. It should push the state of the table into an array every ~16ms. It returns an array of time-stamped snapshots. 

### Phase 3: The 8-Ball Rules & State Machine
Status: STARTED (in progress on March 26, 2026)
*Still in pure TypeScript, write the umpire that enforces the game rules. This sits in your `/common` folder so the server can validate and the client can show UI text.*

*   **Step 1:** **Rack Logic:** Write the function to generate a perfect 8-ball triangle (15 object balls + cue ball) ensuring the 8-ball is in the middle and corners are varied.
*   **Step 2:** **Turn Flow & Assignment:** Write logic to track: Open Table -> First ball pocketed assigns Solids/Stripes -> Turn continuation if own group is pocketed.
*   **Step 3:** **Foul & Break Validation:** 
    *   Did the cue ball hit the correct group first? 
    *   Did anything hit a rail after contact? (Break-shot validation).
    *   Did the cue ball scratch?
*   **Step 4:** **Win/Loss Engine:** Handle pocketing the 8-ball early (loss), scratching on the 8-ball (loss), or clearing the table cleanly (win).

### Phase 4: Frontend Rendering (PixiJS)
Status: STARTED (in progress on March 26, 2026)
*Now, bring the math to life. You will "play back" the snapshot data generated in Phase 2.*

*   **Step 1:** Draw the table, cushions, and pockets using PixiJS sprites. Scale everything perfectly to the constants defined in your `/common` folder.
*   **Step 2:** Render the 16 balls. 
*   **Step 3:** **The Animation Loop:** Instead of the client moving balls via physics, write a PixiJS ticker that takes the **Shot Replay Array** (from Phase 2) and simply interpolates the ball sprites between the `X/Y` coordinates of each timestamp. 
    *   *Feature achieved:* Because your renderer just blindly follows timestamps, your **Shot Replay** feature is inherently finished. Playing a live shot and watching a replay use the exact same rendering logic.

### Phase 5: User Interaction & Aim Assist
Status: STARTED (in progress on March 26, 2026)
*Allow the player to control the cue and visualize the math.*

*   **Step 1:** **Ball-in-Hand Logic:** Create drag-and-drop mechanics for the cue ball. Use your `/common` logic to validate placement (restrict to the kitchen on breaks, prevent overlapping other balls, block dropping in pockets).
*   **Step 2:** **Cue Controls:** Implement mouse/touch drag to rotate the cue stick around the cue ball. Add a UI for spin selection (clicking on a cue ball icon to set English/draw/follow). Add a power meter.
*   **Step 3:** **Aim Assist System (The Magic Trick):**
    *   *Ghost Ball:* As the user rotates the cue, run a lightweight version of your Phase 2 collision math to find the first ball hit. Draw a translucent ball sprite at that exact coordinate.
    *   *Impact Point & Projected Paths:* Draw a line from the cue ball to the Ghost ball. Then, project the tangent line for the object ball's path, and calculate the cue ball's deflection angle. 
    *   *Spin-Aware Preview:* Feed the currently selected spin into the prediction math. PixiJS will draw the curved path the cue ball will take *after* impact based on the draw/follow selected.


### Phase 5.5: The 3D Top-Down Pivot (Babylon.js Integration)
*Status: NEXT*
*Since you started Phase 4 and 5 with PixiJS, this phase is dedicated to swapping the 2D renderer for a 3D Orthographic renderer. Because your math lives in `/common`, the brain of your game remains untouched.*

*   **Step 1: Replace the Renderer:** Swap your Vite+PixiJS setup for Vite+Babylon.js.
*   **Step 2: Orthographic Camera Setup:** Create an `ArcRotateCamera` in Babylon.js, position it directly above the center of the table looking down, and set `camera.mode = BABYLON.Camera.ORTHOGRAPHIC_CAMERA`. 
*   **Step 3: The 3D Coordinate Bridge:** Write the adapter that takes your `/common` snapshot arrays and applies them to 3D meshes. 
    *   Map Physics `(X, Y)` to Babylon `(X, Z)`. 
    *   Apply your physics rotation math directly to the 3D spheres. You no longer need to fake 3D rolling with shaders!
*   **Step 4: 3D Raycast Aiming:** Update your aim controls. Instead of 2D mouse coordinates, use `scene.pick(scene.pointerX, scene.pointerY)` to shoot a ray straight down from the mouse to the 3D table felt. Feed that exact point back into your existing Aim Assist math.

---

### Phase 6: Multiplayer Integration (Colyseus + Node.js)
*Status: PENDING*
*Now that the 3D client looks good and runs the math locally, connect it to the authoritative server so players can compete without cheating.*

*   **Step 1: Matchmaking & Room State:** 
    *   Set up a Colyseus Room (e.g., `PoolRoom`). 
    *   Define the shared `Schema` state (Player 1 ID, Player 2 ID, Current Turn, Solids/Stripes assignment from Phase 3).
*   **Step 2: Real-Time Aim Synchronization (The "Ghost Cue"):** 
    *   When Player 1 is aiming, the client sends a lightweight WebSocket packet 10 times a second: `{ cueAngle: 45.2, cueDistance: 1.5 }`. 
    *   The server relays this to Player 2. 
    *   Player 2's client visually rotates a 3D cue stick in real-time so they can watch Player 1 line up their shot.
*   **Step 3: Authoritative Shot Execution (The Core Loop):**
    1.  Player 1 locks in power and fires.
    2.  Client sends a single packet: `{ angle, power, englishX, englishY }`.
    3.  **Crucial Step:** The Node.js server takes those parameters, runs your `/common` Phase 2 physics engine, and calculates the *entire shot* instantly in the background.
    4.  The server updates the Phase 3 Rule Engine (Did they scratch? Did they hit the 8-ball?).
    5.  The server sends the **Snapshot Array** back to BOTH clients.
*   **Step 4: Client Playback:** Both Babylon.js clients receive the Snapshot Array and simply interpolate the 3D balls from frame to frame. Because both clients receive the exact same array from the server, perfect synchronization is guaranteed. No desyncs.

---

### Phase 7: The Replay System & Cinematic Cameras
*Status: PENDING*
*Leverage the fact that you are now using a 3D engine to make replays look incredible.*

*   **Step 1: Match History Compression:** Since a shot is just a JSON array of `X,Z` coordinates and Quaternions, you can compress a full 10-minute game into a tiny JSON file. Save this to your PostgreSQL database (or AWS S3).
*   **Step 2: The Cinematic Replay Camera:** 
    *   In live gameplay, the camera is locked Top-Down (Orthographic). 
    *   For replays, allow the user to switch to a **Perspective Camera**.
    *   Code a camera script that attaches to the cue ball and follows it close to the felt, or smoothly tracks the 8-ball as it rolls toward the pocket.
*   **Step 3: Scrubbing UI:** Build a timeline slider in your UI. Because your snapshots are strictly indexed by time (e.g., `array[0]` to `array[500]`), sliding the UI bar back and forth simply updates the 3D mesh positions to match that index. You get instant fast-forward/rewind for free.

---

### Phase 8: High-End Polish (Lighting, Audio, & PBR)
*Status: PENDING*
*Take the game from "functional prototype" to "commercial product ready to be monetized."*

*   **Step 1: PBR (Physically Based Rendering) Materials:** Ensure your 3D pool balls have a high `metallic` and low `roughness` value. Add an HDRI environment map to Babylon.js so the glossy balls reflect a realistic (but invisible) room around them.
*   **Step 2: Dynamic Shadows:** Place a 3D `PointLight` exactly in the center of the ceiling above the table. Ensure shadow maps are enabled so balls cast realistic soft shadows onto the felt and against the cushion bevels.
*   **Step 3: Timestamped Spatial Audio:** 
    *   In your Phase 2 collision engine, whenever two balls intersect, record that timestamp and the *velocity* of the impact into a separate `collisions: