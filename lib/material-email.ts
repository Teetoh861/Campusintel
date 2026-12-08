export const MATERIAL_EMAIL = 'campusintell@gmail.com'

/** What a student can ask for, in the order they pick from. */
export const MATERIAL_KINDS = [
  { id: 'past-questions', label: 'Past questions' },
  { id: 'lecture-notes', label: 'Lecture notes or slides' },
  { id: 'textbook', label: 'Textbook' },
  { id: 'something-else', label: 'Something else' },
] as const

export type MaterialKind = (typeof MATERIAL_KINDS)[number]['id']

/** The most a student can write about what they need. */
export const MATERIAL_DETAILS_MAX = 300

/** How a request email names each kind: in its subject, and in its first sentence. */
const KIND_IN_EMAIL: Record<MaterialKind, { subject: string; sentence: string }> = {
  'past-questions': { subject: 'past questions', sentence: 'past questions' },
  'lecture-notes': { subject: 'lecture notes or slides', sentence: 'lecture notes or slides' },
  textbook: { subject: 'textbook', sentence: 'a textbook' },
  'something-else': { subject: 'other material', sentence: 'other material' },
}

function buildMaterialEmailUrl(subject: string, body: string): string {
  return `mailto:${MATERIAL_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** Builds a private, course-aware email link for requesting study material. */
export function buildMaterialRequestEmailUrl(
  courseContext: string,
  requestedMaterial = 'study material',
): string {
  return buildMaterialEmailUrl(
    `${courseContext} — ${requestedMaterial} request`,
    `Hi, I’d like to request ${requestedMaterial} for ${courseContext}.`,
  )
}

/** A student's details as the email gives them: one line of at most MATERIAL_DETAILS_MAX characters, never cut
 *  through a character. */
export function materialDetails(details: string): string {
  const line = details.replace(/\s+/g, ' ').trim()
  if (line.length <= MATERIAL_DETAILS_MAX) return line
  const cut = line.slice(0, MATERIAL_DETAILS_MAX)
  return (/[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd()
}

/** What stops a request from opening: no kind picked, or Something else without details. */
export function materialRequestProblem(kind: MaterialKind | null, details: string): 'kind' | 'details' | null {
  if (kind === null) return 'kind'
  return kind === 'something-else' && materialDetails(details) === '' ? 'details' : null
}

/** Builds the private email for one specific request: the student's course, the kind of material and their details.
 *  The subject names the course as `name` (its code, or its title when it has none); the body as `context`. */
export function buildSpecificMaterialRequestEmailUrl({ course, kind, details }: {
  course: { name: string; context: string }; kind: MaterialKind; details: string
}): string {
  const { subject, sentence } = KIND_IN_EMAIL[kind]
  const line = materialDetails(details)
  const said = line === '' ? '' : ` Details: ${line}${/[.!?…]$/.test(line) ? '' : '.'}`
  return buildMaterialEmailUrl(
    `${course.name} — ${subject} request`,
    `Hi, I’d like to request ${sentence} for ${course.context}.${said}`,
  )
}

/** Builds a private, course-aware email link for sharing study material. */
export function buildMaterialShareEmailUrl(courseContext: string): string {
  return buildMaterialEmailUrl(
    `${courseContext} — material to share`,
    `Hi, I’d like to share study material for ${courseContext}.`,
  )
}
