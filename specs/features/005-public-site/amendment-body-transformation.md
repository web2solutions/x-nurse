# Spec 005 amendment: The body as the peptide timeline

- **Status:** Approved for implementation by the owner on 2026-12-31; character acceptance is provisional
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-29
- **Last updated:** 2026-12-31
- **Related:** [005 public website](spec.md), especially FR-029 and AC-029.10–11; [decision 0051](../../decisions/0051-anatomical-atlas.md); XNU-552

The approved baseline remains in force. The owner's subsequent instructions authorize
the behavior below for implementation. Appearance acceptance remains provisional. On
2026-12-31 the owner explicitly authorized a pull request to `dev` and required historical
artifacts to remain local on this Mac, with absolute paths recorded in Linear.
The owner clarified that all generated artifacts, including active runtime resources,
remain local. The authorized PR therefore contains sources and references and stays in
draft; fresh-checkout hero verification and delivery require those unavailable resources.
The V39 local integration and viewport slice are implemented. Per-compound timelines and
transformation channels are in implementation; their acceptance requires the evidence below.

## 1. Problem

The peptide opening presents a small, static-looking person and separates the body from
the published timeline. The owner wants the human to be the main subject and to undergo
the transformations described for each peptide as its timeline advances. A change of
lighting or a highlighted organ alone does not satisfy a published change in body form.

The current person also reads as a wax mannequin. Its replacement needs a convincing
face, skin, eyes, hair, hands and pose at the actual hero size.

## 2. Goals

- Make one recognizable person the continuous subject of the peptide opening.
- Give that person a continuous, anatomically convincing sequence of bodybuilding poses,
  including the movement into, between and out of each pose.
- Connect the selected peptide, its published effects, its time spans and the changing body.
- Give a visible physical effect a corresponding physical change when its published record
  supports that kind of change.
- Keep functional effects, physical changes, uncertainty and missing evidence distinguishable.
- Use the owner's cinematic appearance direction and a front double-biceps pose as the
  character reference, while keeping the person readable from head to feet.
- Depict aging, skin appearance, hair, scars, inflammatory processes, fat and lean tissue
  through distinct reviewed effects, with coherent head, trunk and limbs.
- Cover every published item in the peptide catalog, retaining the distinction between
  individual compounds, blends and ancillary items.
- Keep research and publication administration internal. The opening communicates the
  selected benefit and its visual evolution in concise language.

## 3. Non-goals

- Predicting the visitor's appearance, health, weight or response.
- Selecting a personal dose, regimen or treatment.
- Treating every peptide as a muscle-building or fat-loss compound.
- Turning an effect score, product category, name or half-life into a clinical response curve.
- Presenting a generated concept image as the interactive human or as completed product work.
- Adding a character-sculpting tool to the product.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Reads a published peptide record | Understand what changes, where, when and on what published basis |
| Operator | Maintains published catalog content | Review the connection between each visual change and its source |
| Owner | Approves this direction | Review the character, pose, temporal behavior and evidence rules together |

## 5. User scenarios

### Scenario 1: Follow a physical transformation

1. The visitor selects a peptide with a published physical effect and time spans.
2. The same person remains visible beside the selected peptide and its timeline.
3. The visitor advances, pauses or moves backward through the published spans.
4. The supported body feature changes with the selected span, and the associated sentence
   and source remain available.
5. Moving backward restores the earlier transformation state of the same person while
   preserving the selected pose or ongoing pose sequence and view.

### Scenario 2: Read a functional effect

1. The visitor selects an effect such as a published change in appetite or glycemic control.
2. The scene brings the supported system into view, in its place within the same person.
3. The effect is explained without inventing an enlarged, reduced, repaired or otherwise
   physically changed organ when the record describes no such change.

### Scenario 3: Change peptide

1. The visitor moves to another peptide.
2. The old peptide's transformations and timeline leave the scene together.
3. The new record supplies the new changes and spans. Missing information is named.

### Scenario 4: Follow a supported hair-related transformation

1. The visitor selects a peptide whose reviewed published record supports a hair-related
   visual association.
2. The same character begins with partial scalp coverage and advances toward the reviewed
   illustrative restored state, changing coverage, density and hairline rather than merely
   changing the hair color.
3. Moving backward restores the earlier hair state without changing the face, pose or body.
4. A laboratory observation is identified in its original context and is not presented as
   a clinical restoration result or as a human treatment duration.

### Scenario 5: Watch and control a posing sequence

1. The same human moves from a relaxed presentation into front double-biceps, side chest,
   rear double-biceps and a classic three-quarter pose, then returns to a relaxed state.
2. Preparation, hand closure, weight transfer and the turn of the body are visible. A camera
   orbit alone does not count as a change of pose.
3. The visitor pauses, chooses a pose or resumes the sequence without a jump to a rest pose.
4. A selected hair, age, skin, scar or body-composition state persists through the movement.

### Scenario 6: Compare aging and a selected skin effect

1. An illustrative adult-to-aged reference changes the same person's facial lines,
   skin laxity, neck, hands and other exposed skin coherently.
2. Selecting a reviewed skin-related peptide changes only its supported appearance features
   and locations. The age reference and the peptide response remain distinct states.
3. The visitor can inspect the face, hairline, neck, hands and trunk before and after the
   selected station, with the same lighting, person and view.

### Scenario 7: Read a catalog-specific benefit

1. The visitor selects an individual compound or published blend from the real catalog.
2. The person depicts its reviewed physical effects or brings its functional system into view.
3. The opening presents the benefit and relevant time in plain language. Research grades,
   approval-country registers, reviewer identities and publication workflow stay internal.
4. Published study information remains available through the existing reading experience
   when requested; the hero does not become an administrative review screen.

## 6. Functional requirements

The owner's request for a transforming body, a cinematic appearance and a front
double-biceps pose is confirmed in this conversation. The subsequent instruction to
integrate the provisionally accepted human authorizes implementation; unimplemented
effects do not count as accepted or delivered behavior.

Sections 6–10 are approved for implementation by the owner's explicit request to integrate the provisionally accepted human and drive its transitions from each peptide and chronology. The later owner instruction authorizes a pull request to `dev`; it does not accept unfinished character or catalog work.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-038 | The peptide opening keeps the human and the selected peptide's timeline visible together. Advancing, pausing, selecting a span and moving backward update the human and the full published sentence as one state. | Must |
| FR-039 | A published physical transformation changes the corresponding body feature. The proposed feature families are body volume, muscle form, skin surface, hair and a localized physical change. A functional effect uses its supported system and an explanatory state instead of inventing a change in body shape. | Must |
| FR-040 | Each visual transformation has an internally reviewable association naming the exact compound or blend, published effect, affected feature, source, population or experimental model, formulation and route, relevant time span and qualitative or quantitative status. An operator can review and withhold that association. The opening presents the selected effect and relevant time, with study information available through the reading experience. Runtime code does not invent associations from a product name, family or category. | Must |
| FR-041 | The replacement character follows the owner's appearance reference: a mature, athletic, dark-haired man with a convincing face, natural asymmetry, readable eyes, individual-looking hair, skin detail and restrained shine. His default pose is a front double-biceps pose. The figure remains the dominant subject, with head, hands, elbows and feet visible. | Must |
| FR-042 | A transformation preserves the person's identity, height, selected pose or ongoing pose sequence, intended body orientation and spatial relationship to the internal anatomy. Selecting an internal effect reveals its system within that person through a deliberate transition. Body changes do not replace the person with a differently sized blue figure. | Must |
| FR-043 | Only published numbers establish the time axis. A span without a published number remains an ordered station, without an invented duration. Independent effects keep independent timings. A gap between measured outcomes is not presented as a measured response curve. | Must |
| FR-044 | The default depiction is a clearly identified qualitative illustration. The scene shows no invented kilograms, centimeters, percentages, physiological thresholds or personal endpoint. A population result retains its source, population, observation time and uncertainty; it is not converted into a visitor-specific body or an unsupported regional change. Effect scores do not control physical magnitude. | Must |
| FR-045 | Switching peptide clears transformations that belong to the prior peptide. A peptide with no supported physical change keeps its body form; a peptide with no published timing says that timing is unavailable. Neither case receives a generic muscle-building or fat-loss animation. | Must |
| FR-046 | The visitor can read all published effects and spans and operate the time controls with a keyboard or touch. Reduced-motion mode changes between selected states without automatic movement. Rotation leaves the selected time and effect intact. Separate phone and desktop compositions preserve the same meaning and data. | Must |
| FR-047 | A reviewed hair-related association can depict the same person moving from partial scalp coverage toward an illustrative restored hair state. Coverage, density and the hairline change continuously or through selected accessible states. The face, reviewed restored hairstyle, selected pose or ongoing pose sequence and body remain consistent. Laboratory or ex vivo findings do not establish a clinical restoration outcome, a human response magnitude or a treatment timeline. | Must |
| FR-048 | Reviewed body-weight and adiposity associations can change overall body volume and regional fat distribution independently on the same person, preserving height, identity and pose. The owner requested the character's adiposity preview to span a very lean 5% reference through a visibly obese body form; the standalone study uses 40% as its upper illustrative reference, without defining a diagnostic threshold. Preview values are clearly identified as illustrative character references; an unvalidated appearance is not presented as a measured body-fat percentage, a diagnosis, a personal prediction or a published peptide outcome. | Must |
| FR-049 | An approved athletic association may depict restrained superficial vascularity on the same arms, forearms and hands. The depiction follows the selected illustrative state continuously and reversibly, stays attached to the skin, and does not imply a measured vascular response or a clinical outcome. | Must |
| FR-058 | The person performs a continuous bodybuilding sequence containing relaxed presentation, front double-biceps, side chest, rear double-biceps and a classic three-quarter pose, with visible preparation, body turns, weight transfer and recovery. The visitor can select a pose and pause or resume the sequence. Breathing, blinks, gaze, hand closure and restrained hair response support a living appearance. Pose motion and effect-timeline motion have independent controls and clocks. | Must |
| FR-059 | An independent qualitative adult-to-aged reference changes facial lines, skin laxity, pigmentation and exposed skin on the same head, neck, trunk, arms and hands coherently. A peptide's reviewed local skin effect can change its associated features without resetting the age reference, replacing the identity or implying whole-body age reversal. Hair coverage, hair pigmentation and aging remain distinct features. | Must |
| FR-060 | Reviewed associations support distinct localized depictions for skin appearance, scars or repair, inflammatory processes, fat distribution and lean tissue. A visible surface outcome changes the relevant surface or volume; a cellular, biochemical or internal outcome uses the corresponding explanatory view. Scar relief, width, pigment and surrounding skin are separate features. The depiction does not equate acute wound closure with removal of a mature scar, a secretion response with muscle hypertrophy, or total weight loss with uniform local lipolysis. | Must |
| FR-061 | Every currently published item in the peptide catalog has an internal disposition for this experience: reviewed physical association, reviewed functional association, no body transformation applicable, or content awaiting review. Coverage is reconciled against the real published catalog rather than a hardcoded subset. Distinct compounds, salts, analogues and blends keep distinct associations. Diluents and ancillary items do not inherit a drug effect merely because they are listed in the peptide section. | Must |
| FR-062 | Concurrent reviewed effects on the same person compose without seams or contradictory anatomy. Pose, age, hair, skin, scar state, fat and lean tissue preserve one person's head, trunk and limbs. A combination effect belongs to the exact published blend or combination evidence; the system does not add efficacy scores, multiply catalog estimates or infer pharmacological synergy from anatomical coherence. | Must |
| FR-063 | All retained physical outcomes keep their own supported location, formulation, population, timing and range. Internal scientific and regulatory review records distinguish the exact indication and jurisdiction. An association with a controlled human or approved-indication basis is represented positively and specifically; a finding from a different route, analogue or population does not silently become that outcome. Research review and legal review are separate internal records. | Must |
| FR-056 | The hero gives visual priority to the human, the selected benefit and its evolution. Internal evidence classifications, approval-country registers, reviewer identities, task IDs, publication states and technical asset metrics are not displayed as marketing content. Necessary context is concise, specific to the effect and available at the relevant reading point. No generic administrative dashboard or blanket uncertainty banner replaces the benefit presentation. | Must |

### Acceptance criteria

- **AC-038.1** — Given a peptide with published timed effects, when a visitor selects a
  span, then the body, selected span, full effect sentence and source agree.
- **AC-038.2** — Given a paused scene, when a visitor advances and then returns to an
  earlier span, then the earlier body state returns without changing the person's identity.
- **AC-039.1** — Given an approved association for a physical effect, when its associated
  span is selected, then the corresponding body feature visibly changes; a marker alone
  does not satisfy that physical transformation.
- **AC-039.2** — Given a functional effect without a published physical organ change,
  when its span is selected, then the scene explains that effect without deforming the organ.
- **AC-040.1** — Given an association that is withheld or lacks its source, when the
  peptide is read publicly, then that association contributes no transformation.
- **AC-041.1** — Given the desktop or phone opening, when the default character loads,
  then the face, skin, hair and double-biceps pose can be read, and the head, hands, elbows
  and feet remain in view.
- **AC-041.2** — Given the character and every proposed transition endpoint, when its face,
  scalp, hands, palms, fingers, wrists and forearms are inspected from the front, side and
  reverse views, then no visible gap, penetrating finger, fused digit, mismatched skin seam
  or rigid hair block is accepted. A failed inspection blocks character acceptance and is
  corrected before the candidate replaces the reviewed preview.
- **AC-042.1** — Given an external view, when the visitor selects an internal effect and
  returns, then the same person and spatial frame persist through the transition.
- **AC-043.1** — Given a numbered span and an untimed span, when the visitor explores
  them, then only the numbered span has a duration on the axis.
- **AC-043.2** — Given two reported outcomes at different observation times, when the
  visitor explores the interval, then no intermediate value is described as measured.
- **AC-044.1** — Given a qualitative depiction, when its shape changes, then the interface
  identifies it as illustrative and supplies no invented body measurements or personal promise.
- **AC-044.2** — Given an effect score without a quantitative physical outcome, when its
  scene is shown, then the score is not converted into an amount of body transformation.
- **AC-045.1** — Given a transforming peptide, when the visitor selects a peptide without
  that effect, then the prior transformation and its timing leave the scene together.
- **AC-046.1** — Given reduced motion and keyboard input, when a span is selected,
  then the same information and body state are available without automatic playback.
- **AC-047.1** — Given a reviewed hair-related association, when the visitor advances
  and reverses its supported stations, then scalp coverage, density and the hairline visibly
  change on the same person and return to the original partial-coverage state.
- **AC-047.2** — Given an ex vivo follicle observation without a published clinical
  restoration endpoint, when the association is reviewed or shown, then the laboratory
  context is retained and no clinical restoration duration or personal outcome is invented.
- **AC-047.3** — Given an intermediate hair state and a rotated view, when the depiction
  advances or reverses, then the hair stays attached to the scalp, preserves a plausible
  hairline and shows a gradual change in density and length without floating cutout patches.
- **AC-048.1** — Given independently selected body-volume and adiposity states, when
  either changes, then its corresponding body feature changes while the same height,
  character identity, selected pose and separate feature state remain stable.
- **AC-048.2** — Given the standalone character's requested 5%-through-high-adiposity
  visual range, when a preview reference is shown, then its illustrative status is visible
  and no appearance is claimed as a measured clinical value or a peptide-specific outcome.
- **AC-048.3** — Given an ongoing body or hair transition, when the visitor changes its
  control, pauses, resumes or reverses it, then motion continues from the visible state
  without resetting to an endpoint. Changing the view preserves that feature state and
  the same person's spatial continuity.
- **AC-048.4** — Given the illustrative lean and high-adiposity references, when front,
  profile and rear views are compared, then adiposity changes the abdomen, flanks, chest,
  back, hips, thighs, upper arms, neck and lower face plausibly. Increasing adiposity does
  not merely enlarge the existing muscle relief or replace skin detail with a flat color.
- **AC-049.1** — Given an approved athletic association, when its illustrative state advances
  and reverses, then superficial vascularity changes gradually on the same skin surface
  without detached tubes, glowing lines or an invented clinical magnitude.
- **AC-058.1** — Given the posing sequence, when it runs through all five required poses,
  then the shoulders, arms, hands, pelvis and feet actually move between them and the
  body turns, without camera motion substituting for pose motion.
- **AC-058.2** — Given a pose change in progress, when the visitor pauses, retargets or resumes,
  then movement continues from the visible state without a rest-pose flash, a joint snap,
  penetrating fingers, a slipping planted foot or a head/body separation.
- **AC-058.3** — Given any selected hair or composition state, when the pose changes,
  then that state and the selected peptide station persist. Pausing the effect timeline
  does not silently stop or restart the independent pose sequence, and vice versa.
- **AC-058.4** — Given reduced motion, when the scene opens or a pose is selected,
  then no automatic posing sequence starts and the same selected pose and effect information
  are available through keyboard and touch controls.
- **AC-059.1** — Given the adult and aged references and intermediate stations, when face,
  neck, hands, forearms and trunk are inspected under the same lighting, then aging is
  spatially coherent and no isolated head-age change or mismatched skin boundary is accepted.
- **AC-059.2** — Given a reviewed local skin association, when its station changes,
  then only the associated appearance features change; age, identity, hair pigmentation,
  independent composition and pose state do not reset or acquire unrelated changes.
- **AC-060.1** — Given a reviewed scar or repair association, when its stations are selected,
  then the same located scar or tissue region changes in the supported features and remains
  attached during poses and body changes, without a guaranteed erasure or a different scar.
- **AC-060.2** — Given a functional inflammatory or endocrine finding without a measured
  exterior change, when it is selected, then the corresponding tissue or system is explained
  and no unrelated full-body red-to-clear, fat-loss or muscle-gain result is manufactured.
- **AC-060.3** — Given reviewed adiposity or lean-tissue associations, when their stations
  change, then fat and lean changes remain distinct and preserve the associated anatomical
  distribution rather than assigning the same muscle enlargement to every compound.
- **AC-061.1** — Given the published catalog at acceptance time, when coverage is reconciled,
  then every published item has exactly one internal disposition and every active visual
  association has its source and review record. No item is silently omitted from the audit.
- **AC-061.2** — Given an ancillary item or an item awaiting content review, when it is
  selected, then it retains the catalog reading and the same neutral person without
  inheriting the previous compound's effect or displaying an internal workflow message.
- **AC-061.3** — Given a claim that the complete catalog experience is delivered, when the
  initial inventory is reconciled, then every item has a completed association or ancillary
  review. Pending research does not count as completed catalog coverage; later additions
  remain neutral until their own review is completed.
- **AC-062.1** — Given the documented critical combinations of pose, age, hair, scar,
  weight and BF, when endpoints and intermediate frames are inspected, then head, neck,
  trunk, wrists and limbs remain continuous, with consistent skin response and attached hair.
- **AC-062.2** — Given a catalog blend without a reviewed combination outcome, when it
  is selected, then no summed or multiplied efficacy is produced from component scores.
- **AC-063.1** — Given an internally reviewed association, when its source and catalog
  identity are compared, then the compound, route, formulation, population, indication,
  timing and jurisdiction used for any approval claim match the retained record.
- **AC-063.2** — Given a supported clinical or approved-indication effect, when it is
  selected, then the benefit receives its corresponding specific visual treatment rather
  than being replaced by a generic statement that all peptides lack evidence.
- **AC-056.1** — Given the visitor's hero on desktop or phone, when an effect is selected,
  then the visible opening prioritizes the human, benefit and relevant evolution, and
  contains no reviewer identity, review grade, approval-country register, task ID or
  technical asset metric. The internal operator review retains those records.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-011 | The new visual remains usable while resources load or the device has limited rendering capacity. Lower visual quality preserves the selected effect, time, body state and readable text. | Browser acceptance on the chosen device profiles; resource failure and recovery proof |
| NFR-012 | Product delivery proves the complete path through the real screen, API and Postgres. A standalone visual study is design evidence only. | Playwright acceptance in CI against Postgres, with the requirement IDs above |
| NFR-013 | Attribution, licensing, language, public-copy rules and WCAG 2.1 AA continue to apply. | Current baseline checks and browser acceptance |
| NFR-014 | Character acceptance includes recorded visual inspection of endpoints and intermediate states, with parameters, view angles and observed rendering performance. Numerical mesh checks supplement the real browser inspection. | A review record identifies the exact candidate, inspected states, findings and their corrections; unresolved visual failures block acceptance |
| NFR-018 | Posing, hair and effect transitions remain responsive together on the supported desktop and phone profiles. | For the device profiles declared before implementation, a 30-second interaction capture includes orbit, pose changes and effect playback; desktop median is at least 55 fps with a 95th-percentile frame interval of at most 33.3 ms, and phone median is at least 30 fps with a 95th-percentile interval of at most 50 ms. Reduced quality preserves the effect and person |
| NFR-019 | Acceptance records cover the five poses, five hair stations, adult/aged/intermediate references, four BF stations and weight extremes, plus critical interacting states and a full posing cycle. | The visual matrix identifies the exact build, inspected frames and device, and blocks delivery for gaps, clipping, detached hair, skin seams, contact failures or implausible anatomy. A single flattering still or an instantaneous FPS reading is insufficient |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Transformation association | A reviewed connection between a published effect, a body feature, a source and a time span |
| Qualitative body state | An illustrative change of form or surface without a claimed physical measurement |
| Functional state | A way to explain a published function without inventing a structural change |
| Temporal station | A published phase; it has a duration only when the source supplies one |
| Observation point | A reported outcome at a stated time, with its original population and context |
| Pose sequence | The person's ordered preparation, poses, weight transfers, turns and recovery, independent of effect playback |
| Aging reference | A qualitative adult appearance reference, distinct from a peptide's local effect or a biological-age measurement |
| Local tissue state | A located skin, scar, inflammatory, fat or lean-tissue feature that stays attached to the same person |
| Internal catalog disposition | The reviewed physical, functional, ancillary or pending-content treatment of a published item; it is not marketing copy |
| Outcome context | The exact compound or blend, formulation, route, population or model, location, observation time and source of an association |

The initial catalog inventory and research notes are recorded in
[the internal evidence inventory](body-effects-evidence.md). That document is review material,
not runtime marketing data or approval of every association. At the latest local read the
peptide section contained 101 published records, including blends and ancillary items;
acceptance reconciles the then-current live list rather than freezing that count.

## 9. Health data and privacy

- **Data involved:** Public catalog effects, citations, time spans and reviewed visual associations.
- **Who can see it:** Visitors see published content. Operators review associations through the
  existing authenticated catalog boundary.
- **Retention and deletion:** Existing catalog publication, history and deletion rules apply.
- No visitor health inputs, photograph, body measurements or clinical history are requested.
  Playback and rotation do not create a health profile or leave the visitor's current page.

## 10. Edge cases and errors

- Missing magnitude: use a labeled qualitative depiction; do not manufacture a number.
- Missing time: show an untimed station; do not place it on an invented weekly axis.
- Conflicting sources: retain the distinction and source context; withhold a combined outcome.
- Functional-only peptide: preserve body form and explain the supported system.
- Late response after a peptide change: discard it by peptide identity.
- Missing character resource: preserve the published reading and retry action; do not present a
  concept image or a placeholder avatar as the delivered interactive character.
- Reduced rendering capacity: lower visual cost without changing the meaning or selected state.
- Camera reset or rotation: preserve the selected temporal and effect state.
- Pose interruption: preserve current movement and all selected effect states; do not flash
  the rest pose or recenter the person abruptly.
- Aging and peptide response together: retain the aging reference and modify only the
  reviewed local outcome. Do not convert a cosmetic skin result into biological-age reversal.
- A new catalog item without a reviewed association: keep its published reading and neutral
  person, and create an internal coverage finding; do not insert a generic transformation.
- Exact formulation or blend identity unresolved: keep that association internal until
  reconciled, while retaining other already reviewed associations for the item.
- Hair-related evidence confined to a laboratory context: retain that context and withhold
  clinical timing or outcome claims. An asset-inspection slider is qualitative, without a
  treatment schedule or a claim that its visual endpoint was observed in people.

## 11. Implementation and acceptance boundary

Missing evidence never becomes a personal prediction. The owner authorized implementation
after provisionally accepting the V39 character. The five-pose sequence, local product
integration and viewport containment are the current implementation slice. Compound-specific
effect associations, aging, localized tissue effects and complete catalog coverage remain
implementation work until their source review, tests and visual evidence satisfy the criteria
above. No new paid generation is required for this slice. The owner authorized a pull
request to `dev` on 2026-12-31. A merge or deployment is outside this delivery request.

### Traceability collision reconciliation

The unmerged body draft allocated identifiers that another accepted amendment had already
reserved. The accepted home-page identifiers remain unchanged. The following draft-only
aliases are retired explicitly; they must not identify active body requirements:

| Retired body-draft alias | Active body requirement |
| --- | --- |
| ~~FR-050 / AC-050.*~~ | FR-058 / AC-058.*: continuous posing |
| ~~FR-051 / AC-051.*~~ | FR-059 / AC-059.*: coherent aging |
| ~~FR-052 / AC-052.*~~ | FR-060 / AC-060.*: localized tissue effects |
| ~~FR-053 / AC-053.*~~ | FR-061 / AC-061.*: catalog reconciliation |
| ~~FR-054 / AC-054.*~~ | FR-062 / AC-062.*: concurrent effects |
| ~~FR-055 / AC-055.*~~ | FR-063 / AC-063.*: outcome context |
| ~~NFR-015~~ | NFR-018: posing and effect performance |
| ~~NFR-016~~ | NFR-019: crossed visual acceptance |
| ~~T-080~~ | T-093: real published timeline transport |
| ~~T-081~~ | T-094: crossed character visual review |

Historical local evidence keeps its original identifiers; this table resolves those
references. FR-056 and FR-057 keep their existing meaning. No accepted home requirement
is retired or reassigned. The unmerged runtime/timeline decision drafts likewise move
from colliding 0087/0088 to 0090/0091; accepted repository decisions remain unchanged.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-29 | Drafted the owner's evolving direction: the human is central, its transformations follow each peptide and its timeline, its appearance is lifelike and cinematic, and its default pose is front double-biceps. | Codex |
| 2026-12-29 | Added the owner's explicit partial-coverage-to-restored hair direction. The owner approved the restored hairstyle in the standalone study. Added FR-047 and its evidence-context criteria; the complete amendment remains In Review. | Codex |
| 2026-12-29 | The owner rejected the later rendered hair and requested further refinement, superseding its prior approval. Added the requested independent weight and body-fat transitions and a 5%-through-high-adiposity preview range as FR-048. No product behavior is implemented by this design-study amendment. | Codex |
| 2026-12-29 | The owner rejected the coverage transition as unrealistic. Added intermediate-state and rotated-view quality criteria in AC-047.3; standalone study work explores persistent curved strands without defining a clinical response schedule. | Codex |
| 2026-12-29 | The owner requested improvement of every transition. Added AC-048.3 for interruption, pause, reversal and view continuity. The complete product amendment remains In Review; no product behavior has been implemented. | Codex |
| 2026-12-29 | Added the owner's requests for anatomical hands and arms, progressive athletic vascularity and visual inspection before delivery as FR-049, AC-041.2, AC-048.4, AC-049.1 and NFR-014. The standalone candidates remain design evidence and have not passed overall visual acceptance. | Codex |
| 2026-12-29 | Added the owner's continuous bodybuilding poses, coherent aging/skin/scar/inflammatory/fat/lean effects across the whole person, all-catalog coverage and internal research/regulatory/legal records as FR-056 and FR-058–063 and NFR-018–016. The owner explicitly requires the marketing hero to prioritize the benefit and keep irrelevant administrative records internal. The complete amendment remains In Review. | Codex |
