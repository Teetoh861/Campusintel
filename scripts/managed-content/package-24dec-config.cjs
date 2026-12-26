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

const EHRM_300 = { department: 'ehrm', level: '300-level', period: 'first-semester' }
/** A new course: its catalogue row and its one place on a course list, its title without her cover's code, its units where
 *  her cover gives them, and the length of its exam by the owner's rule (official-banks/decisions.cjs): 40 minutes where the
 *  bank has calculation questions, 30 otherwise. A 40-minute course is a calculation course for Campus Bot. */
const created = (catalogue, title, contentKey, minutes, units) => ({ catalogue: { id: `50000000-0000-4000-8000-000000000${catalogue}`, ...EHRM_300 },
  title, contentKey, minutes, ...(units ? { units } : {}) })

/** The courses, in the order of their migrations. `expected` are the counts of her files, and of what each course publishes.
 *  Minutes, each new bank read question by question: EHR301 has bargaining ranges and Chamberlain's bargaining power
 *  (EHR301-051, -054, -192, -193), EHR305 pay, pension and point plans (EHR305-026 to -028), EHR309 elasticities and present
 *  values (EHR309-074, -086), EHR311 absence, turnover and pay (EHR311-022, -128), so 40; EHR307 has none, so 30.
 *  `renumbered` (her id to the site's) and `reviewed` (lines of the site's guide her page no longer has as they were) are
 *  decisions about one course that the build would otherwise stop for. LAG-EHR313 is TAX-CM313 under EHRM's code: a catalogue course links one course only, so it is a copy that follows its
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
    reviewed: ['Insane and drunk persons: the contract is voidable', 'Agreement (express or implied): by deed, writing, orally or by conduct.',
      'Because the price must be money, a swap of goods (barter) is not a sale of goods.', 'Parties: often a dealer sells the goods to a finance company'] },
  { code: 'LAG-EHR313', stamp: '20261225150800', copyOf: 'TAX-CM313', ...created('185', 'Commercial/Business Law', 'commercial-business-law', 40) },
]

const nameFor = code => code.toLowerCase().replaceAll('-', '_')
const ruleName = course => `${PREFIX}_${nameFor(course.code)}`
const migrationFor = course => `${course.stamp}_${ruleName(course)}.sql`

module.exports = { ACTOR, COURSES, ENGINE_MIGRATION, PACKAGE, PREFIX, migrationFor, nameFor, ruleName }
