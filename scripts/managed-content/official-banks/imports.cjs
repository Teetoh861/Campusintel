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

// The owner's packs of 29 Nov 2026: the merged banks, and Ready Materials batches 5 and 6.
const MERGED_BATCH = 'merged-banks-2026-11-29'
const BATCH_5 = 'ready-materials-batch-5'
const BATCH_6 = 'ready-materials-batch-6'
// The owner's final pack (30 Nov 2026), which replaces every pack before it.
const FINAL_PACK = 'final-pack-2026-11-30'
// Her pack of 1 Dec 2026, which replaces the final pack.
const PACK_1DEC = 'final-pack-2026-12-01'
// Her LAG-FIN343 update of 10 Dec 2026.
const UPDATE_10DEC = 'update-2026-12-10'
// Her first PSY-CM101 and GST102 banks of 13 Dec 2026; their guides follow in a later pack.
const UPDATE_13DEC = 'update-2026-12-13'
// How many of a copy's questions its revision rewrites: as many as its source's revision does, since a copy published its
// source's questions exactly.
const COPY_REVISED = { 'LAG-ACS209': 857, 'LAG-ACS213': 1254, FIN101: 251 }

/** @type {{code: string, contentKey: string, migration: string, newCourse?: boolean, copyOf?: string, catalogueTitle?: string,
 *   batch?: string, replaces?: string, guidePractice?: Record<number, string[]>,
 *   expected: {published: number, kept: number, retired: number, added: number, bank: number}}[]} */
const IMPORTS = [
  // Batch 1: Business Administration 200 Level, First Semester.
  { code: 'ACC-CM201', contentKey: 'financial-accounting-1', batch: 'batch-1', migration: '20261106100000_official_bank_acc_cm201.sql',
    expected: { published: 150, kept: 1, retired: 149, added: 502, bank: 503 } },
  { code: 'BUA201', contentKey: 'principles-business-administration', batch: 'keep-as-is', migration: '20261106100100_official_bank_bua201.sql',
    expected: { published: 390, kept: 1, retired: 389, added: 634, bank: 635 } },
  { code: 'BUA205', contentKey: 'leadership-governance', batch: 'keep-as-is', migration: '20261106100200_official_bank_bua205.sql',
    expected: { published: 210, kept: 141, retired: 69, added: 547, bank: 688 } },
  { code: 'ENT211', contentKey: 'entrepreneurship-innovation', batch: 'batch-1', migration: '20261106100300_official_bank_ent211.sql',
    expected: { published: 50, kept: 0, retired: 50, added: 620, bank: 620 } },
  // The remaining courses that already had published questions.
  { code: 'GST111', contentKey: 'use-of-english', batch: 'batch-1', migration: '20261106110000_official_bank_gst111.sql',
    expected: { published: 100, kept: 0, retired: 100, added: 650, bank: 650 } },
  { code: 'BUA202', contentKey: 'principles-business-administration-2', migration: '20261106110100_official_bank_bua202.sql',
    expected: { published: 385, kept: 5, retired: 380, added: 694, bank: 699 } },
  { code: 'BUA204', contentKey: 'quantitative-analysis-management', migration: '20261106110200_official_bank_bua204.sql',
    expected: { published: 136, kept: 79, retired: 57, added: 691, bank: 770 } },
  { code: 'BUA216', contentKey: 'introduction-financial-management', migration: '20261106110300_official_bank_bua216.sql',
    expected: { published: 111, kept: 0, retired: 111, added: 1099, bank: 1099 } },
  // The 19 courses created for their official bank (owner's list, 7 Nov 2026).
  { code: 'ECO201', contentKey: 'introduction-microeconomics', batch: 'batch-1', migration: '20261106120000_official_bank_eco201.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 820, bank: 820 } },
  { code: 'LAG-ACS209', contentKey: 'business-statistics-1', batch: 'batch-1', migration: '20261106120100_official_bank_lag_acs209.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 864, bank: 864 } },
  { code: 'LAG-ACS213', contentKey: 'mathematics-business', batch: 'batch-1', migration: '20261106120200_official_bank_lag_acs213.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 1262, bank: 1262 } },
  { code: 'FIN-CM209', contentKey: 'elements-banking', batch: 'keep-as-is', migration: '20261106120300_official_bank_fin_cm209.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 1445, bank: 1445 } },
  { code: 'AMS101', contentKey: 'principles-management', migration: '20261106120400_official_bank_ams101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 2204, bank: 2204 } },
  { code: 'AMS103', contentKey: 'introduction-computer', batch: 'batch-1', migration: '20261106120500_official_bank_ams103.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 1273, bank: 1273 } },
  { code: 'ACC101', contentKey: 'introduction-financial-accounting-1', batch: 'batch-1', migration: '20261106120600_official_bank_acc101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 587, bank: 587 } },
  { code: 'ECO101', contentKey: 'principles-economics-1', batch: 'batch-1', migration: '20261106120700_official_bank_eco101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 916, bank: 916 } },
  { code: 'BUA101', contentKey: 'introduction-business-1', migration: '20261106120800_official_bank_bua101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 389, bank: 389 } },
  { code: 'FIN101', contentKey: 'introduction-finance', batch: 'batch-1', migration: '20261106120900_official_bank_fin101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 305, bank: 305 } },
  { code: 'INS101', contentKey: 'introduction-insurance', batch: 'batch-1', migration: '20261106121000_official_bank_ins101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 458, bank: 458 } },
  { code: 'SOC101', contentKey: 'introduction-sociology-1', batch: 'batch-1', migration: '20261106121100_official_bank_soc101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 523, bank: 523 } },
  { code: 'ACS101', contentKey: 'introduction-actuarial-science', batch: 'keep-as-is', migration: '20261106121200_official_bank_acs101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 654, bank: 654 } },
  { code: 'PUL101', contentKey: 'legal-methods-1', batch: 'keep-as-is', migration: '20261106121300_official_bank_pul101.sql', newCourse: true,
    expected: { published: 0, kept: 0, retired: 0, added: 632, bank: 632 } },
  { code: 'LAG-BUA111', contentKey: 'principles-marketing', batch: 'keep-as-is', migration: '20261106121400_official_bank_lag_bua111.sql', newCourse: true,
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
  // The merged banks (owner, 29 Nov 2026): for the 13 courses whose larger banks the site kept, her file combines the live
  // bank with her November set. Each revises its course's first import in place (official-banks.cjs planRevisionV2): every
  // question on the site keeps its item and question id and its correct answer, under her question, options, explanation
  // (which no longer names option letters) and topic, which is its guide's; the questions on her hide list are retired
  // (unpublished, never deleted); her new questions are added. INDEX.csv order. FIN101's bank names four of its topics
  // other than its guide does, and only the wording differs, so they take the guide's titles; its "Financial Ratio
  // Analysis" stays a topic of its own (EST, 29 Nov 2026). ECO201 has no guide: its 12 topics are practice topics only.
  ...[['SOC101', 'introduction-sociology-1', '20261106121100_official_bank_soc101.sql', 523, 503, 20, 34],
    ['ACC-CM201', 'financial-accounting-1', '20261106100000_official_bank_acc_cm201.sql', 503, 495, 0, 16],
    ['ACC101', 'introduction-financial-accounting-1', '20261106120600_official_bank_acc101.sql', 587, 531, 16, 40],
    ['ACS101', 'introduction-actuarial-science', '20261106121200_official_bank_acs101.sql', 654, 653, 0, 35],
    ['AMS103', 'introduction-computer', '20261106120500_official_bank_ams103.sql', 1273, 1157, 102, 44],
    ['ECO101', 'principles-economics-1', '20261106120700_official_bank_eco101.sql', 916, 824, 71, 47],
    ['ECO201', 'introduction-microeconomics', '20261106120000_official_bank_eco201.sql', 820, 766, 46, 85],
    ['FIN-CM209', 'elements-banking', '20261106120300_official_bank_fin_cm209.sql', 1445, 1238, 205, 34],
    ['FIN101', 'introduction-finance', '20261106120900_official_bank_fin101.sql', 305, 251, 7, 83],
    ['LAG-ACS209', 'business-statistics-1', '20261106120100_official_bank_lag_acs209.sql', 864, 857, 4, 39],
    ['INS101', 'introduction-insurance', '20261106121000_official_bank_ins101.sql', 458, 445, 13, 52],
    ['LAG-ACS213', 'mathematics-business', '20261106120200_official_bank_lag_acs213.sql', 1262, 1254, 5, 27],
    ['PUL101', 'legal-methods-1', '20261106121300_official_bank_pul101.sql', 632, 619, 13, 32],
  ].map(([code, contentKey, revises, published, revised, retired, added], index) => ({ code, contentKey, batch: MERGED_BATCH,
    merged: true, hide: true, ...(code === 'ECO201' ? {} : { guidePractice: 'by-number' }),
    migration: `20261129${1131 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}_revision.sql`, revises,
    expected: { published, kept: published - retired, revised, retired, added, bank: published - retired + added },
    ...(code === 'FIN101' ? {
      topics: { 'Analysis of Risk in Financial Decision': 'Analysis of Risk in Financial Decisions',
        'Foundation to Financial Mathematics': 'Foundation of Financial Mathematics',
        'Introduction to Financial Market': 'Introduction to Financial Markets', 'Forms of a Business Firm': 'Forms of Business Firm' },
      // Guide topic 5 (Financial Statement Analysis) also opens the bank's own "Financial Ratio Analysis".
      guidePractice: { 1: ['Overview of Finance'], 2: ['Objective of a Firm'], 3: ['Analysis of Risk in Financial Decisions'],
        4: ['Foundation of Financial Mathematics'], 5: ['Financial Statement Analysis', 'Financial Ratio Analysis'],
        6: ['Introduction to Financial Markets'], 7: ['Forms of Business Firm'] },
    } : {}) })),
  // The copies follow their sources (owner, 29 Nov 2026: FIN 101 and FIN-CM101 are the same course): each is its source's
  // revised bank exactly, with ids of its own, and its study guide notes' buttons follow its source's.
  ...[['BUA203', 'LAG-ACS209', 'business-statistics', '20261125100000_official_bank_bua203.sql', 864, 4, 39],
    ['LAG-BUA210', 'LAG-ACS213', 'business-mathematics', '20261125100100_official_bank_lag_bua210.sql', 1262, 5, 27],
    ['ACS213', 'LAG-ACS213', 'mathematics-business-acs213', '20261129105700_official_bank_acs213.sql', 1262, 5, 27],
    ['FIN-CM101', 'FIN101', 'introduction-finance-fin-cm101', '20261129104200_official_bank_fin_cm101.sql', 305, 7, 83],
  ].map(([code, copyOf, contentKey, revises, published, retired, added], index) => ({ code, copyOf, contentKey, revises,
    migration: `20261129${1144 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}_revision.sql`,
    expected: { published, kept: published - retired, revised: COPY_REVISED[copyOf], retired, added,
      bank: published - retired + added } })),
  // BUA305 Financial Management (Ready Materials batch 6, owner 29 Nov 2026): her new file keeps BUA305-001 to 136 in order
  // with the same answers, each under one of the new guide's 18 topics, seven with reworded questions (and BUA305-086 with
  // new options) and 30 with new explanations, exactly as her update list says; BUA305-137 to 201 are new. Its first study
  // guide follows (study-guides/imports.cjs).
  { code: 'BUA305', contentKey: 'financial-management', batch: BATCH_6, merged: true,
    updates: `${BATCH_6}/BUA305/BUA305_UPDATE_THESE_LIVE_QUESTIONS.csv`,
    // The seven reworded questions (BUA305-086 with new options too), as her update list names them.
    prompts: ['BUA305-029', 'BUA305-031', 'BUA305-058', 'BUA305-060', 'BUA305-066', 'BUA305-086', 'BUA305-088'],
    migration: '20261129114800_official_bank_bua305_revision.sql', revises: '20261129103400_official_bank_bua305.sql',
    expected: { published: 136, kept: 136, revised: 130, retired: 0, added: 65, bank: 201 } },
  // Ready Materials batches 5 and 6 (owner, 29 Nov 2026), in her INDEX.csv order: new courses with a bank and a guide, each
  // created by its bank and linked to its catalogue course (the Finance 300 Level courses to 20261129113000's rows), and
  // BUA323's first bank. FIN-CM313's title is BUA305's, so its address has its code after it.
  ...[['LAG-ACS317', 'statistics-2', 113, BATCH_5], ['LAG-FIN321', 'research-methods-finance', 172, BATCH_5],
    ['LAG-FIN341', 'monetary-fiscal-policies', 165, BATCH_5], ['LAG-FIN343', 'econometrics-finance', 168, BATCH_5],
    ['FIN-CM303', 'principles-finance', 194], ['FIN-CM305', 'financial-systems-nigeria', 177],
    ['FIN-CM313', 'financial-management-fin-cm313', 168, BATCH_6, 'fin-cm313'], ['FIN-CM315', 'management-financial-institutions', 144],
    ['FIN-CM317', 'entrepreneurship-finance', 127], ['BUA303', 'management-theory', 143],
    ['BUA310', 'production-operation-management', 104], ['BUA319', 'e-commerce', 117], ['BUA321', 'business-start-up', 115],
    ['BUA323', 'supply-chain-management', 150], ['ACS-CM201', 'differential-calculus-actuarial-science', 168],
    ['ACS-CM203', 'mathematical-statistics-actuarial-science', 164], ['ACS-CM205', 'introductory-actuarial-finance', 161],
    ['INS307', 'motor-insurance', 144],
  ].map(([code, contentKey, bank, batch = BATCH_6, slugSuffix], index) => ({ code, contentKey, batch, newCourse: true,
    ...(slugSuffix ? { slugSuffix } : {}),
    migration: `20261129${1200 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}.sql`,
    expected: { published: 0, kept: 0, retired: 0, added: bank, bank } })),
  // FIN313 and ACS317 on the Insurance 300 Level list (owner, 29 Nov 2026) are FIN-CM313 and LAG-ACS317 under other codes:
  // each a copy on a course its migration creates, linking the catalogue course 20261129102000 added, as ACS213 is.
  { code: 'FIN313', catalogueTitle: 'Financial Management', copyOf: 'FIN-CM313', newCourse: true, slugSuffix: 'fin313',
    contentKey: 'financial-management-fin313', migration: '20261129121800_official_bank_fin313.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 168, bank: 168 } },
  { code: 'ACS317', catalogueTitle: 'Business Statistics II', copyOf: 'LAG-ACS317', newCourse: true,
    contentKey: 'business-statistics-2', migration: '20261129121900_official_bank_acs317.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 113, bank: 113 } },
  // FIN 101's guide of 30 Nov 2026 (owner) names its 8 topics as her FIN101 bank does, so its topics 3, 4, 7 and 8 take
  // her names again; 20261129113900 had given them the old guide's titles. Only the names change (official-banks.cjs
  // planTopicNamesRevision): every question keeps its item and question id, its text, options, answer and explanation, and
  // stays in its topic, and none moves; each of the 220 questions in the four topics publishes the revision after the one
  // it has. The 7-topic guide's buttons follow the names until her 8-topic guide takes its place (study-guides/
  // replacements.cjs, 20261130100200), each of whose topics opens the practice topic of the same number.
  { code: 'FIN101', contentKey: 'introduction-finance', batch: MERGED_BATCH, topicNames: true,
    revises: '20261129113900_official_bank_fin101_revision.sql', migration: '20261130100000_official_bank_fin101_topic_names_revision.sql',
    topics: { 'Analysis of Risk in Financial Decisions': 'Analysis of Risk in Financial Decision',
      'Foundation of Financial Mathematics': 'Foundation to Financial Mathematics',
      'Introduction to Financial Markets': 'Introduction to Financial Market', 'Forms of Business Firm': 'Forms of a Business Firm' },
    guidePractice: { 1: ['Overview of Finance'], 2: ['Objective of a Firm'], 3: ['Analysis of Risk in Financial Decision'],
      4: ['Foundation to Financial Mathematics'], 5: ['Financial Statement Analysis', 'Financial Ratio Analysis'],
      6: ['Introduction to Financial Market'], 7: ['Forms of a Business Firm'] },
    expected: { published: 381, kept: 381, revised: 220, retired: 0, added: 0, bank: 381 } },
  // FIN-CM101 follows FIN101 (owner, 29 Nov 2026: the same course): its questions take the same names.
  { code: 'FIN-CM101', copyOf: 'FIN101', contentKey: 'introduction-finance-fin-cm101',
    revises: '20261129114700_official_bank_fin_cm101_revision.sql', migration: '20261130100100_official_bank_fin_cm101_topic_names_revision.sql',
    expected: { published: 381, kept: 381, revised: 220, retired: 0, added: 0, bank: 381 } },
  // The owner's final pack (30 Nov 2026), which replaces every pack before it: for 24 banks on the site her file words some
  // questions, options or explanations better (figures to more places, "÷" for "/", a case or a name corrected), with the
  // same ids, answers, topics and order (official-banks.cjs planWordingRevision). Each revises its course's last import in
  // place; a changed question publishes the revision after the one it has. `prompts` and `options` name the questions whose
  // text or options change, as she changed them; every other change is to an explanation. FIN-CM217-105 is her new question
  // on a life policy held as security (its surrender value), in place of one whose answer her corrected explanation of
  // FIN-CM217-021 says was wrong; its answer stays A. Her FIN-CM101 folder is FIN101's bank. The order is her list's.
  ...[['BUA305', 'financial-management', '20261129114800_official_bank_bua305_revision.sql', 201, 3],
    ['BUA321', 'business-start-up', '20261129121200_official_bank_bua321.sql', 115, 2],
    ['FIN-CM303', 'principles-finance', '20261129120400_official_bank_fin_cm303.sql', 194, 5],
    ['FIN-CM305', 'financial-systems-nigeria', '20261129120500_official_bank_fin_cm305.sql', 177, 2],
    ['FIN-CM313', 'financial-management-fin-cm313', '20261129120600_official_bank_fin_cm313.sql', 168, 4],
    ['FIN-CM317', 'entrepreneurship-finance', '20261129120800_official_bank_fin_cm317.sql', 127, 1, [], ['FIN317-100']],
    ['INS303', 'property-pecuniary-insurance-1', '20261129103300_official_bank_ins303.sql', 143, 5],
    ['INS305', 'liability-insurance', '20261129112700_official_bank_ins305.sql', 140, 2],
    ['INS307', 'motor-insurance', '20261129121700_official_bank_ins307.sql', 144, 3],
    ['LAG-ACS317', 'statistics-2', '20261129120000_official_bank_lag_acs317.sql', 113, 3, ['ACS317-032', 'ACS317-083', 'ACS317-084']],
    ['LAG-FIN321', 'research-methods-finance', '20261129120100_official_bank_lag_fin321.sql', 172, 2],
    ['LAG-FIN341', 'monetary-fiscal-policies', '20261129120200_official_bank_lag_fin341.sql', 165, 3],
    ['LAG-FIN343', 'econometrics-finance', '20261129120300_official_bank_lag_fin343.sql', 168, 6, ['LAG-FIN343-040', 'LAG-FIN343-076']],
    ['ACS207', 'economics-insurance', '20261129102200_official_bank_acs207_revision.sql', 105, 4, ['ACS207-032'], ['ACS207-023', 'ACS207-070']],
    ['ECO201', 'introduction-microeconomics', '20261129113700_official_bank_eco201_revision.sql', 859, 13],
    ['ECO203', 'introduction-macroeconomics', '20261129103500_official_bank_eco203.sql', 177, 3, [], ['ECO203-107']],
    ['FIN-CM215', 'applications-computer-finance', '20261129104300_official_bank_fin_cm215.sql', 129, 2],
    ['FIN-CM217', 'law-banking', '20261129104400_official_bank_fin_cm217.sql', 128, 4, ['FIN-CM217-010', 'FIN-CM217-105'], ['FIN-CM217-105']],
    ['INS-CM201', 'law-tort', '20261129102400_official_bank_ins_cm201_revision.sql', 111, 3, ['INS201-028', 'INS201-088']],
    ['INS-CM203', 'life-assurance', '20261129102500_official_bank_ins_cm203_revision.sql', 137, 5, ['INS203-048']],
    ['LAG-BUA221', 'consumer-behaviour', '20261129104500_official_bank_lag_bua221.sql', 119, 1],
    ['LAG-FIN203', 'financial-planning-control', '20261129104700_official_bank_lag_fin203.sql', 140, 3, ['LAG-FIN203-065']],
    ['TAX-CM313', 'business-law-1-mercantile-law', '20261129103000_official_bank_tax_cm313_revision.sql', 109, 1],
    ['FIN101', 'introduction-finance', '20261130100000_official_bank_fin101_topic_names_revision.sql', 381, 2, ['FIN101-146']],
  ].map(([code, contentKey, revises, bank, revised, prompts = [], options = []], index) => ({ code, contentKey,
    batch: FINAL_PACK, wording: true, revises, prompts, options,
    migration: `20261130${1200 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}_wording_revision.sql`,
    expected: { published: bank, kept: bank, revised, retired: 0, added: 0, bank } })),
  // The copies follow their sources' wording revisions: FIN-CM101 is FIN101 (owner, 29 Nov 2026), FIN313 is FIN-CM313 and
  // ACS317 is LAG-ACS317 (owner, 29 Nov 2026), each its source's bank exactly with ids of its own.
  ...[['FIN-CM101', 'FIN101', 'introduction-finance-fin-cm101', '20261130100100_official_bank_fin_cm101_topic_names_revision.sql', 381, 2],
    ['FIN313', 'FIN-CM313', 'financial-management-fin313', '20261129121800_official_bank_fin313.sql', 168, 4],
    ['ACS317', 'LAG-ACS317', 'business-statistics-2', '20261129121900_official_bank_acs317.sql', 113, 3],
  ].map(([code, copyOf, contentKey, revises, bank, revised], index) => ({ code, copyOf, contentKey, revises,
    migration: `20261130${1224 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}_wording_revision.sql`,
    expected: { published: bank, kept: bank, revised, retired: 0, added: 0, bank } })),
  // BUA313 Innovation Management (Business Administration 300 level) and LAG-EHR215 Labour Administration and Inspection
  // (Employment and Human Resource Management 200 level), the final pack's two courses with nothing on the site: each a new
  // course created by its bank, which links the catalogue course already there. Their study guides follow
  // (study-guides/imports.cjs).
  ...[['BUA313', 'innovation-management', 119], ['LAG-EHR215', 'labour-administration-inspection', 147]]
    .map(([code, contentKey, bank], index) => ({ code, contentKey, batch: FINAL_PACK, newCourse: true,
      migration: `20261130${1230 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}.sql`,
      expected: { published: 0, kept: 0, retired: 0, added: bank, bank } })),
  // Her pack of 1 Dec 2026, which replaces the final pack: for 10 banks on the site her file words some questions, options
  // or explanations better, with the same ids, answers, topics and order (planWordingRevision), as the final pack's did.
  // Each revises its course's last import in place; a changed question publishes the revision after the one it has.
  // `prompts` and `options` name the questions whose text or options change; every other change is to an explanation. None
  // of these banks has a copy. Her checklist's order.
  ...[['ACS-CM203', 'mathematical-statistics-actuarial-science', '20261129121500_official_bank_acs_cm203.sql', 164, 2],
    ['ACS-CM205', 'introductory-actuarial-finance', '20261129121600_official_bank_acs_cm205.sql', 161, 19,
      ['ACS-CM205-131', 'ACS-CM205-142', 'ACS-CM205-145'], ['ACS-CM205-082', 'ACS-CM205-142', 'ACS-CM205-145']],
    ['ECO205', 'structure-nigerian-economy', '20261129103600_official_bank_eco205.sql', 112, 5, [],
      ['ECO205-018', 'ECO205-024', 'ECO205-051', 'ECO205-071']],
    ['EHR201', 'human-resource-planning-administration', '20261129103800_official_bank_ehr201.sql', 127, 5, ['EHR201-078'],
      ['EHR201-067', 'EHR201-073']],
    ['EHR207', 'public-sector-human-resource-management', '20261129104100_official_bank_ehr207.sql', 170, 6, ['EHR207-115']],
    ['INS-CM205', 'insurance-broking', '20261129102600_official_bank_ins_cm205_revision.sql', 86, 1, ['INS205-070']],
    ['PUL-CM201', 'constitutional-law-1', '20261129105300_official_bank_pul_cm201.sql', 117, 6,
      ['PUL-CM201-021', 'PUL-CM201-024', 'PUL-CM201-042', 'PUL-CM201-101', 'PUL-CM201-115'], ['PUL-CM201-062']],
    ['TAX-CM211', 'nigeria-legal-system-1', '20261129105400_official_bank_tax_cm211.sql', 145, 3, ['TAX-CM211-031', 'TAX-CM211-070']],
    ['TAX-CM212', 'introduction-taxation-1', '20261129105500_official_bank_tax_cm212.sql', 164, 4, ['TAX-CM212-044'], ['TAX-CM212-123']],
    ['TAX-CM213', 'business-taxation-1', '20261129105600_official_bank_tax_cm213.sql', 164, 10,
      ['TAX-CM213-007', 'TAX-CM213-015', 'TAX-CM213-016', 'TAX-CM213-033', 'TAX-CM213-050'], ['TAX-CM213-050', 'TAX-CM213-163']],
  ].map(([code, contentKey, revises, bank, revised, prompts = [], options = []], index) => ({ code, contentKey,
    batch: PACK_1DEC, wording: true, revises, prompts, options,
    migration: `20261201${1000 + index}00_official_bank_${code.toLowerCase().replaceAll('-', '_')}_wording_revision.sql`,
    expected: { published: bank, kept: bank, revised, retired: 0, added: 0, bank } })),
  // ACS-CM207 Economics of Insurance (Actuarial Science 200 level) is ACS207 under another code (owner, 1 Dec 2026: the same
  // title and units, which the catalogue lists as separate identities): a copy of ACS207's bank on a course its migration
  // creates, linking ACS-CM207's catalogue course, as FIN-CM101 is of FIN101. ACS207's bank has been revised twice
  // (20261129102200, 20261130121300), so the copy is the bank ACS207 publishes now (official-banks.cjs planCopy); it follows
  // ACS207's later revisions as the other copies follow theirs. Its title is ACS207's, so its address has its code after it.
  { code: 'ACS-CM207', catalogueTitle: 'Economics of Insurance', copyOf: 'ACS207', newCourse: true, slugSuffix: 'acs-cm207',
    contentKey: 'economics-insurance-acs-cm207', migration: '20261201110000_official_bank_acs_cm207.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 105, bank: 105 } },
  // Her LAG-FIN343 update of 10 Dec 2026 (owner): her file of the bank its last import publishes, in which six questions are
  // worded to stand on their own ("question context") and 20 new questions, LAG-FIN343-169 to 188, join their topics. Every
  // question on the site keeps its ids, topic, options, answer and explanation (planWordingRevision with `added`).
  { code: 'LAG-FIN343', contentKey: 'econometrics-finance', batch: UPDATE_10DEC, wording: true,
    revises: '20261130121200_official_bank_lag_fin343_wording_revision.sql',
    prompts: ['LAG-FIN343-040', 'LAG-FIN343-042', 'LAG-FIN343-077', 'LAG-FIN343-079', 'LAG-FIN343-103', 'LAG-FIN343-150'],
    options: [], explanations: [], added: Array.from({ length: 20 }, (_, n) => `LAG-FIN343-${169 + n}`),
    migration: '20261210210000_official_bank_lag_fin343_10dec_revision.sql',
    expected: { published: 168, kept: 168, revised: 6, retired: 0, added: 20, bank: 188 } },
  // Each bank creates its repository course and links the catalogue course already there, as BUA313 and LAG-EHR215 do.
  // The catalogue keeps its titles, applicability and free flags; neither course has a study guide or overview yet.
  { code: 'PSY-CM101', contentKey: 'introduction-psychology', batch: UPDATE_13DEC, newCourse: true,
    migration: '20261214110000_official_bank_psy_cm101.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 262, bank: 262 } },
  { code: 'GST102', contentKey: 'philosophy-logic-science', batch: UPDATE_13DEC, newCourse: true,
    migration: '20261214110100_official_bank_gst102.sql',
    expected: { published: 0, kept: 0, retired: 0, added: 55, bank: 55 } },
  // The next three first banks from the same owner update. ACC301 and ACC307 source ids remain unchanged on the
  // ACC-CM catalogue identities shared by Accounting and Taxation (owner, 14 Dec 2026).
  ...require('../new-courses-13dec-config.cjs').COURSES.filter(course => course.bankTime).map(course => ({
    code: course.code, contentKey: course.contentKey, batch: UPDATE_13DEC, newCourse: true,
    migration: require('../new-courses-13dec-config.cjs').migrationFor(course, 'bank'),
    expected: { published: 0, kept: 0, retired: 0, added: course.questions, bank: course.questions },
  })),
  // Her 8 Dec handoff: the Finance 300L banks in official-outline order, GST111's merged bank and the first GST112 and GST212
  // banks (handoff-8dec-config.cjs).
  ...require('../handoff-8dec-config.cjs').bankImports,
  // Part A of the rest of her 13 Dec update: six banks gain only her new questions (and BUA203 follows LAG-ACS209), her
  // LAG-FIN343 file of 13 Dec rewords one explanation, and ACC-CM303's first bank (update-13dec-a-config.cjs).
  ...require('../update-13dec-a-config.cjs').bankImports(),
  // The owner's calculations update of 20 Dec 2026 (calc-20dec-config.cjs): her question-context fix on 37 banks, her new
  // questions on 19, and the four copies following their sources.
  ...require('../calc-20dec-config.cjs').bankImports(),
  // The owner's corrected answers of 24 Dec 2026 (gst-answers-24dec.cjs): five questions of GST111 and one of GST212.
  ...require('../gst-answers-24dec.cjs').bankImports,
]

module.exports = { IMPORTS }
