<!-- SEED: established with the user before implementation; re-run /impeccable document once there's code to capture the actual tokens and components. -->
---
name: AVoiceAway
description: A little closer. A living connection between two homes.
colors:
  canvas: "#F8FBFD"
  sky-surface: "#E3F2FC"
  warm-ivory: "#FFF7E8"
  action-blue: "#087CB5"
  accessible-blue-text: "#066A99"
  ink: "#183047"
  ink-soft: "#526879"
  muted-sage: "#8DB9A2"
  coral: "#E99276"
  success-surface: "#E3F2E8"
  emergency-surface: "#FCE8E8"
  emergency-text: "#A62935"
  night-canvas: "#101D2B"
  night-surface: "#203344"
  night-elevated: "#263A4A"
  night-action-blue: "#90CFF2"
  night-ink: "#F5F3EC"
  night-ink-soft: "#BCCDD8"
---

# Design System: AVoiceAway

> **Status: target direction, not implementation.** This file records the founder's intended creative direction (Round 4, "A little closer"). It does **not** claim the app already looks like this and it has **not** passed visual acceptance. The current UI was rated 3/10 by the founder: it is implementation evidence and an anti-reference, never the standard. Do not derive design decisions from the existing screens or from `src/app/design-system.css`. Where the code and this file disagree, this file wins.

## Overview

**Creative North Star: "A little closer"**

A living connection between two homes. Opening the app should feel like opening a window into the home of someone you love. Benchmarks: the editorial warmth and illustration-led composition of ZEMEDY (the founder's visual benchmark, used when the reference is available), the interaction precision of Apple Health, the personality of Headspace, and the motion craftsmanship of a premium interactive product.

Not a hospital management system. Not a generic SaaS dashboard. Not an AI chatbot with blue cards.

Personality: warm rather than clinical; sophisticated rather than decorative; human rather than robotic; calm rather than overwhelming; accessible without looking outdated. Every visual element must serve a real user need.

**Key Characteristics:**
- Illustration-led, editorial composition with generous negative space.
- Light mode is the flagship for new users; existing user theme preferences are preserved.
- One hero object on the elder home: the Three.js voice sphere.
- Motion carries meaning (real state), never decoration.

**Scope.** Elder surfaces are Operate-mode (precision, large targets, calm). The welcome, onboarding and connection illustrations carry the identity. Caregiver surfaces are a premium family-care app, not an admin dashboard.

## Colors

Cool sky and ivory canvas with one confident blue action color, warm coral and sage as human accents, and red reserved strictly for urgency.

### Primary
- **Action Blue** (#087CB5): primary actions, the Talk button, links on large text. Not for body text on tinted surfaces.
- **Accessible Blue Text** (#066A99): blue used as text or small icons on light surfaces.

### Secondary
- **Muted Sage** (#8DB9A2): wellness, calm, completed-but-not-urgent states, illustration foliage.
- **Coral** (#E99276): warmth in illustration, small accents, family moments. Never for urgency.

### Neutral (light)
- **Canvas** (#F8FBFD): page background.
- **Sky Surface** (#E3F2FC): panels, selected rows, quiet regions.
- **Warm Ivory** (#FFF7E8): editorial moments, My Day, welcome compositions.
- **Ink** (#183047): primary text. **Ink Soft** (#526879): secondary text.
- **Success Surface** (#E3F2E8): confirmed / saved.
- **Emergency Surface** (#FCE8E8) with **Emergency Text** (#A62935): genuinely urgent states only.

### Dark mode
- **Night Canvas** (#101D2B), **Night Surface** (#203344), **Night Elevated** (#263A4A).
- **Night Action Blue** (#90CFF2), **Night Ink** (#F5F3EC), **Night Ink Soft** (#BCCDD8).
- Dark companions for success, sage, coral and emergency are **[to be resolved during implementation]** and must each be contrast-validated.

### Named Rules
**The Red Is Urgent Rule.** Red appears only for genuinely urgent actions and states (SOS, active alert, failed delivery). Never for decoration, validation nagging, or brand.

**The Measured Contrast Rule.** Every foreground/background pairing is computed, not assumed. Target WCAG AA or better; the elder surfaces aim higher. Record failures; do not ship them.

## Typography

**Display Font:** a warm humanist face with strong editorial hierarchy. Manrope is a proposed alternative, not a mandatory dependency. **[to be resolved during implementation]**
**Body Font:** Atkinson Hyperlegible Next (existing licensed asset, retained where appropriate), with suitable native-script companions: Noto Sans Telugu and Noto Sans Devanagari (existing assets) or better matches.

**Character:** human and legible first, editorial second. Weight and size, not many typefaces, build hierarchy.

### Hierarchy
- **Elder body**: about 18–20px, comfortable line height.
- **Primary headings**: about 28–36px, editorial hierarchy, balanced wrapping.
- **Caregiver body**: about 15–17px.
- Native-script lines get more line height and no negative letter spacing.
- Avoid excessive bold and tiny secondary labels; enlarged accessibility text must not clip.

### Named Rules
**The Own-Script Rule.** Telugu and Hindi are designed, not fallbacks: size, leading and weight are tuned per script, and language names appear in their own script (తెలుగు, हिन्दी, English).

## Layout

Fluid, mobile-first, illustration-led. Use fluid spacing, responsive illustrations, dynamic viewport units and safe-area insets. Verify at 320, 360, 390, 430, 768, 1024 and 1440px, in landscape, and with two independent browser windows sharing one laptop screen. Minimum primary touch target 48px.

- **No artificial phone frames.** No clipped language choices, overlapping footers, horizontal overflow or unreachable navigation.
- **Safety controls reserve their own layout space.** A fixed emergency footer must never overlap language choices or content.
- **Elder:** Talk home with generous negative space; navigation limited to My Day, Family and More.
- **Caregiver desktop:** refined navigation rail, compact elder identity header, responsive editorial content. **Mobile:** one focused column with accessible navigation.
- **Caregiver hierarchy:** (1) elder identity and connection status, (2) urgent concerns, (3) latest authorized updates, (4) medication and wellness, (5) little moments. Today, Alerts, Medicines, Sharing and Devices each get a distinct composition. No oversized profile cards, repeated content, or cards inside cards.
- **Language selection:** an editorial welcome with a warm illustration and three visible choices. Nothing speaks before a language is chosen.
- **Onboarding:** a short illustrated journey, one meaningful question per step, subtle progress, clear back, voice input and an accessible form fallback. Family sharing is shown as two homes joined by a gentle path.
- **My Day:** an illustrated editorial journal on a clean vertical timeline (morning, afternoon, evening) with meaningful icons, readable times and accurate self-reported labels. Intentional, welcoming empty states. Real recorded data only.

## Elevation & Depth

Soft tonal layering first (sky, ivory, canvas) with restrained shadows for the few elements that truly float. Depth lives in illustration shading and the voice sphere, not in stacked card chrome. Specific shadow values **[to be resolved during implementation]**.

### Named Rules
**The No Glass Rule.** No generic glassmorphism or gradient washes on UI chrome. The "frosted glass and pearl" quality belongs to the voice sphere only.

## Shapes

Organic silhouettes in illustration; calm, consistent radii in UI, chosen by hierarchy rather than habit. Avoid blanket rounding and pill-everything; reserve full pills for the voice controls and chips that earn them. Exact radius scale **[to be resolved during implementation]**.

## Components

Specific component tokens are unresolved until implementation. Invariants:

- **Talk button:** the single prominent action on the elder home, at least 48px (larger in practice), state shown by color and words as well as motion.
- **Voice sphere (Three.js):** softly luminous frosted glass and pearl with restrained blue, cream and lavender internal light. Idle: gentle breathing. Listening: ripples driven by real microphone energy. Processing: restrained movement reflecting real state. Speaking: real audio-reactive motion. Interruption: returns to listening immediately. Confirmation: subtle feedback only after genuine success. Reduced-motion and no-WebGL fallbacks required; pause when the tab is hidden; degrade on low-power devices.
- **Emergency controls:** consistently reachable (Call 112, alert family), never covering other content. Alert card: prominent incoming alert, emergency icon, elder identity, timestamp, reported concern, clear acknowledge action. Pending, accepted, delivered, failed and acknowledged are visually distinct. Acknowledgment never implies help has arrived. Sound and vibration only where supported and permitted.
- **Family connection state:** two homes joined by a dotted path with three honest states (device paired, elder setup pending, sharing consent pending), driven by real backend state; becomes the real dashboard when consent arrives; never bypasses privacy controls. No headings like "Elder (not set up yet)".
- **Icons:** Lucide or Phosphor as one coherent family with consistent stroke, optical alignment and weight; custom spot illustrations for medicine, wellness, meals, activity, family and reminders. Emojis are never the navigation icon system.
- **Illustration family:** original layered SVG (or properly licensed assets) of older Indian women and men and their adult children: recognisable expressions, organic silhouettes, natural gestures, culturally appropriate clothing, warm skin tones, subtle dimensional shading. Scenes: morning tea by a window, taking medicine, watering plants, talking to family, receiving a reassuring update, sharing daily moments. No faceless geometric figures, disconnected circles, stock imagery or mixed styles.

### Motion
Motion communicates meaning. Press about 100ms; common transitions 120–220ms; screen transitions 250–350ms; restrained animated checkmark on confirmation; gentle timeline reveal for a new care record; coordinated illustration transition when family connects; immediate, accessible attention animation for emergency. CSS and SVG for light interactions, GSAP for coordinated sequences, Three.js for the sphere. Respect reduced motion. Never delay voice playback, emergency alerts or user input for animation. Only animate identity or consent confirmation after the application confirms it.

## Do's and Don'ts

### Do:
- **Do** treat this file as the target; label anything unbuilt as unbuilt.
- **Do** show only real, recorded, backend-confirmed information and states.
- **Do** keep Call 112 and Alert family reachable at every width and text size.
- **Do** keep voice playback, SOS and input instant regardless of animation.
- **Do** read PRODUCT.md and this file before any design change.

### Don't:
- **Don't** document or extend the existing UI as the approved standard.
- **Don't** use excessive rounded cards and pills, generic gradients, glassmorphism, decorative sparkles, repeated dashboard components, inconsistent icons, oversized purposeless headings, meaningless motion, or generic AI marketing copy.
- **Don't** use primitive faceless geometric figures or mixed illustration styles.
- **Don't** use artificial phone frames or let fixed footers overlap content.
- **Don't** use red outside genuine urgency, or imply acknowledgment means help has arrived.
- **Don't** bypass consent or privacy controls to improve a screen's look.
- **Don't** make a hospital-system, generic-SaaS or "AI chatbot with blue cards" look.
