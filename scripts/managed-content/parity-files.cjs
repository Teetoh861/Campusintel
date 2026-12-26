// scripts/managed-content/parity-files.cjs — The database tests that hold the published snapshot of every course, one a
// department, so that no generated file comes near GitHub's 100 MB limit. Every course is in exactly one of them: with the
// department that takes it, or its first in the owner's list where a few do; a copy with the department it was made for; and
// the courses every department takes in the shared file, which also holds the checks of the repository as a whole. A course
// that is not listed here stops the build, so none is ever left out of the snapshot.
const assert = require('node:assert/strict')
const path = require('node:path')

const TESTS = path.resolve(__dirname, '../../supabase/tests')
const PREFIX = 'repository_content_parity'
/** The most a parity file may hold: GitHub warns at 50 MB. A file that outgrows this is split again. */
const PARITY_FILE_LIMIT = 30_000_000

/** Each file and its courses, by content key. */
const PARITY_FILES = {
  shared: ['principles-management', 'introduction-computer', 'entrepreneurship-innovation', 'philosophy-logic-science',
    'use-of-english', 'nigerian-peoples-and-culture', 'philosophy-logic-human-existence'],
  accounting: ['introduction-financial-accounting-1', 'financial-accounting-1', 'corporate-governance-accounting-ethics',
    'financial-reporting-1', 'management-accounting', 'auditing-assurance-1', 'principles-economics-1',
    'introduction-microeconomics', 'introduction-macroeconomics', 'introduction-psychology', 'introduction-sociology-1',
    'introduction-finance-fin-cm101'],
  actuarial_science: ['introduction-actuarial-science', 'differential-calculus-actuarial-science',
    'mathematical-statistics-actuarial-science', 'introductory-actuarial-finance', 'economics-insurance-acs-cm207',
    'introduction-cost-accounting', 'business-statistics-1', 'mathematics-business'],
  business_administration: ['introduction-business-1', 'principles-business-administration',
    'principles-business-administration-2', 'quantitative-analysis-management', 'leadership-governance',
    'introduction-financial-management', 'bua218', 'management-theory', 'financial-management',
    'production-operation-management', 'innovation-management', 'e-commerce', 'business-start-up', 'supply-chain-management',
    'principles-marketing', 'marketing-communication', 'managerial-economics', 'consumer-behaviour',
    'international-organisational-behaviour', 'business-statistics', 'business-mathematics'],
  ehrm: ['introduction-human-resource-management', 'labour-history', 'principles-economics',
    'elements-labour-management-relations', 'human-resource-planning-administration', 'trade-unions-employers-associations',
    'industrial-organisational-behaviour', 'public-sector-human-resource-management', 'foundation-employment-relations',
    'international-labour-institutions', 'labour-administration-inspection', 'conflict-management-workplace',
    'collective-bargaining-negotiation-skills', 'compensation-benefit-management',
    'comparative-human-resource-management-employment-relations', 'labour-market-analysis-employability-skills',
    'human-resource-information-systems', 'commercial-business-law'],
  finance: ['introduction-finance', 'elements-banking', 'applications-computer-finance', 'law-banking',
    'financial-planning-control', 'principles-finance', 'financial-systems-nigeria', 'financial-management-fin-cm313',
    'management-financial-institutions', 'entrepreneurship-finance', 'business-statistics-2', 'research-methods-finance',
    'monetary-fiscal-policies', 'econometrics-finance'],
  insurance: ['introduction-insurance', 'economics-insurance', 'law-tort', 'life-assurance', 'insurance-broking',
    'fundamentals-deposit-insurance', 'risk-management-1', 'property-pecuniary-insurance-1', 'liability-insurance',
    'motor-insurance', 'mathematics-business-acs213', 'statistics-2', 'financial-management-fin313'],
  procurement: ['introduction-procurement-1', 'principles-marketing-lag-prm109', 'procurement-planning-budgeting',
    'project-quality-management-procurement', 'essentials-supply-chain-management', 'operations-management'],
  taxation: ['legal-methods-1', 'constitutional-law-1', 'nigeria-legal-system-1', 'introduction-taxation-1',
    'business-taxation-1', 'business-taxation-2', 'structure-nigerian-economy', 'business-law-1-mercantile-law'],
}

/** Whether a file, by its path or name, is a parity test: one of these, or the single file they took the place of. */
const isParityTest = file => {
  const name = path.basename(file)
  return name.startsWith(PREFIX) && name.endsWith('.test.sql')
}

/** The parity files with their courses, each course in one file and in the order it was given. */
function parityFiles(courses, files = PARITY_FILES) {
  const fileOf = new Map()
  for (const [name, keys] of Object.entries(files)) {
    for (const key of keys) {
      assert.ok(!fileOf.has(key), `${key}: listed in the ${fileOf.get(key)} and the ${name} parity files; keep one`)
      fileOf.set(key, name)
    }
  }
  const known = new Set(courses.map(course => course.contentKey))
  assert.equal(known.size, courses.length, 'one course a content key')
  for (const key of known) assert.ok(fileOf.has(key), `${key}: in no parity file; add it to its department's in parity-files.cjs`)
  for (const key of fileOf.keys()) assert.ok(known.has(key), `${key}: in the ${fileOf.get(key)} parity file, but not a course`)
  return Object.keys(files).map(name => ({ name, wholeRepository: name === 'shared',
    filename: path.join(TESTS, `${PREFIX}_${name}.test.sql`),
    courses: courses.filter(course => fileOf.get(course.contentKey) === name) }))
}

module.exports = { PARITY_FILES, PARITY_FILE_LIMIT, TESTS, isParityTest, parityFiles }
