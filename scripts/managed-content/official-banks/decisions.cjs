// scripts/managed-content/official-banks/decisions.cjs — Owner decisions that the official bank import relies on.
// Approved on 6 Nov 2026 against Campusintel-worktrees/bank-audit-evidence/REPORT.md section H.

/** Changed questions whose correct option was reworded. Any other answer-key change is refused by the generator. */
const APPROVED_ANSWER_KEY_CHANGES = ['BUA204:PQ-269', 'BUA204:PQ-238', 'BUA205:PQ-043']

/** The owner's official course list (from students' course forms, 7 Nov 2026). Its titles override the bank documents
 *  everywhere; `catalogue` is the catalogue's title where it differs, which the course's import replaces (and its
 *  rollback restores). An import refuses a catalogue that holds any other title. */
const OFFICIAL_COURSES = {
  ACC101: { title: 'Introduction to Financial Accounting I', level: '100-level', semesters: ['first-semester'], units: 3 },
  ACS101: { title: 'Introduction to Actuarial Science', level: '100-level', semesters: ['first-semester'], units: 3 },
  AMS101: { title: 'Principles of Management', level: '100-level', semesters: ['first-semester'], units: 2 },
  AMS103: { title: 'Introduction to Computer', level: '100-level', semesters: ['first-semester'], units: 2 },
  BUA101: { title: 'Introduction to Business I', level: '100-level', semesters: ['first-semester'], units: 2 },
  ECO101: { title: 'Principles of Economics I', level: '100-level', semesters: ['first-semester'], units: 2 },
  ECO201: { title: 'Introduction to Microeconomics', level: '200-level', semesters: ['first-semester'], units: 2 },
  FIN101: { title: 'Introduction to Finance', level: '100-level', semesters: ['first-semester'], units: 3 },
  FIN216: { title: 'Fundamentals of Deposit Insurance', level: '200-level', semesters: ['second-semester'], units: 2 },
  'FIN-CM209': { title: 'Elements of Banking', catalogue: 'Element of Banking', level: '200-level',
    semesters: ['first-semester', 'second-semester'], units: 3 },
  INS101: { title: 'Introduction to Insurance', level: '100-level', semesters: ['first-semester'], units: 3 },
  'LAG-ACS209': { title: 'Business Statistics I', level: '200-level', semesters: ['first-semester'], units: 2 },
  'LAG-ACS213': { title: 'Mathematics for Business', level: '200-level', semesters: ['first-semester'], units: 2 },
  'LAG-BUA111': { title: 'Principles of Marketing', level: '100-level', semesters: ['first-semester'], units: 2 },
  'LAG-BUA123': { title: 'Marketing Communication', level: '100-level', semesters: ['first-semester'], units: 2 },
  'LAG-BUA125': { title: 'Managerial Economics', level: '100-level', semesters: ['first-semester'], units: 2 },
  PUL101: { title: 'Legal Methods I', level: '100-level', semesters: ['first-semester'], units: 3 },
  SOC101: { title: 'Introduction to Sociology I', level: '100-level', semesters: ['first-semester'], units: 2 },
  'TAX-CM223': { title: 'Business Taxation II', level: '200-level', semesters: ['second-semester'], units: 3 },
  BUA216: { title: 'Introduction to Financial Management', level: '200-level', semesters: ['second-semester'], units: 3 },
  // Ready Materials batch 2 (owner, 28 Nov 2026): the catalogue's titles, which the pack's INDEX.csv and each guide's
  // cover repeat; level and semester from the catalogue, which each cover agrees with; units from each cover.
  'ACC-CM203': { title: 'Corporate Governance & Accounting Ethics', level: '200-level', semesters: ['first-semester'], units: 3 },
  ACS207: { title: 'Economics of Insurance', level: '200-level', semesters: ['first-semester'], units: 3 },
  'INS-CM201': { title: 'Law of Tort', level: '200-level', semesters: ['first-semester'], units: 3 },
  'INS-CM203': { title: 'Life Assurance', level: '200-level', semesters: ['first-semester'], units: 3 },
  'INS-CM205': { title: 'Insurance Broking', level: '200-level', semesters: ['first-semester'], units: 3 },
  'LAG-EHR111': { title: 'Labour History', level: '100-level', semesters: ['first-semester'], units: 2 },
  'LAG-EHR113': { title: 'Principles of Economics', level: '100-level', semesters: ['first-semester'], units: 2 },
  'LAG-EHR213': { title: 'International Labour Institutions', level: '200-level', semesters: ['first-semester'], units: 2 },
  'TAX-CM313': { title: 'Business Law I (Mercantile Law)', level: '200-level', semesters: ['first-semester'], units: 2 },
  // Ready Materials batch 3 and 4 and the replacement banks (owner, 28 Nov 2026): the catalogue's titles (INS301, INS303
  // and ACS213 as her 300-level list gives them, added by 20261129102000); level and semesters from the catalogue, which
  // each guide cover agrees with; units from each guide cover. No units are given for ECO205 (its cover names the
  // department instead), BUA305, ECO203, FIN-CM101 or ACS213, so they have none, as ACC121 has none; students never see units.
  'LAG-EHR121': { title: 'Elements of Labour-Management Relations', level: '100-level', semesters: ['first-semester'], units: 2 },
  INS301: { title: 'Risk Management I', level: '300-level', semesters: ['first-semester'], units: 3 },
  INS303: { title: 'Property & Pecuniary Insurance I', level: '300-level', semesters: ['first-semester'], units: 3 },
  // INS305 (the owner's follow-up pack, 29 Nov 2026): the catalogue's title; 300 level, first semester and 3 units, as her
  // note and the guide cover give them.
  INS305: { title: 'Liability Insurance', level: '300-level', semesters: ['first-semester'], units: 3 },
  BUA305: { title: 'Financial Management', level: '300-level', semesters: ['first-semester'] },
  ECO203: { title: 'Introduction to Macroeconomics', level: '200-level', semesters: ['first-semester', 'second-semester'] },
  ECO205: { title: 'Structure of the Nigerian Economy', level: '200-level', semesters: ['first-semester'] },
  EHR101: { title: 'Introduction to Human Resource Management', level: '100-level', semesters: ['first-semester'], units: 2 },
  EHR201: { title: 'Human Resource Planning & Administration', level: '200-level', semesters: ['first-semester'], units: 2 },
  EHR203: { title: 'Trade Unions and Employers Associations', level: '200-level', semesters: ['first-semester'], units: 2 },
  EHR205: { title: 'Industrial and Organisational Behaviour', level: '200-level', semesters: ['first-semester'], units: 2 },
  EHR207: { title: 'Public Sector Human Resource Management', level: '200-level', semesters: ['first-semester'], units: 2 },
  'FIN-CM101': { title: 'Introduction to Finance', level: '200-level', semesters: ['first-semester'] },
  'FIN-CM215': { title: 'Applications of Computer in Finance', level: '200-level', semesters: ['first-semester'], units: 2 },
  'FIN-CM217': { title: 'Law of Banking', level: '200-level', semesters: ['first-semester'], units: 3 },
  'LAG-EHR210': { title: 'Foundation of Employment Relations', level: '200-level', semesters: ['first-semester'], units: 2 },
  'LAG-FIN203': { title: 'Financial Planning and Control', level: '200-level', semesters: ['first-semester'], units: 2 },
  PRM101: { title: 'Introduction to Procurement 1', level: '100-level', semesters: ['first-semester'], units: 3 },
  PRM201: { title: 'Procurement Planning and Budgeting', level: '200-level', semesters: ['first-semester'], units: 3 },
  PRM203: { title: 'Project and Quality Management in Procurement', level: '200-level', semesters: ['first-semester'], units: 2 },
  PRM205: { title: 'Essentials of Supply Chain Management', level: '200-level', semesters: ['first-semester'], units: 3 },
  PRM207: { title: 'Operations Management', level: '200-level', semesters: ['first-semester'], units: 2 },
  'PUL-CM201': { title: 'Constitutional Law I', level: '200-level', semesters: ['first-semester'], units: 2 },
  'TAX-CM211': { title: 'Nigeria Legal System I', level: '200-level', semesters: ['first-semester'], units: 2 },
  'TAX-CM212': { title: 'Introduction to Taxation I', level: '200-level', semesters: ['first-semester'], units: 3 },
  'TAX-CM213': { title: 'Business Taxation I', level: '200-level', semesters: ['first-semester'], units: 3 },
  // A copy of LAG-ACS213 under ACS213 (EST, 28 Nov 2026), the code and title of her Insurance 300-level list.
  ACS213: { title: 'Mathematics of Business', level: '300-level', semesters: ['first-semester'] },
  // Ready Materials batches 5 and 6 (owner, 29 Nov 2026): the titles of her INDEX files, which the catalogue holds (the nine
  // Finance 300 Level courses as 20261129113000 adds them); level and semester from the catalogue, which each guide cover
  // agrees with; units from each cover. BUA310 and BUA321 keep the catalogue's titles, as the Business Administration
  // 300 Level set does (EST, 28 Nov 2026): her files write "and" for "&" and "Start-up" for "Start-Up".
  'LAG-ACS317': { title: 'Statistics II', level: '300-level', semesters: ['first-semester'], units: 2 },
  'LAG-FIN321': { title: 'Research Methods for Finance', level: '300-level', semesters: ['first-semester'], units: 3 },
  'LAG-FIN341': { title: 'Monetary and Fiscal Policies', level: '300-level', semesters: ['first-semester'], units: 2 },
  'LAG-FIN343': { title: 'Econometrics for Finance', level: '300-level', semesters: ['first-semester'], units: 3 },
  'FIN-CM303': { title: 'Principles of Finance', level: '300-level', semesters: ['first-semester'], units: 3 },
  'FIN-CM305': { title: 'Financial Systems in Nigeria', level: '300-level', semesters: ['first-semester'], units: 2 },
  'FIN-CM313': { title: 'Financial Management', level: '300-level', semesters: ['first-semester'], units: 2 },
  'FIN-CM315': { title: 'Management of Financial Institutions', level: '300-level', semesters: ['first-semester'], units: 3 },
  'FIN-CM317': { title: 'Entrepreneurship of Finance', level: '300-level', semesters: ['first-semester'], units: 2 },
  BUA303: { title: 'Management Theory', level: '300-level', semesters: ['first-semester'], units: 3 },
  BUA310: { title: 'Production & Operation Management', level: '300-level', semesters: ['first-semester'], units: 2 },
  BUA319: { title: 'E-Commerce', level: '300-level', semesters: ['first-semester'], units: 2 },
  BUA321: { title: 'Business Start-Up', level: '300-level', semesters: ['first-semester'], units: 2 },
  BUA323: { title: 'Supply Chain Management', level: '300-level', semesters: ['first-semester'], units: 2 },
  'ACS-CM201': { title: 'Differential Calculus for Actuarial Science', level: '200-level', semesters: ['first-semester'], units: 3 },
  'ACS-CM203': { title: 'Mathematical Statistics for Actuarial Science', level: '200-level', semesters: ['first-semester'], units: 3 },
  'ACS-CM205': { title: 'Introductory Actuarial Finance', level: '200-level', semesters: ['first-semester'], units: 2 },
  INS307: { title: 'Motor Insurance', level: '300-level', semesters: ['first-semester'], units: 3 },
  // Copies of FIN-CM313 and LAG-ACS317 under FIN313 and ACS317, the codes and titles of her Insurance 300 Level list; as
  // ACS213, a copy on a course of its own has no units.
  FIN313: { title: 'Financial Management', level: '300-level', semesters: ['first-semester'] },
  ACS317: { title: 'Business Statistics II', level: '300-level', semesters: ['first-semester'] },
  // The owner's final pack (30 Nov 2026): two courses with no content on the site, each in the catalogue already. The
  // catalogue's titles (LAG-EHR215 keeps its "&", as BUA310 does; her files write "and"); level and semester from the
  // catalogue, which each guide cover agrees with; units from each cover.
  BUA313: { title: 'Innovation Management', level: '300-level', semesters: ['first-semester'], units: 2 },
  'LAG-EHR215': { title: 'Labour Administration & Inspection', level: '200-level', semesters: ['first-semester'], units: 2 },
  // A copy of ACS207 under ACS-CM207 (owner, 1 Dec 2026), the code and title of the Actuarial Science 200 level list; level and
  // semester from its catalogue course. As ACS213, a copy on a course of its own has no units.
  'ACS-CM207': { title: 'Economics of Insurance', level: '200-level', semesters: ['first-semester'] },
  // The owner's update of 13 Dec 2026: the catalogue's titles, level and semester. PSY-CM101's guide cover gives 2 units;
  // GST102's gives none, so it has none. PSY-CM101's first guide follows its bank; GST102's follows in part A of the update.
  'PSY-CM101': { title: 'Introduction to Psychology', level: '100-level', semesters: ['first-semester'], units: 2 },
  GST102: { title: 'Philosophy & Logic of Science', level: '100-level', semesters: ['first-semester'] },
  // The next courses of the update: titles from the owner's list and 14 Dec code decision, units from the guide covers.
  ...Object.fromEntries(require('../new-courses-13dec-config.cjs').COURSES.filter(course => course.bankTime).map(course =>
    [course.code, { title: course.title, level: `${course.level}-level`, semesters: ['first-semester'], units: course.units }])),
  // ACC-CM303 Management Accounting, her ACC303 (catalogue code decided 15 Dec 2026), the same way; 3 units from her cover.
  [require('../update-13dec-a-config.cjs').ACC_CM303.code]: { title: require('../update-13dec-a-config.cjs').ACC_CM303.title,
    level: '300-level', semesters: ['first-semester'], units: require('../update-13dec-a-config.cjs').ACC_CM303.units },
  // LAG-PRM109, LAG-BUA111's copy on Procurement 100 Level (owner, 17 Dec 2026): its catalogue course's title, level and
  // semester. As ACS-CM207, a copy on a course of its own has no units.
  [require('../update-13dec-a-config.cjs').LAG_PRM109.code]: { title: require('../update-13dec-a-config.cjs').LAG_PRM109.title,
    level: require('../update-13dec-a-config.cjs').LAG_PRM109.level, semesters: require('../update-13dec-a-config.cjs').LAG_PRM109.semesters },
}

/** Exam length for the new courses: 50 questions; 40 minutes where the bank has calculation questions, 30 otherwise
 *  (owner's list, 7 Nov 2026). LAG-BUA111: 40, because its 18 flagged questions are real calculations (market share,
 *  market potential, CTR, CPM, CPC, ROAS, a least-squares trend). */
const EXAM_QUESTIONS = 50
const EXAM_MINUTES = {
  AMS101: 30, BUA101: 30, 'LAG-BUA123': 30, PUL101: 30, SOC101: 30,
  ACC101: 40, ACS101: 40, AMS103: 40, ECO101: 40, ECO201: 40, FIN101: 40, FIN216: 40, 'FIN-CM209': 40, INS101: 40,
  'LAG-ACS209': 40, 'LAG-ACS213': 40, 'LAG-BUA125': 40, 'TAX-CM223': 40, 'LAG-BUA111': 40,
  // Ready Materials batch 2 (28 Nov 2026), the same rule, each bank read question by question. 40 minutes: ACS207,
  // INS-CM203, INS-CM205 and LAG-EHR113 have many calculations; LAG-EHR111 has 4 (EHR111-024, -057, -068, -069),
  // INS-CM201 3 (damages apportioned: INS201-084, -085, -092) and TAX-CM313 1 (contribution between insurers:
  // TAX313-082). ACC-CM203 and LAG-EHR213 have none: their figures are dates and thresholds to recall.
  ACS207: 40, 'INS-CM201': 40, 'INS-CM203': 40, 'INS-CM205': 40, 'LAG-EHR111': 40, 'LAG-EHR113': 40, 'TAX-CM313': 40,
  'ACC-CM203': 30, 'LAG-EHR213': 30,
  // Batches 3 and 4 and the replacement banks (28 Nov 2026), the same rule, each bank read question by question. 40 minutes:
  // INS301 (risk value, matrix scores, expected loss), INS303 (indemnity, contribution, average), BUA305 (working capital,
  // interest), ECO203 (growth, unemployment, multipliers), EHR101, EHR201, EHR203, EHR205 and EHR207 (turnover, pension
  // contributions, paired comparisons, pay rises), FIN-CM101 (present value, expected return), FIN-CM215 (spreadsheet
  // formulas), FIN-CM217 (lending margins, secret profit, deposit cover), LAG-FIN203 (cost, CVP), PRM101 (savings, supplier
  // rating, discounts), PRM201 (budgets), PRM203 (control charts, PERT, payback), PRM205 (turnover, forecast errors),
  // PRM207 (value added, sequencing), TAX-CM212 and TAX-CM213 (tax computations); ACS213 as LAG-ACS213. 30 minutes:
  // ECO205, LAG-EHR121, LAG-EHR210, PUL-CM201 and TAX-CM211, whose figures are dates, counts and periods to recall.
  INS301: 40, INS303: 40, BUA305: 40, ECO203: 40, EHR101: 40, EHR201: 40, EHR203: 40, EHR205: 40, EHR207: 40, 'FIN-CM101': 40,
  'FIN-CM215': 40, 'FIN-CM217': 40, 'LAG-FIN203': 40, PRM101: 40, PRM201: 40, PRM203: 40, PRM205: 40, PRM207: 40,
  'TAX-CM212': 40, 'TAX-CM213': 40, ACS213: 40,
  ECO205: 30, 'LAG-EHR121': 30, 'LAG-EHR210': 30, 'PUL-CM201': 30, 'TAX-CM211': 30,
  // The follow-up pack (29 Nov 2026): INS305 has calculations (damages less the claimant's share, limits and deductibles,
  // costs inclusive or in addition, proportionate remedies), so 40 minutes. Its 21 reworded banks change no question.
  INS305: 40,
  // Ready Materials batches 5 and 6 (29 Nov 2026), the same rule, each bank read question by question: every one has
  // calculation questions, so 40 minutes. LAG-ACS317 (intervals, test statistics, ANOVA, index numbers), LAG-FIN321 (sample
  // sizes, reliability, descriptive statistics, chi-square), LAG-FIN341 (growth, reserves, multipliers, the Taylor rule),
  // LAG-FIN343 (regressions, t and F statistics), FIN-CM303, FIN-CM305, FIN-CM313, FIN-CM315 and FIN-CM317 (returns, ratios,
  // present values, deposit cover, funds needed), BUA303 (expected value), BUA310 (EOQ, capacity), BUA319 (commission,
  // click-through and conversion rates, VAT), BUA321 (start-up budgets, break-even, hire purchase), BUA323 (value added,
  // fill rates, inventory turnover), ACS-CM201 (derivatives, mean-value points), ACS-CM203 (probabilities, moments),
  // ACS-CM205 (interest, annuities, bond prices) and INS307 (premiums, no-claim discounts, settlements); FIN313 and ACS317
  // as FIN-CM313 and LAG-ACS317.
  'LAG-ACS317': 40, 'LAG-FIN321': 40, 'LAG-FIN341': 40, 'LAG-FIN343': 40, 'FIN-CM303': 40, 'FIN-CM305': 40, 'FIN-CM313': 40,
  'FIN-CM315': 40, 'FIN-CM317': 40, BUA303: 40, BUA310: 40, BUA319: 40, BUA321: 40, BUA323: 40, 'ACS-CM201': 40,
  'ACS-CM203': 40, 'ACS-CM205': 40, INS307: 40, FIN313: 40, ACS317: 40,
  // The final pack (30 Nov 2026), the same rule, each bank read question by question. BUA313 has calculations (the share
  // of adopters, years of protection added up, the share of value a firm captures: BUA313-034, -079, -080, -109), so 40
  // minutes; LAG-EHR215's figures are fines, rates and dates to recall, so 30.
  BUA313: 40, 'LAG-EHR215': 30,
  // ACS-CM207 (1 Dec 2026) as ACS207, whose bank has many calculations.
  'ACS-CM207': 40,
  // The update of 13 Dec 2026, the same rule, both banks read question by question: neither has calculations, so 30
  // minutes each. PSY-CM101-07-026 recalls the correlation coefficient's range and -027 compares given coefficients;
  // its other figures are dates, counts and shares to recall. GST102 asks for concepts and logical reasoning.
  'PSY-CM101': 30, GST102: 30,
  // All 772 new questions read individually, applying the same rule. EHR303 has concepts, dates and periods to recall,
  // with no calculation. ACC-CM301 has profit appropriation (ACC301-01-011), goodwill, share issues, cash flows and tax
  // computations. ACC-CM307 computes materiality (ACC307-07-004, -021), sampling intervals (-10-009, -010) and projected
  // misstatement (-10-018), so both Accounting courses get 40 minutes.
  ...Object.fromEntries(require('../new-courses-13dec-config.cjs').COURSES.filter(course => course.bankTime)
    .map(course => [course.code, course.minutes])),
  // ACC-CM303 (part A of the update), its 291 questions read the same way: production, purchases and labour budgets
  // (ACC303-02-016, -017, -019), cash receipts (ACC303-03-005, -006), variances and CVP, so 40 minutes.
  [require('../update-13dec-a-config.cjs').ACC_CM303.code]: require('../update-13dec-a-config.cjs').ACC_CM303.minutes,
  // LAG-PRM109 as LAG-BUA111, its source.
  [require('../update-13dec-a-config.cjs').LAG_PRM109.code]: require('../update-13dec-a-config.cjs').LAG_PRM109.minutes,
}

module.exports = { APPROVED_ANSWER_KEY_CHANGES, EXAM_MINUTES, EXAM_QUESTIONS, OFFICIAL_COURSES }
