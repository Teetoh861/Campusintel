// lib/product/student-navigation.test.ts — Independent contracts for shared destination identity, groups and matching.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { AUTH_PATHS, DEFAULT_AUTH_REDIRECT, STUDENT_HOME_PATH } from '@/lib/auth/constants'
import { isStudentDestinationActive, STUDENT_DESTINATIONS, STUDENT_FOOTER_GROUPS, STUDENT_NAVIGATION_GROUPS, withCampusBot } from './student-navigation'

test('current destinations have unique semantic IDs and independent canonical href/label contracts', () => {
  assert.deepEqual(STUDENT_DESTINATIONS, {
    dashboard: { id: 'dashboard', href: '/dashboard', label: 'Dashboard' },
    myCourses: { id: 'myCourses', href: '/my-courses', label: 'My Courses' },
    courses: { id: 'courses', href: '/courses', label: 'All Courses' },
    bookmarks: { id: 'bookmarks', href: '/bookmarks', label: 'Bookmarks' },
    tutors: { id: 'tutors', href: '/tutors', label: 'Tutor waitlist' },
    contact: { id: 'contact', href: '/contact', label: 'Contact & Support' },
    account: { id: 'account', href: '/account', label: 'Profile' },
    materials: { id: 'materials', href: '/materials', label: 'Ask for specific material' },
    access: { id: 'access', href: '/access', label: 'Plan & Access' },
    campusBot: { id: 'campusBot', href: '/campus-bot', label: 'Campus Bot' },
  })
  const ids = Object.values(STUDENT_DESTINATIONS).map(destination => destination.id)
  assert.equal(new Set(ids).size, 10)
  assert.equal(STUDENT_DESTINATIONS.bookmarks.label, 'Bookmarks')
})

test('locked desktop and menu navigation use canonical objects without contextual destinations or logout', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(STUDENT_NAVIGATION_GROUPS)
    .map(([group, destinations]) => [group, destinations.map(destination => destination.id)])), {
    desktop: ['courses', 'tutors', 'contact', 'account'],
    menu: ['dashboard', 'courses', 'tutors', 'contact', 'account'],
  })
  for (const group of Object.values(STUDENT_NAVIGATION_GROUPS)) {
    for (const destination of group) assert.equal(destination, STUDENT_DESTINATIONS[destination.id])
  }
})

test('Campus Bot is listed after Courses, in the bar and the menu, only while its page is open', () => {
  assert.deepEqual(withCampusBot(STUDENT_NAVIGATION_GROUPS.desktop, true).map(destination => destination.id),
    ['courses', 'campusBot', 'tutors', 'contact', 'account'])
  assert.deepEqual(withCampusBot(STUDENT_NAVIGATION_GROUPS.menu, true).map(destination => destination.id),
    ['dashboard', 'courses', 'campusBot', 'tutors', 'contact', 'account'])
  assert.deepEqual(withCampusBot(STUDENT_NAVIGATION_GROUPS.menu, false), [...STUDENT_NAVIGATION_GROUPS.menu])
  assert.notEqual(withCampusBot(STUDENT_NAVIGATION_GROUPS.menu, false), STUDENT_NAVIGATION_GROUPS.menu,
    'the shared group itself is never changed')
  assert.equal(withCampusBot(STUDENT_NAVIGATION_GROUPS.menu, true)[2], STUDENT_DESTINATIONS.campusBot)
})

test('Footer subsets use canonical destinations and their one name each', () => {
  assert.deepEqual(STUDENT_FOOTER_GROUPS.explore.map(({ destination, label }) =>
    [destination.id, destination.href, label]), [
    ['myCourses', '/my-courses', 'My Courses'], ['courses', '/courses', 'All Courses'], ['tutors', '/tutors', 'Tutor waitlist'], ['bookmarks', '/bookmarks', 'Bookmarks'],
  ])
  assert.deepEqual(STUDENT_FOOTER_GROUPS.support.map(destination =>
    [destination.id, destination.href, destination.label]), [['contact', '/contact', 'Contact & Support']])
  for (const { destination } of STUDENT_FOOTER_GROUPS.explore) {
    assert.equal(destination, STUDENT_DESTINATIONS[destination.id])
  }
  assert.equal(STUDENT_FOOTER_GROUPS.support[0], STUDENT_DESTINATIONS.contact)
})

test('only Courses and Campus Bot keep descendant active matching and lookalike routes remain inactive', () => {
  for (const pathname of ['/courses', '/courses/', '/courses/accounting', '/courses/accounting/quiz']) {
    assert.equal(isStudentDestinationActive(pathname, STUDENT_DESTINATIONS.courses), true, pathname)
  }
  for (const pathname of ['/', '/course', '/courses-other', '/COURSES', '/courses?filter=all']) {
    assert.equal(isStudentDestinationActive(pathname, STUDENT_DESTINATIONS.courses), false, pathname)
  }
  // A course's chats are Campus Bot's (/campus-bot/<course>/<chat>); a quiz opened from one stays a course page.
  for (const pathname of ['/campus-bot', '/campus-bot/accounting', '/campus-bot/accounting/chat']) {
    assert.equal(isStudentDestinationActive(pathname, STUDENT_DESTINATIONS.campusBot), true, pathname)
  }
  for (const pathname of ['/campus-botx', '/courses/accounting/campus-bot/set']) {
    assert.equal(isStudentDestinationActive(pathname, STUDENT_DESTINATIONS.campusBot), false, pathname)
  }
  for (const destination of Object.values(STUDENT_DESTINATIONS)) {
    assert.equal(isStudentDestinationActive(destination.href, destination), true)
    if (destination.id !== 'courses' && destination.id !== 'campusBot') {
      assert.equal(isStudentDestinationActive(`${destination.href}/nested`, destination), false)
    }
    assert.equal(isStudentDestinationActive('/unrelated', destination), false)
  }
})

test('auth destination aliases retain their existing routes without defining a second product href', () => {
  assert.equal(STUDENT_HOME_PATH, '/dashboard')
  assert.equal(DEFAULT_AUTH_REDIRECT, '/dashboard')
  assert.equal(AUTH_PATHS.account, '/account')
  assert.equal(STUDENT_HOME_PATH, STUDENT_DESTINATIONS.dashboard.href)
  assert.equal(AUTH_PATHS.account, STUDENT_DESTINATIONS.account.href)
})

test('navigation data has no authorization metadata or dependencies on auth/session boundaries', () => {
  for (const destination of Object.values(STUDENT_DESTINATIONS)) {
    assert.deepEqual(Object.keys(destination), ['id', 'href', 'label'])
  }
  const source = ts.createSourceFile('student-navigation.ts',
    readFileSync(join(__dirname, 'student-navigation.ts'), 'utf8'), ts.ScriptTarget.Latest)
  assert.equal(source.statements.some(ts.isImportDeclaration), false,
    'navigation remains independent of auth, profile, session, database and operator modules')
})
