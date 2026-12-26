// scripts/managed-content/package-24dec-config.cjs — The owner's full content package of 24 Dec 2026 (96 courses), and the
// courses of it built so far. Each course is one migration, which holds all of it: its catalogue row where it is new, its
// questions, guide, home page and theory. Later courses are added to COURSES; the tools (package-24dec-*.cjs) are the same.

/** Her package as she sent it. The importer reads nothing else, and only while its SHA-256 is this. */
const PACKAGE = { sha256: '544db215258ae7529c26c85dc7ea89cf004028cd278e40ca27b1f6fa16c8b442',
  root: 'CampusIntell Corrected Courses for Eniola 24 Dec 2026' }
/** Marks what these migrations wrote. Never an Auth account. */
const ACTOR = '00000000-0000-4000-8000-000000000081'
const PREFIX = 'package_24dec'
const ENGINE_MIGRATION = '20261225150000_package_24dec_engine.sql'
/** The publisher again, able to take a guide topic off a course as well (FIN101's, whose lessons its topic 5 now has). */
const RETIRE_MIGRATION = '20261226060000_package_24dec_retire.sql'

const EHRM_300 = { department: 'ehrm', level: '300-level', period: 'first-semester' }
/** A new course: its catalogue row and its one place on a course list, its title without her cover's code, its units where
 *  her cover gives them, and the length of its exam by the owner's rule (official-banks/decisions.cjs): 40 minutes where the
 *  bank has calculation questions, 30 otherwise. A 40-minute course is a calculation course for Campus Bot. */
const created = (catalogue, title, contentKey, minutes, units) => ({ catalogue: { id: `50000000-0000-4000-8000-000000000${catalogue}`, ...EHRM_300 },
  title, contentKey, minutes, ...(units ? { units } : {}) })

/** Her theory ids 001 on, where the site numbers the same questions after its first ones, under its own code. */
const renumbered = (count, hers, site, after) => Object.fromEntries(Array.from({ length: count }, (_, index) => {
  const id = (code, number) => `${code}-T${String(number).padStart(3, '0')}`
  return [id(hers, index + 1), id(site, index + 1 + after)]
}))

/** The courses, in the order of their migrations. `expected` are the counts of her files, and of what each course publishes.
 *  Minutes, each new bank read question by question: EHR301 has bargaining ranges and Chamberlain's bargaining power
 *  (EHR301-051, -054, -192, -193), EHR305 pay, pension and point plans (EHR305-026 to -028), EHR309 elasticities and present
 *  values (EHR309-074, -086), EHR311 absence, turnover and pay (EHR311-022, -128), so 40; EHR307 has none, so 30.
 *  `renumbered` (her id to the site's) and `reviewed` (lines of the site's guide her page no longer has as they were) are
 *  decisions about one course that the build would otherwise stop for; so are `theoryRenumbered`, the same for theory, and:
 *    siteLessons    lessons whose text on the site stays, because her file differs from it and records no change;
 *    siteLines      lines of a lesson that stay for the same reason, by their opening words (the site's, then hers where they differ);
 *    label          a label of the site's that she removes wherever it stands;
 *    joined         a theory answer's lines that her export broke, as the site has them;
 *    said           changes her record describes, or quotes in part, each read against the site: her id and the field;
 *    from, retired  her guide has fewer topics: which of the site's topics each of hers revises, where the number is another,
 *                   and each topic taken off the site with the one of hers that has its lessons and its questions;
 *    titles         the site's names of topics, kept where her guide's differ and her questions use the site's;
 *    formulaTopics  the names her formulas give the topics, in order.
 *  A copy the site has already (FIN-CM101, LAG-PRM109) takes every change of its source. LAG-EHR313 is TAX-CM313 under EHRM's code: a catalogue course links one course only, so it is a copy that follows its
 *  source, as ACS213 follows LAG-ACS213. */
const COURSES = [
  { code: 'EHR301', stamp: '20261225150100', ...created('180', 'Collective Bargaining and Negotiation Skills', 'collective-bargaining-negotiation-skills', 40, 2),
    expected: { questions: 218, theory: 24, topics: 14 } },
  { code: 'EHR305', stamp: '20261225150200', ...created('181', 'Compensation and Benefit Management', 'compensation-benefit-management', 40, 2),
    expected: { questions: 209, theory: 21, topics: 12, formulas: 26 } },
  { code: 'EHR307', stamp: '20261225150300', ...created('182', 'Comparative Human Resource Management and Employment Relations',
    'comparative-human-resource-management-employment-relations', 30, 2), expected: { questions: 200, theory: 17, topics: 11 } },
  { code: 'EHR309', stamp: '20261225150400', ...created('183', 'Labour Market Analysis and Employability Skills', 'labour-market-analysis-employability-skills', 40),
    expected: { questions: 200, theory: 18, topics: 13, formulas: 29 } },
  { code: 'EHR311', stamp: '20261225150500', ...created('184', 'Human Resource Information Systems', 'human-resource-information-systems', 40, 2),
    expected: { questions: 200, theory: 17, topics: 12 } },
  { code: 'EHR303', stamp: '20261225150600', contentKey: 'conflict-management-workplace', expected: { questions: 226, theory: 15, topics: 12 } },
  { code: 'TAX-CM313', stamp: '20261225150700', contentKey: 'business-law-1-mercantile-law', expected: { questions: 357, theory: 34, topics: 8 },
    // Read side by side, 25 Dec 2026: her page keeps each of these lines and says more in it.
    reviewed: ['Insane and drunk persons: the contract is voidable',
      'Because the price must be money, a swap of goods (barter) is not a sale of goods.', 'Parties: often a dealer sells the goods to a finance company'] },
  { code: 'LAG-EHR313', stamp: '20261225150800', copyOf: 'TAX-CM313', ...created('185', 'Commercial/Business Law', 'commercial-business-law', 40) },
  // The 100 Level, GST and ENT211 courses, all on the site before the package.
  { code: 'ACC101', stamp: '20261226060100', contentKey: 'introduction-financial-accounting-1', expected: { questions: 689, theory: 15, topics: 8, formulas: 45 } },
  { code: 'ACC121', stamp: '20261226060200', contentKey: 'introduction-cost-accounting', expected: { questions: 0, theory: 2, topics: 11 },
    // Her Guide Lesson 4.3 record: the balance after the issue is what was there less what was issued.
    reviewed: ['Balance 900 bags; carrying the average unrounded', 'After Jun 22: 1,600 bags, ₦39,085.71'] },
  { code: 'ACS101', stamp: '20261226060300', contentKey: 'introduction-actuarial-science', expected: { questions: 689, theory: 7, topics: 7 } },
  { code: 'AMS101', stamp: '20261226060400', contentKey: 'principles-management', expected: { questions: 2204, theory: 15, topics: 10 } },
  { code: 'AMS103', stamp: '20261226060500', contentKey: 'introduction-computer', expected: { questions: 1252, theory: 8, topics: 10, formulas: 16 } },
  { code: 'BUA101', stamp: '20261226060600', contentKey: 'introduction-business-1', expected: { questions: 389, theory: 10, topics: 10 },
    // Her records G03, G06, G07, G09, G15 and G16, and items of her guide fix list; each line of hers says the same or more.
    reviewed: ['Importance: identifying opportunities and threats', 'Plc means public limited company',
      'When a question asks why small businesses are important', 'Chain of command: the line of authority', 'Other structures: functional',
      'Reinforcement theory: behaviour', 'When a question asks what is exchanged in EC'] },
  { code: 'ECO101', stamp: '20261226060700', contentKey: 'principles-economics-1', expected: { questions: 942, theory: 26, topics: 10, formulas: 42 },
    theoryRenumbered: renumbered(10, 'ECO101', 'ECO101', 16), said: ['LIVE-Q12 model answer'] },
  { code: 'ENT211', stamp: '20261226060800', contentKey: 'entrepreneurship-innovation', expected: { questions: 389, theory: 15, topics: 7 } },
  { code: 'FIN101', stamp: '20261226060900', contentKey: 'introduction-finance', expected: { questions: 455, theory: 36, topics: 7, formulas: 57 },
    // Her record "Study guide (whole)": her guide in the place of the site's. Topic 5 opens with the ratios' points too, and lessons and examples have their new numbers.
    reviewed: ['The three financial statements and what goes in each', '5 methods of analysis: horizontal', 'Horizontal % change',
      'The four groups of ratios with their other names', 'Worked example 6.1A', 'Worked example 6.2A', 'Worked example 6.3A', 'Worked example 6.4A',
      'Worked example 7.2A', 'Worked example 7.5A', 'Worked example 7.5B', 'Worked example 8.2A',
      'Limited liability is the advantage that exam options', 'Calculations come from Topics 3, 4, 5 and 6.'],
    theoryRenumbered: renumbered(12, 'FIN101', 'FIN-CM101', 24), said: ['FIN101-T006 theory question', 'FIN101-T008 theory question'], from: { 6: 7, 7: 8 }, retired: { 6: 5 },
    titles: { 3: 'Analysis of Risk in Financial Decision', 4: 'Foundation to Financial Mathematics', 6: 'Introduction to Financial Market', 7: 'Forms of a Business Firm' },
    formulaTopics: ['Overview of finance', 'Objective of a firm', 'Analysis of risk', 'Financial mathematics', 'Financial statement analysis', 'Financial markets', 'Forms of business firm'] },
  { code: 'FIN-CM101', stamp: '20261226061000', copyOf: 'FIN101', contentKey: 'introduction-finance-fin-cm101' },
  { code: 'GST102', stamp: '20261226061100', contentKey: 'philosophy-logic-science', expected: { questions: 55, theory: 0, topics: 7 },
    siteLessons: ['6.11'] },
  { code: 'GST111', stamp: '20261226061200', contentKey: 'use-of-english', expected: { questions: 1025, theory: 0, topics: 14 },
    // Her guide records, which name the items of her guide fix list; "Search strategies" (13.7) replaces "Also know: search techniques".
    reviewed: ['Acceptable: /klæp/', 'Disyllabic noun, long vowel or diphthong in final syllable', 'Noun-verb pairs: noun = first syllable',
      'Worked example (a summary keeps the main idea', 'Qualities: concise and emphatic', 'nice (once "foolish")', 'Prefixes go before the root.',
      'Free morphemes can stand alone', 'directive: command, invitation', 'Who\'s Who; Africa Who\'s Who', 'Also know: search techniques',
      'Boolean operators: AND joins terms', 'Truncation: an asterisk', 'Wildcard: a symbol such as ?', 'Phrase search: keywords placed',
      'Filtering is not a search technique', 'If a search brings too many results', 'GST exams are multiple choice'],
    said: ['LIVE-ROW-244 explanation'] },
  { code: 'GST112', stamp: '20261226061300', contentKey: 'nigerian-peoples-and-culture', expected: { questions: 163, theory: 0, topics: 15 } },
  { code: 'GST212', stamp: '20261226061400', contentKey: 'philosophy-logic-human-existence', expected: { questions: 144, theory: 0, topics: 15 }, label: 'ITA',
    // Items of her guide fix list, two bullets where the site has one line, and list numbers.
    reviewed: ['Quick check (in-text answers)', 'ITA (valid deductive)', 'History of African philosophy 4.', 'It arises in the West because God',
      'Western questions: does the mind exist'] },
  { code: 'INS101', stamp: '20261226061500', contentKey: 'introduction-insurance', expected: { questions: 497, theory: 33, topics: 11 },
    // Her Lesson 4.4 and 4.5 records: the sections of the Marine Insurance Act 1961, with the 2025 Act as an update.
    reviewed: ['Deviation (s.159)', 'states an agreed value of the subject matter', 'no value stated; the insurable value',
      'describes the insurance in general terms'],
    said: ['LIVE-Q22 model answer', 'LIVE-Q23 model answer', 'LIVE-Q23 rubric'],
    joined: { 'LIVE-Q07': [['insurance company in\n- **1921**.', 'insurance company in **1921**.'], ['**African Insurance Company**\n- **Limited**', '**African Insurance Company Limited**']] } },
  { code: 'LAG-BUA111', stamp: '20261226061600', contentKey: 'principles-marketing', expected: { questions: 934, theory: 10, topics: 10 },
    // Her record G07.
    reviewed: ['3 influence categories (course textbook)'] },
  { code: 'LAG-PRM109', stamp: '20261226061700', copyOf: 'LAG-BUA111', contentKey: 'principles-marketing-lag-prm109' },
  { code: 'LAG-BUA123', stamp: '20261226061800', contentKey: 'marketing-communication', expected: { questions: 516, theory: 0, topics: 8 },
    // Her record on the course outcomes: the four of the official course outline.
    reviewed: ['Identify and evaluate marketing communication techniques, and', 'Explain the marketing communication process and its models',
      'Plan marketing communications and choose the right mix', 'Explain the role of the source, message, receiver',
      'Explain the forms of business communication', 'Explain the place of social media', 'Apply marketing communication concepts'] },
  { code: 'LAG-BUA125', stamp: '20261226061900', contentKey: 'managerial-economics', expected: { questions: 572, theory: 8, topics: 8 } },
  { code: 'PRM101', stamp: '20261226062000', contentKey: 'introduction-procurement-1', expected: { questions: 180, theory: 0, topics: 10 } },
  { code: 'PSY-CM101', stamp: '20261226062100', contentKey: 'introduction-psychology', expected: { questions: 262, theory: 15, topics: 8 } },
  { code: 'PUL101', stamp: '20261226062200', contentKey: 'legal-methods-1', expected: { questions: 651, theory: 40, topics: 9 },
    // Case years, a quotation, a citation and examples the site corrected on 1 Dec 2026. Her notes say these files are as they were.
    siteLines: { '1.2': ['No one is above the law, even a military government'], '2.3': ['Formal justice is justified because it'], '2.5': ['Rule of law cases'],
      '3.1': [['Trap: "Procedural law"', 'Exam trap: "Procedural law"']], '5.5': ['R v Deputy Industrial Injuries Commissioner'], '7.5': ['Nafiu Rabiu v State'],
      '9.3': ['Square brackets [ ]', 'NWLR style'] },
    // Her T4 records: the Salomon misprint and the Child's Rights Act.
    reviewed: ['Salomon facts: Salomon sold his boot business', 'Government intervention in private arranging'] },
  { code: 'SOC101', stamp: '20261226062300', contentKey: 'introduction-sociology-1', expected: { questions: 537, theory: 15, topics: 7 } },
  { code: 'LAG-EHR113', stamp: '20261226062400', contentKey: 'principles-economics', expected: { questions: 136, theory: 0, topics: 10 } },
]

const nameFor = code => code.toLowerCase().replaceAll('-', '_')
const ruleName = course => `${PREFIX}_${nameFor(course.code)}`
const migrationFor = course => `${course.stamp}_${ruleName(course)}.sql`

module.exports = { ACTOR, COURSES, ENGINE_MIGRATION, PACKAGE, PREFIX, RETIRE_MIGRATION, migrationFor, nameFor, ruleName }
