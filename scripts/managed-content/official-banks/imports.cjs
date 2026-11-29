// scripts/managed-content/official-banks/imports.cjs — Which official banks are imported, in what order, by which
// generated migration. Each entry also states the audited counts (REPORT.md table), which the generator must reproduce.
// Migrations sort after every other migration; regenerate with later timestamps if one is added before them.

// batch: the source folder of the course's bank, needed when the course has more than one committed bank.
// replaces: an earlier import on the course, all of whose questions this one retires (official-banks.cjs planReplacement);
// guidePractice: the practice buttons of the course's study guide topics on the new bank's topics, which the replacement
// publishes as the next revision of the guide's notes (study-guides.cjs guideRelink).

// The owner's follow-up pack (29 Nov 2026) rewords wrong options in 22 of the final pack's banks, so the right answer is
// no longer the longest option: the same ids, questions, topics, answers and explanations, in the same order. Its file
// is the bank for each of these 21 courses; the site keeps ACC-CM201's larger live bank, so her ACC-CM201 file waits.
const FOLLOW_UP_BATCH = 'followup-2026-11-29'
const FOLLOW_UP = ['INS-CM201', 'INS-CM203', 'INS-CM205', 'INS303', 'FIN-CM217', 'ACC-CM203', 'TAX-CM211', 'TAX-CM212',
  'TAX-CM213', 'TAX-CM313', 'PUL-CM201', 'ENT211', 'EHR201', 'EHR203', 'EHR207', 'LAG-EHR111', 'LAG-EHR210', 'LAG-EHR213',
  'PRM201', 'PRM203', 'PRM205']
const finalBatch = code => (FOLLOW_UP.includes(code) ? FOLLOW_UP_BATCH : 'final-update-2026-11-28')

/** @type {{code: string, contentKey: string, migration: string, newCourse?: boolean, copyOf?: string, catalogueTitle?: string,
 *   batch?: string, replaces?: string, guidePractice?: Record<number, string[]>,
 *   expected: {published: number, kept: number, retired: number, added: number, bank: number}}[]} */
const IMPORTS = [
  // Batch 1: Business Administration 200 Level, First Semester.
  { code: 'ACC-CM201', contentKey: 'financial-accounting-1', migration: '20261106100000_official_bank_acc_cm201.sql',
    expected: { published: 150, kept: 1, retired: 149, added: 502, bank: 503 } },
  { code: 'BUA201', contentKey: 'principles-business-administration', migration: '20261106100100_official_bank_bua201.sql',
    expected: { published: 390, kept: 1, retired: 389, added: 634, bank: 635 } },
  { code: 'BUA205', contentKey: 'leadership-governance', migration: '20261106100200_official_bank_bua205.sql',
    expected: { published: 210, kept: 141, retired: 69, added: 547, bank: 688 } },
  { code: 'ENT211', contentKey: 'entrepreneurship-innovation', batch: 'batch-1', migration: '20261106100300_official_bank_ent211.sql',
    expected: { published: 50, kept: 0, retired: 50, added: 620, bank: 620 } },
  // The remaining courses that already had published questions.
  { code: 'GST111', contentKey: 'use-of-english', migration: '20261106110000_official_bank_gst111.sql',
    expected: { published: 100, kept: 0, retired: 100, added: 650, bank: 650 } },
  { code: 'BUA202', contentKey: 'principles-business-administration-2', migration: '20261106110100_official_bank_bua202.sql',
    expected: { published: 385, kept: 5, retired: 380, added: 694, bank: 699 } },
  { code: 'BUA204', contentKey: 'quantitative-analysis-management', migration: '20261106110200_official_bank_bua204.sql',
    expected: { published: 136, kept: 79, retired: 57, added: 691, bank: 770 } },
  { code: 'BUA216', contentKey: 'introduction-financial-management', migration: '20261106110300_official_bank_bua216.sql',
    expected: { published: 111, kept: 0, retired: 111, added: 1099, bank: 1099 } },
  // The 19 courses created for their official bank (owner's list, 7 Nov 2026).
  { code: 'ECO201', contentKey: 'introduction-microeconomics', migration: '20261106120000_official_bank_eco201.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 820, bank: 820 } },
  { code: 'LAG-ACS209', contentKey: 'business-statistics-1', migration: '20261106120100_official_bank_lag_acs209.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 864, bank: 864 } },
  { code: 'LAG-ACS213', contentKey: 'mathematics-business', migration: '20261106120200_official_bank_lag_acs213.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 1262, bank: 1262 } },
  { code: 'FIN-CM209', contentKey: 'elements-banking', migration: '20261106120300_official_bank_fin_cm209.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 1445, bank: 1445 } },
  { code: 'AMS101', contentKey: 'principles-management', migration: '20261106120400_official_bank_ams101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 2204, bank: 2204 } },
  { code: 'AMS103', contentKey: 'introduction-computer', migration: '20261106120500_official_bank_ams103.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 1273, bank: 1273 } },
  { code: 'ACC101', contentKey: 'introduction-financial-accounting-1', migration: '20261106120600_official_bank_acc101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 587, bank: 587 } },
  { code: 'ECO101', contentKey: 'principles-economics-1', migration: '20261106120700_official_bank_eco101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 916, bank: 916 } },
  { code: 'BUA101', contentKey: 'introduction-business-1', migration: '20261106120800_official_bank_bua101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 389, bank: 389 } },
  { code: 'FIN101', contentKey: 'introduction-finance', migration: '20261106120900_official_bank_fin101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 305, bank: 305 } },
  { code: 'INS101', contentKey: 'introduction-insurance', migration: '20261106121000_official_bank_ins101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 458, bank: 458 } },
  { code: 'SOC101', contentKey: 'introduction-sociology-1', migration: '20261106121100_official_bank_soc101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 523, bank: 523 } },
  { code: 'ACS101', contentKey: 'introduction-actuarial-science', migration: '20261106121200_official_bank_acs101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 654, bank: 654 } },
  { code: 'PUL101', contentKey: 'legal-methods-1', migration: '20261106121300_official_bank_pul101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 632, bank: 632 } },
  { code: 'LAG-BUA111', contentKey: 'principles-marketing', migration: '20261106121400_official_bank_lag_bua111.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 688, bank: 688 } },
  { code: 'LAG-BUA123', contentKey: 'marketing-communication', migration: '20261106121500_official_bank_lag_bua123.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 516, bank: 516 } },
  { code: 'LAG-BUA125', contentKey: 'managerial-economics', migration: '20261106121600_official_bank_lag_bua125.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 572, bank: 572 } },
  { code: 'FIN216', contentKey: 'fundamentals-deposit-insurance', migration: '20261106121700_official_bank_fin216.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 820, bank: 820 } },
  { code: 'TAX-CM223', contentKey: 'business-taxation-2', migration: '20261106121800_official_bank_tax_cm223.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 396, bank: 396 } },
  // Copies (owner, 25 Nov 2026): BUA203 and LAG-BUA210 are LAG-ACS209 and LAG-ACS213 under other codes. Each publishes its
  // source's bank on its own course, whose earlier questions the owner content rule withdrew; the landing figures skip it.
  // Correct BUA203 or LAG-BUA210 only through the LAG-ACS209 or LAG-ACS213 source file, never in a copy alone.
  { code: 'BUA203', catalogueTitle: 'Business Statistics', copyOf: 'LAG-ACS209', contentKey: 'business-statistics',
    migration: '20261125100000_official_bank_bua203.sql', expected: { published: 0, kept: 0, retired: 0, added: 864, bank: 864 } },
  { code: 'LAG-BUA210', catalogueTitle: 'Business Mathematics', copyOf: 'LAG-ACS213', contentKey: 'business-mathematics',
    migration: '20261125100100_official_bank_lag_bua210.sql', expected: { published: 0, kept: 0, retired: 0, added: 1262, bank: 1262 } },
  // Ready Materials batch 2 (owner, 28 Nov 2026), in the pack's order (INDEX.csv): nine courses with no study material,
  // each created for its bank, then ENT211's new bank.
  { code: 'ACC-CM203', contentKey: 'corporate-governance-accounting-ethics', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100000_official_bank_acc_cm203.sql', expected: { published: 0, kept: 0, retired: 0, added: 98, bank: 98 } },
  { code: 'ACS207', contentKey: 'economics-insurance', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100100_official_bank_acs207.sql', expected: { published: 0, kept: 0, retired: 0, added: 105, bank: 105 } },
  { code: 'INS-CM201', contentKey: 'law-tort', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100200_official_bank_ins_cm201.sql', expected: { published: 0, kept: 0, retired: 0, added: 111, bank: 111 } },
  { code: 'INS-CM203', contentKey: 'life-assurance', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100300_official_bank_ins_cm203.sql', expected: { published: 0, kept: 0, retired: 0, added: 137, bank: 137 } },
  { code: 'INS-CM205', contentKey: 'insurance-broking', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100400_official_bank_ins_cm205.sql', expected: { published: 0, kept: 0, retired: 0, added: 86, bank: 86 } },
  { code: 'LAG-EHR111', contentKey: 'labour-history', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100500_official_bank_lag_ehr111.sql', expected: { published: 0, kept: 0, retired: 0, added: 93, bank: 93 } },
  { code: 'LAG-EHR113', contentKey: 'principles-economics', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100600_official_bank_lag_ehr113.sql', expected: { published: 0, kept: 0, retired: 0, added: 136, bank: 136 } },
  { code: 'LAG-EHR213', contentKey: 'international-labour-institutions', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100700_official_bank_lag_ehr213.sql', expected: { published: 0, kept: 0, retired: 0, added: 77, bank: 77 } },
  { code: 'TAX-CM313', contentKey: 'business-law-1-mercantile-law', batch: 'ready-materials-batch-2', newCourse: true,
    migration: '20261129100800_official_bank_tax_cm313.sql', expected: { published: 0, kept: 0, retired: 0, added: 109, bank: 109 } },
  // ENT211's new bank replaces the 620 questions of 20261106100300; the owner keeps none of them. Its 9 topics are the
  // guide's 7: topics 1-6 by number, and the guide's topic 7 (Contemporary Issues in Entrepreneurship), whose lessons
  // cover all three, opens topics 7, 8 and 9 (EST, 28 Nov 2026).
  { code: 'ENT211', contentKey: 'entrepreneurship-innovation', batch: 'ready-materials-batch-2',
    migration: '20261129100900_official_bank_ent211_replacement.sql', replaces: '20261106100300_official_bank_ent211.sql',
    guidePractice: {
      1: ['Concept of Entrepreneurship'],
      2: ['Entrepreneurial Traits'],
      3: ['Innovation and Change'],
      4: ['Enterprise Formation: Business Plan and Forms of Ownership'],
      5: ['Business Registration and Business Collaboration'],
      6: ['Micro and Small Enterprises'],
      7: ['Knowledge and Skills in Entrepreneurship', 'Digital Entrepreneurship, Virtual Office and Online Networking',
        'Electronic Commerce'],
    },
    expected: { published: 620, kept: 0, retired: 620, added: 389, bank: 389 } },
  // The final banks (owner, 28 Nov 2026) for the ten courses whose banks came in batch 2: the same questions, ids and right
  // answers, with the options reworded where the right one was the longest and reordered so no letter pattern gives it
  // away (and, for ENT211, its guide's 7 topics). Each revises its course's last import in place (official-banks.cjs
  // planRevision): every question keeps its item and question id, so attempts, bookmarks and reports stay attached, and a
  // changed question gets a revision two. INDEX.csv order. LAG-EHR111 also gains EHR111-094 to 112, and its EHR111-041
  // now says "formed in November 1942" (the day dropped); EHR111-034's, EHR111-041's and EHR113-134's explanations are new.
  // Eight of the ten take the follow-up pack's file (above), whose reworded options make one more of LAG-EHR213's differ.
  ...[['ACC-CM203', 'corporate-governance-accounting-ethics', '20261129100000_official_bank_acc_cm203.sql', 98, 96],
    ['ACS207', 'economics-insurance', '20261129100100_official_bank_acs207.sql', 105, 102],
    ['ENT211', 'entrepreneurship-innovation', '20261129100900_official_bank_ent211_replacement.sql', 389, 383],
    ['INS-CM201', 'law-tort', '20261129100200_official_bank_ins_cm201.sql', 111, 110],
    ['INS-CM203', 'life-assurance', '20261129100300_official_bank_ins_cm203.sql', 137, 134],
    ['INS-CM205', 'insurance-broking', '20261129100400_official_bank_ins_cm205.sql', 86, 83],
    ['LAG-EHR111', 'labour-history', '20261129100500_official_bank_lag_ehr111.sql', 93, 89, 19],
    ['LAG-EHR113', 'principles-economics', '20261129100600_official_bank_lag_ehr113.sql', 136, 135],
    ['LAG-EHR213', 'international-labour-institutions', '20261129100700_official_bank_lag_ehr213.sql', 77, 74],
    ['TAX-CM313', 'business-law-1-mercantile-law', '20261129100800_official_bank_tax_cm313.sql', 109, 105],
  ].map(([code, contentKey, revises, published, revised, added = 0], index) => ({ code, contentKey, batch: finalBatch(code),
    migration: `20261129${1021 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}_revision.sql`,
    revises, expected: { published, kept: published, revised, retired: 0, added, bank: published + added },
    ...(code === 'LAG-EHR111' ? { prompts: ['EHR111-041'] } : {}),
    // ENT211: her topics 7, 8 and 9 become the guide's topic 7, and three names become the guide's (owner, 28 Nov 2026);
    // each guide topic's button opens the bank topic of the same number.
    ...(code === 'ENT211' ? {
      topics: {
        'Entrepreneurial Traits': 'Entrepreneurship Traits',
        'Enterprise Formation: Business Plan and Forms of Ownership': 'Enterprise Formation (Business Plan)',
        'Business Registration and Business Collaboration': 'Business Registration and Collaboration',
        'Knowledge and Skills in Entrepreneurship': 'Contemporary Issues in Entrepreneurship',
        'Digital Entrepreneurship, Virtual Office and Online Networking': 'Contemporary Issues in Entrepreneurship',
        'Electronic Commerce': 'Contemporary Issues in Entrepreneurship',
      },
      guidePractice: { 1: ['Concept of Entrepreneurship'], 2: ['Entrepreneurship Traits'], 3: ['Innovation and Change'],
        4: ['Enterprise Formation (Business Plan)'], 5: ['Business Registration and Collaboration'],
        6: ['Micro and Small Enterprises'], 7: ['Contemporary Issues in Entrepreneurship'] },
    } : {}) })),
  // New banks (owner, 28 Nov 2026) from the final pack, for courses with no bank on the site: LAG-EHR121 (Ready Materials
  // batch 3), INS301 and INS303 (batch 4), then the rest in INDEX.csv order. Each but LAG-BUA221 creates its course and
  // links its catalogue course. FIN-CM101, the same course as FIN101, is a copy of it (below).
  ...[['LAG-EHR121', 'elements-labour-management-relations', 119],
    ['INS301', 'risk-management-1', 149],
    ['INS303', 'property-pecuniary-insurance-1', 143],
    ['BUA305', 'financial-management', 136],
    ['ECO203', 'introduction-macroeconomics', 177],
    ['ECO205', 'structure-nigerian-economy', 112],
    ['EHR101', 'introduction-human-resource-management', 145],
    ['EHR201', 'human-resource-planning-administration', 127],
    ['EHR203', 'trade-unions-employers-associations', 132],
    ['EHR205', 'industrial-organisational-behaviour', 151],
    ['EHR207', 'public-sector-human-resource-management', 170],
    null,
    ['FIN-CM215', 'applications-computer-finance', 129],
    ['FIN-CM217', 'law-banking', 128],
    // LAG-BUA221's catalogue course already links consumer-behaviour, whose own questions the owner content rule withdrew:
    // the bank is published there, and those questions stay withdrawn.
    ['LAG-BUA221', 'consumer-behaviour', 119, false],
    ['LAG-EHR210', 'foundation-employment-relations', 72],
    ['LAG-FIN203', 'financial-planning-control', 140],
    ['PRM101', 'introduction-procurement-1', 180],
    ['PRM201', 'procurement-planning-budgeting', 164],
    ['PRM203', 'project-quality-management-procurement', 139],
    ['PRM205', 'essentials-supply-chain-management', 155],
    ['PRM207', 'operations-management', 136],
    ['PUL-CM201', 'constitutional-law-1', 117],
    ['TAX-CM211', 'nigeria-legal-system-1', 145],
    ['TAX-CM212', 'introduction-taxation-1', 164],
    ['TAX-CM213', 'business-taxation-1', 164],
  ].flatMap((row, index) => {
    if (!row) return []
    const [code, contentKey, bank, newCourse = true] = row
    return [{ code, contentKey, batch: finalBatch(code), ...(newCourse ? { newCourse } : {}),
      migration: `20261129${1031 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}.sql`,
      expected: { published: 0, kept: 0, retired: 0, added: bank, bank } }]
  }),
  // FIN-CM101 Introduction to Finance (Accounting, 200 level) is FIN101 under another code (owner, 28 Nov 2026): a copy of
  // FIN101's bank and guide on a course its migration creates, as ACS213 is of LAG-ACS213. FIN101 keeps its larger
  // official bank for now. Its title is FIN101's, so its address has its code after it.
  { code: 'FIN-CM101', catalogueTitle: 'Introduction to Finance', copyOf: 'FIN101', newCourse: true, slugSuffix: 'fin-cm101',
    contentKey: 'introduction-finance-fin-cm101', migration: '20261129104200_official_bank_fin_cm101.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 305, bank: 305 } },
  // ACS213 Mathematics of Business, Insurance 300 level (EST, 28 Nov 2026): LAG-ACS213 under its own code, as LAG-BUA210 is,
  // on a course of its own that its migration creates. Correct it only through the LAG-ACS213 source file.
  { code: 'ACS213', catalogueTitle: 'Mathematics of Business', copyOf: 'LAG-ACS213', newCourse: true, slugSuffix: 'acs213',
    contentKey: 'mathematics-business-acs213', migration: '20261129105700_official_bank_acs213.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 1262, bank: 1262 } },
  // INS305 Liability Insurance (the owner's follow-up pack, 29 Nov 2026): a new course with its bank and guide, linking
  // the catalogue course 20261129102000 added for Insurance 300 level. After the batch's other imports, as it came later.
  { code: 'INS305', contentKey: 'liability-insurance', batch: FOLLOW_UP_BATCH, newCourse: true,
    migration: '20261129112700_official_bank_ins305.sql', expected: { published: 0, kept: 0, retired: 0, added: 140, bank: 140 } },
]

module.exports = { IMPORTS }
