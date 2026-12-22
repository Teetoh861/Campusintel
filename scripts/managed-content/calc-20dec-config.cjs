// The owner's calculations update (her packages of 17, 18 and 19 Dec 2026, agreed 20 Dec 2026). Her files are copied into
// the repository by calc-20dec-sources.cjs; the layers are planned by calc-20dec-banks.cjs (her question-context fix and her
// new questions) and calc-20dec.cjs (study guides, home pages with formulas and law notes, and theory).
// The owner's decisions (20 Dec 2026):
//   - Where an id is already live, the live version stays and only her new questions are added. Answer keys never change.
//   - ACC-CM301 is on hold: nothing of it is added or removed.
//   - Her question-context fix changes question text only, and only where the live text is her "old" text; ACS-CM205-131
//     takes her new wording with the live figure, 2.735537 years, so its answer (2.4869) still works out (D5).
//   - LAG-FIN343: her new questions 169-223 become 189-243 and her theory T036-T039 becomes T043-T046.
//   - LAG-ACS317 and FIN-CM317 keep the topic order of 8 Dec; her files are renumbered into it.
//   - Theory of ECO101, TAX-CM212, TAX-CM213, ACS-CM203 and ACS-CM205 is numbered after the live sets.
//   - FIN101 takes her guide fix of 19 Dec (8 topics), its topic titles as the bank names them (D6).
//   - LAG-ACS213 and LAG-ACS209 keep their live guides; only her formulas and theory are added (D1).
//   - FIN-CM313 takes her full bank (D2): her past questions P001-P037 join the practice bank.
//   - Each copy of a course takes its source's home page (D3), as ACS317 has since 8 Dec.
//   - Her guides for LAG-FIN343, FIN-CM317, BUA305 and LAG-ACS317 are merged three ways with the later fixes (D4).
//   - INS-CM201 keeps "What to know for the exam"; FIN-CM305, FIN-CM315, FIN-CM317 and LAG-ACS317 keep their home pages
//     of 8 Dec; each gains only her law note.
//   - BUA310-125 is not added (a near-copy of BUA310-049).
//   - A course with calculation questions runs a 40-minute exam and has Campus Bot's calculation setting (ACC-CM201).
//   - Not in this release: her "Past questions (new)" and "Past test and exam (new)" folders and her formula PDFs.
const BATCH = 'calc-2026-12-20'
const DAY = '20261220'
const nameFor = code => code.toLowerCase().replaceAll('-', '_')

/** Provenance markers of this update's guide and theory layers, never Auth accounts. Bank revisions are the revision
 *  actor's (official-banks.cjs REVISION_ACTOR), as every bank revision is. */
const GUIDE_ACTOR = '00000000-0000-4000-8000-000000000073'
const THEORY_ACTOR = '00000000-0000-4000-8000-000000000074'

/** Her packages, relative to the owner folder. A zip is read in place (fflate), its zips within it too. */
const UPDATES = 'CampusIntell_Updates_for_Eniola_18_Dec_2026/CampusIntell Updates for Eniola 18 Dec 2026'
const PACKAGES = {
  'ACC-CM201': 'CampusIntell_ACC-CM201_Calculations_Update_17_Dec_2026/CampusIntell ACC-CM201 Calculations Update 17 Dec 2026',
  BUA305: 'CampusIntell_BUA305_Calculations_Update_17_Dec_2026/CampusIntell BUA305 Calculations Update 17 Dec 2026',
  'FIN-CM313': 'CampusIntell_FIN-CM313_Calculations_Update_18_Dec_2026/CampusIntell FIN-CM313 Calculations Update 18 Dec 2026',
  FIN101FIX: 'CampusIntell_FIN101_Guide_Fix_8_Topics_19_Dec_2026/CampusIntell FIN101 Guide Fix 8 Topics 19 Dec 2026',
  ACC101: `${UPDATES}/01 CampusIntell ACC101 Calculations Update 18 Dec 2026.zip`,
  FIN101: `${UPDATES}/02 CampusIntell FIN101 Calculations Update 18 Dec 2026.zip`,
  'LAG-ACS213': `${UPDATES}/03 CampusIntell LAG-ACS213 Study Guide and Formulas 18 Dec 2026.zip`,
  'LAG-ACS209': `${UPDATES}/04 CampusIntell LAG-ACS209 Study Guide and Formulas 18 Dec 2026.zip`,
  'LAG-ACS317': `${UPDATES}/06 CampusIntell LAG-ACS317 Calculations Update 18 Dec 2026.zip`,
  'LAG-FIN343': `${UPDATES}/07 CampusIntell LAG-FIN343 Calculations Update 18 Dec 2026.zip`,
  'TAX-CM212': `${UPDATES}/08 CampusIntell TAX-CM212 Calculations Update 18 Dec 2026.zip`,
  'TAX-CM213': `${UPDATES}/09 CampusIntell TAX-CM213 Calculations Update 18 Dec 2026.zip`,
  LAW: `${UPDATES}/10 CampusIntell Law Note Update 18 Dec 2026.zip`,
  'ACS-CM203': `${UPDATES}/11 CampusIntell ACS-CM203 Calculations Update 18 Dec 2026.zip`,
  'ACS-CM205': `${UPDATES}/12 CampusIntell ACS-CM205 Calculations Update 18 Dec 2026.zip`,
  'FIN-CM303': `${UPDATES}/13 CampusIntell FIN-CM303 Calculations Update 18 Dec 2026.zip`,
  'LAG-FIN203': `${UPDATES}/14 CampusIntell LAG-FIN203 Calculations Update 18 Dec 2026.zip`,
  'FIN-CM215': `${UPDATES}/15 CampusIntell FIN-CM215 Calculations Update 18 Dec 2026.zip`,
  ECO101: `${UPDATES}/16 CampusIntell ECO101 Calculations Update 18 Dec 2026.zip`,
  ECO203: `${UPDATES}/17 CampusIntell ECO203 Calculations Update 18 Dec 2026.zip`,
  BUA310: `${UPDATES}/18 CampusIntell BUA310 Calculations Update 18 Dec 2026.zip`,
  AMS103: `${UPDATES}/19 CampusIntell AMS103 Calculations Update 18 Dec 2026.zip`,
  'FIN-CM317': `${UPDATES}/20 CampusIntell FIN-CM317 Calculations Update 18 Dec 2026.zip`,
  CONTEXT: 'Question_Context_Fix_All_Courses/changes.csv',
}

/** Her question-context fix (changes.csv): for each bank, the course, the last import on it (which the fix revises), the
 *  questions it publishes and the rows of her list for it. Her list names a course by its title; its code leads the title
 *  (FIN-CM101's rows are FIN101's questions: the same course). LAG-FIN343's six rows are live since 10 Dec, so it has no
 *  revision. */
const CONTEXT = [
  ['ACC-CM201', 'financial-accounting-1', '20261218100100', 'official_bank_acc_cm201_13dec_revision', 605, 5],
  ['ACC101', 'introduction-financial-accounting-1', '20261129113300', 'official_bank_acc101_revision', 611, 1],
  ['ACS-CM203', 'mathematical-statistics-actuarial-science', '20261201100000', 'official_bank_acs_cm203_wording_revision', 164, 6],
  ['ACS-CM205', 'introductory-actuarial-finance', '20261201100100', 'official_bank_acs_cm205_wording_revision', 161, 13],
  ['ACS101', 'introduction-actuarial-science', '20261129113400', 'official_bank_acs101_revision', 689, 1],
  ['BUA305', 'financial-management', '20261130120000', 'official_bank_bua305_wording_revision', 201, 4],
  ['BUA310', 'production-operation-management', '20261129121000', 'official_bank_bua310', 104, 9],
  ['ECO201', 'introduction-microeconomics', '20261130121400', 'official_bank_eco201_wording_revision', 859, 5],
  ['ECO203', 'introduction-macroeconomics', '20261130121500', 'official_bank_eco203_wording_revision', 177, 4],
  ['EHR101', 'introduction-human-resource-management', '20261129103700', 'official_bank_ehr101', 145, 1],
  ['EHR201', 'human-resource-planning-administration', '20261201100300', 'official_bank_ehr201_wording_revision', 127, 1],
  ['EHR207', 'public-sector-human-resource-management', '20261201100400', 'official_bank_ehr207_wording_revision', 170, 1],
  ['ENT211', 'entrepreneurship-innovation', '20261129102300', 'official_bank_ent211_revision', 389, 3],
  ['FIN-CM215', 'applications-computer-finance', '20261130121600', 'official_bank_fin_cm215_wording_revision', 129, 10],
  ['FIN-CM303', 'principles-finance', '20261130120200', 'official_bank_fin_cm303_wording_revision', 194, 6],
  ['FIN-CM305', 'financial-systems-nigeria', '20261217100100', 'official_bank_fin_cm305_revision', 177, 1],
  ['FIN-CM313', 'financial-management-fin-cm313', '20261130120400', 'official_bank_fin_cm313_wording_revision', 168, 3],
  ['FIN-CM315', 'management-financial-institutions', '20261217100300', 'official_bank_fin_cm315_revision', 144, 3],
  ['FIN-CM317', 'entrepreneurship-finance', '20261217100400', 'official_bank_fin_cm317_revision', 127, 1],
  ['FIN101', 'introduction-finance', '20261130122300', 'official_bank_fin101_wording_revision', 381, 3],
  ['INS-CM205', 'insurance-broking', '20261201100500', 'official_bank_ins_cm205_wording_revision', 86, 1],
  ['INS101', 'introduction-insurance', '20261129114100', 'official_bank_ins101_revision', 497, 1],
  ['INS301', 'risk-management-1', '20261129103200', 'official_bank_ins301', 149, 1],
  ['INS303', 'property-pecuniary-insurance-1', '20261130120600', 'official_bank_ins303_wording_revision', 143, 1],
  ['INS307', 'motor-insurance', '20261130120800', 'official_bank_ins307_wording_revision', 144, 2],
  ['LAG-ACS209', 'business-statistics-1', '20261218100200', 'official_bank_lag_acs209_13dec_revision', 939, 1],
  ['LAG-ACS317', 'statistics-2', '20261217100600', 'official_bank_lag_acs317_revision', 113, 3],
  ['LAG-FIN203', 'financial-planning-control', '20261130122100', 'official_bank_lag_fin203_wording_revision', 140, 2],
  ['LAG-FIN341', 'monetary-fiscal-policies', '20261130121100', 'official_bank_lag_fin341_wording_revision', 165, 1],
  ['PRM101', 'introduction-procurement-1', '20261129104800', 'official_bank_prm101', 180, 5],
  ['PRM201', 'procurement-planning-budgeting', '20261129104900', 'official_bank_prm201', 164, 5],
  ['PRM203', 'project-quality-management-procurement', '20261129105000', 'official_bank_prm203', 139, 4],
  ['PRM205', 'essentials-supply-chain-management', '20261129105100', 'official_bank_prm205', 155, 3],
  ['PRM207', 'operations-management', '20261129105200', 'official_bank_prm207', 136, 11],
  ['PUL-CM201', 'constitutional-law-1', '20261201100600', 'official_bank_pul_cm201_wording_revision', 117, 1],
  ['TAX-CM212', 'introduction-taxation-1', '20261201100800', 'official_bank_tax_cm212_wording_revision', 164, 3],
  ['TAX-CM213', 'business-taxation-1', '20261201100900', 'official_bank_tax_cm213_wording_revision', 164, 1],
].map(([code, contentKey, time, name, published, rows], index) => ({ code, contentKey, revises: `${time}_${name}.sql`, published,
  rows, migration: `${DAY}${String(100000 + index * 100).padStart(6, '0')}_official_bank_${nameFor(code)}_context_20dec.sql` }))
/** Her list's rows already live (LAG-FIN343's, since 10 Dec), and her list's course codes that are another code's course. */
const CONTEXT_LIVE = { 'LAG-FIN343': 6 }
const CONTEXT_ALIASES = { 'FIN-CM101': 'FIN101' }
/** ACS-CM205-131 (D5): her new wording, with the figure the site's question has. */
const CONTEXT_ADJUSTED = { 'ACS-CM205-131': { from: 'Macaulay duration is 2.7355 years', to: 'Macaulay duration is 2.735537 years' } }

/** Her new questions: for each bank, the course, her file, the number of questions it adds and the topics they open. The
 *  revision follows the context fix where the course has one. `renumber` gives her ids new numbers where hers are taken;
 *  `topicOrder` names the course's practice topics after the revision where her numbering differs from the site's: by
 *  name, each of her topics is one of the site's or a new one (`newTopics`). */
const ADDITIONS = [
  { code: 'ACC-CM201', file: 'ACC-CM201_Calculation_Questions.json', added: 81 },
  { code: 'BUA305', file: 'BUA305_Calculation_Questions.json', added: 84, newTopics: ['Capital Budgeting under Certainty'] },
  // Her full bank (D2): the 168 questions the site publishes, her 147 calculation questions and her 37 past questions.
  { code: 'FIN-CM313', file: 'FIN-CM313_Question_Bank_FULL.json', added: 184, full: 168,
    newTopics: ['Mathematics of Finance I: Time Value of Money, Simple and Compound Interest',
      'Mathematics of Finance II: Annuities, Sinking Funds and Loan Amortisation'], topicOrder: 'hers' },
  { code: 'ACC101', file: 'ACC101_Calculation_Questions.json', added: 78 },
  { code: 'FIN101', file: 'FIN101_Calculation_Questions.json', added: 74 },
  // Her topic numbers are those before 8 Dec; each of her topics is the site's topic of the same name.
  { code: 'LAG-ACS317', file: 'LAG-ACS317_New_Calculation_Questions_Only.json', added: 51 },
  { code: 'LAG-FIN343', file: 'LAG-FIN343_New_Questions_Only_169-223.json', added: 55, renumber: { from: 169, to: 223, by: 20 },
    contentKey: 'econometrics-finance', revises: '20261218100800_official_bank_lag_fin343_13dec_revision.sql', published: 188 },
  { code: 'TAX-CM212', file: 'TAX-CM212_New_Questions_Only_165-214.json', added: 50 },
  { code: 'TAX-CM213', file: 'TAX-CM213_New_Questions_Only_165-210.json', added: 46 },
  { code: 'ACS-CM203', file: 'ACS-CM203_New_Questions_Only_165-226.json', added: 62 },
  { code: 'ACS-CM205', file: 'ACS-CM205_New_Questions_Only_162-209.json', added: 48 },
  { code: 'FIN-CM303', file: 'FIN-CM303_New_Questions_Only_195-267.json', added: 73 },
  { code: 'LAG-FIN203', file: 'LAG-FIN203_New_Questions_Only_141-193.json', added: 53 },
  { code: 'FIN-CM215', file: 'FIN-CM215_New_Questions_Only_130-178.json', added: 49 },
  { code: 'ECO101', file: 'ECO101_New_Questions_Only_118-167.json', added: 50, contentKey: 'principles-economics-1',
    revises: '20261129113600_official_bank_eco101_revision.sql', published: 892 },
  { code: 'ECO203', file: 'ECO203_New_Questions_Only_178-219.json', added: 42 },
  // BUA310-125 is a near-copy of BUA310-049 (D7): it is not added.
  { code: 'BUA310', file: 'BUA310_New_Questions_Only_105-145.json', added: 40, skipped: { near: 1 } },
  { code: 'AMS103', file: 'AMS103_New_Questions_Only_1539-1575.json', added: 37, contentKey: 'introduction-computer',
    revises: '20261129113500_official_bank_ams103_revision.sql', published: 1215 },
  { code: 'FIN-CM317', file: 'FIN-CM317_New_Questions_Only_128-184.json', added: 57 },
].map((course, index) => {
  const context = CONTEXT.find(row => row.code === course.code)
  return { ...course, contentKey: course.contentKey ?? context.contentKey, revises: course.revises ?? context.migration,
    published: course.published ?? context.published,
    migration: `${DAY}${String(110000 + index * 100).padStart(6, '0')}_official_bank_${nameFor(course.code)}_calc_20dec.sql` }
})

/** The copies of a course this update changes follow each revision of their source (official-banks.cjs planCopyRevision):
 *  its context fix, after every bank's, and its new questions, after every bank's. */
const COPIES = [
  ['BUA203', 'business-statistics', 'LAG-ACS209', '20261218100300_official_bank_bua203_13dec_revision.sql', 939],
  ['FIN-CM101', 'introduction-finance-fin-cm101', 'FIN101', '20261130122400_official_bank_fin_cm101_wording_revision.sql', 381],
  ['FIN313', 'financial-management-fin313', 'FIN-CM313', '20261130122500_official_bank_fin313_wording_revision.sql', 168],
  ['ACS317', 'business-statistics-2', 'LAG-ACS317', '20261217101100_official_bank_acs317_revision.sql', 113],
].map(([code, contentKey, copyOf, revises, published]) => ({ code, contentKey, copyOf, revises, published }))
const copyImport = (copy, source, revises, migration, published) => ({ code: copy.code, contentKey: copy.contentKey,
  copyOf: copy.copyOf, calc20Dec: 'copy', revises, migration,
  expected: { published, kept: published, revised: source.rows ?? 0, retired: 0, added: source.added ?? 0, bank: published + (source.added ?? 0) } })
const COPY_CONTEXT = COPIES.map((copy, index) => copyImport(copy, CONTEXT.find(row => row.code === copy.copyOf), copy.revises,
  `${DAY}${String(103700 + index * 100).padStart(6, '0')}_official_bank_${nameFor(copy.code)}_context_20dec_revision.sql`, copy.published))
const COPY_ADDITIONS = COPIES.filter(copy => ADDITIONS.some(row => row.code === copy.copyOf)).map((copy, index) => {
  const context = COPY_CONTEXT.find(row => row.code === copy.code)
  return copyImport(copy, ADDITIONS.find(row => row.code === copy.copyOf), context.migration,
    `${DAY}${String(112000 + index * 100).padStart(6, '0')}_official_bank_${nameFor(copy.code)}_calc_20dec_revision.sql`, context.expected.bank)
})

/** The official bank imports (official-banks/imports.cjs), in migration order. */
function bankImports() {
  return [
    ...CONTEXT.map(entry => ({ code: entry.code, contentKey: entry.contentKey, batch: BATCH, calc20Dec: 'context',
      revises: entry.revises, migration: entry.migration, rows: entry.rows,
      expected: { published: entry.published, kept: entry.published, revised: entry.rows, retired: 0, added: 0, bank: entry.published } })),
    ...COPY_CONTEXT,
    ...ADDITIONS.map(entry => ({ code: entry.code, contentKey: entry.contentKey, batch: BATCH, calc20Dec: 'additions',
      revises: entry.revises, migration: entry.migration,
      expected: { published: entry.published, kept: entry.published, revised: 0, retired: 0, added: entry.added, bank: entry.published + entry.added } })),
    ...COPY_ADDITIONS,
  ]
}

/** Her formulas (her *_Formulas.json): the file and its count. Each formula's topic is the leading number of her label
 *  ("12–13." is 12), but for LAG-ACS317's labels, which number her topics as they were before 8 Dec: each is the topic of
 *  the same name (FORMULA_TOPIC_SWAP). LAG-ACS213's labels 4 and 5 name topics 4 and 5 more briefly (owner, 20 Dec 2026). */
const FORMULAS = { 'ACC-CM201': 61, BUA305: 65, 'FIN-CM313': 58, ACC101: 45, FIN101: 57, 'LAG-ACS213': 94, 'LAG-ACS209': 78,
  'LAG-ACS317': 66, 'LAG-FIN343': 73, 'TAX-CM212': 45, 'TAX-CM213': 47, 'ACS-CM203': 82, 'ACS-CM205': 62, 'FIN-CM303': 80,
  'LAG-FIN203': 45, 'FIN-CM215': 42, ECO101: 40, ECO203: 40, BUA310: 41, AMS103: 16, 'FIN-CM317': 62 }
const FORMULA_TOPIC_SWAP = { 'LAG-ACS317': { 5: 6, 6: 5, 9: 10, 10: 9 } }

/** Her guides. `files` are the topic files that change (T0.md her home page); every other file of hers is the site's
 *  file, or older than it (`older`, which stays). `merge` files are merged three ways (D4): the site's file, hers and their
 *  common base (`base`, the file her copy started from), her topic numbers moved into the site's order (`order`). `cover`
 *  says how her home page is taken: 'hers' (her file), 'law' (the site's home page with her law note added) or 'site'. */
const GUIDES = {
  'ACC-CM201': { topics: 8, files: ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'], cover: 'hers' },
  BUA305: { topics: 19, files: ['T0', 'T19'], cover: 'hers', older: { T3: 'superseded-2026-12-06' } },
  // Her sixteen topics in her order (two new); her topic 8 is the site's topic 8, the same file.
  'FIN-CM313': { topics: 16, files: ['T0', ...Array.from({ length: 16 }, (_, n) => `T${n + 1}`).filter(file => file !== 'T8')], cover: 'hers',
    retopic: true },
  ACC101: { topics: 8, files: ['T0', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'], cover: 'hers' },
  FIN101: { package: 'FIN101FIX', topics: 8, files: ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'], cover: 'hers',
    // D6: the bank's names for her topics.
    titles: { 3: 'Analysis of Risk in Financial Decision', 4: 'Foundation to Financial Mathematics', 7: 'Introduction to Financial Market',
      8: 'Forms of a Business Firm' } },
  'LAG-ACS317': { topics: 10, files: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10'], cover: 'site',
    order: { 5: 6, 6: 5, 9: 10, 10: 9 }, base: 'superseded-2026-12-08' },
  'LAG-FIN343': { topics: 14, files: ['T0', 'T2', 'T3', 'T4', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'T14'], cover: 'hers',
    merge: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'T13', 'T14'],
    base: ['superseded-2026-12-10', 'superseded-2026-12-13-a'], older: { T5: 'merge', T13: 'merge' } },
  'TAX-CM212': { topics: 11, files: ['T0', ...Array.from({ length: 11 }, (_, n) => `T${n + 1}`)], cover: 'hers' },
  'TAX-CM213': { topics: 12, files: ['T0', ...Array.from({ length: 12 }, (_, n) => `T${n + 1}`)], cover: 'hers' },
  'ACS-CM203': { topics: 14, files: ['T0', ...Array.from({ length: 14 }, (_, n) => `T${n + 1}`)], cover: 'hers' },
  'ACS-CM205': { topics: 14, files: ['T0', ...Array.from({ length: 13 }, (_, n) => `T${n + 2}`)], cover: 'hers' },
  'FIN-CM303': { topics: 17, files: ['T0', ...Array.from({ length: 15 }, (_, n) => `T${n + 3}`)], cover: 'hers' },
  'LAG-FIN203': { topics: 9, files: ['T0', 'T2', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9'], cover: 'hers' },
  'FIN-CM215': { topics: 9, files: ['T0', 'T2', 'T3', 'T4', 'T5', 'T6', 'T8', 'T9'], cover: 'hers' },
  ECO101: { topics: 10, files: ['T0', ...Array.from({ length: 10 }, (_, n) => `T${n + 1}`)], cover: 'hers' },
  ECO203: { topics: 11, files: ['T0', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10'], cover: 'hers' },
  BUA310: { topics: 9, files: ['T0', 'T2', 'T3', 'T4', 'T5', 'T7', 'T8', 'T9'], cover: 'hers' },
  AMS103: { topics: 10, files: ['T0', 'T6', 'T7', 'T8', 'T10'], cover: 'hers' },
  'FIN-CM317': { topics: 11, files: ['T0', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11'], cover: 'law',
    merge: ['T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11'], base: ['superseded-2026-12-08'] },
}
/** The three source lines the guide parser reads as table rows or emphasis (her text, escaped, nothing else changed). */
const ESCAPES = [
  { code: 'ACS-CM203', file: 'T8', from: '|Σ| = 4 × 9 − 1 × 1 = 35', to: '\\|Σ\\| = 4 × 9 − 1 × 1 = 35' },
  { code: 'LAG-FIN343', file: 'T6', from: '|1.83| < 3.182.', to: '\\|1.83\\| < 3.182.' },
  // The answer of worked example 9.4A: both stars within its bold.
  { code: 'ECO101', file: 'T9', from: '**P* = ₦57.14; Q* = 214.3 units**', to: '**P\\* = ₦57.14; Q\\* = 214.3 units**' },
]

/** Her law note (package 10): only each home page changed, and only by its law note. Where her calc package has the
 *  course's home page too (FIN-CM215, FIN-CM317), that one is taken, with the same law note. */
const LAW = ['ACC-CM203', 'ACS207', 'BUA319', 'BUA321', 'ECO205', 'EHR101', 'EHR201', 'EHR203', 'EHR207', 'FIN-CM215',
  'FIN-CM217', 'FIN-CM305', 'FIN-CM315', 'FIN-CM317', 'INS-CM201', 'INS-CM203', 'INS-CM205', 'INS101', 'INS303', 'INS305',
  'INS307', 'LAG-EHR111', 'LAG-EHR121', 'LAG-EHR210', 'LAG-EHR213', 'LAG-EHR215', 'LAG-FIN341', 'PRM101', 'PRM201', 'PRM203',
  'PUL-CM201', 'PUL101', 'TAX-CM211', 'TAX-CM313']
/** Home pages that keep the site's text and gain only her law note: INS-CM201's exam section, and the home pages of 8 Dec. */
const LAW_ON_SITE_COVER = ['INS-CM201', 'FIN-CM305', 'FIN-CM315', 'FIN-CM317']
/** Courses whose calc home page carries a law note: the courses with law in their guides. */
const LAW_IN_CALC = ['TAX-CM212', 'TAX-CM213', 'FIN-CM303', 'FIN-CM215', 'FIN-CM317']

/** Her theory: for each course, her file, its count and the number her first question takes on the site (after the live
 *  set, skipping none: none of hers repeats a live question); `ids` maps her ids where they differ. */
const THEORY = [
  { code: 'ACC101', file: 'ACC101_Theory_Questions.json', questions: 12, first: 1 },
  // FIN101's theory is FIN-CM101's series (theory-packs.cjs): hers continues it.
  { code: 'FIN101', file: 'FIN101_Theory_Questions.json', questions: 12, first: 25, key: 'FIN-CM101' },
  { code: 'LAG-ACS213', file: 'LAG-ACS213_Theory_Questions.json', questions: 11, first: 1 },
  { code: 'LAG-ACS209', file: 'LAG-ACS209_Theory_Questions.json', questions: 11, first: 1 },
  { code: 'AMS103', file: 'AMS103_Theory_Questions.json', questions: 8, first: 1 },
  { code: 'TAX-CM212', file: 'TAX-CM212_Theory_Questions.json', questions: 11, first: 34 },
  { code: 'TAX-CM213', file: 'TAX-CM213_Theory_Questions.json', questions: 11, first: 37 },
  { code: 'ACS-CM203', file: 'ACS-CM203_Theory_Questions.json', questions: 13, first: 46 },
  { code: 'ACS-CM205', file: 'ACS-CM205_Theory_Questions.json', questions: 14, first: 43 },
  { code: 'ECO101', file: 'ECO101_Theory_Questions.json', questions: 10, first: 17 },
  // Her whole file: its first 29 are the site's, unchanged; T030-T033 are new (T031 is hers twice? see sources).
  { code: 'LAG-ACS317', file: 'LAG-ACS317_Theory_Questions.json', questions: 4, first: 30, live: 29 },
  { code: 'LAG-FIN343', file: 'LAG-FIN343_Past_Exam_Questions_T036-T039.json', questions: 4, first: 43 },
]

/** Her theory, with the layout fixes the guide parser needs and nothing else (owner to confirm, 20 Dec 2026): in her questions
 *  each sub-part line "  (i) ..." indented under a paragraph, which the parser reads as a list that is not there, starts at
 *  the margin (THEORY_DEDENT: her id, and the lines of her question or suggested answer); two answer lines that begin with an
 *  absolute value |x|, which the parser reads as a table row, have its bars escaped (THEORY_BARS). Her words stay. */
const THEORY_DEDENT = {
  'FIN101-T005': { question: [5] },
  'FIN101-T006': { question: [5, 7] },
  'LAG-ACS209-T007': { question: [11, 13, 17, 19] },
  'LAG-ACS209-T008': { question: [3] },
  'LAG-ACS209-T009': { question: [8, 10, 12] },
  'LAG-ACS209-T010': { question: [3, 5, 9, 11] },
  'LAG-ACS213-T001': { question: [7, 9] },
  'LAG-ACS213-T004': { question: [3] },
  'LAG-ACS213-T006': { question: [3, 5, 9, 11, 13] },
  'LAG-ACS213-T009': { question: [3, 5] },
  'LAG-ACS213-T010': { question: [3, 5, 7] },
  'LAG-ACS213-T011': { question: [3, 5, 7, 11, 13] },
}
const THEORY_BARS = [{ id: 'LAG-ACS213-T004', field: 'answer', line: 21 }, { id: 'LAG-ACS213-T008', field: 'answer', line: 5 }]

/** The copies (official-banks/imports.cjs `copyOf`): each publishes its source's guide, home page and theory. */
const COURSE_COPIES = { 'FIN-CM101': 'FIN101', FIN313: 'FIN-CM313', ACS317: 'LAG-ACS317', BUA203: 'LAG-ACS209',
  'LAG-BUA210': 'LAG-ACS213', ACS213: 'LAG-ACS213', 'ACS-CM207': 'ACS207' }

/** ACC-CM201's bank now has calculation questions, so its exam runs 40 minutes, the owner's length for a bank with
 *  calculation questions (official-banks/decisions.cjs), and Campus Bot treats it as a calculation course. */
const CALCULATION = { migration: `${DAY}150000_campus_bot_calculation_acc_cm201.sql`, test: 'campus_bot_calculation_acc_cm201.test.sql',
  fn: 'private.campus_bot_calculation_acc_cm201', courses: ['financial-accounting-1'], name: 'ACC-CM201', subject: 'ACC-CM201',
  batch: BATCH,
  about: [
    "-- The owner's calculations update of 20 Dec 2026: ACC-CM201's bank gains her calculation questions, so its exam runs",
    "-- 40 minutes, the owner's length for a bank with calculation questions (scripts/managed-content/official-banks/decisions.cjs).",
    "-- Campus Bot checks a calculation course's explanations before anyone sees them, as it does every other 40-minute",
    "-- course's, so it becomes one exactly as public.admin_set_campus_bot_course makes a course one: the flag, and no",
    "-- explanation kept that was never checked. The team can change the flag afterwards with `campus-bot-course`."],
  lead: "ACC-CM201, the calculations update's 40-minute course," }
const CALCULATIONS = [CALCULATION]

/** The topic files her update adds (no earlier version has them), and the files it replaces, which stay as they were the
 *  day before in study-guides/superseded-2026-12-20/ (study-guides.cjs guideFile). */
const ADDED_TOPICS = { BUA305: ['T19.md'], 'FIN-CM313': ['T15.md', 'T16.md'] }
const GUIDE_UPDATES = Object.fromEntries([
  ...Object.entries(GUIDES).map(([code, guide]) => [code, guide.files.map(file => `${file}.md`)
    .filter(file => !ADDED_TOPICS[code]?.includes(file))]),
  ...LAW.filter(code => !GUIDES[code]).map(code => [code, ['T0.md']]),
].sort(([a], [b]) => a < b ? -1 : 1))

/** Where her files go in the repository. */
const SOURCE_DIR = 'scripts/managed-content/calc-20dec'
const THEORY_DIR_NAME = 'source-2026-12-20'
const SUPERSEDED = 'superseded-2026-12-20'
const FORMATS_MIGRATION = `${DAY}090000_calc_20dec_formats.sql`
// The earlier layers' guards, defined again so that this update's revisions its rollback leaves in the history are history.
const GUARDS_MIGRATION = `${DAY}115900_calc_20dec_guards.sql`
const TEST = 'supabase/tests/calc_20dec.test.sql'

/** The guide topics this update adds: her new topics, and each copy's of its source's. */
const addedTopicCount = () => Object.entries(ADDED_TOPICS).reduce((sum, [code, files]) =>
  sum + files.length * (1 + Object.values(COURSE_COPIES).filter(source => source === code).length), 0)

module.exports = { ADDED_TOPICS, ADDITIONS, BATCH, CALCULATION, CALCULATIONS, CONTEXT, CONTEXT_ADJUSTED, CONTEXT_ALIASES, CONTEXT_LIVE, COPIES,
  COURSE_COPIES, DAY, ESCAPES, FORMATS_MIGRATION, GUARDS_MIGRATION, FORMULAS, FORMULA_TOPIC_SWAP, GUIDES, GUIDE_ACTOR, GUIDE_UPDATES, LAW, LAW_IN_CALC,
  LAW_ON_SITE_COVER, PACKAGES, SOURCE_DIR, SUPERSEDED, TEST, THEORY, THEORY_ACTOR, THEORY_BARS, THEORY_DEDENT,
  THEORY_DIR_NAME, addedTopicCount, bankImports,
  nameFor }
