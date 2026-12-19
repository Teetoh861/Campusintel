// The rest of the owner's update of 13 Dec 2026, part A (agreed 15 Dec 2026). Her files stay hers: banks, theory and guides
// are copied byte for byte by update-13dec-a-sources.cjs, but for GST102's three approved layout fixes (GST102_FIXES).
//   - Six banks gain only her new questions (update-13dec-a-additions.cjs): every question on the site stays exactly as it
//     is, and the questions she repeats from it are listed for her, not added. BUA203 follows LAG-ACS209, its source.
//   - LAG-FIN343: her 13 Dec files replace those of 10 Dec, keeping every id (one explanation, four theory questions, eight
//     guide topics). LAG-BUA111: her new guide, the same ten topics, replaces the live one in place.
//   - LAG-PRM109 on Procurement 100 Level is LAG-BUA111 under another code (owner, 17 Dec): its questions and guide, copied.
//   - ACC-CM303 Management Accounting (her ACC303) is a new course on Accounting 300 Level, First Semester (owner, 15 Dec).
//   - The first theory of BUA201 and BUA205, and GST102's first study guide.
//   - The catalogue changes she asked for (update-13dec-a-catalogue.cjs).
const BATCH = 'update-2026-12-13'
const DAY = '20261218'
const OWNER_FOLDER_NAME = 'CampusIntell Update 13 Dec 2026'

/** The banks she sent again with new questions: for each, the last import on its course, which the additions revise, and the
 *  counts the duplicate rule gives (published before, kept unchanged, added, published after). */
const ADDITIONS = [
  ['ACC-CM201', 'financial-accounting-1', '200L/ACC-CM201 Financial Accounting I', '20261129113200_official_bank_acc_cm201_revision.sql', '100100', 519, 86],
  ['LAG-ACS209', 'business-statistics-1', '200L/LAG-ACS209 Business Statistics I', '20261129114000_official_bank_lag_acs209_revision.sql', '100200', 899, 40],
  ['LAG-BUA221', 'consumer-behaviour', '200L/LAG-BUA221 Consumer Behaviour', '20261130122000_official_bank_lag_bua221_wording_revision.sql', '100400', 119, 23],
  ['BUA201', 'principles-business-administration', '200L/BUA201 Principles of Business Administration I', '20261106100100_official_bank_bua201.sql', '100500', 635, 224],
  ['BUA205', 'leadership-governance', '200L/BUA205 Leadership and Governance', '20261106100200_official_bank_bua205.sql', '100600', 688, 173],
  ['LAG-BUA111', 'principles-marketing', '100L/LAG-BUA111 Principles of Marketing', '20261106121400_official_bank_lag_bua111.sql', '100700', 688, 246],
].map(([code, contentKey, folder, revises, time, published, added]) => ({ code, contentKey, folder, revises, published, added,
  migration: `${DAY}${time}_official_bank_${code.toLowerCase().replaceAll('-', '_')}_13dec_revision.sql` }))
/** What the duplicate rule skips in each of her files: questions already on the site and near-copies of them. */
const SKIPPED = { 'ACC-CM201': { live: 519, near: 0 }, 'LAG-ACS209': { live: 899, near: 0 }, 'LAG-BUA221': { live: 119, near: 0 },
  BUA201: { live: 14, near: 1 }, BUA205: { live: 192, near: 12 }, 'LAG-BUA111': { live: 31, near: 14 } }
/** BUA203 is LAG-ACS209 under another code: its copy follows the additions. */
const BUA203 = { code: 'BUA203', contentKey: 'business-statistics', copyOf: 'LAG-ACS209',
  revises: '20261129114400_official_bank_bua203_revision.sql', migration: `${DAY}100300_official_bank_bua203_13dec_revision.sql` }

/** LAG-FIN343: her 13 Dec bank differs from the site's only in LAG-FIN343-181's explanation. */
const LAG_FIN343 = { code: 'LAG-FIN343', contentKey: 'econometrics-finance', folder: '300L/Finance/LAG-FIN343 Econometrics for Finance',
  revises: '20261210210000_official_bank_lag_fin343_10dec_revision.sql', explanations: ['LAG-FIN343-181'],
  migration: `${DAY}100800_official_bank_lag_fin343_13dec_revision.sql`, questions: 188, topics: 14, theory: 42,
  // The topics her 13 Dec guide changes, and the theory questions it rewrites (T038's question too). In five of them only
  // the layout changes: "**Must know.** text" becomes "**Must know**" on its own line, then the text, which the site stores
  // exactly as before, so those notes keep the revision they have.
  guideFiles: ['T2.md', 'T4.md', 'T6.md', 'T7.md', 'T8.md', 'T12.md', 'T13.md', 'T14.md'],
  layoutOnly: ['T6.md', 'T7.md', 'T12.md', 'T13.md', 'T14.md'],
  theoryChanges: { 'LAG-FIN343-T036': ['model_answer'], 'LAG-FIN343-T038': ['theory_question', 'model_answer', 'rubric'],
    'LAG-FIN343-T039': ['model_answer', 'rubric'], 'LAG-FIN343-T041': ['model_answer'] } }

/** LAG-BUA111's new guide: the same ten topics; her home page and these topics change, T4 and T8 to T10 are the same bytes. */
const LAG_BUA111_GUIDE = { code: 'LAG-BUA111', contentKey: 'principles-marketing', folder: '100L/LAG-BUA111 Principles of Marketing',
  topics: 10, files: ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T5.md', 'T6.md', 'T7.md'] }

/** ACC-CM303, her ACC303: the catalogue code decided on 15 Dec 2026, as ACC-CM301 and ACC-CM307 were; her files keep ACC303
 *  in their ids and cover. Units from her cover; 40 minutes because its bank has calculation questions (decisions.cjs). */
const ACC_CM303 = { code: 'ACC-CM303', source: 'ACC303', folder: '300L/Accounting/ACC303 Management Accounting',
  title: 'Management Accounting', contentKey: 'management-accounting', level: 300, units: 3, minutes: 40, questions: 291,
  topics: 13, theory: 26, catalogueId: '50000000-0000-4000-8000-000000000179',
  topicCounts: [28, 22, 16, 21, 27, 22, 26, 21, 20, 26, 18, 19, 25],
  bank: `${DAY}100900_official_bank_acc_cm303.sql`, guideTime: '101000' }

/** GST102's first guide, on the course its bank created (20261214110100). */
const GST102 = { code: 'GST102', contentKey: 'philosophy-logic-science', folder: 'GST courses (free)/GST102 Philosophy and Logic of Science',
  topics: 7, guideTime: '101100' }

/** LAG-PRM109 Principles of Marketing (owner, 17 Dec 2026): LAG-BUA111's questions and study guide under Procurement's code,
 *  as BUA203 is LAG-ACS209's, on the catalogue course already on Procurement 100 Level, First Semester (catalogue v1.1), which
 *  had no content. Both copies follow this update's last layer, so each is LAG-BUA111 as the update leaves it: the bank copy
 *  creates the course and links that catalogue course; the guide copy publishes LAG-BUA111's ten topics as notes, with no
 *  theory and no overview, as every guide copy does. Its exam runs 40 minutes as LAG-BUA111's does, so Campus Bot treats it
 *  as a calculation course too. Correct LAG-PRM109 only through LAG-BUA111's source files, never in a copy alone: a later
 *  revision of LAG-BUA111's bank must be followed by one of this copy (official-banks.cjs), and a later change to its guide
 *  must change this copy's notes with it. */
const LAG_PRM109 = { code: 'LAG-PRM109', copyOf: 'LAG-BUA111', title: 'Principles of Marketing', level: '100-level',
  semesters: ['first-semester'], minutes: 40, slugSuffix: 'lag-prm109', contentKey: 'principles-marketing-lag-prm109',
  catalogueId: '50000000-0000-4000-8000-000000000104', questions: 934, notes: 10,
  bank: `${DAY}101900_official_bank_lag_prm109.sql`, guide: 'study_guide_lag_prm109', guideMigration: `${DAY}102000_study_guide_lag_prm109.sql` }

/** The overview a first guide creates takes the guide's line about the exam as its text, as AMS 101's did (study-guides.cjs
 *  OVERVIEW_TEXT): ACC-CM303's cover has the standard line, as ACC-CM301's does; GST 102's cover has its own, the first of
 *  its two lines, and the second stays under "How you're assessed". GST 102's cover writes its title with "and" for "&". */
const GUIDE_OVERVIEW_TEXT = { [ACC_CM303.code]: require('./study-guides/updates.cjs').EXAM_LINE,
  [GST102.code]: 'GST exams are multiple choice, and past questions repeat often.' }
const GUIDE_COVER_TITLES = { [GST102.code]: 'Philosophy and Logic of Science' }

/** The three layout fixes the owner approved for GST102's guide (15 Dec 2026), and nothing else: each replaces exactly the
 *  text it names, the number of times it names. Her files otherwise stay as she wrote them (her copy of 14 Dec 2026,
 *  owner-guide-fixes-14dec/GST102, is the same bytes as this pack's). */
const GST102_FIXES = [
  // a. The practice link that ends each topic: this guide has no theory practice for it to end, so the line goes.
  ...Array.from({ length: 7 }, (_, n) => ({ fix: 'a', file: `T${n + 1}.md`,
    from: `> **Practise this topic →** [[NUDGE:${n + 1}]]\n`, to: '' })),
  // b. Lesson 6.11: one method per numbered line, each keeping its bracket.
  { fix: 'b', file: 'T6.md',
    from: '1. **Syllogisms / Venn diagrams** and 2. **Truth tables** (classical logic, from Aristotle)\n'
      + '3. **Rules of inference** and 4. **Rules of replacement** (modern symbolic logic)\n',
    to: '1. **Syllogisms / Venn diagrams** (classical logic, from Aristotle)\n'
      + '2. **Truth tables** (classical logic, from Aristotle)\n'
      + '3. **Rules of inference** (modern symbolic logic)\n'
      + '4. **Rules of replacement** (modern symbolic logic)\n' },
  // c. Lesson 6.14: no space before the closing ** of the three labels.
  ...['valid deductive', 'correct inductive', 'sound'].map(label => ({ fix: 'c', file: 'T6.md',
    from: `**${label}: **`, to: `**${label}:**` })),
]

/** Theory her update brings: the first sets of BUA201 and BUA205, ACC-CM303's, and LAG-FIN343's file of 13 Dec. */
const THEORY_DIR_NAME = 'source-2026-12-13-a'
const FIRST_THEORY = [
  { code: 'BUA201', folder: 'BUA201', ownerFolder: '200L/BUA201 Principles of Business Administration I', contentKey: 'principles-business-administration',
    questions: 20, marks: 17.5, time: '101500' },
  { code: 'BUA205', folder: 'BUA205', ownerFolder: '200L/BUA205 Leadership and Governance', contentKey: 'leadership-governance',
    questions: 14, marks: 20, time: '101600' },
  { code: 'ACC-CM303', folder: 'ACC303', ownerFolder: ACC_CM303.folder, contentKey: ACC_CM303.contentKey, questions: 26, time: '101700' },
]

/** Provenance markers of this update's layers, never Auth accounts. */
const GUIDE_ACTOR = '00000000-0000-4000-8000-000000000071'
const THEORY_ACTOR = '00000000-0000-4000-8000-000000000072'
const nameFor = code => code.toLowerCase().replaceAll('-', '_')
/** The layers after the banks: each guide update and theory set, its function, actor and migration. */
const LAYERS = {
  lagBua111Guide: { name: 'lag_bua111_13dec_guide', actor: GUIDE_ACTOR, migration: `${DAY}101200_lag_bua111_13dec_guide.sql`,
    code: 'LAG-BUA111', contentKey: 'principles-marketing', label: 'LAG-BUA111 13 Dec' },
  lagFin343Guide: { name: 'lag_fin343_13dec_guide', actor: GUIDE_ACTOR, migration: `${DAY}101300_lag_fin343_13dec_guide.sql`,
    code: 'LAG-FIN343', contentKey: 'econometrics-finance', label: 'LAG-FIN343 13 Dec' },
  lagFin343Theory: { name: 'lag_fin343_13dec_theory', actor: THEORY_ACTOR, migration: `${DAY}101400_lag_fin343_13dec_theory.sql`,
    code: 'LAG-FIN343', contentKey: 'econometrics-finance', label: 'LAG-FIN343 13 Dec' },
  ...Object.fromEntries(FIRST_THEORY.map(course => [`${nameFor(course.code)}Theory`, { name: `${nameFor(course.code)}_13dec_theory`,
    actor: THEORY_ACTOR, migration: `${DAY}${course.time}_${nameFor(course.code)}_13dec_theory.sql`, code: course.code,
    contentKey: course.contentKey, label: `${course.code} 13 Dec` }])),
}
const CATALOGUE_MIGRATION = `${DAY}100000_institutional_catalogue_13dec_a.sql`
/** ACC-CM303 runs 40 minutes, so it is a calculation course for Campus Bot (campus-bot-calculation.cjs), as dc8f403 made
 *  ACC-CM301 and ACC-CM307. */
const CALCULATION = { migration: `${DAY}101800_campus_bot_calculation_acc_cm303.sql`, test: 'campus_bot_calculation_acc_cm303.test.sql',
  fn: 'private.campus_bot_calculation_acc_cm303', courses: [ACC_CM303.contentKey], name: 'ACC-CM303', subject: 'ACC-CM303',
  batch: 'update-2026-12-13-a',
  about: [
    "-- Part A of the owner's update of 13 Dec 2026: ACC-CM303's bank (20261218100900) has calculation questions, so its exam",
    "-- runs 40 minutes, the owner's length for a bank with calculation questions (scripts/managed-content/official-banks/decisions.cjs).",
    "-- Campus Bot checks a calculation course's explanations before anyone sees them, as it does every other 40-minute",
    "-- course's, so it becomes one exactly as public.admin_set_campus_bot_course makes a course one: the flag, and no",
    "-- explanation kept that was never checked. The team can change the flag afterwards with `campus-bot-course`."],
  lead: "ACC-CM303, part A's 40-minute course," }
/** LAG-PRM109 runs 40 minutes as LAG-BUA111 does, so it is a calculation course too, flagged once its course exists. */
const CALCULATION_LAG_PRM109 = { migration: `${DAY}102100_campus_bot_calculation_lag_prm109.sql`,
  test: 'campus_bot_calculation_lag_prm109.test.sql', fn: 'private.campus_bot_calculation_lag_prm109', courses: [LAG_PRM109.contentKey],
  name: 'LAG-PRM109', subject: 'LAG-PRM109', batch: CALCULATION.batch,
  about: [
    "-- LAG-PRM109 is LAG-BUA111 under Procurement's code (owner, 17 Dec 2026). Its bank copy (20261218101900) is LAG-BUA111's,",
    "-- whose calculation questions make its exam run 40 minutes, the owner's length for a bank with calculation questions",
    "-- (scripts/managed-content/official-banks/decisions.cjs), as LAG-BUA111's does. Campus Bot checks a calculation course's",
    "-- explanations before anyone sees them, as it does LAG-BUA111's, so it becomes one exactly as public.admin_set_campus_bot_course",
    '-- makes a course one: the flag, and no explanation kept that was never checked. The team can change the flag afterwards',
    '-- with `campus-bot-course`.'],
  lead: "LAG-PRM109, LAG-BUA111's copy, which runs 40 minutes as LAG-BUA111 does," }
const CALCULATIONS = [CALCULATION, CALCULATION_LAG_PRM109]
/** The guide files her update replaces, kept as they were the day before in study-guides/superseded-2026-12-13-a/. */
const SUPERSEDED = 'superseded-2026-12-13-a'
const GUIDE_UPDATES = { 'LAG-BUA111': LAG_BUA111_GUIDE.files, 'LAG-FIN343': LAG_FIN343.guideFiles }
const TEST = 'supabase/tests/update_13dec_a.test.sql'

/** The official bank imports (official-banks/imports.cjs): the additions, BUA203's copy, LAG-FIN343's revision,
 *  ACC-CM303's first bank and LAG-PRM109's copy of LAG-BUA111's bank as the additions leave it. */
function bankImports() {
  return [
    ...ADDITIONS.slice(0, 2).map(additionImport),
    { code: BUA203.code, contentKey: BUA203.contentKey, copyOf: BUA203.copyOf, revises: BUA203.revises, migration: BUA203.migration,
      expected: { published: 899, kept: 899, revised: 0, retired: 0, added: 40, bank: 939 } },
    ...ADDITIONS.slice(2).map(additionImport),
    { code: LAG_FIN343.code, contentKey: LAG_FIN343.contentKey, batch: BATCH, byId: true, revises: LAG_FIN343.revises,
      explanations: LAG_FIN343.explanations, migration: LAG_FIN343.migration,
      expected: { published: 188, kept: 188, revised: 1, retired: 0, added: 0, bank: 188 } },
    { code: ACC_CM303.code, contentKey: ACC_CM303.contentKey, batch: BATCH, newCourse: true, migration: ACC_CM303.bank,
      expected: { published: 0, kept: 0, retired: 0, added: ACC_CM303.questions, bank: ACC_CM303.questions } },
    { code: LAG_PRM109.code, catalogueTitle: LAG_PRM109.title, copyOf: LAG_PRM109.copyOf, newCourse: true,
      slugSuffix: LAG_PRM109.slugSuffix, contentKey: LAG_PRM109.contentKey, migration: LAG_PRM109.bank,
      expected: { published: 0, kept: 0, retired: 0, added: LAG_PRM109.questions, bank: LAG_PRM109.questions } },
  ]
}

/** LAG-PRM109's guide copy (study-guides.cjs guideCopyPlans), on the course its bank copy creates. */
const LAG_PRM109_GUIDE = { code: LAG_PRM109.code, copyOf: LAG_PRM109.copyOf, contentKey: LAG_PRM109.contentKey,
  guide: LAG_PRM109.guide, migration: LAG_PRM109.guideMigration, newCourse: true }
function additionImport(course) {
  return { code: course.code, contentKey: course.contentKey, batch: BATCH, additions: true, revises: course.revises,
    migration: course.migration, expected: { published: course.published, kept: course.published, revised: 0, retired: 0,
      added: course.added, bank: course.published + course.added } }
}

/** The first guides (study-guides/imports.cjs): each topic opens its bank's topic of the same number and name. */
function guideImports() {
  return [ACC_CM303, GST102].map(course => {
    const name = nameFor(course.code)
    return { code: course.code, contentKey: course.contentKey, guide: `study_guide_${name}`,
      migration: `${DAY}${course.guideTime}_study_guide_${name}.sql`, practice: 'by-number' }
  })
}

module.exports = { ACC_CM303, ADDITIONS, BATCH, BUA203, CALCULATION, CALCULATIONS, CALCULATION_LAG_PRM109, CATALOGUE_MIGRATION, DAY,
  FIRST_THEORY, GST102, GST102_FIXES, GUIDE_ACTOR, GUIDE_COVER_TITLES, GUIDE_OVERVIEW_TEXT, GUIDE_UPDATES, LAG_BUA111_GUIDE, LAG_FIN343,
  LAG_PRM109, LAG_PRM109_GUIDE, LAYERS, OWNER_FOLDER_NAME, SKIPPED, SUPERSEDED, TEST, THEORY_ACTOR, THEORY_DIR_NAME, bankImports,
  guideImports, nameFor }
