# FactoryDeck 3.0 mockups

Reference mockups of the 3.0 redesign ("Stage spectrum"), for the specs of milestone 3.0. They are static design files with synthetic data, not product documentation: `docs/product/` stays the description of the product, and a spec wins over a mockup where they differ.

Each file is the HTML of one board of the design canvas. The markup and the CSS are plain; the `{{ … }}` holes, `sc-for` and `sc-if` are the canvas's own templating, and the `class Component` script only fakes data and interactions, so the files do not render on their own. Read them for colours, sizes, spacing, layout and timings.

## Which file shows what

- **Dark theme**, one page each: `DarkOverview`, `DarkFeatures`, `DarkIssue`, `DarkBugs`, `DarkBug`, `DarkJobs`, `DarkJob`, `DarkRunners`, `DarkSessions`, `DarkSession`, `DarkFrictions`, `DarkStats` (Delivery), `DarkStatsSkills`, `DarkSkill`, `DarkStatsJobs`, `DarkTeam`, `DarkProjects`, `DarkTrackers`, `DarkCli`, `DarkSignIn`. Their sidebar is the 3.0 sidebar, dark.
- **Light theme**: `SpectrumFeatures`, `SpectrumIssue`, `SpectrumJobs`, `SpectrumJob`, `SpectrumStats` show the light palette of the pages. Their dark green sidebar is an earlier variant: the light 3.0 sidebar is the floating card of `SidebarCard`.
- **Motion**: `MotionRules` lists every animation with its duration and curve; `MotionFeatures` shows them on the Features page (first-load skeleton, rows rising in, groups folding, the period switch and its reload veil).
