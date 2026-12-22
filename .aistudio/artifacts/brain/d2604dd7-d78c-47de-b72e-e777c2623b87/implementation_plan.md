# Precision Visual Selection & Rendering Pipeline Plan

Upgrade **FrameScript Studio** so every line of a script is matched to the most accurate visual type—real verified photography for people and concrete places, bold stat cards and motion graphics for numbers and concepts, and expressive animated stickmen with props for abstract or unmatched lines—with strict relevance filtering, zero repeated photos across the entire video, and guaranteed visual playback into the final rendered MP4.

---

## User Review & Critical Decisions

This plan directly implements the three visual-direction choices confirmed during scoping:

1. **Strict Visual Priority**: Real, verified editorial photographs are prioritized for specific people, landmarks, and physical places/objects; animated stat cards and motion graphics are prioritized for statistics, timelines, comparisons, and conceptual beats.
2. **Stickman Fallback for Abstract or Unmatched Lines**: Whenever a script line is abstract (an emotion, lesson, metaphor, or transitional thought) or lacks an exact high-confidence photo match, the selector automatically assigns an **animated stickman acting out the line with contextual props** rather than falling back to generic stock-style backdrops or vague photos.
3. **Strict Filtering & Zero Photo Repetition**: Off-topic, low-resolution, aspect-mismatched, or watermarked images are rejected outright, and no photo URL is ever repeated across scenes—even on long multi-chapter scripts.

---

## 1. Overview & Core Concept

Currently, visual selection breaks down in three places: candidates are queried with single broad keywords without checking scene context against image descriptions; duplicate URLs slip across scenes and chapters; and unmatched scenes silently drop into generic motion backdrops instead of purposeful stickman acting. In addition, final video export can occasionally render frames before asynchronous image loading completes.

The upgraded **Precision Visual Selector** treats visual matching as a four-stage director's pipeline:

1. **Scene Intent & Cue Classification**: Aligns each spoken scene with nearby screenplay stage directions and classifies its true visual target (`person`, `place-or-object`, `concept-or-data`, or `abstract`).
2. **Multi-Candidate Retrieval & Context Verification**: Queries verified media pools with multiple targeted entity angles (full name + role/city for people; landmark/subject + setting for B-roll), enforces strict resolution, watermark, and aspect-ratio compatibility (`16:9` vs `9:16`), and reranks top candidates semantically against the actual narration line and image metadata so off-topic hits are disqualified.
3. **Global Zero-Duplicate Assignment & Stickman Fallback**: Allocates each approved photo from a global project-wide used-URL ledger passed across every chapter wave. If a scene is abstract or fails the strict relevance threshold, it converts cleanly into an **animated stickman scene with tailored action, prop, speech bubble, and mood** matching the line's verbs and theme.
4. **Guaranteed Render Handoff**: Before live canvas export or FFmpeg MP4 encoding begins, a pre-export visual readiness check awaits and verifies all selected scene photos (and narrator avatar), swapping cleanly only if a remote asset fails to decode—ensuring 100% consistency between the storyboard editor, preview player, and final exported MP4.

---

## 2. User Experience & Visual Design

The interface stays rooted in **FrameScript Studio's** dark editorial production console so creators can audit why each visual was chosen without leaving the workspace:

- **Color & Surface Discipline**: Dark slate studio canvas (`#0E1013`), elevated bordered inspector panels (`#14171C` with crisp `1px` `rgba(255,255,255,0.08)` hairlines—single elevation, no nested drop-shadow cards), high-contrast typography (`#F1F3F5` / `#8B93A1`), and focused warm studio accents (`#E85D2A` flame orange for active scene selection and `#F59E0B` amber for visual highlights).
- **Typography & Tabular Precision**: `Bricolage Grotesque` for crisp studio headings, `Plus Jakarta Sans` at compact `12px–14px` sizes for scene narration and inspector controls, and `JetBrains Mono` with `tabular-nums` for scene timestamps, image pixel dimensions, and aspect-ratio readouts.
- **Visual Selection Transparency in Scene Inspector & Timeline**:
  - **Selection Rationale Line**: Directly beneath the visual mode selector in the Scene Inspector, a clean one-line editorial summary explains why the scene received its visual (e.g., *"Matched verified portrait for 'Virat Kohli' · 1600×1200"* or *"Abstract insight line · Animated Stickman acting 'explaining' with lightbulb prop"*), using plain typography and hairline separators (zero pill badges or noisy status clutter).
  - **One-Click Re-Match & Candidate Strip**: Creators can trigger **"Re-Match Visual"** for an individual scene, view clean dimensions (`1600×900`) and relevance indicators on alternate verified candidates, or switch any scene manually to Stickman, Stat Card, Motion Story, or an uploaded custom image—with global duplicate protection warning if a chosen photo is already active elsewhere.
  - **Timeline Visual Clarity**: Each storyboard card in the bottom strip shows its exact assigned visual (sharp photo thumbnail, stat callout preview, or stickman action glyph) with graceful instant thumbnail failover so what you preview on the timeline is identically what renders into the MP4.
- **Live Activity Visibility**: Existing timestamped entries in the Diagnostics Log Drawer cleanly record candidate filtering decisions (e.g., how many photos matched, how many off-topic candidates were rejected, and where stickman acting fallback was chosen) without cluttering the main canvas.

---

## 3. Key Product Decisions & Trade-Offs

| Decision | Choice Made | Why & Trade-Off |
| :--- | :--- | :--- |
| **Semantic Candidate Verification** | Two-tier verification: deterministic metadata/aspect/resolution scoring + lightweight text-model reranking of returned candidate titles/descriptions against the scene line (no paid image API required). | **Why**: Text matching alone misses homonyms (e.g., "Jaguar" animal vs car, or wrong historical event). Checking candidate descriptions against the line catches off-topic photos immediately using the existing fast text model. Adds <1s per chapter while avoiding paid vision costs. |
| **Strict Threshold Over Forced Photos** | Reject candidates scoring below a strict confidence floor rather than picking the "least bad" photo. | **Why**: One off-topic photo ruins viewer trust faster than an animated stickman. Lowering photo density slightly on abstract lines makes every photo that *does* appear feel intentional and authentic. |
| **Cross-Chapter Zero-Duplicate Ledger** | Track normalized photo URLs and Wikipedia image keys across *all* scenes and multi-chapter requests in a single script generation run. | **Why**: Long 5–15 minute videos split into multiple chapter requests previously reset uniqueness per chapter and per query pool. Passing the used-URL set across chapters guarantees zero repeats from scene 1 to scene 50+. |
| **Abstract Fallback -> Expressive Stickman** | Route abstract narration and unmatched photo slots directly to `stickman` choreography with domain-matched props (`lightbulb`, `chart`, `rocket`, `money`, `trophy`, `megaphone`, `laptop`, `heart`, `question`) and actions (`duel`, `presenting`, `working`, `celebrating`, `shocked`, `running`, `thinking`). | **Why**: Matches creator preference directly and utilizes the studio's existing 10-action, 10-prop character engine with crisp canvas themes (`cinema-noir`, `paper-sketch`, `blueprint`, `editorial-warm`, `chalkboard`). |
| **Pre-Export Image Readiness Gate** | Preload and verify every active scene photo (plus collage frames and narrator avatar) with deterministic timeout + candidate failover before the first video frame is encoded. | **Why**: Guarantees selected visuals are actually baked into the final MP4 rather than silently dropping to an empty backdrop if a thumbnail hadn't finished caching yet. Adds 1–3 seconds before export starts in exchange for zero blank-photo exports. |

---

## 4. Technical Architecture & Data Strategy

### End-to-End Visual Selection & Export Flow

```
┌───────────────────────────────────────────────────────────────────────────┐
│ 1. Script & Screenplay Ingestion                                          │
│    • Parse spoken narration vs stage directions ([EXT.], (beat), visual)  │
│    • Align nearby stage cues to each spoken chapter segment               │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 2. Scene Visual Planning & Intent Routing                                 │
│    • Classify each scene: person | place-or-object | concept-data | abstr │
│    • Generate targeted entity queries + rich Stickman acting & prop plan  │
│    • Map Visual Style Preset (Documentary, Stickman, Anime, Noir, Custom) │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 3. Strict Media Retrieval, Filtering & Reranking                          │
│    • Multi-angle Wikipedia + Wikimedia Commons lookup (portrait & B-roll) │
│    • Reject tabloid/watermarked sources, tiny images & bad aspect ratios  │
│    • Semantic relevance check: score candidate metadata vs scene context  │
│    • Exclude any URL or canonical asset already in Global Used-Photo Set  │
└───────────────┬───────────────────────────────────────────┬───────────────┘
                │ Verified match passes threshold           │ Abstract or no match
                ▼                                           ▼
┌───────────────────────────────────────┐   ┌───────────────────────────────┐
│ 4A. Assign Real Photo / Concept Card  │   │ 4B. Assign Expressive Stickman│
│  • Person -> Celebrity / Split frame  │   │  • Scene-matched action, prop,│
│  • Place/Object -> Cinematic frame    │   │    speech bubble, second char │
│  • Numbers/Stats -> Stat Card / Curve │   │    & coordinated bgTheme      │
│  • Record URL in Global Used Set      │   │  • Attach visualReason log    │
└───────────────┬───────────────────────┘   └───────────────┬───────────────┘
                └───────────────────────┬───────────────────┘
                                        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 5. Storyboard Review & Pre-Export Visual Lock                             │
│    • Creator inspects visualReason, swaps candidates or edits Stickman    │
│    • Export button awaits full image preload + decode verification        │
│    • Canvas preview & FFmpeg MP4 render exact verified visual state       │
└───────────────────────────────────────────────────────────────────────────┘
```

### Detailed Pipeline Mechanics

1. **Context-Aligned Screenplay Cues & Visual Classification**
   - Upgrade script parsing metadata so each visual stage cue stays linked to its nearest narration paragraph rather than being flattened into a global slice.
   - Extend scene classification to four explicit intents:
     - `person`: Named individuals -> prioritizes crisp editorial portraits (`celebrity` / `split`).
     - `place-or-object`: Cities, buildings, hardware, teams, events, historical artifacts -> prioritizes orientation-compatible documentary photos (`cinematic`).
     - `concept-or-data`: Statistics, financial metrics, timelines, comparisons -> prioritizes `stat-card` or data-driven `motion-story` (`growth-curve`, `versus-clash`, `timeline-reel`).
     - `abstract`: Philosophical lessons, emotions, hooks, or metaphors without a physical photographic referent -> directly selects `stickman` acting out the line with expressive props and speech bubbles.

2. **Aspect-Aware Filtering & Semantic Candidate Verification**
   - Pass target video `aspectRatio` (`16:9`, `9:16`, `1:1`) into the photo scoring function so extreme orientation mismatches (e.g., ultra-narrow vertical images for `16:9` wide cinematic B-roll or ultra-wide banners for `9:16` full-screen portraits) are penalized or rejected cleanly.
   - Tighten minimum resolution gates (`>= 720px` wide for cinematic B-roll, clean face framing for portraits) and expand bad-file filtering (diagrams/charts accidentally tagged as photos, event banners, promotional posters with heavy text clutter when documentary photography is expected).
   - Add a fast **batch candidate reranker**: when a scene receives candidate photos from Wikimedia/Wikipedia, send the compact list (`scene narration + candidate title + description + categories`) to the fast text model in one grouped request per chapter to pick the **single most accurate photo index** or return `NONE` if all candidates are off-topic. When `NONE` is returned, the scene deterministically falls back to animated Stickman acting.

3. **Global Cross-Chapter Deduplication & Re-Match Endpoint**
   - Accept an `excludePhotoUrls` array on the storyboard generation endpoint and return the updated set of chosen canonical image keys per chapter so chapter 2, 3, and beyond never reuse an image chosen in chapter 1.
   - Normalize Wikimedia thumbnail URLs down to their underlying file slug so different thumbnail widths of the exact same photo are still caught as duplicates.
   - Add a dedicated single-scene **"Re-Match Visual"** action in the Scene Inspector that runs the upgraded precision selector for that single line while excluding all photos currently used by other scenes in the project.

4. **Stickman Action & Prop Choreography Enrichment**
   - Enhance the Stickman prompt instructions and deterministic keyword mapper so fallback stickman scenes never look generic:
     - Conflict/competition lines -> `duel` with `secondCharacter: true`, `determined` mood.
     - Growth/finance/revenue -> `presenting` or `explaining` with `chart` or `money` prop.
     - Breakthroughs/ideas/hooks -> `pointing` or `shocked` with `lightbulb` or `rocket` prop and short punchy `speechBubble`.
     - Teamwork/coding/building -> `working` with `laptop` prop.
     - Victory/awards -> `celebrating` with `trophy` prop.
   - Ensure the chosen `bgTheme` respects the creator's selected Visual Style Preset (e.g., `paper-sketch` for Stickman Explainer, `cinema-noir` for Documentary/Noir, `blueprint` for Tech/Architecture).

5. **Deterministic Visual Readiness Before Preview Playback & FFmpeg MP4 Export**
   - Extract a shared media-readiness helper that preloads every active `selectedPhotoUrl` (and multi-photo `motion-story` candidates + narrator avatar) concurrently with clear per-asset timeouts.
   - If any photo fails network loading or decodes with `0x0` dimensions right before export, auto-swap to the scene's next unused verified candidate (and load it), or cleanly switch to the scene's choreographed Stickman so **no exported MP4 frame ever renders an empty placeholder where an active visual was expected**.
   - Store concise `visualReason` and `visualMatchScore` metadata on each scene for transparent inspection and clean diagnostics logging—without adding any fake UI scoreboards or clutter.
