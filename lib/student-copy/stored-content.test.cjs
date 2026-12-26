// lib/student-copy/stored-content.test.cjs — The copy guard over stored study content: every overview, note (study guide
// topics included), theory question and model answer the migrations publish, checked against docs/student-copy.md rule
// 2. A word from rule 2 that is the course's own subject (a library database, AI as a technology) is allowed only as a
// reviewed exception below; any other match fails, and an exception that no longer matches anything fails too.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { BANNED } = require('./scan.cjs')

const root = path.join(__dirname, '../..')
const { contentLayers } = require(path.join(root, 'scripts/managed-content/layers.cjs'))
const { theory1DecPlan, theoryPlan } = require(path.join(root, 'scripts/managed-content/theory-packs.cjs'))

const STUDY_KINDS = ['course_overview', 'note', 'theory_question', 'model_answer', 'rubric']

// A theory item's fields, by the kinds of item that use the word (theory-packs.cjs source keys).
const THEORY_KEYS = { theory_question: 'theory:', model_answer: 'theory-answer:', rubric: 'theory-rubric:' }
const theory = (course, id, kinds, label, reason) => kinds.map(kind => ({ topic: `${course} ${kind} ${THEORY_KEYS[kind]}${id} `, label, reason }))

// Reviewed: the word is what the course teaches, not a description of CampusIntell.
const REVIEWED = [
  // Reviewed 8 Dec GST subject matter.
  { where: 'use-of-english course_overview course-overview .outcomes[4]', label: 'database', reason: 'the source outcome teaches library database use' },
  { where: 'use-of-english note guide-topic:10 .lessons[2].mustKnow[0].items[4].text[1].text', label: 'graded', reason: 'gradable adjectives, modified by very and fairly' },
  { where: 'use-of-english note guide-topic:13 .lessons[2].mustKnow[0].header[2][0].text', label: 'old Notes label', reason: "the owner's academic table column, not the product feature name" },
  { where: 'use-of-english note guide-topic:9 .lessons[2].mustKnow[0].header[1][0].text', label: 'old Notes label', reason: "the owner's academic table column, not the product feature name" },
  { where: 'international-organisational-behaviour course_overview course-overview .body', label: 'AI', reason: 'AI as a future trend in the course' },
  { where: 'international-organisational-behaviour course_overview course-overview .topics[13].description', label: 'AI', reason: 'the topic title' },
  { where: 'bua218 course_overview course-overview .examFocus[10]', label: 'AI', reason: 'AI as a green-management technology' },
  // GST 111's library and search topics teach students to use library databases and the library's servers. A topic
  // entry covers every field of that topic.
  ...[13, 14].map(n => ({ topic: `use-of-english note guide-topic:${n} `, label: 'database',
    reason: 'library and search databases' })),
  // The other study guides. Each word below is the subject being taught, read in its sentence.
  ...[1, 4].map(n => ({ topic: `introduction-actuarial-science note guide-topic:${n} `, label: 'database',
    reason: 'the databases an actuary keeps for pricing' })),
  { topic: 'principles-business-administration note guide-topic:6 ', label: 'AI', reason: "a case-study company's focus on AI" },
  { topic: 'principles-business-administration note guide-topic:10 ', label: 'database',
    reason: "a firm's customer database in a cyber-security example" },
  { topic: 'entrepreneurship-innovation note guide-topic:2 ', label: 'self-assessment',
    reason: "the entrepreneur's five self-assessment questions, a trait checklist the course teaches" },
  { topic: 'entrepreneurship-innovation note guide-topic:7 ', label: 'AI', reason: 'AI as a technology trend for new ventures' },
  { topic: 'elements-banking note guide-topic:5 ', label: 'database', reason: "the Central Bank's microfinance institution database" },
  { topic: 'business-statistics-1 note guide-topic:1 ', label: 'database', reason: 'business database services as a source of data' },
  { topic: 'mathematics-business note guide-topic:7 ', label: 'AI', reason: 'the matrix identity AI = IA = A' },
  { topic: 'marketing-communication note guide-topic:3 ', label: 'database', reason: 'a customer database in direct marketing' },
  { topic: 'marketing-communication note guide-topic:4 ', label: 'Early Access',
    reason: 'early access to a new product, given to opinion leaders in the two-step flow' },
  { topic: 'managerial-economics note guide-topic:3 ', label: 'AI', reason: 'AI as a technology factor in market analysis' },
  { topic: 'legal-methods-1 note guide-topic:9 ', label: 'database', reason: 'legal research databases' },
  // Ready Materials batch 2 (28 Nov 2026).
  { topic: 'life-assurance note guide-topic:10 ', label: 'database',
    reason: "a life office's customer and policy database, in the topic on information technology in life assurance" },
  { topic: 'labour-history note guide-topic:6 ', label: 'AI', reason: 'automation and AI as a change in the world of work' },
  { topic: 'international-labour-institutions note guide-topic:5 ', label: 'AI',
    reason: 'AI among the emerging issues for international labour standards' },
  // Ready Materials batch 3, the final banks' guides and the updated guides (28 Nov 2026).
  // AMS 103 Introduction to Computer: servers, databases and AI are the subject of the course.
  ...[[1, 'server'], [2, 'AI'], [4, 'AI'], [4, 'database'], [4, 'server'], [5, 'database'], [5, 'server'], [6, 'database'],
    [9, 'server'], [10, 'AI'], [10, 'database'], [10, 'server']].map(([n, label]) => ({ topic: `introduction-computer note guide-topic:${n} `,
    label, reason: 'computer systems, networks, the web and application packages, as the course teaches them' })),
  // FIN-CM 215 Applications of Computer in Finance: the computers, databases and systems finance runs on.
  ...[[1, 'AI'], [1, 'database'], [1, 'server'], [2, 'database'], [2, 'server'], [3, 'database'], [5, 'database'], [5, 'server'],
    [8, 'database']].map(([n, label]) => ({ topic: `applications-computer-finance note guide-topic:${n} `, label,
    reason: 'computer hardware, databases and information systems in finance' })),
  { topic: 'essentials-supply-chain-management note guide-topic:8 ', label: 'AI', reason: 'AI among supply chain technologies' },
  { topic: 'essentials-supply-chain-management note guide-topic:8 ', label: 'database', reason: 'the ERP system and its database' },
  { topic: 'operations-management note guide-topic:5 ', label: 'database', reason: 'the ERP system and its database' },
  { topic: 'introduction-procurement-1 note guide-topic:9 ', label: 'database', reason: 'a national database of standard prices' },
  { topic: 'project-quality-management-procurement note guide-topic:4 ', label: 'self-assessment',
    reason: 'self-assessment against quality award criteria' },
  { topic: 'human-resource-planning-administration note guide-topic:5 ', label: 'database', reason: 'the HR information system database' },
  { topic: 'human-resource-planning-administration note guide-topic:9 ', label: 'self-assessment',
    reason: "the employee's self-assessment in career planning" },
  { topic: 'industrial-organisational-behaviour note guide-topic:1 ', label: 'graded', reason: 'a system of roles graded by authority' },
  { topic: 'public-sector-human-resource-management note guide-topic:1 ', label: 'graded',
    reason: 'the Public Service Commission recruited, graded and disciplined civil servants' },
  { topic: 'public-sector-human-resource-management note guide-topic:10 ', label: 'database', reason: 'the central payroll database' },
  { topic: 'elements-labour-management-relations note guide-topic:6 ', label: 'unverified',
    reason: 'the grapevine carries unverified information' },
  { topic: 'elements-labour-management-relations note guide-topic:6 ', label: 'old Notes label',
    reason: 'a table column headed "Notes" in the directions of communication' },
  { topic: 'introduction-insurance note guide-topic:3 ', label: 'graded', reason: 'premiums graded by age, in insurance history' },
  { topic: 'introduction-sociology-1 note guide-topic:7 ', label: 'AI', reason: 'AI in technology and society' },
  ...[6, 7, 11].map(n => ({ topic: `property-pecuniary-insurance-1 note guide-topic:${n} `, label: 'AI',
    reason: 'AI and data analytics in underwriting and claims' })),
  { topic: 'risk-management-1 note guide-topic:1 ', label: 'graded', reason: 'risk can be graded, hazard cannot' },
  ...[5, 10].map(n => ({ topic: `risk-management-1 note guide-topic:${n} `, label: 'server', reason: 'a server room or backup server as a risk example' })),
  { topic: 'risk-management-1 note guide-topic:6 ', label: 'self-assessment', reason: 'control self-assessment, a risk identification method' },
  { topic: 'risk-management-1 note guide-topic:7 ', label: 'database', reason: 'statistical databases for quantitative risk analysis' },
  { topic: 'introduction-taxation-1 note guide-topic:7 ', label: 'self-assessment', reason: 'self-assessment, a class of tax assessment' },
  { topic: 'business-taxation-1 note guide-topic:11 ', label: 'self-assessment', reason: 'the self-assessment return a company files' },
  { topic: 'introduction-taxation-1 model_answer theory-answer:TAX-CM212-T039 ', label: 'self-assessment',
    reason: 'self-assessment, a class of tax assessment (the calculations update of 20 Dec 2026)' },
  // Ready Materials batches 5 and 6 (29 Nov 2026).
  { topic: 'research-methods-finance note guide-topic:14 ', label: 'not verified',
    reason: 'knowledge from authority is non-scientific because the reader has not verified it' },
  ...[14, 3, 7, 4].map(n => ({ topic: `research-methods-finance note guide-topic:${n} `, label: 'database',
    reason: 'research databases (JSTOR, ScienceDirect) and building a database in research' })),
  // LAG-FIN343's topic 6 spoke of a model answer until the final pack (30 Nov 2026) reworded it.
  { topic: 'management-financial-institutions note guide-topic:11 ', label: 'database', reason: "data and databases among a bank's IT resources" },
  { topic: 'management-theory note guide-topic:12 ', label: 'database', reason: 'databases as explicit knowledge' },
  ...[1, 2, 8].map(n => ({ topic: `e-commerce note guide-topic:${n} `, label: 'AI', reason: 'AI among e-commerce technologies and trends' })),
  ...[3, 4, 6].map(n => ({ topic: `e-commerce note guide-topic:${n} `, label: 'server', reason: 'web servers in e-commerce infrastructure and security' })),
  { topic: 'e-commerce note guide-topic:4 ', label: 'model answer', reason: 'a business model answers who, what and how' },
  { topic: 'e-commerce note guide-topic:6 ', label: 'database', reason: 'customer databases in e-commerce security' },
  { topic: 'financial-management note guide-topic:2 ', label: 'AI', reason: 'AI in fintech, the changing focus of finance' },
  ...[1, 2, 3, 5, 9, 11].map(n => ({ topic: `motor-insurance note guide-topic:${n} `, label: 'database',
    reason: 'the Nigerian Insurance Industry Database (NIID) and the UK Motor Insurance Database' })),
  // The owner's final pack (30 Nov 2026): her new guides' topics.
  { topic: 'innovation-management note guide-topic:5 ', label: 'Early Access', reason: "a broker's early access to information across a structural hole" },
  { topic: 'innovation-management note guide-topic:9 ', label: 'database', reason: 'databases as tools for explicit knowledge' },
  { topic: 'labour-administration-inspection note guide-topic:12 ', label: 'self-assessment', reason: 'self-assessment tools labour inspectorates give employers' },
  { topic: 'labour-administration-inspection note guide-topic:12 ', label: 'database', reason: "an inspectorate's database of registrations and accidents" },
  { topic: 'consumer-behaviour note guide-topic:6 ', label: 'database', reason: 'direct (database) marketers among reference groups' },
  // And her theory: a question, its model answer or its rubric, each read in its sentence.
  ...theory('financial-management', 'BUA305-T004', ['model_answer'], 'AI', 'AI in fintech'),
  ...theory('innovation-management', 'BUA313-T011', ['model_answer'], 'Early Access', "a broker's early access to information across a structural hole"),
  ...theory('innovation-management', 'BUA313-T025', ['model_answer'], 'database', 'databases as knowledge repositories'),
  ...theory('applications-computer-finance', 'FIN-CM215-T001', ['model_answer'], 'database', "a bank's database in a worked example of computer processing"),
  ...theory('applications-computer-finance', 'FIN-CM215-T002', ['model_answer'], 'AI', 'AI systems in the generations of computers'),
  ...theory('applications-computer-finance', 'FIN-CM215-T002', ['model_answer'], 'database', 'database packages among fourth-generation languages'),
  ...theory('applications-computer-finance', 'FIN-CM215-T003', ['model_answer'], 'server', 'bank servers as digital computers'),
  ...theory('applications-computer-finance', 'FIN-CM215-T005', ['theory_question', 'model_answer', 'rubric'], 'database',
    'databases and database management systems, the topic examined'),
  ...['FIN-CM215-T007', 'FIN-CM215-T013', 'FIN-CM215-T023'].flatMap(id => theory('applications-computer-finance', id, ['model_answer'], 'database',
    'databases in inventory, management information and transaction processing systems')),
  ...theory('management-financial-institutions', 'FIN-CM315-T029', ['model_answer'], 'database', "databases among a bank's IT components"),
  ...theory('life-assurance', 'INS-CM203-T029', ['theory_question', 'model_answer', 'rubric'], 'database', "a life office's central database, the topic examined"),
  ...theory('risk-management-1', 'INS301-T012', ['theory_question', 'model_answer'], 'server', 'a server room without backup power in a risk description'),
  ...theory('risk-management-1', 'INS301-T015', ['theory_question', 'model_answer'], 'self-assessment', 'control self-assessment, a risk identification technique'),
  ...theory('risk-management-1', 'INS301-T017', ['model_answer'], 'database', 'statistical databases for quantitative risk analysis'),
  ...theory('risk-management-1', 'INS301-T025', ['model_answer'], 'server', 'a backup server as risk duplication'),
  ...theory('property-pecuniary-insurance-1', 'INS303-T021', ['model_answer'], 'AI', 'data analytics and AI against claims fraud'),
  ...theory('property-pecuniary-insurance-1', 'INS303-T032', ['theory_question'], 'server', 'cloud servers in a cyber insurance case'),
  ...theory('property-pecuniary-insurance-1', 'INS303-T033', ['model_answer'], 'AI', 'AI in underwriting and fraud detection'),
  ...[['INS307-T001', ['model_answer']], ['INS307-T003', ['model_answer']], ['INS307-T006', ['model_answer']],
    ['INS307-T007', ['theory_question', 'model_answer', 'rubric']], ['INS307-T013', ['theory_question', 'model_answer']],
    ['INS307-T022', ['model_answer']], ['INS307-T029', ['model_answer']]].flatMap(([id, kinds]) => theory('motor-insurance', id, kinds,
    'database', 'the Nigerian Insurance Industry Database (NIID) and the UK Motor Insurance Database')),
  ...theory('labour-administration-inspection', 'LAG-EHR215-T033', ['model_answer'], 'self-assessment', 'self-assessment tools labour inspectorates give employers'),
  ...theory('research-methods-finance', 'LAG-FIN321-T001', ['model_answer'], 'not verified', 'knowledge from authority is non-scientific because the reader has not verified it'),
  ...['LAG-FIN321-T002', 'LAG-FIN321-T004', 'LAG-FIN321-T020'].flatMap(id => theory('research-methods-finance', id, ['model_answer'], 'database',
    'research databases and building a database in research')),
  // BUA303's, BUA310's and BUA319's theory (owner, 1 Dec 2026).
  ...theory('management-theory', 'BUA303-T033', ['model_answer'], 'database', 'databases as explicit knowledge'),
  ...theory('e-commerce', 'BUA319-T008', ['model_answer'], 'server', 'servers in the infrastructure of the digital economy'),
  ...theory('e-commerce', 'BUA319-T012', ['theory_question', 'model_answer', 'rubric'], 'server', 'the web server and client/server architecture, the topic examined'),
  ...theory('e-commerce', 'BUA319-T017', ['model_answer'], 'database', 'SQL injection into a website\'s database, a security threat'),
  ...theory('e-commerce', 'BUA319-T018', ['model_answer'], 'server', 'client and server computers in SSL and TLS encryption'),
  ...theory('e-commerce', 'BUA319-T023', ['model_answer'], 'AI', 'AI and personalised pricing among e-commerce ethics issues'),
  // Her theory of 1 Dec 2026. Each word is what the course teaches, read in its sentence.
  ...theory('introduction-taxation-1', 'TAX-CM212-T020', ['theory_question', 'model_answer', 'rubric'], 'self-assessment',
    'self-assessment of tax under the Nigeria Tax Administration Act 2025, the topic examined'),
  ...theory('business-taxation-1', 'TAX-CM213-T032', ['theory_question', 'model_answer'], 'self-assessment',
    'the self-assessment return a company files under section 11 of the Nigeria Tax Administration Act 2025'),
  ...theory('business-taxation-1', 'TAX-CM213-T033', ['theory_question', 'model_answer', 'rubric'], 'self-assessment',
    'self-assessment of tax under section 34 of the Nigeria Tax Administration Act 2025, the topic examined'),
  ...theory('human-resource-planning-administration', 'EHR201-T014', ['model_answer'], 'database',
    'the databases of an HR information system, the topic examined'),
  ...theory('human-resource-planning-administration', 'EHR201-T025', ['model_answer'], 'self-assessment',
    "an employee's self-assessment in career planning"),
  ...theory('public-sector-human-resource-management', 'EHR207-T003', ['model_answer'], 'graded',
    'the Public Service Commission recruited, graded and disciplined civil servants'),
  ...theory('public-sector-human-resource-management', 'EHR207-T028', ['model_answer'], 'database',
    "IPPIS, the government's central computerised payroll database"),
  // The owner's package of 24 Dec 2026: the words its courses teach.
  { topic: "compensation-benefit-management course_overview course-overview ", label: 'graded',
    reason: "graded salary structures, which the course teaches" },
  { topic: "compensation-benefit-management note guide-topic:10 ", label: 'graded',
    reason: "graded and broad-band salary structures" },
  { topic: "compensation-benefit-management model_answer theory-answer:EHR305-T015 ", label: 'graded',
    reason: "the graded salary structure the question asks for" },
  { topic: "compensation-benefit-management rubric theory-rubric:EHR305-T015 ", label: 'graded',
    reason: "graded against broad-band structures" },
  { topic: "comparative-human-resource-management-employment-relations note guide-topic:11 ", label: 'AI',
    reason: "AI and automation in the future of work" },
  { topic: "human-resource-information-systems note guide-topic:1 ", label: 'database',
    reason: "the database an HR information system is built on" },
  { topic: "human-resource-information-systems note guide-topic:1 ", label: 'server',
    reason: "servers among the hardware of an HR information system" },
  { topic: "human-resource-information-systems note guide-topic:7 ", label: 'database',
    reason: "IPPIS, the federal government's payroll and personnel database" },
  { topic: "human-resource-information-systems note guide-topic:8 ", label: 'database',
    reason: "a job database for managers" },
  { topic: "human-resource-information-systems note guide-topic:11 ", label: 'graded',
    reason: "examination results as an example of assessing and developing" },
  { topic: "human-resource-information-systems note guide-topic:12 ", label: 'AI',
    reason: "AI features of HR software" },
  { topic: "human-resource-information-systems model_answer theory-answer:EHR311-T001 ", label: 'database',
    reason: "the database an HR information system is built on" },
  { topic: "human-resource-information-systems model_answer theory-answer:EHR311-T002 ", label: 'database',
    reason: "database software among the elements of an HR information system" },
  { topic: "human-resource-information-systems model_answer theory-answer:EHR311-T002 ", label: 'server',
    reason: "servers among the hardware of an HR information system" },
  { topic: "human-resource-information-systems model_answer theory-answer:EHR311-T012 ", label: 'database',
    reason: "IPPIS, the federal government's payroll and personnel database" },
  { topic: "introduction-sociology-1 note guide-topic:7 ", label: 'unverified',
    reason: "gossip as spreading unverified information about others" },
  { topic: "introduction-sociology-1 model_answer theory-answer:SOC101-T015 ", label: 'AI',
    reason: "job loss through automation and AI, a problem of technology" },
  { topic: "entrepreneurship-innovation theory_question theory:ENT211-T004 ", label: 'self-assessment',
    reason: "the entrepreneur's self-assessment profile the course teaches" },
  { topic: "entrepreneurship-innovation model_answer theory-answer:ENT211-T004 ", label: 'self-assessment',
    reason: "the entrepreneur's self-assessment profile the course teaches" },
]

/** Every published text with where it is stored: course, kind, source key and field path. */
let stored = null
function storedTexts() {
  return (stored ??= readStoredTexts())
}
function readStoredTexts() {
  // Every guide, those imported after the owner content rule too, on the banks of every layer.
  const { manifest, revisions, allGuides: guides, plans, copies, later, updates, replacements, finalPack, pack1Dec } = contentLayers()
  const slug = Object.fromEntries(manifest.courses.map(course => [course.courseId, course.slug]))
  const published = new Map()
  for (const item of manifest.items.filter(item => STUDY_KINDS.includes(item.kind))) {
    published.set(item.itemId, { course: slug[item.courseId], kind: item.kind, sourceKey: item.sourceKey, payload: item.payload })
  }
  for (const revision of revisions) published.get(revision.itemId).payload = revision.after
  for (const guide of guides) {
    // A guide revises the course's overview or, for a course without one, creates it; the notes it replaces are no
    // longer published.
    // A guide on a course the owner content rule emptied (LAG-BUA221, 30 Nov 2026) has no overview of its own.
    if (guide.overview?.create) {
      published.set(guide.overview.itemId, { course: guide.slug, kind: 'course_overview', sourceKey: 'course-overview', payload: guide.overview.after })
    } else if (guide.overview) published.get(guide.overview.itemId).payload = guide.overview.after
    for (const retired of guide.retire) published.delete(retired.itemId)
    for (const entry of [...guide.notes, ...guide.theory, ...guide.theory.map(question => question.answer)]) {
      published.set(entry.itemId, { course: guide.slug, kind: entry.kind, sourceKey: entry.sourceKey, payload: entry.payload })
    }
  }
  // A bank replacement or revision publishes its course's guide notes again, their buttons on the new bank's topics.
  for (const note of later.filter(plan => !plan.v2).flatMap(plan => plan.relink?.notes ?? [])) published.get(note.itemId).payload = note.payload
  // The owner's guide updates (28 Nov 2026) publish their notes' and overviews' revision two.
  for (const item of updates) published.get(item.itemId).payload = item.after
  // The merged banks' revisions (29 Nov 2026) relink guide notes after the updates; a copy's notes are its source's text.
  for (const note of later.filter(plan => plan.v2).flatMap(plan => plan.relink?.notes ?? [])) {
    if (published.has(note.itemId)) published.get(note.itemId).payload = note.payload
  }
  // A guide that takes the place of a whole guide on the site (30 Nov 2026): the notes it replaces are no longer published,
  // its own are, and the overview publishes its next revision. A copy's is its source's text, as above.
  for (const plan of replacements.filter(entry => !entry.copyOf)) {
    for (const row of plan.retire) published.delete(row.itemId)
    for (const note of plan.notes) published.set(note.itemId, { course: plan.slug, kind: 'note', sourceKey: note.sourceKey, payload: note.payload })
    published.get(plan.overview.itemId).payload = plan.overview.after
  }
  // The owner's final pack (30 Nov 2026): each topic and home page she changed publishes its next revision (a copy's is its
  // source's text, as above), and her theory: each question, its model answer and its rubric (a copy's is its source's).
  for (const item of finalPack.items.filter(entry => !entry.copyOf)) published.get(item.itemId).payload = item.after
  const finalTheory = theoryPlan([...plans, ...copies, ...later])
  for (const course of finalTheory.courses.filter(entry => !entry.copyOf)) {
    for (const item of course.items) published.set(item.itemId, { course: course.slug, kind: item.kind, sourceKey: item.sourceKey, payload: item.payload })
  }
  // Her pack of 1 Dec 2026: each topic she changed publishes its next revision, and her theory of that day, new and revised
  // (a copy's is its source's text, as above).
  for (const item of pack1Dec.items.filter(entry => !entry.copyOf)) published.get(item.itemId).payload = item.after
  const theory1Dec = theory1DecPlan([...plans, ...copies, ...later], finalTheory)
  for (const course of theory1Dec.courses.filter(entry => !entry.copyOf)) {
    for (const item of course.items) published.set(item.itemId, { course: course.slug, kind: item.kind, sourceKey: item.sourceKey, payload: item.payload })
  }
  for (const row of theory1Dec.revisions) published.get(row.itemId).payload = row.after
  const batch8 = require(path.join(root, 'scripts/managed-content/ins-cm201-2dec.cjs'))
  const layers = contentLayers()
  const tp = require(path.join(root, 'scripts/managed-content/theory-packs.cjs'))
  const baseline = tp.publishedWithTheory1Dec(tp.publishedWithTheory(layers.after, finalTheory), theory1Dec)
  const replacement = batch8.replacementPlan(layers, baseline)
  for (const row of [...replacement.guide.items, ...replacement.theory.items]) published.set(row.itemId,
    { course: 'law-tort', kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
  // Her BUA305 correction of 6 Dec 2026: Topic 3's note and T006's suggested answer publish their next revision.
  const batch9 = require(path.join(root, 'scripts/managed-content/bua305-6dec.cjs'))
  const correction = batch9.correctionPlan(layers, batch8.publishedWithReplacement(baseline, replacement))
  for (const row of [...correction.guide.items, ...correction.theory.items]) published.get(row.itemId).payload = row.after
  // Her LAG-FIN343 update of 10 Dec 2026: five notes publish their next revision, with her new lessons, and her seven new
  // theory questions are published with their suggested answers and rubrics.
  const batch10 = require(path.join(root, 'scripts/managed-content/lag-fin343-10dec.cjs'))
  const update = batch10.updatePlan(layers, batch9.publishedWithCorrection(batch8.publishedWithReplacement(baseline, replacement), correction))
  for (const row of update.guide.items) published.get(row.itemId).payload = row.after
  for (const row of update.theory.items) published.set(row.itemId,
    { course: 'econometrics-finance', kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
  const batch11 = require(path.join(root, 'scripts/managed-content/new-courses-13dec.cjs'))
  for (const course of batch11.theoryPlan([...plans, ...copies, ...later]).courses) {
    for (const row of course.items) published.set(row.itemId,
      { course: course.slug, kind: row.kind, sourceKey: row.sourceKey, payload: row.payload })
  }
  // Current handoff publications.
  const handoff = require(path.join(root, 'scripts/managed-content/handoff-8dec.cjs'))
  const handoffBefore = handoff.priorState(layers)
  const handoffPlan = handoff.updatePlan(layers, handoffBefore)
  const handoffAfter = handoff.publishedWithUpdate(handoffBefore, handoffPlan)
  const handoffCourses = new Set(handoffPlan.layers.map(layer => layer.contentKey))
  for (const [id, row] of published) if (handoffCourses.has(row.course)) published.delete(id)
  for (const course of handoffAfter.courses.filter(c => handoffCourses.has(c.slug) && !handoffPlan.layers.find(l => l.courseId === c.courseId)?.code.match(/^(ACS317)$/))) {
    for (const kind of STUDY_KINDS) for (const row of course.kinds[kind]) published.set(row.itemId,
      { course: course.slug, kind: row.kind, sourceKey: row.sourceKey, payload: row.payload })
  }
  // Part A of the rest of the owner's update of 13 Dec 2026: the LAG-BUA111 and LAG-FIN343 topics she changed, LAG-BUA111's
  // home page and four LAG-FIN343 theory questions publish their next revision, and BUA201, BUA205 and ACC-CM303 their first
  // theory.
  const batch12 = require(path.join(root, 'scripts/managed-content/update-13dec-a.cjs'))
  const afterBatch10 = batch10.publishedWithUpdate(batch9.publishedWithCorrection(batch8.publishedWithReplacement(baseline, replacement), correction), update)
  const update13A = batch12.updatePlan(layers, batch11.publishedWithPacks(afterBatch10, [...plans, ...copies, ...later]), update)
  for (const layer of batch12.layersOf(update13A)) {
    for (const row of layer.items) published.set(row.itemId, { course: layer.slug, kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
  }
  // The owner's calculations update of 20 Dec 2026: the topics, home pages and theory it adds or revises.
  const calc20 = require(path.join(root, 'scripts/managed-content/calc-20dec.cjs'))
  const after13A = batch12.publishedAfterAll(layers)
  const update20 = calc20.updatePlan(layers, after13A, handoffPlan)
  for (const layer of calc20.layersOf(update20)) {
    for (const row of layer.items) published.set(row.itemId, { course: layer.contentKey, kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
  }
  // The owner's package of 24 Dec 2026: every topic, home page and theory item it adds or revises.
  const package24 = require(path.join(root, 'scripts/managed-content/package-24dec.cjs'))
  for (const course of package24.packagePlan(calc20.publishedWithUpdate(after13A, update20)).courses) {
    for (const row of course.items.filter(entry => STUDY_KINDS.includes(entry.kind))) {
      if (row.retire) published.delete(row.itemId)
      else published.set(row.itemId, { course: course.contentKey, kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
    }
  }
  const texts = []
  const walk = (value, where) => {
    if (typeof value === 'string') texts.push({ where, text: value })
    else if (Array.isArray(value)) value.forEach((entry, index) => walk(entry, `${where}[${index}]`))
    else if (value && typeof value === 'object') for (const [key, entry] of Object.entries(value)) walk(entry, `${where}.${key}`)
  }
  for (const item of published.values()) walk(item.payload, `${item.course} ${item.kind} ${item.sourceKey} `)
  return { texts, guides }
}

test('no stored study text uses a word or phrase from rule 2, except reviewed subject matter', () => {
  const { texts } = storedTexts()
  assert.ok(texts.length > 1000, 'the stored texts were found')
  const hits = []
  for (const { where, text } of texts) {
    for (const banned of BANNED) {
      if (banned.pattern.test(text)) hits.push({ where: where.replace(/ \./, ' .'), label: banned.label })
    }
  }
  const covers = (entry, hit) => entry.label === hit.label
    && (entry.where !== undefined ? entry.where === hit.where : hit.where.startsWith(entry.topic))
  assert.deepEqual(hits.filter(hit => !REVIEWED.some(entry => covers(entry, hit))).map(hit => `${hit.where} [${hit.label}]`), [],
    'unreviewed matches')
  assert.deepEqual(REVIEWED.filter(entry => !hits.some(hit => covers(entry, hit))).map(entry => entry.where ?? entry.topic), [],
    'stale reviewed exceptions')
})

test('imported study guides store no talk about the guide, its arrows or its practice markers', () => {
  const { guides } = storedTexts()
  for (const guide of guides) {
    const text = JSON.stringify([guide.notes, guide.theory, guide.overview?.after ?? null])
    assert.doesNotMatch(text, /\[\[NUDGE|Practise this topic|Study Guide by CampusIntell|How to use this guide/, guide.code)
    assert.doesNotMatch(JSON.stringify(guide.overview?.after ?? null), /this guide/i, guide.code)
  }
})
