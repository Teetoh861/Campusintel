// scripts/managed-content/study-guides/imports.cjs — The study guides imported as course notes, in migration order.
// practice: 'by-number' (guide topic N opens bank topic N), 'none', or { [guideTopic]: [bank topic labels] }; a topic
// with several bank topics gets one button per topic, named after it. namedTopics lists the guide topics whose single
// button is named too, because they share its bank topic with other guide topics.
// replacesNotes: the number of notes the course publishes today, all of which the guide replaces (unpublished through
// the publish history, republished by a rollback).
// replacesTheory: the number of theory questions the course publishes today, all of which the guide's questions
// replace: they and their answers are unpublished through the publish history and republished by a rollback. Without
// it, a course's own theory questions and their answers stay published as they are.
// newCourse: the course has no repository identity yet; the import creates it and links its catalogue course.
const GUIDE_IMPORTS = [
  // GST 111 Communication in English: the pilot. Its 15 guide topics are its 15 bank topics, in the same order.
  { code: 'GST111', contentKey: 'use-of-english', guide: 'study_guide_gst111', migration: '20261112120000_study_guide_gst111.sql',
    practice: 'by-number' },

  // The other guides, in code order. Their migrations follow 20261113090000_study_guide_imports.sql.
  // ACC-CM201 Financial Accounting I: replaces 10 topic notes and 10 calculator tricks, and the guide's 8 theory
  // questions replace the course's own 20 and their answers.
  { code: 'ACC-CM201', contentKey: 'financial-accounting-1', guide: 'study_guide_acc_cm201',
    migration: '20261113100000_study_guide_acc_cm201.sql', practice: 'by-number', replacesNotes: 20, replacesTheory: 20 },
  // ACC 101: 8 guide topics over 15 bank topics. Every bank topic has one button.
  { code: 'ACC101', contentKey: 'introduction-financial-accounting-1', guide: 'study_guide_acc101',
    migration: '20261113100100_study_guide_acc101.sql',
    practice: {
      1: ['Nature, scope and objectives of accounting', 'Users and qualitative characteristics', 'Branches of accounting'],
      2: ['Elements and the accounting equation', 'Double-entry principles', 'Capital and revenue classification'],
      3: ['Source documents and books of prime entry', 'Ledger accounts and types of accounts'],
      4: ['Accounting concepts, conventions and limitations'],
      5: ['Cash book and bank reconciliation'],
      6: ['Trial balance and correction of errors'],
      7: ['Accruals, prepayments and other adjustments', 'Depreciation of non-current assets', 'Bad debts and doubtful debt provisions'],
      8: ['Final accounts of a sole trader'],
    } },
  // ACC 121 Introduction to Cost Accounting: no bank, so notes and theory only. Its catalogue course (Insurance and
  // Actuarial Science, 100 level, second semester) has no repository course yet; the import creates and links it.
  { code: 'ACC121', contentKey: 'introduction-cost-accounting', guide: 'study_guide_acc121',
    migration: '20261113100200_study_guide_acc121.sql', practice: 'none',
    newCourse: { title: 'Introduction to Cost Accounting', level: '100-level', semesters: ['second-semester'] } },
  { code: 'ACS101', contentKey: 'introduction-actuarial-science', guide: 'study_guide_acs101',
    migration: '20261113100300_study_guide_acs101.sql', practice: 'by-number' },
  { code: 'AMS101', contentKey: 'principles-management', guide: 'study_guide_ams101',
    migration: '20261113100400_study_guide_ams101.sql', practice: 'by-number' },
  // BUA 101: topics 1 to 7 match the bank by number; lesson 7.3 (the organising function: structure and teams) also
  // covers the bank's "Organization and Teamwork", so topic 7 opens both. Topic 10 (e-business) has no bank topic.
  { code: 'BUA101', contentKey: 'introduction-business-1', guide: 'study_guide_bua101',
    migration: '20261113100500_study_guide_bua101.sql',
    practice: {
      1: ['Developing a Business Mindset'],
      2: ['Understanding Basic Economics'],
      3: ['The Global Marketplace'],
      4: ['Business Ethics and Corporate Social Responsibility'],
      5: ['Forms of Business Ownership'],
      6: ['Entrepreneurship and Small-Business Ownership'],
      7: ['Management Roles, Functions and Skills', 'Organization and Teamwork'],
      8: ['Production Systems'],
      9: ['Employee Motivation'],
      10: [],
    } },
  { code: 'BUA201', contentKey: 'principles-business-administration', guide: 'study_guide_bua201',
    migration: '20261113100600_study_guide_bua201.sql', practice: 'by-number', replacesNotes: 10 },
  { code: 'BUA205', contentKey: 'leadership-governance', guide: 'study_guide_bua205',
    migration: '20261113100700_study_guide_bua205.sql', practice: 'by-number', replacesNotes: 10 },
  // ECO 101: 10 guide topics over 8 bank topics. Topics 5, 6 and 7 share "Demand and Supply Analysis", which holds the
  // bank's elasticity, utility and indifference-curve questions, so each of the three names it on its button.
  { code: 'ECO101', contentKey: 'principles-economics-1', guide: 'study_guide_eco101',
    migration: '20261113100800_study_guide_eco101.sql',
    practice: {
      1: ['Nature of Economic Science'],
      2: ['Methodology of Economics'],
      3: ['Major Areas of Specialization in Economics'],
      4: ['Historical Development of Economic Thought'],
      5: ['Demand and Supply Analysis'],
      6: ['Demand and Supply Analysis'],
      7: ['Demand and Supply Analysis'],
      8: ['Production and the Firm'],
      9: ['Partial Equilibrium Analysis'],
      10: ['Market Structures'],
    },
    namedTopics: [5, 6, 7] },
  { code: 'ENT211', contentKey: 'entrepreneurship-innovation', guide: 'study_guide_ent211',
    migration: '20261113100900_study_guide_ent211.sql', practice: 'by-number', replacesNotes: 10 },
  { code: 'FIN-CM209', contentKey: 'elements-banking', guide: 'study_guide_fin_cm209',
    migration: '20261113101000_study_guide_fin_cm209.sql', practice: 'by-number' },
  { code: 'FIN101', contentKey: 'introduction-finance', guide: 'study_guide_fin101',
    migration: '20261113101100_study_guide_fin101.sql', practice: 'by-number' },
  { code: 'LAG-ACS209', contentKey: 'business-statistics-1', guide: 'study_guide_lag_acs209',
    migration: '20261113101200_study_guide_lag_acs209.sql', practice: 'by-number' },
  { code: 'LAG-ACS213', contentKey: 'mathematics-business', guide: 'study_guide_lag_acs213',
    migration: '20261113101300_study_guide_lag_acs213.sql', practice: 'by-number' },
  { code: 'LAG-BUA111', contentKey: 'principles-marketing', guide: 'study_guide_lag_bua111',
    migration: '20261113101400_study_guide_lag_bua111.sql', practice: 'by-number' },
  { code: 'LAG-BUA123', contentKey: 'marketing-communication', guide: 'study_guide_lag_bua123',
    migration: '20261113101500_study_guide_lag_bua123.sql', practice: 'by-number' },
  { code: 'LAG-BUA125', contentKey: 'managerial-economics', guide: 'study_guide_lag_bua125',
    migration: '20261113101600_study_guide_lag_bua125.sql', practice: 'by-number' },
  // PUL 101: the guide's titles differ from the bank's, but its 9 topics are the bank's 9 topics in the same order.
  { code: 'PUL101', contentKey: 'legal-methods-1', guide: 'study_guide_pul101',
    migration: '20261113101700_study_guide_pul101.sql', practice: 'by-number' },

  // Ready Materials batch 2 (owner, 28 Nov 2026), after the owner content rule, so no theory: nine courses whose banks
  // (20261129100000-100800) created them. Each guide topic is its bank's topic of the same number and name.
  { code: 'ACC-CM203', contentKey: 'corporate-governance-accounting-ethics', guide: 'study_guide_acc_cm203',
    migration: '20261129101000_study_guide_acc_cm203.sql', practice: 'by-number' },
  { code: 'ACS207', contentKey: 'economics-insurance', guide: 'study_guide_acs207',
    migration: '20261129101100_study_guide_acs207.sql', practice: 'by-number' },
  { code: 'INS-CM201', contentKey: 'law-tort', guide: 'study_guide_ins_cm201',
    migration: '20261129101200_study_guide_ins_cm201.sql', practice: 'by-number' },
  { code: 'INS-CM203', contentKey: 'life-assurance', guide: 'study_guide_ins_cm203',
    migration: '20261129101300_study_guide_ins_cm203.sql', practice: 'by-number' },
  { code: 'INS-CM205', contentKey: 'insurance-broking', guide: 'study_guide_ins_cm205',
    migration: '20261129101400_study_guide_ins_cm205.sql', practice: 'by-number' },
  { code: 'LAG-EHR111', contentKey: 'labour-history', guide: 'study_guide_lag_ehr111',
    migration: '20261129101500_study_guide_lag_ehr111.sql', practice: 'by-number' },
  { code: 'LAG-EHR113', contentKey: 'principles-economics', guide: 'study_guide_lag_ehr113',
    migration: '20261129101600_study_guide_lag_ehr113.sql', practice: 'by-number' },
  { code: 'LAG-EHR213', contentKey: 'international-labour-institutions', guide: 'study_guide_lag_ehr213',
    migration: '20261129101700_study_guide_lag_ehr213.sql', practice: 'by-number' },
  { code: 'TAX-CM313', contentKey: 'business-law-1-mercantile-law', guide: 'study_guide_tax_cm313',
    migration: '20261129101800_study_guide_tax_cm313.sql', practice: 'by-number' },

  // The home-page pack and Ready Materials batches 3 and 4 (owner, 28 Nov 2026), after the owner content rule, so no
  // theory: the pack's order (INDEX.csv), then SOC101, LAG-EHR121, INS301 and INS303. Each guide topic opens its bank's
  // topic of the same number and name, but for these (EST, 28 Nov 2026):
  // - AMS103, INS101 and SOC101 open their larger live banks, which the owner keeps for now: AMS103's topics 1-9 are the
  //   bank's nine and its topic 10 has no bank topic; INS101's guide orders the classes of insurance differently, its
  //   topic 5 opens Motor and Life, and topics 8 and 9 share "Insurance contract and its principles", so each names it;
  //   SOC101's 14 bank topics are lessons of its 7 guide topics, so topics 1, 2, 3 and 7 open several, each by name, and
  //   the bank's "Understanding and managing social relationships" has no lesson, so no button opens it.
  // - ECO205 and LAG-EHR210 match their banks by number; the bank's names are shorter.
  { code: 'AMS103', contentKey: 'introduction-computer', guide: 'study_guide_ams103',
    migration: '20261129105800_study_guide_ams103.sql',
    practice: {
      1: ['Introduction to Computers'], 2: ['Evolution of Computers'], 3: ['Components of a Computer System'],
      4: ['Software and Programming Languages'], 5: ['Processing Modes and Computer Networks'],
      6: ['Information Representation and Number Systems'], 7: ['Introduction to Programming (Visual Basic)'],
      8: ['Control Structures in Visual Basic'], 9: ['The Internet'], 10: [],
    } },
  { code: 'ECO205', contentKey: 'structure-nigerian-economy', guide: 'study_guide_eco205',
    migration: '20261129105900_study_guide_eco205.sql',
    practice: {
      1: ['Structure and Overview of the Nigerian Economy'], 2: ['Economic Ideology and Systems'],
      3: ['Development Objectives, Plans and Reforms'], 4: ['Natural Resources'], 5: ['Agriculture and Industry'],
      6: ['Mining and Construction'], 7: ['Transport and Communication'], 8: ['The Financial Services Sector'],
      9: ['Health and Education'], 10: ['The External Sector and Political Structure'], 11: ['The Public Sector'],
      12: ['Electricity and Water Resources'], 13: ['Population and Manpower'],
    } },
  ...[['EHR101', 'introduction-human-resource-management', '110000'], ['EHR201', 'human-resource-planning-administration', '110100'],
    ['EHR203', 'trade-unions-employers-associations', '110200'], ['EHR205', 'industrial-organisational-behaviour', '110300'],
    ['EHR207', 'public-sector-human-resource-management', '110400'], ['FIN-CM215', 'applications-computer-finance', '110500'],
    ['FIN-CM217', 'law-banking', '110600']].map(([code, contentKey, time]) => byNumber(code, contentKey, time)),
  { code: 'INS101', contentKey: 'introduction-insurance', guide: 'study_guide_ins101',
    migration: '20261129110700_study_guide_ins101.sql',
    practice: {
      1: ['Concept of risk and insurance'], 2: ['Scope and functions of insurance'], 3: ['Historical development of insurance'],
      4: ['Fire and marine insurance'], 5: ['Motor insurance', 'Life assurance'], 6: ['Liability and accident insurance'],
      7: ['Group, social and pension insurance'], 8: ['Insurance contract and its principles'],
      9: ['Insurance contract and its principles'], 10: ['Insurance company organisation and operation'],
      11: ['Insurance regulation and legislation in Nigeria'],
    },
    namedTopics: [8, 9] },
  { code: 'LAG-EHR210', contentKey: 'foundation-employment-relations', guide: 'study_guide_lag_ehr210',
    migration: '20261129110800_study_guide_lag_ehr210.sql',
    practice: {
      1: ['Meaning and Definitions of Employment Relations'], 2: ['Scope and Links with Other Disciplines'],
      3: ['The Actors and the Employment Relations System'], 4: ['Components of Employment Relations and Labour Economics'],
      5: ['Origin and Development of Employment Relations'], 6: ['Schools of Thought'], 7: ['Labour–Management Relations'],
      8: ['Employment Relations in Nigeria'], 9: ["Trade Unions and Employers' Associations"], 10: ['Collective Bargaining'],
      11: ['Industrial Conflict'],
    } },
  ...[['LAG-FIN203', 'financial-planning-control', '110900'], ['PRM101', 'introduction-procurement-1', '111000'],
    ['PRM201', 'procurement-planning-budgeting', '111100'], ['PRM203', 'project-quality-management-procurement', '111200'],
    ['PRM205', 'essentials-supply-chain-management', '111300'], ['PRM207', 'operations-management', '111400'],
    ['PUL-CM201', 'constitutional-law-1', '111500'], ['TAX-CM211', 'nigeria-legal-system-1', '111600'],
    ['TAX-CM212', 'introduction-taxation-1', '111700'], ['TAX-CM213', 'business-taxation-1', '111800']]
    .map(([code, contentKey, time]) => byNumber(code, contentKey, time)),
  { code: 'SOC101', contentKey: 'introduction-sociology-1', guide: 'study_guide_soc101',
    migration: '20261129111900_study_guide_soc101.sql',
    practice: {
      1: ['Definition and scope of sociology', 'Emergence of sociology and founding fathers', 'Sociology and other social sciences'],
      2: ['Status, role, society and culture', 'Culture contact, norms and values', 'Introduction to sociological theories'],
      3: ['Social structure, institutions and groups', 'Stratification, inequality, power and mobility'],
      4: ['Socialization and human behaviour'], 5: ['Research methods in sociology'], 6: ['Social institutions and social change'],
      7: ['Globalization and its impacts', 'Inequality, social justice, identity and diversity'],
    } },
  ...[['LAG-EHR121', 'elements-labour-management-relations', '112000'], ['INS301', 'risk-management-1', '112100'],
    ['INS303', 'property-pecuniary-insurance-1', '112200']].map(([code, contentKey, time]) => byNumber(code, contentKey, time)),
  // INS305 Liability Insurance (the owner's follow-up pack, 29 Nov 2026), on the course its bank (20261129112700) creates.
  byNumber('INS305', 'liability-insurance', '112800'),
  // Ready Materials batches 5 and 6 (owner, 29 Nov 2026), in her INDEX.csv order: each guide on the course its bank created
  // (20261129120000-121700), BUA305's first guide on its course after its bank's revision (20261129114800) and BUA323's
  // 13-topic guide, which replaces the four weeks committed earlier and never imported. Each guide topic opens its bank's
  // topic of the same number and name. LAG-FIN343's topic files are Batch 5's: Batch 6's display fix changed only her own
  // preview, so the two sets are the same bytes.
  ...[['LAG-ACS317', 'statistics-2', '130000'], ['LAG-FIN321', 'research-methods-finance', '130100'],
    ['LAG-FIN341', 'monetary-fiscal-policies', '130200'], ['LAG-FIN343', 'econometrics-finance', '130300'],
    ['FIN-CM303', 'principles-finance', '130400'], ['FIN-CM305', 'financial-systems-nigeria', '130500'],
    ['FIN-CM313', 'financial-management-fin-cm313', '130600'], ['FIN-CM315', 'management-financial-institutions', '130700'],
    ['FIN-CM317', 'entrepreneurship-finance', '130800'], ['BUA303', 'management-theory', '130900'],
    ['BUA310', 'production-operation-management', '131000'], ['BUA319', 'e-commerce', '131100'],
    ['BUA321', 'business-start-up', '131200'], ['BUA305', 'financial-management', '131300'],
    ['BUA323', 'supply-chain-management', '131400'], ['ACS-CM201', 'differential-calculus-actuarial-science', '131500'],
    ['ACS-CM203', 'mathematical-statistics-actuarial-science', '131600'], ['ACS-CM205', 'introductory-actuarial-finance', '131700'],
    ['INS307', 'motor-insurance', '131800']].map(([code, contentKey, time]) => byNumber(code, contentKey, time)),
  // ECO 201 Introduction to Microeconomics I (owner, 30 Nov 2026): the course's first guide, on the course its bank created
  // (20261106120000), after the bank's merged revision (20261129113700), whose 12 topics are the guide's by number and name.
  // FIN 101's new guide takes the place of its guide of 20261113101100 (study-guides/replacements.cjs).
  { code: 'ECO201', contentKey: 'introduction-microeconomics', guide: 'study_guide_eco201',
    migration: '20261130100400_study_guide_eco201.sql', practice: 'by-number' },
  // The owner's final pack (30 Nov 2026), after its banks (20261130120000-123100): BUA 313's and LAG-EHR 215's guides on the
  // courses their banks create, and the first guides of ECO 203 and LAG-BUA 221, whose banks are on the site. Each guide topic
  // opens its bank's topic of the same number and name. LAG-BUA 221's bank is on consumer-behaviour, whose own notes and
  // overview the owner content rule withdrew (onEmptied): the guide's topics are its notes, and it creates no overview.
  ...[['BUA313', 'innovation-management', '130000'], ['LAG-EHR215', 'labour-administration-inspection', '130100'],
    ['ECO203', 'introduction-macroeconomics', '130200']].map(([code, contentKey, time]) => byNumber(code, contentKey, time, '20261130')),
  { ...byNumber('LAG-BUA221', 'consumer-behaviour', '130300', '20261130'), onEmptied: true },
  // First guides from the owner's 13 Dec update, after the respective banks. The Accounting covers keep ACC 301 and
  // ACC 307; their official titles already match the catalogue's. Each topic opens its bank topic of the same number.
  ...require('../new-courses-13dec-config.cjs').COURSES.map(course =>
    byNumber(course.code, course.contentKey, course.guideTime, '20261215')),
  // First GST guides beside their first official banks; keep the existing course and free-access context.
  ...require('../handoff-8dec-config.cjs').GST.filter(course => !course.previous).map(course => ({
    ...byNumber(course.code, course.contentKey, course.code === 'GST112' ? '110700' : '110800', '20261217'), handoffFirst: true,
  })),
  // Part A of the rest of the update: ACC-CM303's first guide after its bank (her ACC 303 cover), and GST 102's first
  // guide, on the course its bank of 14 Dec created, with the owner's three layout fixes (update-13dec-a-config.cjs).
  ...require('../update-13dec-a-config.cjs').guideImports(),
]

/** A guide whose topics are its bank's, by number and name. */
function byNumber(code, contentKey, time, day = '20261129') {
  const name = code.toLowerCase().replaceAll('-', '_')
  return { code, contentKey, guide: `study_guide_${name}`, migration: `${day}${time}_study_guide_${name}.sql`, practice: 'by-number' }
}

// No guide waits. BUA 323's first guide covered weeks 1 to 4 only, so it was committed and parsed but not imported; its
// replacement (owner, 29 Nov 2026) covers the 2026/27 outline and is imported above.
const GUIDES_WAITING = []
// The files of a guide that was never imported which her later guide replaced (BUA 323: its cover and weeks 3 and 4;
// weeks 1 and 2 are the same bytes), kept in superseded/<CODE>/ as the files an update replaces are.
const REPLACED_BEFORE_IMPORT = { BUA323: ['T0.md', 'T3.md', 'T4.md'] }

// Copies (owner, 25 Nov 2026): BUA203 and LAG-BUA210 are LAG-ACS209 and LAG-ACS213 under other codes. Each publishes its
// source guide's topics as notes on its own course (no theory, no overview), with the practice buttons of the source.
// Correct BUA203 or LAG-BUA210 only through the LAG-ACS209 or LAG-ACS213 source files, never in a copy alone.
const GUIDE_COPIES = [
  { code: 'BUA203', copyOf: 'LAG-ACS209', contentKey: 'business-statistics', guide: 'study_guide_bua203',
    migration: '20261125100200_study_guide_bua203.sql' },
  { code: 'LAG-BUA210', copyOf: 'LAG-ACS213', contentKey: 'business-mathematics', guide: 'study_guide_lag_bua210',
    migration: '20261125100300_study_guide_lag_bua210.sql' },
  // FIN-CM101 (owner) and ACS213 Mathematics of Business (EST), 28 Nov 2026: FIN101's and LAG-ACS213's guides on the
  // courses their bank copies create.
  { code: 'FIN-CM101', copyOf: 'FIN101', contentKey: 'introduction-finance-fin-cm101', guide: 'study_guide_fin_cm101',
    migration: '20261129112300_study_guide_fin_cm101.sql', newCourse: true },
  { code: 'ACS213', copyOf: 'LAG-ACS213', contentKey: 'mathematics-business-acs213', guide: 'study_guide_acs213',
    migration: '20261129112400_study_guide_acs213.sql', newCourse: true },
  // FIN313 and ACS317 on the Insurance 300 Level list (owner, 29 Nov 2026): FIN-CM313's and LAG-ACS317's guides on the
  // courses their bank copies create.
  { code: 'FIN313', copyOf: 'FIN-CM313', contentKey: 'financial-management-fin313', guide: 'study_guide_fin313',
    migration: '20261129131900_study_guide_fin313.sql', newCourse: true },
  { code: 'ACS317', copyOf: 'LAG-ACS317', contentKey: 'business-statistics-2', guide: 'study_guide_acs317',
    migration: '20261129132000_study_guide_acs317.sql', newCourse: true },
  // ACS-CM207 (owner, 1 Dec 2026): ACS207's guide on the course its bank copy creates, each topic as ACS207's publishes it after
  // the owner's final pack (layers.cjs).
  { code: 'ACS-CM207', copyOf: 'ACS207', contentKey: 'economics-insurance-acs-cm207', guide: 'study_guide_acs_cm207',
    migration: '20261201120000_study_guide_acs_cm207.sql', newCourse: true },
]

module.exports = { GUIDE_COPIES, GUIDE_IMPORTS, GUIDES_WAITING, REPLACED_BEFORE_IMPORT }
